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
  final List<Map<String, dynamic>> allShipments;
  final List<Map<String, dynamic>> announcements;
  final int warnDays;

  const _DashBundle({
    required this.dash,
    required this.allShipments,
    required this.announcements,
    required this.warnDays,
  });

  List<Map<String, dynamic>> get openShipments =>
      allShipments.where((s) => !isShipmentCompleted(s['status']) && !isShipmentCancelled(s['status'])).toList();

  List<Map<String, dynamic>> get activeNonCancelled =>
      allShipments.where((s) => !isShipmentCancelled(s['status'])).toList();
}

class DashboardScreen extends ConsumerStatefulWidget {
  const DashboardScreen({super.key});

  @override
  ConsumerState<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends ConsumerState<DashboardScreen> {
  int _reloadKey = 0;
  String _chartCurrency = 'USD'; // USD | VND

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

    Future<List<Map<String, dynamic>>> loadAllShipments() async {
      if (!auth.can(Mod.shipments)) return [];
      try {
        return await api.getAll('/api/shipments', pageSize: 200, maxItems: 2000, forceRefresh: force);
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

    Future<int> loadWarnDays() async {
      try {
        final s = extractMap(await api.get('/api/system/settings', forceRefresh: force));
        return safeInt(s['notifyEtaDays'], 3).clamp(1, 30);
      } catch (_) {
        return 3;
      }
    }

    final results = await Future.wait<dynamic>([loadDash(), loadAllShipments(), loadAnn(), loadWarnDays()]);
    if (force) {
      ref.invalidate(alertsProvider);
      ref.invalidate(systemSettingsSnapshotProvider);
    }
    return _DashBundle(
      dash: results[0] as Map<String, dynamic>,
      allShipments: results[1] as List<Map<String, dynamic>>,
      announcements: results[2] as List<Map<String, dynamic>>,
      warnDays: results[3] as int,
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final c = context.c;
    final todayStr = DateFormat('EEE, dd/MM/yyyy', 'vi_VN').format(DateTime.now());
    final topPad = MediaQuery.paddingOf(context).top;

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(statusBarColor: Colors.transparent),
      child: Scaffold(
        body: AsyncView<_DashBundle>(
          key: ValueKey(_reloadKey),
          load: _load,
          loading: _DashboardSkeleton(topPad: topPad),
          builder: (ctx, b, reload) {
            final d = b.dash;
            final open = b.openShipments;
            final active = b.activeNonCancelled;
            final urgentEta = open.where((s) => getEtaStatus(s, warnDays: b.warnDays)?.urgent == true).toList();

            // Accurate currency-separated aggregation (mirrors Web dashboard.js; never mixes VND into USD)
            double impUsd = 0, expUsd = 0, impVnd = 0, expVnd = 0;
            int impCount = 0, expCount = 0;
            for (final s in active) {
              final val = safeNum(s['totalValue']);
              final curr = safeStr(s['currency'], 'USD').toUpperCase();
              final imp = isImport(s['type']);
              if (imp) {
                impCount++;
              } else {
                expCount++;
              }
              if (curr == 'VND' || curr == 'VNĐ') {
                if (imp) {
                  impVnd += val;
                } else {
                  expVnd += val;
                }
              } else {
                if (imp) {
                  impUsd += val;
                } else {
                  expUsd += val;
                }
              }
            }
            if (active.isEmpty && d.isNotEmpty) {
              impUsd = safeNum(d['totalImportValue']);
              expUsd = safeNum(d['totalExportValue']);
              impCount = safeInt(d['totalImportShipments']);
              expCount = safeInt(d['totalExportShipments']);
            }
            final hasVnd = (impVnd + expVnd) > 0;
            final hasUsd = (impUsd + expUsd) > 0;
            final activeCurr = (!hasUsd && hasVnd) ? 'VND' : (_chartCurrency == 'VND' && hasVnd ? 'VND' : 'USD');

            final stageCounts = List<int>.filled(6, 0);
            for (final s in open) {
              final idx = voyageStage(s['status']);
              if (idx >= 0 && idx < 6) stageCounts[idx]++;
            }

            final productsCount = safeInt(d['totalProducts']);
            final partnersCount = safeInt(d['totalSuppliers']) + safeInt(d['totalCustomers']);
            final pendingCount = auth.can(Mod.shipments) ? open.length : safeInt(d['pendingShipments']);

            // All 6 quick actions remain reachable (no silent .take(4) drop!)
            final actions = <_QuickTileData>[
              if (auth.can(Mod.shipments, Act.create))
                _QuickTileData(
                  icon: LucideIcons.arrowDownLeft,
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
                  icon: LucideIcons.arrowUpRight,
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
                  icon: LucideIcons.clipboardList,
                  label: 'Đơn PO / SO',
                  color: c.accent,
                  bg: c.accentSoft,
                  onTap: () => pushPage(ctx, const OrdersScreen()),
                ),
              if (auth.can(Mod.partners))
                _QuickTileData(
                  icon: LucideIcons.building2,
                  label: 'Đối tác',
                  color: c.export,
                  bg: c.exportSoft,
                  onTap: () => pushPage(ctx, const PartnersScreen(initialTab: 1)),
                ),
              if (auth.can(Mod.reports))
                _QuickTileData(
                  icon: LucideIcons.wallet,
                  label: 'Tài chính',
                  color: c.primary,
                  bg: c.primarySoft,
                  onTap: () => pushPage(ctx, const FinanceScreen()),
                ),
              if (auth.can(Mod.reports))
                _QuickTileData(
                  icon: LucideIcons.chartColumn,
                  label: 'Báo cáo',
                  color: c.warn,
                  bg: c.warnSoft,
                  onTap: () => pushPage(ctx, const ReportsScreen()),
                ),
            ];

            return RefreshIndicator(
              edgeOffset: topPad + 56,
              onRefresh: reload,
              child: ListView(
                padding: const EdgeInsets.only(bottom: 32),
                children: [
                  // ── Executive Maritime Command Header (non-overlapping, fontScale-safe) ──
                  Container(
                    padding: EdgeInsets.fromLTRB(16, topPad + 12, 4, 18),
                    decoration: BoxDecoration(
                      gradient: LinearGradient(
                        begin: Alignment.topLeft,
                        end: Alignment.bottomRight,
                        colors: [c.heroStart, c.heroEnd],
                      ),
                    ),
                    child: XConstrainedBody(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                        Row(children: [
                          PressScale(
                            onTap: () => pushPage(ctx, const ProfileScreen()),
                            child: Container(
                              width: 40,
                              height: 40,
                              alignment: Alignment.center,
                              decoration: BoxDecoration(
                                color: Colors.white.withValues(alpha: 0.14),
                                borderRadius: BorderRadius.circular(11),
                                border: Border.all(color: Colors.white.withValues(alpha: 0.28)),
                              ),
                              child: Text(
                                auth.initials,
                                style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 14),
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
                                style: ctx.tt.titleMedium?.copyWith(color: Colors.white),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                'IMEX N · ${auth.roleLabel} · $todayStr',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                                style: ctx.tt.bodySmall?.copyWith(
                                  color: Colors.white.withValues(alpha: 0.74),
                                  fontSize: 11.5,
                                ),
                              ),
                            ]),
                          ),
                          const ShellActions(onDark: true),
                        ]),
                        if (d.isNotEmpty || active.isNotEmpty) ...[
                          const SizedBox(height: 16),
                          Padding(
                            padding: const EdgeInsets.only(right: 12),
                            child: _TradeSummaryPanel(
                              impUsd: impUsd,
                              expUsd: expUsd,
                              impVnd: impVnd,
                              expVnd: expVnd,
                              impCount: impCount,
                              expCount: expCount,
                              pendingCount: pendingCount,
                              productsCount: productsCount,
                              partnersCount: partnersCount,
                              selectedCurrency: activeCurr,
                              showCurrencySwitch: hasUsd && hasVnd,
                              onCurrencyChanged: (cur) => setState(() => _chartCurrency = cur),
                              onTapShipments: () => ref.read(shellTabProvider.notifier).state = ShellTab.shipments,
                              onTapGoods: () => ref.read(shellTabProvider.notifier).state = ShellTab.goods,
                            ),
                          ),
                        ],
                      ]),
                    ),
                  ),

                  // ── Main Content Ledger ──
                  XConstrainedBody(
                    child: Padding(
                      padding: const EdgeInsets.fromLTRB(16, 14, 16, 0),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: [
                          // Active announcements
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

                          // Urgent ETA beacon (synced with system notifyEtaDays)
                          if (urgentEta.isNotEmpty) ...[
                            PressScale(
                              onTap: () => pushPage(ctx, const NotificationsScreen()),
                              child: Container(
                                padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 12),
                                decoration: BoxDecoration(
                                  color: c.dangerSoft,
                                  borderRadius: BorderRadius.circular(Sp.rCard),
                                  border: Border.all(color: c.danger.withValues(alpha: 0.28)),
                                ),
                                child: Row(children: [
                                  Container(
                                    width: 36,
                                    height: 36,
                                    decoration: BoxDecoration(
                                      color: c.danger.withValues(alpha: 0.14),
                                      borderRadius: BorderRadius.circular(9),
                                    ),
                                    child: Icon(LucideIcons.clockAlert, size: 19, color: c.danger),
                                  ),
                                  const SizedBox(width: 11),
                                  Expanded(
                                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                      Text(
                                        '${urgentEta.length} lô hàng cần chú ý ETA (≤${b.warnDays} ngày)',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: ctx.tt.titleSmall?.copyWith(color: c.danger),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        urgentEta
                                            .take(2)
                                            .map((s) =>
                                                '${safeStr(s['shipmentCode'])} (${getEtaStatus(s, warnDays: b.warnDays)?.label ?? ''})')
                                            .join(' · '),
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: ctx.tt.bodySmall?.copyWith(color: c.textSub),
                                      ),
                                    ]),
                                  ),
                                  const SizedBox(width: 8),
                                  Icon(LucideIcons.chevronRight, size: 17, color: c.danger),
                                ]),
                              ),
                            ),
                            const SizedBox(height: 12),
                          ],

                          // Complete Quick Module Grid (3 cols phone / 6 cols tablet)
                          if (actions.isNotEmpty)
                            XCard(
                              padding: const EdgeInsets.fromLTRB(10, 12, 10, 10),
                              child: _QuickActionGrid(items: actions),
                            ),

                          // Voyage stage breakdown
                          if (open.isNotEmpty)
                            XSection(
                              title: 'Hải trình các lô đang mở (${open.length})',
                              trailing: TextButton(
                                onPressed: () => ref.read(shellTabProvider.notifier).state = ShellTab.shipments,
                                child: const Text('Danh sách'),
                              ),
                              child: Padding(
                                padding: const EdgeInsets.all(14),
                                child: Column(children: [
                                  for (var i = 0; i < 5; i++) ...[
                                    if (i > 0) const SizedBox(height: 11),
                                    Row(children: [
                                      SizedBox(
                                        width: 86,
                                        child: Text(
                                          kVoyageStages[i],
                                          maxLines: 1,
                                          overflow: TextOverflow.ellipsis,
                                          style: ctx.tt.bodySmall?.copyWith(color: c.textSub, fontWeight: FontWeight.w500),
                                        ),
                                      ),
                                      Expanded(
                                        child: TweenAnimationBuilder<double>(
                                          tween: Tween(begin: 0, end: open.isEmpty ? 0 : stageCounts[i] / open.length),
                                          duration: Duration(milliseconds: 320 + i * 50),
                                          curve: Curves.easeOutCubic,
                                          builder: (_, val, _) => ClipRRect(
                                            borderRadius: BorderRadius.circular(4),
                                            child: LinearProgressIndicator(
                                              value: val,
                                              minHeight: 7,
                                              backgroundColor: c.subtle,
                                              valueColor: AlwaysStoppedAnimation(
                                                i == 3 ? c.warn : (i == 4 ? c.export : c.primary),
                                              ),
                                            ),
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 10),
                                      SizedBox(
                                        width: 28,
                                        child: Text(
                                          '${stageCounts[i]}',
                                          textAlign: TextAlign.right,
                                          style: AppTheme.num(
                                            size: 13,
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

                          // Interactive Monthly Trade Chart (currency-accurate with tooltips)
                          if (active.isNotEmpty || d.isNotEmpty)
                            _MonthlyChartCard(
                              shipments: active,
                              dashFallback: d,
                              currency: activeCurr,
                              showCurrencySwitch: hasUsd && hasVnd,
                              onCurrencyChanged: (cur) => setState(() => _chartCurrency = cur),
                            ),

                          // Recent shipments
                          if (auth.can(Mod.shipments))
                            XSection(
                              title: 'Lô hàng gần đây',
                              trailing: TextButton(
                                onPressed: () => ref.read(shellTabProvider.notifier).state = ShellTab.shipments,
                                child: const Text('Xem tất cả'),
                              ),
                              boxed: false,
                              child: b.allShipments.isEmpty
                                  ? const XCard(child: XEmpty(icon: LucideIcons.ship, title: 'Chưa có lô hàng nào'))
                                  : Column(children: [
                                      for (final s in b.allShipments.take(6))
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

class _TradeSummaryPanel extends StatelessWidget {
  final double impUsd, expUsd, impVnd, expVnd;
  final int impCount, expCount, pendingCount, productsCount, partnersCount;
  final String selectedCurrency;
  final bool showCurrencySwitch;
  final ValueChanged<String> onCurrencyChanged;
  final VoidCallback onTapShipments;
  final VoidCallback onTapGoods;

  const _TradeSummaryPanel({
    required this.impUsd,
    required this.expUsd,
    required this.impVnd,
    required this.expVnd,
    required this.impCount,
    required this.expCount,
    required this.pendingCount,
    required this.productsCount,
    required this.partnersCount,
    required this.selectedCurrency,
    required this.showCurrencySwitch,
    required this.onCurrencyChanged,
    required this.onTapShipments,
    required this.onTapGoods,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final isVnd = selectedCurrency == 'VND';
    final imp = isVnd ? impVnd : impUsd;
    final exp = isVnd ? expVnd : expUsd;
    final total = imp + exp;

    return Container(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: BorderRadius.circular(Sp.rCard + 2),
        border: Border.all(color: c.border),
        boxShadow: [BoxShadow(color: Colors.black.withValues(alpha: 0.14), blurRadius: 14, offset: const Offset(0, 4))],
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 13, 14, 10),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Flexible(
                    child: Text(
                      'Tổng kim ngạch ($selectedCurrency)',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: context.tt.bodySmall?.copyWith(color: c.muted, fontWeight: FontWeight.w500),
                    ),
                  ),
                  if (showCurrencySwitch) ...[
                    const SizedBox(width: 8),
                    _CurrencyTogglePill(selected: selectedCurrency, onChanged: onCurrencyChanged),
                  ],
                ]),
                const SizedBox(height: 4),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: Alignment.centerLeft,
                  child: Text(
                    fmtCompactMoney(total, selectedCurrency),
                    style: AppTheme.num(size: 24, weight: FontWeight.w800, color: c.text),
                  ),
                ),
              ]),
            ),
            const SizedBox(width: 8),
            PressScale(
              onTap: onTapShipments,
              child: StatusChip(
                '$pendingCount lô mở',
                tone: pendingCount > 0 ? Tone.warn : Tone.export,
                icon: LucideIcons.ship,
              ),
            ),
          ]),
        ),
        Divider(height: 1, color: c.border),
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 10, 12, 10),
          child: Row(children: [
            Expanded(
              child: _SubMetric(
                icon: LucideIcons.arrowDownLeft,
                color: c.import,
                bg: c.importSoft,
                label: 'Nhập khẩu ($impCount)',
                value: fmtCompactMoney(imp, selectedCurrency),
                onTap: onTapShipments,
              ),
            ),
            Container(width: 1, height: 34, color: c.border, margin: const EdgeInsets.symmetric(horizontal: 10)),
            Expanded(
              child: _SubMetric(
                icon: LucideIcons.arrowUpRight,
                color: c.export,
                bg: c.exportSoft,
                label: 'Xuất khẩu ($expCount)',
                value: fmtCompactMoney(exp, selectedCurrency),
                onTap: onTapShipments,
              ),
            ),
          ]),
        ),
        Container(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
          decoration: BoxDecoration(
            color: c.subtle,
            borderRadius: const BorderRadius.vertical(bottom: Radius.circular(Sp.rCard + 1)),
            border: Border(top: BorderSide(color: c.border)),
          ),
          child: InkWell(
            onTap: onTapGoods,
            child: Row(children: [
              Icon(LucideIcons.package, size: 14, color: c.muted),
              const SizedBox(width: 5),
              Flexible(
                child: Text(
                  '$productsCount sản phẩm sợi · $partnersCount đối tác',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.tt.bodySmall?.copyWith(color: c.textSub, fontWeight: FontWeight.w600, fontSize: 12),
                ),
              ),
              const SizedBox(width: 6),
              Icon(LucideIcons.chevronRight, size: 15, color: c.muted),
            ]),
          ),
        ),
      ]),
    );
  }
}

class _CurrencyTogglePill extends StatelessWidget {
  final String selected;
  final ValueChanged<String> onChanged;
  const _CurrencyTogglePill({required this.selected, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    Widget opt(String cur) {
      final active = selected == cur;
      return GestureDetector(
        onTap: () => onChanged(cur),
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
          decoration: BoxDecoration(
            color: active ? c.primary : Colors.transparent,
            borderRadius: BorderRadius.circular(5),
          ),
          child: Text(
            cur,
            style: TextStyle(
              fontSize: 10.5,
              fontWeight: FontWeight.w700,
              color: active ? c.onPrimary : c.muted,
            ),
          ),
        ),
      );
    }

    return Container(
      padding: const EdgeInsets.all(2),
      decoration: BoxDecoration(
        color: c.subtle,
        borderRadius: BorderRadius.circular(7),
        border: Border.all(color: c.border, width: 0.7),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [opt('USD'), opt('VND')]),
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
      borderRadius: BorderRadius.circular(8),
      child: Row(children: [
        Container(
          width: 32,
          height: 32,
          decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(8)),
          child: Icon(icon, size: 16, color: color),
        ),
        const SizedBox(width: 9),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: context.tt.bodySmall?.copyWith(color: context.c.muted, fontSize: 11.5)),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(value, style: AppTheme.num(size: 15.5, weight: FontWeight.w700, color: color)),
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
    return LayoutBuilder(builder: (ctx, box) {
      final cols = box.maxWidth >= 540 ? items.length.clamp(3, 6) : 3;
      final rows = <Widget>[];
      for (var i = 0; i < items.length; i += cols) {
        if (i > 0) rows.add(const SizedBox(height: 10));
        rows.add(Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            for (var j = 0; j < cols; j++)
              Expanded(
                child: i + j < items.length
                    ? _QuickTileItem(item: items[i + j])
                    : const SizedBox.shrink(),
              ),
          ],
        ));
      }
      return Column(children: rows);
    });
  }
}

class _QuickTileItem extends StatelessWidget {
  final _QuickTileData item;
  const _QuickTileItem({required this.item});

  @override
  Widget build(BuildContext context) {
    return PressScale(
      onTap: item.onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 2),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: item.bg,
              borderRadius: BorderRadius.circular(12),
              border: Border.all(color: item.color.withValues(alpha: 0.16), width: 0.8),
            ),
            child: Icon(item.icon, size: 20, color: item.color),
          ),
          const SizedBox(height: 6),
          Text(
            item.label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.center,
            style: context.tt.bodySmall?.copyWith(fontSize: 11.5, fontWeight: FontWeight.w600, color: context.c.text),
          ),
        ]),
      ),
    );
  }
}

class _MonthlyChartCard extends StatelessWidget {
  final List<Map<String, dynamic>> shipments;
  final Map<String, dynamic> dashFallback;
  final String currency;
  final bool showCurrencySwitch;
  final ValueChanged<String> onCurrencyChanged;

  const _MonthlyChartCard({
    required this.shipments,
    required this.dashFallback,
    required this.currency,
    required this.showCurrencySwitch,
    required this.onCurrencyChanged,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final year = DateTime.now().year;
    final imp = List<double>.filled(12, 0);
    final exp = List<double>.filled(12, 0);

    if (shipments.isNotEmpty) {
      for (final s in shipments) {
        final cur = safeStr(s['currency'], 'USD').toUpperCase();
        final matchesCur = currency == 'VND' ? (cur == 'VND' || cur == 'VNĐ') : (cur != 'VND' && cur != 'VNĐ');
        if (!matchesCur) continue;
        final dt = parseDate(s['expectedDate']) ?? parseDate(s['createdAt']);
        if (dt == null || dt.year != year) continue;
        final m = dt.month - 1;
        if (isImport(s['type'])) {
          imp[m] += safeNum(s['totalValue']);
        } else {
          exp[m] += safeNum(s['totalValue']);
        }
      }
    } else {
      for (final m in listOf(dashFallback['monthlyImportValues'])) {
        final idx = safeInt(m['month']) - 1;
        if (idx >= 0 && idx < 12) imp[idx] = safeNum(m['value']);
      }
      for (final m in listOf(dashFallback['monthlyExportValues'])) {
        final idx = safeInt(m['month']) - 1;
        if (idx >= 0 && idx < 12) exp[idx] = safeNum(m['value']);
      }
    }

    final maxY = [...imp, ...exp].fold(0.0, (a, b) => b > a ? b : a);
    if (maxY <= 0) return const SizedBox.shrink();

    return XSection(
      title: 'Kim ngạch theo tháng ($year · $currency)',
      trailing: showCurrencySwitch ? _CurrencyTogglePill(selected: currency, onChanged: onCurrencyChanged) : null,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(12, 14, 14, 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Container(width: 10, height: 10, decoration: BoxDecoration(color: c.import, borderRadius: BorderRadius.circular(3))),
            const SizedBox(width: 6),
            Text('Nhập khẩu', style: context.tt.bodySmall?.copyWith(color: c.textSub, fontWeight: FontWeight.w500)),
            const SizedBox(width: 16),
            Container(width: 10, height: 10, decoration: BoxDecoration(color: c.export, borderRadius: BorderRadius.circular(3))),
            const SizedBox(width: 6),
            Text('Xuất khẩu', style: context.tt.bodySmall?.copyWith(color: c.textSub, fontWeight: FontWeight.w500)),
            const Spacer(),
            Text('Chạm cột để xem', style: context.tt.labelSmall?.copyWith(color: c.muted, fontSize: 10.5)),
          ]),
          const SizedBox(height: 16),
          SizedBox(
            height: 196,
            child: BarChart(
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
                        'T${group.x + 1} · $dir\n${fmtCompactMoney(rod.toY, currency)}',
                        const TextStyle(color: Colors.white, fontSize: 11.5, fontWeight: FontWeight.w600),
                      );
                    },
                  ),
                ),
                gridData: FlGridData(
                  show: true,
                  drawVerticalLine: false,
                  getDrawingHorizontalLine: (_) => FlLine(color: c.border, strokeWidth: 0.8),
                ),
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
                        child: Text(
                          fmtCompactMoney(v, currency),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(fontSize: 10, color: c.muted),
                        ),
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
                      BarChartRodData(toY: imp[i], color: c.import, width: 6, borderRadius: BorderRadius.circular(2.5)),
                      BarChartRodData(toY: exp[i], color: c.export, width: 6, borderRadius: BorderRadius.circular(2.5)),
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

class _DashboardSkeleton extends StatelessWidget {
  final double topPad;
  const _DashboardSkeleton({required this.topPad});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return ListView(
      physics: const NeverScrollableScrollPhysics(),
      padding: EdgeInsets.zero,
      children: [
        Container(
          height: topPad + 210,
          decoration: BoxDecoration(
            gradient: LinearGradient(colors: [c.heroStart, c.heroEnd]),
          ),
        ),
        const XLoadingList(count: 4, shrinkWrap: true),
      ],
    );
  }
}
