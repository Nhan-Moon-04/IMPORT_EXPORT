import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/widgets/common_widgets.dart';
import '../auth/auth_provider.dart';
import '../shipments/shipment_detail_screen.dart';
import '../shipments/shipment_form_sheet.dart';

class DashboardScreen extends ConsumerStatefulWidget {
  final ValueChanged<int>? onJumpTab;

  const DashboardScreen({super.key, this.onJumpTab});

  @override
  ConsumerState<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends ConsumerState<DashboardScreen> {
  bool _loading = true;
  String? _error;
  Map<String, dynamic> _dash = {};
  List<Map<String, dynamic>> _shipments = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = ref.read(apiClientProvider);
      final results = await Future.wait([
        api.get('/api/dashboard'),
        api.get('/api/shipments', query: {'pageSize': 200}),
      ]);
      if (!mounted) return;
      setState(() {
        _dash = extractMap(results[0]);
        _shipments = extractList(results[1]);
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);

    if (_loading) {
      return const Center(child: CircularProgressIndicator());
    }
    if (_error != null) {
      return ErrorRetryView(message: _error!, onRetry: _load);
    }

    final impVal = safeNum(_dash['totalImportValue']);
    final expVal = safeNum(_dash['totalExportValue']);
    final impCount = safeInt(_dash['totalImportShipments']);
    final expCount = safeInt(_dash['totalExportShipments']);
    final totalProducts = safeInt(_dash['totalProducts']);
    final totalPartners =
        safeInt(_dash['totalSuppliers']) + safeInt(_dash['totalCustomers']);
    final pendingCount = safeInt(_dash['pendingShipments']);

    final urgentShipments = _shipments
        .where((s) => getEtaStatus(s)?.urgent == true)
        .take(5)
        .toList();

    final recentShipments = _shipments.take(8).toList();

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 28),
        children: [
          // Executive Hero Trade Summary
          Container(
            padding: const EdgeInsets.all(18),
            decoration: BoxDecoration(
              color: AppColors.ink,
              borderRadius: BorderRadius.circular(18),
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            'Xin chào, ${auth.fullName}',
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 16,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                          const SizedBox(height: 2),
                          Text(
                            'Tổng quan kim ngạch xuất nhập khẩu sợi',
                            style: TextStyle(
                              color: Colors.white.withValues(alpha: 0.65),
                              fontSize: 12,
                            ),
                          ),
                        ],
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
                      decoration: BoxDecoration(
                        color: pendingCount > 0
                            ? AppColors.amber.withValues(alpha: 0.22)
                            : AppColors.emerald.withValues(alpha: 0.22),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(
                          color: (pendingCount > 0 ? AppColors.amber : AppColors.emerald)
                              .withValues(alpha: 0.5),
                        ),
                      ),
                      child: Text(
                        '$pendingCount lô đang mở',
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w700,
                          color: pendingCount > 0
                              ? const Color(0xFFFCD34D)
                              : const Color(0xFF6EE7B7),
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: _heroMetric(
                        label: 'Kim ngạch Nhập khẩu',
                        value: fmtCompactMoney(impVal, 'USD'),
                        sub: '$impCount lô hàng',
                        accent: const Color(0xFF60A5FA),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: _heroMetric(
                        label: 'Kim ngạch Xuất khẩu',
                        value: fmtCompactMoney(expVal, 'USD'),
                        sub: '$expCount lô hàng',
                        accent: const Color(0xFF34D399),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(
                      child: _quickActionBtn(
                        icon: Icons.south_west_rounded,
                        label: '+ Lô nhập',
                        onTap: () async {
                          final created = await Navigator.push<bool>(
                            context,
                            MaterialPageRoute(
                              builder: (_) => const ShipmentFormScreen(
                                fixedType: 'Import',
                              ),
                            ),
                          );
                          if (created == true) _load();
                        },
                      ),
                    ),
                    const SizedBox(width: 8),
                    Expanded(
                      child: _quickActionBtn(
                        icon: Icons.north_east_rounded,
                        label: '+ Lô xuất',
                        onTap: () async {
                          final created = await Navigator.push<bool>(
                            context,
                            MaterialPageRoute(
                              builder: (_) => const ShipmentFormScreen(
                                fixedType: 'Export',
                              ),
                            ),
                          );
                          if (created == true) _load();
                        },
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),

          const SizedBox(height: 14),

          // 4 Compact Operational Tiles
          Row(
            children: [
              Expanded(
                child: _kpiCard(
                  context,
                  icon: Icons.inventory_2_outlined,
                  label: 'Sản phẩm sợi',
                  value: '$totalProducts',
                  color: AppColors.primary(context),
                  onTap: () => widget.onJumpTab?.call(2),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _kpiCard(
                  context,
                  icon: Icons.handshake_outlined,
                  label: 'Đối tác (NCC/KH)',
                  value: '$totalPartners',
                  color: AppColors.emerald,
                  onTap: () => widget.onJumpTab?.call(4),
                ),
              ),
            ],
          ),

          const SizedBox(height: 16),

          // Monthly Import vs Export Chart
          XnkCard(
            padding: const EdgeInsets.fromLTRB(14, 14, 14, 12),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    Text(
                      'Kim ngạch theo tháng (${DateTime.now().year})',
                      style: const TextStyle(
                        fontSize: 14.5,
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    Row(
                      children: [
                        _legendDot(AppColors.cobalt, 'Nhập'),
                        const SizedBox(width: 10),
                        _legendDot(AppColors.emerald, 'Xuất'),
                      ],
                    ),
                  ],
                ),
                const SizedBox(height: 16),
                SizedBox(
                  height: 190,
                  child: _buildMonthlyChart(context),
                ),
              ],
            ),
          ),

          if (urgentShipments.isNotEmpty) ...[
            const SizedBox(height: 18),
            SectionHeader(
              title: 'Cảnh báo ETA (${urgentShipments.length})',
              actionLabel: 'Xem tất cả',
              onAction: () => widget.onJumpTab?.call(1),
            ),
            const SizedBox(height: 8),
            ...urgentShipments.map((s) => _shipmentTile(context, s, highlightEta: true)),
          ],

          const SizedBox(height: 18),
          SectionHeader(
            title: 'Lô hàng gần đây',
            actionLabel: 'Danh sách lô',
            onAction: () => widget.onJumpTab?.call(1),
          ),
          const SizedBox(height: 8),
          if (recentShipments.isEmpty)
            const XnkCard(
              child: EmptyPlaceholder(
                icon: Icons.directions_boat_outlined,
                title: 'Chưa có lô hàng nào',
                subtitle: 'Bấm "+ Lô nhập" hoặc "+ Lô xuất" ở trên để tạo lô đầu tiên.',
              ),
            )
          else
            ...recentShipments.map((s) => _shipmentTile(context, s)),
        ],
      ),
    );
  }

  Widget _heroMetric({
    required String label,
    required String value,
    required String sub,
    required Color accent,
  }) {
    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.06),
        borderRadius: BorderRadius.circular(12),
        border: Border.all(color: Colors.white.withValues(alpha: 0.1)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: TextStyle(
              color: Colors.white.withValues(alpha: 0.68),
              fontSize: 11.5,
            ),
          ),
          const SizedBox(height: 5),
          Text(
            value,
            style: AppTheme.mono(size: 17, weight: FontWeight.w700, color: accent),
          ),
          const SizedBox(height: 2),
          Text(
            sub,
            style: TextStyle(
              color: Colors.white.withValues(alpha: 0.55),
              fontSize: 11,
            ),
          ),
        ],
      ),
    );
  }

  Widget _quickActionBtn({
    required IconData icon,
    required String label,
    required VoidCallback onTap,
  }) {
    return Material(
      color: AppColors.cobalt,
      borderRadius: BorderRadius.circular(10),
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 12),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(icon, size: 16, color: Colors.white),
              const SizedBox(width: 6),
              Text(
                label,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Widget _kpiCard(
    BuildContext context, {
    required IconData icon,
    required String label,
    required String value,
    required Color color,
    VoidCallback? onTap,
  }) {
    return XnkCard(
      onTap: onTap,
      padding: const EdgeInsets.all(13),
      child: Row(
        children: [
          Container(
            width: 38,
            height: 38,
            decoration: BoxDecoration(
              color: color.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(10),
            ),
            child: Icon(icon, size: 20, color: color),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  value,
                  style: AppTheme.mono(
                    size: 17,
                    weight: FontWeight.w700,
                    color: AppColors.text(context),
                  ),
                ),
                Text(
                  label,
                  style: TextStyle(fontSize: 11.5, color: AppColors.muted(context)),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }

  Widget _legendDot(Color color, String label) {
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(
          width: 8,
          height: 8,
          decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(2)),
        ),
        const SizedBox(width: 4),
        Text(label, style: const TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600)),
      ],
    );
  }

  Widget _buildMonthlyChart(BuildContext context) {
    final impRaw = (_dash['monthlyImportValues'] as List?) ?? const [];
    final expRaw = (_dash['monthlyExportValues'] as List?) ?? const [];

    final impMap = <int, double>{};
    final expMap = <int, double>{};
    for (final e in impRaw) {
      if (e is Map) impMap[safeInt(e['month'])] = safeNum(e['value']);
    }
    for (final e in expRaw) {
      if (e is Map) expMap[safeInt(e['month'])] = safeNum(e['value']);
    }

    final months = <int>{...impMap.keys, ...expMap.keys}.toList()..sort();
    final activeMonths = months.isEmpty
        ? List.generate(6, (i) => i + 1)
        : (months.length < 6
            ? List.generate(6, (i) => ((DateTime.now().month - 5 + i - 1) % 12) + 1)
            : months.take(12).toList());

    double maxY = 100;
    for (final m in activeMonths) {
      final iv = impMap[m] ?? 0;
      final ev = expMap[m] ?? 0;
      if (iv > maxY) maxY = iv;
      if (ev > maxY) maxY = ev;
    }
    maxY = maxY * 1.18;

    return BarChart(
      BarChartData(
        maxY: maxY,
        gridData: FlGridData(
          show: true,
          drawVerticalLine: false,
          horizontalInterval: maxY / 4,
          getDrawingHorizontalLine: (_) => FlLine(
            color: AppColors.border(context),
            strokeWidth: 1,
            dashArray: [4, 4],
          ),
        ),
        borderData: FlBorderData(show: false),
        titlesData: FlTitlesData(
          topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
          rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
          leftTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              reservedSize: 44,
              getTitlesWidget: (v, _) => Text(
                v == 0 ? '0' : fmtCompactMoney(v, 'USD').replaceAll('\$', ''),
                style: AppTheme.mono(size: 10, color: AppColors.muted(context)),
              ),
            ),
          ),
          bottomTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              getTitlesWidget: (v, _) {
                final idx = v.toInt();
                if (idx < 0 || idx >= activeMonths.length) return const SizedBox();
                return Padding(
                  padding: const EdgeInsets.only(top: 6),
                  child: Text(
                    'T${activeMonths[idx]}',
                    style: AppTheme.mono(size: 10.5, color: AppColors.muted(context)),
                  ),
                );
              },
            ),
          ),
        ),
        barGroups: List.generate(activeMonths.length, (i) {
          final m = activeMonths[i];
          return BarChartGroupData(
            x: i,
            barsSpace: 4,
            barRods: [
              BarChartRodData(
                toY: impMap[m] ?? 0,
                color: AppColors.cobalt,
                width: 9,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(4)),
              ),
              BarChartRodData(
                toY: expMap[m] ?? 0,
                color: AppColors.emerald,
                width: 9,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(4)),
              ),
            ],
          );
        }),
      ),
    );
  }

  Widget _shipmentTile(
    BuildContext context,
    Map<String, dynamic> s, {
    bool highlightEta = false,
  }) {
    final isExp = safeStr(s['type']).toLowerCase() == 'export';
    final status = shipmentStatusMeta(s['status']);
    final completed = isShipmentCompleted(s['status']);
    final cancelled = isShipmentCancelled(s['status']);
    final incomplete = !completed && !cancelled;
    final eta = getEtaStatus(s);
    final partner = isExp
        ? safeStr(s['customerName'], safeStr(s['supplierName'], '—'))
        : safeStr(s['supplierName'], safeStr(s['customerName'], '—'));
    final curr = safeStr(s['currency'], 'USD');

    return XnkCard(
      margin: const EdgeInsets.only(bottom: 10),
      color: incomplete ? AppColors.pendingRowBg(context) : null,
      accentStripColor:
          highlightEta ? AppColors.amber : (isExp ? AppColors.emerald : AppColors.cobalt),
      onTap: () async {
        await Navigator.push(
          context,
          MaterialPageRoute(
            builder: (_) => ShipmentDetailScreen(shipmentId: safeStr(s['id'])),
          ),
        );
        _load();
      },
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Wrap(
                  spacing: 6,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    Text(
                      safeStr(s['shipmentCode'], '---'),
                      style: AppTheme.mono(
                        size: 13.5,
                        weight: FontWeight.w700,
                        color: incomplete ? AppColors.amber : AppColors.primary(context),
                      ),
                    ),
                    StatusPill(
                      label: isExp ? 'Xuất khẩu' : 'Nhập khẩu',
                      color: isExp ? AppColors.emerald : AppColors.cobalt,
                    ),
                    if (eta != null && eta.urgent)
                      StatusPill(label: eta.label, color: eta.color),
                  ],
                ),
              ),
              Text(
                fmtMoney(s['totalValue'], curr),
                style: AppTheme.mono(
                  size: 13.5,
                  weight: FontWeight.w700,
                  color: AppColors.text(context),
                ),
              ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            partner,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w600,
              color: AppColors.text(context),
            ),
          ),
          const SizedBox(height: 6),
          Row(
            children: [
              StatusPill(label: status.label, color: status.color, dot: true),
              const Spacer(),
              Text(
                '${fmtQty(s['totalQuantity'])} · ETA ${fmtDate(s['expectedDate'])}',
                style: AppTheme.mono(
                  size: 11,
                  weight: FontWeight.w500,
                  color: AppColors.muted(context),
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
