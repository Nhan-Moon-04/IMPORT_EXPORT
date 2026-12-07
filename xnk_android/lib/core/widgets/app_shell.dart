import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../features/dashboard/dashboard_screen.dart';
import '../../features/documents/docs_hub_screen.dart';
import '../../features/goods/goods_hub_screen.dart';
import '../../features/search/global_search_screen.dart';
import '../../features/settings/more_hub_screen.dart';
import '../../features/settings/system_admin_screens.dart';
import '../../features/shipments/shipments_hub_screen.dart';
import '../network/api_client.dart';
import '../services/app_update_service.dart';
import '../theme/app_theme.dart';
import '../utils/formatters.dart';
import 'common_widgets.dart';

final activeTabProvider = StateProvider<int>((ref) => 0);

/// Live alert counts (open shipments + urgent ETA) powering Bell & Navbar badges
final liveAlertSummaryProvider =
    FutureProvider.autoDispose<({int open, int urgent})>((ref) async {
  try {
    final res = await ref
        .read(apiClientProvider)
        .get('/api/shipments', query: {'pageSize': 250});
    final ships = extractList(res);
    int open = 0;
    int urgent = 0;
    for (final s in ships) {
      if (isShipmentCompleted(s['status']) || isShipmentCancelled(s['status'])) {
        continue;
      }
      open++;
      if (getEtaStatus(s)?.urgent == true) urgent++;
    }
    return (open: open, urgent: urgent);
  } catch (_) {
    return (open: 0, urgent: 0);
  }
});

class AppShell extends ConsumerStatefulWidget {
  const AppShell({super.key});

  @override
  ConsumerState<AppShell> createState() => _AppShellState();
}

class _AppShellState extends ConsumerState<AppShell> {
  // Mount each tab lazily on first visit (avoids firing 12+ parallel APIs across all 5 tabs on launch)
  final Set<int> _mountedTabs = {0};

  static const _headers = <({String title, String subtitle})>[
    (title: 'IMEX N', subtitle: 'Điều hành xuất nhập khẩu sợi'),
    (title: 'Lô hàng XNK', subtitle: 'Nhập khẩu · Xuất khẩu · PO / SO'),
    (title: 'Hàng hóa & Giá', subtitle: 'Danh mục · Mua/Bán · HS Code'),
    (title: 'Chứng từ & HQ', subtitle: 'SC · Invoice · B/L · VNACCS'),
    (title: 'Hệ thống', subtitle: 'Đối tác · Tài chính · Quản trị'),
  ];

  static const _navItems = <({IconData icon, String label})>[
    (icon: LucideIcons.layoutDashboard, label: 'Tổng quan'),
    (icon: LucideIcons.ship, label: 'Lô hàng'),
    (icon: LucideIcons.package, label: 'Hàng & Giá'),
    (icon: LucideIcons.fileText, label: 'Chứng từ'),
    (icon: LucideIcons.slidersHorizontal, label: 'Hệ thống'),
  ];

