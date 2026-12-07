import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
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
  final IconData activeIcon;
  final Widget Function() build;
  const _TabDef(this.id, this.label, this.icon, this.activeIcon, this.build);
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
  late final Animation<double> _fade = Tween<double>(begin: 0.78, end: 1.0).animate(
    CurvedAnimation(parent: _tabAnim, curve: Curves.easeOutCubic),
  );
  late final Animation<Offset> _slide = Tween<Offset>(
    begin: const Offset(0, 0.012),
    end: Offset.zero,
  ).animate(CurvedAnimation(parent: _tabAnim, curve: Curves.easeOutCubic));

  @override
  void dispose() {
    _tabAnim.dispose();
    super.dispose();
  }

  List<_TabDef> _tabs(AuthState auth) => [
        _TabDef(
          ShellTab.dashboard,
          'Tổng quan',
          Icons.home_outlined,
          Icons.home_rounded,
          () => const DashboardScreen(),
        ),
        if (auth.can(Mod.shipments))
          _TabDef(
            ShellTab.shipments,
            'Lô hàng',
            Icons.directions_boat_outlined,
            Icons.directions_boat_filled_rounded,
            () => const ShipmentsScreen(),
          ),
        if (auth.canAny([Mod.documents, Mod.customs]))
          _TabDef(
            ShellTab.documents,
            'Chứng từ',
            Icons.description_outlined,
            Icons.description_rounded,
            () => const DocumentsHubScreen(),
          ),
        if (auth.canAny([Mod.products, Mod.pricing]))
          _TabDef(
            ShellTab.goods,
            'Hàng & Giá',
            Icons.inventory_2_outlined,
            Icons.inventory_2_rounded,
            () => const GoodsHubScreen(),
          ),
        _TabDef(
          ShellTab.menu,
          'Thêm',
          Icons.grid_view_outlined,
          Icons.grid_view_rounded,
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
      if (prev != next) _tabAnim.forward(from: 0);
    });
    final auth = ref.watch(authProvider);
    final tabs = _tabs(auth);
    var current = ref.watch(shellTabProvider);
    if (!tabs.any((t) => t.id == current)) current = ShellTab.dashboard;
    _mounted.add(current);
    final index = tabs.indexWhere((t) => t.id == current);
    final alerts = ref.watch(alertsProvider).valueOrNull;
    final hasShipmentAlert = (alerts?.urgentCount ?? 0) > 0;

    return PopScope(
      canPop: current == ShellTab.dashboard,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _selectTab(ShellTab.dashboard);
      },
      child: Scaffold(
        body: FadeTransition(
          opacity: _fade,
          child: SlideTransition(
            position: _slide,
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
          ),
        ),
        bottomNavigationBar: _FintechNavBar(
          tabs: tabs,
          selectedIndex: index,
          hasShipmentAlert: hasShipmentAlert,
          onSelect: (i) => _selectTab(tabs[i].id),
        ),
      ),
    );
  }
}

/// Banking / fintech style bottom dock with gliding top indicator,
/// filled-vs-outline rounded icons, spring micro-scale and soft elevation.
class _FintechNavBar extends StatelessWidget {
  final List<_TabDef> tabs;
  final int selectedIndex;
  final bool hasShipmentAlert;
  final ValueChanged<int> onSelect;

  const _FintechNavBar({
    required this.tabs,
    required this.selectedIndex,
    required this.hasShipmentAlert,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final isDark = context.isDark;

    return Container(
      decoration: BoxDecoration(
        color: c.surface,
        borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
        border: Border(top: BorderSide(color: c.border.withValues(alpha: 0.75), width: 0.8)),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: isDark ? 0.38 : 0.08),
            blurRadius: 24,
            offset: const Offset(0, -6),
          ),
        ],
      ),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 68,
          child: LayoutBuilder(
            builder: (ctx, box) {
              final count = tabs.length;
              final slotW = box.maxWidth / count;
              const pillW = 30.0;
              final pillLeft = slotW * selectedIndex + (slotW - pillW) / 2;

              return Stack(
                children: [
                  // Gliding top accent bar
                  AnimatedPositioned(
                    duration: const Duration(milliseconds: 260),
                    curve: Curves.easeOutCubic,
                    top: 0,
                    left: pillLeft,
                    child: Container(
                      width: pillW,
                      height: 3.5,
                      decoration: BoxDecoration(
                        color: c.primary,
                        borderRadius: const BorderRadius.vertical(bottom: Radius.circular(4)),
                      ),
                    ),
                  ),
                  Row(
                    children: [
                      for (var i = 0; i < count; i++)
                        Expanded(
                          child: _NavItem(
                            tab: tabs[i],
                            active: i == selectedIndex,
                            showDot: tabs[i].id == ShellTab.shipments && hasShipmentAlert,
                            onTap: () => onSelect(i),
                          ),
                        ),
                    ],
                  ),
                ],
              );
            },
          ),
        ),
      ),
    );
  }
}

