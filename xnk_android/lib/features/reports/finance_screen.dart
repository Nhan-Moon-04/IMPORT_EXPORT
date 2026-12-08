import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../shipments/shipment_detail_screen.dart';

class FinanceScreen extends ConsumerStatefulWidget {
  const FinanceScreen({super.key});

  @override
  ConsumerState<FinanceScreen> createState() => _FinanceScreenState();
}

class _FinanceScreenState extends ConsumerState<FinanceScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 2, vsync: this);
  String _payFilter = 'ALL'; // ALL | UNPAID | PARTIAL | PAID

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  /// Payment progress inferred from shipment status (matches web financeStore rule).
  double _paidRatio(dynamic status) {
    final k = shipmentStatusMeta(status).key;
    if (k == 'Completed' || k == 'Paid70') return 1.0;
    if (k == 'Paid30') return 0.3;
    return 0.0;
  }

  String _payBucket(dynamic status) {
    final r = _paidRatio(status);
    if (r >= 0.99) return 'PAID';
    if (r > 0) return 'PARTIAL';
    return 'UNPAID';
  }

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiClientProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Tài chính nhập khẩu'),
        bottom: XPillTabBar(
          controller: _tabs,
          isScrollable: false,
          tabs: const [
            Tab(text: 'Giá trị & thanh toán'),
            Tab(text: 'Phân bổ giá vốn'),
          ],
        ),
      ),
      body: AsyncView<({List<Map<String, dynamic>> imports, double rate})>(
        load: (f) async {
          final ships = await api.getAll('/api/shipments', query: {'type': 'Import'}, forceRefresh: f);
          final active = ships.where((s) => !isShipmentCancelled(s['status'])).toList();
          var rate = 25450.0;
          try {
            final set = extractMap(await api.get('/api/system/settings', forceRefresh: f));
            final r = safeNum(set['exchangeRate']);
            if (r >= 10000 && r <= 100000) rate = r;
          } catch (_) {}
          return (imports: active, rate: rate);
        },
        builder: (ctx, data, reload) {
          return TabBarView(
            controller: _tabs,
            children: [
              _buildLedgerTab(ctx, data.imports, reload),
              _CostAllocationTab(imports: data.imports, defaultRate: data.rate),
            ],
          );
        },
      ),
    );
  }

  Widget _buildLedgerTab(BuildContext ctx, List<Map<String, dynamic>> imports, Future<void> Function() reload) {
    final c = ctx.c;
    double usdTotal = 0, usdPaid = 0, vndTotal = 0, vndPaid = 0;
    for (final s in imports) {
      final v = safeNum(s['totalValue']);
      final p = v * _paidRatio(s['status']);
      final cur = safeStr(s['currency'], 'USD').toUpperCase();
      if (cur == 'VND' || cur == 'VNĐ') {
        vndTotal += v;
        vndPaid += p;
      } else {
        usdTotal += v;
        usdPaid += p;
      }
    }
    final filtered = imports.where((s) => _payFilter == 'ALL' || _payBucket(s['status']) == _payFilter).toList();

    return RefreshIndicator(
      onRefresh: reload,
      child: ListView(padding: Sp.page, children: [
        MetricGrid([
          MetricTile(label: 'Tổng nhập USD', value: fmtCompactMoney(usdTotal, 'USD'), tone: Tone.primary),
          MetricTile(label: 'Còn phải trả USD', value: fmtCompactMoney(usdTotal - usdPaid, 'USD'), tone: Tone.warn),
          MetricTile(label: 'Tổng nhập VND', value: fmtCompactMoney(vndTotal, 'VND'), tone: Tone.export),
          MetricTile(label: 'Còn phải trả VND', value: fmtCompactMoney(vndTotal - vndPaid, 'VND')),
        ]),
        const SizedBox(height: 12),
        XFilterChips<String>(
          padding: EdgeInsets.zero,
          options: const [('ALL', 'Tất cả'), ('UNPAID', 'Chưa thanh toán'), ('PARTIAL', 'Trả 30%'), ('PAID', 'Đã thanh toán')],
          selected: _payFilter,
          onChanged: (v) => setState(() => _payFilter = v),
        ),
        const SizedBox(height: 10),
        if (filtered.isEmpty)
          const XEmpty(icon: LucideIcons.wallet, title: 'Không có lô nhập phù hợp')
        else
          for (final s in filtered)
            Builder(builder: (ctx) {
              final cur = safeStr(s['currency'], 'USD');
              final total = safeNum(s['totalValue']);
              final ratio = _paidRatio(s['status']);
              final rem = total * (1 - ratio);
              final bucket = _payBucket(s['status']);
              final tone = bucket == 'PAID' ? Tone.export : (bucket == 'PARTIAL' ? Tone.warn : Tone.danger);
              final label = bucket == 'PAID' ? 'Đã TT' : (bucket == 'PARTIAL' ? 'TT 30%' : 'Chưa TT');

              return XCard(
                accent: ctx.tone(tone),
                margin: const EdgeInsets.only(bottom: 8),
                onTap: () async {
                  final changed = await pushPage<bool>(
                    ctx,
                    ShipmentDetailScreen(shipmentId: safeStr(s['id']), initialTab: 4),
                  );
                  if (changed == true) reload();
                },
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(
                      child: Text(safeStr(s['shipmentCode']), style: AppTheme.num(size: 14.5, weight: FontWeight.w700)),
                    ),
                    StatusChip(label, tone: tone, dense: true),
                  ]),
                  const SizedBox(height: 4),
                  Text(safeStr(s['supplierName'], '—'), maxLines: 1, overflow: TextOverflow.ellipsis, style: ctx.tt.bodySmall?.copyWith(color: c.textSub)),
                  const SizedBox(height: 6),
                  Row(children: [
                    Text('Giá trị ${fmtMoney(total, cur)}', style: AppTheme.num(size: 13, color: c.text)),
                    const Spacer(),
                    if (rem > 0)
                      Text('Còn ${fmtMoney(rem, cur)}', style: AppTheme.num(size: 13, weight: FontWeight.w700, color: c.warn))
                    else
                      Text('Hoàn tất', style: ctx.tt.bodySmall?.copyWith(color: c.export)),
                  ]),
                ]),
              );
            }),
      ]),
    );
  }
}

