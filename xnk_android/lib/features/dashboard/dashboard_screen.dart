import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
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

    return Scaffold(
      appBar: AppBar(
        title: const Text('IMEX N'),
        actions: const [ShellActions()],
      ),
      body: AsyncView<_DashBundle>(
        key: ValueKey(_reloadKey),
        load: _load,
        builder: (ctx, b, reload) {
          final d = b.dash;
          final urgentEta = b.open.where((s) => getEtaStatus(s)?.urgent == true).toList();

          // Stage counts across open shipments
          final stageCounts = List<int>.filled(6, 0);
          for (final s in b.open) {
            final idx = voyageStage(s['status']);
            if (idx >= 0 && idx < 6) stageCounts[idx]++;
          }

          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: Sp.page, children: [
              // Greeting
              Text('Xin chào, ${auth.fullName}', style: ctx.tt.titleLarge),
              const SizedBox(height: 2),
              Text(todayStr, style: ctx.tt.bodySmall?.copyWith(color: c.muted)),

              // Active announcement banner
              if (b.announcements.isNotEmpty) ...[
                const SizedBox(height: 12),
                XBanner(
                  tone: safeStr(b.announcements.first['severity']).toLowerCase() == 'urgent' ? Tone.danger : Tone.primary,
                  title: safeStr(b.announcements.first['title'], 'Thông báo hệ thống'),
                  message: safeStr(b.announcements.first['message']),
                  action: b.announcements.length > 1
                      ? TextButton(
                          onPressed: () => pushPage(ctx, const AnnouncementsScreen()),
                          child: Text('+${b.announcements.length - 1}'),
                        )
                      : null,
                ),
              ],

              // Urgent ETA strip
              if (urgentEta.isNotEmpty) ...[
                const SizedBox(height: 12),
                XBanner(
                  tone: Tone.danger,
                  icon: LucideIcons.clockAlert,
                  title: '${urgentEta.length} lô hàng cần chú ý ETA',
                  message: urgentEta
                      .take(2)
                      .map((s) => '${safeStr(s['shipmentCode'])} (${getEtaStatus(s)?.label ?? ''})')
                      .join(' · '),
                  action: TextButton(
                    onPressed: () => pushPage(ctx, const NotificationsScreen()),
                    child: const Text('Xem'),
                  ),
                ),
              ],

              // Quick actions
              const SizedBox(height: 14),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                child: Row(children: [
                  if (auth.can(Mod.shipments, Act.create)) ...[
                    _QuickBtn(
                      icon: LucideIcons.arrowDownLeft,
                      color: c.import,
                      label: 'Tạo lô nhập',
                      onTap: () async {
                        if (await pushPage<bool>(ctx, const ShipmentFormScreen(fixedType: 'Import')) == true) {
                          ref.invalidate(alertsProvider);
                          if (mounted) setState(() => _reloadKey++);
                        }
                      },
                    ),
                    const SizedBox(width: 8),
                    _QuickBtn(
                      icon: LucideIcons.arrowUpRight,
                      color: c.export,
                      label: 'Tạo lô xuất',
                      onTap: () async {
                        if (await pushPage<bool>(ctx, const ShipmentFormScreen(fixedType: 'Export')) == true) {
                          ref.invalidate(alertsProvider);
                          if (mounted) setState(() => _reloadKey++);
                        }
                      },
                    ),
                    const SizedBox(width: 8),
                  ],
                  if (auth.can(Mod.shipments)) ...[
                    _QuickBtn(
                      icon: LucideIcons.clipboardList,
                      color: c.textSub,
                      label: 'Đơn PO/SO',
                      onTap: () => pushPage(ctx, const OrdersScreen()),
                    ),
                    const SizedBox(width: 8),
                  ],
                  if (auth.can(Mod.reports)) ...[
                    _QuickBtn(
                      icon: LucideIcons.barChart3,
                      color: c.primary,
                      label: 'Báo cáo',
                      onTap: () => pushPage(ctx, const ReportsScreen()),
                    ),
                    const SizedBox(width: 8),
                  ],
                  if (auth.can(Mod.partners))
                    _QuickBtn(
                      icon: LucideIcons.building2,
                      color: c.export,
                      label: 'Đối tác',
                      onTap: () => pushPage(ctx, const PartnersScreen(initialTab: 1)),
                    ),
                ]),
              ),

              // KPIs
              if (d.isNotEmpty) ...[
                const SizedBox(height: 16),
                MetricGrid([
                  MetricTile(
                    label: 'Nhập khẩu (${safeInt(d['totalImportShipments'])} lô)',
                    value: fmtCompactMoney(d['totalImportValue']),
                    tone: Tone.primary,
                    icon: LucideIcons.arrowDownLeft,
                    onTap: () => ref.read(shellTabProvider.notifier).state = ShellTab.shipments,
                  ),
                  MetricTile(
                    label: 'Xuất khẩu (${safeInt(d['totalExportShipments'])} lô)',
                    value: fmtCompactMoney(d['totalExportValue']),
                    tone: Tone.export,
                    icon: LucideIcons.arrowUpRight,
                    onTap: () => ref.read(shellTabProvider.notifier).state = ShellTab.shipments,
                  ),
                  MetricTile(
                    label: 'Lô đang xử lý',
                    value: '${safeInt(d['pendingShipments'], b.open.length)}',
                    tone: b.open.isEmpty ? null : Tone.warn,
                    icon: LucideIcons.ship,
                    onTap: () => ref.read(shellTabProvider.notifier).state = ShellTab.shipments,
                  ),
                  MetricTile(
                    label: 'Sản phẩm / Đối tác',
                    value: '${safeInt(d['totalProducts'])} / ${safeInt(d['totalSuppliers']) + safeInt(d['totalCustomers'])}',
                    icon: LucideIcons.package,
                    onTap: () => ref.read(shellTabProvider.notifier).state = ShellTab.goods,
                  ),
                ]),
              ],

              // 6-stage pipeline summary
              if (b.open.isNotEmpty)
                XSection(
                  title: 'Hải trình các lô đang mở (${b.open.length})',
                  child: Padding(
                    padding: const EdgeInsets.all(14),
                    child: Column(children: [
                      for (var i = 0; i < 5; i++) ...[
                        if (i > 0) const SizedBox(height: 10),
                        Row(children: [
                          SizedBox(width: 96, child: Text(kVoyageStages[i], style: ctx.tt.bodySmall?.copyWith(color: c.textSub))),
                          Expanded(
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(4),
                              child: LinearProgressIndicator(
                                value: b.open.isEmpty ? 0 : stageCounts[i] / b.open.length,
                                minHeight: 8,
                                backgroundColor: c.subtle,
                                valueColor: AlwaysStoppedAnimation(i == 3 ? c.warn : (i == 4 ? c.export : c.primary)),
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          SizedBox(
                            width: 28,
                            child: Text('${stageCounts[i]}',
                                textAlign: TextAlign.right, style: AppTheme.num(size: 13, weight: FontWeight.w700)),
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
                                  final changed = await pushPage<bool>(ctx, ShipmentDetailScreen(shipmentId: safeStr(s['id'])));
                                  if (changed == true && mounted) setState(() => _reloadKey++);
                                },
                              ),
                            ),
                        ]),
                ),
            ]),
          );
        },
      ),
    );
  }
}

class _QuickBtn extends StatelessWidget {
  final IconData icon;
  final Color color;
  final String label;
  final VoidCallback onTap;
  const _QuickBtn({required this.icon, required this.color, required this.label, required this.onTap});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Material(
      color: c.surface,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Sp.rInput), side: BorderSide(color: c.border)),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(icon, size: 16, color: color),
            const SizedBox(width: 8),
            Text(label, style: context.tt.labelLarge?.copyWith(fontSize: 13.5)),
          ]),
        ),
      ),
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
                gridData: FlGridData(show: true, drawVerticalLine: false, getDrawingHorizontalLine: (_) => FlLine(color: c.border, strokeWidth: 1)),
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
                      BarChartRodData(toY: imp[i], color: c.import, width: 6, borderRadius: BorderRadius.circular(2)),
                      BarChartRodData(toY: exp[i], color: c.export, width: 6, borderRadius: BorderRadius.circular(2)),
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
