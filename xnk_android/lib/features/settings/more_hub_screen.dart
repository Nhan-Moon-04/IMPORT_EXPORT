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
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 32),
      children: [
        // User Profile Card
        XnkCard(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
          onTap: () => Navigator.push(
            context,
            MaterialPageRoute(builder: (_) => const AccountProfileScreen()),
          ),
          child: Row(
            children: [
              Container(
                width: 44,
                height: 44,
                decoration: BoxDecoration(
                  gradient: const LinearGradient(
                    colors: [AppColors.cobalt, Color(0xFF4C7BFF)],
                    begin: Alignment.topLeft,
                    end: Alignment.bottomRight,
                  ),
                  borderRadius: BorderRadius.circular(13),
                ),
                alignment: Alignment.center,
                child: Text(
                  auth.fullName.isNotEmpty ? auth.fullName[0].toUpperCase() : 'U',
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 17,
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
                      style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${auth.email.isNotEmpty ? auth.email : '@${auth.username}'} · ${auth.roleName}',
                      style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
                    ),
                  ],
                ),
              ),
              Icon(Icons.chevron_right_rounded, size: 20, color: AppColors.muted(context)),
            ],
          ),
        ),

        const SizedBox(height: 18),
        _sectionLabel(context, 'Đối tác'),
        const SizedBox(height: 7),
        XnkCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _row(
                context,
                icon: Icons.business_rounded,
                color: AppColors.cobalt,
                title: 'Công ty của tôi (Bên A)',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const PartnersScreen(initialTab: 0)),
                ),
              ),
              _divider(context),
              _row(
                context,
                icon: Icons.factory_rounded,
                color: const Color(0xFF4F46E5),
                title: 'Nhà cung cấp',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const PartnersScreen(initialTab: 1)),
                ),
              ),
              _divider(context),
              _row(
                context,
                icon: Icons.groups_rounded,
                color: AppColors.emerald,
                title: 'Khách hàng',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const PartnersScreen(initialTab: 2)),
                ),
              ),
              _divider(context),
              _row(
                context,
                icon: Icons.directions_boat_rounded,
                color: const Color(0xFF0284C7),
                title: 'Hãng tàu & Forwarder',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const PartnersScreen(initialTab: 3)),
                ),
              ),
            ],
          ),
        ),

        const SizedBox(height: 18),
        _sectionLabel(context, 'Tài chính & Báo cáo'),
        const SizedBox(height: 7),
        XnkCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _row(
                context,
                icon: Icons.account_balance_wallet_rounded,
                color: AppColors.emerald,
                title: 'Tài chính & Phân bổ giá vốn',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const FinanceScreen()),
                ),
              ),
              _divider(context),
              _row(
                context,
                icon: Icons.bar_chart_rounded,
                color: AppColors.amber,
                title: 'Báo cáo XNK & Xuất CSV',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const ReportsScreen()),
                ),
              ),
              _divider(context),
              _row(
                context,
                icon: Icons.search_rounded,
                color: AppColors.cobalt,
                title: 'Tra cứu tổng hợp',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const GlobalSearchScreen()),
                ),
              ),
            ],
          ),
        ),

        const SizedBox(height: 18),
        _sectionLabel(context, 'Hệ thống'),
        const SizedBox(height: 7),
        XnkCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _row(
                context,
                icon: Icons.settings_rounded,
                color: const Color(0xFF4F46E5),
                title: 'Cấu hình doanh nghiệp',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const SystemSettingsScreen()),
                ),
              ),
              _divider(context),
              _row(
                context,
                icon: Icons.admin_panel_settings_rounded,
                color: AppColors.cobalt,
                title: 'Người dùng & Phân quyền',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const UsersRolesScreen()),
                ),
              ),
              _divider(context),
              _row(
                context,
                icon: Icons.history_rounded,
                color: AppColors.amber,
                title: 'Nhật ký thao tác',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const AuditLogsScreen()),
                ),
              ),
              _divider(context),
              _row(
                context,
                icon: Icons.storage_rounded,
                color: AppColors.emerald,
                title: 'Sao lưu PostgreSQL',
                onTap: () => Navigator.push(
                  context,
                  MaterialPageRoute(builder: (_) => const BackupScreen()),
                ),
              ),
            ],
          ),
        ),

        const SizedBox(height: 18),
        _sectionLabel(context, 'Ứng dụng'),
        const SizedBox(height: 7),
        XnkCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _row(
                context,
                icon: Icons.dns_rounded,
                color: AppColors.cobalt,
                title: 'Máy chủ API',
                trailingText: serverUrl
                    .replaceFirst('http://', '')
                    .replaceFirst('https://', ''),
                onTap: () => showServerConfigSheet(context, ref),
              ),
              _divider(context),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                child: Row(
                  children: [
                    _iconBadge(
                      isDark ? Icons.dark_mode_rounded : Icons.light_mode_rounded,
                      isDark ? const Color(0xFFF59E0B) : AppColors.amber,
                    ),
                    const SizedBox(width: 12),
                    const Expanded(
                      child: Text(
                        'Giao diện tối',
                        style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500),
                      ),
                    ),
                    Switch.adaptive(
                      value: isDark,
                      onChanged: (_) => ref.read(themeModeProvider.notifier).toggle(),
                    ),
                  ],
                ),
              ),
              _divider(context),
              _row(
                context,
                icon: Icons.logout_rounded,
                color: AppColors.crimson,
                title: 'Đăng xuất',
                titleColor: AppColors.crimson,
                showChevron: false,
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
          fontSize: 12.5,
          fontWeight: FontWeight.w700,
          color: AppColors.muted(context),
        ),
      ),
    );
  }

  Widget _divider(BuildContext context) =>
      Divider(height: 1, indent: 56, color: AppColors.border(context));

  Widget _iconBadge(IconData icon, Color color) {
    return Container(
      width: 30,
      height: 30,
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(8),
      ),
      child: Icon(icon, size: 17, color: color),
    );
  }

  Widget _row(
    BuildContext context, {
    required IconData icon,
    required Color color,
    required String title,
    String? trailingText,
    Color? titleColor,
    bool showChevron = true,
    required VoidCallback onTap,
  }) {
    return InkWell(
      onTap: onTap,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        child: Row(
          children: [
            _iconBadge(icon, color),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                title,
                style: TextStyle(
                  fontSize: 14,
                  fontWeight: FontWeight.w500,
                  color: titleColor ?? AppColors.text(context),
                ),
              ),
            ),
            if (trailingText != null) ...[
              const SizedBox(width: 8),
              ConstrainedBox(
                constraints: const BoxConstraints(maxWidth: 140),
                child: Text(
                  trailingText,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTheme.mono(
                    size: 11.5,
                    weight: FontWeight.w500,
                    color: AppColors.muted(context),
                  ),
                ),
              ),
            ],
            if (showChevron) ...[
              const SizedBox(width: 4),
              Icon(Icons.chevron_right_rounded,
                  size: 19, color: AppColors.muted(context)),
            ],
          ],
        ),
      ),
    );
  }
}