class _CostAllocationTab extends ConsumerStatefulWidget {
  final List<Map<String, dynamic>> imports;
  final double defaultRate;
  const _CostAllocationTab({required this.imports, required this.defaultRate});

  @override
  ConsumerState<_CostAllocationTab> createState() => _CostAllocationTabState();
}

class _CostAllocationTabState extends ConsumerState<_CostAllocationTab> {
  late final _rate = TextEditingController(text: widget.defaultRate.toStringAsFixed(0));
  final _freight = TextEditingController(text: '1200');
  final _customs = TextEditingController(text: '350');
  final _trucking = TextEditingController(text: '250');

  Map<String, dynamic>? _selectedShipment;
  List<Map<String, dynamic>> _items = [];
  bool _loadingItems = false;

  @override
  void dispose() {
    _rate.dispose();
    _freight.dispose();
    _customs.dispose();
    _trucking.dispose();
    super.dispose();
  }

  Future<void> _pickShipment() async {
    final s = await pickFromList(
      context,
      title: 'Chọn lô nhập khẩu',
      hint: 'Tìm mã lô, nhà cung cấp…',
      selectedId: safeStr(_selectedShipment?['id']),
      loader: (q) async => filterRows(widget.imports, q, ['shipmentCode', 'supplierName']),
      titleOf: (r) => safeStr(r['shipmentCode']),
      subtitleOf: (r) => '${safeStr(r['supplierName'], '—')} · ${fmtQty(r['totalQuantity'])}',
    );
    if (s == null || !mounted) return;
    setState(() {
      _selectedShipment = s;
      _loadingItems = true;
    });
    try {
      final detail = extractMap(await ref.read(apiClientProvider).get('/api/shipments/${s['id']}'));
      if (mounted) {
        setState(() {
          _items = listOf(detail['items']);
          _loadingItems = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loadingItems = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final rate = safeNum(_rate.text, 25450);
    final extraUsd = safeNum(_freight.text) + safeNum(_customs.text) + safeNum(_trucking.text);
    final totalKg = _items.isNotEmpty
        ? _items.fold(0.0, (a, i) => a + safeNum(i['quantity']))
        : safeNum(_selectedShipment?['totalQuantity']);
    final extraPerKgUsd = totalKg > 0 ? extraUsd / totalKg : 0.0;

    return ListView(padding: Sp.page, children: [
      const Padding(
        padding: EdgeInsets.only(bottom: 14),
        child: XBanner(
          tone: Tone.primary,
          title: 'Công cụ tính tham khảo (không lưu)',
          message: 'Phân bổ cước tàu, phí hải quan và vận tải nội địa theo khối lượng kg để ước tính giá vốn về kho.',
        ),
      ),
      XPickerField(
        label: 'Chọn lô nhập khẩu',
        valueLabel: _selectedShipment == null ? null : '${safeStr(_selectedShipment!['shipmentCode'])} · ${safeStr(_selectedShipment!['supplierName'])}',
        onTap: _pickShipment,
      ),
      Row(children: [
        Expanded(child: XNumberField(controller: _rate, label: 'Tỷ giá USD/VND', onChanged: (_) => setState(() {}))),
        const SizedBox(width: 10),
        Expanded(child: XNumberField(controller: _freight, label: 'Cước tàu (USD)', onChanged: (_) => setState(() {}))),
      ]),
      Row(children: [
        Expanded(child: XNumberField(controller: _customs, label: 'Phí HQ/Cảng (USD)', onChanged: (_) => setState(() {}))),
        const SizedBox(width: 10),
        Expanded(child: XNumberField(controller: _trucking, label: 'Vận tải nội địa (USD)', onChanged: (_) => setState(() {}))),
      ]),
      if (_selectedShipment != null) ...[
        MetricGrid([
          MetricTile(label: 'Tổng phụ phí', value: fmtMoney(extraUsd, 'USD')),
          MetricTile(label: 'Phụ phí / kg', value: fmtMoney(extraPerKgUsd, 'USD', 4), sub: fmtMoney(extraPerKgUsd * rate, 'VND')),
        ]),
        const SizedBox(height: 14),
        if (_loadingItems)
          const XLoadingList(count: 3, height: 64, shrinkWrap: true)
        else if (_items.isEmpty)
          const XEmpty(icon: LucideIcons.package, title: 'Lô này chưa có dòng hàng chi tiết')
        else
          XSection(
            title: 'Giá vốn ước tính theo từng mã sợi',
            padding: EdgeInsets.zero,
            child: InfoList([
              for (final it in _items)
                Builder(builder: (ctx) {
                  final shipCur = safeStr(_selectedShipment?['currency'], 'USD').toUpperCase();
                  final isVndShip = shipCur == 'VND' || shipCur == 'VNĐ';
                  final rawPrice = safeNum(it['unitPrice']);
                  final baseUsd = isVndShip ? (rate > 0 ? rawPrice / rate : 0.0) : rawPrice;
                  final landedUsd = baseUsd + extraPerKgUsd;
                  final landedVnd = isVndShip ? (rawPrice + extraPerKgUsd * rate) : (landedUsd * rate);
                  return XListRow(
                    title: '${safeStr(it['sku'])} · ${safeStr(it['productName'])}',
                    subtitle: '${fmtQty(it['quantity'])} · Giá mua ${fmtMoney(rawPrice, shipCur, isVndShip ? 0 : 3)}',
                    trailing: Column(crossAxisAlignment: CrossAxisAlignment.end, mainAxisSize: MainAxisSize.min, children: [
                      Text('${fmtMoney(landedUsd, 'USD', 3)}/kg',
                          style: AppTheme.num(size: 13.5, weight: FontWeight.w700, color: c.primary)),
                      Text('${fmtMoney(landedVnd, 'VND')}/kg', style: AppTheme.num(size: 12, color: c.muted)),
                    ]),
                  );
                }),
            ]),
          ),
      ],
    ]);
  }
}
