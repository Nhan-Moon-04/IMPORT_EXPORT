import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../shell/app_shell.dart';
import '../shipments/shipment_detail_screen.dart';
import 'hs_codes_data.dart';
import 'product_detail_screen.dart';
import 'product_form_screen.dart';

class _TabEntry {
  final String key;
  final String label;
  final IconData icon;
  final Widget child;
  const _TabEntry(this.key, this.label, this.icon, this.child);
}

class GoodsHubScreen extends ConsumerStatefulWidget {
  const GoodsHubScreen({super.key});

  @override
  ConsumerState<GoodsHubScreen> createState() => _GoodsHubScreenState();
}

class _GoodsHubScreenState extends ConsumerState<GoodsHubScreen> {
  final _prodCtl = PagedListController();
  int _buyKey = 0;
  int _sellKey = 0;

  void _refreshPricingAll() {
    if (!mounted) return;
    setState(() {
      _buyKey++;
      _sellKey++;
    });
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final entries = <_TabEntry>[
      if (auth.can(Mod.products)) _TabEntry('products', 'Sản phẩm', LucideIcons.package, _ProductsTab(controller: _prodCtl)),
      if (auth.can(Mod.pricing)) _TabEntry('buy', 'Giá mua', LucideIcons.arrowDownLeft, _PurchasePricesTab(key: ValueKey(_buyKey), onMutated: _refreshPricingAll)),
      if (auth.can(Mod.pricing)) _TabEntry('sell', 'Giá bán', LucideIcons.arrowUpRight, _SalePricesTab(key: ValueKey(_sellKey), onMutated: _refreshPricingAll)),
      if (auth.can(Mod.pricing)) _TabEntry('summary', 'Tổng hợp giá', LucideIcons.layoutGrid, _PricingSummaryTab(key: ValueKey('$_buyKey|$_sellKey'))),
      if (auth.can(Mod.products)) const _TabEntry('history', 'Lịch sử XNK', LucideIcons.history, _ProductHistoryTab()),
      if (auth.can(Mod.products)) const _TabEntry('hs', 'HS Code', LucideIcons.bookOpen, _HsCodesTab()),
    ];

    if (entries.isEmpty) {
      return Scaffold(
        appBar: AppBar(title: const Text('Hàng & Giá'), actions: const [ShellActions()]),
        body: const XEmpty(icon: LucideIcons.lock, title: 'Chưa có quyền truy cập phân hệ Hàng & Giá'),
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
            Widget? fab;
            if (activeKey == 'products' && auth.can(Mod.products, Act.create)) {
              fab = XGradientFab(
                heroTag: 'fab_prod',
                onPressed: () async {
                  if (await pushPage<bool>(ctx, const ProductFormScreen()) == true) _prodCtl.refresh();
                },
                icon: LucideIcons.plus,
                label: 'Thêm sản phẩm',
              );
            } else if (activeKey == 'buy' && auth.can(Mod.pricing, Act.create)) {
              fab = XGradientFab(
                heroTag: 'fab_buy',
                onPressed: () async {
                  if (await showXSheet<bool>(ctx, title: 'Thiết lập giá mua', expand: true, builder: (_) => const _PurchasePriceFormSheet()) == true) {
                    setState(() => _buyKey++);
                  }
                },
                icon: LucideIcons.plus,
                label: 'Thêm giá mua',
              );
            } else if (activeKey == 'sell' && auth.can(Mod.pricing, Act.create)) {
              fab = XGradientFab(
                heroTag: 'fab_sell',
                onPressed: () async {
                  if (await showXSheet<bool>(ctx, title: 'Thiết lập giá bán', expand: true, builder: (_) => const _SalePriceFormSheet()) == true) {
                    setState(() => _sellKey++);
                  }
                },
                icon: LucideIcons.plus,
                label: 'Thêm giá bán',
              );
            }

            return Scaffold(
              appBar: AppBar(
                title: const Text('Hàng & Giá'),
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
              floatingActionButton: fab,
            );
          },
        );
      }),
    );
  }
}

// ═════════════════════════ Tab 1: Products ═════════════════════════

class _ProductsTab extends ConsumerStatefulWidget {
  final PagedListController controller;
  const _ProductsTab({required this.controller});

  @override
  ConsumerState<_ProductsTab> createState() => _ProductsTabState();
}

class _ProductsTabState extends ConsumerState<_ProductsTab> with AutomaticKeepAliveClientMixin {
  String _search = '';
  String _group = '';

  @override
  bool get wantKeepAlive => true;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final c = context.c;
    final api = ref.read(apiClientProvider);
    return Column(children: [
      XSearchField(hint: 'Tìm SKU, tên sợi, HS Code…', onChanged: (v) => setState(() => _search = v)),
      Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: XFilterChips<String>(
          options: const [('', 'Tất cả'), ('DTY', 'DTY'), ('FDY', 'FDY'), ('POY', 'POY'), ('PHTY', 'PHTY')],
          selected: _group,
          onChanged: (v) => setState(() => _group = v),
        ),
      ),
      Expanded(
        child: PagedList(
          key: ValueKey('$_group|$_search'),
          controller: widget.controller,
          fetch: (page, size) => api.getPage(
            '/api/products',
            page: page,
            pageSize: size,
            query: {'search': _search, 'group': _group},
          ),
          empty: const XEmpty(icon: LucideIcons.package, title: 'Chưa có sản phẩm phù hợp'),
          itemBuilder: (ctx, p, _) {
            final spec = p['specification'] is Map ? Map<String, dynamic>.from(p['specification'] as Map) : const {};
            final specLine = [
              if (safeStr(spec['yarnType']).isNotEmpty) safeStr(spec['yarnType']),
              if (safeStr(spec['denierCount']).isNotEmpty)
                '${safeStr(spec['denierCount'])}${spec['filamentCount'] != null ? '/${spec['filamentCount']}F' : ''}',
              if (safeStr(spec['sDorTBR'] ?? spec['sdorTBR']).isNotEmpty) safeStr(spec['sDorTBR'] ?? spec['sdorTBR']),
              if (safeStr(spec['color']).isNotEmpty) safeStr(spec['color']),
            ].join(' · ');

            return XCard(
              onTap: () async {
                if (await pushPage<bool>(ctx, ProductDetailScreen(productId: safeStr(p['id']))) == true) {
                  widget.controller.refresh();
                }
              },
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(
                    child: Wrap(
                      spacing: 6,
                      runSpacing: 6,
                      children: [
                        StatusChip(safeStr(p['sku'], '—'), tone: Tone.primary, dense: true),
                        if (safeStr(p['hsCode']).isNotEmpty) StatusChip('HS ${safeStr(p['hsCode'])}', dense: true),
                      ],
                    ),
                  ),
                  if (safeStr(p['countryOfOrigin']).isNotEmpty) ...[
                    const SizedBox(width: 8),
                    StatusChip(fmtCountry(safeStr(p['countryOfOrigin'])), tone: Tone.neutral, dense: true),
                  ],
                ]),
                const SizedBox(height: 8),
                Text(
                  safeStr(p['name'], '—'),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: ctx.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w700, height: 1.38),
                ),
                if (specLine.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(top: 5),
                    child: Text(specLine, maxLines: 1, overflow: TextOverflow.ellipsis, style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
                  ),
              ]),
            );
          },
        ),
      ),
    ]);
  }
}

