import 'dart:convert';
import 'dart:io';
import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../shipments/shipment_detail_screen.dart';

class _ReportData {
  final List<Map<String, dynamic>> shipments;
  final List<Map<String, dynamic>> historyItems;
  final double exchangeRate;
  const _ReportData(this.shipments, this.historyItems, this.exchangeRate);
}

class ReportsScreen extends ConsumerStatefulWidget {
  const ReportsScreen({super.key});

  @override
  ConsumerState<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends ConsumerState<ReportsScreen> {
  String _flow = 'ALL'; // ALL | Import | Export
  String _period = 'YEAR'; // MONTH | QUARTER | YEAR | ALL
  String _view = 'summary'; // summary | partner | product | monthly
  String _chartCur = 'USD'; // USD | VND

  bool _inPeriod(dynamic rawDate) {
    if (_period == 'ALL') return true;
    final dt = parseDate(rawDate);
    if (dt == null) return false;
    final now = DateTime.now();
    if (_period == 'YEAR') return dt.year == now.year;
    if (_period == 'MONTH') return dt.year == now.year && dt.month == now.month;
    final qNow = (now.month - 1) ~/ 3;
    final qDt = (dt.month - 1) ~/ 3;
    return dt.year == now.year && qDt == qNow;
  }

  String _csvEsc(dynamic v) {
    final s = safeStr(v).replaceAll('"', '""');
    return '"$s"';
  }

  Future<void> _exportCsv(List<Map<String, dynamic>> rows) async {
    try {
      final buf = StringBuffer('\uFEFF');
      buf.writeln('MaLo,LoaiHinh,DoiTac,KhoiLuongKG,GiaTri,TienTe,TrangThai,NgayETA,NgayTao');
      for (final s in rows) {
        final partner = isImport(s['type']) ? safeStr(s['supplierName']) : safeStr(s['customerName']);
        buf.writeln([
          _csvEsc(s['shipmentCode']),
          _csvEsc(shipmentTypeLabel(s['type'])),
          _csvEsc(partner),
          safeNum(s['totalQuantity']).toStringAsFixed(2),
          safeNum(s['totalValue']).toStringAsFixed(2),
          _csvEsc(safeStr(s['currency'], 'USD')),
          _csvEsc(shipmentStatusMeta(s['status']).label),
          _csvEsc(fmtDate(s['expectedDate'])),
          _csvEsc(fmtDate(s['createdAt'])),
        ].join(','));
      }
      final dir = await getTemporaryDirectory();
      final name = 'IMEX_BaoCao_${DateFormat('yyyyMMdd_HHmm').format(DateTime.now())}.csv';
      final file = File('${dir.path}${Platform.pathSeparator}$name');
      await file.writeAsBytes(utf8.encode(buf.toString()));
      await Share.shareXFiles([XFile(file.path)], text: 'Báo cáo xuất nhập khẩu IMEX N');
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiClientProvider);
    final auth = ref.watch(authProvider);

    return AsyncView<_ReportData>(
      load: (f) async {
        final ships = await api.getAll('/api/shipments', forceRefresh: f);
        List<Map<String, dynamic>> hist = [];
        try {
          final h = extractMap(await api.get('/api/products/history', forceRefresh: f));
          hist = listOf(h['items']);
        } catch (_) {}
        var fx = 25450.0;
        try {
          final s = extractMap(await api.get('/api/system/settings', forceRefresh: f));
          final r = safeNum(s['exchangeRate']);
          if (r > 1000) fx = r;
        } catch (_) {}
        return _ReportData(ships, hist, fx);
      },
      loading: Scaffold(appBar: AppBar(title: const Text('Báo cáo XNK')), body: const XLoadingList()),
      builder: (ctx, data, reload) {
        final c = ctx.c;
        final filtered = data.shipments.where((s) {
          if (isShipmentCancelled(s['status'])) return false;
          if (_flow != 'ALL' && safeStr(s['type']).toLowerCase() != _flow.toLowerCase()) return false;
          return _inPeriod(s['createdAt']);
        }).toList();

        double totalQty = 0, usdVal = 0, vndVal = 0;
        int completedCount = 0;
        for (final s in filtered) {
          totalQty += safeNum(s['totalQuantity']);
          final cur = safeStr(s['currency'], 'USD').toUpperCase();
          if (cur == 'VND' || cur == 'VNĐ') {
            vndVal += safeNum(s['totalValue']);
          } else {
            usdVal += safeNum(s['totalValue']);
          }
          if (isShipmentCompleted(s['status'])) completedCount++;
        }
        final pctDone = filtered.isEmpty ? 0 : (completedCount * 100 / filtered.length).round();

        return Scaffold(
          appBar: AppBar(
            title: const Text('Báo cáo XNK'),
            actions: [
              if (auth.can(Mod.reports, Act.export))
                IconButton(
                  tooltip: 'Xuất CSV',
                  icon: const Icon(LucideIcons.download),
                  onPressed: filtered.isEmpty ? null : () => _exportCsv(filtered),
                ),
            ],
          ),
          body: RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: Sp.page, children: [
              XFilterChips<String>(
                padding: EdgeInsets.zero,
                options: const [('MONTH', 'Tháng này'), ('QUARTER', 'Quý này'), ('YEAR', 'Năm nay'), ('ALL', 'Tất cả')],
                selected: _period,
                onChanged: (v) => setState(() => _period = v),
              ),
              const SizedBox(height: 8),
              SizedBox(
                width: double.infinity,
                child: XSegmented<String>(
                  options: const [('ALL', 'Tất cả'), ('Import', 'Nhập khẩu'), ('Export', 'Xuất khẩu')],
                  selected: _flow,
                  onChanged: (v) => setState(() => _flow = v),
                ),
              ),
              const SizedBox(height: 12),
              MetricGrid([
                MetricTile(label: 'Tổng số lô', value: '${filtered.length}', sub: 'Chốt sổ $pctDone%'),
                MetricTile(label: 'Sản lượng', value: '${(totalQty / 1000).toStringAsFixed(1)} tấn', sub: fmtQty(totalQty)),
                MetricTile(label: 'Kim ngạch USD', value: fmtCompactMoney(usdVal, 'USD'), tone: Tone.primary),
                MetricTile(label: 'Kim ngạch VND', value: fmtCompactMoney(vndVal, 'VND'), tone: Tone.export),
              ]),
              const SizedBox(height: 14),
              XSegmented<String>(
                options: const [
                  ('summary', 'Lô hàng'),
                  ('partner', 'Đối tác'),
                  ('product', 'Mặt hàng'),
                  ('monthly', 'Biểu đồ'),
                ],
                selected: _view,
                onChanged: (v) => setState(() => _view = v),
              ),
              const SizedBox(height: 12),
              if (_view == 'summary')
                ..._buildShipmentsView(ctx, filtered)
              else if (_view == 'partner')
                ..._buildPartnerView(ctx, filtered, c, data.exchangeRate)
              else if (_view == 'product')
                ..._buildProductView(ctx, data.historyItems, c)
              else
                _buildMonthlyChart(ctx, filtered, c),
            ]),
          ),
        );
      },
    );
  }

  List<Widget> _buildShipmentsView(BuildContext ctx, List<Map<String, dynamic>> rows) {
    if (rows.isEmpty) return [const XEmpty(icon: LucideIcons.barChart3, title: 'Không có lô hàng trong kỳ này')];
    return [
      for (final s in rows)
        XCard(
          accent: isImport(s['type']) ? ctx.c.import : ctx.c.export,
          margin: const EdgeInsets.only(bottom: 8),
          onTap: () => pushPage(ctx, ShipmentDetailScreen(shipmentId: safeStr(s['id']))),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  TypeBadge(s['type']),
                  const SizedBox(width: 6),
                  Expanded(
                    child: Text(
                      safeStr(s['shipmentCode']),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppTheme.mono(size: 13.5, weight: FontWeight.w700),
                    ),
                  ),
                ]),
                const SizedBox(height: 3),
                Text(
                  isImport(s['type']) ? safeStr(s['supplierName'], '—') : safeStr(s['customerName'], '—'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: ctx.tt.bodySmall?.copyWith(color: ctx.c.textSub),
                ),
                Text('${fmtDate(s['createdAt'])} · ${fmtQty(s['totalQuantity'])}',
                    style: ctx.tt.bodySmall?.copyWith(color: ctx.c.muted)),
              ]),
            ),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(fmtMoney(s['totalValue'], safeStr(s['currency'], 'USD')),
                  style: AppTheme.num(size: 14, weight: FontWeight.w700)),
              const SizedBox(height: 4),
              StatusChip.meta(shipmentStatusMeta(s['status']), dense: true),
            ]),
          ]),
        ),
    ];
  }

  List<Widget> _buildPartnerView(BuildContext ctx, List<Map<String, dynamic>> rows, XColors c, double fx) {
    final map = <String, ({int count, double qty, double usd, double vnd})>{};
    for (final s in rows) {
      final name = isImport(s['type']) ? safeStr(s['supplierName'], 'Chưa gán NCC') : safeStr(s['customerName'], 'Chưa gán KH');
      final prev = map[name] ?? (count: 0, qty: 0.0, usd: 0.0, vnd: 0.0);
      final cur = safeStr(s['currency'], 'USD').toUpperCase();
      final v = safeNum(s['totalValue']);
      map[name] = (
        count: prev.count + 1,
        qty: prev.qty + safeNum(s['totalQuantity']),
        usd: prev.usd + ((cur == 'VND' || cur == 'VNĐ') ? 0 : v),
        vnd: prev.vnd + ((cur == 'VND' || cur == 'VNĐ') ? v : 0),
      );
    }
    final rate = fx > 1000 ? fx : 25450.0;
    final ranked = map.entries.toList()..sort((a, b) => (b.value.usd + b.value.vnd / rate).compareTo(a.value.usd + a.value.vnd / rate));
    if (ranked.isEmpty) return [const XEmpty(icon: LucideIcons.building2, title: 'Chưa có dữ liệu đối tác')];

    return [
      for (final e in ranked)
        XCard(
          margin: const EdgeInsets.only(bottom: 8),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(e.key, maxLines: 2, overflow: TextOverflow.ellipsis, style: ctx.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                const SizedBox(height: 3),
                Text('${e.value.count} lô · ${fmtQty(e.value.qty)}', style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
              ]),
            ),
            const SizedBox(width: 8),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              if (e.value.usd > 0) Text(fmtCompactMoney(e.value.usd, 'USD'), style: AppTheme.num(size: 14, weight: FontWeight.w700, color: c.primary)),
              if (e.value.vnd > 0) Text(fmtCompactMoney(e.value.vnd, 'VND'), style: AppTheme.num(size: 13, weight: FontWeight.w600, color: c.export)),
            ]),
          ]),
        ),
    ];
  }

  List<Widget> _buildProductView(BuildContext ctx, List<Map<String, dynamic>> hist, XColors c) {
    final map = <String, ({String name, double qty, double usd, double vnd, int tx})>{};
    for (final h in hist) {
      if (_flow != 'ALL' && safeStr(h['shipmentType']).toLowerCase() != _flow.toLowerCase()) continue;
      if (!_inPeriod(h['date'])) continue;
      final sku = safeStr(h['sku'], '—');
      final cur = safeStr(h['currency'], 'USD').toUpperCase();
      final amt = safeNum(h['totalAmount']);
      final isVnd = cur == 'VND' || cur == 'VNĐ';
      final prev = map[sku] ?? (name: safeStr(h['productName']), qty: 0.0, usd: 0.0, vnd: 0.0, tx: 0);
      map[sku] = (
        name: prev.name.isEmpty ? safeStr(h['productName']) : prev.name,
        qty: prev.qty + safeNum(h['quantity']),
        usd: prev.usd + (isVnd ? 0 : amt),
        vnd: prev.vnd + (isVnd ? amt : 0),
        tx: prev.tx + 1,
      );
    }
    final ranked = map.entries.toList()..sort((a, b) => b.value.qty.compareTo(a.value.qty));
    if (ranked.isEmpty) return [const XEmpty(icon: LucideIcons.package, title: 'Chưa có dữ liệu mặt hàng trong kỳ')];

    return [
      for (final e in ranked)
        XCard(
          margin: const EdgeInsets.only(bottom: 8),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('${e.key} · ${e.value.name}',
                    maxLines: 2, overflow: TextOverflow.ellipsis, style: ctx.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                Text('${e.value.tx} giao dịch', style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
              ]),
            ),
            const SizedBox(width: 8),
            Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
              Text(fmtQty(e.value.qty), style: AppTheme.num(size: 14, weight: FontWeight.w700, color: c.text)),
              if (e.value.usd > 0) Text(fmtCompactMoney(e.value.usd, 'USD'), style: AppTheme.num(size: 12.5, color: c.primary)),
              if (e.value.vnd > 0) Text(fmtCompactMoney(e.value.vnd, 'VND'), style: AppTheme.num(size: 12, color: c.export)),
            ]),
          ]),
        ),
    ];
  }

  Widget _buildMonthlyChart(BuildContext ctx, List<Map<String, dynamic>> rows, XColors c) {
    final imp = List<double>.filled(12, 0);
    final exp = List<double>.filled(12, 0);
    for (final s in rows) {
      final cur = safeStr(s['currency'], 'USD').toUpperCase();
      final isVnd = cur == 'VND' || cur == 'VNĐ';
      if ((_chartCur == 'VND') != isVnd) continue;
      final dt = parseDate(s['createdAt']);
      if (dt == null) continue;
      final m = dt.month - 1;
      if (isImport(s['type'])) {
        imp[m] += safeNum(s['totalValue']);
      } else {
        exp[m] += safeNum(s['totalValue']);
      }
    }
    final maxY = [...imp, ...exp].fold(0.0, (a, b) => b > a ? b : a);
    return XCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text('Kim ngạch $_chartCur theo tháng', style: ctx.tt.titleSmall)),
          SizedBox(
            width: 112,
            child: XSegmented<String>(
              options: const [('USD', 'USD'), ('VND', 'VND')],
              selected: _chartCur,
              onChanged: (v) => setState(() => _chartCur = v),
            ),
          ),
        ]),
        const SizedBox(height: 8),
        Row(children: [
          _LegendDot(color: c.import, label: 'Nhập khẩu'),
          const SizedBox(width: 16),
          _LegendDot(color: c.export, label: 'Xuất khẩu'),
        ]),
        const SizedBox(height: 16),
        SizedBox(
          height: 220,
          child: maxY <= 0
              ? Center(child: Text('Chưa có số liệu $_chartCur'))
              : BarChart(
                  BarChartData(
                    maxY: maxY * 1.18,
                    barTouchData: BarTouchData(
                      enabled: true,
                      touchTooltipData: BarTouchTooltipData(
                        getTooltipColor: (_) => c.ink,
                        tooltipPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                        getTooltipItem: (group, _, rod, rodIdx) {
                          final dir = rodIdx == 0 ? 'Nhập' : 'Xuất';
                          return BarTooltipItem(
                            'T${group.x + 1} · $dir\n${fmtCompactMoney(rod.toY, _chartCur)}',
                            const TextStyle(color: Colors.white, fontSize: 11.5, fontWeight: FontWeight.w600),
                          );
                        },
                      ),
                    ),
                    gridData: FlGridData(show: true, drawVerticalLine: false, getDrawingHorizontalLine: (_) => FlLine(color: c.border, strokeWidth: 0.8)),
                    borderData: FlBorderData(show: false),
                    titlesData: FlTitlesData(
                      topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                      rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                      leftTitles: AxisTitles(
                        sideTitles: SideTitles(
                          showTitles: true,
                          reservedSize: 56,
                          getTitlesWidget: (v, _) => Padding(
                            padding: const EdgeInsets.only(right: 6),
                            child: Text(fmtCompactMoney(v, _chartCur), maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 10, color: c.muted)),
                          ),
                        ),
                      ),
                      bottomTitles: AxisTitles(
                        sideTitles: SideTitles(
                          showTitles: true,
                          getTitlesWidget: (v, _) => Padding(
                            padding: const EdgeInsets.only(top: 6),
                            child: Text('T${v.toInt() + 1}', style: TextStyle(fontSize: 10.5, color: c.muted)),
                          ),
                        ),
                      ),
                    ),
                    barGroups: [
                      for (var i = 0; i < 12; i++)
                        BarChartGroupData(x: i, barsSpace: 2, barRods: [
                          BarChartRodData(toY: imp[i], color: c.import, width: 6.5, borderRadius: BorderRadius.circular(2.5)),
                          BarChartRodData(toY: exp[i], color: c.export, width: 6.5, borderRadius: BorderRadius.circular(2.5)),
                        ]),
                    ],
                  ),
                ),
        ),
      ]),
    );
  }
}

class _LegendDot extends StatelessWidget {
  final Color color;
  final String label;
  const _LegendDot({required this.color, required this.label});

  @override
  Widget build(BuildContext context) => Row(mainAxisSize: MainAxisSize.min, children: [
        Container(width: 10, height: 10, decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(3))),
        const SizedBox(width: 6),
        Text(label, style: context.tt.bodySmall?.copyWith(color: context.c.textSub)),
      ]);
}
