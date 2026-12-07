import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/services/app_update_service.dart';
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
    final themeMode = ref.watch(themeModeProvider);
    final updateState = ref.watch(appUpdateProvider);
    final isDark = themeMode == ThemeMode.dark;
    final updateTrailing = updateState.hasUpdate
        ? 'Mới v${updateState.result!.latest!.versionName}'
        : (updateState.result?.current.shortLabel ?? 'Kiểm tra');

    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 36),
      children: [
        // Signature Maritime User Identity Card
        Container(
          decoration: BoxDecoration(
            color: AppColors.navy,
            borderRadius: BorderRadius.circular(14),
            border: Border.all(
              color: const Color(0xFF284A73).withValues(alpha: 0.7),
              width: 0.9,
            ),
          ),
          clipBehavior: Clip.antiAlias,
          child: Material(
            color: Colors.transparent,
            child: InkWell(
              onTap: () {
                HapticFeedback.selectionClick();
                pushXnkScreen(context, const AccountProfileScreen());
              },
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
                child: Row(
                  children: [
                    Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        color: AppColors.ocean,
                        borderRadius: BorderRadius.circular(12),
                        border: Border.all(
                          color: const Color(0xFF5CB5F7).withValues(alpha: 0.4),
                        ),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        auth.fullName.isNotEmpty
                            ? auth.fullName[0].toUpperCase()
                            : 'U',
                        style: AppTheme.display(
                          color: Colors.white,
                          size: 18,
                          weight: FontWeight.w800,
                        ),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Flexible(
                                child: Text(
                                  auth.fullName,
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                  style: AppTheme.display(
                                    size: 15,
                                    weight: FontWeight.w700,
                                    color: Colors.white,
                                  ),
                                ),
                              ),
                              const SizedBox(width: 8),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                    horizontal: 7, vertical: 2),
                                decoration: BoxDecoration(
                                  color: Colors.white.withValues(alpha: 0.12),
                                  borderRadius: BorderRadius.circular(5),
                                ),
                                child: Text(
                                  auth.roleName,
                                  style: const TextStyle(
                                    fontSize: 10.2,
                                    fontWeight: FontWeight.w700,
                                    color: Color(0xFF9EC0E2),
                                  ),
                                ),
                              ),
                            ],
                          ),
                          const SizedBox(height: 3),
                          Text(
                            auth.email.isNotEmpty
                                ? auth.email
                                : '@${auth.username}',
                            style: const TextStyle(
                              fontSize: 12,
                              color: Color(0xFF93B3D6),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const Icon(
                      LucideIcons.chevronRight,
                      size: 18,
                      color: Color(0xFF93B3D6),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),

        const SizedBox(height: 18),
        _sectionLabel(context, 'ĐỐI TÁC & THÔNG TIN DOANH NGHIỆP'),
        const SizedBox(height: 7),
        XnkCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _row(
                context,
                icon: LucideIcons.building2,
                color: AppColors.ocean,
                title: 'Công ty của tôi (Bên A)',
                onTap: () => pushXnkScreen(
                    context, const PartnersScreen(initialTab: 0)),
              ),
              _divider(context),
              _row(
                context,
                icon: LucideIcons.factory,
                color: const Color(0xFF3B5BDB),
                title: 'Danh bạ Nhà cung cấp',
                onTap: () => pushXnkScreen(
                    context, const PartnersScreen(initialTab: 1)),
              ),
              _divider(context),
              _row(
                context,
                icon: LucideIcons.users,
                color: AppColors.emerald,
                title: 'Danh bạ Khách hàng',
                onTap: () => pushXnkScreen(
                    context, const PartnersScreen(initialTab: 2)),
              ),
              _divider(context),
              _row(
                context,
                icon: LucideIcons.ship,
                color: const Color(0xFF0284C7),
                title: 'Hãng tàu & Forwarder',
                onTap: () => pushXnkScreen(
                    context, const PartnersScreen(initialTab: 3)),
              ),
            ],
          ),
        ),

        const SizedBox(height: 18),
        _sectionLabel(context, 'TÀI CHÍNH, BÁO CÁO & TRA CỨU'),
        const SizedBox(height: 7),
        XnkCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _row(
                context,
                icon: LucideIcons.wallet,
                color: AppColors.emerald,
                title: 'Tài chính & Phân bổ giá vốn',
                onTap: () => pushXnkScreen(context, const FinanceScreen()),
              ),
              _divider(context),
              _row(
                context,
                icon: LucideIcons.chartBar,
                color: AppColors.amber,
                title: 'Báo cáo XNK & Xuất CSV',
                onTap: () => pushXnkScreen(context, const ReportsScreen()),
              ),
              _divider(context),
              _row(
                context,
                icon: LucideIcons.search,
                color: AppColors.ocean,
                title: 'Tra cứu tổng hợp',
                onTap: () => pushXnkScreen(context, const GlobalSearchScreen()),
              ),
              _divider(context),
              _row(
                context,
                icon: LucideIcons.bell,
                color: AppColors.crimson,
                title: 'Thông báo tự động & Nhắc việc',
                onTap: () =>
                    pushXnkScreen(context, const NotificationsScreen()),
              ),
            ],
          ),
        ),

        const SizedBox(height: 18),
        _sectionLabel(context, 'QUẢN TRỊ HỆ THỐNG'),
        const SizedBox(height: 7),
        XnkCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _row(
                context,
                icon: LucideIcons.settings,
                color: AppColors.ocean,
                title: 'Cấu hình doanh nghiệp',
                onTap: () =>
                    pushXnkScreen(context, const SystemSettingsScreen()),
              ),
              _divider(context),
              _row(
                context,
                icon: LucideIcons.shield,
                color: const Color(0xFF3B5BDB),
                title: 'Người dùng & Phân quyền',
                onTap: () => pushXnkScreen(context, const UsersRolesScreen()),
              ),
              _divider(context),
              _row(
                context,
                icon: LucideIcons.history,
                color: AppColors.amber,
                title: 'Nhật ký thao tác (Audit Log)',
                onTap: () => pushXnkScreen(context, const AuditLogsScreen()),
              ),
              _divider(context),
              _row(
                context,
                icon: LucideIcons.database,
                color: AppColors.emerald,
                title: 'Sao lưu PostgreSQL',
                onTap: () => pushXnkScreen(context, const BackupScreen()),
              ),
            ],
          ),
        ),

        const SizedBox(height: 18),
        _sectionLabel(context, 'ỨNG DỤNG'),
        const SizedBox(height: 7),
        XnkCard(
          padding: EdgeInsets.zero,
          child: Column(
            children: [
              _row(
                context,
                icon: LucideIcons.download,
                color: updateState.hasUpdate ? AppColors.emerald : AppColors.ocean,
                title: 'Cập nhật ứng dụng',
                trailingText: updateTrailing,
                onTap: () => showAppUpdateSheet(context, ref),
              ),
              _divider(context),
              Padding(
                padding:
                    const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
                child: Row(
                  children: [
                    _iconBadge(
                      context,
                      isDark ? LucideIcons.moon : LucideIcons.sun,
                      AppColors.amber,
                    ),
                    const SizedBox(width: 12),
                    const Expanded(
                      child: Text(
                        'Giao diện tối (Dark Mode)',
                        style: TextStyle(
                            fontSize: 13.8, fontWeight: FontWeight.w500),
                      ),
                    ),
                    Switch.adaptive(
                      value: isDark,
                      onChanged: (_) =>
                          ref.read(themeModeProvider.notifier).toggle(),
                    ),
                  ],
                ),
              ),
              _divider(context),
              _row(
                context,
                icon: LucideIcons.logOut,
                color: AppColors.crimson,
                title: 'Đăng xuất tài khoản',
                titleColor: AppColors.danger(context),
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
          fontSize: 11,
          fontWeight: FontWeight.w800,
          letterSpacing: 0.6,
          color: AppColors.muted(context),
        ),
      ),
    );
  }

  Widget _divider(BuildContext context) =>
      Divider(height: 1, indent: 56, color: AppColors.border(context));

  Widget _iconBadge(BuildContext context, IconData icon, Color color) {
    final adaptive = AppColors.adaptive(context, color);
    return Container(
      width: 31,
      height: 31,
      decoration: BoxDecoration(
        color: adaptive.withValues(
            alpha: AppColors.isDark(context) ? 0.17 : 0.11),
        borderRadius: BorderRadius.circular(8.5),
      ),
      child: Icon(icon, size: 16, color: adaptive),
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
      onTap: () {
        HapticFeedback.selectionClick();
        onTap();
      },
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        child: Row(
          children: [
            _iconBadge(context, icon, color),
            const SizedBox(width: 12),
            Expanded(
              child: Text(
                title,
                style: TextStyle(
                  fontSize: 13.8,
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
                    size: 11.2,
                    weight: FontWeight.w500,
                    color: AppColors.muted(context),
                  ),
                ),
              ),
            ],
            if (showChevron) ...[
              const SizedBox(width: 4),
              Icon(LucideIcons.chevronRight,
                  size: 17, color: AppColors.muted(context)),
            ],
          ],
        ),
      ),
    );
  }
}
