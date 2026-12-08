import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../theme/app_theme.dart';
import '../utils/formatters.dart';

/// Shipment's voyage progress across 6 stages
/// (Chuẩn bị → Booking → Vận chuyển → Hải quan → Thanh toán → Chốt sổ).
///
/// * [compact] — sleek thin rail for list cards with pill stage tag.
/// * full — spacious 6-node progress bar + clean active milestone header (no cramped touching labels).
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

  Widget _rail(BuildContext context, int stage, Color accent, bool cancelled,
      {required double dot, required double line}) {
    final c = context.c;
    return LayoutBuilder(builder: (ctx, box) {
      final n = kVoyageStages.length;
      final step = (box.maxWidth - dot) / (n - 1);
      final ship = dot + 14;
      return SizedBox(
        height: compact ? dot + 6 : ship + 4,
        child: Stack(alignment: Alignment.centerLeft, clipBehavior: Clip.none, children: [
          Positioned(
            left: dot / 2,
            right: dot / 2,
            child: Container(
              height: line,
              decoration: BoxDecoration(color: c.subtle, borderRadius: BorderRadius.circular(line)),
            ),
          ),
          if (!cancelled && stage > 0)
            Positioned(
              left: dot / 2,
              width: step * stage,
              child: Container(
                height: line,
                decoration: BoxDecoration(
                  gradient: LinearGradient(colors: [accent.withValues(alpha: 0.72), accent]),
                  borderRadius: BorderRadius.circular(line),
                ),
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
                        border: Border.all(color: c.surface, width: 2.5),
                        boxShadow: [
                          BoxShadow(color: accent.withValues(alpha: 0.36), blurRadius: 8, spreadRadius: 1),
                        ],
                      ),
                      child: Icon(
                        stage == n - 1 ? LucideIcons.anchor : LucideIcons.ship,
                        size: ship * 0.48,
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
                          width: i == stage && !cancelled ? 2.2 : 1.5,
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
      Container(
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
        decoration: BoxDecoration(
          color: (cancelled ? c.neutral : accent).withValues(alpha: context.isDark ? 0.18 : 0.10),
          borderRadius: BorderRadius.circular(Sp.rPill),
        ),
        child: Text(
          cancelled ? 'Đã huỷ' : kVoyageStages[stage],
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            fontSize: 11,
            fontWeight: FontWeight.w700,
            color: cancelled ? c.muted : accent,
          ),
        ),
      ),
      const SizedBox(width: 10),
      Expanded(child: _rail(context, stage, accent, cancelled, dot: 7.5, line: 3)),
    ]);
  }

  Widget _full(BuildContext context, int stage, Color accent, bool cancelled) {
    final c = context.c;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Row(children: [
        Text(
          cancelled ? 'Lô hàng đã huỷ' : 'Chặng ${stage + 1}/${kVoyageStages.length}',
          style: context.tt.labelSmall?.copyWith(color: c.muted, fontWeight: FontWeight.w600),
        ),
        const SizedBox(width: 6),
        if (!cancelled)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
            decoration: BoxDecoration(
              color: accent.withValues(alpha: context.isDark ? 0.2 : 0.11),
              borderRadius: BorderRadius.circular(Sp.rPill),
            ),
            child: Text(
              kVoyageStages[stage],
              style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: accent),
            ),
          ),
        const Spacer(),
        Text(
          cancelled ? '0%' : '${(((stage + 1) / kVoyageStages.length) * 100).round()}%',
          style: AppTheme.num(size: 12, weight: FontWeight.w700, color: cancelled ? c.muted : accent),
        ),
      ]),
      const SizedBox(height: 8),
      Padding(
        padding: const EdgeInsets.symmetric(horizontal: 6),
        child: _rail(context, stage, accent, cancelled, dot: 10, line: 3.5),
      ),
      const SizedBox(height: 6),
      Row(
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: [
          Text(kVoyageStages.first, style: TextStyle(fontSize: 10.5, color: c.muted, fontWeight: FontWeight.w500)),
          Text(kVoyageStages[2], style: TextStyle(fontSize: 10.5, color: c.muted, fontWeight: FontWeight.w500)),
          Text(kVoyageStages.last, style: TextStyle(fontSize: 10.5, color: c.muted, fontWeight: FontWeight.w500)),
        ],
      ),
    ]);
  }
}
