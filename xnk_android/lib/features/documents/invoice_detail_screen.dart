import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../notifications/alerts_provider.dart';
import '../shipments/shipment_detail_screen.dart';
import 'document_actions.dart';

class InvoiceDetailScreen extends ConsumerStatefulWidget {
  final String invoiceId;
  const InvoiceDetailScreen({super.key, required this.invoiceId});

  @override
  ConsumerState<InvoiceDetailScreen> createState() => _InvoiceDetailScreenState();
}

class _InvoiceDetailScreenState extends ConsumerState<InvoiceDetailScreen> {
  int _reloadKey = 0;
  bool _changed = false;

  Future<({Map<String, dynamic> inv, List<Map<String, dynamic>> docs, bool locked})> _load(bool force) async {
    final api = ref.read(apiClientProvider);
    final inv = extractMap(await api.get('/api/invoices/${widget.invoiceId}', forceRefresh: force));
    List<Map<String, dynamic>> docs = [];
    try {
      docs = extractList(await api.get(
        '/api/documents',
        query: {'entityType': 'Invoice', 'entityId': widget.invoiceId, 'pageSize': 50},
        forceRefresh: force,
      ));
    } catch (_) {}

    var locked = isShipmentCompleted(inv['shipmentStatus']);
    final shipId = safeStr(inv['shipmentId']);
    if (!locked && shipId.isNotEmpty) {
      try {
        final s = extractMap(await api.get('/api/shipments/$shipId', forceRefresh: force));
        locked = isShipmentCompleted(s['status']);
      } catch (_) {}
    }

    return (inv: inv, docs: docs, locked: locked);
  }

