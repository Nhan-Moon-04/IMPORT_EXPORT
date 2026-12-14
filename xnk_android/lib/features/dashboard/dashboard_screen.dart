import 'dart:ui';
import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:shimmer/shimmer.dart';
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
  final ScrollController _scroll = ScrollController();
  final ValueNotifier<double> _pinnedOpacity = ValueNotifier<double>(0);
  int _reloadKey = 0;
  String _chartCurrency = 'USD'; // USD | VND

  @override
  void initState() {
    super.initState();
    _scroll.addListener(_onScroll);
  }

  void _onScroll() {
    if (!_scroll.hasClients) return;
    final t = ((_scroll.offset - 96) / 64).clamp(0.0, 1.0);
    if ((t - _pinnedOpacity.value).abs() > 0.015) {
      _pinnedOpacity.value = t;
    }
  }

  @override
  void dispose() {
    _scroll.removeListener(_onScroll);
    _scroll.dispose();
    _pinnedOpacity.dispose();
    super.dispose();
  }

  String _greeting() {
    final h = DateTime.now().hour;
    if (h < 12) return 'Chào buổi sáng';
    if (h < 18) return 'Chào buổi chiều';
    return 'Chào buổi tối';
  }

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
    final hideAmounts = ref.watch(appearanceProvider.select((s) => s.hideAmounts));
    final c = context.c;
    final dark = context.isDark;
    final todayStr = DateFormat('EEE, dd/MM/yyyy', 'vi_VN').format(DateTime.now());
    final topPad = MediaQuery.paddingOf(context).top;

    return ValueListenableBuilder<double>(
      valueListenable: _pinnedOpacity,
      builder: (context, pinnedT, child) {
        final useDarkStatusIcons = !dark && pinnedT > 0.55;
        return AnnotatedRegion<SystemUiOverlayStyle>(
          value: (useDarkStatusIcons ? SystemUiOverlayStyle.dark : SystemUiOverlayStyle.light)
              .copyWith(statusBarColor: Colors.transparent),
          child: child!,
        );
      },
      child: Scaffold(
        backgroundColor: c.canvas,
        body: Stack(
          children: [
            AsyncView<_DashBundle>(
              key: ValueKey(_reloadKey),
              load: _load,
              loading: _DashboardSkeleton(topPad: topPad),
              builder: (ctx, b, reload) {
                final d = b.dash;
                final open = b.openShipments;
                final active = b.activeNonCancelled;
                final urgentEta = open.where((s) => getEtaStatus(s, warnDays: b.warnDays)?.urgent == true).toList();

                // Currency-separated aggregation (mirrors Web dashboard.js)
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
                      color: const Color(0xFF0D9488),
                      bg: dark ? const Color(0xFF0D2D2B) : const Color(0xFFE6F7F5),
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
                  onRefresh: reload,
                  color: c.primary,
                  backgroundColor: c.surface,
                  edgeOffset: topPad + 8,
                  displacement: 28,
                  child: CustomScrollView(
                    controller: _scroll,
                    physics: const ClampingScrollPhysics(parent: AlwaysScrollableScrollPhysics()),
                    slivers: [
                      // ── 1. Curved Brand/Photo Header Backdrop + Floating Hero Trade Card ──
                      SliverToBoxAdapter(
                        child: Stack(
                          clipBehavior: Clip.none,
                          children: [
                            AppHeaderBackdrop(
                              height: topPad + 168,
                              borderRadius: const BorderRadius.vertical(bottom: Radius.circular(28)),
                            ),
                            Padding(
                              padding: EdgeInsets.fromLTRB(16, topPad + 10, 16, 0),
                              child: XConstrainedBody(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.stretch,
                                  children: [
                                    // Greeting row (clean circular avatar + white text + translucent action buttons)
                                    Row(children: [
                                      PressScale(
                                        onTap: () => pushPage(ctx, const ProfileScreen()),
                                        child: Container(
                                          width: 44,
                                          height: 44,
                                          alignment: Alignment.center,
                                          decoration: BoxDecoration(
                                            shape: BoxShape.circle,
                                            color: Colors.white.withValues(alpha: 0.20),
                                            border: Border.all(
                                              color: Colors.white.withValues(alpha: 0.55),
                                              width: 1.6,
                                            ),
                                          ),
                                          child: Text(
                                            auth.initials,
                                            style: const TextStyle(
                                              color: Colors.white,
                                              fontWeight: FontWeight.w800,
                                              fontSize: 15,
                                            ),
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 12),
                                      Expanded(
                                        child: Column(
                                          crossAxisAlignment: CrossAxisAlignment.start,
                                          children: [
                                            Text(
                                              '${_greeting()} · $todayStr',
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: TextStyle(
                                                fontSize: 11.5,
                                                color: Colors.white.withValues(alpha: 0.84),
                                                fontWeight: FontWeight.w500,
                                              ),
                                            ),
                                            const SizedBox(height: 1),
                                            Text(
                                              auth.fullName,
                                              maxLines: 1,
                                              overflow: TextOverflow.ellipsis,
                                              style: const TextStyle(
                                                fontSize: 17.5,
                                                fontWeight: FontWeight.w800,
                                                color: Colors.white,
                                                letterSpacing: -0.3,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      const SizedBox(width: 6),
                                      const ShellActions(onDark: true),
                                    ]),

                                    if (d.isNotEmpty || active.isNotEmpty) ...[
                                      const SizedBox(height: 14),
                                      _TradeSummaryPanel(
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
                                        hideAmounts: hideAmounts,
                                        onToggleHide: () => ref.read(appearanceProvider.notifier).toggleHideAmounts(),
                                        onCurrencyChanged: (cur) => setState(() => _chartCurrency = cur),
                                        onTapShipments: () => ref.read(shellTabProvider.notifier).state = ShellTab.shipments,
                                        onTapGoods: () => ref.read(shellTabProvider.notifier).state = ShellTab.goods,
                                      ),
                                    ],
                                  ],
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),

                      // ── 2. Main Content Modules ──
                      SliverToBoxAdapter(
                        child: XConstrainedBody(
                          child: Padding(
                            padding: const EdgeInsets.fromLTRB(16, 14, 16, 114),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [
                                if (b.announcements.isNotEmpty) ...[
                                  Builder(builder: (bCtx) {
                                    final readIds = ref.watch(readAnnouncementsProvider);
                                    final unread = b.announcements.where((a) {
                                      final id = safeStr(a['id']);
                                      final pinned = a['isPinned'] == true;
                                      return pinned || id.isEmpty || !readIds.contains(id);
                                    }).toList();
                                    if (unread.isEmpty) return const SizedBox.shrink();
                                    final first = unread.first;
                                    final firstId = safeStr(first['id']);
                                    final isPinned = first['isPinned'] == true;
                                    return Padding(
                                      padding: const EdgeInsets.only(bottom: 12),
                                      child: PressScale(
                                        onTap: () => pushPage(ctx, const AnnouncementsScreen()),
                                        child: XBanner(
                                          tone: safeStr(first['severity']).toLowerCase() == 'urgent'
                                              ? Tone.danger
                                              : Tone.primary,
                                          title: safeStr(first['title'], 'Thông báo hệ thống'),
                                          message: safeStr(first['message']),
                                          action: Row(
                                            mainAxisSize: MainAxisSize.min,
                                            children: [
                                              if (unread.length > 1)
                                                Padding(
                                                  padding: const EdgeInsets.only(right: 4),
                                                  child: Text(
                                                    '+${unread.length - 1}',
                                                    style: ctx.tt.labelMedium?.copyWith(color: c.primary, fontWeight: FontWeight.w700),
                                                  ),
                                                ),
                                              if (!isPinned && firstId.isNotEmpty)
                                                IconButton(
                                                  tooltip: 'Đánh dấu đã đọc',
                                                  visualDensity: VisualDensity.compact,
                                                  padding: EdgeInsets.zero,
                                                  constraints: const BoxConstraints(minWidth: 28, minHeight: 28),
                                                  icon: Icon(LucideIcons.check, size: 17, color: c.primary),
                                                  onPressed: () {
                                                    ref.read(readAnnouncementsProvider.notifier).markRead(firstId);
                                                  },
                                                )
                                              else
                                                Icon(LucideIcons.chevronRight, size: 17, color: c.primary),
                                            ],
                                          ),
                                        ),
                                      ),
                                    );
                                  }),
                                ],

                                // Urgent ETA alert pill card
                                if (urgentEta.isNotEmpty) ...[
                                  PressScale(
                                    onTap: () => pushPage(ctx, const NotificationsScreen()),
                                    child: Container(
                                      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
                                      decoration: BoxDecoration(
                                        color: c.dangerSoft,
                                        borderRadius: BorderRadius.circular(18),
                                        border: Border.all(color: c.danger.withValues(alpha: 0.22), width: 0.9),
                                      ),
                                      child: Row(children: [
                                        Container(
                                          width: 38,
                                          height: 38,
                                          decoration: BoxDecoration(
                                            color: c.danger.withValues(alpha: 0.14),
                                            borderRadius: BorderRadius.circular(12),
                                          ),
                                          child: Icon(LucideIcons.clockAlert, size: 19, color: c.danger),
                                        ),
                                        const SizedBox(width: 12),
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

                                // Bento Quick Actions
                                if (actions.isNotEmpty)
                                  XCard(
                                    padding: const EdgeInsets.fromLTRB(10, 14, 10, 12),
                                    child: _QuickActionGrid(items: actions),
                                  ),

                                // Voyage Pipeline
                                if (open.isNotEmpty)
                                  XSection(
                                    title: 'Hải trình các lô đang mở (${open.length})',
                                    trailing: TextButton(
                                      onPressed: () => ref.read(shellTabProvider.notifier).state = ShellTab.shipments,
                                      child: const Text('Danh sách'),
                                    ),
                                    child: Padding(
                                      padding: const EdgeInsets.all(16),
                                      child: Column(children: [
                                        for (var i = 0; i < 5; i++) ...[
                                          if (i > 0) const SizedBox(height: 12),
                                          Row(children: [
                                            SizedBox(
                                              width: 88,
                                              child: Text(
                                                kVoyageStages[i],
                                                maxLines: 1,
                                                overflow: TextOverflow.ellipsis,
                                                style: ctx.tt.bodySmall?.copyWith(
                                                  color: c.textSub,
                                                  fontWeight: FontWeight.w600,
                                                ),
                                              ),
                                            ),
                                            Expanded(
                                              child: TweenAnimationBuilder<double>(
                                                tween: Tween(begin: 0, end: open.isEmpty ? 0 : stageCounts[i] / open.length),
                                                duration: Duration(milliseconds: 340 + i * 50),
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
                                            const SizedBox(width: 12),
                                            SizedBox(
                                              width: 26,
                                              child: Text(
                                                '${stageCounts[i]}',
                                                textAlign: TextAlign.right,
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

                                // Monthly Trade Chart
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
                                                padding: const EdgeInsets.only(bottom: 12),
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
                      ),
                    ],
                  ),
                );
              },
            ),

            // ── 3. Smooth Scroll-Aware Frosted Top Bar (eliminates status bar text overlap!) ──
            Positioned(
              top: 0,
              left: 0,
              right: 0,
              child: ValueListenableBuilder<double>(
                valueListenable: _pinnedOpacity,
                builder: (ctx, t, _) {
                  if (t <= 0.01) return const SizedBox.shrink();
                  return IgnorePointer(
                    ignoring: t < 0.5,
                    child: Opacity(
                      opacity: t,
                      child: ClipRect(
                        child: BackdropFilter(
                          filter: ImageFilter.blur(sigmaX: 16, sigmaY: 16),
                          child: Container(
                            padding: EdgeInsets.fromLTRB(16, topPad + 8, 4, 8),
                            decoration: BoxDecoration(
                              color: c.surface.withValues(alpha: dark ? 0.88 : 0.92),
                              border: Border(bottom: BorderSide(color: c.border.withValues(alpha: 0.7), width: 0.7)),
                            ),
                            child: Row(children: [
                              Container(
                                width: 30,
                                height: 30,
                                decoration: BoxDecoration(
                                  gradient: LinearGradient(colors: c.primaryGradient),
                                  borderRadius: BorderRadius.circular(9),
                                ),
                                child: Icon(LucideIcons.ship, size: 15, color: c.onPrimary),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Text(
                                  'IMEX N',
                                  style: ctx.tt.titleMedium?.copyWith(fontWeight: FontWeight.w800),
                                ),
                              ),
                              const ShellActions(onDark: false),
                            ]),
                          ),
                        ),
                      ),
                    ),
                  );
                },
              ),
            ),
          ],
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
  final bool hideAmounts;
  final VoidCallback onToggleHide;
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
    required this.hideAmounts,
    required this.onToggleHide,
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
        borderRadius: BorderRadius.circular(22),
        border: Border.all(color: c.border.withValues(alpha: 0.75), width: 0.8),
        boxShadow: [
          BoxShadow(
            color: c.primaryDark.withValues(alpha: context.isDark ? 0.30 : 0.12),
            blurRadius: 22,
            offset: const Offset(0, 8),
          ),
        ],
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 15, 14, 12),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Container(
                padding: const EdgeInsets.all(6),
                decoration: BoxDecoration(color: c.primarySoft, borderRadius: BorderRadius.circular(9)),
                child: Icon(LucideIcons.briefcaseBusiness, size: 15, color: c.primary),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: Text(
                  'Tổng kim ngạch ($selectedCurrency)',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.tt.bodySmall?.copyWith(color: c.textSub, fontWeight: FontWeight.w600),
                ),
              ),
              if (showCurrencySwitch) ...[
                _CurrencyTogglePill(selected: selectedCurrency, onChanged: onCurrencyChanged),
                const SizedBox(width: 6),
              ],
              PressScale(
                onTap: onToggleHide,
                child: Container(
                  padding: const EdgeInsets.all(7),
                  decoration: BoxDecoration(color: c.subtle, borderRadius: BorderRadius.circular(10)),
                  child: Icon(
                    hideAmounts ? LucideIcons.eyeOff : LucideIcons.eye,
                    size: 16,
                    color: c.textSub,
                  ),
                ),
              ),
            ]),
            const SizedBox(height: 10),
            Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
              Expanded(
                child: AnimatedSwitcher(
                  duration: const Duration(milliseconds: 180),
                  child: Align(
                    key: ValueKey('$hideAmounts|$selectedCurrency|$total'),
                    alignment: Alignment.centerLeft,
                    child: FittedBox(
                      fit: BoxFit.scaleDown,
                      alignment: Alignment.centerLeft,
                      child: Text(
                        hideAmounts ? '••••••••' : fmtCompactMoney(total, selectedCurrency),
                        style: AppTheme.num(
                          size: 26,
                          weight: FontWeight.w800,
                          color: c.text,
                          letterSpacing: hideAmounts ? 2.5 : -0.6,
                        ),
                      ),
                    ),
                  ),
                ),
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
          ]),
        ),

        // Twin Import / Export soft recessed cards
        Padding(
          padding: const EdgeInsets.fromLTRB(12, 0, 12, 12),
          child: Row(children: [
            Expanded(
              child: _SubMetric(
                icon: LucideIcons.arrowDownLeft,
                color: c.import,
                bg: c.importSoft,
                label: 'Nhập khẩu ($impCount)',
                value: hideAmounts ? '••••••' : fmtCompactMoney(imp, selectedCurrency),
                onTap: onTapShipments,
              ),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: _SubMetric(
                icon: LucideIcons.arrowUpRight,
                color: c.export,
                bg: c.exportSoft,
                label: 'Xuất khẩu ($expCount)',
                value: hideAmounts ? '••••••' : fmtCompactMoney(exp, selectedCurrency),
                onTap: onTapShipments,
              ),
            ),
          ]),
        ),

        // Compact footer link strip
        InkWell(
          onTap: onTapGoods,
          borderRadius: const BorderRadius.vertical(bottom: Radius.circular(21)),
          child: Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
            decoration: BoxDecoration(
              color: c.subtle.withValues(alpha: context.isDark ? 0.65 : 0.75),
              borderRadius: const BorderRadius.vertical(bottom: Radius.circular(21)),
            ),
            child: Row(children: [
              Icon(LucideIcons.package, size: 14, color: c.primary),
              const SizedBox(width: 7),
              Expanded(
                child: Text(
                  '$productsCount sản phẩm sợi · $partnersCount đối tác',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: context.tt.bodySmall?.copyWith(color: c.textSub, fontWeight: FontWeight.w600, fontSize: 12),
                ),
              ),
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
        onTap: () {
          HapticFeedback.selectionClick();
          onChanged(cur);
        },
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3.5),
          decoration: BoxDecoration(
            color: active ? c.primary : Colors.transparent,
            borderRadius: BorderRadius.circular(Sp.rPill),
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
      padding: const EdgeInsets.all(2.5),
      decoration: BoxDecoration(
        color: c.subtle,
        borderRadius: BorderRadius.circular(Sp.rPill),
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
    final c = context.c;
    return PressScale(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 10),
        decoration: BoxDecoration(
          color: c.subtle.withValues(alpha: context.isDark ? 0.55 : 0.65),
          borderRadius: BorderRadius.circular(14),
        ),
        child: Row(children: [
          Container(
            width: 32,
            height: 32,
            decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(10)),
            child: Icon(icon, size: 16, color: color),
          ),
          const SizedBox(width: 9),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: context.tt.bodySmall?.copyWith(color: c.muted, fontSize: 11),
              ),
              const SizedBox(height: 1),
              FittedBox(
                fit: BoxFit.scaleDown,
                alignment: Alignment.centerLeft,
                child: Text(value, style: AppTheme.num(size: 15, weight: FontWeight.w700, color: color)),
              ),
            ]),
          ),
        ]),
      ),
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
        if (i > 0) rows.add(const SizedBox(height: 14));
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
        padding: const EdgeInsets.symmetric(horizontal: 4),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(
              color: item.bg,
              borderRadius: BorderRadius.circular(16),
            ),
            child: Icon(item.icon, size: 22, color: item.color),
          ),
          const SizedBox(height: 7),
          Text(
            item.label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            textAlign: TextAlign.center,
            style: context.tt.bodySmall?.copyWith(fontSize: 12, fontWeight: FontWeight.w600, color: context.c.text),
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
        padding: const EdgeInsets.fromLTRB(14, 16, 14, 14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Row(children: [
            Container(width: 10, height: 10, decoration: BoxDecoration(color: c.import, borderRadius: BorderRadius.circular(4))),
            const SizedBox(width: 6),
            Text('Nhập khẩu', style: context.tt.bodySmall?.copyWith(color: c.textSub, fontWeight: FontWeight.w600)),
            const SizedBox(width: 16),
            Container(width: 10, height: 10, decoration: BoxDecoration(color: c.export, borderRadius: BorderRadius.circular(4))),
            const SizedBox(width: 6),
            Text('Xuất khẩu', style: context.tt.bodySmall?.copyWith(color: c.textSub, fontWeight: FontWeight.w600)),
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
                    getTooltipColor: (_) => const Color(0xFF151C2C),
                    tooltipRoundedRadius: 10,
                    tooltipPadding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                    getTooltipItem: (group, _, rod, rodIdx) {
                      final dir = rodIdx == 0 ? 'Nhập' : 'Xuất';
                      return BarTooltipItem(
                        'T${group.x + 1} · $dir\n${fmtCompactMoney(rod.toY, currency)}',
                        const TextStyle(color: Colors.white, fontSize: 11.5, fontWeight: FontWeight.w700),
                      );
                    },
                  ),
                ),
                gridData: FlGridData(
                  show: true,
                  drawVerticalLine: false,
                  getDrawingHorizontalLine: (_) => FlLine(color: c.border, strokeWidth: 0.7),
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
                    BarChartGroupData(x: i, barsSpace: 2.5, barRods: [
                      BarChartRodData(
                        toY: imp[i],
                        color: c.import,
                        width: 6.5,
                        borderRadius: const BorderRadius.vertical(top: Radius.circular(4)),
                      ),
                      BarChartRodData(
                        toY: exp[i],
                        color: c.export,
                        width: 6.5,
                        borderRadius: const BorderRadius.vertical(top: Radius.circular(4)),
                      ),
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
    final dark = context.isDark;
    final base = dark ? const Color(0xFF21283D) : const Color(0xFFE7ECF4);
    final hi = dark ? const Color(0xFF313B58) : const Color(0xFFF6F8FC);

    return ListView(
      physics: const NeverScrollableScrollPhysics(),
      padding: EdgeInsets.zero,
      children: [
        Stack(
          clipBehavior: Clip.none,
          children: [
            AppHeaderBackdrop(
              height: topPad + 168,
              borderRadius: const BorderRadius.vertical(bottom: Radius.circular(28)),
            ),
            Padding(
              padding: EdgeInsets.fromLTRB(16, topPad + 68, 16, 0),
              child: XCard(
                padding: const EdgeInsets.all(18),
                child: Shimmer.fromColors(
                  baseColor: base,
                  highlightColor: hi,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Container(width: 130, height: 14, decoration: BoxDecoration(color: base, borderRadius: BorderRadius.circular(6))),
                    const SizedBox(height: 12),
                    Container(width: 170, height: 28, decoration: BoxDecoration(color: base, borderRadius: BorderRadius.circular(8))),
                    const SizedBox(height: 16),
                    Row(children: [
                      Expanded(child: Container(height: 48, decoration: BoxDecoration(color: base, borderRadius: BorderRadius.circular(12)))),
                      const SizedBox(width: 10),
                      Expanded(child: Container(height: 48, decoration: BoxDecoration(color: base, borderRadius: BorderRadius.circular(12)))),
                    ]),
                  ]),
                ),
              ),
            ),
          ],
        ),
        const XLoadingList(count: 3, shrinkWrap: true),
      ],
    );
  }
}
