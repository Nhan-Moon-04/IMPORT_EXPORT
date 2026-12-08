import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../shipments/shipment_detail_screen.dart';
import '../shipments/widgets/shipment_card.dart';
import 'partner_forms.dart';

class _PartnerBundle {
  final Map<String, dynamic> partner;
  final Map<String, dynamic> historySummary;
  final List<Map<String, dynamic>> shipments;
  const _PartnerBundle(this.partner, this.historySummary, this.shipments);
}

class PartnerDetailScreen extends ConsumerStatefulWidget {
  final String partnerId;
  final bool isSupplier;
  const PartnerDetailScreen({super.key, required this.partnerId, required this.isSupplier});

  @override
  ConsumerState<PartnerDetailScreen> createState() => _PartnerDetailScreenState();
}

class _PartnerDetailScreenState extends ConsumerState<PartnerDetailScreen> {
  int _reloadKey = 0;
  bool _changed = false;

  Future<_PartnerBundle> _load(bool force) async {
    final api = ref.read(apiClientProvider);
    final base = widget.isSupplier ? '/api/suppliers' : '/api/customers';
    final p = extractMap(await api.get('$base/${widget.partnerId}', forceRefresh: force));

    Map<String, dynamic> summary = {};
    List<Map<String, dynamic>> ships = [];
    if (widget.isSupplier) {
      try {
        summary = extractMap(await api.get('/api/suppliers/${widget.partnerId}/history', forceRefresh: force));
        ships = listOf(summary['history']);
      } catch (_) {}
    } else {
      try {
        final page = await api.getPage(
          '/api/shipments',
          page: 1,
          pageSize: 60,
          query: {'search': safeStr(p['companyName']), 'type': 'Export'},
          forceRefresh: force,
        );
        ships = page.items.where((s) => safeStr(s['customerId']) == widget.partnerId).toList();
      } catch (_) {}
    }
    return _PartnerBundle(p, summary, ships);
  }

