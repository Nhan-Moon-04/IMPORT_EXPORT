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

  static Future<String?> getAccessToken() => _storage.read(key: _kAccess);
  static Future<String?> getRefreshToken() => _storage.read(key: _kRefresh);

  static Future<void> saveTokens(String access, String refresh) async {
    await _storage.write(key: _kAccess, value: access);
    await _storage.write(key: _kRefresh, value: refresh);
  }

  static Future<void> clear() async {
    await _storage.delete(key: _kAccess);
    await _storage.delete(key: _kRefresh);
  }
}

class ApiClient {
  final Ref _ref;
  late final Dio _dio;
  bool _refreshing = false;
  VoidCallback? onUnauthorized;

  ApiClient(this._ref) {
    _dio = Dio(BaseOptions(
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
        options.baseUrl = _ref.read(serverConfigProvider);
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
            await TokenStore.clear();
            onUnauthorized?.call();
          }
        }
        handler.next(err);
      },
    ));
  }

  Future<bool> _tryRefreshToken() async {
    if (_refreshing) return false;
    _refreshing = true;
    try {
      final refreshToken = await TokenStore.getRefreshToken();
      if (refreshToken == null || refreshToken.isEmpty) return false;
      final baseUrl = _ref.read(serverConfigProvider);
      final bare = Dio(BaseOptions(baseUrl: baseUrl));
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
        return 'Không thể kết nối máy chủ (${_ref.read(serverConfigProvider)}). Kiểm tra cấu hình Server.';
      default:
        return 'Lỗi hệ thống (HTTP ${e.response?.statusCode ?? "?"})';
    }
  }

  Future<dynamic> get(String path, {Map<String, dynamic>? query}) async {
    try {
      final res = await _dio.get(path, queryParameters: query);
      return res.data;
    } on DioException catch (e) {
      throw ApiException(_extractError(e), statusCode: e.response?.statusCode);
    }
  }

  Future<dynamic> post(String path, {dynamic data, Map<String, dynamic>? query}) async {
    try {
      final res = await _dio.post(path, data: data, queryParameters: query);
      return res.data;
    } on DioException catch (e) {
      throw ApiException(_extractError(e), statusCode: e.response?.statusCode);
    }
  }

  Future<dynamic> put(String path, {dynamic data, Map<String, dynamic>? query}) async {
    try {
      final res = await _dio.put(path, data: data, queryParameters: query);
      return res.data;
    } on DioException catch (e) {
      throw ApiException(_extractError(e), statusCode: e.response?.statusCode);
    }
  }

  Future<dynamic> patch(String path, {dynamic data, Map<String, dynamic>? query}) async {
    try {
      final res = await _dio.patch(path, data: data, queryParameters: query);
      return res.data;
    } on DioException catch (e) {
      throw ApiException(_extractError(e), statusCode: e.response?.statusCode);
    }
  }

  Future<dynamic> delete(String path, {Map<String, dynamic>? query}) async {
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

final apiClientProvider = Provider<ApiClient>((ref) => ApiClient(ref));
