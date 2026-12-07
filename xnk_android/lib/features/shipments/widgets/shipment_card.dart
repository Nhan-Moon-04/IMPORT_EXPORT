import 'package:flutter/material.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../../core/widgets/ui.dart';

/// Shared shipment list card (used by shipments list, dashboard, search, partner history).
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
    final eta = getEtaStatus(s);
    final status = shipmentStatusMeta(s['status']);
    final currency = safeStr(s['currency'], 'USD');

    return XCard(
      onTap: onTap,
      onLongPress: onLongPress,
      accent: imp ? c.import : c.export,
      padding: const EdgeInsets.fromLTRB(14, 12, 8, 12),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                TypeBadge(s['type']),
                const SizedBox(width: 8),
                Flexible(
                  child: Text(safeStr(s['shipmentCode'], '—'),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppTheme.num(size: 15, weight: FontWeight.w700, color: c.text)),
                ),
              ]),
              const SizedBox(height: 6),
              Text(partner.isEmpty ? 'Chưa gán đối tác' : partner,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.tt.bodyMedium?.copyWith(
                      fontWeight: FontWeight.w500, color: partner.isEmpty ? c.muted : c.textSub)),
              if (products.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.only(top: 2),
                  child: Text(products.join(', '),
                      maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall?.copyWith(color: c.muted)),
                ),
            ]),
          ),
          const SizedBox(width: 8),
          Padding(padding: const EdgeInsets.only(right: 6), child: StatusChip.meta(status, dense: true)),
          ?trailingAction,
        ]),
        Padding(
          padding: const EdgeInsets.only(top: 12, bottom: 10, right: 6),
          child: VoyageTrack(status: s['status'], type: s['type'], compact: true),
        ),
        Padding(
          padding: const EdgeInsets.only(right: 6),
          child: Row(children: [
            Text(fmtMoney(s['totalValue'], currency), style: AppTheme.num(size: 14, weight: FontWeight.w700, color: c.text)),
            if (s['totalQuantity'] != null) ...[
              Text('  ·  ', style: TextStyle(color: c.muted)),
              Flexible(
                child: Text(fmtQty(s['totalQuantity']),
                    maxLines: 1, overflow: TextOverflow.ellipsis, style: AppTheme.num(size: 13, weight: FontWeight.w500, color: c.muted)),
              ),
            ],
            const Spacer(),
            if (eta != null)
              eta.urgent
                  ? StatusChip(eta.label, tone: eta.tone, icon: LucideIcons.clock, dense: true)
                  : Text(eta.label, style: context.tt.bodySmall?.copyWith(color: c.muted)),
          ]),
        ),
      ]),
    );
  }
}
