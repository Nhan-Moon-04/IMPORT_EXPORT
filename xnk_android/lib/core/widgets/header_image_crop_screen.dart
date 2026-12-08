import 'dart:io';
import 'dart:math' as math;
import 'dart:ui' as ui;
import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:path_provider/path_provider.dart';
import '../theme/app_theme.dart';
import 'x_basics.dart';

/// Interactive studio cropper for Home & Login header background photos.
/// Supports free pan, 2-finger pinch + 1-hand zoom slider (1x–4x), 90° rotation,
/// horizontal/vertical flip, and live ghosted IMEX N header guide.
class HeaderImageCropScreen extends StatefulWidget {
  final File imageFile;
  final String userName;

  const HeaderImageCropScreen({
    super.key,
    required this.imageFile,
    required this.userName,
  });

  @override
  State<HeaderImageCropScreen> createState() => _HeaderImageCropScreenState();
}

class _HeaderImageCropScreenState extends State<HeaderImageCropScreen> {
  final GlobalKey _cropBoundaryKey = GlobalKey();

  ui.Image? _decodedImage;
  bool _isLoading = true;
  bool _isSaving = false;
  bool _showGuide = true;
  String? _loadError;

  double _scale = 1.0;
  Offset _offset = Offset.zero;
  int _quarterTurns = 0;
  bool _flipX = false;
  bool _flipY = false;

  double _startScale = 1.0;
  Offset _startOffset = Offset.zero;
  Offset _startFocal = Offset.zero;
  Size _lastFrameSize = const Size(360, 180);

  static const double _minScale = 1.0;
  static const double _maxScale = 4.0;
  static const double _frameAspectRatio = 2.0;

  @override
  void initState() {
    super.initState();
    _decodeImage();
  }

  Future<void> _decodeImage() async {
    try {
      final bytes = await widget.imageFile.readAsBytes();
      final codec = await ui.instantiateImageCodec(bytes);
      final frame = await codec.getNextFrame();
      if (!mounted) {
        frame.image.dispose();
        return;
      }
      setState(() {
        _decodedImage = frame.image;
        _isLoading = false;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _loadError = 'Không thể mở ảnh đã chọn';
        _isLoading = false;
      });
    }
  }

  @override
  void dispose() {
    _decodedImage?.dispose();
    super.dispose();
  }

  ({double dispW, double dispH, double maxDx, double maxDy}) _computeGeometry(
    Size frameSize,
    double scale,
    int quarterTurns,
  ) {
    final img = _decodedImage;
    if (img == null) {
      return (dispW: frameSize.width, dispH: frameSize.height, maxDx: 0, maxDy: 0);
    }
    final isOdd = quarterTurns.isOdd;
    final effW = (isOdd ? img.height : img.width).toDouble();
    final effH = (isOdd ? img.width : img.height).toDouble();
    final coverScale = math.max(frameSize.width / effW, frameSize.height / effH);
    final dispW = effW * coverScale * scale;
    final dispH = effH * coverScale * scale;
    return (
      dispW: dispW,
      dispH: dispH,
      maxDx: math.max(0.0, (dispW - frameSize.width) / 2.0),
      maxDy: math.max(0.0, (dispH - frameSize.height) / 2.0),
    );
  }

  Offset _clampOffset(Offset raw, Size frameSize, double scale, int turns) {
    final g = _computeGeometry(frameSize, scale, turns);
    return Offset(raw.dx.clamp(-g.maxDx, g.maxDx), raw.dy.clamp(-g.maxDy, g.maxDy));
  }

  void _rotateBy(int deltaTurns) {
    HapticFeedback.selectionClick();
    final nextTurns = (_quarterTurns + deltaTurns) & 3;
    setState(() {
      _quarterTurns = nextTurns;
      _offset = _clampOffset(_offset, _lastFrameSize, _scale, nextTurns);
    });
  }