  Future<void> _delete(Map<String, dynamic> p) async {
    final ok = await confirmAction(
      context,
      title: 'Xoá ${safeStr(p['companyName'])}?',
      message: 'Đối tác sẽ bị xoá mềm khỏi danh sách.',
      confirmLabel: 'Xoá',
      danger: true,
    );
    if (!ok) return;
    try {
      final base = widget.isSupplier ? '/api/suppliers' : '/api/customers';
      await ref.read(apiClientProvider).delete('$base/${widget.partnerId}');
      if (mounted) {
        showSnack(context, 'Đã xoá đối tác');
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.pop(context, _changed);
      },
      child: Scaffold(
      appBar: AppBar(title: Text(widget.isSupplier ? 'Nhà cung cấp' : 'Khách hàng')),
      body: AsyncView<_PartnerBundle>(
        key: ValueKey(_reloadKey),
        load: _load,
        builder: (ctx, b, reload) {
          final c = ctx.c;
          final p = b.partner;
          final hasArt = safeStr(p['contractArt2Body']).isNotEmpty ||
              safeStr(p['contractArt3Body']).isNotEmpty ||
              safeStr(p['contractArt4Body']).isNotEmpty;

          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: Sp.page, children: [
              XCard(
                accent: widget.isSupplier ? c.import : c.export,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    StatusChip(
                      widget.isSupplier ? 'Nhà cung cấp' : 'Khách hàng',
                      tone: widget.isSupplier ? Tone.primary : Tone.export,
                    ),
                    if (safeStr(p['tradeName']).isNotEmpty) ...[
                      const SizedBox(width: 8),
                      StatusChip(safeStr(p['tradeName'])),
                    ],
                    const Spacer(),
                    if (auth.can(Mod.partners, Act.edit))
                      IconButton(
                        tooltip: 'Sửa đối tác',
                        icon: const Icon(LucideIcons.pencil, size: 19),
                        onPressed: () async {
                          final ok = await pushPage<bool>(
                            ctx,
                            PartnerFormScreen(isSupplier: widget.isSupplier, existing: p),
                          );
                          if (ok == true && mounted) {
                            _changed = true;
                            setState(() => _reloadKey++);
                          }
                        },
                      ),
                    if (auth.can(Mod.partners, Act.delete))
                      IconButton(
                        tooltip: 'Xoá đối tác',
                        icon: Icon(LucideIcons.trash2, size: 19, color: c.danger),
                        onPressed: () => _delete(p),
                      ),
                  ]),
                  const SizedBox(height: 10),
                  Text(safeStr(p['companyName'], '—'), style: ctx.tt.titleLarge),
                  const SizedBox(height: 4),
                  Text(fmtCountry(safeStr(p['country'])), style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
                ]),
              ),
              if (widget.isSupplier && b.historySummary.isNotEmpty) ...[
                const SizedBox(height: 14),
                MetricGrid([
                  MetricTile(label: 'Số lô hàng', value: '${safeInt(b.historySummary['totalShipments'])}'),
                  MetricTile(label: 'Tổng kim ngạch', value: fmtCompactMoney(b.historySummary['totalValue']), tone: Tone.primary),
                  MetricTile(label: 'Tổng khối lượng', value: fmtQty(b.historySummary['totalQuantity'])),
                  MetricTile(label: 'Lô gần nhất', value: fmtDate(b.historySummary['latestShipmentDate'])),
                ]),
              ],
              XSection(
                title: 'Liên hệ & địa chỉ',
                child: InfoList([
                  if (safeStr(p['taxCode']).isNotEmpty) InfoRow('Mã số thuế', safeStr(p['taxCode']), copyable: true),
                  if (safeStr(p['address']).isNotEmpty) InfoRow('Địa chỉ', safeStr(p['address'])),
                  if (safeStr(p['contactPerson']).isNotEmpty) InfoRow('Người liên hệ', safeStr(p['contactPerson'])),
                  if (safeStr(p['representative']).isNotEmpty) InfoRow('Người đại diện', safeStr(p['representative'])),
                  if (safeStr(p['phone']).isNotEmpty) InfoRow('Điện thoại', safeStr(p['phone']), copyable: true),
                  if (safeStr(p['fax']).isNotEmpty) InfoRow('Fax', safeStr(p['fax'])),
                  if (safeStr(p['email']).isNotEmpty) InfoRow('Email', safeStr(p['email']), copyable: true),
                ]),
              ),
              XSection(
                title: 'Thương mại & ngân hàng',
                child: InfoList([
                  InfoRow('Incoterm', safeStr(p['deliveryTerm'], safeStr(p['defaultShippingTerm'], '—'))),
                  if (safeStr(p['defaultPortOfDestination']).isNotEmpty)
                    InfoRow('Cảng đích mặc định', safeStr(p['defaultPortOfDestination'])),
                  if (safeStr(p['paymentTerms']).isNotEmpty) InfoRow('Thanh toán', safeStr(p['paymentTerms'])),
                  if (safeStr(p['bankName']).isNotEmpty) InfoRow('Ngân hàng', safeStr(p['bankName'])),
                  if (safeStr(p['bankAccount']).isNotEmpty) InfoRow('Số tài khoản', safeStr(p['bankAccount']), copyable: true),
                  if (safeStr(p['bankAddress']).isNotEmpty) InfoRow('Đ/c ngân hàng', safeStr(p['bankAddress'])),
                  if (safeStr(p['notes']).isNotEmpty) InfoRow('Ghi chú', safeStr(p['notes'])),
                ]),
              ),
              if (hasArt)
                XSection(
                  title: 'Điều khoản hợp đồng (Art. 2 – 4)',
                  child: InfoList([
                    if (safeStr(p['contractArt2Body']).isNotEmpty)
                      InfoRow(safeStr(p['contractArt2Title'], 'Điều 2'), safeStr(p['contractArt2Body'])),
                    if (safeStr(p['contractArt3Body']).isNotEmpty)
                      InfoRow(safeStr(p['contractArt3Title'], 'Điều 3'), safeStr(p['contractArt3Body'])),
                    if (safeStr(p['contractArt4Body']).isNotEmpty)
                      InfoRow(safeStr(p['contractArt4Title'], 'Điều 4'), safeStr(p['contractArt4Body'])),
                  ]),
                ),
              XSection(
                title: 'Lịch sử lô hàng (${b.shipments.length})',
                boxed: false,
                child: b.shipments.isEmpty
                    ? const XCard(child: XEmpty(icon: LucideIcons.ship, title: 'Chưa có lô hàng nào'))
                    : Column(children: [
                        for (final s in b.shipments)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 10),
                            child: widget.isSupplier
                                ? XCard(
                                    onTap: () => pushPage(
                                      ctx,
                                      ShipmentDetailScreen(shipmentId: safeStr(s['shipmentId'])),
                                    ),
                                    child: Row(children: [
                                      Expanded(
                                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                          Text(safeStr(s['shipmentCode']), style: AppTheme.num(size: 14.5, weight: FontWeight.w700)),
                                          const SizedBox(height: 3),
                                          Text('${fmtDate(s['date'])} · ${fmtQty(s['quantity'])}',
                                              style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
                                        ]),
                                      ),
                                      Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                                        Text(fmtMoney(s['totalValue'], 'USD'), style: AppTheme.num(size: 14, weight: FontWeight.w700)),
                                        const SizedBox(height: 4),
                                        StatusChip.meta(shipmentStatusMeta(s['status']), dense: true),
                                      ]),
                                    ]),
                                  )
                                : ShipmentCard(
                                    s,
                                    onTap: () => pushPage(ctx, ShipmentDetailScreen(shipmentId: safeStr(s['id']))),
                                  ),
                          ),
                      ]),
              ),
            ]),
          );
        },
      ),
    ),
    );
  }
}
