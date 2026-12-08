import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../dashboard/dashboard_screen.dart';
import '../documents/documents_hub_screen.dart';
import '../goods/goods_hub_screen.dart';
import '../notifications/alerts_provider.dart';
import '../notifications/notifications_screen.dart';
import '../search/global_search_screen.dart';
import '../settings/menu_screen.dart';
import '../shipments/shipments_screen.dart';

/// Tab ids so screens can jump between tabs:
/// `ref.read(shellTabProvider.notifier).state = ShellTab.shipments`.
enum ShellTab { dashboard, shipments, documents, goods, menu }

final shellTabProvider = StateProvider<ShellTab>((ref) => ShellTab.dashboard);

class _TabDef {
  final ShellTab id;
  final String label;
  final IconData icon;
  final Widget Function() build;
  const _TabDef(this.id, this.label, this.icon, this.build);
}

class AppShell extends ConsumerStatefulWidget {
  const AppShell({super.key});

  @override
  ConsumerState<AppShell> createState() => _AppShellState();
}

class _AppShellState extends ConsumerState<AppShell> with SingleTickerProviderStateMixin {
  final Set<ShellTab> _mounted = {ShellTab.dashboard};
  late final AnimationController _tabAnim = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 180),
    value: 1.0,
  );
  late final Animation<double> _fade = Tween<double>(begin: 0.90, end: 1.0).animate(
    CurvedAnimation(parent: _tabAnim, curve: Curves.easeOutCubic),
  );

  @override
  void dispose() {
    _tabAnim.dispose();
    super.dispose();
  }

  List<_TabDef> _tabs(AuthState auth) => [
        _TabDef(
          ShellTab.dashboard,
          'Tổng quan',
          LucideIcons.layoutDashboard,
          () => const DashboardScreen(),
        ),
        if (auth.can(Mod.shipments))
          _TabDef(
            ShellTab.shipments,
            'Lô hàng',
            LucideIcons.ship,
            () => const ShipmentsScreen(),
          ),
        if (auth.canAny([Mod.documents, Mod.customs]))
          _TabDef(
            ShellTab.documents,
            'Chứng từ',
            LucideIcons.fileText,
            () => const DocumentsHubScreen(),
          ),
        if (auth.canAny([Mod.products, Mod.pricing]))
          _TabDef(
            ShellTab.goods,
            'Hàng & Giá',
            LucideIcons.package,
            () => const GoodsHubScreen(),
          ),
        _TabDef(
          ShellTab.menu,
          'Thêm',
          LucideIcons.layoutGrid,
          () => const MenuScreen(),
        ),
      ];

  void _selectTab(ShellTab id) {
    if (ref.read(shellTabProvider) == id) return;
    HapticFeedback.selectionClick();
    ref.read(shellTabProvider.notifier).state = id;
  }

  @override
  Widget build(BuildContext context) {
    ref.listen<ShellTab>(shellTabProvider, (prev, next) {
      if (prev != next && !MediaQuery.disableAnimationsOf(context)) {
        _tabAnim.forward(from: 0);
      }
    });
    final auth = ref.watch(authProvider);
    final navStyle = ref.watch(appearanceProvider.select((s) => s.navStyle));
    final tabs = _tabs(auth);
    var current = ref.watch(shellTabProvider);
    if (!tabs.any((t) => t.id == current)) current = ShellTab.dashboard;
    _mounted.add(current);
    final index = tabs.indexWhere((t) => t.id == current);
    final alerts = ref.watch(alertsProvider).valueOrNull;
    final hasShipmentAlert = (alerts?.urgentCount ?? 0) > 0;
    final isTablet = Sp.isTablet(context);

    final content = FadeTransition(
      opacity: _fade,
      child: IndexedStack(
        index: index,
        children: [
          for (final t in tabs)
            KeyedSubtree(
              key: ValueKey(t.id),
              child: _mounted.contains(t.id) ? t.build() : const SizedBox.shrink(),
            ),
        ],
      ),
    );

    final floating = navStyle == AppNavStyle.floating;

    return PopScope(
      canPop: current == ShellTab.dashboard,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _selectTab(ShellTab.dashboard);
      },
      child: isTablet
          ? Scaffold(
              body: Row(children: [
                _AdaptiveNavRail(
                  tabs: tabs,
                  selectedIndex: index,
                  hasShipmentAlert: hasShipmentAlert,
                  onSelect: (i) => _selectTab(tabs[i].id),
                ),
                Expanded(child: content),
              ]),
            )
          : Scaffold(
              extendBody: floating,
              body: content,
              bottomNavigationBar: floating
                  ? _FloatingPillBottomBar(
                      tabs: tabs,
                      selectedIndex: index,
                      hasShipmentAlert: hasShipmentAlert,
                      onSelect: (i) => _selectTab(tabs[i].id),
                    )
                  : _DockedPillBottomBar(
                      tabs: tabs,
                      selectedIndex: index,
                      hasShipmentAlert: hasShipmentAlert,
                      onSelect: (i) => _selectTab(tabs[i].id),
                    ),
            ),
    );
  }
}

