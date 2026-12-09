import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../notifications/alerts_provider.dart';
import '../shell/app_shell.dart';
import '../shipments/shipment_detail_screen.dart';
import 'document_actions.dart';
import 'invoice_detail_screen.dart';

class _DocTabEntry {
  final String key;
  final String label;
  final IconData icon;
  final Widget child;
  const _DocTabEntry(this.key, this.label, this.icon, this.child);
}

class DocumentsHubScreen extends ConsumerStatefulWidget {
  const DocumentsHubScreen({super.key});

  @override
  ConsumerState<DocumentsHubScreen> createState() => _DocumentsHubScreenState();
}

class _DocumentsHubScreenState extends ConsumerState<DocumentsHubScreen> {
  final _invCtl = PagedListController();
  final _scCtl = PagedListController();
  final _blCtl = PagedListController();
  final _cusCtl = PagedListController();
  final _docCtl = PagedListController();
  int _plRefresh = 0;
  int _coRefresh = 0;

  Widget? _buildFab(BuildContext ctx, String activeKey, AuthState auth) {
    switch (activeKey) {
      case 'inv':
        if (!auth.can(Mod.documents, Act.create)) return null;
        return XGradientFab(
          heroTag: 'fab_inv',
          onPressed: () async {
            if (await openInvoiceForm(ctx, type: 'CommercialInvoice') == true) _invCtl.refresh();
          },
          icon: LucideIcons.plus,
          label: 'Tạo Invoice',
        );
      case 'sc':
        if (!auth.can(Mod.documents, Act.create)) return null;
        return XGradientFab(
          heroTag: 'fab_sc',
          onPressed: () async {
            if (await openInvoiceForm(ctx, type: 'SalesContract') == true) _scCtl.refresh();
          },
          icon: LucideIcons.plus,
          label: 'Tạo hợp đồng',
        );
      case 'bl':
        if (!auth.can(Mod.documents, Act.create)) return null;
        return XGradientFab(
          heroTag: 'fab_bl',
          onPressed: () async {
            if (await openInvoiceForm(ctx, type: 'BillOfLading') == true) _blCtl.refresh();
          },
          icon: LucideIcons.plus,
          label: 'Tạo B/L',
        );
      case 'pl':
        if (!auth.isAdmin && !auth.can(Mod.system, Act.create) && !auth.can(Mod.documents, Act.create)) return null;
        return XGradientFab(
          heroTag: 'fab_pl',
          onPressed: () async {
            final ok = (auth.isAdmin || auth.can(Mod.system, Act.create))
                ? await openPackingListForm(ctx)
                : await openInvoiceForm(ctx, type: 'PackingList');
            if (ok == true && mounted) setState(() => _plRefresh++);
          },
          icon: LucideIcons.plus,
          label: 'Tạo Packing List',
        );
      case 'cus':
        if (!auth.can(Mod.customs, Act.create)) return null;
        return XGradientFab(
          heroTag: 'fab_cus',
          onPressed: () async {
            if (await openCustomsForm(ctx) == true) _cusCtl.refresh();
          },
          icon: LucideIcons.plus,
          label: 'Tạo tờ khai',
        );
      case 'co':
        if (!auth.can(Mod.documents, Act.upload)) return null;
        return XGradientFab(
          heroTag: 'fab_co',
          onPressed: () async {
            if (await openUploadCoSheet(ctx) == true && mounted) setState(() => _coRefresh++);
          },
          icon: LucideIcons.upload,
          label: 'Tải lên C/O',
        );
      case 'vault':
        if (!auth.can(Mod.documents, Act.upload)) return null;
        return XGradientFab(
          heroTag: 'fab_doc',
          onPressed: () async {
            if (await openUploadDocument(ctx, supplementaryOnly: true) == true) _docCtl.refresh();
          },
          icon: LucideIcons.upload,
          label: 'Tải tệp bổ trợ',
        );
      default:
        return null;
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final entries = <_DocTabEntry>[
      if (auth.can(Mod.documents)) _DocTabEntry('inv', 'Invoice', LucideIcons.receiptText, _InvoiceListTab(mode: 'invoice', controller: _invCtl)),
      if (auth.can(Mod.documents)) _DocTabEntry('sc', 'Hợp đồng', LucideIcons.fileSignature, _InvoiceListTab(mode: 'contract', controller: _scCtl)),
      if (auth.can(Mod.documents)) _DocTabEntry('bl', 'Vận đơn B/L', LucideIcons.ship, _InvoiceListTab(mode: 'bl', controller: _blCtl)),
      if (auth.can(Mod.documents)) _DocTabEntry('pl', 'Packing List', LucideIcons.packageCheck, _PackingListTab(key: ValueKey(_plRefresh))),
      if (auth.can(Mod.customs)) _DocTabEntry('cus', 'Tờ khai HQ', LucideIcons.shieldCheck, _CustomsTab(controller: _cusCtl)),
      if (auth.can(Mod.documents)) _DocTabEntry('co', 'C/O', LucideIcons.award, _CoTab(key: ValueKey(_coRefresh))),
      if (auth.can(Mod.documents)) _DocTabEntry('vault', 'Kho tệp', LucideIcons.folderOpen, _DocumentVaultTab(controller: _docCtl)),
    ];

    if (entries.isEmpty) {
      return Scaffold(
        appBar: AppBar(title: const Text('Chứng từ'), actions: const [ShellActions()]),
        body: const XEmpty(icon: LucideIcons.lock, title: 'Chưa có quyền truy cập phân hệ Chứng từ'),
      );
    }

    return DefaultTabController(
      length: entries.length,
      child: Builder(builder: (ctx) {
        final tabCtl = DefaultTabController.of(ctx);
        return AnimatedBuilder(
          animation: tabCtl,
          builder: (ctx, _) {
            final activeKey = entries[tabCtl.index.clamp(0, entries.length - 1)].key;
            return Scaffold(
              appBar: AppBar(
                title: const Text('Chứng từ'),
                actions: const [ShellActions()],
                bottom: XPillTabBar(
                  isScrollable: true,
                  tabs: [
                    for (final e in entries)
                      Tab(
                        child: Row(mainAxisSize: MainAxisSize.min, children: [
                          Icon(e.icon, size: 15),
                          const SizedBox(width: 6),
                          Text(e.label),
                        ]),
                      ),
                  ],
                ),
              ),
              body: TabBarView(children: [for (final e in entries) e.child]),
              floatingActionButton: _buildFab(ctx, activeKey, auth),
            );
          },
        );
      }),
    );
  }
}

// ═════════════════════════ Invoice / Contract / B/L Tab ═════════════════════════

class _InvoiceListTab extends ConsumerStatefulWidget {
  final String mode; // 'invoice' | 'contract' | 'bl'
  final PagedListController controller;
  const _InvoiceListTab({required this.mode, required this.controller});

