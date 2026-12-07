import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../notifications/alerts_provider.dart';
import '../notifications/notifications_screen.dart';
import '../orders/orders_screen.dart';
import '../partners/partners_screen.dart';
import '../reports/finance_screen.dart';
import '../reports/reports_screen.dart';
import '../settings/account_screens.dart';
import '../shell/app_shell.dart';
import '../shipments/shipment_detail_screen.dart';
import '../shipments/shipment_form_screen.dart';
import '../shipments/widgets/shipment_card.dart';

class _DashBundle {
  final Map<String, dynamic> dash;
  final List<Map<String, dynamic>> recent;
  final List<Map<String, dynamic>> open;
  final List<Map<String, dynamic>> announcements;
  const _DashBundle(this.dash, this.recent, this.open, this.announcements);
}

class DashboardScreen extends ConsumerStatefulWidget {
  const DashboardScreen({super.key});

  @override
  ConsumerState<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends ConsumerState<DashboardScreen> {
  int _reloadKey = 0;

  Future<_DashBundle> _load(bool force) async {
    final api = ref.read(apiClientProvider);
    final auth = ref.read(authProvider);

    Future<Map<String, dynamic>> loadDash() async {
      if (!auth.can(Mod.reports)) return {};
      try {
        return extractMap(await api.get('/api/dashboard', forceRefresh: force));
      } catch (_) {
        return {};
      }
    }

    Future<List<Map<String, dynamic>>> loadRecent() async {
      if (!auth.can(Mod.shipments)) return [];
      try {
        final p = await api.getPage('/api/shipments', page: 1, pageSize: 10, forceRefresh: force);
        return p.items;
      } catch (_) {
        return [];
      }
    }

    Future<List<Map<String, dynamic>>> loadOpen() async {
      if (!auth.can(Mod.shipments)) return [];
      try {
        final all = await api.getAll('/api/shipments', forceRefresh: force);
        return all.where((s) => !isShipmentCompleted(s['status']) && !isShipmentCancelled(s['status'])).toList();
      } catch (_) {
        return [];
      }
    }

    Future<List<Map<String, dynamic>>> loadAnn() async {
      try {
        return extractList(await api.get('/api/admin/announcements/active', forceRefresh: force));
      } catch (_) {
        return [];
      }
    }

    final dash = await loadDash();
    final lists = await Future.wait([loadRecent(), loadOpen(), loadAnn()]);
    if (force) ref.invalidate(alertsProvider);
    return _DashBundle(dash, lists[0], lists[1], lists[2]);
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final c = context.c;
    final todayStr = DateFormat('EEEE, dd/MM/yyyy', 'vi_VN').format(DateTime.now());
    final topPad = MediaQuery.of(context).padding.top;

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(statusBarColor: Colors.transparent),
      child: Scaffold(
        body: AsyncView<_DashBundle>(
          key: ValueKey(_reloadKey),
          load: _load,
          builder: (ctx, b, reload) {
            final d = b.dash;
            final urgentEta = b.open.where((s) => getEtaStatus(s)?.urgent == true).toList();
            final stageCounts = List<int>.filled(6, 0);
            for (final s in b.open) {
              final idx = voyageStage(s['status']);
              if (idx >= 0 && idx < 6) stageCounts[idx]++;
            }

            final impVal = safeNum(d['totalImportValue']);
            final expVal = safeNum(d['totalExportValue']);
            final totalTrade = impVal + expVal;

            final actions = <_QuickTileData>[
              if (auth.can(Mod.shipments, Act.create))
                _QuickTileData(
                  icon: Icons.south_west_rounded,
                  label: 'Tạo lô nhập',
                  color: c.import,
                  bg: c.importSoft,
                  onTap: () async {
                    if (await pushPage<bool>(ctx, const ShipmentFormScreen(fixedType: 'Import')) == true) {
                      ref.invalidate(alertsProvider);
                      if (mounted) setState(() => _reloadKey++);
                    }
                  },
                ),
              if (auth.can(Mod.shipments, Act.create))
                _QuickTileData(
                  icon: Icons.north_east_rounded,
                  label: 'Tạo lô xuất',
                  color: c.export,
                  bg: c.exportSoft,
                  onTap: () async {
                    if (await pushPage<bool>(ctx, const ShipmentFormScreen(fixedType: 'Export')) == true) {
                      ref.invalidate(alertsProvider);
                      if (mounted) setState(() => _reloadKey++);
                    }
                  },
                ),
              if (auth.can(Mod.shipments))
                _QuickTileData(
                  icon: Icons.receipt_long_rounded,
                  label: 'Đơn PO/SO',
                  color: const Color(0xFF4F46E5),
                  bg: const Color(0xFF4F46E5).withValues(alpha: 0.12),
                  onTap: () => pushPage(ctx, const OrdersScreen()),
                ),
              if (auth.can(Mod.reports))
                _QuickTileData(
                  icon: Icons.bar_chart_rounded,
                  label: 'Báo cáo',
                  color: c.warn,
                  bg: c.warnSoft,
                  onTap: () => pushPage(ctx, const ReportsScreen()),
                ),
              if (auth.can(Mod.partners))
                _QuickTileData(
                  icon: Icons.business_rounded,
                  label: 'Đối tác',
                  color: c.export,
                  bg: c.exportSoft,
                  onTap: () => pushPage(ctx, const PartnersScreen(initialTab: 1)),
                ),
              if (auth.can(Mod.reports))
                _QuickTileData(
                  icon: Icons.account_balance_wallet_rounded,
                  label: 'Tài chính',
                  color: c.primary,
                  bg: c.primarySoft,
                  onTap: () => pushPage(ctx, const FinanceScreen()),
                ),
            ];

            return RefreshIndicator(
              edgeOffset: topPad + 60,
              onRefresh: reload,
              child: ListView(
                padding: const EdgeInsets.only(bottom: 28),
                children: [
                  // ── Banking curved gradient hero + floating balance card ──
                  Stack(
                    clipBehavior: Clip.none,
                    children: [
                      Container(
                        padding: EdgeInsets.fromLTRB(18, topPad + 14, 6, d.isNotEmpty ? 76 : 26),
                        decoration: BoxDecoration(
                          gradient: LinearGradient(
                            begin: Alignment.topLeft,
                            end: Alignment.bottomRight,
                            colors: [c.heroStart, c.heroEnd],
                          ),
                          borderRadius: const BorderRadius.vertical(bottom: Radius.circular(28)),
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(children: [
                              PressScale(
                                onTap: () => pushPage(ctx, const ProfileScreen()),
                                child: Container(
                                  width: 42,
                                  height: 42,
                                  alignment: Alignment.center,
                                  decoration: BoxDecoration(
                                    color: Colors.white.withValues(alpha: 0.16),
                                    shape: BoxShape.circle,
                                    border: Border.all(color: Colors.white.withValues(alpha: 0.35), width: 1.4),
                                  ),
                                  child: Text(
                                    auth.initials,
                                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 15),
                                  ),
                                ),
                              ),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                  Text(
                                    'Xin chào, ${auth.fullName}',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: ctx.tt.titleMedium?.copyWith(color: Colors.white, fontWeight: FontWeight.w700),
                                  ),
                                  const SizedBox(height: 2),
                                  Text(
                                    'IMEX N · $todayStr',
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: ctx.tt.bodySmall?.copyWith(color: Colors.white.withValues(alpha: 0.74)),
                                  ),
                                ]),
                              ),
                              const ShellActions(onDark: true),
                            ]),
                          ],
                        ),
                      ),
                      if (d.isNotEmpty)
                        Padding(
                          padding: EdgeInsets.fromLTRB(16, topPad + 76, 16, 0),
                          child: _FloatingTradeCard(
                            totalTrade: totalTrade,
                            impVal: impVal,
                            expVal: expVal,
                            impCount: safeInt(d['totalImportShipments']),
                            expCount: safeInt(d['totalExportShipments']),
                            pending: safeInt(d['pendingShipments'], b.open.length),
                            products: safeInt(d['totalProducts']),
                            partners: safeInt(d['totalSuppliers']) + safeInt(d['totalCustomers']),
                            onTapShipments: () => ref.read(shellTabProvider.notifier).state = ShellTab.shipments,
                            onTapGoods: () => ref.read(shellTabProvider.notifier).state = ShellTab.goods,
                          ),
                        ),
                    ],
                  ),

                  Padding(
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        // Announcements banner
                        if (b.announcements.isNotEmpty) ...[
                          XBanner(
                            tone: safeStr(b.announcements.first['severity']).toLowerCase() == 'urgent'
                                ? Tone.danger
                                : Tone.primary,
                            title: safeStr(b.announcements.first['title'], 'Thông báo hệ thống'),
                            message: safeStr(b.announcements.first['message']),
                            action: b.announcements.length > 1
                                ? TextButton(
                                    onPressed: () => pushPage(ctx, const AnnouncementsScreen()),
                                    child: Text('+${b.announcements.length - 1}'),
                                  )
                                : null,
                          ),
                          const SizedBox(height: 12),
                        ],

                        // Urgent ETA alert card (fintech coral pill style)
                        if (urgentEta.isNotEmpty) ...[
                          PressScale(
                            onTap: () => pushPage(ctx, const NotificationsScreen()),
                            child: Container(
                              padding: const EdgeInsets.all(14),
                              decoration: BoxDecoration(
                                color: c.dangerSoft,
                                borderRadius: BorderRadius.circular(Sp.rCard),
                                border: Border.all(color: c.danger.withValues(alpha: 0.24)),
                              ),
                              child: Row(children: [
                                Container(
                                  width: 40,
                                  height: 40,
                                  decoration: BoxDecoration(
                                    color: c.danger.withValues(alpha: 0.14),
                                    borderRadius: BorderRadius.circular(12),
                                  ),
                                  child: Icon(Icons.schedule_rounded, size: 22, color: c.danger),
                                ),
                                const SizedBox(width: 12),
                                Expanded(
                                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                    Text(
                                      '${urgentEta.length} lô hàng cần chú ý ETA',
                                      style: ctx.tt.titleSmall?.copyWith(color: c.danger),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      urgentEta
                                          .take(2)
                                          .map((s) => '${safeStr(s['shipmentCode'])} (${getEtaStatus(s)?.label ?? ''})')
                                          .join(' · '),
                                      maxLines: 1,
                                      overflow: TextOverflow.ellipsis,
                                      style: ctx.tt.bodySmall?.copyWith(color: c.textSub),
                                    ),
                                  ]),
                                ),
                                const SizedBox(width: 8),
                                Container(
                                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                                  decoration: BoxDecoration(
                                    color: c.surface,
                                    borderRadius: BorderRadius.circular(20),
                                  ),
                                  child: Text('Xem', style: ctx.tt.labelMedium?.copyWith(color: c.danger)),
                                ),
                              ]),
                            ),
                          ),
                          const SizedBox(height: 14),
                        ],

                        // 4-column Fintech Quick Action Grid (like MoMo / MB Bank)
                        if (actions.isNotEmpty) ...[
                          XCard(
                            padding: const EdgeInsets.fromLTRB(10, 14, 10, 10),
                            child: _QuickActionGrid(items: actions.take(4).toList()),
                          ),
                          const SizedBox(height: 4),
                        ],

                        // Smooth animated 6-stage pipeline
                        if (b.open.isNotEmpty)
                          XSection(
                            title: 'Hải trình các lô đang mở (${b.open.length})',
                            child: Padding(
                              padding: const EdgeInsets.all(14),
                              child: Column(children: [
                                for (var i = 0; i < 5; i++) ...[
                                  if (i > 0) const SizedBox(height: 12),
                                  Row(children: [
                                    SizedBox(
                                      width: 92,
                                      child: Text(kVoyageStages[i], style: ctx.tt.bodySmall?.copyWith(color: c.textSub)),
                                    ),
                                    Expanded(
                                      child: TweenAnimationBuilder<double>(
                                        tween: Tween(begin: 0, end: b.open.isEmpty ? 0 : stageCounts[i] / b.open.length),
                                        duration: Duration(milliseconds: 380 + i * 70),
                                        curve: Curves.easeOutCubic,
                                        builder: (_, val, _) => ClipRRect(
                                          borderRadius: BorderRadius.circular(6),
                                          child: LinearProgressIndicator(
                                            value: val,
                                            minHeight: 8,
                                            backgroundColor: c.subtle,
                                            valueColor: AlwaysStoppedAnimation(
                                              i == 3 ? c.warn : (i == 4 ? c.export : c.primary),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                    const SizedBox(width: 10),
                                    Container(
                                      width: 28,
                                      alignment: Alignment.centerRight,
                                      child: Text(
                                        '${stageCounts[i]}',
                                        style: AppTheme.num(
                                          size: 13.5,
                                          weight: FontWeight.w700,
                                          color: stageCounts[i] > 0 ? c.text : c.muted,
                                        ),
                                      ),
                                    ),
                                  ]),
                                ],
                              ]),
                            ),
                          ),

                        // Monthly chart
                        if (d.isNotEmpty) _MonthlyChartCard(dash: d),

                        // Recent shipments
                        if (auth.can(Mod.shipments))
                          XSection(
                            title: 'Lô hàng gần đây',
                            trailing: TextButton(
                              onPressed: () => ref.read(shellTabProvider.notifier).state = ShellTab.shipments,
                              child: const Text('Xem tất cả'),
                            ),
                            boxed: false,
                            child: b.recent.isEmpty
                                ? const XCard(child: XEmpty(icon: LucideIcons.ship, title: 'Chưa có lô hàng nào'))
                                : Column(children: [
                                    for (final s in b.recent.take(6))
                                      Padding(
                                        padding: const EdgeInsets.only(bottom: 10),
                                        child: ShipmentCard(
                                          s,
                                          onTap: () async {
                                            final changed = await pushPage<bool>(
                                              ctx,
                                              ShipmentDetailScreen(shipmentId: safeStr(s['id'])),
                                            );
                                            if (changed == true && mounted) setState(() => _reloadKey++);
                                          },
                                        ),
                                      ),
                                  ]),
                          ),
                      ],
                    ),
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

class _FloatingTradeCard extends StatelessWidget {
  final double totalTrade;
  final double impVal;
  final double expVal;
  final int impCount;
  final int expCount;
  final int pending;
  final int products;
  final int partners;
  final VoidCallback onTapShipments;
  final VoidCallback onTapGoods;

  const _FloatingTradeCard({
    required this.totalTrade,
    required this.impVal,
    required this.expVal,
    required this.impCount,
    required this.expCount,
    required this.pending,
    required this.products,
    required this.partners,
    required this.onTapShipments,
    required this.onTapGoods,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(20),
        border: Border.all(color: c.border.withValues(alpha: 0.65)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: context.isDark ? 0.35 : 0.10),
            blurRadius: 24,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 12),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Tổng kim ngạch XNK', style: context.tt.bodySmall?.copyWith(color: c.muted)),
                const SizedBox(height: 4),
                Text(
                  fmtCompactMoney(totalTrade),
                  style: AppTheme.num(size: 26, weight: FontWeight.w800, color: c.text),
                ),
              ]),
            ),
            PressScale(
              onTap: onTapShipments,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
                decoration: BoxDecoration(
                  color: pending > 0 ? c.warnSoft : c.exportSoft,
                  borderRadius: BorderRadius.circular(20),
                ),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Icon(
                    Icons.directions_boat_filled_rounded,
                    size: 15,
                    color: pending > 0 ? c.warn : c.export,
                  ),
                  const SizedBox(width: 5),
                  Text(
                    '$pending lô mở',
                    style: TextStyle(
                      fontSize: 12.5,
                      fontWeight: FontWeight.w700,
                      color: pending > 0 ? c.warn : c.export,
                    ),
                  ),
                ]),
              ),
            ),
          ]),
        ),
        Divider(height: 1, indent: 16, endIndent: 16, color: c.border),
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 14),
          child: Row(children: [
            Expanded(
              child: _SubMetric(
                icon: Icons.south_west_rounded,
                color: c.import,
                bg: c.importSoft,
                label: 'Nhập khẩu ($impCount)',
                value: fmtCompactMoney(impVal),
                onTap: onTapShipments,
              ),
            ),
            Container(width: 1, height: 36, color: c.border, margin: const EdgeInsets.symmetric(horizontal: 10)),
            Expanded(
              child: _SubMetric(
                icon: Icons.north_east_rounded,
                color: c.export,
                bg: c.exportSoft,
                label: 'Xuất khẩu ($expCount)',
                value: fmtCompactMoney(expVal),
                onTap: onTapShipments,
              ),
            ),
          ]),
        ),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 9),
          decoration: BoxDecoration(
            color: c.subtle,
            borderRadius: const BorderRadius.vertical(bottom: Radius.circular(19)),
          ),
          child: InkWell(
            onTap: onTapGoods,
            child: Row(children: [
              Icon(Icons.inventory_2_rounded, size: 15, color: c.muted),
              const SizedBox(width: 6),
              Text('$products sản phẩm sợi', style: context.tt.bodySmall?.copyWith(color: c.textSub, fontWeight: FontWeight.w600)),
              Text('  ·  ', style: TextStyle(color: c.muted)),
              Icon(Icons.business_rounded, size: 15, color: c.muted),
              const SizedBox(width: 6),
              Text('$partners đối tác', style: context.tt.bodySmall?.copyWith(color: c.textSub, fontWeight: FontWeight.w600)),
              const Spacer(),
              Icon(Icons.chevron_right_rounded, size: 18, color: c.muted),
            ]),
          ),
        ),
      ]),
    );
  }
}

