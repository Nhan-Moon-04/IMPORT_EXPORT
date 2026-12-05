import 'dart:math' as math;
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

  /// Rounds raw chart max up to a clean 4-step multiple (zero overlapping Y ticks!)
  double _niceChartMax(double rawMax) {
    if (rawMax <= 0) return 4000;
    final target = rawMax * 1.15;
    final exp = (math.log(target) / math.ln10).floor();
    final mag = math.pow(10, exp).toDouble();
    final norm = target / mag;
    double step;
    if (norm <= 1.2) {
      step = 1.2;
    } else if (norm <= 2.0) {
      step = 2.0;
    } else if (norm <= 4.0) {
      step = 4.0;
    } else if (norm <= 6.0) {
      step = 6.0;
    } else if (norm <= 8.0) {
      step = 8.0;
    } else {
      step = 10.0;
    }
    return step * mag;
  }

  String _formatAxisTick(double v) {
    if (v <= 0) return '0';
    if (v >= 1e6) return '${(v / 1e6).toStringAsFixed(1)}M';
    if (v >= 1000) {
      final k = v / 1000;
      return k == k.roundToDouble() ? '${k.toInt()}K' : '${k.toStringAsFixed(1)}K';
    }
    return v.toInt().toString();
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
          // Greeting Header Row
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Xin chào, ${auth.fullName}',
                      style: TextStyle(
                        fontSize: 16.5,
                        fontWeight: FontWeight.w800,
                        letterSpacing: -0.2,
                        color: AppColors.text(context),
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Tình hình xuất nhập khẩu hiện tại',
                      style: TextStyle(
                        fontSize: 12.5,
                        color: AppColors.muted(context),
                      ),
                    ),
                  ],
                ),
              ),
              if (pendingCount > 0)
                InkWell(
                  borderRadius: BorderRadius.circular(999),
                  onTap: () => widget.onJumpTab?.call(1),
                  child: StatusPill(
                    label: '$pendingCount lô đang mở',
                    color: AppColors.amber,
                    dot: true,
                  ),
                ),
            ],
          ),

          const SizedBox(height: 14),

          // Signature Trade Overview Card (Balanced, equal-height columns)
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [Color(0xFF10203A), Color(0xFF1A3A73)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(18),
              boxShadow: [
                BoxShadow(
                  color: const Color(0xFF10203A).withValues(alpha: 0.22),
                  blurRadius: 16,
                  offset: const Offset(0, 6),
                ),
              ],
            ),
            child: IntrinsicHeight(
              child: Row(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Expanded(
                    child: _heroMetric(
                      label: 'Nhập khẩu',
                      value: fmtCompactMoney(impVal, 'USD'),
                      sub: '$impCount lô hàng',
                      accent: const Color(0xFF7CB2FF),
                    ),
                  ),
                  Container(
                    width: 1,
                    margin: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
                    color: Colors.white.withValues(alpha: 0.14),
                  ),
                  Expanded(
                    child: _heroMetric(
                      label: 'Xuất khẩu',
                      value: fmtCompactMoney(expVal, 'USD'),
                      sub: '$expCount lô hàng',
                      accent: const Color(0xFF5EEAD4),
                    ),
                  ),
                ],
              ),
            ),
          ),

          const SizedBox(height: 12),

          // Clean Quick Action Row (No redundant icon + plus clutter!)
          Row(
            children: [
              Expanded(
                child: _quickActionTile(
                  context,
                  icon: Icons.south_west_rounded,
                  label: 'Tạo lô nhập',
                  color: AppColors.cobalt,
                  onTap: () async {
                    final created = await Navigator.push<bool>(
                      context,
                      MaterialPageRoute(
                        builder: (_) => const ShipmentFormScreen(fixedType: 'Import'),
                      ),
                    );
                    if (created == true) _load();
                  },
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _quickActionTile(
                  context,
                  icon: Icons.north_east_rounded,
                  label: 'Tạo lô xuất',
                  color: AppColors.emerald,
                  onTap: () async {
                    final created = await Navigator.push<bool>(
                      context,
                      MaterialPageRoute(
                        builder: (_) => const ShipmentFormScreen(fixedType: 'Export'),
                      ),
                    );
                    if (created == true) _load();
                  },
                ),
              ),
            ],
          ),

          const SizedBox(height: 10),

          // 2 Clean Compact KPI Tiles (Zero truncation)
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
                  label: 'Đối tác',
                  value: '$totalPartners',
                  color: AppColors.emerald,
                  onTap: () => widget.onJumpTab?.call(4),
                ),
              ),
            ],
          ),

          const SizedBox(height: 16),

          // Monthly Import vs Export Chart (Clean Y-axis, zero overlap!)
          XnkCard(
            padding: const EdgeInsets.fromLTRB(16, 15, 16, 14),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Kim ngạch ${DateTime.now().year} (USD)',
                        style: const TextStyle(
                          fontSize: 14,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    _legendDot(AppColors.cobalt, 'Nhập'),
                    const SizedBox(width: 10),
                    _legendDot(AppColors.emerald, 'Xuất'),
                  ],
                ),
                const SizedBox(height: 18),
                SizedBox(
                  height: 185,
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
            actionLabel: 'Tất cả lô',
            onAction: () => widget.onJumpTab?.call(1),
          ),
          const SizedBox(height: 8),
          if (recentShipments.isEmpty)
            const XnkCard(
              child: EmptyPlaceholder(
                icon: Icons.directions_boat_outlined,
                title: 'Chưa có lô hàng nào',
                subtitle: 'Chọn "Tạo lô nhập" hoặc "Tạo lô xuất" ở trên để bắt đầu.',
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
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        Row(
          children: [
            Container(
              width: 7,
              height: 7,
              decoration: BoxDecoration(color: accent, shape: BoxShape.circle),
            ),
            const SizedBox(width: 6),
            Text(
              label,
              style: TextStyle(
                color: Colors.white.withValues(alpha: 0.78),
                fontSize: 12.5,
                fontWeight: FontWeight.w500,
              ),
            ),
          ],
        ),
        const SizedBox(height: 8),
        Text(
          value,
          style: AppTheme.mono(size: 20, weight: FontWeight.w700, color: Colors.white),
        ),
        const SizedBox(height: 3),
        Text(
          sub,
          style: TextStyle(
            color: Colors.white.withValues(alpha: 0.58),
            fontSize: 11.5,
          ),
        ),
      ],
    );
  }

  Widget _quickActionTile(
    BuildContext context, {
    required IconData icon,
    required String label,
    required Color color,
    required VoidCallback onTap,
  }) {
    return XnkCard(
      onTap: onTap,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Container(
            width: 28,
            height: 28,
            decoration: BoxDecoration(
              color: color.withValues(alpha: 0.12),
              borderRadius: BorderRadius.circular(8),
            ),
            child: Icon(icon, size: 16, color: color),
          ),
          const SizedBox(width: 8),
          Text(
            label,
            style: TextStyle(
              fontSize: 13,
              fontWeight: FontWeight.w700,
              color: AppColors.text(context),
            ),
          ),
        ],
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
      padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 12),
      child: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: color.withValues(alpha: 0.10),
              borderRadius: BorderRadius.circular(9),
            ),
            child: Icon(icon, size: 18, color: color),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  value,
                  style: AppTheme.mono(
                    size: 16,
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
          width: 7,
          height: 7,
          decoration: BoxDecoration(color: color, borderRadius: BorderRadius.circular(2)),
        ),
        const SizedBox(width: 4),
        Text(label,
            style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w600,
                color: AppColors.muted(context))),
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

    double rawMax = 0;
    for (final m in activeMonths) {
      rawMax = math.max(rawMax, impMap[m] ?? 0);
      rawMax = math.max(rawMax, expMap[m] ?? 0);
    }
    final niceMax = _niceChartMax(rawMax);
    final interval = niceMax / 4;

    return BarChart(
      BarChartData(
        maxY: niceMax,
        barTouchData: BarTouchData(
          enabled: true,
          touchTooltipData: BarTouchTooltipData(
            getTooltipColor: (_) => AppColors.ink,
            tooltipPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            getTooltipItem: (group, groupIndex, rod, rodIndex) {
              final m = activeMonths[group.x];
              final kind = rodIndex == 0 ? 'Nhập' : 'Xuất';
              return BarTooltipItem(
                'T$m · $kind\n${fmtMoney(rod.toY, 'USD')}',
                const TextStyle(
                  color: Colors.white,
                  fontSize: 11.5,
                  fontWeight: FontWeight.w600,
                ),
              );
            },
          ),
        ),
        gridData: FlGridData(
          show: true,
          drawVerticalLine: false,
          horizontalInterval: interval,
          getDrawingHorizontalLine: (_) => FlLine(
            color: AppColors.border(context),
            strokeWidth: 0.9,
            dashArray: [3, 4],
          ),
        ),
        borderData: FlBorderData(show: false),
        titlesData: FlTitlesData(
          topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
          rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
          leftTitles: AxisTitles(
            sideTitles: SideTitles(
              showTitles: true,
              reservedSize: 40,
              interval: interval,
              getTitlesWidget: (v, meta) {
                // Only draw clean exact multiples of interval — zero overlap!
                if ((v - meta.max).abs() < 0.01 && (v % interval).abs() > 0.01) {
                  return const SizedBox.shrink();
                }
                return Padding(
                  padding: const EdgeInsets.only(right: 6),
                  child: Text(
                    _formatAxisTick(v),
                    textAlign: TextAlign.right,
                    style: AppTheme.mono(
                      size: 10,
                      weight: FontWeight.w500,
                      color: AppColors.muted(context),
                    ),
                  ),
                );
              },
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
                    style: AppTheme.mono(
                      size: 10.5,
                      weight: FontWeight.w500,
                      color: AppColors.muted(context),
                    ),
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
                width: 10,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(5)),
              ),
              BarChartRodData(
                toY: expMap[m] ?? 0,
                color: AppColors.emerald,
                width: 10,
                borderRadius: const BorderRadius.vertical(top: Radius.circular(5)),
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
            crossAxisAlignment: CrossAxisAlignment.start,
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
                  ],
                ),
              ),
              const SizedBox(width: 8),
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
          const SizedBox(height: 8),
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Expanded(
                child: Wrap(
                  spacing: 6,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    StatusPill(label: status.label, color: status.color, dot: true),
                    if (eta != null && eta.urgent)
                      StatusPill(label: eta.label, color: eta.color),
                  ],
                ),
              ),
              const SizedBox(width: 8),
              Text(
                '${fmtQty(s['totalQuantity'])} · ${fmtDate(s['expectedDate'])}',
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
