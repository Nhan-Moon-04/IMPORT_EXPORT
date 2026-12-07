import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/services/app_update_service.dart';
import '../../core/services/app_update_sheet.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../notifications/notifications_screen.dart';
import '../orders/orders_screen.dart';
import '../partners/partners_screen.dart';
import '../reports/finance_screen.dart';
import '../reports/reports_screen.dart';
import '../search/global_search_screen.dart';
import '../shell/app_shell.dart';
import 'account_screens.dart';
import 'system_admin_screens.dart';

class MenuScreen extends ConsumerWidget {
  const MenuScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final auth = ref.watch(authProvider);
    final themeMode = ref.watch(themeModeProvider);
    final upd = ref.watch(appUpdateProvider);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Thêm'),
        actions: const [ShellActions()],
      ),
      body: ListView(
        padding: Sp.page,
        children: [
          PressScale(
            onTap: () => pushPage(context, const ProfileScreen()),
            child: Container(
              padding: const EdgeInsets.all(16),
              decoration: BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [c.heroStart, c.heroEnd],
                ),
                borderRadius: BorderRadius.circular(18),
                boxShadow: [
                  BoxShadow(
                    color: c.heroStart.withValues(alpha: 0.25),
                    blurRadius: 18,
                    offset: const Offset(0, 6),
                  ),
                ],
              ),
              child: Row(children: [
                Container(
                  width: 50,
                  height: 50,
                  alignment: Alignment.center,
                  decoration: BoxDecoration(
                    color: Colors.white.withValues(alpha: 0.16),
                    shape: BoxShape.circle,
                    border: Border.all(color: Colors.white.withValues(alpha: 0.35), width: 1.5),
                  ),
                  child: Text(auth.initials, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w700, fontSize: 17)),
                ),
                const SizedBox(width: 14),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(auth.fullName, style: context.tt.titleMedium?.copyWith(color: Colors.white, fontWeight: FontWeight.w700)),
                    const SizedBox(height: 2),
                    Text('@${auth.username} · ${auth.roleLabel}',
                        style: context.tt.bodySmall?.copyWith(color: Colors.white.withValues(alpha: 0.78))),
                  ]),
                ),
                Icon(Icons.chevron_right_rounded, size: 22, color: Colors.white.withValues(alpha: 0.8)),
              ]),
            ),
          ),
          XSection(
            title: 'Nghiệp vụ',
            child: InfoList([
              if (auth.can(Mod.shipments))
                XListRow(
                  icon: Icons.receipt_long_rounded,
                  iconColor: const Color(0xFF4F46E5),
                  title: 'Đơn mua / bán (PO · SO)',
                  showChevron: true,
                  onTap: () => pushPage(context, const OrdersScreen()),
                ),
              if (auth.can(Mod.partners)) ...[
                XListRow(
                  icon: Icons.factory_rounded,
                  iconColor: c.import,
                  title: 'Nhà cung cấp & khách hàng',
                  showChevron: true,
                  onTap: () => pushPage(context, const PartnersScreen(initialTab: 1)),
                ),
                XListRow(
                  icon: Icons.business_rounded,
                  iconColor: c.export,
                  title: 'Công ty của tôi (Bên A)',
                  showChevron: true,
                  onTap: () => pushPage(context, const PartnersScreen(initialTab: 0)),
                ),
              ],
              if (auth.can(Mod.reports)) ...[
                XListRow(
                  icon: Icons.bar_chart_rounded,
                  iconColor: c.primary,
                  title: 'Báo cáo xuất nhập khẩu',
                  showChevron: true,
                  onTap: () => pushPage(context, const ReportsScreen()),
                ),
                XListRow(
                  icon: Icons.account_balance_wallet_rounded,
                  iconColor: c.warn,
                  title: 'Tài chính & giá vốn',
                  showChevron: true,
                  onTap: () => pushPage(context, const FinanceScreen()),
                ),
              ],
              XListRow(
                icon: Icons.search_rounded,
                iconColor: c.textSub,
                title: 'Tra cứu tổng hợp',
                showChevron: true,
                onTap: () => pushPage(context, const GlobalSearchScreen()),
              ),
              XListRow(
                icon: Icons.notifications_active_rounded,
                iconColor: c.danger,
                title: 'Cảnh báo vận hành',
                showChevron: true,
                onTap: () => pushPage(context, const NotificationsScreen()),
              ),
            ]),
          ),
          if (auth.can(Mod.system))
            XSection(
              title: 'Quản trị hệ thống',
              child: InfoList([
                XListRow(
                  icon: Icons.tune_rounded,
                  iconColor: c.primary,
                  title: 'Cấu hình hệ thống',
                  showChevron: true,
                  onTap: () => pushPage(context, const SystemSettingsScreen()),
                ),
                XListRow(
                  icon: Icons.manage_accounts_rounded,
                  iconColor: c.export,
                  title: 'Người dùng & phân quyền',
                  showChevron: true,
                  onTap: () => pushPage(context, const UsersRolesScreen()),
                ),
                XListRow(
                  icon: Icons.history_rounded,
                  iconColor: const Color(0xFF4F46E5),
                  title: 'Nhật ký thao tác',
                  showChevron: true,
                  onTap: () => pushPage(context, const AuditLogsScreen()),
                ),
                XListRow(
                  icon: Icons.backup_rounded,
                  iconColor: c.warn,
                  title: 'Sao lưu & khôi phục DB',
                  showChevron: true,
                  onTap: () => pushPage(context, const BackupScreen()),
                ),
              ]),
            ),
          XSection(
            title: 'Tài khoản',
            child: InfoList([
              XListRow(
                icon: Icons.person_rounded,
                iconColor: c.primary,
                title: 'Hồ sơ cá nhân',
                showChevron: true,
                onTap: () => pushPage(context, const ProfileScreen()),
              ),
              XListRow(
                icon: Icons.key_rounded,
                iconColor: c.warn,
                title: 'Đổi mật khẩu',
                showChevron: true,
                onTap: () => pushPage(context, const ChangePasswordScreen()),
              ),
              XListRow(
                icon: Icons.verified_user_rounded,
                iconColor: c.export,
                title: 'Quyền riêng tư & dữ liệu cá nhân',
                showChevron: true,
                onTap: () => pushPage(context, const PrivacyScreen()),
              ),
              XListRow(
                icon: Icons.campaign_rounded,
                iconColor: const Color(0xFF4F46E5),
                title: 'Thông báo hệ thống',
                showChevron: true,
                onTap: () => pushPage(context, const AnnouncementsScreen()),
              ),
            ]),
          ),
          XSection(
            title: 'Ứng dụng',
            child: InfoList([
              Padding(
                padding: const EdgeInsets.fromLTRB(14, 12, 14, 12),
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Text('Giao diện', style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                  const SizedBox(height: 8),
                  XSegmented<ThemeMode>(
                    options: const [
                      (ThemeMode.light, 'Sáng'),
                      (ThemeMode.dark, 'Tối'),
                      (ThemeMode.system, 'Hệ thống'),
                    ],
                    selected: themeMode,
                    onChanged: (m) => ref.read(themeModeProvider.notifier).setMode(m),
                  ),
                ]),
              ),
              FutureBuilder<AppVersionInfo>(
                future: AppUpdateService.getCurrentVersion(),
                builder: (ctx, snap) {
                  final ver = snap.data?.shortLabel ?? '';
                  return XListRow(
                    icon: Icons.system_update_rounded,
                    iconColor: upd.hasUpdate ? c.export : c.primary,
                    title: 'Cập nhật ứng dụng',
                    subtitle: ver.isEmpty ? null : 'Phiên bản hiện tại $ver',
                    trailing: upd.hasUpdate
                        ? StatusChip('Mới ${upd.result?.latest?.versionName ?? ''}', tone: Tone.export, dense: true)
                        : null,
                    showChevron: true,
                    onTap: () => showAppUpdateSheet(context, ref),
                  );
                },
              ),
            ]),
          ),
          const SizedBox(height: 20),
          XButton(
            label: 'Đăng xuất',
            icon: Icons.logout_rounded,
            outlined: true,
            danger: true,
            onPressed: () async {
              final ok = await confirmAction(
                context,
                title: 'Đăng xuất khỏi IMEX N?',
                message: 'Bạn sẽ cần đăng nhập lại để tiếp tục sử dụng.',
                confirmLabel: 'Đăng xuất',
                danger: true,
              );
              if (ok) await ref.read(authProvider.notifier).logout();
            },
          ),
        ],
      ),
    );
  }
}