  @override
  ConsumerState<_InvoiceListTab> createState() => _InvoiceListTabState();
}

class _InvoiceListTabState extends ConsumerState<_InvoiceListTab> with AutomaticKeepAliveClientMixin {
  String _search = '';
  String _subType = 'ALL';

  @override
  bool get wantKeepAlive => true;

  bool _matches(Map<String, dynamic> r) {
    final t = safeStr(r['type']).toLowerCase();
    if (widget.mode == 'contract') return t.contains('contract');
    if (widget.mode == 'bl') return t.contains('billoflading');
    if (t.contains('contract') || t.contains('billoflading') || t.contains('packinglist')) return false;
    if (_subType != 'ALL' && t != _subType.toLowerCase()) return false;
    return true;
  }

  Future<void> _onActions(Map<String, dynamic> r) async {
    final auth = ref.read(authProvider);
    final shipId = safeStr(r['shipmentId']);
    final act = await showActionSheet<String>(
      context,
      title: safeStr(r['invoiceNumber']),
      actions: [
        const SheetAction('open', 'Xem chi tiết', LucideIcons.eye),
        if (shipId.isNotEmpty) const SheetAction('ship', 'Mở lô hàng liên kết', LucideIcons.ship),
        if (auth.can(Mod.documents, Act.delete))
          const SheetAction('del', 'Xoá chứng từ', LucideIcons.trash2, danger: true),
      ],
    );
    if (!mounted || act == null) return;
    if (act == 'open') {
      if (await pushPage<bool>(context, InvoiceDetailScreen(invoiceId: safeStr(r['id']))) == true) {
        widget.controller.refresh();
      }
    } else if (act == 'ship') {
      pushPage(context, ShipmentDetailScreen(shipmentId: shipId, initialTab: 2));
    } else if (act == 'del') {
      final ok = await confirmAction(
        context,
        title: 'Xoá ${safeStr(r['invoiceNumber'])}?',
        message: 'Thao tác này không thể hoàn tác.',
        confirmLabel: 'Xoá',
        danger: true,
      );
      if (!ok) return;
      try {
        await ref.read(apiClientProvider).delete('/api/invoices/${r['id']}');
        ref.invalidate(alertsProvider);
        if (mounted) {
          showSnack(context, 'Đã xoá chứng từ');
          widget.controller.refresh();
        }
      } catch (e) {
        if (mounted) showSnack(context, e.toString(), error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final c = context.c;
    final api = ref.read(apiClientProvider);

    return Column(children: [
      XSearchField(
        hint: widget.mode == 'bl'
            ? 'Tìm số B/L…'
            : (widget.mode == 'contract' ? 'Tìm số hợp đồng…' : 'Tìm số Invoice…'),
        onChanged: (v) => setState(() => _search = v),
      ),
      if (widget.mode == 'invoice')
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: XFilterChips<String>(
            options: const [
              ('ALL', 'Tất cả'),
              ('CommercialInvoice', 'Commercial'),
              ('ProformaInvoice', 'Proforma'),
              ('DebitNote', 'Debit Note'),
              ('CreditNote', 'Credit Note'),
            ],
            selected: _subType,
            onChanged: (v) => setState(() => _subType = v),
          ),
        ),
      Expanded(
        child: PagedList(
          key: ValueKey('${widget.mode}|$_subType|$_search'),
          controller: widget.controller,
          pageSize: 40,
          where: _matches,
          fetch: (page, size) => api.getPage('/api/invoices', page: page, pageSize: size, query: {'search': _search}),
          empty: XEmpty(
            icon: LucideIcons.fileText,
            title: widget.mode == 'bl'
                ? 'Chưa có vận đơn B/L'
                : (widget.mode == 'contract' ? 'Chưa có hợp đồng' : 'Chưa có Invoice'),
          ),
          itemBuilder: (ctx, r, _) {
            final isBl = widget.mode == 'bl';
            final blMeta = isBl ? tryParseJsonMap(r['notes']) : null;
            final currency = safeStr(r['currency'], 'USD');
            final shipId = safeStr(r['shipmentId']);
            return XCard(
              accent: isBl ? c.export : (widget.mode == 'contract' ? c.warn : c.primary),
              onTap: () async {
                if (await pushPage<bool>(ctx, InvoiceDetailScreen(invoiceId: safeStr(r['id']))) == true) {
                  widget.controller.refresh();
                }
              },
              onLongPress: () => _onActions(r),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(
                    child: Text(safeStr(r['invoiceNumber'], '—'),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: AppTheme.num(size: 15, weight: FontWeight.w700, color: c.text)),
                  ),
                  const SizedBox(width: 8),
                  if (isBl && safeStr(blMeta?['status']).isNotEmpty)
                    StatusChip(safeStr(blMeta?['status']), tone: Tone.export, dense: true)
                  else
                    StatusChip(invoiceTypeLabel(r['type']), tone: Tone.primary, dense: true),
                ]),
                const SizedBox(height: 6),
                Row(children: [
                  if (safeStr(r['shipmentType']).isNotEmpty) ...[
                    TypeBadge(r['shipmentType']),
                    const SizedBox(width: 8),
                  ],
                  if (safeStr(r['shipmentCode']).isNotEmpty)
                    InkWell(
                      onTap: shipId.isEmpty
                          ? null
                          : () => pushPage(ctx, ShipmentDetailScreen(shipmentId: shipId, initialTab: 2)),
                      child: Text(safeStr(r['shipmentCode']),
                          style: AppTheme.num(size: 13, weight: FontWeight.w600, color: c.primary)),
                    ),
                  if (safeStr(r['partnerName']).isNotEmpty) ...[
                    Text(' · ', style: TextStyle(color: c.muted)),
                    Expanded(
                      child: Text(safeStr(r['partnerName']),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: context.tt.bodySmall?.copyWith(color: c.textSub)),
                    ),
                  ],
                ]),
                const SizedBox(height: 8),
                Row(children: [
                  Text(fmtDate(r['invoiceDate']), style: context.tt.bodySmall?.copyWith(color: c.muted)),
                  if (isBl && safeStr(blMeta?['shippingLine']).isNotEmpty) ...[
                    Text(' · ', style: TextStyle(color: c.muted)),
                    Flexible(
                      child: Text(safeStr(blMeta?['shippingLine']),
                          maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall?.copyWith(color: c.muted)),
                    ),
                  ],
                  const Spacer(),
                  if (!isBl)
                    Text(fmtMoney(r['totalValue'], currency),
                        style: AppTheme.num(size: 14.5, weight: FontWeight.w700, color: c.text))
                  else if (safeStr(blMeta?['containerNo']).isNotEmpty)
                    Text(safeStr(blMeta?['containerNo']), style: AppTheme.num(size: 12.5, color: c.textSub)),
                ]),
              ]),
            );
          },
        ),
      ),
    ]);
  }
}