// ═════════════════════════ Tab 2: Purchase Prices ═════════════════════════

class _PurchasePricesTab extends ConsumerStatefulWidget {
  final VoidCallback onMutated;
  const _PurchasePricesTab({super.key, required this.onMutated});

  @override
  ConsumerState<_PurchasePricesTab> createState() => _PurchasePricesTabState();
}

class _PurchasePricesTabState extends ConsumerState<_PurchasePricesTab> with AutomaticKeepAliveClientMixin {
  String _search = '';

  @override
  bool get wantKeepAlive => true;

  Future<void> _openDetail(Map<String, dynamic> bp) async {
    final changed = await showXSheet<bool>(
      context,
      title: safeStr(bp['productSku'], 'Giá mua'),
      subtitle: safeStr(bp['supplierName']),
      expand: true,
      builder: (_) => _PriceHistorySheet(id: safeStr(bp['id']), isPurchase: true, summary: bp),
    );
    if (changed == true && mounted) widget.onMutated();
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final c = context.c;
    final api = ref.read(apiClientProvider);
    return Column(children: [
      XConstrainedBody(child: XSearchField(hint: 'Tìm SKU, sản phẩm, nhà cung cấp…', onChanged: (v) => setState(() => _search = v))),
      Expanded(
        child: AsyncView<List<Map<String, dynamic>>>(
          load: (f) async => extractList(await api.get('/api/purchase-prices', forceRefresh: f)),
          builder: (ctx, rows, reload) {
            final list = filterRows(rows, _search, ['productSku', 'productName', 'supplierName', 'countryOfOrigin']);
            if (list.isEmpty) return const XEmpty(icon: LucideIcons.tag, title: 'Chưa có bảng giá mua');
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView.separated(
                padding: const EdgeInsets.fromLTRB(16, 4, 16, 96),
                itemCount: list.length,
                separatorBuilder: (_, _) => const SizedBox(height: 10),
                itemBuilder: (ctx, i) {
                  final r = list[i];
                  return XCard(
                    accent: c.import,
                    onTap: () => _openDetail(r),
                    child: Row(children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${safeStr(r['productSku'])} · ${safeStr(r['productName'])}',
                              maxLines: 2, overflow: TextOverflow.ellipsis, style: ctx.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                          const SizedBox(height: 4),
                          Text(
                            '${safeStr(r['supplierName'], '—')} · ${fmtCountry(safeStr(r['countryOfOrigin']))} · ${fmtDate(r['effectiveDate'])}',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: ctx.tt.bodySmall?.copyWith(color: c.muted),
                          ),
                        ]),
                      ),
                      const SizedBox(width: 10),
                      Text(fmtMoney(r['unitPrice'], safeStr(r['currency'], 'USD'), 3),
                          style: AppTheme.num(size: 15, weight: FontWeight.w700, color: c.import)),
                    ]),
                  );
                },
              ),
            );
          },
        ),
      ),
    ]);
  }
}

// ═════════════════════════ Tab 3: Sale Prices (with Batch Adjust) ═════════════════════════

class _SalePricesTab extends ConsumerStatefulWidget {
  final VoidCallback onMutated;
  const _SalePricesTab({super.key, required this.onMutated});

  @override
  ConsumerState<_SalePricesTab> createState() => _SalePricesTabState();
}

class _SalePricesTabState extends ConsumerState<_SalePricesTab> with AutomaticKeepAliveClientMixin {
  String _search = '';
  String _custType = 'ALL';
  final Set<String> _selectedIds = {};

  @override
  bool get wantKeepAlive => true;

  double? _marginPct(Map<String, dynamic> sp) {
    final buy = safeNum(sp['inputUnitPrice']);
    final sell = safeNum(sp['unitPrice']);
    if (buy <= 0) return null;
    final bCur = safeStr(sp['inputCurrency'], 'USD').toUpperCase();
    final sCur = safeStr(sp['currency'], 'USD').toUpperCase();
    final rate = safeNum(sp['exchangeRate'], 25450);
    double costInSale = buy;
    if (bCur == 'USD' && sCur == 'VND') costInSale = buy * rate;
    if (bCur == 'VND' && sCur == 'USD') costInSale = buy / rate;
    return ((sell - costInSale) / costInSale) * 100;
  }

  Future<void> _openBatchAdjust(List<Map<String, dynamic>> allRows) async {
    final selectedRows = allRows.where((r) => _selectedIds.contains(safeStr(r['id']))).toList();
    if (selectedRows.isEmpty) return;
    final ok = await showXSheet<bool>(
      context,
      title: 'Điều chỉnh ${selectedRows.length} giá bán',
      builder: (_) => _BatchSaleAdjustSheet(rows: selectedRows),
    );
    if (ok == true && mounted) {
      _selectedIds.clear();
      widget.onMutated();
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final c = context.c;
    final auth = ref.watch(authProvider);
    final api = ref.read(apiClientProvider);

    return AsyncView<List<Map<String, dynamic>>>(
      load: (f) async => extractList(await api.get('/api/sale-prices', forceRefresh: f)),
      builder: (ctx, rows, reload) {
        final filtered = filterRows(rows, _search, ['outputSku', 'outputProductName', 'inputProductSku', 'customerName'])
            .where((r) => _custType == 'ALL' || safeStr(r['customerType']).toLowerCase() == _custType.toLowerCase())
            .toList();

        return Column(children: [
          XSearchField(hint: 'Tìm mã bán, mã gốc, khách hàng…', onChanged: (v) => setState(() => _search = v)),
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: XFilterChips<String>(
              options: const [
                ('ALL', 'Tất cả'),
                ('ForeignBuyer', 'Khách nước ngoài'),
                ('ParentCompany', 'Công ty mẹ'),
                ('Domestic', 'Nội địa'),
              ],
              selected: _custType,
              onChanged: (v) => setState(() => _custType = v),
            ),
          ),
          if (_selectedIds.isNotEmpty)
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 2, 16, 6),
              child: XCard(
                color: c.exportSoft,
                padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                child: Row(children: [
                  Expanded(
                    child: Text(
                      'Đã chọn ${_selectedIds.length} giá',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: ctx.tt.titleSmall?.copyWith(color: c.export),
                    ),
                  ),
                  TextButton(onPressed: () => setState(() => _selectedIds.clear()), child: const Text('Huỷ')),
                  const SizedBox(width: 4),
                  FilledButton(onPressed: () => _openBatchAdjust(rows), child: const Text('Điều chỉnh')),
                ]),
              ),
            ),
          Expanded(
            child: filtered.isEmpty
                ? const XEmpty(icon: LucideIcons.badgeDollarSign, title: 'Chưa có bảng giá bán')
                : RefreshIndicator(
                    onRefresh: reload,
                    child: ListView.separated(
                      padding: const EdgeInsets.fromLTRB(16, 4, 16, 96),
                      itemCount: filtered.length,
                      separatorBuilder: (_, _) => const SizedBox(height: 10),
                      itemBuilder: (ctx, i) {
                        final r = filtered[i];
                        final id = safeStr(r['id']);
                        final sel = _selectedIds.contains(id);
                        final margin = _marginPct(r);
                        final marginTone = margin == null ? Tone.neutral : (margin < 0 ? Tone.danger : (margin < 3 ? Tone.warn : Tone.export));
                        return XCard(
                          color: sel ? c.exportSoft : null,
                          accent: c.export,
                          onLongPress: auth.can(Mod.pricing, Act.edit)
                              ? () => setState(() => sel ? _selectedIds.remove(id) : _selectedIds.add(id))
                              : null,
                          onTap: () async {
                            if (_selectedIds.isNotEmpty) {
                              setState(() => sel ? _selectedIds.remove(id) : _selectedIds.add(id));
                              return;
                            }
                            final changed = await showXSheet<bool>(
                              ctx,
                              title: safeStr(r['outputSku'], 'Giá bán'),
                              subtitle: safeStr(r['customerName']),
                              expand: true,
                              builder: (_) => _PriceHistorySheet(id: id, isPurchase: false, summary: r),
                            );
                            if (changed == true && mounted) widget.onMutated();
                          },
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Row(children: [
                              if (sel) Padding(padding: const EdgeInsets.only(right: 6), child: Icon(LucideIcons.circleCheck, size: 17, color: c.export)),
                              Flexible(child: StatusChip(safeStr(r['outputSku']), tone: Tone.export, dense: true)),
                              const SizedBox(width: 6),
                              Flexible(
                                child: Text(
                                  '← ${safeStr(r['inputProductSku'])}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: AppTheme.mono(size: 11.5, color: c.muted),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Text(fmtMoney(r['unitPrice'], safeStr(r['currency'], 'USD'), 3),
                                  style: AppTheme.num(size: 14.5, weight: FontWeight.w700, color: c.export)),
                            ]),
                            const SizedBox(height: 6),
                            Text(safeStr(r['customerName'], 'Khách hàng chung'),
                                maxLines: 1, overflow: TextOverflow.ellipsis, style: ctx.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                            const SizedBox(height: 4),
                            Row(children: [
                              Expanded(
                                child: Text(
                                  'Mua ${fmtMoney(r['inputUnitPrice'], safeStr(r['inputCurrency'], 'USD'), 3)} · ${fmtDate(r['effectiveDate'])}',
                                  style: ctx.tt.bodySmall?.copyWith(color: c.muted),
                                ),
                              ),
                              if (margin != null)
                                StatusChip('Biên ${margin >= 0 ? '+' : ''}${margin.toStringAsFixed(1)}%', tone: marginTone, dense: true),
                            ]),
                          ]),
                        );
                      },
                    ),
                  ),
          ),
        ]);
      },
    );
  }
}

