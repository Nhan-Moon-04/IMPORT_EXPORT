import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

class ServerPreset {
  final String id;
  final String label;
  final String subtitle;
  final String url;

  const ServerPreset({
    required this.id,
    required this.label,
    required this.subtitle,
    required this.url,
  });
}

const kServerPresets = <ServerPreset>[
  ServerPreset(
    id: 'adb_local',
    label: 'Local (ADB Reverse)',
    subtitle: 'Điện thoại thật kết nối cáp / ADB Wi-Fi',
    url: 'http://127.0.0.1:5000',
  ),
  ServerPreset(
    id: 'emulator',
    label: 'Android Emulator',
    subtitle: 'Máy ảo Android Studio kết nối máy chủ local',
    url: 'http://10.0.2.2:5000',
  ),
  ServerPreset(
    id: 'lan',
    label: 'Mạng LAN Wi-Fi',
    subtitle: 'Đổi IP máy tính chạy Backend cùng mạng Wi-Fi',
    url: 'http://192.168.1.10:5000',
  ),
  ServerPreset(
    id: 'vps',
    label: 'VPS Production',
    subtitle: 'Tên miền HTTPS khi triển khai lên VPS',
    url: 'https://api.imexn.vn',
  ),
];

const _kServerUrlKey = 'xnk_api_base_url';
const _kDefaultServerUrl = 'http://127.0.0.1:5000';

class ServerPingResult {
  final bool reachable;
  final int latencyMs;
  final String message;

  const ServerPingResult({
    required this.reachable,
    required this.latencyMs,
    required this.message,
  });
}

class ServerConfigNotifier extends StateNotifier<String> {
  ServerConfigNotifier() : super(_kDefaultServerUrl) {
    _load();
  }

  Future<void> _load() async {
    final prefs = await SharedPreferences.getInstance();
    final saved = prefs.getString(_kServerUrlKey);
    if (saved != null && saved.trim().isNotEmpty) {
      state = _normalizeUrl(saved);
    }
  }

  static String _normalizeUrl(String raw) {
    var u = raw.trim();
    if (u.isEmpty) return _kDefaultServerUrl;
    if (!u.startsWith('http://') && !u.startsWith('https://')) {
      u = 'http://$u';
    }
    while (u.endsWith('/')) {
      u = u.substring(0, u.length - 1);
    }
    return u;
  }

  Future<void> setServerUrl(String url) async {
    final normalized = _normalizeUrl(url);
    state = normalized;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kServerUrlKey, normalized);
  }

  static Future<ServerPingResult> testConnection(String rawUrl) async {
    final url = _normalizeUrl(rawUrl);
    final sw = Stopwatch()..start();
    final dio = Dio(BaseOptions(
      baseUrl: url,
      connectTimeout: const Duration(seconds: 5),
      receiveTimeout: const Duration(seconds: 5),
      validateStatus: (_) => true,
    ));
    try {
      final res = await dio.get('/api/auth/me');
      sw.stop();
      final code = res.statusCode ?? 0;
      if (code > 0 && code < 500) {
        return ServerPingResult(
          reachable: true,
          latencyMs: sw.elapsedMilliseconds,
          message: 'Kết nối máy chủ thành công (HTTP $code · ${sw.elapsedMilliseconds} ms)',
        );
      }
      return ServerPingResult(
        reachable: false,
        latencyMs: sw.elapsedMilliseconds,
        message: 'Máy chủ phản hồi lỗi HTTP $code',
      );
    } on DioException catch (e) {
      sw.stop();
      final detail = e.type == DioExceptionType.connectionTimeout
          ? 'Quá thời gian chờ kết nối (5s)'
          : e.type == DioExceptionType.connectionError
              ? 'Không thể kết nối tới $url'
              : (e.message ?? 'Lỗi mạng');
      return ServerPingResult(
        reachable: false,
        latencyMs: sw.elapsedMilliseconds,
        message: detail,
      );
    } catch (e) {
      sw.stop();
      return ServerPingResult(
        reachable: false,
        latencyMs: sw.elapsedMilliseconds,
        message: 'Lỗi kiểm tra: $e',
      );
    }
  }
}

final serverConfigProvider =
    StateNotifierProvider<ServerConfigNotifier, String>((ref) {
  return ServerConfigNotifier();
});
