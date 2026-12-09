import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../documents/document_actions.dart';
import '../documents/invoice_detail_screen.dart';
import '../export_pack/export_pack_screen.dart';
import '../notifications/alerts_provider.dart';
import 'shipment_form_screen.dart';

class _DetailBundle {
  final Map<String, dynamic> shipment;
  final Map<String, dynamic>? partner;
  final List<Map<String, dynamic>> invoices;
  final List<Map<String, dynamic>> packingLists;
  final List<Map<String, dynamic>> customs;
  final List<Map<String, dynamic>> documents;
  final bool plForbidden;

  const _DetailBundle({
    required this.shipment,
    required this.partner,
    required this.invoices,
    required this.packingLists,
    required this.customs,
    required this.documents,
    required this.plForbidden,
  });
}

class ShipmentDetailScreen extends ConsumerStatefulWidget {
  final String shipmentId;
  final int initialTab;
  const ShipmentDetailScreen({super.key, required this.shipmentId, this.initialTab = 0});

  @override
  ConsumerState<ShipmentDetailScreen> createState() => _ShipmentDetailScreenState();
}

class _ShipmentDetailScreenState extends ConsumerState<ShipmentDetailScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 5, vsync: this, initialIndex: widget.initialTab.clamp(0, 4));
  int _reloadKey = 0;
  bool _changed = false;

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Future<_DetailBundle> _load(bool force) async {
    final api = ref.read(apiClientProvider);
    final id = widget.shipmentId;
    final ship = extractMap(await api.get('/api/shipments/$id', forceRefresh: force));

    Future<List<Map<String, dynamic>>> tryList(String path, Map<String, dynamic> q) async {
      try {
        return extractList(await api.get(path, query: q, forceRefresh: force));
      } catch (_) {
        return [];
      }
    }

    var plForbidden = false;
    Future<List<Map<String, dynamic>>> tryPl() async {
      try {
        return extractList(await api.get('/api/packinglists', query: {'shipmentId': id, 'pageSize': 50}, forceRefresh: force));
      } on ApiException catch (e) {
        if (e.statusCode == 403) plForbidden = true;
        return [];
      } catch (_) {
        return [];
      }
    }

    Future<Map<String, dynamic>?> tryPartner() async {
      final isExp = !isImport(ship['type']);
      final pid = isExp ? safeStr(ship['customerId']) : safeStr(ship['supplierId']);
      if (pid.isEmpty) return null;
      try {
        return extractMap(await api.get(isExp ? '/api/customers/$pid' : '/api/suppliers/$pid', forceRefresh: force));
      } catch (_) {
        return null;
      }
    }

    final children = await Future.wait<dynamic>([
      tryList('/api/invoices', {'shipmentId': id, 'pageSize': 100}),
      tryPl(),
      tryList('/api/customsdeclarations', {'shipmentId': id, 'pageSize': 100}),
      tryList('/api/documents', {'shipmentId': id, 'pageSize': 200}),
      tryPartner(),
    ]);

    return _DetailBundle(
      shipment: ship,
      partner: children[4] as Map<String, dynamic>?,
      invoices: children[0] as List<Map<String, dynamic>>,
      packingLists: children[1] as List<Map<String, dynamic>>,
      customs: children[2] as List<Map<String, dynamic>>,
      documents: children[3] as List<Map<String, dynamic>>,
      plForbidden: plForbidden,
    );
  }

  void _refresh() {
    _changed = true;
    ref.invalidate(alertsProvider);
    setState(() => _reloadKey++);
  }

  Future<void> _changeStatus(Map<String, dynamic> s, String targetStatus) async {
    try {
      await ref.read(apiClientProvider).patch('/api/shipments/${widget.shipmentId}/status', data: {'status': targetStatus});
      if (!mounted) return;
      showSnack(context, 'Đã cập nhật: ${shipmentStatusMeta(targetStatus).label}');
      _refresh();
    } catch (e) {
      if (!mounted) return;
      showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text(targetStatus == 'Completed' ? 'Chưa đủ điều kiện chốt sổ' : 'Không đổi được trạng thái',
              style: ctx.tt.titleMedium),
          content: SingleChildScrollView(child: Text(e.toString(), style: ctx.tt.bodyMedium)),
          actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('Đã hiểu'))],
        ),
      );
    }
  }

  Future<void> _openStatusSheet(Map<String, dynamic> s) async {
    if (isShipmentCompleted(s['status'])) {
      await _unlockCompleted(s);
      return;
    }
    final cur = shipmentStatusMeta(s['status']).key;
    const transport = [
      'Draft',
      'PreparingDocuments',
      'PendingImport',
      'BookingRequested',
      'BookingConfirmed',
      'InTransit',
      'Arrived',
      'CustomsProcessing',
      'CustomsCleared',
      'Completed',
    ];
    const payment = ['PendingPayment', 'Paid30', 'Paid70'];
    const other = ['Cancelled'];

    Widget group(BuildContext ctx, String title, List<String> keys) => Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 14, 16, 4),
              child: Text(title, style: ctx.tt.labelMedium?.copyWith(color: ctx.c.muted)),
            ),
            for (final k in keys)
              XListRow(
                title: shipmentStatusMeta(k).label,
                trailing: k == cur
                    ? Icon(LucideIcons.check, size: 18, color: ctx.c.primary)
                    : StatusChip.meta(shipmentStatusMeta(k), dense: true),
                onTap: () => Navigator.pop(ctx, k),
              ),
          ],
        );

    final picked = await showXSheet<String>(
      context,
      title: 'Cập nhật trạng thái lô',
      expand: true,
      builder: (ctx) => ListView(
        padding: const EdgeInsets.only(bottom: 24),
        children: [
          group(ctx, 'Vận tải & hải quan', transport),
          group(ctx, 'Thanh toán', payment),
          group(ctx, 'Khác', other),
        ],
      ),
    );
    if (picked != null && picked != cur && mounted) await _changeStatus(s, picked);
  }

  Future<void> _unlockCompleted(Map<String, dynamic> s) async {
    final text = await promptText(
      context,
      title: 'Mở khoá lô đã chốt sổ?',
      label: 'Nhập "mở khóa" để xác nhận',
      confirmLabel: 'Mở khoá',
      validator: (v) => v.toLowerCase() == 'mở khóa' || v.toLowerCase() == 'mo khoa'
          ? null
          : 'Vui lòng nhập chính xác "mở khóa"',
    );
    if (text == null || !mounted) return;
    await _changeStatus(s, 'PendingImport');
  }

  Future<void> _toggleRequireCo(bool val) async {
    try {
      await ref.read(apiClientProvider).patch('/api/shipments/${widget.shipmentId}/require-co', data: {'requireCO': val});
      if (mounted) {
        showSnack(context, val ? 'Đã bật yêu cầu C/O' : 'Đã tắt yêu cầu C/O');
        _refresh();
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  Future<void> _downloadZip(Map<String, dynamic> s) async {
    final code = safeStr(s['shipmentCode'], 'shipment');
    await downloadAndOpen(
      context,
      ref.read(apiClientProvider),
      '/api/documents/download-zip',
      fileName: '${code}_chung_tu.zip',
      method: 'POST',
      data: {'shipmentId': widget.shipmentId, 'zipFileName': '${code}_chung_tu.zip'},
      share: true,
    );
  }

  Future<void> _deleteShipment(Map<String, dynamic> s) async {
    final code = safeStr(s['shipmentCode']);
    final ok = await confirmAction(
      context,
      title: 'Xoá lô $code?',
      message: 'Thao tác này sẽ xoá mềm lô hàng khỏi danh sách.',
      confirmLabel: 'Xoá',
      danger: true,
    );
    if (!ok) return;
    try {
      await ref.read(apiClientProvider).delete('/api/shipments/${widget.shipmentId}');
      ref.invalidate(alertsProvider);
      if (mounted) {
        showSnack(context, 'Đã xoá lô $code');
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
      child: AsyncView<_DetailBundle>(
        key: ValueKey(_reloadKey),
        load: _load,
        loading: Scaffold(appBar: AppBar(title: const Text('Hồ sơ lô hàng')), body: const XLoadingList()),
        builder: (ctx, b, reload) {
          final s = b.shipment;
          final c = ctx.c;
          final locked = isShipmentCompleted(s['status']);
          final imp = isImport(s['type']);
          final code = safeStr(s['shipmentCode'], 'Lô hàng');
          final partner = imp ? safeStr(s['supplierName']) : safeStr(s['customerName']);
          final currency = safeStr(s['currency'], 'USD');
          final eta = getEtaStatus(s);
          final status = shipmentStatusMeta(s['status']);

          return Scaffold(
            appBar: AppBar(
              title: Text(code),
              actions: [
                if (!locked && auth.can(Mod.shipments, Act.edit))
                  IconButton(
                    tooltip: 'Sửa lô hàng',
                    icon: const Icon(LucideIcons.pencil, size: 20),
                    onPressed: () async {
                      final ok = await pushPage<bool>(
                        ctx,
                        ShipmentFormScreen(shipmentId: widget.shipmentId, fixedType: safeStr(s['type'])),
                      );
                      if (ok == true && mounted) _refresh();
                    },
                  ),
                PopupMenuButton<String>(
                  tooltip: 'Tuỳ chọn',
                  onSelected: (v) async {
                    if (v == 'refresh') {
                      reload();
                    } else if (v == 'zip') {
                      await _downloadZip(s);
                    } else if (v == 'clone') {
                      final ok = await pushPage<bool>(
                        ctx,
                        ShipmentFormScreen(cloneFrom: s, fixedType: safeStr(s['type'])),
                      );
                      if (ok == true && mounted) _refresh();
                    } else if (v == 'delete') {
                      await _deleteShipment(s);
                    }
                  },
                  itemBuilder: (_) => [
                    const PopupMenuItem(value: 'refresh', child: Text('Làm mới')),
                    if (auth.can(Mod.documents, Act.download))
                      const PopupMenuItem(value: 'zip', child: Text('Tải toàn bộ tệp (ZIP)')),
                    if (auth.can(Mod.shipments, Act.create))
                      const PopupMenuItem(value: 'clone', child: Text('Nhân bản lô hàng')),
                    if (!locked && auth.can(Mod.shipments, Act.delete))
                      PopupMenuItem(
                        value: 'delete',
                        child: Text('Xoá lô hàng', style: TextStyle(color: c.danger)),
                      ),
                  ],
                ),
              ],
            ),
            body: NestedScrollView(
              headerSliverBuilder: (_, _) => [
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 10, 16, 8),
                    child: XCard(
                      accent: imp ? c.import : c.export,
                      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                        Wrap(
                          spacing: 8,
                          runSpacing: 6,
                          crossAxisAlignment: WrapCrossAlignment.center,
                          children: [
                            TypeBadge(s['type'], dense: false),
                            InkWell(
                              borderRadius: BorderRadius.circular(Sp.rChip),
                              onTap: auth.can(Mod.shipments, Act.edit) ? () => _openStatusSheet(s) : null,
                              child: StatusChip(
                                status.label,
                                tone: status.tone,
                                icon: locked ? LucideIcons.lock : LucideIcons.chevronDown,
                              ),
                            ),
                            if (eta != null && eta.urgent) StatusChip(eta.label, tone: eta.tone, icon: LucideIcons.clock, dense: true),
                          ],
                        ),
                        const SizedBox(height: 10),
                        Text(partner.isEmpty ? 'Chưa gán đối tác' : partner,
                            style: ctx.tt.titleMedium?.copyWith(color: partner.isEmpty ? c.muted : c.text)),
                        const SizedBox(height: 4),
                        Row(children: [
                          Icon(LucideIcons.mapPin, size: 13, color: c.muted),
                          const SizedBox(width: 4),
                          Expanded(
                            child: Text(
                              '${safeStr(s['portOfLoading'], '—')}  →  ${safeStr(s['portOfDischarge'], '—')}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: ctx.tt.bodySmall?.copyWith(color: c.muted),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(fmtMoney(s['totalValue'], currency),
                              style: AppTheme.num(size: 16, weight: FontWeight.w700, color: imp ? c.import : c.export)),
                        ]),
                        const SizedBox(height: 14),
                        VoyageTrack(status: s['status'], type: s['type']),
                        if (!imp && auth.can(Mod.documents)) ...[
                          const SizedBox(height: 12),
                          OutlinedButton.icon(
                            onPressed: () async {
                              await pushPage(ctx, ExportPackScreen(shipmentId: widget.shipmentId, shipmentCode: code));
                              _refresh();
                            },
                            icon: const Icon(LucideIcons.fileSpreadsheet, size: 17),
                            label: const Text('Bộ chứng từ xuất khẩu (6 biểu mẫu)'),
                          ),
                        ],
                      ]),
                    ),
                  ),
                ),
                SliverPersistentHeader(
                  pinned: true,
                  delegate: _TabHeaderDelegate(
                    XPillTabBar(
                      controller: _tabs,
                      isScrollable: true,
                      tabs: [
                        const Tab(text: 'Tổng quan'),
                        Tab(text: 'Hàng hoá (${listOf(s['items']).length})'),
                        Tab(text: 'Chứng từ (${b.invoices.length + b.packingLists.length + b.customs.length})'),
                        Tab(text: 'Tệp (${b.documents.length})'),
                        const Tab(text: 'Tiến độ & chốt'),
                      ],
                    ),
                    c.canvas,
                    c.primary,
                  ),
                ),
              ],
              body: TabBarView(
                controller: _tabs,
                children: [
                  _OverviewTab(s: s, locked: locked, canEdit: auth.can(Mod.shipments, Act.edit), onToggleCo: _toggleRequireCo),
                  _ItemsTab(s: s, locked: locked, canEdit: auth.can(Mod.shipments, Act.edit), onRefresh: _refresh),
                  _DocsTab(bundle: b, locked: locked, onRefresh: _refresh),
                  _FilesTab(bundle: b, locked: locked, onRefresh: _refresh, onZip: () => _downloadZip(s)),
                  _ProgressTab(
                    bundle: b,
                    locked: locked,
                    canEdit: auth.can(Mod.shipments, Act.edit),
                    onSetStatus: (st) => _changeStatus(s, st),
                    onUnlock: () => _unlockCompleted(s),
                    onJumpTab: (t) => _tabs.animateTo(t),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class _TabHeaderDelegate extends SliverPersistentHeaderDelegate {
  final PreferredSizeWidget tabBar;
  final Color bg;
  final Color accent;
  _TabHeaderDelegate(this.tabBar, this.bg, this.accent);

  @override
  double get minExtent => tabBar.preferredSize.height;
  @override
  double get maxExtent => tabBar.preferredSize.height;

  @override
  Widget build(BuildContext context, double shrinkOffset, bool overlapsContent) =>
      Container(color: bg, child: tabBar);

  @override
  bool shouldRebuild(covariant _TabHeaderDelegate old) => old.bg != bg || old.accent != accent;
}

// ═════════════════════════ Tab 0: Overview ═════════════════════════

class _OverviewTab extends StatelessWidget {
  final Map<String, dynamic> s;
  final bool locked;
  final bool canEdit;
  final ValueChanged<bool> onToggleCo;

  const _OverviewTab({required this.s, required this.locked, required this.canEdit, required this.onToggleCo});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final cur = safeStr(s['currency'], 'USD');
    final bookings = listOf(s['bookings']);
    final containers = listOf(s['containers']);

    return ListView(padding: Sp.page, children: [
      MetricGrid([
        MetricTile(label: 'Tổng giá trị', value: fmtMoney(s['totalValue'], cur), tone: Tone.primary),
        MetricTile(label: 'Tổng khối lượng', value: fmtQty(s['totalQuantity'])),
        MetricTile(label: 'Gross Weight', value: fmtQty(s['totalGrossWeight'])),
        MetricTile(label: 'ETA dự kiến', value: fmtDate(s['expectedDate'])),
      ]),
      XSection(
        title: 'Chi tiết vận chuyển',
        child: InfoList([
          InfoRow('Mã lô', safeStr(s['shipmentCode']), numeric: true, copyable: true),
          InfoRow('Loại hình', shipmentTypeLabel(s['type'])),
          InfoRow('Điều kiện giao', safeStr(s['deliveryTerm'], '—')),
          InfoRow('Tiền tệ', cur),
          InfoRow('Cảng đi (POL)', safeStr(s['portOfLoading'], '—')),
          InfoRow('Cảng đến (POD)', safeStr(s['portOfDischarge'], '—')),
          InfoRow('Số B/L', safeStr(s['blNumber'], '—'), numeric: true, copyable: true),
          if (safeStr(s['contactPerson']).isNotEmpty) InfoRow('Liên hệ', safeStr(s['contactPerson'])),
          if (safeStr(s['contactPhone']).isNotEmpty) InfoRow('Điện thoại', safeStr(s['contactPhone']), copyable: true),
          InfoRow('Ngày tạo', fmtDateTime(s['createdAt'])),
          if (safeStr(s['notes']).isNotEmpty) InfoRow('Ghi chú', safeStr(s['notes'])),
        ]),
      ),
      if (isImport(s['type']))
        Padding(
          padding: const EdgeInsets.only(top: 16),
          child: XCard(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
            child: XSwitchRow(
              title: 'Yêu cầu chứng nhận C/O',
              subtitle: locked ? 'Lô đã chốt sổ' : 'Cần đính kèm C/O trước khi chốt sổ',
              value: s['requireCO'] == true,
              onChanged: (!locked && canEdit) ? onToggleCo : null,
            ),
          ),
        ),
      if (bookings.isNotEmpty)
        XSection(
          title: 'Booking (${bookings.length})',
          child: InfoList([
            for (final bk in bookings)
              XListRow(
                icon: LucideIcons.anchor,
                iconColor: c.primary,
                title: safeStr(bk['bookingNumber'], 'Booking'),
                subtitle: [
                  if (safeStr(bk['shippingLine']).isNotEmpty) safeStr(bk['shippingLine']),
                  if (safeStr(bk['vessel']).isNotEmpty) '${safeStr(bk['vessel'])} ${safeStr(bk['voyage'])}'.trim(),
                  'ETD ${fmtDate(bk['etd'])} · ETA ${fmtDate(bk['eta'])}',
                ].join(' · '),
              ),
          ]),
        ),
      if (containers.isNotEmpty)
        XSection(
          title: 'Container (${containers.length})',
          child: InfoList([
            for (final ct in containers)
              XListRow(
                icon: LucideIcons.container,
                iconColor: c.export,
                title: safeStr(ct['containerNumber'], '—'),
                subtitle: [
                  if (safeStr(ct['sealNumber']).isNotEmpty) 'Seal ${safeStr(ct['sealNumber'])}',
                  if (safeStr(ct['containerType']).isNotEmpty) safeStr(ct['containerType']),
                ].join(' · '),
              ),
          ]),
        ),
    ]);
  }
}

// ═════════════════════════ Tab 1: Items ═════════════════════════

class _ItemsTab extends ConsumerWidget {
  final Map<String, dynamic> s;
  final bool locked;
  final bool canEdit;
  final VoidCallback onRefresh;

  const _ItemsTab({required this.s, required this.locked, required this.canEdit, required this.onRefresh});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final items = listOf(s['items']);
    final cur = safeStr(s['currency'], 'USD');

    return ListView(padding: Sp.page, children: [
      if (!locked && canEdit)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: OutlinedButton.icon(
            onPressed: () async {
              final ok = await pushPage<bool>(
                context,
                ShipmentFormScreen(shipmentId: safeStr(s['id']), fixedType: safeStr(s['type'])),
              );
              if (ok == true) onRefresh();
            },
            icon: const Icon(LucideIcons.pencil, size: 16),
            label: const Text('Chỉnh sửa danh sách hàng hoá'),
          ),
        ),
      if (items.isEmpty)
        const XEmpty(icon: LucideIcons.package, title: 'Chưa có hàng hoá trong lô')
      else
        for (final it in items)
          XCard(
            margin: const EdgeInsets.only(bottom: 10),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(
                  child: Wrap(spacing: 6, runSpacing: 4, children: [
                    if (safeStr(it['sku']).isNotEmpty) StatusChip(safeStr(it['sku']), tone: Tone.primary, dense: true),
                    if (safeStr(it['hsCode']).isNotEmpty) StatusChip('HS ${safeStr(it['hsCode'])}', dense: true),
                  ]),
                ),
                const SizedBox(width: 8),
                Text(fmtMoney(it['totalValue'], cur), style: AppTheme.num(size: 14.5, weight: FontWeight.w700, color: c.text)),
              ]),
              const SizedBox(height: 6),
              Text(safeStr(it['productName'], '—'), style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
              const SizedBox(height: 6),
              Text(
                [
                  fmtQty(it['quantity'], unit: safeStr(it['unit'], 'kg')),
                  'ĐG ${fmtMoney(it['unitPrice'], cur, 3)}',
                  if (safeNum(it['grossWeight']) > 0) 'GW ${fmtQty(it['grossWeight'])}',
                  if (safeInt(it['packages']) > 0) '${safeInt(it['packages'])} kiện',
                ].join(' · '),
                style: AppTheme.num(size: 12.5, weight: FontWeight.w500, color: c.muted),
              ),
            ]),
          ),
    ]);
  }
}

// ═════════════════════════ Tab 2: Documents (Invoices, PL, Customs) ═════════════════════════

class _DocsTab extends ConsumerWidget {
  final _DetailBundle bundle;
  final bool locked;
  final VoidCallback onRefresh;

  const _DocsTab({required this.bundle, required this.locked, required this.onRefresh});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final auth = ref.watch(authProvider);
    final api = ref.read(apiClientProvider);
    final s = bundle.shipment;
    final sid = safeStr(s['id']);
    final cur = safeStr(s['currency'], 'USD');

    final contracts = bundle.invoices.where((i) => safeStr(i['type']).toLowerCase().contains('contract')).toList();
    final bls = bundle.invoices.where((i) => safeStr(i['type']).toLowerCase().contains('billoflading')).toList();
    final invoicePls = bundle.invoices.where((i) => safeStr(i['type']).toLowerCase().contains('packinglist')).toList();
    final invs = bundle.invoices
        .where((i) =>
            !safeStr(i['type']).toLowerCase().contains('contract') &&
            !safeStr(i['type']).toLowerCase().contains('billoflading') &&
            !safeStr(i['type']).toLowerCase().contains('packinglist'))
        .toList();
    final totalPlCount = bundle.packingLists.length + invoicePls.length;
    final policy = resolvePartnerInvoicePolicy(bundle.partner);
    final isDualInvoice = policy.dualInvoice || invs.length >= 2;
    final maxInvoices = isDualInvoice ? 2 : 1;
    final hasPi = invs.any((i) => safeStr(i['type']).toLowerCase() == 'proformainvoice');
    final hasCi = invs.any((i) => safeStr(i['type']).toLowerCase() == 'commercialinvoice');
    final nextInvType = (isDualInvoice && !hasPi) ? 'ProformaInvoice' : 'CommercialInvoice';
    final nextInvLabel = isDualInvoice ? (!hasPi ? 'Tạo PI' : (hasCi ? 'Tạo' : 'Tạo CI')) : 'Tạo';

    Widget emptyLine(String msg) => XCard(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
          child: Text(msg, style: context.tt.bodySmall?.copyWith(color: c.muted)),
        );

    Widget addBtn(String label, Future<bool?> Function() fn) => TextButton.icon(
          onPressed: () async {
            if (await fn() == true) onRefresh();
          },
          icon: const Icon(LucideIcons.plus, size: 15),
          label: Text(label),
        );

    Widget doneBadge(String text) => StatusChip(text, tone: Tone.export, dense: true);

    return ListView(padding: Sp.page, children: [
      XSection(
        title: 'Hợp đồng (${contracts.length}/1)',
        padding: EdgeInsets.zero,
        trailing: contracts.isNotEmpty
            ? doneBadge('Đã lập 1/1')
            : (!locked && auth.can(Mod.documents, Act.create))
                ? addBtn('Tạo', () => openInvoiceForm(context, shipmentId: sid, type: 'SalesContract'))
                : null,
        boxed: contracts.isNotEmpty,
        child: contracts.isEmpty
            ? emptyLine('Chưa có hợp đồng cho lô này')
            : InfoList([
                for (final r in contracts)
                  XListRow(
                    icon: LucideIcons.fileSignature,
                    iconColor: c.warn,
                    title: safeStr(r['invoiceNumber']),
                    subtitle: '${fmtDate(r['invoiceDate'])} · ${fmtMoney(r['totalValue'], safeStr(r['currency'], cur))}',
                    showChevron: true,
                    onTap: () async {
                      if (await pushPage<bool>(context, InvoiceDetailScreen(invoiceId: safeStr(r['id']))) == true) onRefresh();
                    },
                  ),
              ]),
      ),
      XSection(
        title: 'Invoice (${invs.length}/$maxInvoices)',
        subtitle: isDualInvoice ? 'Chính sách 2 HĐ (PI đặt cọc ${policy.depositPercent.round()}% + CI thực xuất)' : null,
        trailing: invs.length >= maxInvoices
            ? doneBadge('Đã đủ ${invs.length}/$maxInvoices')
            : (!locked && auth.can(Mod.documents, Act.create))
                ? addBtn(nextInvLabel, () => openInvoiceForm(context, shipmentId: sid, type: nextInvType))
                : null,
        boxed: invs.isNotEmpty,
        child: invs.isEmpty
            ? emptyLine('Chưa có Invoice nào')
            : InfoList([
                for (final r in invs)
                  XListRow(
                    icon: LucideIcons.receiptText,
                    iconColor: c.primary,
                    title: safeStr(r['invoiceNumber']),
                    subtitle: '${invoiceTypeLabel(r['type'])} · ${fmtDate(r['invoiceDate'])}',
                    trailing: Text(fmtMoney(r['totalValue'], safeStr(r['currency'], cur)),
                        style: AppTheme.num(size: 13.5, weight: FontWeight.w700)),
                    showChevron: true,
                    onTap: () async {
                      if (await pushPage<bool>(context, InvoiceDetailScreen(invoiceId: safeStr(r['id']))) == true) onRefresh();
                    },
                  ),
              ]),
      ),
      XSection(
        title: 'Vận đơn B/L (${bls.length}/1)',
        trailing: bls.isNotEmpty
            ? doneBadge('Đã có 1/1')
            : (!locked && auth.can(Mod.documents, Act.create))
                ? addBtn('Tạo', () => openInvoiceForm(context, shipmentId: sid, type: 'BillOfLading'))
                : null,
        boxed: bls.isNotEmpty,
        child: bls.isEmpty
            ? emptyLine('Chưa có vận đơn B/L')
            : InfoList([
                for (final r in bls)
                  XListRow(
                    icon: LucideIcons.ship,
                    iconColor: c.export,
                    title: safeStr(r['invoiceNumber']),
                    subtitle: 'Ngày ${fmtDate(r['invoiceDate'])}',
                    showChevron: true,
                    onTap: () async {
                      if (await pushPage<bool>(context, InvoiceDetailScreen(invoiceId: safeStr(r['id']))) == true) onRefresh();
                    },
                  ),
              ]),
      ),
      XSection(
        title: 'Packing List ($totalPlCount/1)',
        trailing: totalPlCount >= 1
            ? doneBadge('Đã lập 1/1')
            : (!locked && (auth.isAdmin || auth.can(Mod.system, Act.create) || auth.can(Mod.documents, Act.create)))
                ? addBtn(
                    'Tạo',
                    () => (auth.isAdmin || auth.can(Mod.system, Act.create))
                        ? openPackingListForm(context, shipmentId: sid)
                        : openInvoiceForm(context, shipmentId: sid, type: 'PackingList'),
                  )
                : null,
        boxed: totalPlCount > 0,
        child: (totalPlCount == 0 && bundle.plForbidden)
            ? emptyLine('Tài khoản chỉ hiển thị Packing List dạng chứng từ (chưa có dữ liệu)')
            : totalPlCount == 0
                ? emptyLine('Chưa có Packing List')
                : InfoList([
                    for (final pl in bundle.packingLists)
                      XListRow(
                        icon: LucideIcons.packageCheck,
                        iconColor: c.export,
                        title: safeStr(pl['packingListNumber']),
                        subtitle:
                            '${safeInt(pl['totalPackages'])} kiện · NW ${fmtQty(pl['totalNetWeight'])} · GW ${fmtQty(pl['totalGrossWeight'])}',
                        showChevron: true,
                        onTap: () async {
                          final ok = await openPackingListDetail(
                            context,
                            safeStr(pl['id']),
                            canDelete: !locked && (auth.isAdmin || auth.can(Mod.system, Act.delete)),
                          );
                          if (ok == true) onRefresh();
                        },
                      ),
                    for (final ipl in invoicePls)
                      XListRow(
                        icon: LucideIcons.packageCheck,
                        iconColor: c.primary,
                        title: safeStr(ipl['invoiceNumber'], 'Packing List'),
                        subtitle: 'Chứng từ PL · Ngày ${fmtDate(ipl['invoiceDate'])}',
                        showChevron: true,
                        onTap: () async {
                          if (await pushPage<bool>(context, InvoiceDetailScreen(invoiceId: safeStr(ipl['id']))) == true) {
                            onRefresh();
                          }
                        },
                      ),
                  ]),
      ),
      XSection(
        title: 'Tờ khai hải quan (${bundle.customs.length}/1)',
        trailing: bundle.customs.isNotEmpty
            ? doneBadge('Đã có 1/1')
            : (!locked && auth.can(Mod.customs, Act.create))
                ? addBtn('Tạo', () => openCustomsForm(context, shipmentId: sid))
                : null,
        boxed: bundle.customs.isNotEmpty,
        child: bundle.customs.isEmpty
            ? emptyLine('Chưa có tờ khai hải quan')
            : InfoList([
                for (final cd in bundle.customs)
                  XListRow(
                    icon: LucideIcons.shieldCheck,
                    iconColor: context.tone(customsChannelMeta(cd['status']).tone),
                    title: safeStr(cd['declarationNumber']),
                    subtitle: '${safeStr(cd['declarationType'])} · ${safeStr(cd['customsBranch'])} · ${fmtDate(cd['declarationDate'])}',
                    trailing: StatusChip.meta(customsChannelMeta(cd['status']), dense: true),
                    onTap: () async {
                      if (locked || !auth.can(Mod.customs, Act.edit)) return;
                      if (await openCustomsForm(context, existing: cd, shipmentId: sid) == true) onRefresh();
                    },
                    onLongPress: (!locked && auth.can(Mod.customs, Act.delete))
                        ? () async {
                            final ok = await confirmAction(
                              context,
                              title: 'Xoá tờ khai ${safeStr(cd['declarationNumber'])}?',
                              message: 'Thao tác không thể hoàn tác.',
                              confirmLabel: 'Xoá',
                              danger: true,
                            );
                            if (!ok) return;
                            try {
                              await api.delete('/api/customsdeclarations/${cd['id']}');
                              if (context.mounted) {
                                showSnack(context, 'Đã xoá tờ khai');
                                onRefresh();
                              }
                            } catch (e) {
                              if (context.mounted) showSnack(context, e.toString(), error: true);
                            }
                          }
                        : null,
                  ),
              ]),
      ),
    ]);
  }
}

// ═════════════════════════ Tab 3: Uploaded Files ═════════════════════════

class _FilesTab extends ConsumerWidget {
  final _DetailBundle bundle;
  final bool locked;
  final VoidCallback onRefresh;
  final VoidCallback onZip;

  const _FilesTab({required this.bundle, required this.locked, required this.onRefresh, required this.onZip});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final auth = ref.watch(authProvider);
    final api = ref.read(apiClientProvider);
    final sid = safeStr(bundle.shipment['id']);
    final docs = bundle.documents;

    final grouped = <String, List<Map<String, dynamic>>>{};
    for (final d in docs) {
      final cat = documentCategoryLabel(d['category']);
      (grouped[cat] ??= []).add(d);
    }

    final needCo = isImport(bundle.shipment['type']) && bundle.shipment['requireCO'] == true;
    final hasCoDoc = docs.any(
      (d) => safeStr(d['category']).toLowerCase().replaceAll('_', '').replaceAll(' ', '') == 'certificateoforigin',
    );

    return ListView(padding: Sp.page, children: [
      Row(children: [
        if (!locked && auth.can(Mod.documents, Act.upload))
          Expanded(
            child: XButton(
              label: 'Tải tệp bổ trợ',
              icon: LucideIcons.upload,
              onPressed: () async {
                if (await openUploadDocument(context, shipmentId: sid, supplementaryOnly: true) == true) onRefresh();
              },
            ),
          ),
        if (!locked && auth.can(Mod.documents, Act.upload) && docs.isNotEmpty) const SizedBox(width: 10),
        if (docs.isNotEmpty && auth.can(Mod.documents, Act.download))
          Expanded(
            child: XButton(
              label: 'Tải ZIP (${docs.length})',
              icon: LucideIcons.archive,
              outlined: true,
              onPressed: onZip,
            ),
          ),
      ]),
      if (needCo && !hasCoDoc && !locked && auth.can(Mod.documents, Act.upload)) ...[
        const SizedBox(height: 10),
        XBanner(
          tone: Tone.warn,
          title: 'Lô hàng yêu cầu Chứng nhận xuất xứ (C/O)',
          message: 'Chưa có tệp C/O. Tải lên để hoàn tất điều kiện chốt sổ.',
          action: TextButton(
            onPressed: () async {
              if (await openUploadCoSheet(context, shipmentId: sid, shipmentRequireCo: true) == true) onRefresh();
            },
            child: const Text('Tải C/O'),
          ),
        ),
      ],
      if (docs.isEmpty)
        const XEmpty(icon: LucideIcons.paperclip, title: 'Chưa có tệp nào cho lô này')
      else
        for (final entry in grouped.entries)
          XSection(
            title: '${entry.key} (${entry.value.length})',
            child: InfoList([
              for (final d in entry.value)
                XListRow(
                  icon: LucideIcons.fileText,
                  iconColor: c.primary,
                  title: safeStr(d['originalFileName'], safeStr(d['fileName'], 'document')),
                  subtitle: '${fmtFileSize(safeInt(d['fileSize']))} · ${fmtDate(d['createdAt'])}',
                  onTap: () => downloadAndOpen(
                    context,
                    api,
                    '/api/documents/${d['id']}/download',
                    fileName: safeStr(d['originalFileName'], safeStr(d['fileName'], 'document')),
                  ),
                  trailing: (!locked && auth.can(Mod.documents, Act.delete))
                      ? IconButton(
                          tooltip: 'Xoá tệp',
                          icon: Icon(LucideIcons.trash2, size: 17, color: c.danger),
                          onPressed: () async {
                            final ok = await confirmAction(
                              context,
                              title: 'Xoá tệp này?',
                              message: safeStr(d['originalFileName'], safeStr(d['fileName'])),
                              confirmLabel: 'Xoá',
                              danger: true,
                            );
                            if (!ok) return;
                            try {
                              await api.delete('/api/documents/${d['id']}');
                              if (context.mounted) {
                                showSnack(context, 'Đã xoá tệp');
                                onRefresh();
                              }
                            } catch (e) {
                              if (context.mounted) showSnack(context, e.toString(), error: true);
                            }
                          },
                        )
                      : null,
                ),
            ]),
          ),
    ]);
  }
}

// ═════════════════════════ Tab 4: Progress, Checklist & Close ═════════════════════════

class _ProgressTab extends StatelessWidget {
  final _DetailBundle bundle;
  final bool locked;
  final bool canEdit;
  final ValueChanged<String> onSetStatus;
  final VoidCallback onUnlock;
  final ValueChanged<int> onJumpTab;

  const _ProgressTab({
    required this.bundle,
    required this.locked,
    required this.canEdit,
    required this.onSetStatus,
    required this.onUnlock,
    required this.onJumpTab,
  });

  /// Exact normalized category match (prevents substring bug like `'contract'.contains('co')`).
  bool _hasExactDocCategory(Set<String> exactCats) => bundle.documents.any((d) {
        final dc = safeStr(d['category']).toLowerCase().replaceAll('_', '').replaceAll(' ', '');
        return exactCats.contains(dc);
      });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final s = bundle.shipment;
    final cur = safeStr(s['currency'], 'USD');
    final total = safeNum(s['totalValue']);
    final needCo = isImport(s['type']) && s['requireCO'] == true;

    final hasContract = bundle.invoices.any((i) => safeStr(i['type']).toLowerCase() == 'salescontract');
    final hasInvoice = bundle.invoices.any((i) {
      final t = safeStr(i['type']).toLowerCase();
      return t == 'commercialinvoice' || t == 'proformainvoice';
    });
    final hasBl = bundle.invoices.any((i) => safeStr(i['type']).toLowerCase() == 'billoflading') ||
        safeStr(s['blNumber']).isNotEmpty;
    final hasPl = bundle.packingLists.isNotEmpty ||
        bundle.invoices.any((i) => safeStr(i['type']).toLowerCase() == 'packinglist');
    final hasCustoms = bundle.customs.isNotEmpty;

    final checks = <(String, bool, int)>[
      ('Hàng hoá (${listOf(s['items']).length} dòng)', listOf(s['items']).isNotEmpty, 1),
      ('Ngày dự kiến ETA (${fmtDate(s['expectedDate'])})', parseDate(s['expectedDate']) != null, 0),
      ('Hợp đồng & tệp', hasContract && _hasExactDocCategory({'contract', 'salescontract'}), 2),
      ('Invoice & tệp', hasInvoice && _hasExactDocCategory({'commercialinvoice', 'proformainvoice'}), 2),
      ('Packing List & tệp', hasPl && _hasExactDocCategory({'packinglist'}), 2),
      ('Vận đơn B/L & tệp', hasBl && _hasExactDocCategory({'billoflading'}), 2),
      ('Tờ khai HQ & tệp', hasCustoms && _hasExactDocCategory({'customsdeclaration'}), 2),
      if (needCo) ('Chứng nhận C/O', _hasExactDocCategory({'certificateoforigin'}), 3),
    ];
    final doneCount = checks.where((e) => e.$2).length;

    return ListView(padding: Sp.page, children: [
      XSection(
        title: 'Điều kiện chốt sổ ($doneCount/${checks.length})',
        padding: EdgeInsets.zero,
        child: InfoList([
          for (final ch in checks)
            XListRow(
              icon: ch.$2 ? LucideIcons.circleCheck : LucideIcons.circleAlert,
              iconColor: ch.$2 ? c.export : c.warn,
              title: ch.$1,
              trailing: ch.$2 ? const StatusChip('Đủ', tone: Tone.export, dense: true) : const StatusChip('Thiếu', tone: Tone.warn, dense: true),
              onTap: () => onJumpTab(ch.$3),
            ),
        ]),
      ),
      XSection(
        title: 'Mốc thanh toán (tham chiếu 30/70)',
        subtitle: 'Tổng lô ${fmtMoney(total, cur)} · Cọc 30%: ${fmtMoney(total * 0.3, cur)} · Còn 70%: ${fmtMoney(total * 0.7, cur)}',
        boxed: false,
        child: Wrap(spacing: 8, runSpacing: 8, children: [
          for (final st in const ['PendingPayment', 'Paid30', 'Paid70'])
            ChoiceChip(
              label: Text(shipmentStatusMeta(st).label),
              selected: shipmentStatusMeta(s['status']).key == st,
              onSelected: (!locked && canEdit) ? (_) => onSetStatus(st) : null,
            ),
        ]),
      ),
      const SizedBox(height: 20),
      if (locked) ...[
        const XBanner(
          tone: Tone.export,
          title: 'Lô hàng đã chốt sổ',
          message: 'Dữ liệu đã được khoá. Muốn chỉnh sửa cần mở khoá lại.',
        ),
        if (canEdit) ...[
          const SizedBox(height: 12),
          XButton(label: 'Mở khoá lô hàng', icon: LucideIcons.lockOpen, outlined: true, onPressed: onUnlock),
        ],
      ] else if (canEdit)
        XButton(
          label: 'Chốt sổ lô hàng',
          icon: LucideIcons.lock,
          onPressed: () => onSetStatus('Completed'),
        ),
    ]);
  }
}
