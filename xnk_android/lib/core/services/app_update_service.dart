import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';
import '../config/server_config.dart';
import '../network/api_client.dart';

const _kAppInfoChannel = MethodChannel('imexn/app_info');

class AppVersionInfo {
  final String versionName;
  final int versionCode;

  const AppVersionInfo({
    required this.versionName,
    required this.versionCode,
  });

  String get displayLabel => 'v$versionName (Build $versionCode)';
  String get shortLabel => 'v$versionName (b$versionCode)';
}

class AppReleaseInfo {
  final String versionName;
  final int versionCode;
  final String fileName;
  final int fileSizeBytes;
  final String sha256;
  final String releaseNotes;
  final DateTime? publishedAtUtc;
  final String downloadUrl;

  const AppReleaseInfo({
    required this.versionName,
    required this.versionCode,
    required this.fileName,
    required this.fileSizeBytes,
    required this.sha256,
    required this.releaseNotes,
    required this.publishedAtUtc,
    required this.downloadUrl,
  });

  factory AppReleaseInfo.fromJson(Map<String, dynamic> json) {
    final rawDate = json['publishedAtUtc']?.toString();
    return AppReleaseInfo(
      versionName: (json['versionName'] ?? '1.0.0').toString().trim(),
      versionCode: int.tryParse('${json['versionCode'] ?? 0}') ?? 0,
      fileName: (json['fileName'] ?? '').toString().trim(),
      fileSizeBytes: int.tryParse('${json['fileSizeBytes'] ?? 0}') ?? 0,
      sha256: (json['sha256'] ?? '').toString().trim(),
      releaseNotes: (json['releaseNotes'] ?? '').toString().trim(),
      publishedAtUtc: rawDate != null ? DateTime.tryParse(rawDate) : null,
      downloadUrl: (json['downloadUrl'] ?? '/api/app/android/download/latest')
          .toString()
          .trim(),
    );
  }

  String get displayLabel => 'v$versionName (Build $versionCode)';
  String get formattedSize {
    if (fileSizeBytes <= 0) return '—';
    final mb = fileSizeBytes / (1024 * 1024);
    return '${mb.toStringAsFixed(1)} MB';
  }
}

class AppUpdateCheckResult {
  final AppVersionInfo current;
  final AppReleaseInfo? latest;
  final List<AppReleaseInfo> releases;
  final bool hasUpdate;
  final int maxStored;

  const AppUpdateCheckResult({
    required this.current,
    required this.latest,
    required this.releases,
    required this.hasUpdate,
    required this.maxStored,
  });
}

class AppUpdateState {
  final bool checking;
  final AppUpdateCheckResult? result;
  final String? error;
  final bool autoPrompted;

  const AppUpdateState({
    this.checking = false,
    this.result,
    this.error,
    this.autoPrompted = false,
  });

  bool get hasUpdate => result?.hasUpdate == true && result?.latest != null;

  AppUpdateState copyWith({
    bool? checking,
    AppUpdateCheckResult? result,
    String? error,
    bool clearError = false,
    bool? autoPrompted,
  }) {
    return AppUpdateState(
      checking: checking ?? this.checking,
      result: result ?? this.result,
      error: clearError ? null : (error ?? this.error),
      autoPrompted: autoPrompted ?? this.autoPrompted,
    );
  }
}

class AppUpdateService {
  static AppVersionInfo? _cachedVersion;

  static Future<AppVersionInfo> getCurrentVersion() async {
    if (_cachedVersion != null) return _cachedVersion!;
    try {
      final raw = await _kAppInfoChannel.invokeMapMethod<String, dynamic>(
        'getAppInfo',
      );
      if (raw != null) {
        _cachedVersion = AppVersionInfo(
          versionName: (raw['versionName'] ?? '1.0.0').toString(),
          versionCode: int.tryParse('${raw['versionCode'] ?? 1}') ?? 1,
        );
        return _cachedVersion!;
      }
    } catch (_) {
      // Fallback for unit tests or non-Android hosts
    }
    return const AppVersionInfo(versionName: '1.0.0', versionCode: 1);
  }

  /// So sánh phiên bản: ưu tiên versionCode (build), nếu bằng nhau mới so semver major.minor.patch.
  static bool isRemoteNewer(AppVersionInfo current, AppReleaseInfo remote) {
    if (remote.versionCode > 0 && current.versionCode > 0) {
      if (remote.versionCode != current.versionCode) {
        return remote.versionCode > current.versionCode;
      }
    }
    final cur = _parseSemVer(current.versionName);
    final rem = _parseSemVer(remote.versionName);
    for (int i = 0; i < 3; i++) {
      if (rem[i] != cur[i]) return rem[i] > cur[i];
    }
    return false;
  }

