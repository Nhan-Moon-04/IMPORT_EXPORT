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
    duration: const Duration(milliseconds: 160),
    value: 1.0,
  );
  late final Animation<double> _fade = Tween<double>(begin: 0.86, end: 1.0).animate(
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

    return PopScope(
      canPop: current == ShellTab.dashboard,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) _selectTab(ShellTab.dashboard);
      },
      child: isTablet
          ? Scaffold(
              body: Row(children: [
                _MaritimeNavRail(
                  tabs: tabs,
                  selectedIndex: index,
                  hasShipmentAlert: hasShipmentAlert,
                  onSelect: (i) => _selectTab(tabs[i].id),
                ),
                Expanded(child: content),
              ]),
            )
          : Scaffold(
              body: content,
              bottomNavigationBar: _PrecisionBottomBar(
                tabs: tabs,
                selectedIndex: index,
                hasShipmentAlert: hasShipmentAlert,
                onSelect: (i) => _selectTab(tabs[i].id),
              ),
            ),
    );
  }
}

/// Tablet Deep Maritime Navy Rail mirroring the IMEX N Web sidebar.
class _MaritimeNavRail extends StatelessWidget {
  final List<_TabDef> tabs;
  final int selectedIndex;
  final bool hasShipmentAlert;
  final ValueChanged<int> onSelect;

  const _MaritimeNavRail({
    required this.tabs,
    required this.selectedIndex,
    required this.hasShipmentAlert,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      width: 84,
      decoration: BoxDecoration(
        color: c.ink,
        border: Border(right: BorderSide(color: Colors.white.withValues(alpha: 0.08))),
      ),
      child: SafeArea(
        right: false,
        child: Column(children: [
          const SizedBox(height: 14),
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.10),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: Colors.white.withValues(alpha: 0.16)),
            ),
            child: const Icon(LucideIcons.ship, size: 20, color: Colors.white),
          ),
          const SizedBox(height: 4),
          Text(
            'IMEX N',
            style: AppTheme.mono(size: 10, weight: FontWeight.w700, color: Colors.white.withValues(alpha: 0.72)),
          ),
          const SizedBox(height: 18),
          Expanded(
            child: ListView.separated(
              padding: const EdgeInsets.symmetric(horizontal: 8),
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
                  child: InkWell(
                    onTap: () => onSelect(i),
                    borderRadius: BorderRadius.circular(10),
                    child: AnimatedContainer(
                      duration: const Duration(milliseconds: 160),
                      padding: const EdgeInsets.symmetric(vertical: 10, horizontal: 4),
                      decoration: BoxDecoration(
                        color: active ? const Color(0xFF58AAF0).withValues(alpha: 0.20) : Colors.transparent,
                        borderRadius: BorderRadius.circular(10),
                        border: active
                            ? Border.all(color: const Color(0xFF58AAF0).withValues(alpha: 0.35), width: 0.8)
                            : null,
                      ),
                      child: Column(mainAxisSize: MainAxisSize.min, children: [
                        Stack(clipBehavior: Clip.none, children: [
                          Icon(
                            t.icon,
                            size: 20,
                            color: active ? Colors.white : const Color(0xFF95ABC4),
                          ),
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
                                  border: Border.all(color: c.ink, width: 1.5),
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
                            color: active ? Colors.white : const Color(0xFF95ABC4),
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

/// Crisp architectural bottom bar (unified Lucide iconography, hairline border, gliding indicator).
class _PrecisionBottomBar extends StatelessWidget {
  final List<_TabDef> tabs;
  final int selectedIndex;
  final bool hasShipmentAlert;
  final ValueChanged<int> onSelect;

  const _PrecisionBottomBar({
    required this.tabs,
    required this.selectedIndex,
    required this.hasShipmentAlert,
    required this.onSelect,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      decoration: BoxDecoration(
        color: c.surface,
        border: Border(top: BorderSide(color: c.border, width: 0.9)),
      ),
      child: SafeArea(
        top: false,
        child: SizedBox(
          height: 62,
          child: LayoutBuilder(builder: (ctx, box) {
            final count = tabs.length;
            final slotW = box.maxWidth / count;
            const barW = 28.0;
            final barLeft = slotW * selectedIndex + (slotW - barW) / 2;
            return Stack(children: [
              AnimatedPositioned(
                duration: const Duration(milliseconds: 220),
                curve: Curves.easeOutCubic,
                top: 0,
                left: barLeft,
                child: Container(
                  width: barW,
                  height: 2.5,
                  decoration: BoxDecoration(
                    color: c.primary,
                    borderRadius: const BorderRadius.vertical(bottom: Radius.circular(3)),
                  ),
                ),
              ),
              Row(children: [
                for (var i = 0; i < count; i++)
                  Expanded(
                    child: _NavItem(
                      tab: tabs[i],
                      active: i == selectedIndex,
                      showDot: tabs[i].id == ShellTab.shipments && hasShipmentAlert,
                      onTap: () => onSelect(i),
                    ),
                  ),
              ]),
            ]);
          }),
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
        splashColor: c.primary.withValues(alpha: 0.08),
        highlightColor: Colors.transparent,
        child: Padding(
          padding: const EdgeInsets.only(top: 7, bottom: 5),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                curve: Curves.easeOutCubic,
                padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 3.5),
                decoration: BoxDecoration(
                  color: active ? c.primarySoft : Colors.transparent,
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Stack(clipBehavior: Clip.none, children: [
                  Icon(tab.icon, size: 20, color: fg),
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
                  fontSize: 11,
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

/// Unified crisp top actions (Search + Alerts bell) using Lucide icons.
/// Pass `onDark: true` on Deep Maritime Navy headers.
class ShellActions extends ConsumerWidget {
  final bool onDark;
  const ShellActions({super.key, this.onDark = false});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final alerts = ref.watch(alertsProvider).valueOrNull;
    final n = alerts?.actionCount ?? 0;
    final urgent = (alerts?.urgentCount ?? 0) > 0;

    final bg = onDark ? Colors.white.withValues(alpha: 0.12) : c.subtle;
    final border = onDark ? Colors.white.withValues(alpha: 0.16) : c.border;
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
              width: 38,
              height: 38,
              alignment: Alignment.center,
              decoration: BoxDecoration(
                color: bg,
                borderRadius: BorderRadius.circular(10),
                border: Border.all(color: border, width: 0.8),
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
          Icon(LucideIcons.bell, size: 18, color: fg),
          if (n > 0)
            Positioned(
              top: -6,
              right: -7,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: 4.5, vertical: 1),
                constraints: const BoxConstraints(minWidth: 16),
                decoration: BoxDecoration(
                  color: urgent ? c.danger : c.warn,
                  borderRadius: BorderRadius.circular(8),
                  border: Border.all(color: onDark ? c.ink : c.surface, width: 1.4),
                ),
                child: Text(
                  n > 99 ? '99+' : '$n',
                  textAlign: TextAlign.center,
                  style: const TextStyle(color: Colors.white, fontSize: 9.5, fontWeight: FontWeight.w700, height: 1.15),
                ),
              ),
            ),
        ]),
      ),
      const SizedBox(width: 12),
    ]);
  }
}