class _NavItem extends StatelessWidget {
  final _TabDef tab;
  final bool active;
  final bool showDot;
  final VoidCallback onTap;

  const _NavItem({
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
      child: InkWell(
        onTap: onTap,
        splashColor: c.primary.withValues(alpha: 0.1),
        highlightColor: Colors.transparent,
        borderRadius: BorderRadius.circular(16),
        child: Padding(
          padding: const EdgeInsets.only(top: 9, bottom: 6),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOutCubic,
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 4),
                decoration: BoxDecoration(
                  color: active ? c.primarySoft : Colors.transparent,
                  borderRadius: BorderRadius.circular(14),
                ),
                child: AnimatedScale(
                  scale: active ? 1.08 : 1.0,
                  duration: const Duration(milliseconds: 240),
                  curve: Curves.easeOutBack,
                  child: Stack(
                    clipBehavior: Clip.none,
                    children: [
                      Icon(active ? tab.activeIcon : tab.icon, size: 23, color: fg),
                      if (showDot)
                        Positioned(
                          top: -2,
                          right: -3,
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
                    ],
                  ),
                ),
              ),
              const SizedBox(height: 3),
              AnimatedDefaultTextStyle(
                duration: const Duration(milliseconds: 180),
                style: TextStyle(
                  fontSize: 11.2,
                  fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                  color: fg,
                  height: 1.15,
                ),
                child: Text(tab.label, maxLines: 1, overflow: TextOverflow.ellipsis),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Circular fintech-style top actions (Search + Alerts bell).
/// Pass `onDark: true` on dark gradient hero headers.
class ShellActions extends ConsumerWidget {
  final bool onDark;
  const ShellActions({super.key, this.onDark = false});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final alerts = ref.watch(alertsProvider).valueOrNull;
    final n = alerts?.actionCount ?? 0;
    final urgent = (alerts?.urgentCount ?? 0) > 0;

    final bg = onDark ? Colors.white.withValues(alpha: 0.14) : c.subtle;
    final fg = onDark ? Colors.white : c.text;

    Widget circleBtn({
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
                border: onDark ? Border.all(color: Colors.white.withValues(alpha: 0.16)) : null,
              ),
              child: icon,
            ),
          ),
        );

    return Row(mainAxisSize: MainAxisSize.min, children: [
      circleBtn(
        tooltip: 'Tra cứu',
        icon: Icon(Icons.search_rounded, size: 21, color: fg),
        onTap: () => pushPage(context, const GlobalSearchScreen()),
      ),
      const SizedBox(width: 8),
      circleBtn(
        tooltip: n > 0 ? 'Cảnh báo ($n cần xử lý)' : 'Cảnh báo',
        onTap: () => pushPage(context, const NotificationsScreen()),
        icon: Stack(
          clipBehavior: Clip.none,
          children: [
            Icon(Icons.notifications_rounded, size: 21, color: fg),
            if (n > 0)
              Positioned(
                top: -5,
                right: -6,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1.5),
                  constraints: const BoxConstraints(minWidth: 17),
                  decoration: BoxDecoration(
                    color: urgent ? c.danger : c.warn,
                    borderRadius: BorderRadius.circular(10),
                    border: Border.all(color: onDark ? c.heroEnd : c.surface, width: 1.5),
                  ),
                  child: Text(
                    n > 99 ? '99+' : '$n',
                    textAlign: TextAlign.center,
                    style: const TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w700, height: 1.1),
                  ),
                ),
              ),
          ],
        ),
      ),
      const SizedBox(width: 12),
    ]);
  }
}
