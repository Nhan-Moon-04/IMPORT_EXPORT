import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../features/dashboard/dashboard_screen.dart';
import '../../features/documents/docs_hub_screen.dart';
import '../../features/goods/goods_hub_screen.dart';
import '../../features/search/global_search_screen.dart';
import '../../features/settings/more_hub_screen.dart';
import '../../features/settings/system_admin_screens.dart';
import '../../features/shipments/shipments_hub_screen.dart';
import '../theme/app_theme.dart';

final activeTabProvider = StateProvider<int>((ref) => 0);

class AppShell extends ConsumerWidget {
  const AppShell({super.key});

  static const _titles = [
    'IMEX N',
    'Lô hàng',
    'Hàng & Giá',
    'Chứng từ',
    'Cài đặt',
  ];

  static const _navItems = <({IconData icon, IconData activeIcon, String label})>[
    (
      icon: Icons.grid_view_outlined,
      activeIcon: Icons.grid_view_rounded,
      label: 'Tổng quan',
    ),
    (
      icon: Icons.directions_boat_outlined,
      activeIcon: Icons.directions_boat_filled_rounded,
      label: 'Lô hàng',
    ),
    (
      icon: Icons.inventory_2_outlined,
      activeIcon: Icons.inventory_2_rounded,
      label: 'Hàng & Giá',
    ),
    (
      icon: Icons.description_outlined,
      activeIcon: Icons.description_rounded,
      label: 'Chứng từ',
    ),
    (
      icon: Icons.tune_outlined,
      activeIcon: Icons.tune_rounded,
      label: 'Cài đặt',
    ),
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final tab = ref.watch(activeTabProvider);
    final isDark = Theme.of(context).brightness == Brightness.dark;

    return Scaffold(
      appBar: AppBar(
        titleSpacing: 16,
        title: Row(
          children: [
            if (tab == 0) ...[
              Container(
                width: 28,
                height: 28,
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [AppColors.cobalt, Color(0xFF4F79FF)],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Icon(
                  Icons.directions_boat_filled_rounded,
                  size: 16,
                  color: Colors.white,
                ),
              ),
              const SizedBox(width: 9),
            ],
            Text(
              _titles[tab],
              style: const TextStyle(
                fontSize: 18,
                fontWeight: FontWeight.w800,
                letterSpacing: -0.3,
              ),
            ),
          ],
        ),
        actions: [
          _headerAction(
            context,
            icon: Icons.search_rounded,
            tooltip: 'Tìm kiếm',
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const GlobalSearchScreen()),
            ),
          ),
          const SizedBox(width: 6),
          _headerAction(
            context,
            icon: Icons.notifications_none_rounded,
            tooltip: 'Thông báo ETA',
            onTap: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const NotificationsScreen()),
            ),
          ),
          const SizedBox(width: 6),
          _headerAction(
            context,
            icon: isDark ? Icons.light_mode_outlined : Icons.dark_mode_outlined,
            tooltip: isDark ? 'Chế độ sáng' : 'Chế độ tối',
            onTap: () => ref.read(themeModeProvider.notifier).toggle(),
          ),
          const SizedBox(width: 12),
        ],
      ),
      body: IndexedStack(
        index: tab,
        children: [
          DashboardScreen(
            onJumpTab: (i) => ref.read(activeTabProvider.notifier).state = i,
          ),
          const ShipmentsHubScreen(),
          const GoodsHubScreen(),
          const DocsHubScreen(),
          const MoreHubScreen(),
        ],
      ),
      // Sleek Custom Bottom Navigation Bar (no chunky M3 oval indicator)
      bottomNavigationBar: Container(
        decoration: BoxDecoration(
          color: AppColors.surface(context),
          border: Border(
            top: BorderSide(color: AppColors.border(context), width: 0.8),
          ),
        ),
        child: SafeArea(
          top: false,
          child: SizedBox(
            height: 60,
            child: Row(
              children: List.generate(_navItems.length, (i) {
                final item = _navItems[i];
                final active = tab == i;
                final activeColor = AppColors.primary(context);
                final idleColor = AppColors.muted(context);

                return Expanded(
                  child: InkWell(
                    onTap: () => ref.read(activeTabProvider.notifier).state = i,
                    child: Column(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        AnimatedContainer(
                          duration: const Duration(milliseconds: 180),
                          height: 2.5,
                          width: active ? 22 : 0,
                          margin: const EdgeInsets.only(bottom: 5),
                          decoration: BoxDecoration(
                            color: activeColor,
                            borderRadius: BorderRadius.circular(2),
                          ),
                        ),
                        Icon(
                          active ? item.activeIcon : item.icon,
                          size: 22,
                          color: active ? activeColor : idleColor,
                        ),
                        const SizedBox(height: 3),
                        Text(
                          item.label,
                          style: TextStyle(
                            fontSize: 10.5,
                            fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                            color: active ? activeColor : idleColor,
                          ),
                        ),
                      ],
                    ),
                  ),
                );
              }),
            ),
          ),
        ),
      ),
    );
  }

  Widget _headerAction(
    BuildContext context, {
    required IconData icon,
    required String tooltip,
    required VoidCallback onTap,
  }) {
    return Tooltip(
      message: tooltip,
      child: InkWell(
        borderRadius: BorderRadius.circular(10),
        onTap: onTap,
        child: Container(
          width: 36,
          height: 36,
          decoration: BoxDecoration(
            color: AppColors.subtle(context),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(icon, size: 19, color: AppColors.textSub(context)),
        ),
      ),
    );
  }
}
