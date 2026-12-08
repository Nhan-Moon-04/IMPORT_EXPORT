import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../../core/widgets/ui.dart';

/// Soft-depth modern shipment card (used across Dashboard, Shipments, Search & Partner history).
class ShipmentCard extends StatelessWidget {
  final Map<String, dynamic> s;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final Widget? trailingAction;

  const ShipmentCard(this.s, {super.key, this.onTap, this.onLongPress, this.trailingAction});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final imp = isImport(s['type']);
    final partner = imp ? safeStr(s['supplierName']) : safeStr(s['customerName']);
    final products = stringsOf(s['productNames']);
    final pol = safeStr(s['portOfLoading']);
    final pod = safeStr(s['portOfDischarge']);
    final hasRoute = pol.isNotEmpty || pod.isNotEmpty;
    final eta = getEtaStatus(s);
    final status = shipmentStatusMeta(s['status']);
    final currency = safeStr(s['currency'], 'USD');

    return XCard(
      onTap: onTap,
      onLongPress: onLongPress,
      padding: EdgeInsets.zero,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: EdgeInsets.fromLTRB(15, c.compact ? 11 : 14, 12, c.compact ? 10 : 12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            // Tier 1: Type badge + Code + Status chip + action menu
            Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
              TypeBadge(s['type']),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  safeStr(s['shipmentCode'], '—'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTheme.mono(size: 14, weight: FontWeight.w800, color: c.text),
                ),
              ),
              const SizedBox(width: 6),
              Flexible(flex: 0, child: StatusChip.meta(status, dense: true)),
              if (trailingAction != null) ...[
                const SizedBox(width: 2),
                trailingAction!,
              ],
            ]),
            const SizedBox(height: 10),
            // Tier 2: Partner + Yarn summary + Route pill
            Text(
              partner.isEmpty ? 'Chưa gán đối tác' : partner,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: context.tt.bodyMedium?.copyWith(
                fontWeight: FontWeight.w700,
                color: partner.isEmpty ? c.muted : c.text,
              ),
            ),
            if (products.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 3),
                child: Text(
                  products.join(', '),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.tt.bodySmall?.copyWith(color: c.textSub),
                ),
              ),
            if (hasRoute)
              Padding(
                padding: const EdgeInsets.only(top: 7),
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                  decoration: BoxDecoration(
                    color: c.subtle.withValues(alpha: context.isDark ? 0.65 : 0.75),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Row(children: [
                    Icon(LucideIcons.navigation, size: 12, color: imp ? c.import : c.export),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        '${pol.isEmpty ? '—' : pol}  →  ${pod.isEmpty ? '—' : pod}',
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.tt.labelSmall?.copyWith(color: c.textSub, fontWeight: FontWeight.w600),
                      ),
                    ),
                  ]),
                ),
              ),
            const SizedBox(height: 11),
            VoyageTrack(status: s['status'], type: s['type'], compact: true),
          ]),
        ),
        // Tier 3: Soft tinted bottom ledger strip
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 10),
          decoration: BoxDecoration(
            color: c.subtle.withValues(alpha: context.isDark ? 0.55 : 0.65),
          ),
          child: Row(children: [
            Expanded(
              child: Row(children: [
                Text(
                  fmtMoney(s['totalValue'], currency),
                  style: AppTheme.num(size: 14.5, weight: FontWeight.w800, color: imp ? c.import : c.export),
                ),
                if (s['totalQuantity'] != null) ...[
                  Text(' · ', style: TextStyle(color: c.muted, fontWeight: FontWeight.w600)),
                  Flexible(
                    child: Text(
                      fmtQty(s['totalQuantity']),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppTheme.num(size: 12.5, weight: FontWeight.w600, color: c.textSub),
                    ),
                  ),
                ],
              ]),
            ),
            if (eta != null) ...[
              const SizedBox(width: 8),
              eta.urgent
                  ? StatusChip(eta.label, tone: eta.tone, icon: LucideIcons.clock, dense: true)
                  : Text(eta.label, style: context.tt.labelSmall?.copyWith(color: c.muted, fontWeight: FontWeight.w600)),
            ],
          ]),
        ),
      ]),
    );
  }
}
