import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';

class OrderDetailScreen extends ConsumerWidget {
  final String orderId;
  final bool isPurchase;
  const OrderDetailScreen({super.key, required this.orderId, required this.isPurchase});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final api = ref.read(apiClientProvider);
    final auth = ref.watch(authProvider);
    final path = isPurchase ? '/api/orders/purchase/$orderId' : '/api/orders/sales/$orderId';

    return Scaffold(
      appBar: AppBar(title: Text(isPurchase ? 'Chi tiết PO' : 'Chi tiết SO')),
      body: AsyncView<Map<String, dynamic>>(
        load: (f) async => extractMap(await api.get(path, forceRefresh: f)),
        builder: (ctx, o, reload) {
          final c = ctx.c;
          final items = listOf(o['items']);
          final cur = safeStr(o['currency'], 'USD');
          final numStr = safeStr(isPurchase ? o['poNumber'] : o['soNumber'], '—');
          final partner = safeStr(isPurchase ? o['supplierName'] : o['customerName'], '—');
          final status = orderStatusMeta(o['status']);

          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: Sp.page, children: [
              XCard(
                accent: isPurchase ? c.import : c.export,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    StatusChip(isPurchase ? 'Đơn mua PO' : 'Đơn bán SO', tone: isPurchase ? Tone.primary : Tone.export),
                    const SizedBox(width: 8),
                    StatusChip.meta(status),
                    const Spacer(),
                    if (auth.can(Mod.shipments, Act.delete))
                      IconButton(
                        tooltip: 'Xoá đơn hàng',
                        icon: Icon(LucideIcons.trash2, size: 19, color: c.danger),
                        onPressed: () async {
                          final ok = await confirmAction(
                            ctx,
                            title: 'Xoá đơn $numStr?',
                            message: 'Thao tác không thể hoàn tác.',
                            confirmLabel: 'Xoá',
                            danger: true,
                          );
                          if (!ok) return;
                          try {
                            await api.delete(path);
                            if (ctx.mounted) {
                              showSnack(ctx, 'Đã xoá đơn $numStr');
                              Navigator.pop(ctx, true);
                            }
                          } catch (e) {
                            if (ctx.mounted) showSnack(ctx, e.toString(), error: true);
                          }
                        },
                      ),
                  ]),
                  const SizedBox(height: 10),
                  Text(numStr, style: AppTheme.num(size: 20, weight: FontWeight.w700, color: c.text)),
                  const SizedBox(height: 4),
                  Text(partner, style: ctx.tt.bodyMedium?.copyWith(color: c.textSub)),
                  const SizedBox(height: 12),
                  Text(fmtMoney(o['totalValue'], cur),
                      style: AppTheme.num(size: 22, weight: FontWeight.w700, color: isPurchase ? c.import : c.export)),
                ]),
              ),
              XSection(
                title: 'Thông tin đơn hàng',
                child: InfoList([
                  InfoRow('Ngày lập', fmtDate(isPurchase ? o['poDate'] : o['soDate'])),
                  InfoRow('Ngày giao dự kiến', fmtDate(o['expectedDeliveryDate'])),
                  InfoRow('Incoterm', safeStr(o['deliveryTerm'], '—')),
                  InfoRow('Tiền tệ', cur),
                  InfoRow('SL đặt', fmtQty(o['orderedQuantity']), numeric: true),
                  InfoRow('SL đã giao', fmtQty(o['deliveredQuantity']), numeric: true),
                  if (safeStr(o['notes']).isNotEmpty) InfoRow('Ghi chú', safeStr(o['notes'])),
                ]),
              ),
              XSection(
                title: 'Chi tiết mặt hàng (${items.length})',
                boxed: items.isNotEmpty,
                child: items.isEmpty
                    ? const XEmpty(icon: LucideIcons.package, title: 'Không có dòng hàng')
                    : InfoList([
                        for (final it in items)
                          XListRow(
                            title: safeStr(it['productName'], safeStr(it['sku'], '—')),
                            subtitle:
                                '${safeStr(it['sku'])} · ${fmtQty(it['quantity'])} × ${fmtMoney(it['unitPrice'], cur, 3)}',
                            trailing: Text(fmtMoney(it['totalValue'], cur), style: AppTheme.num(size: 13.5, weight: FontWeight.w700)),
                          ),
                      ]),
              ),
            ]),
          );
        },
      ),
    );
  }
}