// ═════════════════════════ Price Detail + History + Adjust + Delete ═════════════════════════

class _PriceHistorySheet extends ConsumerStatefulWidget {
  final String id;
  final bool isPurchase;
  final Map<String, dynamic> summary;
  const _PriceHistorySheet({required this.id, required this.isPurchase, required this.summary});

  @override
  ConsumerState<_PriceHistorySheet> createState() => _PriceHistorySheetState();
}

class _PriceHistorySheetState extends ConsumerState<_PriceHistorySheet> {
  Future<void> _delete() async {
    final ok = await confirmAction(
      context,
      title: widget.isPurchase ? 'Xoá giá mua này?' : 'Xoá giá bán này?',
      message: 'Hệ thống sẽ khôi phục mức giá trước đó (nếu có).',
      confirmLabel: 'Xoá',
      danger: true,
    );
    if (!ok) return;
    try {
      final path = widget.isPurchase ? '/api/purchase-prices/${widget.id}' : '/api/sale-prices/${widget.id}';
      await ref.read(apiClientProvider).delete(path);
      if (mounted) {
        showSnack(context, 'Đã xoá mức giá');
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  Future<void> _adjust(Map<String, dynamic> detail) async {
    final ok = await showXSheet<bool>(
      context,
      title: widget.isPurchase ? 'Điều chỉnh giá mua' : 'Điều chỉnh giá bán',
      expand: true,
      builder: (_) => widget.isPurchase
          ? _PurchasePriceFormSheet(adjustFrom: detail)
          : _SalePriceFormSheet(adjustFrom: detail),
    );
    if (ok == true && mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiClientProvider);
    final auth = ref.watch(authProvider);
    final path = widget.isPurchase ? '/api/purchase-prices/${widget.id}' : '/api/sale-prices/${widget.id}';
    return AsyncView<Map<String, dynamic>>(
      load: (f) async => extractMap(await api.get(path, forceRefresh: f)),
      builder: (ctx, d, _) {
        final c = ctx.c;
        final history = listOf(d['history']);
        final cur = safeStr(d['currency'], 'USD');
        return Column(children: [
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 20), children: [
              XSection(
                title: 'Mức giá hiện hành',
                padding: EdgeInsets.zero,
                child: InfoList([
                  InfoRow(widget.isPurchase ? 'Mã SKU' : 'Mã bán',
                      safeStr(widget.isPurchase ? d['productSku'] : d['outputSku'])),
                  InfoRow('Tên hàng',
                      safeStr(widget.isPurchase ? d['productName'] : d['outputProductName'], safeStr(d['inputProductName']))),
                  InfoRow(widget.isPurchase ? 'Nhà cung cấp' : 'Khách hàng',
                      safeStr(widget.isPurchase ? d['supplierName'] : d['customerName'], '—')),
                  InfoRow('Đơn giá', fmtMoney(d['unitPrice'], cur, 3), numeric: true, valueColor: widget.isPurchase ? c.import : c.export),
                  InfoRow('Ngày hiệu lực', fmtDate(d['effectiveDate'])),
                  if (safeStr(d['notes']).isNotEmpty) InfoRow('Ghi chú', safeStr(d['notes'])),
                ]),
              ),
              XSection(
                title: 'Lịch sử biến động (${history.length})',
                boxed: history.isNotEmpty,
                child: history.isEmpty
                    ? const XEmpty(icon: LucideIcons.history, title: 'Chưa có lịch sử điều chỉnh')
                    : InfoList([
                        for (final h in history)
                          XListRow(
                            title: fmtMoney(h['unitPrice'], safeStr(h['currency'], cur), 3),
                            subtitle: '${fmtDate(h['effectiveDate'])}${safeStr(h['notes']).isEmpty ? '' : ' · ${safeStr(h['notes'])}'}',
                            trailing: h['isActive'] == true ? const StatusChip('Đang áp dụng', tone: Tone.export, dense: true) : null,
                          ),
                      ]),
              ),
            ]),
          ),
          XBottomBar(children: [
            if (auth.can(Mod.pricing, Act.delete))
              XButton(label: 'Xoá', icon: LucideIcons.trash2, outlined: true, danger: true, onPressed: _delete),
            if (auth.can(Mod.pricing, Act.create))
              XButton(label: 'Điều chỉnh giá', icon: LucideIcons.trendingUp, onPressed: () => _adjust(d)),
          ]),
        ]);
      },
    );
  }
}