  static List<int> _parseSemVer(String raw) {
    final cleaned = raw.trim().replaceFirst(RegExp(r'^[vV]'), '').split('+')[0];
    final parts = cleaned.split('.');
    return List<int>.generate(3, (i) {
      if (i >= parts.length) return 0;
      return int.tryParse(parts[i].replaceAll(RegExp(r'[^0-9]'), '')) ?? 0;
    });
  }

  static Future<AppUpdateCheckResult> checkForUpdate(ApiClient api) async {
    final current = await getCurrentVersion();
    final res = await api.get('/api/app/android/latest');
    final data = (res is Map && res['data'] is Map)
        ? Map<String, dynamic>.from(res['data'] as Map)
        : <String, dynamic>{};

    final rawLatest = data['latest'];
    final latest = rawLatest is Map
        ? AppReleaseInfo.fromJson(Map<String, dynamic>.from(rawLatest))
        : null;

    final rawList = data['releases'];
    final releases = <AppReleaseInfo>[];
    if (rawList is List) {
      for (final item in rawList) {
        if (item is Map) {
          releases.add(
            AppReleaseInfo.fromJson(Map<String, dynamic>.from(item)),
          );
        }
      }
    }

    final maxStored = int.tryParse('${data['maxStored'] ?? 3}') ?? 3;
    final hasUpdate = latest != null && isRemoteNewer(current, latest);

    return AppUpdateCheckResult(
      current: current,
      latest: latest,
      releases: releases,
      hasUpdate: hasUpdate,
      maxStored: maxStored,
    );
  }

  static Future<String?> computeFileSha256(String filePath) async {
    try {
      final hash = await _kAppInfoChannel.invokeMethod<String>(
        'sha256File',
        {'path': filePath},
      );
      return hash?.trim().toLowerCase();
    } catch (_) {
      return null;
    }
  }

  /// So sánh mã SHA-256 kỳ vọng (64 hex) với mã thực tế của file APK tải về.
  static bool isSha256Match(String expectedHex, String? actualHex) {
    final exp = expectedHex.trim().toLowerCase();
    if (exp.isEmpty) return true;
    final act = (actualHex ?? '').trim().toLowerCase();
    return act.length == 64 && act == exp;
  }

  /// Tính độ lệch khởi đầu hợp lệ để hỗ trợ HTTP Range Resume khi rớt mạng giữa chừng.
  static int resolveResumeOffset(int existingPartBytes, int expectedTotalBytes) {
    if (existingPartBytes <= 0) return 0;
    if (expectedTotalBytes > 0 && existingPartBytes >= expectedTotalBytes) {
      return 0;
    }
    return existingPartBytes;
  }

