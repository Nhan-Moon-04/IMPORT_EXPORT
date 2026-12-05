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
    'IMEX N · Trang chủ',
    'Lô hàng XNK',
    'Hàng hóa & Bảng giá',
    'Chứng từ & Hải quan',
    'Danh mục & Cài đặt',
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
                width: 30,
                height: 30,
                decoration: BoxDecoration(
                  color: AppColors.cobalt,
                  borderRadius: BorderRadius.circular(8),
                ),
                child: const Icon(
                  Icons.directions_boat_filled_rounded,
                  size: 17,
                  color: Colors.white,
                ),
              ),
              const SizedBox(width: 9),
            ],
            Expanded(
              child: Text(
                _titles[tab],
                overflow: TextOverflow.ellipsis,
              ),
            ),
          ],
        ),
        actions: [
          IconButton(
            tooltip: 'Tìm kiếm nhanh',
            icon: const Icon(Icons.search_rounded),
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const GlobalSearchScreen()),
            ),
          ),
          IconButton(
            tooltip: 'Thông báo ETA',
            icon: const Icon(Icons.notifications_outlined),
            onPressed: () => Navigator.push(
              context,
              MaterialPageRoute(builder: (_) => const NotificationsScreen()),
            ),
          ),
          IconButton(
            tooltip: isDark ? 'Giao diện sáng' : 'Giao diện tối',
            icon: Icon(
              isDark ? Icons.light_mode_outlined : Icons.dark_mode_outlined,
              size: 21,
            ),
            onPressed: () => ref.read(themeModeProvider.notifier).toggle(),
          ),
          const SizedBox(width: 4),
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
      bottomNavigationBar: Container(
        decoration: BoxDecoration(
          border: Border(top: BorderSide(color: AppColors.border(context), width: 1)),
        ),
        child: NavigationBar(
          selectedIndex: tab,
          onDestinationSelected: (i) =>
              ref.read(activeTabProvider.notifier).state = i,
          destinations: const [
            NavigationDestination(
              icon: Icon(Icons.space_dashboard_outlined),
              selectedIcon: Icon(Icons.space_dashboard_rounded),
              label: 'Trang chủ',
            ),
            NavigationDestination(
              icon: Icon(Icons.directions_boat_outlined),
              selectedIcon: Icon(Icons.directions_boat_filled_rounded),
              label: 'Lô hàng',
            ),
            NavigationDestination(
              icon: Icon(Icons.inventory_2_outlined),
              selectedIcon: Icon(Icons.inventory_2_rounded),
              label: 'Hàng & Giá',
            ),
            NavigationDestination(
              icon: Icon(Icons.description_outlined),
              selectedIcon: Icon(Icons.description_rounded),
              label: 'Chứng từ',
            ),
            NavigationDestination(
              icon: Icon(Icons.grid_view_outlined),
              selectedIcon: Icon(Icons.grid_view_rounded),
              label: 'Thêm',
            ),
          ],
        ),
      ),
    );
  }
}