class _SubMetric extends StatelessWidget {
  final IconData icon;
  final Color color;
  final Color bg;
  final String label;
  final String value;
  final VoidCallback onTap;

  const _SubMetric({
    required this.icon,
    required this.color,
    required this.bg,
    required this.label,
    required this.value,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Row(children: [
        Container(
          width: 34,
          height: 34,
          decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(10)),
          child: Icon(icon, size: 18, color: color),
        ),
        const SizedBox(width: 9),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall?.copyWith(color: context.c.muted, fontSize: 11.5)),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(value, style: AppTheme.num(size: 16, weight: FontWeight.w700, color: color)),
            ),
          ]),
        ),
      ]),
    );
  }
}

class _QuickTileData {
  final IconData icon;
  final String label;
  final Color color;
  final Color bg;
  final VoidCallback onTap;
  const _QuickTileData({required this.icon, required this.label, required this.color, required this.bg, required this.onTap});
}

class _QuickActionGrid extends StatelessWidget {
  final List<_QuickTileData> items;
  const _QuickActionGrid({required this.items});

  @override
  Widget build(BuildContext context) {
    return Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        for (final it in items)
          Expanded(
            child: PressScale(
              onTap: it.onTap,
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
                child: Column(mainAxisSize: MainAxisSize.min, children: [
                  Container(
                    width: 48,
                    height: 48,
                    decoration: BoxDecoration(
                      color: it.bg,
                      borderRadius: BorderRadius.circular(16),
                    ),
                    child: Icon(it.icon, size: 24, color: it.color),
                  ),
                  const SizedBox(height: 7),
                  Text(
                    it.label,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: context.tt.bodySmall?.copyWith(
                      fontSize: 12,
                      fontWeight: FontWeight.w600,
                      color: context.c.text,
                    ),
                  ),
                ]),
              ),
            ),
          ),
      ],
    );
  }
}