  static Future<File> downloadApk(
    AppReleaseInfo release, {
    required void Function(int received, int total) onProgress,
    CancelToken? cancelToken,
  }) async {
    final dir = await getTemporaryDirectory();

    final safeName =
        release.fileName.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
    final finalName = 'imexn_update_$safeName';
    final partName = '$finalName.part';
    final finalPath = '${dir.path}${Platform.pathSeparator}$finalName';
    final partPath = '${dir.path}${Platform.pathSeparator}$partName';

    // Dọn file APK cũ của các bản phát hành khác; giữ lại .part của đúng bản đang tải để hỗ trợ Resume
    try {
      for (final entity in dir.listSync()) {
        if (entity is File) {
          final name = entity.path.split(Platform.pathSeparator).last;
          if (name.startsWith('imexn_update_') && name != partName) {
            entity.deleteSync();
          }
        }
      }
    } catch (_) {}

    final partFile = File(partPath);
    int resumeOffset = 0;
    if (partFile.existsSync()) {
      final existingLen = partFile.lengthSync();
      resumeOffset = resolveResumeOffset(existingLen, release.fileSizeBytes);
      if (resumeOffset == 0) {
        try {
          partFile.deleteSync();
        } catch (_) {}
      }
    }

    final fullUrl = release.downloadUrl.startsWith('http')
        ? release.downloadUrl
        : '$kProductionServerUrl${release.downloadUrl}';

    final dio = Dio(BaseOptions(
      connectTimeout: const Duration(seconds: 20),
      receiveTimeout: const Duration(minutes: 5),
      followRedirects: true,
    ));

    final reqHeaders = <String, dynamic>{};
    if (resumeOffset > 0) {
      reqHeaders['Range'] = 'bytes=$resumeOffset-';
    }

    final response = await dio.get<ResponseBody>(
      fullUrl,
      cancelToken: cancelToken,
      options: Options(
        responseType: ResponseType.stream,
        headers: reqHeaders,
        validateStatus: (status) =>
            status != null && (status == 200 || status == 206 || status == 416),
      ),
    );

    if (response.statusCode == 416) {
      // Range không hợp lệ -> xóa .part và tải lại sạch từ đầu
      if (partFile.existsSync()) partFile.deleteSync();
      return downloadApk(
        release,
        onProgress: onProgress,
        cancelToken: cancelToken,
      );
    }

    final isPartial = response.statusCode == 206 && resumeOffset > 0;
    int received = isPartial ? resumeOffset : 0;
    final contentLength =
        int.tryParse(response.headers.value(Headers.contentLengthHeader) ?? '') ??
            -1;
    final total = release.fileSizeBytes > 0
        ? release.fileSizeBytes
        : (contentLength > 0 ? received + contentLength : 0);

    final raf = partFile.openSync(
      mode: isPartial ? FileMode.append : FileMode.write,
    );
    var lastEmitMs = 0;
    onProgress(received, total);

    try {
      final stream = response.data?.stream;
      if (stream == null) {
        throw Exception('Máy chủ không trả về luồng dữ liệu APK.');
      }
      await for (final chunk in stream) {
        if (cancelToken?.isCancelled == true) {
          throw DioException.requestCancelled(
            requestOptions: response.requestOptions,
            reason: 'Cancelled by user',
          );
        }
        raf.writeFromSync(chunk);
        received += chunk.length;
        final nowMs = DateTime.now().millisecondsSinceEpoch;
        if (nowMs - lastEmitMs >= 80 || (total > 0 && received >= total)) {
          lastEmitMs = nowMs;
          onProgress(received, total);
        }
      }
      raf.flushSync();
    } on DioException catch (e) {
      if (CancelToken.isCancel(e) && partFile.existsSync()) {
        try {
          partFile.deleteSync();
        } catch (_) {}
      }
      // Lưu ý: nếu rớt mạng giữa chừng, giữ nguyên .part để lần bấm tiếp theo resume ngay
      rethrow;
    } finally {
      raf.closeSync();
    }

    if (!partFile.existsSync()) {
      throw Exception('Tải tệp APK không hoàn tất.');
    }

    final actualSize = partFile.lengthSync();
    if (actualSize < 1024 ||
        (release.fileSizeBytes > 0 && actualSize != release.fileSizeBytes)) {
      partFile.deleteSync();
      throw Exception(
        'Dung lượng tệp tải về không khớp (${(actualSize / 1048576).toStringAsFixed(1)} MB). Vui lòng thử lại.',
      );
    }

    // 1) Xác thực chữ ký đầu tệp ZIP/APK (PK\x03\x04)
    final hdrRaf = partFile.openSync();
    try {
      final header = hdrRaf.readSync(4);
      if (header.length < 4 ||
          header[0] != 0x50 ||
          header[1] != 0x4B ||
          header[2] != 0x03 ||
          header[3] != 0x04) {
        throw Exception('Tệp tải về không phải định dạng APK hợp lệ.');
      }
    } finally {
      hdrRaf.closeSync();
    }

    // 2) Xác thực toàn vẹn SHA-256 phần cứng (Android MessageDigest) trước khi mở trình cài đặt
    if (release.sha256.trim().isNotEmpty) {
      final actualSha = await computeFileSha256(partPath);
      if (actualSha != null && !isSha256Match(release.sha256, actualSha)) {
        partFile.deleteSync();
        throw Exception(
          'Mã kiểm tra SHA-256 không khớp (tệp APK có thể bị lỗi khi truyền tải). Vui lòng tải lại.',
        );
      }
    }

    final target = File(finalPath);
    if (target.existsSync()) target.deleteSync();
    return partFile.renameSync(finalPath);
  }

  static Future<OpenResult> launchInstaller(String apkPath) {
    return OpenFilex.open(
      apkPath,
      type: 'application/vnd.android.package-archive',
    );
  }
}

class AppUpdateNotifier extends StateNotifier<AppUpdateState> {
  final Ref _ref;

  AppUpdateNotifier(this._ref) : super(const AppUpdateState());

  Future<AppUpdateCheckResult?> check({bool silent = false}) async {
    if (state.checking) return state.result;
    state = state.copyWith(checking: true, clearError: true);
    try {
      final result = await AppUpdateService.checkForUpdate(
        _ref.read(apiClientProvider),
      );
      state = state.copyWith(checking: false, result: result, clearError: true);
      return result;
    } catch (e) {
      final msg = e.toString();
      state = state.copyWith(
        checking: false,
        error: silent ? null : msg,
      );
      return null;
    }
  }

  void markAutoPrompted() {
    if (!state.autoPrompted) {
      state = state.copyWith(autoPrompted: true);
    }
  }
}

final appUpdateProvider =
    StateNotifierProvider<AppUpdateNotifier, AppUpdateState>((ref) {
  return AppUpdateNotifier(ref);
});