// ═════════════════════════ Purchase Price Create / Adjust Sheet ═════════════════════════

class _PurchasePriceFormSheet extends ConsumerStatefulWidget {
  final Map<String, dynamic>? adjustFrom;
  const _PurchasePriceFormSheet({this.adjustFrom});

  @override
  ConsumerState<_PurchasePriceFormSheet> createState() => _PurchasePriceFormSheetState();
}

class _PurchasePriceFormSheetState extends ConsumerState<_PurchasePriceFormSheet> {
  final _form = GlobalKey<FormState>();
  final _price = TextEditingController();
  final _notes = TextEditingController();
  final _cascadeDelta = TextEditingController();

  String? _productId;
  String? _productLabel;
  String? _productOrigin;
  String? _supplierId;
  String? _supplierName;
  String _currency = 'USD';
  DateTime _effectiveDate = DateTime.now();
  bool _saving = false;
  List<Map<String, dynamic>> _linkedSales = [];
  String _cascadeMode = 'none'; // none | amount | percent

  bool get _isAdjust => widget.adjustFrom != null;

  @override
  void initState() {
    super.initState();
    final a = widget.adjustFrom;
    if (a != null) {
      _productId = safeStr(a['productId']);
      _productLabel = '${safeStr(a['productSku'])} · ${safeStr(a['productName'])}';
      _supplierId = strOrNull(safeStr(a['supplierId']));
      _supplierName = strOrNull(safeStr(a['supplierName']));
      _currency = safeStr(a['currency'], 'USD');
      _price.text = safeNum(a['unitPrice']).toString();
      _loadLinkedSales(safeStr(a['id']));
    }
  }

  Future<void> _loadLinkedSales(String purchasePriceId) async {
    try {
      final rows = extractList(await ref.read(apiClientProvider).get('/api/sale-prices', query: {'purchasePriceId': purchasePriceId}));
      if (mounted) setState(() => _linkedSales = rows);
    } catch (_) {}
  }