  Future<void> _delete(Map<String, dynamic> inv) async {
    final ok = await confirmAction(
      context,
      title: 'Xoá ${invoiceTypeLabel(inv['type'])}?',
      message: 'Xoá chứng từ ${safeStr(inv['invoiceNumber'])}. Thao tác không thể hoàn tác.',
      confirmLabel: 'Xoá',
      danger: true,
    );
    if (!ok) return;
    try {
      await ref.read(apiClientProvider).delete('/api/invoices/${widget.invoiceId}');
      ref.invalidate(alertsProvider);
      if (!mounted) return;
      showSnack(context, 'Đã xoá chứng từ');
      Navigator.pop(context, true);
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  Future<void> _deleteDoc(Map<String, dynamic> d) async {
    final name = safeStr(d['originalFileName'], safeStr(d['fileName'], 'tệp đính kèm'));
    final ok = await confirmAction(
      context,
      title: 'Xoá tệp đính kèm?',
      message: 'Xoá "$name" để có thể tải lên bản thay thế.',
      confirmLabel: 'Xoá tệp',
      danger: true,
    );
    if (!ok) return;
    try {
      await ref.read(apiClientProvider).delete('/api/documents/${d['id']}');
      ref.invalidate(alertsProvider);
      if (!mounted) return;
      _changed = true;
      showSnack(context, 'Đã xoá tệp đính kèm');
      setState(() => _reloadKey++);
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  String _docCategoryForType(String type) {
    final low = type.toLowerCase();
    if (low == 'billoflading') return 'BillOfLading';
    if (low == 'salescontract') return 'Contract';
    if (low == 'packinglist') return 'PackingList';
    return 'CommercialInvoice';
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final auth = ref.watch(authProvider);
    final api = ref.read(apiClientProvider);

    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.pop(context, _changed);
      },
      child: Scaffold(
        appBar: AppBar(title: const Text('Chi tiết chứng từ')),
        body: AsyncView(
          key: ValueKey(_reloadKey),
          load: _load,
          builder: (ctx, data, reload) {
            final inv = data.inv;
            final docs = data.docs;
            final locked = data.locked;
            final type = safeStr(inv['type'], 'CommercialInvoice');
            final isBl = type.toLowerCase() == 'billoflading';
            final blMeta = isBl ? tryParseJsonMap(inv['notes']) : null;
            final items = listOf(inv['items']);
            final currency = safeStr(inv['currency'], 'USD');
            final shipId = safeStr(inv['shipmentId']);

            return RefreshIndicator(
              color: c.primary,
              backgroundColor: c.surface,
              onRefresh: reload,
              child: ListView(
                padding: Sp.page,
                children: [
                  XCard(
                    accent: isBl ? c.export : c.primary,
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        StatusChip(invoiceTypeLabel(type), tone: isBl ? Tone.export : Tone.primary),
                        if (safeStr(inv['shipmentType']).isNotEmpty) ...[
                          const SizedBox(width: 8),
                          TypeBadge(inv['shipmentType']),
                        ],
                        const Spacer(),
                        if (!locked && auth.can(Mod.documents, Act.delete))
                          IconButton(
                            tooltip: 'Xoá chứng từ',
                            icon: Icon(LucideIcons.trash2, size: 19, color: c.danger),
                            onPressed: () => _delete(inv),
                          ),
                      ]),
                      const SizedBox(height: 10),
                      Text(
                        safeStr(inv['invoiceNumber'], '—'),
                        style: AppTheme.num(size: 20, weight: FontWeight.w800, color: c.text),
                      ),
                      if (safeStr(inv['partnerName']).isNotEmpty) ...[
                        const SizedBox(height: 4),
                        Text(safeStr(inv['partnerName']), style: context.tt.bodyMedium?.copyWith(color: c.textSub)),
                      ],
                      if (!isBl) ...[
                        const SizedBox(height: 12),
                        Text(
                          fmtMoney(inv['totalValue'], currency),
                          style: AppTheme.num(size: 22, weight: FontWeight.w800, color: c.primary),
                        ),
                      ],
                    ]),
                  ),
                  XSection(
                    title: 'Thông tin chung',
                    child: InfoList([
                      InfoRow('Ngày chứng từ', fmtDate(inv['invoiceDate'])),
                      if (safeStr(inv['shipmentCode']).isNotEmpty)
                        InfoRow(
                          'Lô hàng',
                          safeStr(inv['shipmentCode']),
                          valueColor: c.primary,
                          onTap: shipId.isEmpty ? null : () => pushPage(ctx, ShipmentDetailScreen(shipmentId: shipId)),
                        ),
                      if (safeStr(inv['paymentTerms']).isNotEmpty)
                        InfoRow(isBl ? 'Điều kiện cước' : 'Thanh toán', safeStr(inv['paymentTerms'])),
                      if (!isBl) ...[
                        InfoRow('Tiền tệ', currency),
                        if (safeNum(inv['subTotal']) > 0) InfoRow('Tạm tính', fmtMoney(inv['subTotal'], currency), numeric: true),
                        if (safeNum(inv['discount']) != 0) InfoRow('Chiết khấu', fmtMoney(inv['discount'], currency), numeric: true),
                        if (safeNum(inv['otherCharges']) != 0)
                          InfoRow('Phí khác', fmtMoney(inv['otherCharges'], currency), numeric: true),
                      ],
                      if (blMeta != null) ...[
                        if (safeStr(blMeta['blType']).isNotEmpty) InfoRow('Loại B/L', safeStr(blMeta['blType'])),
                        if (safeStr(blMeta['status']).isNotEmpty) InfoRow('Trạng thái B/L', safeStr(blMeta['status'])),
                        if (safeStr(blMeta['shippingLine']).isNotEmpty) InfoRow('Hãng tàu', safeStr(blMeta['shippingLine'])),
                        if (safeStr(blMeta['vesselVoyage']).isNotEmpty) InfoRow('Tàu / Chuyến', safeStr(blMeta['vesselVoyage'])),
                        if (safeStr(blMeta['pol']).isNotEmpty) InfoRow('Cảng đi', safeStr(blMeta['pol'])),
                        if (safeStr(blMeta['pod']).isNotEmpty) InfoRow('Cảng đến', safeStr(blMeta['pod'])),
                        if (safeStr(blMeta['containerNo']).isNotEmpty) InfoRow('Container', safeStr(blMeta['containerNo']), copyable: true),
                        if (safeStr(blMeta['sealNo']).isNotEmpty) InfoRow('Seal', safeStr(blMeta['sealNo']), copyable: true),
                        if (safeInt(blMeta['packages']) > 0) InfoRow('Số kiện', '${safeInt(blMeta['packages'])}', numeric: true),
                        if (safeNum(blMeta['grossWeight']) > 0) InfoRow('Gross Weight', fmtQty(blMeta['grossWeight']), numeric: true),
                        if (safeStr(blMeta['notes']).isNotEmpty) InfoRow('Ghi chú', safeStr(blMeta['notes'])),
                      ] else if (safeStr(inv['notes']).isNotEmpty && !safeStr(inv['notes']).startsWith('{'))
                        InfoRow('Ghi chú', safeStr(inv['notes'])),
                    ]),
                  ),
                  if (!isBl)
                    XSection(
                      title: 'Danh sách hàng hoá (${items.length})',
                      boxed: items.isNotEmpty,
                      child: items.isEmpty
                          ? const XEmpty(icon: LucideIcons.package, title: 'Chưa có dòng hàng')
                          : InfoList([
                              for (final it in items)
                                XListRow(
                                  title: safeStr(it['productName'], safeStr(it['description'], '—')),
                                  subtitle: [
                                    if (safeStr(it['productCode']).isNotEmpty) safeStr(it['productCode']),
                                    fmtQty(it['quantity'], unit: safeStr(it['unit'], 'kg')),
                                    'ĐG ${fmtMoney(it['unitPrice'], currency, 3)}',
                                  ].join(' · '),
                                  trailing: Text(
                                    fmtMoney(it['amount'], currency),
                                    style: AppTheme.num(size: 13.5, weight: FontWeight.w700, color: c.text),
                                  ),
                                ),
                            ]),
                    ),
                  // Strictly 1 scan file per document (hide Upload once attached; delete first to replace)
                  XSection(
                    title: 'Tệp đính kèm (${docs.length}/1)',
                    trailing: docs.isNotEmpty
                        ? const StatusChip('Đã có tệp', tone: Tone.export, dense: true)
                        : (!locked && auth.can(Mod.documents, Act.upload))
                            ? TextButton.icon(
                                onPressed: () async {
                                  final changed = await openUploadDocument(
                                    ctx,
                                    shipmentId: shipId.isEmpty ? null : shipId,
                                    category: _docCategoryForType(type),
                                    entityType: 'Invoice',
                                    entityId: widget.invoiceId,
                                  );
                                  if (changed == true && mounted) {
                                    _changed = true;
                                    ref.invalidate(alertsProvider);
                                    setState(() => _reloadKey++);
                                  }
                                },
                                icon: const Icon(LucideIcons.upload, size: 16),
                                label: const Text('Tải lên'),
                              )
                            : null,
                    boxed: docs.isNotEmpty,
                    child: docs.isEmpty
                        ? const XEmpty(icon: LucideIcons.paperclip, title: 'Chưa có tệp đính kèm')
                        : InfoList([
                            for (final d in docs)
                              XListRow(
                                icon: LucideIcons.fileText,
                                iconColor: c.primary,
                                title: safeStr(d['originalFileName'], safeStr(d['fileName'], 'Tệp')),
                                subtitle: '${fmtFileSize(safeInt(d['fileSize']))} · ${fmtDate(d['createdAt'])}',
                                trailing: Row(mainAxisSize: MainAxisSize.min, children: [
                                  IconButton(
                                    tooltip: 'Tải xuống',
                                    icon: const Icon(LucideIcons.download, size: 18),
                                    onPressed: () => downloadAndOpen(
                                      ctx,
                                      api,
                                      '/api/documents/${d['id']}/download',
                                      fileName: safeStr(d['originalFileName'], safeStr(d['fileName'], 'document')),
                                    ),
                                  ),
                                  if (!locked && auth.can(Mod.documents, Act.delete))
                                    IconButton(
                                      tooltip: 'Xoá tệp để tải lại',
                                      icon: Icon(LucideIcons.trash2, size: 17, color: c.danger),
                                      onPressed: () => _deleteDoc(d),
                                    ),
                                ]),
                                onTap: () => downloadAndOpen(
                                  ctx,
                                  api,
                                  '/api/documents/${d['id']}/download',
                                  fileName: safeStr(d['originalFileName'], safeStr(d['fileName'], 'document')),
                                ),
                              ),
                          ]),
                  ),
                ],
              ),
            );
          },
        ),
      ),
    );
  }
}