/// Clean elevated Tablet NavigationRail synced with dynamic accent theme.
class _AdaptiveNavRail extends StatelessWidget {
  final List<_TabDef> tabs;
  final int selectedIndex;
  final bool hasShipmentAlert;
  final ValueChanged<int> onSelect;

  const _AdaptiveNavRail({
    required this.tabs,
    required this.selectedIndex,
    required this.hasShipmentAlert,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      width: 88,
      decoration: BoxDecoration(
        color: c.surface,
        border: Border(right: BorderSide(color: c.border, width: 0.8)),
        boxShadow: [BoxShadow(color: c.cardShadow, blurRadius: 14, offset: const Offset(2, 0))],
      ),
      child: SafeArea(
        right: false,
        child: Column(children: [
          const SizedBox(height: 14),
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              gradient: LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: c.primaryGradient,
              ),
              borderRadius: BorderRadius.circular(14),
              boxShadow: [
                BoxShadow(color: c.primary.withValues(alpha: 0.28), blurRadius: 10, offset: const Offset(0, 4)),
              ],
            ),
            child: Icon(LucideIcons.ship, size: 21, color: c.onPrimary),
          ),
          const SizedBox(height: 6),
          Text(
            'IMEX N',
            style: AppTheme.num(size: 10.5, weight: FontWeight.w800, color: c.textSub),
          ),
          const SizedBox(height: 18),
          Expanded(
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 10),
              itemCount: tabs.length,
              separatorBuilder: (_, _) => const SizedBox(height: 6),
              itemBuilder: (_, i) {
                final t = tabs[i];
                final active = i == selectedIndex;
                final showDot = t.id == ShellTab.shipments && hasShipmentAlert;
                return Semantics(
                  button: true,
                  selected: active,
                  label: t.label,
                  child: GestureDetector(
                    behavior: HitTestBehavior.opaque,
                    onTap: () => onSelect(i),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 180),
                      curve: Curves.easeOutCubic,
                      padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
                      decoration: BoxDecoration(
                        color: active ? c.primarySoft : Colors.transparent,
                        borderRadius: BorderRadius.circular(15),
                      ),
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        Stack(clipBehavior: Clip.none, children: [
                          Icon(t.icon, size: 21, color: active ? c.primary : c.muted),
                          if (showDot)
                            Positioned(
                              top: -2,
                              right: -4,
                              child: Container(
                                width: 8,
                                height: 8,
                                decoration: BoxDecoration(
                                  color: c.danger,
                                  shape: BoxShape.circle,
                                  border: Border.all(color: c.surface, width: 1.5),
                                ),
                              ),
                            ),
                        ]),
                        const SizedBox(height: 5),
                        Text(
                          t.label,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          textAlign: TextAlign.center,
                          style: TextStyle(
                            fontSize: 10.5,
                            fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                            color: active ? c.primary : c.muted,
                          ),
                        ),
                      ]),
                    ),
                  ),
                );
              },
            ),
          ),
        ]),
      ),
    );
  }
}

/// Floating frosted glass pill bottom bar (default HyperOS/iOS modern style).
class _FloatingPillBottomBar extends StatelessWidget {
  final List<_TabDef> tabs;
  final int selectedIndex;
  final bool hasShipmentAlert;
  final ValueChanged<int> onSelect;