  Future<void> _saveCroppedImage() async {
    if (_isSaving || _decodedImage == null) return;
    setState(() => _isSaving = true);
    try {
      final boundary = _cropBoundaryKey.currentContext?.findRenderObject() as RenderRepaintBoundary?;
      if (boundary == null) throw StateError('Crop frame not ready');

      final uiImage = await boundary.toImage(pixelRatio: 3.0);
      final byteData = await uiImage.toByteData(format: ui.ImageByteFormat.png);
      uiImage.dispose();
      if (byteData == null) throw StateError('Failed to encode image');

      final appDir = await getApplicationDocumentsDirectory();
      final ts = DateTime.now().millisecondsSinceEpoch;
      final outPath = '${appDir.path}${Platform.pathSeparator}imex_header_bg_$ts.png';
      await File(outPath).writeAsBytes(byteData.buffer.asUint8List(), flush: true);
      if (mounted) Navigator.pop(context, outPath);
    } catch (_) {
      if (mounted) {
        setState(() => _isSaving = false);
        showSnack(context, 'Không thể lưu ảnh đã cắt. Vui lòng thử lại.', error: true);
      }
    }
  }

  Widget _buildImageLayer(double dispW, double dispH, Offset offset) {
    return Transform.translate(
      offset: offset,
      child: SizedBox(
        width: dispW,
        height: dispH,
        child: Transform(
          alignment: Alignment.center,
          transform: Matrix4.diagonal3Values(_flipX ? -1.0 : 1.0, _flipY ? -1.0 : 1.0, 1.0),
          child: RotatedBox(
            quarterTurns: _quarterTurns,
            child: RawImage(image: _decodedImage, fit: BoxFit.fill, filterQuality: FilterQuality.high),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final topPad = MediaQuery.paddingOf(context).top;
    final bottomPad = MediaQuery.paddingOf(context).bottom;
    final c = context.c;

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(statusBarColor: Colors.transparent),
      child: Scaffold(
        backgroundColor: const Color(0xFF0A0F1A),
        body: Column(children: [
          Container(
            padding: EdgeInsets.fromLTRB(10, topPad + 8, 10, 10),
            color: const Color(0xFF0F1626),
            child: Row(children: [
              IconButton(
                tooltip: 'Huỷ',
                onPressed: _isSaving ? null : () => Navigator.pop(context),
                icon: const Icon(LucideIcons.x, color: Colors.white, size: 22),
              ),
              const SizedBox(width: 4),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const Text(
                    'Căn chỉnh khung ảnh nền',
                    style: TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700, color: Colors.white),
                  ),
                  Text(
                    'Kéo chọn vùng · Phóng to · Xoay · Lật',
                    style: TextStyle(fontSize: 11.5, color: Colors.white.withValues(alpha: 0.64)),
                  ),
                ]),
              ),
              IconButton(
                tooltip: _showGuide ? 'Ẩn khung chữ mẫu' : 'Hiện khung chữ mẫu',
                onPressed: () => setState(() => _showGuide = !_showGuide),
                icon: Icon(
                  _showGuide ? LucideIcons.eye : LucideIcons.eyeOff,
                  color: _showGuide ? Colors.white : Colors.white.withValues(alpha: 0.45),
                  size: 20,
                ),
              ),
            ]),
          ),

          Expanded(
            child: _isLoading
                ? const Center(child: CircularProgressIndicator(color: Colors.white))
                : _loadError != null
                    ? Center(child: Text(_loadError!, style: const TextStyle(color: Colors.white70)))
                    : LayoutBuilder(builder: (ctx, box) {
                        final frameW = (box.maxWidth - 28).clamp(220.0, 520.0);
                        final frameH = (frameW / _frameAspectRatio).clamp(110.0, box.maxHeight - 40);
                        final frameSize = Size(frameW, frameH);
                        _lastFrameSize = frameSize;
                        final g = _computeGeometry(frameSize, _scale, _quarterTurns);
                        final clamped = _clampOffset(_offset, frameSize, _scale, _quarterTurns);

                        return GestureDetector(
                          behavior: HitTestBehavior.opaque,
                          onScaleStart: (d) {
                            _startScale = _scale;
                            _startOffset = clamped;
                            _startFocal = d.localFocalPoint;
                          },
                          onScaleUpdate: (d) {
                            final nextScale = (_startScale * d.scale).clamp(_minScale, _maxScale);
                            final delta = d.localFocalPoint - _startFocal;
                            final scaleRatio = nextScale / _startScale;
                            final rawOffset = _startOffset * scaleRatio + delta;
                            setState(() {
                              _scale = nextScale;
                              _offset = _clampOffset(rawOffset, frameSize, nextScale, _quarterTurns);
                            });
                          },
                          child: Center(
                            child: Stack(alignment: Alignment.center, children: [
                              // Outer dimmed preview
                              Opacity(
                                opacity: 0.28,
                                child: SizedBox(
                                  width: box.maxWidth,
                                  height: box.maxHeight,
                                  child: ClipRect(
                                    child: OverflowBox(
                                      maxWidth: double.infinity,
                                      maxHeight: double.infinity,
                                      child: _buildImageLayer(g.dispW, g.dispH, clamped),
                                    ),
                                  ),
                                ),
                              ),
                              // Crisp capture window
                              Container(
                                width: frameW,
                                height: frameH,
                                decoration: BoxDecoration(
                                  borderRadius: const BorderRadius.vertical(bottom: Radius.circular(24)),
                                  boxShadow: [
                                    BoxShadow(
                                      color: Colors.black.withValues(alpha: 0.5),
                                      blurRadius: 24,
                                      offset: const Offset(0, 10),
                                    ),
                                  ],
                                ),
                                child: Stack(fit: StackFit.expand, children: [
                                  ClipRRect(
                                    borderRadius: const BorderRadius.vertical(bottom: Radius.circular(24)),
                                    child: RepaintBoundary(
                                      key: _cropBoundaryKey,
                                      child: ColoredBox(
                                        color: const Color(0xFF0A0F1A),
                                        child: OverflowBox(
                                          maxWidth: double.infinity,
                                          maxHeight: double.infinity,
                                          child: _buildImageLayer(g.dispW, g.dispH, clamped),
                                        ),
                                      ),
                                    ),
                                  ),
                                  if (_showGuide)
                                    IgnorePointer(
                                      child: Container(
                                        padding: const EdgeInsets.fromLTRB(16, 14, 16, 12),
                                        decoration: BoxDecoration(
                                          borderRadius: const BorderRadius.vertical(bottom: Radius.circular(24)),
                                          gradient: LinearGradient(
                                            begin: Alignment.topCenter,
                                            end: Alignment.bottomCenter,
                                            colors: [
                                              Colors.black.withValues(alpha: 0.36),
                                              Colors.transparent,
                                              Colors.black.withValues(alpha: 0.42),
                                            ],
                                          ),
                                        ),
                                        child: Align(
                                          alignment: Alignment.topLeft,
                                          child: Row(children: [
                                            Container(
                                              width: 34,
                                              height: 34,
                                              decoration: BoxDecoration(
                                                shape: BoxShape.circle,
                                                color: Colors.white.withValues(alpha: 0.22),
                                                border: Border.all(color: Colors.white54),
                                              ),
                                              child: const Icon(LucideIcons.user, size: 16, color: Colors.white),
                                            ),
                                            const SizedBox(width: 10),
                                            Expanded(
                                              child: Column(
                                                mainAxisSize: MainAxisSize.min,
                                                crossAxisAlignment: CrossAxisAlignment.start,
                                                children: [
                                                  Text(
                                                    'Xin chào',
                                                    style: TextStyle(fontSize: 11, color: Colors.white.withValues(alpha: 0.85)),
                                                  ),
                                                  Text(
                                                    widget.userName,
                                                    maxLines: 1,
                                                    overflow: TextOverflow.ellipsis,
                                                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700, color: Colors.white),
                                                  ),
                                                ],
                                              ),
                                            ),
                                          ]),
                                        ),
                                      ),
                                    ),
                                  IgnorePointer(
                                    child: Container(
                                      decoration: BoxDecoration(
                                        borderRadius: const BorderRadius.vertical(bottom: Radius.circular(24)),
                                        border: Border.all(color: Colors.white.withValues(alpha: 0.88), width: 1.6),
                                      ),
                                    ),
                                  ),
                                ]),
                              ),
                            ]),
                          ),
                        );
                      }),
          ),

          // Controls dock
          Container(
            padding: EdgeInsets.fromLTRB(16, 14, 16, bottomPad > 14 ? bottomPad + 8 : 20),
            decoration: const BoxDecoration(
              color: Color(0xFF101828),
              borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
            ),
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Row(children: [
                const Icon(LucideIcons.zoomOut, color: Colors.white60, size: 18),
                Expanded(
                  child: Slider(
                    value: _scale,
                    min: _minScale,
                    max: _maxScale,
                    activeColor: c.primary,
                    inactiveColor: Colors.white24,
                    onChanged: (v) => setState(() {
                      _scale = v;
                      _offset = _clampOffset(_offset, _lastFrameSize, v, _quarterTurns);
                    }),
                  ),
                ),
                const Icon(LucideIcons.zoomIn, color: Colors.white60, size: 18),
                const SizedBox(width: 8),
                Text(
                  '${_scale.toStringAsFixed(1)}x',
                  style: AppTheme.num(size: 12.5, weight: FontWeight.w700, color: Colors.white70),
                ),
              ]),
              const SizedBox(height: 8),
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  _toolBtn(LucideIcons.rotateCcw, 'Xoay trái', () => _rotateBy(-1)),
                  _toolBtn(LucideIcons.rotateCw, 'Xoay phải', () => _rotateBy(1)),
                  _toolBtn(LucideIcons.flipHorizontal2, 'Lật ngang', () {
                    HapticFeedback.selectionClick();
                    setState(() => _flipX = !_flipX);
                  }, active: _flipX),
                  _toolBtn(LucideIcons.flipVertical2, 'Lật dọc', () {
                    HapticFeedback.selectionClick();
                    setState(() => _flipY = !_flipY);
                  }, active: _flipY),
                  _toolBtn(LucideIcons.refreshCcw, 'Đặt lại', () {
                    HapticFeedback.selectionClick();
                    setState(() {
                      _scale = 1.0;
                      _offset = Offset.zero;
                      _quarterTurns = 0;
                      _flipX = false;
                      _flipY = false;
                    });
                  }),
                ],
              ),
              const SizedBox(height: 14),
              SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: (_isLoading || _isSaving || _loadError != null) ? null : _saveCroppedImage,
                  icon: _isSaving
                      ? const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                        )
                      : const Icon(LucideIcons.check, size: 18),
                  label: Text(_isSaving ? 'Đang lưu ảnh nền…' : 'Áp dụng ảnh nền'),
                ),
              ),
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _toolBtn(IconData icon, String label, VoidCallback onTap, {bool active = false}) {
    final c = context.c;
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(12),
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 8),
        decoration: BoxDecoration(
          color: active ? c.primary.withValues(alpha: 0.25) : Colors.white.withValues(alpha: 0.07),
          borderRadius: BorderRadius.circular(12),
          border: Border.all(
            color: active ? c.primary : Colors.white.withValues(alpha: 0.12),
          ),
        ),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 18, color: active ? Colors.white : Colors.white70),
          const SizedBox(height: 4),
          Text(label, style: TextStyle(fontSize: 10.5, color: active ? Colors.white : Colors.white70)),
        ]),
      ),
    );
  }
}