  @override
  void dispose() {
    _price.dispose();
    _notes.dispose();
    _cascadeDelta.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    if (_productId == null) {
      showSnack(context, 'Vui lòng chọn sản phẩm', error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      List<Map<String, dynamic>>? cascade;
      if (_isAdjust && _linkedSales.isNotEmpty && _cascadeMode != 'none') {
        final d = safeNum(_cascadeDelta.text);
        cascade = [
          for (final sp in _linkedSales)
            {
              'salePriceId': sp['id'],
              'newUnitPrice': _cascadeMode == 'percent'
                  ? double.parse((safeNum(sp['unitPrice']) * (1 + d / 100)).toStringAsFixed(4))
                  : double.parse((safeNum(sp['unitPrice']) + d).toStringAsFixed(4)),
              'notes': 'Điều chỉnh theo giá mua',
            },
        ];
      }
      await ref.read(apiClientProvider).post('/api/purchase-prices', data: {
        'productId': _productId,
        'supplierId': _supplierId,
        'supplierName': _supplierName,
        'currency': _currency,
        'unitPrice': safeNum(_price.text),
        'notes': strOrNull(_notes.text),
        'effectiveDate': toApiDate(_effectiveDate),
        'isPriceAdjustment': _isAdjust,
        'salePriceAdjustments': ?cascade,
      });
      if (!mounted) return;
      showSnack(context, _isAdjust ? 'Đã điều chỉnh giá mua' : 'Đã tạo giá mua');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiClientProvider);
    final c = context.c;
    return Column(children: [
      Expanded(
        child: Form(
          key: _form,
          child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 20), children: [
            XPickerField(
              label: 'Sản phẩm',
              required: true,
              valueLabel: _productLabel,
              onTap: _isAdjust
                  ? null
                  : () async {
                      try {
                        final all = await api.getAll('/api/products');
                        if (!context.mounted) return;
                        final p = await pickFromList(
                          context,
                          title: 'Chọn sản phẩm',
                          loader: (q) async => filterRows(all, q, ['sku', 'name']),
                          titleOf: (r) => '${safeStr(r['sku'])} · ${safeStr(r['name'])}',
                          subtitleOf: (r) => fmtCountry(safeStr(r['countryOfOrigin'])),
                        );
                        if (p != null) {
                          setState(() {
                            _productId = safeStr(p['id']);
                            _productLabel = '${safeStr(p['sku'])} · ${safeStr(p['name'])}';
                            _productOrigin = safeStr(p['countryOfOrigin']);
                          });
                        }
                      } catch (e) {
                        if (context.mounted) showSnack(context, e.toString(), error: true);
                      }
                    },
            ),
            XPickerField(
              label: 'Nhà cung cấp',
              required: true,
              valueLabel: _supplierName,
              onTap: _isAdjust
                  ? null
                  : () async {
                      try {
                        final all = await api.getAll('/api/suppliers');
                        if (!context.mounted) return;
                        final s = await pickFromList(
                          context,
                          title: 'Chọn nhà cung cấp',
                          loader: (q) async => filterRows(all, q, ['companyName', 'tradeName', 'country']),
                          titleOf: (r) => safeStr(r['companyName']),
                          subtitleOf: (r) => fmtCountry(safeStr(r['country'])),
                        );
                        if (s != null) {
                          setState(() {
                            _supplierId = safeStr(s['id']);
                            _supplierName = safeStr(s['companyName']);
                          });
                        }
                      } catch (e) {
                        if (context.mounted) showSnack(context, e.toString(), error: true);
                      }
                    },
            ),
            if (_productOrigin != null && _productOrigin!.isNotEmpty && !_isAdjust)
              Padding(
                padding: const EdgeInsets.only(bottom: 12),
                child: Text('Lưu ý: Quốc gia NCC phải khớp xuất xứ sản phẩm (${fmtCountry(_productOrigin)}).',
                    style: context.tt.bodySmall?.copyWith(color: c.muted)),
              ),
            Row(children: [
              Expanded(
                child: XDropdown<String>(
                  label: 'Tiền tệ',
                  value: _currency,
                  items: const [('USD', 'USD'), ('VND', 'VND')],
                  onChanged: _isAdjust ? null : (v) => setState(() => _currency = v ?? 'USD'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(child: XNumberField(controller: _price, label: 'Đơn giá mới', required: true)),
            ]),
            XDateField(
              label: 'Ngày hiệu lực',
              clearable: false,
              value: _effectiveDate,
              onChanged: (d) {
                if (d != null) setState(() => _effectiveDate = d);
              },
            ),
            if (_isAdjust && _linkedSales.isNotEmpty) ...[
              FormGroupTitle('Cập nhật theo ${_linkedSales.length} giá bán liên kết'),
              XSegmented<String>(
                options: const [('none', 'Giữ nguyên'), ('amount', '+/- Số tiền'), ('percent', '+/- %')],
                selected: _cascadeMode,
                onChanged: (v) => setState(() => _cascadeMode = v),
              ),
              const SizedBox(height: 10),
              if (_cascadeMode != 'none')
                XNumberField(
                  controller: _cascadeDelta,
                  allowNegative: true,
                  label: _cascadeMode == 'percent' ? 'Mức thay đổi (% — âm để giảm)' : 'Mức thay đổi (âm để giảm)',
                  suffixText: _cascadeMode == 'percent' ? '%' : _currency,
                ),
            ],
            XTextField(controller: _notes, label: 'Ghi chú', maxLines: 2),
          ]),
        ),
      ),
      XBottomBar(children: [
        XButton(label: _isAdjust ? 'Lưu điều chỉnh' : 'Lưu giá mua', icon: LucideIcons.check, loading: _saving, onPressed: _save),
      ]),
    ]);
  }
}

// ═════════════════════════ Sale Price Create / Adjust Sheet ═════════════════════════

class _SalePriceFormSheet extends ConsumerStatefulWidget {
  final Map<String, dynamic>? adjustFrom;
  const _SalePriceFormSheet({this.adjustFrom});

  @override
  ConsumerState<_SalePriceFormSheet> createState() => _SalePriceFormSheetState();
}

class _SalePriceFormSheetState extends ConsumerState<_SalePriceFormSheet> {
  final _form = GlobalKey<FormState>();
  final _outSku = TextEditingController();
  final _outName = TextEditingController();
  final _price = TextEditingController();
  final _rate = TextEditingController(text: '25450');
  final _notes = TextEditingController();

  String? _purchasePriceId;
  String? _purchaseLabel;
  String? _customerId;
  String? _customerName;
  String? _destCountry;
  String _customerType = 'ForeignBuyer';
  String _currency = 'USD';
  DateTime _effectiveDate = DateTime.now();
  bool _saving = false;

  bool get _isAdjust => widget.adjustFrom != null;

  @override
  void initState() {
    super.initState();
    final a = widget.adjustFrom;
    if (a != null) {
      _purchasePriceId = safeStr(a['purchasePriceId']);
      _purchaseLabel = '${safeStr(a['inputProductSku'])} · ${fmtMoney(a['inputUnitPrice'], safeStr(a['inputCurrency'], 'USD'), 3)}';
      _outSku.text = safeStr(a['outputSku']);
      _outName.text = safeStr(a['outputProductName']);
      _customerId = strOrNull(safeStr(a['customerId']));
      _customerName = strOrNull(safeStr(a['customerName']));
      _destCountry = strOrNull(safeStr(a['destinationCountry']));
      _customerType = safeStr(a['customerType'], 'ForeignBuyer');
      _currency = safeStr(a['currency'], 'USD');
      _price.text = safeNum(a['unitPrice']).toString();
      if (a['exchangeRate'] != null) _rate.text = safeNum(a['exchangeRate']).toString();
    }
  }

  @override
  void dispose() {
    _outSku.dispose();
    _outName.dispose();
    _price.dispose();
    _rate.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    if (_purchasePriceId == null) {
      showSnack(context, 'Vui lòng chọn giá mua đầu vào', error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      await ref.read(apiClientProvider).post('/api/sale-prices', data: {
        'purchasePriceId': _purchasePriceId,
        'outputSku': _outSku.text.trim().toUpperCase(),
        'outputProductName': strOrNull(_outName.text),
        'customerId': _customerId,
        'customerName': _customerName,
        'customerType': _customerType,
        'destinationCountry': _destCountry,
        'currency': _currency,
        'unitPrice': safeNum(_price.text),
        'exchangeRate': numOrNull(_rate.text),
        'notes': strOrNull(_notes.text),
        'effectiveDate': toApiDate(_effectiveDate),
        'isPriceAdjustment': _isAdjust,
      });
      if (!mounted) return;
      showSnack(context, _isAdjust ? 'Đã điều chỉnh giá bán' : 'Đã tạo giá bán');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiClientProvider);
    return Column(children: [
      Expanded(
        child: Form(
          key: _form,
          child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 20), children: [
            XPickerField(
              label: 'Giá mua đầu vào',
              required: true,
              valueLabel: _purchaseLabel,
              onTap: _isAdjust
                  ? null
                  : () async {
                      try {
                        final all = extractList(await api.get('/api/purchase-prices'));
                        if (!context.mounted) return;
                        final p = await pickFromList(
                          context,
                          title: 'Chọn giá mua đầu vào',
                          loader: (q) async => filterRows(all, q, ['productSku', 'productName', 'supplierName']),
                          titleOf: (r) => '${safeStr(r['productSku'])} · ${safeStr(r['productName'])}',
                          subtitleOf: (r) =>
                              '${safeStr(r['supplierName'])} · ${fmtMoney(r['unitPrice'], safeStr(r['currency'], 'USD'), 3)}',
                        );
                        if (p != null) {
                          setState(() {
                            _purchasePriceId = safeStr(p['id']);
                            _purchaseLabel =
                                '${safeStr(p['productSku'])} · ${fmtMoney(p['unitPrice'], safeStr(p['currency'], 'USD'), 3)}';
                            if (_outSku.text.isEmpty) _outSku.text = safeStr(p['productSku']);
                            if (_outName.text.isEmpty) _outName.text = safeStr(p['productName']);
                          });
                        }
                      } catch (e) {
                        if (context.mounted) showSnack(context, e.toString(), error: true);
                      }
                    },
            ),
            XTextField(controller: _outSku, label: 'Mã SKU bán ra', required: true, textCapitalization: TextCapitalization.characters),
            XTextField(controller: _outName, label: 'Tên sản phẩm bán ra'),
            XPickerField(
              label: 'Khách hàng',
              valueLabel: _customerName,
              onTap: _isAdjust
                  ? null
                  : () async {
                      try {
                        final all = await api.getAll('/api/customers');
                        if (!context.mounted) return;
                        final cu = await pickFromList(
                          context,
                          title: 'Chọn khách hàng',
                          loader: (q) async => filterRows(all, q, ['companyName', 'country']),
                          titleOf: (r) => safeStr(r['companyName']),
                          subtitleOf: (r) => fmtCountry(safeStr(r['country'])),
                        );
                        if (cu != null) {
                          setState(() {
                            _customerId = safeStr(cu['id']);
                            _customerName = safeStr(cu['companyName']);
                            _destCountry = strOrNull(safeStr(cu['country']));
                          });
                        }
                      } catch (e) {
                        if (context.mounted) showSnack(context, e.toString(), error: true);
                      }
                    },
            ),
            XDropdown<String>(
              label: 'Nhóm khách hàng',
              value: _customerType,
              items: const [
                ('ForeignBuyer', 'Khách nước ngoài'),
                ('ParentCompany', 'Công ty mẹ'),
                ('Domestic', 'Khách nội địa'),
              ],
              onChanged: _isAdjust ? null : (v) => setState(() => _customerType = v ?? 'ForeignBuyer'),
            ),
            Row(children: [
              Expanded(
                child: XDropdown<String>(
                  label: 'Tiền tệ bán',
                  value: _currency,
                  items: const [('USD', 'USD'), ('VND', 'VND')],
                  onChanged: _isAdjust ? null : (v) => setState(() => _currency = v ?? 'USD'),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(child: XNumberField(controller: _price, label: 'Đơn giá bán', required: true)),
            ]),
            Row(children: [
              Expanded(child: XNumberField(controller: _rate, label: 'Tỷ giá quy đổi')),
              const SizedBox(width: 12),
              Expanded(
                child: XDateField(
                  label: 'Ngày hiệu lực',
                  clearable: false,
                  value: _effectiveDate,
                  onChanged: (d) {
                    if (d != null) setState(() => _effectiveDate = d);
                  },
                ),
              ),
            ]),
            XTextField(controller: _notes, label: 'Ghi chú', maxLines: 2),
          ]),
        ),
      ),
      XBottomBar(children: [
        XButton(label: _isAdjust ? 'Lưu điều chỉnh' : 'Lưu giá bán', icon: LucideIcons.check, loading: _saving, onPressed: _save),
      ]),
    ]);
  }
}

class _BatchSaleAdjustSheet extends ConsumerStatefulWidget {
  final List<Map<String, dynamic>> rows;
  const _BatchSaleAdjustSheet({required this.rows});

  @override
  ConsumerState<_BatchSaleAdjustSheet> createState() => _BatchSaleAdjustSheetState();
}

class _BatchSaleAdjustSheetState extends ConsumerState<_BatchSaleAdjustSheet> {
  final _delta = TextEditingController();
  final _notes = TextEditingController();
  String _mode = 'amount'; // amount | percent
  bool _saving = false;

  @override
  void dispose() {
    _delta.dispose();
    _notes.dispose();
    super.dispose();
  }

  double _nextPrice(double old) {
    final d = safeNum(_delta.text);
    final raw = _mode == 'percent' ? old * (1 + d / 100) : old + d;
    return double.parse((raw < 0 ? 0.0 : raw).toStringAsFixed(4));
  }

  Future<void> _submit() async {
    if (safeNum(_delta.text) == 0) {
      showSnack(context, 'Nhập mức tăng/giảm khác 0', error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      await ref.read(apiClientProvider).post('/api/sale-prices/batch-adjust', data: {
        'effectiveDate': toApiDate(DateTime.now()),
        'adjustments': [
          for (final r in widget.rows)
            {
              'salePriceId': r['id'],
              'newUnitPrice': _nextPrice(safeNum(r['unitPrice'])),
              'notes': strOrNull(_notes.text),
            },
        ],
      });
      if (!mounted) return;
      showSnack(context, 'Đã điều chỉnh ${widget.rows.length} giá bán');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), children: [
      XSegmented<String>(
        options: const [('amount', '+/- Số tiền'), ('percent', '+/- Phần trăm (%)')],
        selected: _mode,
        onChanged: (v) => setState(() => _mode = v),
      ),
      const SizedBox(height: 14),
      XNumberField(
        controller: _delta,
        allowNegative: true,
        label: _mode == 'percent' ? 'Thay đổi (% — âm để giảm)' : 'Thay đổi giá (âm để giảm)',
        onChanged: (_) => setState(() {}),
      ),
      XTextField(controller: _notes, label: 'Lý do điều chỉnh'),
      for (final r in widget.rows.take(5))
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Row(children: [
            Expanded(child: Text('${safeStr(r['outputSku'])} · ${safeStr(r['customerName'])}', maxLines: 1, overflow: TextOverflow.ellipsis)),
            Text(
              '${fmtNum(r['unitPrice'], maxDec: 3)} → ${fmtNum(_nextPrice(safeNum(r['unitPrice'])), maxDec: 3)}',
              style: AppTheme.num(size: 13, color: c.export),
            ),
          ]),
        ),
      if (widget.rows.length > 5) Text('… và ${widget.rows.length - 5} dòng khác', style: context.tt.bodySmall?.copyWith(color: c.muted)),
      const SizedBox(height: 16),
      XButton(label: 'Áp dụng hàng loạt', icon: LucideIcons.check, loading: _saving, onPressed: _submit),
    ]);
  }
}

// ═════════════════════════ Tab 4: Pricing Summary (Matrix / Supplier / Customer) ═════════════════════════

class _PricingSummaryTab extends ConsumerStatefulWidget {
  const _PricingSummaryTab({super.key});

  @override
  ConsumerState<_PricingSummaryTab> createState() => _PricingSummaryTabState();
}

class _PricingSummaryTabState extends ConsumerState<_PricingSummaryTab> with AutomaticKeepAliveClientMixin {
  String _view = 'matrix'; // matrix | supplier | customer
  String _filter = 'ALL'; // ALL | UNMAPPED | RISK

  @override
  bool get wantKeepAlive => true;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final api = ref.read(apiClientProvider);
    return AsyncView<({List<Map<String, dynamic>> buys, List<Map<String, dynamic>> sells})>(
      load: (f) async {
        final r = await Future.wait([
          api.get('/api/purchase-prices', forceRefresh: f).then(extractList),
          api.get('/api/sale-prices', forceRefresh: f).then(extractList),
        ]);
        return (buys: r[0], sells: r[1]);
      },
      builder: (ctx, data, reload) {
        final c = ctx.c;
        final mappedBuyIds = data.sells.map((s) => safeStr(s['purchasePriceId'])).toSet();
        final unmapped = data.buys.where((b) => !mappedBuyIds.contains(safeStr(b['id']))).toList();

        double? calcMarginPct(Map<String, dynamic> sp) {
          final bCur = safeStr(sp['inputCurrency'], 'USD').toUpperCase();
          final sCur = safeStr(sp['currency'], 'USD').toUpperCase();
          final buy = safeNum(sp['inputUnitPrice']);
          final sell = safeNum(sp['unitPrice']);
          if (buy <= 0) return null;
          final rate = safeNum(sp['exchangeRate'], 25450);
          var costInSale = buy;
          if (bCur == 'USD' && sCur == 'VND') costInSale = buy * rate;
          if (bCur == 'VND' && sCur == 'USD') costInSale = rate > 0 ? buy / rate : 0;
          if (costInSale <= 0) return null;
          return ((sell - costInSale) / costInSale) * 100;
        }

        final riskCount = data.sells.where((s) {
          final m = calcMarginPct(s);
          return m != null && m < 3;
        }).length;

        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: Sp.page, children: [
            MetricGrid([
              MetricTile(label: 'Giá mua đang áp dụng', value: '${data.buys.length}'),
              MetricTile(label: 'Giá bán đang áp dụng', value: '${data.sells.length}', tone: Tone.export),
              MetricTile(label: 'Chưa có giá bán', value: '${unmapped.length}', tone: unmapped.isEmpty ? null : Tone.warn),
              MetricTile(label: 'Biên rủi ro (<3%)', value: '$riskCount', tone: riskCount == 0 ? null : Tone.danger),
            ]),
            const SizedBox(height: 12),
            SizedBox(
              width: double.infinity,
              child: XSegmented<String>(
                options: const [('matrix', 'Ma trận'), ('supplier', 'Theo NCC'), ('customer', 'Theo KH')],
                selected: _view,
                onChanged: (v) => setState(() => _view = v),
              ),
            ),
            const SizedBox(height: 10),
            if (_view == 'matrix') ...[
              XFilterChips<String>(
                padding: EdgeInsets.zero,
                options: const [('ALL', 'Tất cả'), ('RISK', 'Biên <3%'), ('UNMAPPED', 'Chưa map giá bán')],
                selected: _filter,
                onChanged: (v) => setState(() => _filter = v),
              ),
              const SizedBox(height: 10),
              if (_filter == 'UNMAPPED')
                for (final b in unmapped)
                  XCard(
                    accent: c.warn,
                    margin: const EdgeInsets.only(bottom: 8),
                    child: Row(children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('${safeStr(b['productSku'])} · ${safeStr(b['productName'])}', style: ctx.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                          Text(safeStr(b['supplierName']), style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
                        ]),
                      ),
                      const StatusChip('Chưa có giá bán', tone: Tone.warn, dense: true),
                    ]),
                  )
              else
                for (final sp in data.sells.where((s) {
                  if (_filter == 'RISK') {
                    final m = calcMarginPct(s);
                    return m != null && m < 3;
                  }
                  return true;
                }))
                  Builder(builder: (ctx) {
                    final m = calcMarginPct(sp);
                    return XCard(
                      margin: const EdgeInsets.only(bottom: 8),
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Row(children: [
                          Expanded(
                            child: Text(
                              '${safeStr(sp['inputProductSku'])} → ${safeStr(sp['outputSku'])}',
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: AppTheme.mono(size: 13, weight: FontWeight.w700, color: c.text),
                            ),
                          ),
                          const SizedBox(width: 8),
                          m == null
                              ? const StatusChip('N/A', dense: true)
                              : StatusChip('${m >= 0 ? '+' : ''}${m.toStringAsFixed(1)}%',
                                  tone: m < 0 ? Tone.danger : (m < 3 ? Tone.warn : Tone.export), dense: true),
                        ]),
                        const SizedBox(height: 4),
                        Text(
                          '${safeStr(sp['inputSupplierName'])} → ${safeStr(sp['customerName'], 'Khách chung')}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: ctx.tt.bodySmall?.copyWith(color: c.muted),
                        ),
                        const SizedBox(height: 4),
                        Text(
                          'Mua ${fmtMoney(sp['inputUnitPrice'], safeStr(sp['inputCurrency'], 'USD'), 3)} · Bán ${fmtMoney(sp['unitPrice'], safeStr(sp['currency'], 'USD'), 3)}',
                          style: AppTheme.num(size: 13, color: c.textSub),
                        ),
                      ]),
                    );
                  }),
            ] else if (_view == 'supplier') ...[
              for (final entry in _groupBy(data.buys, 'supplierName').entries)
                XCard(
                  padding: EdgeInsets.zero,
                  margin: const EdgeInsets.only(bottom: 8),
                  child: XListRow(
                    icon: LucideIcons.factory,
                    iconColor: c.import,
                    title: entry.key,
                    subtitle: entry.value.map((e) => safeStr(e['productSku'])).take(4).join(', '),
                    trailing: StatusChip('${entry.value.length} mã', tone: Tone.primary, dense: true),
                  ),
                ),
            ] else ...[
              for (final entry in _groupBy(data.sells, 'customerName').entries)
                XCard(
                  padding: EdgeInsets.zero,
                  margin: const EdgeInsets.only(bottom: 8),
                  child: XListRow(
                    icon: LucideIcons.building2,
                    iconColor: c.export,
                    title: entry.key,
                    subtitle: entry.value.map((e) => safeStr(e['outputSku'])).take(4).join(', '),
                    trailing: StatusChip('${entry.value.length} giá', tone: Tone.export, dense: true),
                  ),
                ),
            ],
          ]),
        );
      },
    );
  }

  Map<String, List<Map<String, dynamic>>> _groupBy(List<Map<String, dynamic>> rows, String key) {
    final map = <String, List<Map<String, dynamic>>>{};
    for (final r in rows) {
      final k = safeStr(r[key], 'Chưa phân loại');
      (map[k] ??= []).add(r);
    }
    return map;
  }
}