  @override
  Widget build(BuildContext context) {
    final tab = ref.watch(activeTabProvider);
    _mountedTabs.add(tab);
    final isDark = AppColors.isDark(context);
    final alerts = ref.watch(liveAlertSummaryProvider).valueOrNull ??
        (open: 0, urgent: 0);
    final hasAppUpdate =
        ref.watch(appUpdateProvider.select((s) => s.hasUpdate));
    final header = _headers[tab];

    return Scaffold(
      appBar: AppBar(
        backgroundColor: AppColors.shellHeader(context),
        toolbarHeight: 58,
        titleSpacing: 16,
        title: Row(
          children: [
            const XnkBrandMark(size: 32, darkSurface: true),
            const SizedBox(width: 11),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    header.title,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTheme.display(
                      size: 16.5,
                      weight: FontWeight.w800,
                      color: Colors.white,
                      letterSpacing: -0.25,
                    ),
                  ),
                  const SizedBox(height: 1),
                  Text(
                    header.subtitle,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 11,
                      fontWeight: FontWeight.w500,
                      color: const Color(0xFF93B3D6),
                    ),
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: [
          _navyAction(
            icon: LucideIcons.search,
            tooltip: 'Tìm kiếm nhanh',
            onTap: () => pushXnkScreen(context, const GlobalSearchScreen()),
          ),
          const SizedBox(width: 7),
          _navyAction(
            icon: LucideIcons.bell,
            tooltip: 'Thông báo tự động',
            badgeCount: alerts.open,
            urgentBadge: alerts.urgent > 0,
            onTap: () async {
              await pushXnkScreen(context, const NotificationsScreen());
              ref.invalidate(liveAlertSummaryProvider);
            },
          ),
          const SizedBox(width: 7),
          _navyAction(
            icon: isDark ? LucideIcons.sun : LucideIcons.moon,
            tooltip: isDark ? 'Chế độ sáng' : 'Chế độ tối',
            onTap: () => ref.read(themeModeProvider.notifier).toggle(),
          ),
          const SizedBox(width: 14),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(1),
          child: Container(
            height: 1,
            color: Colors.white.withValues(alpha: 0.08),
          ),
        ),
      ),
      body: IndexedStack(
        index: tab,
        children: [
          DashboardScreen(
            onJumpTab: (i) {
              HapticFeedback.selectionClick();
              ref.read(activeTabProvider.notifier).state = i;
            },
          ),
          _mountedTabs.contains(1)
              ? const ShipmentsHubScreen()
              : const SizedBox.shrink(),
          _mountedTabs.contains(2)
              ? const GoodsHubScreen()
              : const SizedBox.shrink(),
          _mountedTabs.contains(3)
              ? const DocsHubScreen()
              : const SizedBox.shrink(),
          _mountedTabs.contains(4)
              ? const MoreHubScreen()
              : const SizedBox.shrink(),
        ],
      ),
      // Sleek Enterprise Maritime Bottom Navigation Bar with Capsule Indicator
      bottomNavigationBar: Container(
        decoration: BoxDecoration(
          color: AppColors.surface(context),
          border: Border(
            top: BorderSide(color: AppColors.border(context), width: 0.9),
          ),
          boxShadow: isDark
              ? null
              : const [
                  BoxShadow(
                    color: Color(0x0D0C1D33),
                    blurRadius: 16,
                    offset: Offset(0, -4),
                  ),
                ],
        ),
        child: SafeArea(
          top: false,
          child: SizedBox(
            height: 64,
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6),
              child: Row(
                children: List.generate(_navItems.length, (i) {
                  final item = _navItems[i];
                  final active = tab == i;
                  final activeColor = AppColors.primary(context);
                  final idleColor = AppColors.muted(context);
                  final showDot =
                      (i == 1 && alerts.open > 0) || (i == 4 && hasAppUpdate);

                  return Expanded(
                    child: InkWell(
                      borderRadius: BorderRadius.circular(12),
                      onTap: () {
                        if (tab != i) {
                          HapticFeedback.selectionClick();
                          ref.read(activeTabProvider.notifier).state = i;
                        }
                      },
                      child: Column(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          AnimatedContainer(
                            duration: const Duration(milliseconds: 210),
                            curve: Curves.easeOutCubic,
                            padding: EdgeInsets.symmetric(
                              horizontal: active ? 16 : 10,
                              vertical: 5,
                            ),
                            decoration: BoxDecoration(
                              color: active
                                  ? AppColors.primarySoft(context)
                                  : Colors.transparent,
                              borderRadius: BorderRadius.circular(999),
                            ),
                            child: Stack(
                              clipBehavior: Clip.none,
                              children: [
                                Icon(
                                  item.icon,
                                  size: 20,
                                  color: active ? activeColor : idleColor,
                                ),
                                if (showDot)
                                  Positioned(
                                    right: -4,
                                    top: -3,
                                    child: Container(
                                      width: 7.5,
                                      height: 7.5,
                                      decoration: BoxDecoration(
                                        color: i == 4
                                            ? AppColors.emerald
                                            : (alerts.urgent > 0
                                                ? AppColors.crimson
                                                : AppColors.amber),
                                        shape: BoxShape.circle,
                                        border: Border.all(
                                          color: AppColors.surface(context),
                                          width: 1.4,
                                        ),
                                      ),
                                    ),
                                  ),
                              ],
                            ),
                          ),
                          const SizedBox(height: 3.5),
                          Text(
                            item.label,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: TextStyle(
                              fontSize: 10.5,
                              fontWeight:
                                  active ? FontWeight.w700 : FontWeight.w500,
                              color: active ? activeColor : idleColor,
                              letterSpacing: -0.1,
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
      ),
    );
  }

  Widget _navyAction({
    required IconData icon,
    required String tooltip,
    required VoidCallback onTap,
    int badgeCount = 0,
    bool urgentBadge = false,
  }) {
    return Tooltip(
      message: tooltip,
      child: Material(
        color: Colors.white.withValues(alpha: 0.085),
        borderRadius: BorderRadius.circular(10),
        child: InkWell(
          borderRadius: BorderRadius.circular(10),
          onTap: () {
            HapticFeedback.selectionClick();
            onTap();
          },
          child: Container(
            width: 36,
            height: 36,
            decoration: BoxDecoration(
              borderRadius: BorderRadius.circular(10),
              border: Border.all(
                color: Colors.white.withValues(alpha: 0.13),
                width: 0.8,
              ),
            ),
            child: Stack(
              clipBehavior: Clip.none,
              alignment: Alignment.center,
              children: [
                Icon(icon, size: 17.5, color: const Color(0xFFE6EEF8)),
                if (badgeCount > 0)
                  Positioned(
                    right: -4,
                    top: -4,
                    child: Container(
                      padding: const EdgeInsets.symmetric(
                          horizontal: 4.5, vertical: 1),
                      constraints: const BoxConstraints(minWidth: 16),
                      decoration: BoxDecoration(
                        color: urgentBadge
                            ? const Color(0xFFE11D48)
                            : const Color(0xFFD97706),
                        borderRadius: BorderRadius.circular(999),
                        border: Border.all(color: AppColors.navy, width: 1.4),
                      ),
                      child: Text(
                        badgeCount > 9 ? '9+' : '$badgeCount',
                        textAlign: TextAlign.center,
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 9.5,
                          fontWeight: FontWeight.w800,
                          height: 1.1,
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
