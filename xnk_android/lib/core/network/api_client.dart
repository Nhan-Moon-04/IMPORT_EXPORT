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
  bool _refreshing = false;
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
            !path.contains('/auth/refresh-token')) {
          final refreshed = await _tryRefreshToken();
          if (refreshed) {
            final newToken = await TokenStore.getAccessToken();
            final req = err.requestOptions;
            req.extra['_retried'] = true;
            req.headers['Authorization'] = 'Bearer $newToken';
            try {
              final clone = await _dio.fetch(req);
              return handler.resolve(clone);
            } catch (_) {}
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

  Future<bool> _tryRefreshToken() async {
    if (_refreshing) return false;
    _refreshing = true;
    try {
      final refreshToken = await TokenStore.getRefreshToken();
      if (refreshToken == null || refreshToken.isEmpty) return false;
      final bare = Dio(BaseOptions(baseUrl: kProductionServerUrl));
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
    } finally {
      _refreshing = false;
    }
  }

  String _extractError(DioException e) {
    final data = e.response?.data;
    if (data is Map) {
      final msg = data['message'] ?? data['title'] ?? data['error'];
      if (msg != null && msg.toString().trim().isNotEmpty) {
        return msg.toString();
      }
      if (data['errors'] is Map) {
        final errs = (data['errors'] as Map)
            .values
            .expand((v) => v is List ? v : [v])
            .join('\n');
        if (errs.isNotEmpty) return errs;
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
      final form = FormData.fromMap({
        ...?extraFields,
        fieldName: await MultipartFile.fromFile(filePath, filename: fileName),
      });
      final res = await _dio.post(
        path,
        data: form,
        options: Options(contentType: 'multipart/form-data'),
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