// ═════════════════════════ Tab 5: Global Product History ═════════════════════════

class _ProductHistoryTab extends ConsumerStatefulWidget {
  const _ProductHistoryTab();

  @override
  ConsumerState<_ProductHistoryTab> createState() => _ProductHistoryTabState();
}

class _ProductHistoryTabState extends ConsumerState<_ProductHistoryTab> with AutomaticKeepAliveClientMixin {
  String _search = '';
  String _type = '';
  DateTime? _from;
  DateTime? _to;

  @override
  bool get wantKeepAlive => true;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final api = ref.read(apiClientProvider);
    final c = context.c;

    return Column(children: [
      XSearchField(hint: 'Tìm SKU, sản phẩm, mã lô, đối tác…', onChanged: (v) => setState(() => _search = v)),
      Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: XFilterChips<String>(
          options: const [('', 'Tất cả'), ('Import', 'Nhập khẩu'), ('Export', 'Xuất khẩu')],
          selected: _type,
          onChanged: (v) => setState(() => _type = v),
        ),
      ),
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 8),
        child: Row(children: [
          Expanded(
            child: XDateField(
              label: 'Từ ngày',
              margin: EdgeInsets.zero,
              value: _from,
              onChanged: (d) => setState(() => _from = d),
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: XDateField(
              label: 'Đến ngày',
              margin: EdgeInsets.zero,
              value: _to,
              onChanged: (d) => setState(() => _to = d),
            ),
          ),
        ]),
      ),
      Expanded(
        child: AsyncView<Map<String, dynamic>>(
          key: ValueKey('$_search|$_type|$_from|$_to'),
          load: (f) async => extractMap(await api.get(
            '/api/products/history',
            query: {
              if (_search.isNotEmpty) 'search': _search,
              if (_type.isNotEmpty) 'type': _type,
              if (_from != null) 'fromDate': toIsoDate(_from!),
              if (_to != null) 'toDate': toIsoDate(_to!),
            },
            forceRefresh: f,
          )),
          builder: (ctx, data, reload) {
            final items = listOf(data['items']);
            return RefreshIndicator(
              onRefresh: reload,
              child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
                MetricGrid([
                  MetricTile(label: 'Tổng nhập', value: fmtQty(data['totalImportQuantity']), tone: Tone.primary),
                  MetricTile(label: 'Tổng xuất', value: fmtQty(data['totalExportQuantity']), tone: Tone.export),
                  MetricTile(label: 'Tồn ước tính', value: fmtQty(data['totalRemainingQuantity'])),
                  MetricTile(label: 'Giao dịch', value: '${safeInt(data['totalTransactions'], items.length)}'),
                ]),
                const SizedBox(height: 12),
                if (items.isEmpty)
                  const XEmpty(icon: LucideIcons.history, title: 'Không có lịch sử nhập/xuất')
                else
                  for (final h in items)
                    XCard(
                      accent: isImport(h['shipmentType']) ? c.import : c.export,
                      margin: const EdgeInsets.only(bottom: 8),
                      onTap: safeStr(h['shipmentId']).isEmpty
                          ? null
                          : () => pushPage(ctx, ShipmentDetailScreen(shipmentId: safeStr(h['shipmentId']))),
                      child: Row(children: [
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Row(children: [
                              TypeBadge(h['shipmentType']),
                              const SizedBox(width: 6),
                              Flexible(
                                child: Text(
                                  '${safeStr(h['sku'])} · ${safeStr(h['shipmentCode'])}',
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: AppTheme.mono(size: 12.5, weight: FontWeight.w700, color: c.text),
                                ),
                              ),
                            ]),
                            const SizedBox(height: 4),
                            Text('${safeStr(h['productName'])} · ${safeStr(h['partnerName'], '—')}',
                                maxLines: 1, overflow: TextOverflow.ellipsis, style: ctx.tt.bodySmall?.copyWith(color: c.textSub)),
                            Text('${fmtDate(h['date'])} · ${fmtQty(h['quantity'])}',
                                style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
                          ]),
                        ),
                        const SizedBox(width: 8),
                        Text(fmtMoney(h['totalAmount'], safeStr(h['currency'], 'USD')),
                            style: AppTheme.num(size: 13.5, weight: FontWeight.w700)),
                      ]),
                    ),
              ]),
            );
          },
        ),
      ),
    ]);
  }
}