// ═════════════════════════ Packing Lists Tab ═════════════════════════

class _PackingListTab extends ConsumerStatefulWidget {
  const _PackingListTab({super.key});

  @override
  ConsumerState<_PackingListTab> createState() => _PackingListTabState();
}

class _PackingListTabState extends ConsumerState<_PackingListTab> with AutomaticKeepAliveClientMixin {
  String _search = '';
  int _reloadKey = 0;

  @override
  bool get wantKeepAlive => true;

  /// Unified Packing List loader: merges `/api/packinglists` entities AND Web-created
  /// `Invoice(Type == PackingList)` records so Web & Android stay 100% in sync!
  Future<List<Map<String, dynamic>>> _loadUnified(bool force) async {
    final api = ref.read(apiClientProvider);
    Future<List<Map<String, dynamic>>> loadEntities() async {
      try {
        final rows = await api.getAll('/api/packinglists', pageSize: 100, maxItems: 500, forceRefresh: force);
        return rows.map((r) => {...r, '_source': 'entity'}).toList();
      } catch (_) {
        return [];
      }
    }

    Future<List<Map<String, dynamic>>> loadInvoicePls() async {
      try {
        final rows = await api.getAll('/api/invoices', pageSize: 100, maxItems: 500, forceRefresh: force);
        return rows
            .where((r) => safeStr(r['type']).toLowerCase().contains('packinglist'))
            .map((r) => {
                  ...r,
                  '_source': 'invoice',
                  'packingListNumber': safeStr(r['invoiceNumber'], 'Packing List'),
                  'date': r['invoiceDate'] ?? r['createdAt'],
                })
            .toList();
      } catch (_) {
        return [];
      }
    }

    final parts = await Future.wait([loadEntities(), loadInvoicePls()]);
    final combined = [...parts[0], ...parts[1]];
    combined.sort((a, b) {
      final da = parseDate(a['date']) ?? parseDate(a['createdAt']) ?? DateTime(2000);
      final db = parseDate(b['date']) ?? parseDate(b['createdAt']) ?? DateTime(2000);
      return db.compareTo(da);
    });
    return combined;
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final c = context.c;
    final auth = ref.watch(authProvider);

    return Column(children: [
      XConstrainedBody(child: XSearchField(hint: 'Tìm số Packing List, mã lô…', onChanged: (v) => setState(() => _search = v))),
      Expanded(
        child: AsyncView<List<Map<String, dynamic>>>(
          key: ValueKey(_reloadKey),
          load: _loadUnified,
          builder: (ctx, rows, reload) {
            final list = filterRows(rows, _search, ['packingListNumber', 'shipmentCode', 'invoiceNumber', 'partnerName']);
            if (list.isEmpty) {
              return const XEmpty(icon: LucideIcons.packageCheck, title: 'Chưa có Packing List');
            }
            return XConstrainedBody(
              child: RefreshIndicator(
                onRefresh: reload,
                child: ListView.separated(
                  padding: const EdgeInsets.fromLTRB(16, 4, 16, 96),
                  itemCount: list.length,
                  separatorBuilder: (_, _) => const SizedBox(height: 10),
                  itemBuilder: (ctx, i) {
                    final r = list[i];
                    final id = safeStr(r['id']);
                    final shipId = safeStr(r['shipmentId']);
                    final isInvPl = r['_source'] == 'invoice';
                    return XCard(
                      onTap: () async {
                        final changed = isInvPl
                            ? await pushPage<bool>(ctx, InvoiceDetailScreen(invoiceId: id))
                            : await openPackingListDetail(
                                ctx,
                                id,
                                canDelete: auth.isAdmin || auth.can(Mod.system, Act.delete),
                              );
                        if (changed == true && mounted) setState(() => _reloadKey++);
                      },
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Expanded(
                            child: Text(
                              safeStr(r['packingListNumber'], '—'),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: AppTheme.mono(size: 14, weight: FontWeight.w700, color: c.text),
                            ),
                          ),
                          const SizedBox(width: 8),
                          Text(fmtDate(r['date']), style: context.tt.bodySmall?.copyWith(color: c.muted)),
                        ]),
                        const SizedBox(height: 6),
                        Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                          if (safeStr(r['shipmentCode']).isNotEmpty)
                            InkWell(
                              onTap: shipId.isEmpty
                                  ? null
                                  : () => pushPage(ctx, ShipmentDetailScreen(shipmentId: shipId, initialTab: 2)),
                              child: Text(
                                safeStr(r['shipmentCode']),
                                style: AppTheme.mono(size: 12.5, weight: FontWeight.w600, color: c.primary),
                              ),
                            ),
                          if (!isInvPl && safeStr(r['invoiceNumber']).isNotEmpty)
                            Text('· ${safeStr(r['invoiceNumber'])}', style: context.tt.bodySmall?.copyWith(color: c.textSub)),
                          if (isInvPl && safeStr(r['partnerName']).isNotEmpty)
                            Text('· ${safeStr(r['partnerName'])}', style: context.tt.bodySmall?.copyWith(color: c.textSub)),
                        ]),
                        const SizedBox(height: 8),
                        Row(children: [
                          StatusChip(
                            isInvPl ? 'Chứng từ PL' : '${safeInt(r['totalPackages'])} kiện',
                            tone: isInvPl ? Tone.primary : Tone.export,
                            dense: true,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              isInvPl
                                  ? 'Đồng bộ từ chứng từ lô hàng'
                                  : 'NW ${fmtQty(r['totalNetWeight'])} · GW ${fmtQty(r['totalGrossWeight'])}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: AppTheme.num(size: 12.5, weight: FontWeight.w500, color: c.muted),
                            ),
                          ),
                        ]),
                      ]),
                    );
                  },
                ),
              ),
            );
          },
        ),
      ),
    ]);
  }
}

