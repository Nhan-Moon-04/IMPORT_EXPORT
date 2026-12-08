import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../theme/app_theme.dart';
import '../utils/formatters.dart';

/// Signature element: the shipment's voyage across 6 stages
/// (Chuẩn bị → Booking → Vận chuyển → Hải quan → Thanh toán → Chốt sổ).
///
/// * [compact] — thin rail for list cards, with the current stage named on the left.
/// * full — detailed milestone rail with crisp responsive single-line labels.
class VoyageTrack extends StatelessWidget {
  final dynamic status;
  final dynamic type;
  final bool compact;

  const VoyageTrack({super.key, required this.status, this.type, this.compact = false});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final stage = voyageStage(status);
    final cancelled = stage < 0;
    final accent = cancelled ? c.neutral : (type == null || isImport(type) ? c.primary : c.export);
    final meta = shipmentStatusMeta(status);
    final semantic = cancelled
        ? 'Hải trình: đã huỷ'
        : 'Hải trình: chặng ${stage + 1} trên 6, ${kVoyageStages[stage]}, ${meta.label}';

    return Semantics(
      label: semantic,
      excludeSemantics: true,
      child: compact ? _compact(context, stage, accent, cancelled) : _full(context, stage, accent, cancelled),
    );
  }

  Widget _rail(BuildContext context, int stage, Color accent, bool cancelled, {required double dot, required double line}) {
    final c = context.c;
    return LayoutBuilder(builder: (ctx, box) {
      final n = kVoyageStages.length;
      final step = (box.maxWidth - dot) / (n - 1);
      final ship = dot + 12;
      return SizedBox(
        height: compact ? dot + 4 : ship + 4,
        child: Stack(alignment: Alignment.centerLeft, clipBehavior: Clip.none, children: [
          Positioned(
            left: dot / 2,
            right: dot / 2,
            child: Container(
              height: line,
              decoration: BoxDecoration(color: c.border, borderRadius: BorderRadius.circular(line)),
            ),
          ),
          if (!cancelled && stage > 0)
            Positioned(
              left: dot / 2,
              width: step * stage,
              child: Container(
                height: line,
                decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(line)),
              ),
            ),
          for (var i = 0; i < n; i++)
            Positioned(
              left: i * step + (i == stage && !compact ? (dot - ship) / 2 : 0),
              child: i == stage && !cancelled && !compact
                  ? Container(
                      width: ship,
                      height: ship,
                      decoration: BoxDecoration(
                        color: accent,
                        shape: BoxShape.circle,
                        border: Border.all(color: c.surface, width: 2),
                        boxShadow: [
                          BoxShadow(color: accent.withValues(alpha: 0.28), blurRadius: 6, spreadRadius: 1),
                        ],
                      ),
                      child: Icon(
                        stage == n - 1 ? LucideIcons.anchor : LucideIcons.ship,
                        size: ship * 0.50,
                        color: c.onPrimary,
                      ),
                    )
                  : Container(
                      width: dot,
                      height: dot,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: !cancelled && i <= stage ? accent : c.surface,
                        border: Border.all(
                          color: !cancelled && i <= stage ? accent : c.borderStrong,
                          width: i == stage && !cancelled ? 2 : 1.5,
                        ),
                      ),
                    ),
            ),
        ]),
      );
    });
  }

  Widget _compact(BuildContext context, int stage, Color accent, bool cancelled) {
    final c = context.c;
    return Row(children: [
      SizedBox(
        width: 86,
        child: Text(
          cancelled ? 'Đã huỷ' : kVoyageStages[stage],
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: context.tt.labelSmall?.copyWith(
            fontWeight: FontWeight.w700,
            color: cancelled ? c.muted : accent,
          ),
        ),
      ),
      Expanded(child: _rail(context, stage, accent, cancelled, dot: 7.5, line: 2)),
    ]);
  }

  Widget _full(BuildContext context, int stage, Color accent, bool cancelled) {
    final c = context.c;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      LayoutBuilder(
        builder: (ctx, box) => Padding(
          padding: EdgeInsets.symmetric(horizontal: (box.maxWidth / (kVoyageStages.length * 2) - 6).clamp(0, 999)),
          child: _rail(context, stage, accent, cancelled, dot: 11, line: 2.5),
        ),
      ),
      const SizedBox(height: 7),
      Row(children: [
        for (var i = 0; i < kVoyageStages.length; i++)
          Expanded(
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 1),
              child: FittedBox(
                fit: BoxFit.scaleDown,
                child: Text(
                  kVoyageStages[i],
                  textAlign: TextAlign.center,
                  maxLines: 1,
                  style: TextStyle(
                    fontSize: 11,
                    height: 1.2,
                    fontWeight: i == stage ? FontWeight.w700 : FontWeight.w500,
                    color: cancelled ? c.muted : (i == stage ? accent : (i < stage ? c.textSub : c.muted)),
                  ),
                ),
              ),
            ),
          ),
      ]),
    ]);
  }
}