// ═════════════════════════ Tab 6: HS Codes & Tax Estimator ═════════════════════════

class _HsCodesTab extends ConsumerStatefulWidget {
  const _HsCodesTab();

  @override
  ConsumerState<_HsCodesTab> createState() => _HsCodesTabState();
}

class _HsCodesTabState extends ConsumerState<_HsCodesTab> with AutomaticKeepAliveClientMixin {
  String _group = 'ALL';
  String _search = '';

  @override
  bool get wantKeepAlive => true;

  void _openCalculator(HsCodeEntry entry) {
    showXSheet<void>(
      context,
      title: 'Tính thuế tham khảo · ${entry.code}',
      subtitle: 'Ước tính tham khảo (không lưu lên hệ thống)',
      builder: (_) => _HsTaxCalcSheet(entry: entry),
    );
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final c = context.c;
    final api = ref.read(apiClientProvider);

    return AsyncView<Map<String, int>>(
      load: (f) async {
        try {
          final prods = await api.getAll('/api/products', forceRefresh: f);
          final counts = <String, int>{};
          for (final p in prods) {
            final hs = safeStr(p['hsCode']);
            if (hs.isNotEmpty) counts[hs] = (counts[hs] ?? 0) + 1;
          }
          return counts;
        } catch (_) {
          return {};
        }
      },
      builder: (ctx, counts, reload) {
        final q = _search.toLowerCase();
        final list = kVietnamYarnHsCodes.where((h) {
          if (_group != 'ALL' && h.group != _group) return false;
          if (q.isNotEmpty && !h.code.toLowerCase().contains(q) && !h.description.toLowerCase().contains(q)) return false;
          return true;
        }).toList();

        return Column(children: [
          XSearchField(hint: 'Tìm mã HS, mô tả sợi…', onChanged: (v) => setState(() => _search = v)),
          Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: XFilterChips<String>(
              options: const [('ALL', 'Tất cả'), ('DTY', 'DTY'), ('FDY', 'FDY'), ('POY', 'POY'), ('OTHER', 'Khác')],
              selected: _group,
              onChanged: (v) => setState(() => _group = v),
            ),
          ),
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(16, 4, 16, 24), children: [
              const Padding(
                padding: EdgeInsets.only(bottom: 10),
                child: XBanner(
                  tone: Tone.primary,
                  message: 'Biểu thuế sợi polyester chương 54 — dữ liệu tham khảo nội bộ. Chạm từng mã để ước tính thuế.',
                ),
              ),
              for (final h in list)
                XCard(
                  accent: h.cbpg ? c.warn : c.export,
                  margin: const EdgeInsets.only(bottom: 10),
                  onTap: () => _openCalculator(h),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Text(h.code, style: AppTheme.num(size: 15.5, weight: FontWeight.w700, color: c.primary)),
                      const SizedBox(width: 8),
                      StatusChip(h.group, dense: true),
                      if (counts[h.code] != null) ...[
                        const SizedBox(width: 6),
                        StatusChip('${counts[h.code]} SP', tone: Tone.primary, dense: true),
                      ],
                      const Spacer(),
                      if (h.cbpg) const StatusChip('CBPG', tone: Tone.warn, dense: true),
                    ]),
                    const SizedBox(height: 6),
                    Text(h.description, style: ctx.tt.bodySmall?.copyWith(color: c.textSub)),
                    const SizedBox(height: 6),
                    Text(
                      'MFN ${h.mfnTax.toStringAsFixed(0)}% · Ưu đãi C/O ${h.prefTax.toStringAsFixed(0)}% · VAT ${h.vat.toStringAsFixed(0)}%'
                      '${h.cbpg ? ' · CBPG ${h.cbpgRange}' : ''}',
                      style: AppTheme.num(size: 12.5, weight: FontWeight.w600, color: c.text),
                    ),
                  ]),
                ),
            ]),
          ),
        ]);
      },
    );
  }
}

