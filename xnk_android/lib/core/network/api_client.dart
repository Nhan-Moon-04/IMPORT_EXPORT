import 'dart:convert';
import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:path_provider/path_provider.dart';
import '../config/server_config.dart';

class ApiException implements Exception {
  final String message;
  final int? statusCode;

  ApiException(this.message, {this.statusCode});

  @override
  String toString() => message;
}

class TokenStore {
  static const _storage = FlutterSecureStorage(
    aOptions: AndroidOptions(encryptedSharedPreferences: true),
  );
  static const _kAccess = 'xnk_access_token';
  static const _kRefresh = 'xnk_refresh_token';

  // In-memory cache eliminates 40-80ms Android Keystore disk I/O on every API request
  static String? _memAccess;
  static String? _memRefresh;
  static bool _accessLoaded = false;
  static bool _refreshLoaded = false;

  static Future<String?> getAccessToken() async {
    if (_accessLoaded) return _memAccess;
    _memAccess = await _storage.read(key: _kAccess);
    _accessLoaded = true;
    return _memAccess;
  }

  static Future<String?> getRefreshToken() async {
    if (_refreshLoaded) return _memRefresh;
    _memRefresh = await _storage.read(key: _kRefresh);
    _refreshLoaded = true;
    return _memRefresh;
  }

  static Future<void> saveTokens(String access, String refresh) async {
    _memAccess = access;
    _memRefresh = refresh;
    _accessLoaded = true;
    _refreshLoaded = true;
    await _storage.write(key: _kAccess, value: access);
    await _storage.write(key: _kRefresh, value: refresh);
  }

  static Future<void> clear() async {
    _memAccess = null;
    _memRefresh = null;
    _accessLoaded = true;
    _refreshLoaded = true;
    await _storage.delete(key: _kAccess);
    await _storage.delete(key: _kRefresh);
  }
}

class _CachedGet {
  final dynamic data;
  final DateTime expiresAt;
  const _CachedGet(this.data, this.expiresAt);
}

class ApiClient {
  late final Dio _dio;
  @visibleForTesting
  Dio get dioForTest => _dio;
  Future<bool>? _refreshFuture;
  VoidCallback? onUnauthorized;

  // In-flight GET deduplication + 60s RAM cache (auto-cleared on any write/auth change)
  final Map<String, Future<dynamic>> _inflightGets = {};
  final Map<String, _CachedGet> _getCache = {};
  static const Duration _cacheTtl = Duration(seconds: 60);
  static const List<String> _noCachePrefixes = [
    '/api/auth/',
    '/api/admin/security',
    '/api/system/backups',
    '/api/system/audit-logs',
    '/api/app/android/',
    '/api/search',
  ];

  ApiClient() {
    _dio = Dio(BaseOptions(
      baseUrl: kProductionServerUrl,
      connectTimeout: const Duration(seconds: 15),
      receiveTimeout: const Duration(seconds: 30),
      sendTimeout: const Duration(seconds: 30),
      headers: {
        'Accept': 'application/json',
        'Content-Type': 'application/json',
      },
    ));

    _dio.interceptors.add(InterceptorsWrapper(
      onRequest: (options, handler) async {
        final token = await TokenStore.getAccessToken();
        if (token != null && token.isNotEmpty) {
          options.headers['Authorization'] = 'Bearer $token';
        }
        handler.next(options);
      },
      onError: (err, handler) async {
        final code = err.response?.statusCode;
        final path = err.requestOptions.path;
        final alreadyRetried = err.requestOptions.extra['_retried'] == true;

        if (code == 401 &&
            !alreadyRetried &&
            !path.contains('/auth/login') &&
            !path.contains('/auth/refresh-token') &&
            !path.contains('/admin/security/unlock')) {
          final refreshed = await _tryRefreshToken();
          if (refreshed) {
            final newToken = await TokenStore.getAccessToken();
            final req = err.requestOptions;
            req.extra['_retried'] = true;
            req.headers['Authorization'] = 'Bearer $newToken';
            // Rebuild FormData on multipart retry so Dio never throws "FormData already finalized"
            final formFactory = req.extra['_formFactory'];
            if (formFactory is Future<FormData> Function()) {
              req.data = await formFactory();
            }
            try {
              final clone = await _dio.fetch(req);
              return handler.resolve(clone);
            } on DioException catch (e) {
              return handler.next(e);
            }
          } else {
            invalidateCache();
            await TokenStore.clear();
            onUnauthorized?.call();
          }
        }
        handler.next(err);
      },
    ));
  }

  void invalidateCache() {
    _getCache.clear();
  }

  bool _isCacheable(String path) {
    final lower = path.toLowerCase();
    return !_noCachePrefixes.any((p) => lower.startsWith(p));
  }

  String _buildCacheKey(String path, Map<String, dynamic>? query) {
    if (query == null || query.isEmpty) return path;
    final keys = query.keys.toList()..sort();
    final qs = keys.map((k) => '$k=${query[k]}').join('&');
    return '$path?$qs';
  }