// ═════════════════════════ Customs Declarations Tab ═════════════════════════

class _CustomsTab extends ConsumerStatefulWidget {
  final PagedListController controller;
  const _CustomsTab({required this.controller});

  @override
  ConsumerState<_CustomsTab> createState() => _CustomsTabState();
}

class _CustomsTabState extends ConsumerState<_CustomsTab> with AutomaticKeepAliveClientMixin {
  String _search = '';
  int _laneFilter = -1; // -1 = all

  @override
  bool get wantKeepAlive => true;

  Future<void> _onActions(Map<String, dynamic> r) async {
    final auth = ref.read(authProvider);
    final shipId = safeStr(r['shipmentId']);
    final act = await showActionSheet<String>(
      context,
      title: 'Tờ khai ${safeStr(r['declarationNumber'])}',
      actions: [
        if (auth.can(Mod.customs, Act.edit)) const SheetAction('edit', 'Sửa tờ khai', LucideIcons.pencil),
        if (shipId.isNotEmpty) const SheetAction('ship', 'Mở lô hàng', LucideIcons.ship),
        if (auth.can(Mod.customs, Act.delete))
          const SheetAction('del', 'Xoá tờ khai', LucideIcons.trash2, danger: true),
      ],
    );
    if (!mounted || act == null) return;
    if (act == 'edit') {
      if (await openCustomsForm(context, existing: r) == true) widget.controller.refresh();
    } else if (act == 'ship') {
      pushPage(context, ShipmentDetailScreen(shipmentId: shipId, initialTab: 2));
    } else if (act == 'del') {
      final ok = await confirmAction(
        context,
        title: 'Xoá tờ khai ${safeStr(r['declarationNumber'])}?',
        message: 'Thao tác này không thể hoàn tác.',
        confirmLabel: 'Xoá',
        danger: true,
      );
      if (!ok) return;
      try {
        await ref.read(apiClientProvider).delete('/api/customsdeclarations/${r['id']}');
        ref.invalidate(alertsProvider);
        if (mounted) {
          showSnack(context, 'Đã xoá tờ khai');
          widget.controller.refresh();
        }
      } catch (e) {
        if (mounted) showSnack(context, e.toString(), error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final c = context.c;
    final api = ref.read(apiClientProvider);

    return Column(children: [
      XSearchField(hint: 'Tìm số tờ khai, mã lô…', onChanged: (v) => setState(() => _search = v)),
      Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: XFilterChips<int>(
          options: const [(-1, 'Tất cả'), (1, 'Luồng xanh'), (2, 'Luồng vàng'), (3, 'Luồng đỏ'), (0, 'Chưa phân luồng')],
          selected: _laneFilter,
          onChanged: (v) => setState(() => _laneFilter = v),
        ),
      ),
      Expanded(
        child: PagedList(
          key: ValueKey('$_laneFilter|$_search'),
          controller: widget.controller,
          fetch: (page, size) =>
              api.getPage('/api/customsdeclarations', page: page, pageSize: size, query: {'search': _search}),
          where: _laneFilter < 0 ? null : (r) => safeInt(customsChannelMeta(r['status']).key) == _laneFilter,
          empty: const XEmpty(icon: LucideIcons.shieldCheck, title: 'Chưa có tờ khai hải quan'),
          itemBuilder: (ctx, r, _) {
            final lane = customsChannelMeta(r['status']);
            final meta = tryParseJsonMap(r['notes']);
            final shipId = safeStr(r['shipmentId']);
            return XCard(
              accent: ctx.tone(lane.tone),
              onTap: () => _onActions(r),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(
                    child: Text(safeStr(r['declarationNumber'], '—'),
                        style: AppTheme.num(size: 15, weight: FontWeight.w700, color: c.text)),
                  ),
                  StatusChip.meta(lane, dense: true),
                ]),
                const SizedBox(height: 6),
                Row(children: [
                  if (safeStr(r['declarationType']).isNotEmpty) ...[
                    StatusChip(safeStr(r['declarationType']), dense: true),
                    const SizedBox(width: 8),
                  ],
                  if (safeStr(r['shipmentCode']).isNotEmpty)
                    InkWell(
                      onTap: shipId.isEmpty
                          ? null
                          : () => pushPage(ctx, ShipmentDetailScreen(shipmentId: shipId, initialTab: 2)),
                      child: Text(safeStr(r['shipmentCode']),
                          style: AppTheme.num(size: 13, weight: FontWeight.w600, color: c.primary)),
                    ),
                  const Spacer(),
                  Text(fmtDate(r['declarationDate']), style: context.tt.bodySmall?.copyWith(color: c.muted)),
                ]),
                if (safeStr(r['customsBranch']).isNotEmpty || (meta?['totalTaxAmount'] ?? meta?['totalTaxVnd']) != null) ...[
                  const SizedBox(height: 6),
                  Row(children: [
                    Expanded(
                      child: Text(safeStr(r['customsBranch']),
                          maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall?.copyWith(color: c.muted)),
                    ),
                    if ((meta?['totalTaxAmount'] ?? meta?['totalTaxVnd']) != null) ...[
                      const SizedBox(width: 8),
                      Text(
                        'Thuế ${fmtMoney(meta!['totalTaxAmount'] ?? meta['totalTaxVnd'], 'VND')}',
                        style: AppTheme.num(size: 12.5, weight: FontWeight.w600, color: c.danger),
                      ),
                    ],
                  ]),
                ],
              ]),
            );
          },
        ),
      ),
    ]);
  }
}

