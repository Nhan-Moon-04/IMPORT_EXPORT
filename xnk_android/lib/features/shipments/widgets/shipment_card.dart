import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../../core/widgets/ui.dart';

/// Shared Precision Harbor Ledger shipment card (used by shipments list, dashboard, search, partner history).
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
          padding: const EdgeInsets.fromLTRB(14, 12, 10, 10),
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            // Tier 1: Type badge + Mono shipment code + Status chip + compact overflow action
            Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
              TypeBadge(s['type']),
              const SizedBox(width: 7),
              Expanded(
                child: Text(
                  safeStr(s['shipmentCode'], '—'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTheme.mono(size: 13.5, weight: FontWeight.w700, color: c.text),
                ),
              ),
              const SizedBox(width: 6),
              Flexible(flex: 0, child: StatusChip.meta(status, dense: true)),
              if (trailingAction != null) ...[
                const SizedBox(width: 2),
                trailingAction!,
              ],
            ]),
            const SizedBox(height: 8),
            // Tier 2: Partner + products + maritime route
            Text(
              partner.isEmpty ? 'Chưa gán đối tác' : partner,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: context.tt.bodyMedium?.copyWith(
                fontWeight: FontWeight.w600,
                color: partner.isEmpty ? c.muted : c.text,
              ),
            ),
            if (products.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(top: 2),
                child: Text(
                  products.join(', '),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.tt.bodySmall?.copyWith(color: c.textSub),
                ),
              ),
            if (hasRoute)
              Padding(
                padding: const EdgeInsets.only(top: 4),
                child: Row(children: [
                  Icon(LucideIcons.mapPin, size: 12, color: c.muted),
                  const SizedBox(width: 4),
                  Expanded(
                    child: Text(
                      '${pol.isEmpty ? '—' : pol}  →  ${pod.isEmpty ? '—' : pod}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.tt.labelSmall?.copyWith(color: c.muted),
                    ),
                  ),
                ]),
              ),
            const SizedBox(height: 10),
            VoyageTrack(status: s['status'], type: s['type'], compact: true),
          ]),
        ),
        // Tier 3: Crisp ledger footer strip (Amount · Weight · ETA)
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          decoration: BoxDecoration(
            color: c.subtle,
            border: Border(top: BorderSide(color: c.border)),
          ),
          child: Row(children: [
            Text(
              fmtMoney(s['totalValue'], currency),
              style: AppTheme.num(size: 13.5, weight: FontWeight.w700, color: imp ? c.import : c.export),
            ),
            if (s['totalQuantity'] != null) ...[
              Text('  ·  ', style: TextStyle(color: c.muted)),
              Flexible(
                child: Text(
                  fmtQty(s['totalQuantity']),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTheme.num(size: 12.5, weight: FontWeight.w500, color: c.textSub),
                ),
              ),
            ],
            const Spacer(),
            if (eta != null)
              eta.urgent
                  ? StatusChip(eta.label, tone: eta.tone, icon: LucideIcons.clock, dense: true)
                  : Text(eta.label, style: context.tt.labelSmall?.copyWith(color: c.muted)),
          ]),
        ),
      ]),
    );
  }
}
