import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:open_filex/open_filex.dart';
import '../widgets/ui.dart';
import 'app_update_service.dart';

Future<void> showAppUpdateSheet(
  BuildContext context,
  WidgetRef ref, {
  AppUpdateCheckResult? initialResult,
}) {
  return showXSheet<void>(
    context,
    title: 'Cập nhật ứng dụng',
    builder: (_) => _AppUpdateSheetBody(initialResult: initialResult),
  );
}

class _AppUpdateSheetBody extends ConsumerStatefulWidget {
  final AppUpdateCheckResult? initialResult;
  const _AppUpdateSheetBody({this.initialResult});

  @override
  ConsumerState<_AppUpdateSheetBody> createState() => _AppUpdateSheetBodyState();
}

class _AppUpdateSheetBodyState extends ConsumerState<_AppUpdateSheetBody> {
  AppUpdateCheckResult? _result;
  bool _loading = false;
  bool _downloading = false;
  double _progress = 0;
  int _received = 0;
  int _total = 0;
  String? _downloadedPath;
  String? _error;
  String? _notice;
  CancelToken? _cancelToken;

  @override
  void initState() {
    super.initState();
    _result = widget.initialResult ?? ref.read(appUpdateProvider).result;
    if (_result == null) {
      WidgetsBinding.instance.addPostFrameCallback((_) => _check());
    }
  }

  @override
  void dispose() {
    _cancelToken?.cancel();
    super.dispose();
  }

  Future<void> _check() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final res = await ref.read(appUpdateProvider.notifier).check(silent: false);
    if (!mounted) return;
    setState(() {
      _loading = false;
      if (res != null) {
        _result = res;
      } else {
        _error = ref.read(appUpdateProvider).error ?? 'Không kiểm tra được phiên bản mới.';
      }
    });
  }

  Future<void> _download(AppReleaseInfo release) async {
    _cancelToken = CancelToken();
    setState(() {
      _downloading = true;
      _progress = 0;
      _received = 0;
      _total = release.fileSizeBytes;
      _error = null;
      _notice = null;
    });
    try {
      final file = await AppUpdateService.downloadApk(
        release,
        cancelToken: _cancelToken,
        onProgress: (r, t) {
          if (!mounted) return;
          setState(() {
            _received = r;
            _total = t > 0 ? t : release.fileSizeBytes;
            _progress = _total > 0 ? (r / _total).clamp(0.0, 1.0) : 0;
          });
        },
      );
      if (!mounted) return;
      setState(() {
        _downloading = false;
        _downloadedPath = file.path;
        _progress = 1;
      });
      await _install(file.path);
    } on DioException catch (e) {
      if (!mounted) return;
      setState(() {
        _downloading = false;
        if (CancelToken.isCancel(e)) {
          _notice = 'Đã huỷ tải xuống.';
        } else {
          _error = 'Tải tệp thất bại. Kiểm tra mạng và thử lại (tiến độ đã tải được giữ lại).';
        }
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _downloading = false;
        _error = e.toString();
      });
    }
  }

  Future<void> _install(String path) async {
    final res = await AppUpdateService.launchInstaller(path);
    if (!mounted) return;
    if (res.type != ResultType.done) {
      setState(() {
        _notice = 'Nếu Android chặn cài đặt, hãy bật quyền "Cài ứng dụng không rõ nguồn gốc" cho IMEX N trong Cài đặt rồi bấm cài lại.';
      });
    } else {
      setState(() => _notice = 'Đã mở trình cài đặt APK.');
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final res = _result;
    final latest = res?.latest;

    return ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(20, 12, 20, 28), children: [
      if (_loading)
        const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
      else if (_error != null && res == null)
        XError(message: _error!, onRetry: _check)
      else if (res != null) ...[
        XSection(
          title: 'Thông tin phiên bản',
          padding: EdgeInsets.zero,
          child: InfoList([
            InfoRow('Đang cài đặt', res.current.displayLabel, numeric: true),
            InfoRow(
              'Bản mới nhất',
              latest == null ? 'Chưa phát hành trên máy chủ' : latest.displayLabel,
              numeric: true,
              valueColor: res.hasUpdate ? c.export : c.text,
            ),
            if (latest != null) ...[
              InfoRow('Dung lượng', fmtFileSize(latest.fileSizeBytes), numeric: true),
              InfoRow('Ngày phát hành', fmtDateTime(latest.publishedAtUtc)),
            ],
          ]),
        ),
        if (latest != null && latest.releaseNotes.trim().isNotEmpty) ...[
          const SizedBox(height: 14),
          XCard(
            color: c.subtle,
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Ghi chú bản phát hành', style: context.tt.titleSmall),
              const SizedBox(height: 6),
              Text(latest.releaseNotes, style: context.tt.bodySmall?.copyWith(color: c.textSub)),
            ]),
          ),
        ],
        if (_error != null) ...[
          const SizedBox(height: 12),
          XBanner(tone: Tone.danger, message: _error!),
        ],
        if (_notice != null) ...[
          const SizedBox(height: 12),
          XBanner(tone: Tone.primary, message: _notice!),
        ],
        if (_downloading) ...[
          const SizedBox(height: 16),
          LinearProgressIndicator(value: _progress > 0 ? _progress : null, minHeight: 6, borderRadius: BorderRadius.circular(4)),
          const SizedBox(height: 6),
          Row(children: [
            Text('${fmtFileSize(_received)} / ${fmtFileSize(_total)}', style: AppTheme.num(size: 12.5, color: c.muted)),
            const Spacer(),
            Text('${(_progress * 100).round()}%', style: AppTheme.num(size: 12.5, weight: FontWeight.w700, color: c.primary)),
          ]),
          const SizedBox(height: 12),
          XButton(label: 'Huỷ tải xuống', outlined: true, danger: true, onPressed: () => _cancelToken?.cancel()),
        ] else ...[
          const SizedBox(height: 16),
          if (_downloadedPath != null)
            XButton(
              label: 'Mở trình cài đặt APK',
              icon: LucideIcons.packageCheck,
              onPressed: () => _install(_downloadedPath!),
            )
          else if (res.hasUpdate && latest != null)
            XButton(
              label: 'Tải & cài đặt ${latest.versionName}',
              icon: LucideIcons.download,
              onPressed: () => _download(latest),
            )
          else
            const XBanner(tone: Tone.export, message: 'Bạn đang dùng phiên bản mới nhất.'),
          const SizedBox(height: 10),
          XButton(label: 'Kiểm tra lại', icon: LucideIcons.refreshCw, outlined: true, onPressed: _check),
        ],
        if (res.releases.length > 1)
          XSection(
            title: 'Các bản lưu trên máy chủ (${res.releases.length}/${res.maxStored})',
            child: InfoList([
              for (final rel in res.releases)
                XListRow(
                  title: rel.displayLabel,
                  subtitle: '${fmtFileSize(rel.fileSizeBytes)} · ${fmtDate(rel.publishedAtUtc)}',
                  trailing: IconButton(
                    tooltip: 'Tải bản này',
                    icon: const Icon(LucideIcons.download, size: 18),
                    onPressed: _downloading ? null : () => _download(rel),
                  ),
                ),
            ]),
          ),
      ],
    ]);
  }
}