// ═════════════════════════ Certificate of Origin (C/O) Tab ═════════════════════════

class _CoTab extends ConsumerStatefulWidget {
  const _CoTab({super.key});

  @override
  ConsumerState<_CoTab> createState() => _CoTabState();
}

class _CoTabState extends ConsumerState<_CoTab> with AutomaticKeepAliveClientMixin {
  String _filter = 'ALL'; // ALL | MISSING | UPLOADED

  @override
  bool get wantKeepAlive => true;

  Future<({List<Map<String, dynamic>> missing, List<Map<String, dynamic>> uploaded})> _load(bool force) async {
    final api = ref.read(apiClientProvider);
    final auth = ref.read(authProvider);
    final docs = await api.getAll('/api/documents', query: {'category': 'CertificateOfOrigin'}, forceRefresh: force);
    List<Map<String, dynamic>> ships = [];
    if (auth.can(Mod.shipments)) {
      try {
        ships = await api.getAll('/api/shipments', forceRefresh: force);
      } catch (_) {}
    }
    final hasCoIds = docs.map((d) => safeStr(d['shipmentId'])).where((e) => e.isNotEmpty).toSet();
    final missing = ships
        .where((s) =>
            s['requireCO'] == true &&
            !isShipmentCompleted(s['status']) &&
            !isShipmentCancelled(s['status']) &&
            !hasCoIds.contains(safeStr(s['id'])))
        .toList();
    return (missing: missing, uploaded: docs);
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final c = context.c;
    final api = ref.read(apiClientProvider);
    final auth = ref.watch(authProvider);

    return AsyncView(
      load: _load,
      builder: (ctx, data, reload) {
        final showMissing = _filter != 'UPLOADED';
        final showUploaded = _filter != 'MISSING';
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(0, 8, 0, 96),
            children: [
              XFilterChips<String>(
                options: const [('ALL', 'Tất cả'), ('MISSING', 'Thiếu C/O'), ('UPLOADED', 'Đã tải lên')],
                counts: {'MISSING': data.missing.length, 'UPLOADED': data.uploaded.length},
                selected: _filter,
                onChanged: (v) => setState(() => _filter = v),
              ),
              const SizedBox(height: 12),
              if (showMissing && data.missing.isNotEmpty)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Text('Lô cần C/O nhưng chưa có tệp (${data.missing.length})',
                        style: context.tt.titleSmall?.copyWith(color: c.warn)),
                    const SizedBox(height: 8),
                    for (final s in data.missing)
                      XCard(
                        accent: c.warn,
                        margin: const EdgeInsets.only(bottom: 10),
                        onTap: () => pushPage(ctx, ShipmentDetailScreen(shipmentId: safeStr(s['id']), initialTab: 3)),
                        child: Row(children: [
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(safeStr(s['shipmentCode']), style: AppTheme.num(size: 14.5, weight: FontWeight.w700)),
                              const SizedBox(height: 2),
                              Text(safeStr(s['supplierName'], safeStr(s['customerName'], '—')),
                                  maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall?.copyWith(color: c.muted)),
                            ]),
                          ),
                          if (auth.can(Mod.documents, Act.upload))
                            OutlinedButton.icon(
                              onPressed: () async {
                                final ok = await openUploadCoSheet(
                                  ctx,
                                  shipmentId: safeStr(s['id']),
                                  shipmentRequireCo: true,
                                );
                                if (ok == true) reload();
                              },
                              icon: const Icon(LucideIcons.upload, size: 15),
                              label: const Text('Tải C/O'),
                            ),
                        ]),
                      ),
                    const SizedBox(height: 8),
                  ]),
                ),
              if (showUploaded)
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 16),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    if (data.uploaded.isEmpty && (!showMissing || data.missing.isEmpty))
                      const XEmpty(icon: LucideIcons.award, title: 'Chưa có chứng nhận C/O')
                    else ...[
                      Text('Chứng nhận C/O đã tải lên (${data.uploaded.length})', style: context.tt.titleSmall),
                      const SizedBox(height: 8),
                      for (final d in data.uploaded)
                        XCard(
                          accent: c.export,
                          margin: const EdgeInsets.only(bottom: 10),
                          onTap: () => downloadAndOpen(
                            ctx,
                            api,
                            '/api/documents/${d['id']}/download',
                            fileName: safeStr(d['originalFileName'], safeStr(d['fileName'], 'CO.pdf')),
                          ),
                          child: Row(children: [
                            Expanded(
                              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                Text(safeStr(d['originalFileName'], safeStr(d['fileName'], 'C/O')),
                                    maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                                if (safeStr(d['description']).isNotEmpty)
                                  Text(safeStr(d['description']),
                                      maxLines: 2, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall?.copyWith(color: c.textSub)),
                                const SizedBox(height: 4),
                                Text(
                                  [
                                    if (safeStr(d['shipmentCode']).isNotEmpty) safeStr(d['shipmentCode']),
                                    fmtFileSize(safeInt(d['fileSize'])),
                                    fmtDate(d['createdAt']),
                                  ].join(' · '),
                                  style: context.tt.bodySmall?.copyWith(color: c.muted),
                                ),
                              ]),
                            ),
                            Row(mainAxisSize: MainAxisSize.min, children: [
                              IconButton(
                                tooltip: 'Tải xuống',
                                icon: const Icon(LucideIcons.download, size: 18),
                                onPressed: () => downloadAndOpen(
                                  ctx,
                                  api,
                                  '/api/documents/${d['id']}/download',
                                  fileName: safeStr(d['originalFileName'], safeStr(d['fileName'], 'CO.pdf')),
                                ),
                              ),
                              if (auth.can(Mod.documents, Act.delete))
                                IconButton(
                                  tooltip: 'Xoá tệp C/O',
                                  icon: Icon(LucideIcons.trash2, size: 17, color: c.danger),
                                  onPressed: () async {
                                    final name = safeStr(d['originalFileName'], safeStr(d['fileName'], 'C/O'));
                                    final ok = await confirmAction(
                                      ctx,
                                      title: 'Xoá tệp C/O?',
                                      message: 'Xoá "$name" khỏi lô hàng?',
                                      confirmLabel: 'Xoá',
                                      danger: true,
                                    );
                                    if (!ok) return;
                                    try {
                                      await api.delete('/api/documents/${d['id']}');
                                      ref.invalidate(alertsProvider);
                                      if (ctx.mounted) {
                                        showSnack(ctx, 'Đã xoá tệp C/O');
                                        reload();
                                      }
                                    } catch (e) {
                                      if (ctx.mounted) showSnack(ctx, e.toString(), error: true);
                                    }
                                  },
                                ),
                            ]),
                          ]),
                        ),
                    ],
                  ]),
                ),
            ],
          ),
        );
      },
    );
  }
}

