import 'dart:io';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:open_filex/open_filex.dart';
import 'package:path_provider/path_provider.dart';
import '../config/server_config.dart';
import '../network/api_client.dart';
import '../theme/app_theme.dart';
import '../widgets/common_widgets.dart';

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

  static Future<File> downloadApk(
    AppReleaseInfo release, {
    required void Function(int received, int total) onProgress,
    CancelToken? cancelToken,
  }) async {
    final dir = await getTemporaryDirectory();

    // Dọn file APK tải tạm từ các lần cập nhật trước để không tốn bộ nhớ máy
    try {
      for (final entity in dir.listSync()) {
        if (entity is File &&
            entity.path.split(Platform.pathSeparator).last.startsWith('imexn_update_')) {
          entity.deleteSync();
        }
      }
    } catch (_) {}

    final safeName =
        release.fileName.replaceAll(RegExp(r'[^a-zA-Z0-9._-]'), '_');
    final finalPath =
        '${dir.path}${Platform.pathSeparator}imexn_update_$safeName';
    final partPath = '$finalPath.part';

    final fullUrl = release.downloadUrl.startsWith('http')
        ? release.downloadUrl
        : '$kProductionServerUrl${release.downloadUrl}';

    final dio = Dio(BaseOptions(
      connectTimeout: const Duration(seconds: 20),
      receiveTimeout: const Duration(minutes: 5),
      followRedirects: true,
    ));

    await dio.download(
      fullUrl,
      partPath,
      cancelToken: cancelToken,
      deleteOnError: true,
      onReceiveProgress: (received, total) {
        final effectiveTotal = total > 0 ? total : release.fileSizeBytes;
        onProgress(received, effectiveTotal);
      },
    );

    final partFile = File(partPath);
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

    // Xác thực chữ ký đầu tệp ZIP/APK (PK\x03\x04)
    final raf = partFile.openSync();
    try {
      final header = raf.readSync(4);
      if (header.length < 4 ||
          header[0] != 0x50 ||
          header[1] != 0x4B ||
          header[2] != 0x03 ||
          header[3] != 0x04) {
        throw Exception('Tệp tải về không phải định dạng APK hợp lệ.');
      }
    } finally {
      raf.closeSync();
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

Future<void> showAppUpdateSheet(
  BuildContext context,
  WidgetRef ref, {
  AppUpdateCheckResult? initialResult,
}) async {
  AppUpdateCheckResult? result =
      initialResult ?? ref.read(appUpdateProvider).result;
  bool loading = result == null;
  String? errorMsg;
  bool downloading = false;
  double progress = 0;
  int receivedBytes = 0;
  int totalBytes = 0;
  String? downloadedPath;
  String? installNotice;
  CancelToken? cancelToken;

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    isDismissible: true,
    builder: (ctx) {
      bool initTriggered = false;
      return StatefulBuilder(
        builder: (ctx, setModal) {
          Future<void> runCheck() async {
            setModal(() {
              loading = true;
              errorMsg = null;
            });
            final r = await ref.read(appUpdateProvider.notifier).check();
            if (!ctx.mounted) return;
            setModal(() {
              loading = false;
              result = r ?? ref.read(appUpdateProvider).result;
              errorMsg = r == null
                  ? (ref.read(appUpdateProvider).error ??
                      'Không kiểm tra được phiên bản từ máy chủ.')
                  : null;
            });
          }

          Future<void> startDownloadAndInstall(AppReleaseInfo release) async {
            cancelToken = CancelToken();
            setModal(() {
              downloading = true;
              progress = 0;
              receivedBytes = 0;
              totalBytes = release.fileSizeBytes;
              errorMsg = null;
              installNotice = null;
            });

            try {
              final file = await AppUpdateService.downloadApk(
                release,
                cancelToken: cancelToken,
                onProgress: (rec, tot) {
                  if (!ctx.mounted) return;
                  setModal(() {
                    receivedBytes = rec;
                    totalBytes = tot;
                    progress = tot > 0 ? (rec / tot).clamp(0.0, 1.0) : 0.0;
                  });
                },
              );
              if (!ctx.mounted) return;
              setModal(() {
                downloading = false;
                progress = 1.0;
                downloadedPath = file.path;
              });

              final openRes = await AppUpdateService.launchInstaller(file.path);
              if (!ctx.mounted) return;
              if (openRes.type == ResultType.done) {
                setModal(() {
                  installNotice =
                      'Đã mở trình cài đặt Android. Nếu máy hỏi quyền cài ứng dụng không xác định, hãy bật cho IMEX N rồi bấm lại nút bên dưới.';
                });
              } else {
                setModal(() {
                  installNotice =
                      'Đã tải xong APK. Hãy cấp quyền "Cài đặt ứng dụng không xác định" cho IMEX N rồi bấm Mở trình cài đặt (${openRes.message}).';
                });
              }
            } on DioException catch (e) {
              if (!ctx.mounted) return;
              if (CancelToken.isCancel(e)) {
                setModal(() {
                  downloading = false;
                  errorMsg = 'Đã hủy tải bản cập nhật.';
                });
              } else {
                setModal(() {
                  downloading = false;
                  errorMsg =
                      'Lỗi tải APK: ${e.message ?? 'Kiểm tra kết nối mạng'}';
                });
              }
            } catch (e) {
              if (!ctx.mounted) return;
              setModal(() {
                downloading = false;
                errorMsg = e.toString().replaceFirst('Exception: ', '');
              });
            }
          }

          if (!initTriggered && loading) {
            initTriggered = true;
            Future.microtask(runCheck);
          }

          final latest = result?.latest;
          final current = result?.current;
          final hasUpdate = result?.hasUpdate == true && latest != null;
          final dateFmt = DateFormat('dd/MM/yyyy HH:mm');

          return Padding(
            padding: EdgeInsets.fromLTRB(
              18,
              0,
              18,
              MediaQuery.of(ctx).viewInsets.bottom + 24,
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  XnkSheetHeader(
                    icon: hasUpdate
                        ? LucideIcons.download
                        : LucideIcons.shieldCheck,
                    title: hasUpdate
                        ? 'Có phiên bản IMEX N mới'
                        : 'Cập nhật ứng dụng IMEX N',
                    subtitle: hasUpdate
                        ? 'Tải trực tiếp từ máy chủ VPS và cập nhật ngay trên máy.'
                        : 'Kiểm tra & cài đặt bản phát hành mới nhất từ VPS.',
                  ),
                  if (loading) ...[
                    const Padding(
                      padding: EdgeInsets.symmetric(vertical: 28),
                      child: Center(
                        child: Column(
                          children: [
                            CircularProgressIndicator(strokeWidth: 2.4),
                            SizedBox(height: 12),
                            Text('Đang kiểm tra phiên bản trên máy chủ...'),
                          ],
                        ),
                      ),
                    ),
                  ] else ...[
                    if (current != null)
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(13),
                        decoration: BoxDecoration(
                          color: hasUpdate
                              ? AppColors.emeraldBg(ctx)
                              : AppColors.subtle(ctx),
                          borderRadius: BorderRadius.circular(12),
                          border: Border.all(
                            color: hasUpdate
                                ? AppColors.teal(ctx).withValues(alpha: 0.35)
                                : AppColors.border(ctx),
                          ),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      Text(
                                        'Đang cài đặt',
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w600,
                                          color: AppColors.muted(ctx),
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        current.displayLabel,
                                        style: AppTheme.mono(
                                          size: 13,
                                          weight: FontWeight.w700,
                                          color: AppColors.text(ctx),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                                Icon(
                                  LucideIcons.arrowRight,
                                  size: 16,
                                  color: AppColors.muted(ctx),
                                ),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.end,
                                    children: [
                                      Text(
                                        'Trên máy chủ VPS',
                                        style: TextStyle(
                                          fontSize: 11,
                                          fontWeight: FontWeight.w600,
                                          color: AppColors.muted(ctx),
                                        ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        latest != null
                                            ? latest.displayLabel
                                            : 'Chưa phát hành',
                                        style: AppTheme.mono(
                                          size: 13,
                                          weight: FontWeight.w800,
                                          color: hasUpdate
                                              ? AppColors.teal(ctx)
                                              : AppColors.text(ctx),
                                        ),
                                      ),
                                    ],
                                  ),
                                ),
                              ],
                            ),
                            if (latest != null) ...[
                              const SizedBox(height: 10),
                              Divider(height: 1, color: AppColors.border(ctx)),
                              const SizedBox(height: 8),
                              Wrap(
                                spacing: 12,
                                runSpacing: 4,
                                children: [
                                  Text(
                                    'Dung lượng: ${latest.formattedSize}',
                                    style: TextStyle(
                                      fontSize: 11.8,
                                      color: AppColors.muted(ctx),
                                    ),
                                  ),
                                  if (latest.publishedAtUtc != null)
                                    Text(
                                      'Ngày phát hành: ${dateFmt.format(latest.publishedAtUtc!.toLocal())}',
                                      style: TextStyle(
                                        fontSize: 11.8,
                                        color: AppColors.muted(ctx),
                                      ),
                                    ),
                                ],
                              ),
                              if (latest.releaseNotes.isNotEmpty) ...[
                                const SizedBox(height: 8),
                                Text(
                                  latest.releaseNotes,
                                  style: TextStyle(
                                    fontSize: 12.6,
                                    height: 1.4,
                                    color: AppColors.text(ctx),
                                  ),
                                ),
                              ],
                            ],
                          ],
                        ),
                      ),
                    if (!hasUpdate && latest != null && !downloading) ...[
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Icon(LucideIcons.circleCheck,
                              size: 16, color: AppColors.teal(ctx)),
                          const SizedBox(width: 7),
                          Expanded(
                            child: Text(
                              'Bạn đang sử dụng phiên bản mới nhất.',
                              style: TextStyle(
                                fontSize: 12.8,
                                fontWeight: FontWeight.w600,
                                color: AppColors.teal(ctx),
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                    if (downloading) ...[
                      const SizedBox(height: 14),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(999),
                        child: LinearProgressIndicator(
                          value: progress > 0 ? progress : null,
                          minHeight: 8,
                        ),
                      ),
                      const SizedBox(height: 7),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          Text(
                            'Đang tải APK (${(progress * 100).toStringAsFixed(0)}%)',
                            style: TextStyle(
                              fontSize: 12.2,
                              fontWeight: FontWeight.w600,
                              color: AppColors.text(ctx),
                            ),
                          ),
                          Text(
                            totalBytes > 0
                                ? '${(receivedBytes / 1048576).toStringAsFixed(1)} / ${(totalBytes / 1048576).toStringAsFixed(1)} MB'
                                : '${(receivedBytes / 1048576).toStringAsFixed(1)} MB',
                            style: AppTheme.mono(
                              size: 11.5,
                              color: AppColors.muted(ctx),
                            ),
                          ),
                        ],
                      ),
                    ],
                    if (installNotice != null) ...[
                      const SizedBox(height: 10),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(11),
                        decoration: BoxDecoration(
                          color: AppColors.primarySoft(ctx),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          installNotice!,
                          style: TextStyle(
                            fontSize: 12.2,
                            height: 1.4,
                            color: AppColors.text(ctx),
                          ),
                        ),
                      ),
                    ],
                    if (errorMsg != null) ...[
                      const SizedBox(height: 10),
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.all(11),
                        decoration: BoxDecoration(
                          color: AppColors.crimsonBg(ctx),
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          errorMsg!,
                          style: TextStyle(
                            fontSize: 12.2,
                            fontWeight: FontWeight.w600,
                            color: AppColors.danger(ctx),
                          ),
                        ),
                      ),
                    ],
                    if ((result?.releases.length ?? 0) > 1 && !downloading) ...[
                      const SizedBox(height: 14),
                      Text(
                        'Các bản APK đang lưu trên VPS (tối đa ${result!.maxStored} bản)',
                        style: TextStyle(
                          fontSize: 11.2,
                          fontWeight: FontWeight.w700,
                          color: AppColors.muted(ctx),
                        ),
                      ),
                      const SizedBox(height: 6),
                      ...result!.releases.map((r) => Padding(
                            padding: const EdgeInsets.only(bottom: 4),
                            child: Row(
                              children: [
                                Icon(LucideIcons.package,
                                    size: 13.5, color: AppColors.muted(ctx)),
                                const SizedBox(width: 7),
                                Expanded(
                                  child: Text(
                                    '${r.displayLabel} · ${r.formattedSize}',
                                    style: AppTheme.mono(
                                      size: 11.5,
                                      color: AppColors.text(ctx),
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          )),
                    ],
                    const SizedBox(height: 16),
                    if (downloading)
                      SizedBox(
                        width: double.infinity,
                        child: OutlinedButton.icon(
                          onPressed: () => cancelToken?.cancel(),
                          icon: const Icon(LucideIcons.x, size: 16),
                          label: const Text('Hủy tải xuống'),
                        ),
                      )
                    else if (downloadedPath != null)
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: () => Navigator.pop(ctx),
                              child: const Text('Đóng'),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            flex: 2,
                            child: FilledButton.icon(
                              onPressed: () =>
                                  AppUpdateService.launchInstaller(
                                      downloadedPath!),
                              icon: const Icon(LucideIcons.packageCheck,
                                  size: 16),
                              label: const Text('Mở trình cài đặt APK'),
                            ),
                          ),
                        ],
                      )
                    else if (hasUpdate)
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: () => Navigator.pop(ctx),
                              child: const Text('Để sau'),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            flex: 2,
                            child: FilledButton.icon(
                              onPressed: () => startDownloadAndInstall(latest),
                              icon: const Icon(LucideIcons.download, size: 16),
                              label: const Text('Tải & Cập nhật ngay'),
                            ),
                          ),
                        ],
                      )
                    else
                      Row(
                        children: [
                          Expanded(
                            child: OutlinedButton(
                              onPressed: () => Navigator.pop(ctx),
                              child: const Text('Đóng'),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: FilledButton.icon(
                              onPressed: runCheck,
                              icon: const Icon(LucideIcons.refreshCw, size: 15),
                              label: const Text('Kiểm tra lại'),
                            ),
                          ),
                        ],
                      ),
                  ],
                ],
              ),
            ),
          );
        },
      );
    },
  );
}