class _MonthlyChartCard extends StatelessWidget {
  final Map<String, dynamic> dash;
  const _MonthlyChartCard({required this.dash});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final imp = List<double>.filled(12, 0);
    final exp = List<double>.filled(12, 0);
    for (final m in listOf(dash['monthlyImportValues'])) {
      final idx = safeInt(m['month']) - 1;
      if (idx >= 0 && idx < 12) imp[idx] = safeNum(m['value']);
    }
    for (final m in listOf(dash['monthlyExportValues'])) {
      final idx = safeInt(m['month']) - 1;
      if (idx >= 0 && idx < 12) exp[idx] = safeNum(m['value']);
    }
    final maxY = [...imp, ...exp].fold(0.0, (a, b) => b > a ? b : a);
    if (maxY <= 0) return const SizedBox.shrink();

    return XSection(
      title: 'Kim ngạch theo tháng (${DateTime.now().year})',
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Container(width: 10, height: 10, decoration: BoxDecoration(color: c.import, borderRadius: BorderRadius.circular(3))),
            const SizedBox(width: 6),
            Text('Nhập khẩu', style: context.tt.bodySmall?.copyWith(color: c.textSub)),
            const SizedBox(width: 16),
            Container(width: 10, height: 10, decoration: BoxDecoration(color: c.export, borderRadius: BorderRadius.circular(3))),
            const SizedBox(width: 6),
            Text('Xuất khẩu', style: context.tt.bodySmall?.copyWith(color: c.textSub)),
          ]),
          const SizedBox(height: 16),
          SizedBox(
            height: 190,
            child: BarChart(
              BarChartData(
                maxY: maxY * 1.15,
                gridData: FlGridData(
                  show: true,
                  drawVerticalLine: false,
                  getDrawingHorizontalLine: (_) => FlLine(color: c.border, strokeWidth: 1),
                ),
                borderData: FlBorderData(show: false),
                titlesData: FlTitlesData(
                  topTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  rightTitles: const AxisTitles(sideTitles: SideTitles(showTitles: false)),
                  leftTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      reservedSize: 48,
                      getTitlesWidget: (v, _) => Text(fmtCompactMoney(v), style: TextStyle(fontSize: 10.5, color: c.muted)),
                    ),
                  ),
                  bottomTitles: AxisTitles(
                    sideTitles: SideTitles(
                      showTitles: true,
                      getTitlesWidget: (v, _) => Padding(
                        padding: const EdgeInsets.only(top: 6),
                        child: Text('T${v.toInt() + 1}', style: TextStyle(fontSize: 11, color: c.muted)),
                      ),
                    ),
                  ),
                ),
                barGroups: [
                  for (var i = 0; i < 12; i++)
                    BarChartGroupData(x: i, barsSpace: 2, barRods: [
                      BarChartRodData(toY: imp[i], color: c.import, width: 6, borderRadius: BorderRadius.circular(3)),
                      BarChartRodData(toY: exp[i], color: c.export, width: 6, borderRadius: BorderRadius.circular(3)),
                    ]),
                ],
              ),
            ),
          ),
        ]),
      ),
    );
  }
}