// ═════════════════════════ Document Vault Tab (multi-select ZIP) ═════════════════════════

class _DocumentVaultTab extends ConsumerStatefulWidget {
  final PagedListController controller;
  const _DocumentVaultTab({required this.controller});

  @override
  ConsumerState<_DocumentVaultTab> createState() => _DocumentVaultTabState();
}

class _DocumentVaultTabState extends ConsumerState<_DocumentVaultTab> with AutomaticKeepAliveClientMixin {
  String _search = '';
  String _category = '';
  final Set<String> _selected = {};

  @override
  bool get wantKeepAlive => true;

  Future<void> _downloadZip() async {
    if (_selected.isEmpty) return;
    final api = ref.read(apiClientProvider);
    await downloadAndOpen(
      context,
      api,
      '/api/documents/download-zip',
      fileName: 'chung_tu_${DateFormat('yyyyMMdd_HHmm').format(DateTime.now())}.zip',
      method: 'POST',
      data: {'documentIds': _selected.toList(), 'zipFileName': 'imex_documents.zip'},
      share: true,
    );
    if (mounted) setState(() => _selected.clear());
  }

  Future<void> _docActions(Map<String, dynamic> d) async {
    final auth = ref.read(authProvider);
    final api = ref.read(apiClientProvider);
    final name = safeStr(d['originalFileName'], safeStr(d['fileName'], 'document'));
    final shipId = safeStr(d['shipmentId']);
    final act = await showActionSheet<String>(
      context,
      title: name,
      actions: [
        if (auth.can(Mod.documents, Act.download)) const SheetAction('open', 'Mở tệp', LucideIcons.fileText),
        if (auth.can(Mod.documents, Act.download)) const SheetAction('share', 'Chia sẻ tệp', LucideIcons.share2),
        if (auth.can(Mod.documents, Act.download)) const SheetAction('select', 'Chọn để nén ZIP', LucideIcons.archive),
        if (shipId.isNotEmpty) const SheetAction('ship', 'Mở lô hàng', LucideIcons.ship),
        if (auth.can(Mod.documents, Act.delete))
          const SheetAction('del', 'Xoá tệp', LucideIcons.trash2, danger: true),
      ],
    );
    if (!mounted || act == null) return;
    if (act == 'open') {
      await downloadAndOpen(context, api, '/api/documents/${d['id']}/download', fileName: name);
    } else if (act == 'share') {
      await downloadAndOpen(context, api, '/api/documents/${d['id']}/download', fileName: name, share: true);
    } else if (act == 'select') {
      setState(() => _selected.add(safeStr(d['id'])));
    } else if (act == 'ship') {
      pushPage(context, ShipmentDetailScreen(shipmentId: shipId, initialTab: 3));
    } else if (act == 'del') {
      final ok = await confirmAction(
        context,
        title: 'Xoá tệp "$name"?',
        message: 'Tệp trên máy chủ sẽ bị xoá vĩnh viễn.',
        confirmLabel: 'Xoá',
        danger: true,
      );
      if (!ok) return;
      try {
        await api.delete('/api/documents/${d['id']}');
        ref.invalidate(alertsProvider);
        if (mounted) {
          showSnack(context, 'Đã xoá tệp');
          widget.controller.refresh();
        }
      } catch (e) {
        if (mounted) showSnack(context, e.toString(), error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final c = context.c;
    final api = ref.read(apiClientProvider);

    return Column(children: [
      XSearchField(hint: 'Tìm tên tệp…', onChanged: (v) => setState(() => _search = v)),
      Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: XFilterChips<String>(
          options: const [
            ('', 'Tất cả'),
            ('Contract', 'Hợp đồng'),
            ('CommercialInvoice', 'Invoice'),
            ('PackingList', 'Packing List'),
            ('BillOfLading', 'B/L'),
            ('CustomsDeclaration', 'Tờ khai'),
            ('CertificateOfOrigin', 'C/O'),
            ('Other', 'Khác'),
          ],
          selected: _category,
          onChanged: (v) => setState(() => _category = v),
        ),
      ),
      if (_selected.isNotEmpty)
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 6),
          child: XCard(
            color: c.primarySoft,
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            child: Row(children: [
              Expanded(
                child: Text(
                  'Đã chọn ${_selected.length} tệp',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.tt.titleSmall?.copyWith(color: c.primary),
                ),
              ),
              TextButton(onPressed: () => setState(() => _selected.clear()), child: const Text('Bỏ chọn')),
              const SizedBox(width: 4),
              FilledButton.icon(
                onPressed: _downloadZip,
                icon: const Icon(LucideIcons.archive, size: 15),
                label: const Text('Tải ZIP'),
              ),
            ]),
          ),
        ),
      Expanded(
        child: PagedList(
          key: ValueKey('$_category|$_search'),
          controller: widget.controller,
          fetch: (page, size) => api.getPage(
            '/api/documents',
            page: page,
            pageSize: size,
            query: {'search': _search, 'category': _category},
          ),
          empty: const XEmpty(icon: LucideIcons.folderOpen, title: 'Chưa có tệp chứng từ nào'),
          itemBuilder: (ctx, d, _) {
            final id = safeStr(d['id']);
            final name = safeStr(d['originalFileName'], safeStr(d['fileName'], 'document'));
            final sel = _selected.contains(id);
            return XCard(
              color: sel ? c.primarySoft : null,
              onTap: () {
                if (_selected.isNotEmpty) {
                  setState(() => sel ? _selected.remove(id) : _selected.add(id));
                } else {
                  downloadAndOpen(ctx, api, '/api/documents/$id/download', fileName: name);
                }
              },
              onLongPress: () => _docActions(d),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              child: Row(children: [
                Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    color: sel ? c.primary : c.subtle,
                    borderRadius: BorderRadius.circular(9),
                  ),
                  child: Icon(sel ? LucideIcons.check : LucideIcons.fileText,
                      size: 18, color: sel ? c.onPrimary : c.primary),
                ),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(name,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                    const SizedBox(height: 3),
                    Wrap(spacing: 6, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                      StatusChip(documentCategoryLabel(d['category']), dense: true),
                      if (safeStr(d['shipmentCode']).isNotEmpty)
                        Text(safeStr(d['shipmentCode']), style: AppTheme.num(size: 12, color: c.primary)),
                      Text('${fmtFileSize(safeInt(d['fileSize']))} · ${fmtDate(d['createdAt'])}',
                          style: context.tt.bodySmall?.copyWith(color: c.muted)),
                    ]),
                    if (safeStr(d['description']).isNotEmpty && safeStr(d['description']) != name)
                      Padding(
                        padding: const EdgeInsets.only(top: 3),
                        child: Text(safeStr(d['description']),
                            maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall?.copyWith(color: c.textSub)),
                      ),
                  ]),
                ),
                IconButton(
                  tooltip: 'Tuỳ chọn',
                  icon: Icon(LucideIcons.ellipsisVertical, size: 18, color: c.muted),
                  onPressed: () => _docActions(d),
                ),
              ]),
            );
          },
        ),
      ),
    ]);
  }
}