class _HsTaxCalcSheet extends StatefulWidget {
  final HsCodeEntry entry;
  const _HsTaxCalcSheet({required this.entry});

  @override
  State<_HsTaxCalcSheet> createState() => _HsTaxCalcSheetState();
}

class _HsTaxCalcSheetState extends State<_HsTaxCalcSheet> {
  final _cif = TextEditingController(text: '20000');
  final _cbpgPct = TextEditingController(text: '20.5');
  bool _hasCo = true;

  @override
  void dispose() {
    _cif.dispose();
    _cbpgPct.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final cif = safeNum(_cif.text);
    final impRate = _hasCo ? widget.entry.prefTax : widget.entry.mfnTax;
    final impTax = cif * impRate / 100;
    final cbpgTax = widget.entry.cbpg ? cif * safeNum(_cbpgPct.text) / 100 : 0.0;
    final vatTax = (cif + impTax + cbpgTax) * widget.entry.vat / 100;
    final total = impTax + cbpgTax + vatTax;

    return ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), children: [
      XNumberField(controller: _cif, label: 'Trị giá CIF (USD)', onChanged: (_) => setState(() {})),
      XSwitchRow(
        title: 'Có C/O hưởng thuế ưu đãi (${widget.entry.coForms})',
        value: _hasCo,
        onChanged: (v) => setState(() => _hasCo = v),
      ),
      if (widget.entry.cbpg)
        XNumberField(controller: _cbpgPct, label: 'Thuế CBPG áp dụng (%)', onChanged: (_) => setState(() {})),
      const SizedBox(height: 8),
      XSection(
        title: 'Kết quả ước tính',
        padding: EdgeInsets.zero,
        child: InfoList([
          InfoRow('Thuế NK (${impRate.toStringAsFixed(0)}%)', fmtMoney(impTax, 'USD'), numeric: true),
          if (widget.entry.cbpg) InfoRow('Thuế CBPG', fmtMoney(cbpgTax, 'USD'), numeric: true),
          InfoRow('VAT (${widget.entry.vat.toStringAsFixed(0)}%)', fmtMoney(vatTax, 'USD'), numeric: true),
          InfoRow('Tổng thuế ước tính', fmtMoney(total, 'USD'), numeric: true, valueColor: c.danger),
        ]),
      ),
      const SizedBox(height: 10),
      Text(widget.entry.notes, style: context.tt.bodySmall?.copyWith(color: c.muted)),
    ]);
  }
}
