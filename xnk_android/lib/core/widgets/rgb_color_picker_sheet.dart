import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../theme/app_theme.dart';
import '../theme/appearance_provider.dart';

/// Interactive RGB Spectrum + R/G/B Sliders + curated preset swatches sheet.
class RgbColorPickerSheet {
  RgbColorPickerSheet._();

  static const List<({String label, Color color})> presets = [
    (label: 'Xanh Royal', color: Color(0xFF1A6BFF)),
    (label: 'Hải quân', color: Color(0xFF154D86)),
    (label: 'Ngọc lục', color: Color(0xFF00A86B)),
    (label: 'Xanh ngọc', color: Color(0xFF0D9488)),
    (label: 'Chàm', color: Color(0xFF4F46E5)),
    (label: 'Tím', color: Color(0xFF6D28D9)),
    (label: 'Cam cháy', color: Color(0xFFEA580C)),
    (label: 'Ruby', color: Color(0xFFDC2626)),
    (label: 'Hồng', color: Color(0xFFD82D8B)),
    (label: 'Xám than', color: Color(0xFF334155)),
  ];

  static Future<void> show({
    required BuildContext context,
    required String title,
    required Color initialColor,
    required Widget Function(Color pickedColor, List<Color> gradient3) previewBuilder,
    required Future<void> Function(Color pickedColor, String hexText) onApply,
    Color? defaultColor,
    String resetLabel = 'Mặc định',
    Future<void> Function()? onReset,
  }) async {
    Color pickedColor = Color(initialColor.toARGB32() | 0xFF000000);
    double r = (pickedColor.r * 255).roundToDouble();
    double g = (pickedColor.g * 255).roundToDouble();
    double b = (pickedColor.b * 255).roundToDouble();
    double hue = HSVColor.fromColor(pickedColor).hue;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: false,
      backgroundColor: Colors.transparent,
      constraints: const BoxConstraints(maxWidth: 560),
      builder: (ctx) => StatefulBuilder(
        builder: (sheetCtx, setModalState) {
          final c = sheetCtx.c;

          void setFromColor(Color col) {
            pickedColor = Color(col.toARGB32() | 0xFF000000);
            r = (pickedColor.r * 255).roundToDouble();
            g = (pickedColor.g * 255).roundToDouble();
            b = (pickedColor.b * 255).roundToDouble();
            hue = HSVColor.fromColor(pickedColor).hue;
          }

          void setFromRgb(double nr, double ng, double nb) {
            r = nr.clamp(0, 255);
            g = ng.clamp(0, 255);
            b = nb.clamp(0, 255);
            pickedColor = Color.fromARGB(255, r.round(), g.round(), b.round());
            hue = HSVColor.fromColor(pickedColor).hue;
          }

          void setFromHue(double newHue) {
            hue = newHue.clamp(0, 360);
            final hsv = HSVColor.fromColor(pickedColor);
            final sat = hsv.saturation < 0.35 ? 0.85 : hsv.saturation;
            final val = hsv.value < 0.35 ? 0.82 : hsv.value;
            pickedColor = HSVColor.fromAHSV(1.0, hue % 360, sat, val).toColor();
            r = (pickedColor.r * 255).roundToDouble();
            g = (pickedColor.g * 255).roundToDouble();
            b = (pickedColor.b * 255).roundToDouble();
          }

          final gradient3 = AppearanceState.buildGradient3(pickedColor);
          final hexText = AppearanceState.formatHex(pickedColor);
          final bottomPad = MediaQuery.paddingOf(sheetCtx).bottom;

          return Container(
            constraints: BoxConstraints(
              maxHeight: MediaQuery.sizeOf(sheetCtx).height * 0.9,
            ),
            decoration: BoxDecoration(
              color: c.surface,
              borderRadius: const BorderRadius.vertical(top: Radius.circular(28)),
            ),
            child: SingleChildScrollView(
              padding: EdgeInsets.fromLTRB(20, 12, 20, bottomPad > 16 ? bottomPad + 8 : 24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Center(
                    child: Container(
                      width: 42,
                      height: 4,
                      decoration: BoxDecoration(
                        color: c.borderStrong,
                        borderRadius: BorderRadius.circular(2),
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  Row(children: [
                    Expanded(
                      child: Text(
                        title,
                        style: sheetCtx.tt.titleLarge?.copyWith(fontSize: 18),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    const SizedBox(width: 10),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(
                        color: pickedColor.withValues(alpha: 0.12),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(color: pickedColor.withValues(alpha: 0.32)),
                      ),
                      child: Text(
                        hexText,
                        style: AppTheme.num(size: 12.5, weight: FontWeight.w700, color: pickedColor),
                      ),
                    ),
                  ]),
                  const SizedBox(height: 14),

                  previewBuilder(pickedColor, gradient3),

                  const SizedBox(height: 18),
                  Text('Kéo dải màu RGB', style: sheetCtx.tt.titleSmall),
                  const SizedBox(height: 10),

                  LayoutBuilder(
                    builder: (_, box) {
                      final barW = box.maxWidth;
                      final thumbPos = (hue / 360.0) * (barW - 28);

                      void handleDrag(double dx) {
                        final ratio = (dx / barW).clamp(0.0, 1.0);
                        setModalState(() => setFromHue(ratio * 360.0));
                      }

                      return GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onTapDown: (d) => handleDrag(d.localPosition.dx),
                        onHorizontalDragUpdate: (d) => handleDrag(d.localPosition.dx),
                        child: SizedBox(
                          height: 38,
                          child: Stack(
                            alignment: Alignment.centerLeft,
                            children: [
                              Container(
                                height: 22,
                                width: barW,
                                decoration: BoxDecoration(
                                  borderRadius: BorderRadius.circular(11),
                                  gradient: const LinearGradient(
                                    colors: [
                                      Color(0xFFFF0000),
                                      Color(0xFFFF8000),
                                      Color(0xFFFFFF00),
                                      Color(0xFF00FF00),
                                      Color(0xFF00FFFF),
                                      Color(0xFF0066FF),
                                      Color(0xFF7F00FF),
                                      Color(0xFFFF00CC),
                                      Color(0xFFFF0000),
                                    ],
                                  ),
                                ),
                              ),
                              Positioned(
                                left: thumbPos.clamp(0.0, barW - 28),
                                child: Container(
                                  width: 28,
                                  height: 28,
                                  decoration: BoxDecoration(
                                    color: pickedColor,
                                    shape: BoxShape.circle,
                                    border: Border.all(color: Colors.white, width: 3.5),
                                    boxShadow: [
                                      BoxShadow(
                                        color: Colors.black.withValues(alpha: 0.25),
                                        blurRadius: 8,
                                        offset: const Offset(0, 2),
                                      ),
                                    ],
                                  ),
                                ),
                              ),
                            ],
                          ),
                        ),
                      );
                    },
                  ),

                  const SizedBox(height: 10),
                  _rgbRow(sheetCtx, 'R', r, const Color(0xFFEF4444), (v) => setModalState(() => setFromRgb(v, g, b))),
                  _rgbRow(sheetCtx, 'G', g, const Color(0xFF10B981), (v) => setModalState(() => setFromRgb(r, v, b))),
                  _rgbRow(sheetCtx, 'B', b, const Color(0xFF2563EB), (v) => setModalState(() => setFromRgb(r, g, v))),

                  const SizedBox(height: 12),
                  Text('Màu gợi ý nhanh', style: sheetCtx.tt.labelMedium?.copyWith(color: c.muted)),
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 10,
                    runSpacing: 10,
                    children: presets.map((p) {
                      final sel = p.color.toARGB32() == pickedColor.toARGB32();
                      return GestureDetector(
                        onTap: () {
                          HapticFeedback.selectionClick();
                          setModalState(() => setFromColor(p.color));
                        },
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            AnimatedContainer(
                              duration: const Duration(milliseconds: 160),
                              width: 42,
                              height: 42,
                              decoration: BoxDecoration(
                                color: p.color,
                                borderRadius: BorderRadius.circular(14),
                                border: sel ? Border.all(color: c.text, width: 2.5) : null,
                                boxShadow: [
                                  BoxShadow(
                                    color: p.color.withValues(alpha: sel ? 0.42 : 0.20),
                                    blurRadius: sel ? 10 : 6,
                                    offset: const Offset(0, 3),
                                  ),
                                ],
                              ),
                              child: sel ? const Icon(LucideIcons.check, color: Colors.white, size: 18) : null,
                            ),
                            const SizedBox(height: 4),
                            Text(
                              p.label,
                              style: TextStyle(
                                fontSize: 10.5,
                                fontWeight: sel ? FontWeight.w700 : FontWeight.w500,
                                color: sel ? c.text : c.muted,
                              ),
                            ),
                          ],
                        ),
                      );
                    }).toList(),
                  ),

                  const SizedBox(height: 20),
                  Row(children: [
                    if (defaultColor != null || onReset != null) ...[
                      Expanded(
                        child: OutlinedButton(
                          onPressed: () async {
                            if (onReset != null) {
                              await onReset();
                              if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                            } else if (defaultColor != null) {
                              HapticFeedback.selectionClick();
                              setModalState(() => setFromColor(defaultColor));
                            }
                          },
                          child: Text(resetLabel),
                        ),
                      ),
                      const SizedBox(width: 10),
                    ],
                    Expanded(
                      flex: 2,
                      child: FilledButton.icon(
                        style: FilledButton.styleFrom(
                          backgroundColor: pickedColor,
                          foregroundColor: pickedColor.computeLuminance() > 0.58 ? const Color(0xFF0F172A) : Colors.white,
                        ),
                        onPressed: () async {
                          await onApply(pickedColor, hexText);
                          if (sheetCtx.mounted) Navigator.pop(sheetCtx);
                        },
                        icon: const Icon(LucideIcons.check, size: 18),
                        label: const Text('Áp dụng màu này'),
                      ),
                    ),
                  ]),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  static Widget _rgbRow(
    BuildContext context,
    String label,
    double value,
    Color activeColor,
    ValueChanged<double> onChanged,
  ) {
    final c = context.c;
    return Row(children: [
      SizedBox(
        width: 22,
        child: Text(label, style: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w700, color: activeColor)),
      ),
      Expanded(
        child: SliderTheme(
          data: SliderTheme.of(context).copyWith(
            trackHeight: 5,
            activeTrackColor: activeColor,
            inactiveTrackColor: c.subtle,
            thumbColor: activeColor,
            overlayColor: activeColor.withValues(alpha: 0.14),
            thumbShape: const RoundSliderThumbShape(enabledThumbRadius: 8),
          ),
          child: Slider(
            value: value,
            min: 0,
            max: 255,
            onChanged: onChanged,
          ),
        ),
      ),
      SizedBox(
        width: 34,
        child: Text(
          '${value.round()}',
          textAlign: TextAlign.right,
          style: AppTheme.num(size: 12.5, weight: FontWeight.w600, color: c.textSub),
        ),
      ),
    ]);
  }
}
