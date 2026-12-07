import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../theme/app_theme.dart';
import '../utils/formatters.dart';

/// Signature element: the shipment's voyage across 6 stages
/// (Chuẩn bị → Booking → Vận chuyển → Hải quan → Thanh toán → Chốt sổ).
///
/// * [compact] — thin rail for list cards, with the current stage named on the left.
/// * full — larger rail with a label under every stop (detail header).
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
      final ship = dot + 10;
      return SizedBox(
        height: compact ? dot + 2 : ship,
        child: Stack(alignment: Alignment.centerLeft, clipBehavior: Clip.none, children: [
          Positioned(
            left: dot / 2,
            right: dot / 2,
            child: Container(height: line, decoration: BoxDecoration(color: c.border, borderRadius: BorderRadius.circular(line))),
          ),
          if (!cancelled && stage > 0)
            Positioned(
              left: dot / 2,
              width: step * stage,
              child: Container(height: line, decoration: BoxDecoration(color: accent, borderRadius: BorderRadius.circular(line))),
            ),
          for (var i = 0; i < n; i++)
            Positioned(
              left: i * step + (i == stage && !compact ? (dot - ship) / 2 : 0),
              child: i == stage && !cancelled && !compact
                  ? Container(
                      width: ship,
                      height: ship,
                      decoration: BoxDecoration(color: accent, shape: BoxShape.circle,
                          border: Border.all(color: c.surface, width: 2)),
                      child: Icon(stage == n - 1 ? LucideIcons.anchor : LucideIcons.ship, size: ship * 0.52, color: c.surface),
                    )
                  : Container(
                      width: dot,
                      height: dot,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: !cancelled && i <= stage ? accent : c.surface,
                        border: Border.all(color: !cancelled && i <= stage ? accent : c.borderStrong, width: 1.5),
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
        width: 92,
        child: Text(
          cancelled ? 'Đã huỷ' : kVoyageStages[stage],
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: context.tt.labelMedium?.copyWith(color: cancelled ? c.muted : accent),
        ),
      ),
      Expanded(child: _rail(context, stage, accent, cancelled, dot: 8, line: 2)),
    ]);
  }

  Widget _full(BuildContext context, int stage, Color accent, bool cancelled) {
    final c = context.c;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      // Align each stop with the centre of its label column below.
      LayoutBuilder(
        builder: (ctx, box) => Padding(
          padding: EdgeInsets.symmetric(horizontal: (box.maxWidth / (kVoyageStages.length * 2) - 6).clamp(0, 999)),
          child: _rail(context, stage, accent, cancelled, dot: 12, line: 3),
        ),
      ),
      const SizedBox(height: 8),
      Row(children: [
        for (var i = 0; i < kVoyageStages.length; i++)
          Expanded(
            child: Text(
              kVoyageStages[i],
              textAlign: TextAlign.center,
              maxLines: 2,
              style: TextStyle(
                fontSize: 11.5,
                height: 1.2,
                fontWeight: i == stage ? FontWeight.w700 : FontWeight.w500,
                color: cancelled ? c.muted : (i == stage ? accent : (i < stage ? c.textSub : c.muted)),
              ),
            ),
          ),
      ]),
    ]);
  }
}