  const _FloatingPillBottomBar({
    required this.tabs,
    required this.selectedIndex,
    required this.hasShipmentAlert,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final dark = context.isDark;
    final bottomInset = MediaQuery.viewPaddingOf(context).bottom;

    return Padding(
      padding: EdgeInsets.fromLTRB(14, 0, 14, bottomInset > 8 ? bottomInset + 6 : 12),
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(26),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: dark ? 0.42 : 0.10),
              blurRadius: 24,
              offset: const Offset(0, 8),
            ),
          ],
        ),
        child: ClipRRect(
          borderRadius: BorderRadius.circular(26),
          child: BackdropFilter(
            filter: ImageFilter.blur(sigmaX: 18, sigmaY: 18),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 6),
              decoration: BoxDecoration(
                color: c.surface.withValues(alpha: dark ? 0.88 : 0.94),
                borderRadius: BorderRadius.circular(26),
                border: Border.all(
                  color: dark ? Colors.white.withValues(alpha: 0.08) : c.border.withValues(alpha: 0.85),
                  width: 0.9,
                ),
              ),
              child: Row(
                children: [
                  for (var i = 0; i < tabs.length; i++)
                    Expanded(
                      child: _PillNavItem(
                        tab: tabs[i],
                        active: i == selectedIndex,
                        showDot: tabs[i].id == ShellTab.shipments && hasShipmentAlert,
                        onTap: () => onSelect(i),
                      ),
                    ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Classic docked full-width pill bottom bar (Expense Manager style).
class _DockedPillBottomBar extends StatelessWidget {
  final List<_TabDef> tabs;
  final int selectedIndex;
  final bool hasShipmentAlert;
  final ValueChanged<int> onSelect;

  const _DockedPillBottomBar({
    required this.tabs,
    required this.selectedIndex,
    required this.hasShipmentAlert,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final bottomInset = MediaQuery.viewPaddingOf(context).bottom;

    return Container(
      decoration: BoxDecoration(
        color: c.surface,
        border: Border(top: BorderSide(color: c.border, width: 0.7)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: context.isDark ? 0.30 : 0.05),
            blurRadius: 16,
            offset: const Offset(0, -4),
          ),
        ],
      ),
      padding: EdgeInsets.fromLTRB(6, 6, 6, bottomInset > 6 ? bottomInset : 8),
      child: Row(
        children: [
          for (var i = 0; i < tabs.length; i++)
            Expanded(
              child: _PillNavItem(
                tab: tabs[i],
                active: i == selectedIndex,
                showDot: tabs[i].id == ShellTab.shipments && hasShipmentAlert,
                onTap: () => onSelect(i),
              ),
            ),
        ],
      ),
    );
  }
}

class _PillNavItem extends StatelessWidget {
  final _TabDef tab;
  final bool active;
  final bool showDot;
  final VoidCallback onTap;

  const _PillNavItem({
    required this.tab,
    required this.active,
    required this.showDot,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final fg = active ? c.primary : c.muted;

    return Semantics(
      button: true,
      selected: active,
      label: tab.label,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 3),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 210),
                curve: Curves.easeOutCubic,
                padding: EdgeInsets.symmetric(horizontal: active ? 16 : 9, vertical: 5),
                decoration: BoxDecoration(
                  color: active ? c.primarySoft : Colors.transparent,
                  borderRadius: BorderRadius.circular(15),
                ),
                child: Stack(clipBehavior: Clip.none, children: [
                  AnimatedScale(
                    scale: active ? 1.06 : 1.0,
                    duration: const Duration(milliseconds: 180),
                    curve: Curves.easeOutCubic,
                    child: Icon(tab.icon, size: 20.5, color: fg),
                  ),
                  if (showDot)
                    Positioned(
                      top: -2,
                      right: -4,
                      child: Container(
                        width: 7.5,
                        height: 7.5,
                        decoration: BoxDecoration(
                          color: c.danger,
                          shape: BoxShape.circle,
                          border: Border.all(color: c.surface, width: 1.5),
                        ),
                      ),
                    ),
                ]),
              ),
              const SizedBox(height: 3),
              Text(
                tab.label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: TextStyle(
                  fontSize: 10.8,
                  fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                  color: fg,
                  height: 1.15,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Circular translucent/soft-elevated top actions (Search + Alerts bell).
class ShellActions extends ConsumerWidget {
  final bool onDark;
  const ShellActions({super.key, this.onDark = false});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final alerts = ref.watch(alertsProvider).valueOrNull;
    final n = alerts?.actionCount ?? 0;
    final urgent = (alerts?.urgentCount ?? 0) > 0;

    final bg = onDark ? Colors.white.withValues(alpha: 0.18) : c.surface;
    final fg = onDark ? Colors.white : c.text;

    Widget actionBtn({
      required String tooltip,
      required Widget icon,
      required VoidCallback onTap,
    }) =>
        Tooltip(
          message: tooltip,
          child: PressScale(
            onTap: onTap,
            child: Container(
              width: 40,
              height: 40,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: bg,
                shape: BoxShape.circle,
                border: onDark ? null : Border.all(color: c.border.withValues(alpha: 0.8), width: 0.8),
                boxShadow: onDark
                    ? null
                    : [BoxShadow(color: c.cardShadow, blurRadius: 8, offset: const Offset(0, 2))],
              ),
              child: icon,
            ),
          ),
        );

    return Row(mainAxisSize: MainAxisSize.min, children: [
      actionBtn(
        tooltip: 'Tra cứu tổng hợp',
        icon: Icon(LucideIcons.search, size: 18, color: fg),
        onTap: () => pushPage(context, const GlobalSearchScreen()),
      ),
      const SizedBox(width: 8),
      actionBtn(
        tooltip: n > 0 ? 'Cảnh báo ($n cần xử lý)' : 'Cảnh báo',
        onTap: () => pushPage(context, const NotificationsScreen()),
        icon: Stack(clipBehavior: Clip.none, children: [
          Icon(LucideIcons.bell, size: 18.5, color: fg),
          if (n > 0)
            Positioned(
              top: -6,
              right: -7,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 4.5, vertical: 1),
                constraints: const BoxConstraints(minWidth: 16),
                decoration: BoxDecoration(
                  color: urgent ? c.danger : c.warn,
                  borderRadius: BorderRadius.circular(9),
                  border: Border.all(color: onDark ? c.heroMid : c.surface, width: 1.4),
                ),
                child: Text(
                  n > 99 ? '99+' : '$n',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.w800, height: 1.15),
                ),
              ),
            ),
        ]),
      ),
      const SizedBox(width: 12),
    ]);
  }
}