  /// Concurrent 401s share one refresh call (refresh tokens rotate server-side).
  Future<bool> _tryRefreshToken() {
    return _refreshFuture ??= _doRefresh().whenComplete(() {
      _refreshFuture = null;
    });
  }

  Future<bool> _doRefresh() async {
    try {
      final refreshToken = await TokenStore.getRefreshToken();
      if (refreshToken == null || refreshToken.isEmpty) return false;
      final bare = Dio(BaseOptions(
        baseUrl: kProductionServerUrl,
        connectTimeout: const Duration(seconds: 12),
        receiveTimeout: const Duration(seconds: 15),
        sendTimeout: const Duration(seconds: 15),
      ));
      final res = await bare.post(
        '/api/auth/refresh-token',
        data: {'refreshToken': refreshToken},
      );
      final data = res.data is Map ? res.data['data'] : null;
      if (data is Map && data['accessToken'] != null) {
        await TokenStore.saveTokens(
          data['accessToken'].toString(),
          (data['refreshToken'] ?? refreshToken).toString(),
        );
        return true;
      }
      return false;
    } catch (_) {
      return false;
    }
  }

  String _extractError(DioException e) {
    dynamic data = e.response?.data;
    final code = e.response?.statusCode;
    // Decode UTF-8 JSON error payloads returned when responseType is ResponseType.bytes (downloads)
    if (data is List<int> && data.isNotEmpty) {
      try {
        final txt = utf8.decode(data, allowMalformed: true).trim();
        if (txt.startsWith('{') || txt.startsWith('[')) {
          data = jsonDecode(txt);
        } else if (txt.isNotEmpty && txt.length < 300) {
          data = txt;
        }
      } catch (_) {}
    }
    if (code == 503 && data is Map && data['code'] == 'MODULE_MAINTENANCE') {
      final m = data['message']?.toString().trim();
      return (m != null && m.isNotEmpty) ? m : 'Phân hệ này đang tạm bảo trì. Vui lòng thử lại sau.';
    }
    if (code == 403 && (data is! Map || data['message'] == null)) {
      return 'Bạn không có quyền thực hiện thao tác này.';
    }
    if (code == 413 && (data is! Map || data['message'] == null)) {
      return 'Tệp vượt quá dung lượng cho phép (15 MB).';
    }
    if (code == 429) return 'Bạn thao tác quá nhanh. Vui lòng thử lại sau 1 phút.';
    if (data is Map) {
      if (data['errors'] is Map) {
        final errs = (data['errors'] as Map)
            .values
            .expand((v) => v is List ? v : [v])
            .join('\n');
        if (errs.isNotEmpty) return errs;
      }
      final msg = data['message'] ?? data['title'] ?? data['error'];
      if (msg != null && msg.toString().trim().isNotEmpty) {
        return msg.toString();
      }
    }
    if (data is String && data.trim().isNotEmpty && data.length < 300) {
      return data.trim();
    }
    switch (e.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.sendTimeout:
        return 'Quá thời gian phản hồi máy chủ. Kiểm tra lại kết nối mạng.';
      case DioExceptionType.connectionError:
        return 'Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối mạng và thử lại.';
      default:
        return 'Lỗi hệ thống (HTTP ${e.response?.statusCode ?? "?"})';
    }
  }

  Future<dynamic> get(
    String path, {
    Map<String, dynamic>? query,
    bool forceRefresh = false,
  }) async {
    final cacheable = !forceRefresh && _isCacheable(path);
    final key = cacheable ? _buildCacheKey(path, query) : null;

    if (key != null) {
      final hit = _getCache[key];
      if (hit != null && hit.expiresAt.isAfter(DateTime.now())) {
        return hit.data;
      }
      if (hit != null) _getCache.remove(key);

      final inflight = _inflightGets[key];
      if (inflight != null) return inflight;
    }

    Future<dynamic> exec() async {
      try {
        final res = await _dio.get(path, queryParameters: query);
        if (key != null) {
          if (_getCache.length > 100) _getCache.clear();
          _getCache[key] = _CachedGet(res.data, DateTime.now().add(_cacheTtl));
        }
        return res.data;
      } on DioException catch (e) {
        throw ApiException(_extractError(e), statusCode: e.response?.statusCode);
      }
    }

    if (key != null) {
      // IMPORTANT: Block body returns void (NOT the removed Future `f`),
      // avoiding Dart's Future.whenComplete self-awaiting deadlock!
      final f = exec().whenComplete(() {
        _inflightGets.remove(key);
      });
      _inflightGets[key] = f;
      return f;
    }
    return exec();
  }

  Future<dynamic> post(String path, {dynamic data, Map<String, dynamic>? query}) async {
    invalidateCache();
    try {
      final res = await _dio.post(path, data: data, queryParameters: query);
      return res.data;
    } on DioException catch (e) {
      throw ApiException(_extractError(e), statusCode: e.response?.statusCode);
    }
  }

