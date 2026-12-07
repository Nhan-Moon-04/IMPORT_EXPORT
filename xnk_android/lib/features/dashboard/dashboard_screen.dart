import 'dart:math' as math;
import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/widgets/app_shell.dart';
import '../../core/widgets/common_widgets.dart';
import '../auth/auth_provider.dart';
import '../partners/partners_screen.dart';
import '../search/global_search_screen.dart';
import '../settings/system_admin_screens.dart';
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
  int _chartMode = 0; // 0: Cột Nhập/Xuất, 1: Xu hướng

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load({bool force = false}) async {
    if (!force && _dash.isEmpty) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final api = ref.read(apiClientProvider);
      if (force) api.invalidateCache();
      final results = await Future.wait([
        api.get('/api/dashboard', forceRefresh: force),
        api.get('/api/shipments', query: {'pageSize': 250}, forceRefresh: force),
      ]);
      if (!mounted) return;
      setState(() {
        _dash = extractMap(results[0]);
        _shipments = extractList(results[1]);
        _loading = false;
      });
      ref.invalidate(liveAlertSummaryProvider);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  double _niceChartMax(double rawMax) {
    if (rawMax <= 0) return 4000;
    final target = rawMax * 1.18;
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

  String _todayLabel() {
    try {
      final raw = DateFormat('EEEE, dd/MM/yyyy', 'vi_VN').format(DateTime.now());
      return raw[0].toUpperCase() + raw.substring(1);
    } catch (_) {
      return fmtDate(DateTime.now().toIso8601String());
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);

    if (_loading) {
      return const XnkDashboardSkeleton();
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

    final totalShipments = _shipments.length;
    final completedCount =
        _shipments.where((s) => isShipmentCompleted(s['status'])).length;
    final completionPct = totalShipments > 0
        ? ((completedCount / totalShipments) * 100).round()
        : 0;
    final totalKg =
        _shipments.fold<double>(0, (sum, s) => sum + safeNum(s['totalQuantity']));
    final totalTons = totalKg / 1000;
    final netBalance = expVal - impVal;
    final totalTrade = impVal + expVal;
    final impShare = totalTrade > 0 ? (impVal / totalTrade).clamp(0.0, 1.0) : 0.5;

    final urgentShipments = _shipments
        .where((s) => getEtaStatus(s)?.urgent == true)
        .take(5)
        .toList();
    final topUrgent = urgentShipments.isNotEmpty ? urgentShipments.first : null;
    final recentShipments = _shipments.take(8).toList();

    return RefreshIndicator(
      color: AppColors.primary(context),
      onRefresh: () => _load(force: true),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(16, 14, 16, 30),
        children: [
          // Executive Greeting + Live Urgent Ticker
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      'Xin chào, ${auth.fullName}',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: AppTheme.display(
                        size: 16.5,
                        weight: FontWeight.w800,
                        color: AppColors.text(context),
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      _todayLabel(),
                      style: TextStyle(
                        fontSize: 12,
                        color: AppColors.muted(context),
                      ),
                    ),
                  ],
                ),
              ),
              if (topUrgent != null)
                InkWell(
                  borderRadius: BorderRadius.circular(8),
                  onTap: () async {
                    await pushXnkScreen(
                      context,
                      ShipmentDetailScreen(shipmentId: safeStr(topUrgent['id'])),
                    );
                    _load();
                  },
                  child: StatusPill(
                    label:
                        '${safeStr(topUrgent['shipmentCode'])} · ${getEtaStatus(topUrgent)?.label ?? ''}',
                    color: AppColors.amber,
                    icon: LucideIcons.clock,
                  ),
                )
              else if (pendingCount > 0)
                InkWell(
                  borderRadius: BorderRadius.circular(8),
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

          // Signature Deep Maritime Navy Command Ledger Card
          Container(
            padding: const EdgeInsets.all(16),
            decoration: BoxDecoration(
              gradient: const LinearGradient(
                colors: [AppColors.navy, Color(0xFF132D4F)],
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
              ),
              borderRadius: BorderRadius.circular(16),
              border: Border.all(
                color: const Color(0xFF284A73).withValues(alpha: 0.7),
                width: 0.9,
              ),
              boxShadow: AppColors.isDark(context)
                  ? null
                  : [
                      BoxShadow(
                        color: AppColors.navy.withValues(alpha: 0.22),
                        blurRadius: 18,
                        offset: const Offset(0, 8),
                      ),
                    ],
            ),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Icon(
                      LucideIcons.compass,
                      size: 14,
                      color: const Color(0xFF7CBDF7),
                    ),
                    const SizedBox(width: 6),
                    const Expanded(
                      child: Text(
                        'KIM NGẠCH XUẤT NHẬP KHẨU',
                        style: TextStyle(
                          color: Color(0xFF9EC0E2),
                          fontSize: 10.8,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.8,
                        ),
                      ),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.09),
                        borderRadius: BorderRadius.circular(6),
                        border: Border.all(
                          color: Colors.white.withValues(alpha: 0.14),
                          width: 0.7,
                        ),
                      ),
                      child: Text(
                        totalTons >= 1
                            ? '${totalTons.toStringAsFixed(2)} tấn'
                            : fmtQty(totalKg),
                        style: AppTheme.mono(
                          size: 11,
                          weight: FontWeight.w700,
                          color: Colors.white,
                        ),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                IntrinsicHeight(
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      Expanded(
                        child: _heroMetric(
                          label: 'Nhập khẩu',
                          value: fmtCompactMoney(impVal, 'USD'),
                          sub: '$impCount lô nhập',
                          accent: const Color(0xFF5CB5F7),
                        ),
                      ),
                      Container(
                        width: 1,
                        margin: const EdgeInsets.symmetric(
                            horizontal: 14, vertical: 4),
                        color: Colors.white.withValues(alpha: 0.14),
                      ),
                      Expanded(
                        child: _heroMetric(
                          label: 'Xuất khẩu',
                          value: fmtCompactMoney(expVal, 'USD'),
                          sub: '$expCount lô xuất',
                          accent: const Color(0xFF2DD4BF),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 14),
                // Trade Share Ratio Bar
                ClipRRect(
                  borderRadius: BorderRadius.circular(999),
                  child: SizedBox(
                    height: 5,
                    child: Row(
                      children: [
                        Expanded(
                          flex: math.max(1, (impShare * 100).round()),
                          child: Container(color: const Color(0xFF5CB5F7)),
                        ),
                        const SizedBox(width: 2),
                        Expanded(
                          flex: math.max(1, ((1 - impShare) * 100).round()),
                          child: Container(color: const Color(0xFF2DD4BF)),
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Text(
                      'Cán cân: ',
                      style: TextStyle(
                        color: Colors.white.withValues(alpha: 0.65),
                        fontSize: 11.5,
                      ),
                    ),
                    Text(
                      '${netBalance >= 0 ? '+' : '-'}${fmtCompactMoney(netBalance.abs(), 'USD')}',
                      style: AppTheme.mono(
                        size: 12,
                        weight: FontWeight.w700,
                        color: netBalance >= 0
                            ? const Color(0xFF5EEAD4)
                            : const Color(0xFFFDA4AF),
                      ),
                    ),
                    const Spacer(),
                    Text(
                      'Chốt sổ $completedCount/$totalShipments ($completionPct%)',
                      style: AppTheme.mono(
                        size: 11,
                        weight: FontWeight.w600,
                        color: const Color(0xFF9EC0E2),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ).animate().fadeIn(duration: 240.ms).slideY(begin: 0.03, end: 0),

          const SizedBox(height: 12),

          // Quick Operations Dock (4 Web-Matched Actions)
          Row(
            children: [
              Expanded(
                child: _quickOpButton(
                  context,
                  icon: LucideIcons.arrowDownLeft,
                  label: 'Tạo lô nhập',
                  color: AppColors.ocean,
                  filled: true,
                  onTap: () async {
                    final created = await pushXnkScreen<bool>(
                      context,
                      const ShipmentFormScreen(fixedType: 'Import'),
                    );
                    if (created == true) _load();
                  },
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _quickOpButton(
                  context,
                  icon: LucideIcons.arrowUpRight,
                  label: 'Tạo lô xuất',
                  color: AppColors.emerald,
                  filled: true,
                  onTap: () async {
                    final created = await pushXnkScreen<bool>(
                      context,
                      const ShipmentFormScreen(fixedType: 'Export'),
                    );
                    if (created == true) _load();
                  },
                ),
              ),
            ],
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Expanded(
                child: _quickOpButton(
                  context,
                  icon: LucideIcons.search,
                  label: 'Tra cứu nhanh',
                  color: AppColors.primary(context),
                  onTap: () => pushXnkScreen(context, const GlobalSearchScreen()),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: _quickOpButton(
                  context,
                  icon: LucideIcons.bell,
                  label: urgentShipments.isNotEmpty
                      ? 'Nhắc việc (${urgentShipments.length})'
                      : 'Thông báo',
                  color: urgentShipments.isNotEmpty
                      ? AppColors.amber
                      : AppColors.primary(context),
                  onTap: () async {
                    await pushXnkScreen(context, const NotificationsScreen());
                    _load();
                  },
                ),
              ),
            ],
          ),

          const SizedBox(height: 12),

          // 2x2 Precision KPI Bento Grid (Matches Web Top-Cap KPI Cards)
          Row(
            children: [
              Expanded(
                child: _kpiTile(
                  context,
                  icon: LucideIcons.package,
                  label: 'Mã sợi danh mục',
                  value: '$totalProducts',
                  capColor: AppColors.ocean,
                  onTap: () => widget.onJumpTab?.call(2),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _kpiTile(
                  context,
                  icon: LucideIcons.users,
                  label: 'Đối tác NCC/KH',
                  value: '$totalPartners',
                  capColor: AppColors.emerald,
                  onTap: () => pushXnkScreen(
                    context,
                    const PartnersScreen(initialTab: 1),
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(
                child: _kpiTile(
                  context,
                  icon: LucideIcons.clock,
                  label: 'Lô đang mở',
                  value: '$pendingCount',
                  capColor: AppColors.amber,
                  onTap: () => widget.onJumpTab?.call(1),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: _kpiTile(
                  context,
                  icon: LucideIcons.badgeCheck,
                  label: 'Tỷ lệ chốt sổ',
                  value: '$completionPct%',
                  capColor: AppColors.emerald,
                  onTap: () => widget.onJumpTab?.call(3),
                ),
              ),
            ],
          ),

          const SizedBox(height: 16),

          // Interactive Dual-Mode Trade Chart Card
          XnkCard(
            padding: const EdgeInsets.fromLTRB(15, 14, 15, 14),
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
                            'Biểu đồ Kim ngạch ${DateTime.now().year}',
                            style: AppTheme.display(
                              size: 14,
                              weight: FontWeight.w700,
                              color: AppColors.text(context),
                            ),
                          ),
                          const SizedBox(height: 2),
                          Row(
                            children: [
                              _legendDot(AppColors.primary(context), 'Nhập'),
                              const SizedBox(width: 12),
                              _legendDot(AppColors.teal(context), 'Xuất'),
                            ],
                          ),
                        ],
                      ),
                    ),
                    SizedBox(
                      width: 152,
                      child: XnkSegmentedControl<int>(
                        compact: true,
                        selected: _chartMode,
                        onChanged: (v) => setState(() => _chartMode = v),
                        items: const [
                          (value: 0, label: 'Cột', icon: LucideIcons.chartBar),
                          (
                            value: 1,
                            label: 'Xu hướng',
                            icon: LucideIcons.trendingUp
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 18),
                SizedBox(
                  height: 190,
                  child: _chartMode == 0
                      ? _buildMonthlyBarChart(context)
                      : _buildMonthlyLineChart(context),
                ),
              ],
            ),
          ),

          if (urgentShipments.isNotEmpty) ...[
            const SizedBox(height: 18),
            SectionHeader(
              icon: LucideIcons.triangleAlert,
              title: 'Lịch tàu & Cảnh báo ETA (${urgentShipments.length})',
              actionLabel: 'Tất cả',
              onAction: () => pushXnkScreen(context, const NotificationsScreen()),
            ),
            const SizedBox(height: 8),
            ...urgentShipments
                .map((s) => _shipmentTile(context, s, highlightEta: true)),
          ],

          const SizedBox(height: 18),
          SectionHeader(
            icon: LucideIcons.ship,
            title: 'Lô hàng gần đây',
            actionLabel: 'Xem tất cả',
            onAction: () => widget.onJumpTab?.call(1),
          ),
          const SizedBox(height: 8),
          if (recentShipments.isEmpty)
            const XnkCard(
              child: EmptyPlaceholder(
                icon: LucideIcons.ship,
                title: 'Chưa có lô hàng nào',
                subtitle:
                    'Bấm "Tạo lô nhập" hoặc "Tạo lô xuất" ở trên để khởi tạo hồ sơ đầu tiên.',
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
                fontSize: 12.2,
                fontWeight: FontWeight.w500,
              ),
            ),
          ],
        ),
        const SizedBox(height: 7),
        Text(
          value,
          style: AppTheme.mono(
            size: 20,
            weight: FontWeight.w700,
            color: Colors.white,
          ),
        ),
        const SizedBox(height: 3),
        Text(
          sub,
          style: TextStyle(
            color: Colors.white.withValues(alpha: 0.6),
            fontSize: 11.4,
          ),
        ),
      ],
    );
  }

  Widget _quickOpButton(
    BuildContext context, {
    required IconData icon,
    required String label,
    required Color color,
    bool filled = false,
    required VoidCallback onTap,
  }) {
    final adaptive = AppColors.adaptive(context, color);
    if (filled) {
      final bg = color == AppColors.ocean
          ? AppColors.primaryButton(context)
          : AppColors.emerald;
      return Material(
        color: bg,
        borderRadius: BorderRadius.circular(11),
        child: InkWell(
          borderRadius: BorderRadius.circular(11),
          onTap: () {
            HapticFeedback.lightImpact();
            onTap();
          },
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 11.5),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.center,
              children: [
                Icon(icon, size: 16, color: Colors.white),
                const SizedBox(width: 7),
                Flexible(
                  child: Text(
                    label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 12.8,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      );
    }

    return XnkCard(
      onTap: onTap,
      radius: 11,
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10.5),
      child: Row(
        mainAxisAlignment: MainAxisAlignment.center,
        children: [
          Icon(icon, size: 15.5, color: adaptive),
          const SizedBox(width: 7),
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 12.6,
                fontWeight: FontWeight.w600,
                color: AppColors.text(context),
              ),
            ),
          ),
        ],
      ),
    );
  }

  Widget _kpiTile(
    BuildContext context, {
    required IconData icon,
    required String label,
    required String value,
    required Color capColor,
    VoidCallback? onTap,
  }) {
    final adaptive = AppColors.adaptive(context, capColor);
    return XnkCard(
      onTap: onTap,
      topCapColor: capColor,
      padding: const EdgeInsets.fromLTRB(13, 12, 13, 12),
      child: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: adaptive.withValues(
                  alpha: AppColors.isDark(context) ? 0.16 : 0.10),
              borderRadius: BorderRadius.circular(9),
            ),
            child: Icon(icon, size: 16.5, color: adaptive),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  value,
                  style: AppTheme.mono(
                    size: 16.5,
                    weight: FontWeight.w700,
                    color: AppColors.text(context),
                  ),
                ),
                const SizedBox(height: 1),
                Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 11.4,
                    fontWeight: FontWeight.w500,
                    color: AppColors.muted(context),
                  ),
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
          decoration: BoxDecoration(
            color: color,
            borderRadius: BorderRadius.circular(2),
          ),
        ),
        const SizedBox(width: 4.5),
        Text(
          label,
          style: TextStyle(
            fontSize: 11.2,
            fontWeight: FontWeight.w600,
            color: AppColors.muted(context),
          ),
        ),
      ],
    );
  }

  ({List<int> months, Map<int, double> imp, Map<int, double> exp, double maxY})
      _prepareMonthlyData() {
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
            ? List.generate(
                6, (i) => ((DateTime.now().month - 5 + i - 1) % 12) + 1)
            : months.take(12).toList());

    double rawMax = 0;
    for (final m in activeMonths) {
      rawMax = math.max(rawMax, impMap[m] ?? 0);
      rawMax = math.max(rawMax, expMap[m] ?? 0);
    }
    return (
      months: activeMonths,
      imp: impMap,
      exp: expMap,
      maxY: _niceChartMax(rawMax),
    );
  }

  Widget _buildMonthlyBarChart(BuildContext context) {
    final data = _prepareMonthlyData();
    final interval = data.maxY / 4;
    final impColor = AppColors.primary(context);
    final expColor = AppColors.teal(context);

    return BarChart(
      BarChartData(
        maxY: data.maxY,
        barTouchData: BarTouchData(
          enabled: true,
          touchTooltipData: BarTouchTooltipData(
            getTooltipColor: (_) => AppColors.navy,
            tooltipPadding:
                const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
            getTooltipItem: (group, groupIndex, rod, rodIndex) {
              final m = data.months[group.x];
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
        titlesData: _buildChartTitles(context, data.months, interval),
        barGroups: List.generate(data.months.length, (i) {
          final m = data.months[i];
          return BarChartGroupData(
            x: i,
            barsSpace: 4,
            barRods: [
              BarChartRodData(
                toY: data.imp[m] ?? 0,
                color: impColor,
                width: 11,
                borderRadius:
                    const BorderRadius.vertical(top: Radius.circular(4)),
              ),
              BarChartRodData(
                toY: data.exp[m] ?? 0,
                color: expColor,
                width: 11,
                borderRadius:
                    const BorderRadius.vertical(top: Radius.circular(4)),
              ),
            ],
          );
        }),
      ),
    );
  }

  Widget _buildMonthlyLineChart(BuildContext context) {
    final data = _prepareMonthlyData();
    final interval = data.maxY / 4;
    final impColor = AppColors.primary(context);
    final expColor = AppColors.teal(context);

    final impSpots = List.generate(
      data.months.length,
      (i) => FlSpot(i.toDouble(), data.imp[data.months[i]] ?? 0),
    );
    final expSpots = List.generate(
      data.months.length,
      (i) => FlSpot(i.toDouble(), data.exp[data.months[i]] ?? 0),
    );

    return LineChart(
      LineChartData(
        minY: 0,
        maxY: data.maxY,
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
        titlesData: _buildChartTitles(context, data.months, interval),
        lineTouchData: LineTouchData(
          touchTooltipData: LineTouchTooltipData(
            getTooltipColor: (_) => AppColors.navy,
            getTooltipItems: (spots) => spots.map((s) {
              final m = data.months[s.x.toInt()];
              final kind = s.barIndex == 0 ? 'Nhập' : 'Xuất';
              return LineTooltipItem(
                'T$m · $kind: ${fmtMoney(s.y, 'USD')}',
                TextStyle(
                  color: s.barIndex == 0
                      ? const Color(0xFF93CDF7)
                      : const Color(0xFF5EEAD4),
                  fontSize: 11.2,
                  fontWeight: FontWeight.w600,
                ),
              );
            }).toList(),
          ),
        ),
        lineBarsData: [
          LineChartBarData(
            spots: impSpots,
            isCurved: true,
            preventCurveOverShooting: true,
            color: impColor,
            barWidth: 2.4,
            dotData: FlDotData(show: true),
            belowBarData: BarAreaData(
              show: true,
              color: impColor.withValues(alpha: 0.12),
            ),
          ),
          LineChartBarData(
            spots: expSpots,
            isCurved: true,
            preventCurveOverShooting: true,
            color: expColor,
            barWidth: 2.4,
            dotData: FlDotData(show: true),
            belowBarData: BarAreaData(
              show: true,
              color: expColor.withValues(alpha: 0.11),
            ),
          ),
        ],
      ),
    );
  }

  FlTitlesData _buildChartTitles(
    BuildContext context,
    List<int> activeMonths,
    double interval,
  ) {
    return FlTitlesData(
      topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
      rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
      leftTitles: AxisTitles(
        sideTitles: SideTitles(
          showTitles: true,
          reservedSize: 40,
          interval: interval,
          getTitlesWidget: (v, meta) {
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
          interval: 1,
          getTitlesWidget: (v, _) {
            final idx = v.toInt();
            if (idx < 0 || idx >= activeMonths.length) return const SizedBox();
            return Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text(
                'T${activeMonths[idx]}',
                style: AppTheme.mono(
                  size: 10.5,
                  weight: FontWeight.w600,
                  color: AppColors.muted(context),
                ),
              ),
            );
          },
        ),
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
    final pol = safeStr(s['portOfLoading']);
    final pod = safeStr(s['portOfDischarge']);

    return XnkCard(
      margin: const EdgeInsets.only(bottom: 10),
      color: incomplete ? AppColors.pendingRowBg(context) : null,
      accentStripColor: highlightEta
          ? AppColors.amber
          : (isExp ? AppColors.emerald : AppColors.ocean),
      onTap: () async {
        await pushXnkScreen(
          context,
          ShipmentDetailScreen(shipmentId: safeStr(s['id'])),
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
                        color: AppColors.primary(context),
                      ),
                    ),
                    StatusPill(
                      label: isExp ? 'Xuất khẩu' : 'Nhập khẩu',
                      color: isExp ? AppColors.emerald : AppColors.ocean,
                    ),
                    if (completed)
                      Icon(LucideIcons.lock,
                          size: 13, color: AppColors.teal(context)),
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
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(
              fontSize: 13.2,
              fontWeight: FontWeight.w600,
              color: AppColors.text(context),
            ),
          ),
          if (pol.isNotEmpty || pod.isNotEmpty) ...[
            const SizedBox(height: 4),
            Row(
              children: [
                Icon(LucideIcons.anchor,
                    size: 12, color: AppColors.muted(context)),
                const SizedBox(width: 5),
                Expanded(
                  child: Text(
                    '${pol.isEmpty ? 'POL ?' : pol} → ${pod.isEmpty ? 'POD ?' : pod}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11.6,
                      color: AppColors.muted(context),
                    ),
                  ),
                ),
              ],
            ),
          ],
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
                      StatusPill(
                        label: eta.label,
                        color: eta.color,
                        icon: LucideIcons.clock,
                      ),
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
