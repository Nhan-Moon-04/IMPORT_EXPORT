import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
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
          XCard(
            onTap: () => pushPage(context, const ProfileScreen()),
            child: Row(children: [
              XAvatar(auth.initials, size: 48),
              const SizedBox(width: 14),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(auth.fullName, style: context.tt.titleMedium),
                  Text('@${auth.username} · ${auth.roleLabel}',
                      style: context.tt.bodySmall?.copyWith(color: c.muted)),
                ]),
              ),
              Icon(LucideIcons.chevronRight, size: 18, color: c.muted),
            ]),
          ),
          XSection(
            title: 'Nghiệp vụ',
            child: InfoList([
              if (auth.can(Mod.shipments))
                XListRow(
                  icon: LucideIcons.clipboardList,
                  iconColor: c.primary,
                  title: 'Đơn mua / bán (PO · SO)',
                  showChevron: true,
                  onTap: () => pushPage(context, const OrdersScreen()),
                ),
              if (auth.can(Mod.partners)) ...[
                XListRow(
                  icon: LucideIcons.factory,
                  iconColor: c.import,
                  title: 'Nhà cung cấp & khách hàng',
                  showChevron: true,
                  onTap: () => pushPage(context, const PartnersScreen(initialTab: 1)),
                ),
                XListRow(
                  icon: LucideIcons.building2,
                  iconColor: c.export,
                  title: 'Công ty của tôi (Bên A)',
                  showChevron: true,
                  onTap: () => pushPage(context, const PartnersScreen(initialTab: 0)),
                ),
              ],
              if (auth.can(Mod.reports)) ...[
                XListRow(
                  icon: LucideIcons.barChart3,
                  iconColor: c.primary,
                  title: 'Báo cáo xuất nhập khẩu',
                  showChevron: true,
                  onTap: () => pushPage(context, const ReportsScreen()),
                ),
                XListRow(
                  icon: LucideIcons.wallet,
                  iconColor: c.warn,
                  title: 'Tài chính & giá vốn',
                  showChevron: true,
                  onTap: () => pushPage(context, const FinanceScreen()),
                ),
              ],
              XListRow(
                icon: LucideIcons.search,
                title: 'Tra cứu tổng hợp',
                showChevron: true,
                onTap: () => pushPage(context, const GlobalSearchScreen()),
              ),
              XListRow(
                icon: LucideIcons.bell,
                iconColor: c.warn,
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
                  icon: LucideIcons.slidersHorizontal,
                  iconColor: c.primary,
                  title: 'Cấu hình hệ thống',
                  showChevron: true,
                  onTap: () => pushPage(context, const SystemSettingsScreen()),
                ),
                XListRow(
                  icon: LucideIcons.users,
                  iconColor: c.export,
                  title: 'Người dùng & phân quyền',
                  showChevron: true,
                  onTap: () => pushPage(context, const UsersRolesScreen()),
                ),
                XListRow(
                  icon: LucideIcons.scrollText,
                  title: 'Nhật ký thao tác',
                  showChevron: true,
                  onTap: () => pushPage(context, const AuditLogsScreen()),
                ),
                XListRow(
                  icon: LucideIcons.databaseBackup,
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
                icon: LucideIcons.userCog,
                title: 'Hồ sơ cá nhân',
                showChevron: true,
                onTap: () => pushPage(context, const ProfileScreen()),
              ),
              XListRow(
                icon: LucideIcons.keyRound,
                title: 'Đổi mật khẩu',
                showChevron: true,
                onTap: () => pushPage(context, const ChangePasswordScreen()),
              ),
              XListRow(
                icon: LucideIcons.shieldCheck,
                title: 'Quyền riêng tư & dữ liệu cá nhân',
                showChevron: true,
                onTap: () => pushPage(context, const PrivacyScreen()),
              ),
              XListRow(
                icon: LucideIcons.megaphone,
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
                    icon: LucideIcons.download,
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
            icon: LucideIcons.logOut,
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
