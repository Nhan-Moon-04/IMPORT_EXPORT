import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/config/server_config.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/common_widgets.dart';
import '../auth/auth_provider.dart';
import '../finance/finance_screen.dart';
import '../partners/partners_screen.dart';
import '../reports/reports_screen.dart';
import '../search/global_search_screen.dart';
import 'system_admin_screens.dart';

class MoreHubScreen extends ConsumerWidget {
  const MoreHubScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    final serverUrl = ref.watch(serverConfigProvider);
    final themeMode = ref.watch(themeModeProvider);
    final isDark = themeMode == ThemeMode.dark;

    return ListView(
      padding: const EdgeInsets.fromLTRB(14, 14, 14, 32),
      children: [
        // User Identity Card
        XnkCard(
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => const AccountProfileScreen()),
          ),
          child: Row(
            children: [
              CircleAvatar(
                radius: 24,
                backgroundColor: AppColors.primary(context),
                child: Text(
                  auth.fullName.isNotEmpty ? auth.fullName[0].toUpperCase() : 'U',
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 18,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      auth.fullName,
                      style: const TextStyle(fontSize: 15.5, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${auth.email.isNotEmpty ? auth.email : '@${auth.username}'} · ${auth.roleName}',
                      style: TextStyle(fontSize: 12.5, color: AppColors.muted(context)),
                    ),
                  ],
                ),
              ),
              const Icon(Icons.chevron_right_rounded),
            ],
          ),
        ),

        const SizedBox(height: 16),
        _sectionLabel(context, 'Đối tác & Doanh nghiệp'),
        const SizedBox(height: 8),
        XnkCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _menuTile(
                context,
                icon: Icons.business_outlined,
                color: AppColors.cobalt,
                title: 'Công ty của tôi (Bên A)',
                subtitle: 'Tên Anh/Việt/Hoa, tài khoản ngân hàng, SWIFT, POL',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const PartnersScreen(initialTab: 0)),
                ),
              ),
              _divider(context),
              _menuTile(
                context,
                icon: Icons.factory_outlined,
                color: AppColors.cobalt,
                title: 'Nhà cung cấp (NCC)',
                subtitle: 'Quản lý danh mục nhà cung cấp sợi nguyên liệu',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const PartnersScreen(initialTab: 1)),
                ),
              ),
              _divider(context),
              _menuTile(
                context,
                icon: Icons.groups_outlined,
                color: AppColors.emerald,
                title: 'Khách hàng & Cảng đích (POD)',
                subtitle: 'Hồ sơ Buyer, cảng thường dùng & điều khoản hợp đồng',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const PartnersScreen(initialTab: 2)),
                ),
              ),
              _divider(context),
              _menuTile(
                context,
                icon: Icons.directions_boat_outlined,
                color: const Color(0xFF0284C7),
                title: 'Hãng tàu / Forwarder',
                subtitle: 'Tổng hợp hãng tàu & lịch trình vận chuyển',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const PartnersScreen(initialTab: 3)),
                ),
              ),
            ],
          ),
        ),

        const SizedBox(height: 16),
        _sectionLabel(context, 'Tài chính, Tra cứu & Báo cáo'),
        const SizedBox(height: 8),
        XnkCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _menuTile(
                context,
                icon: Icons.account_balance_wallet_outlined,
                color: AppColors.emerald,
                title: 'Tài chính & Phân bổ giá vốn',
                subtitle: 'Giá trị lô nhập, dòng tiền thanh toán & Landed Cost',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const FinanceScreen()),
                ),
              ),
              _divider(context),
              _menuTile(
                context,
                icon: Icons.bar_chart_rounded,
                color: AppColors.amber,
                title: 'Báo cáo Nhập / Xuất & Xuất CSV',
                subtitle: 'Thống kê sản lượng, kim ngạch đối tác và chia sẻ file',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const ReportsScreen()),
                ),
              ),
              _divider(context),
              _menuTile(
                context,
                icon: Icons.search_rounded,
                color: AppColors.cobalt,
                title: 'Tra cứu tổng hợp toàn hệ thống',
                subtitle: 'Tìm nhanh Lô hàng, Sợi, NCC, KH, Hóa đơn, Tờ khai',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const GlobalSearchScreen()),
                ),
              ),
            ],
          ),
        ),

        const SizedBox(height: 16),
        _sectionLabel(context, 'Quản trị Hệ thống'),
        const SizedBox(height: 8),
        XnkCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _menuTile(
                context,
                icon: Icons.tune_rounded,
                color: const Color(0xFF4F46E5),
                title: 'Cấu hình hệ thống',
                subtitle: 'Thông tin công ty, chi cục HQ mặc định, cảnh báo ETA',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const SystemSettingsScreen()),
                ),
              ),
              _divider(context),
              _menuTile(
                context,
                icon: Icons.admin_panel_settings_outlined,
                color: AppColors.cobalt,
                title: 'Người dùng & Phân quyền',
                subtitle: 'Quản lý tài khoản nhân sự & vai trò truy cập',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const UsersRolesScreen()),
                ),
              ),
              _divider(context),
              _menuTile(
                context,
                icon: Icons.history_edu_outlined,
                color: AppColors.amber,
                title: 'Nhật ký thao tác (Audit Log)',
                subtitle: 'Lịch sử hoạt động và thay đổi dữ liệu',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const AuditLogsScreen()),
                ),
              ),
              _divider(context),
              _menuTile(
                context,
                icon: Icons.storage_rounded,
                color: AppColors.emerald,
                title: 'Sao lưu PostgreSQL',
                subtitle: 'Tình trạng CSDL, tạo & tải bản sao lưu .sql',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const BackupScreen()),
                ),
              ),
            ],
          ),
        ),

        const SizedBox(height: 16),
        _sectionLabel(context, 'Cài đặt ứng dụng & Máy chủ'),
        const SizedBox(height: 8),
        XnkCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _menuTile(
                context,
                icon: Icons.dns_rounded,
                color: AppColors.cobalt,
                title: 'Máy chủ API (Local / VPS)',
                subtitle: serverUrl,
                onTap: () => showServerConfigSheet(context, ref),
              ),
              _divider(context),
              SwitchListTile.adaptive(
                secondary: Container(
                  width: 36,
                  height: 36,
                  decoration: BoxDecoration(
                    color: AppColors.subtle(context),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(
                    isDark ? Icons.dark_mode_rounded : Icons.light_mode_rounded,
                    size: 19,
                    color: isDark ? const Color(0xFFFCD34D) : AppColors.amber,
                  ),
                ),
                title: const Text('Giao diện tối (Dark Mode)',
                    style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
                subtitle: Text(
                  isDark ? 'Đang bật chế độ tối' : 'Đang dùng chế độ sáng',
                  style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
                ),
                value: isDark,
                onChanged: (_) => ref.read(themeModeProvider.notifier).toggle(),
              ),
              _divider(context),
              _menuTile(
                context,
                icon: Icons.logout_rounded,
                color: AppColors.crimson,
                title: 'Đăng xuất tài khoản',
                subtitle: 'Kết thúc phiên đăng nhập trên thiết bị này',
                onTap: () async {
                  final ok = await showXnkConfirm(
                    context,
                    title: 'Đăng xuất',
                    message: 'Bạn có chắc muốn đăng xuất khỏi IMEX N?',
                    confirmLabel: 'Đăng xuất',
                    isDanger: true,
                  );
                  if (ok) await ref.read(authProvider.notifier).logout();
                },
              ),
            ],
          ),
        ),
      ],
    );
  }

  Widget _sectionLabel(BuildContext context, String text) {
    return Padding(
      padding: const EdgeInsets.only(left: 4),
      child: Text(
        text,
        style: TextStyle(
          fontSize: 13,
          fontWeight: FontWeight.w700,
          color: AppColors.muted(context),
        ),
      ),
    );
  }

  Widget _divider(BuildContext context) =>
      Divider(height: 1, indent: 60, color: AppColors.border(context));

  Widget _menuTile(
    BuildContext context, {
    required IconData icon,
    required Color color,
    required String title,
    required String subtitle,
    required VoidCallback onTap,
  }) {
    return ListTile(
      onTap: onTap,
      leading: Container(
        width: 36,
        height: 36,
        decoration: BoxDecoration(
          color: color.withValues(alpha: 0.12),
          borderRadius: BorderRadius.circular(10),
        ),
        child: Icon(icon, size: 19, color: color),
      ),
      title: Text(title, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
      subtitle: Text(
        subtitle,
        style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
      ),
      trailing: Icon(Icons.chevron_right_rounded, size: 20, color: AppColors.muted(context)),
    );
  }
}
