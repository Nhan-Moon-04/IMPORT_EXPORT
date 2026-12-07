import 'package:flutter/material.dart';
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

/// Tab ids so screens can jump between tabs: `ref.read(shellTabProvider.notifier).state = ShellTab.shipments`.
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

class _AppShellState extends ConsumerState<AppShell> {
  final Set<ShellTab> _mounted = {ShellTab.dashboard};

  List<_TabDef> _tabs(AuthState auth) => [
        _TabDef(ShellTab.dashboard, 'Tổng quan', LucideIcons.layoutDashboard, () => const DashboardScreen()),
        if (auth.can(Mod.shipments))
          _TabDef(ShellTab.shipments, 'Lô hàng', LucideIcons.ship, () => const ShipmentsScreen()),
        if (auth.canAny([Mod.documents, Mod.customs]))
          _TabDef(ShellTab.documents, 'Chứng từ', LucideIcons.fileStack, () => const DocumentsHubScreen()),
        if (auth.canAny([Mod.products, Mod.pricing]))
          _TabDef(ShellTab.goods, 'Hàng & Giá', LucideIcons.package, () => const GoodsHubScreen()),
        _TabDef(ShellTab.menu, 'Thêm', LucideIcons.layoutGrid, () => const MenuScreen()),
      ];

  @override
  Widget build(BuildContext context) {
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
        if (!didPop) ref.read(shellTabProvider.notifier).state = ShellTab.dashboard;
      },
      child: Scaffold(
        body: IndexedStack(
          index: index,
          children: [
            for (final t in tabs) _mounted.contains(t.id) ? t.build() : const SizedBox.shrink(),
          ],
        ),
        bottomNavigationBar: NavigationBar(
          selectedIndex: index,
          onDestinationSelected: (i) => ref.read(shellTabProvider.notifier).state = tabs[i].id,
          destinations: [
            for (final t in tabs)
              NavigationDestination(
                icon: Badge(
                  isLabelVisible: t.id == ShellTab.shipments && hasShipmentAlert,
                  backgroundColor: context.c.danger,
                  smallSize: 8,
                  child: Icon(t.icon),
                ),
                label: t.label,
                tooltip: t.label,
              ),
          ],
        ),
      ),
    );
  }
}

/// Standard app-bar actions for top-level tabs: global search + alerts bell.
class ShellActions extends ConsumerWidget {
  const ShellActions({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final alerts = ref.watch(alertsProvider).valueOrNull;
    final n = alerts?.actionCount ?? 0;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      IconButton(
        tooltip: 'Tra cứu',
        icon: const Icon(LucideIcons.search),
        onPressed: () => pushPage(context, const GlobalSearchScreen()),
      ),
      IconButton(
        tooltip: n > 0 ? 'Cảnh báo ($n cần xử lý)' : 'Cảnh báo',
        icon: Badge(
          isLabelVisible: n > 0,
          label: Text(n > 99 ? '99+' : '$n'),
          backgroundColor: (alerts?.urgentCount ?? 0) > 0 ? context.c.danger : context.c.warn,
          child: const Icon(LucideIcons.bell),
        ),
        onPressed: () => pushPage(context, const NotificationsScreen()),
      ),
      const SizedBox(width: 4),
    ]);
  }
}