  Future<dynamic> put(String path, {dynamic data, Map<String, dynamic>? query}) async {
    invalidateCache();
    try {
      final res = await _dio.put(path, data: data, queryParameters: query);
      return res.data;
    } on DioException catch (e) {
      throw ApiException(_extractError(e), statusCode: e.response?.statusCode);
    }
  }

  Future<dynamic> patch(String path, {dynamic data, Map<String, dynamic>? query}) async {
    invalidateCache();
    try {
      final res = await _dio.patch(path, data: data, queryParameters: query);
      return res.data;
    } on DioException catch (e) {
      throw ApiException(_extractError(e), statusCode: e.response?.statusCode);
    }
  }

  Future<dynamic> delete(String path, {Map<String, dynamic>? query}) async {
    invalidateCache();
    try {
      final res = await _dio.delete(path, queryParameters: query);
      return res.data;
    } on DioException catch (e) {
      throw ApiException(_extractError(e), statusCode: e.response?.statusCode);
    }
  }

  Future<dynamic> uploadFile(
    String path, {
    required String filePath,
    required String fileName,
    String fieldName = 'file',
    Map<String, dynamic>? extraFields,
  }) async {
    invalidateCache();
    try {
      Future<FormData> buildForm() async => FormData.fromMap({
            ...?extraFields,
            fieldName: await MultipartFile.fromFile(filePath, filename: fileName),
          });
      final res = await _dio.post(
        path,
        data: await buildForm(),
        options: Options(
          contentType: 'multipart/form-data',
          extra: {'_formFactory': buildForm},
        ),
      );
      return res.data;
    } on DioException catch (e) {
      throw ApiException(_extractError(e), statusCode: e.response?.statusCode);
    }
  }

  Future<File> downloadFile(
    String path, {
    required String suggestedFileName,
    String method = 'GET',
    dynamic data,
  }) async {
    try {
      final dir = await getTemporaryDirectory();
      final safeName = suggestedFileName.replaceAll(RegExp(r'[\\/:*?"<>|]'), '_');
      final savePath = '${dir.path}${Platform.pathSeparator}$safeName';
      final res = await _dio.request<List<int>>(
        path,
        data: data,
        options: Options(
          method: method,
          responseType: ResponseType.bytes,
        ),
      );
      final file = File(savePath);
      await file.writeAsBytes(res.data ?? const <int>[]);
      return file;
    } on DioException catch (e) {
      throw ApiException(_extractError(e), statusCode: e.response?.statusCode);
    }
  }
}

final apiClientProvider = Provider<ApiClient>((ref) => ApiClient());

/// One page of a server-paged list (`PagedResultDto`).
class PageResult {
  final List<Map<String, dynamic>> items;
  final int totalCount;
  final int page;
  final int pageSize;

  const PageResult({
    required this.items,
    required this.totalCount,
    required this.page,
    required this.pageSize,
  });

  bool get hasMore => page * pageSize < totalCount;

  /// Parses `{data:{items,totalCount,page,pageSize}}`; plain lists become a single page.
  factory PageResult.from(dynamic resp, {int page = 1, int pageSize = 20}) {
    dynamic data = resp is Map && resp.containsKey('data') ? resp['data'] : resp;
    if (data is Map && data['items'] is List) {
      final items = (data['items'] as List)
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();
      int asInt(dynamic v, int f) => v is num ? v.toInt() : int.tryParse('$v') ?? f;
      return PageResult(
        items: items,
        totalCount: asInt(data['totalCount'] ?? data['total'], items.length),
        page: asInt(data['page'], page),
        pageSize: asInt(data['pageSize'], pageSize),
      );
    }
    final list = data is List
        ? data.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
        : <Map<String, dynamic>>[];
    return PageResult(items: list, totalCount: list.length, page: 1, pageSize: list.isEmpty ? pageSize : list.length);
  }
}

extension ApiClientPaging on ApiClient {
  /// GET a server-paged endpoint. Null/empty query values are dropped.
  Future<PageResult> getPage(
    String path, {
    int page = 1,
    int pageSize = 20,
    Map<String, dynamic>? query,
    bool forceRefresh = false,
  }) async {
    final q = <String, dynamic>{'page': page, 'pageSize': pageSize};
    query?.forEach((k, v) {
      if (v != null && v.toString().trim().isNotEmpty) q[k] = v;
    });
    final res = await get(path, query: q, forceRefresh: forceRefresh);
    return PageResult.from(res, page: page, pageSize: pageSize);
  }

  /// Fetches every page (for pickers / aggregates). Capped at [maxItems].
  Future<List<Map<String, dynamic>>> getAll(
    String path, {
    Map<String, dynamic>? query,
    int pageSize = 200,
    int maxItems = 5000,
    bool forceRefresh = false,
  }) async {
    final all = <Map<String, dynamic>>[];
    var page = 1;
    while (true) {
      final r = await getPage(path, page: page, pageSize: pageSize, query: query, forceRefresh: forceRefresh);
      all.addAll(r.items);
      if (!r.hasMore || r.items.isEmpty || all.length >= maxItems) break;
      page++;
    }
    return all;
  }
}
