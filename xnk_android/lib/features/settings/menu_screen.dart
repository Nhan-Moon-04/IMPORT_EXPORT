import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/config/server_config.dart';
import '../../core/services/app_update_service.dart';
import '../../core/services/app_update_sheet.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../orders/orders_screen.dart';
import '../partners/partners_screen.dart';
import '../reports/finance_screen.dart';
import '../reports/reports_screen.dart';
import '../shell/app_shell.dart';
import 'account_screens.dart';
import 'appearance_screen.dart';
import 'system_admin_screens.dart';

class MenuScreen extends ConsumerWidget {
  const MenuScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final c = context.c;
    final dark = context.isDark;
    final auth = ref.watch(authProvider);
    final app = ref.watch(appearanceProvider);
    final upd = ref.watch(appUpdateProvider);
    final host = Uri.tryParse(kProductionServerUrl)?.host ?? kProductionServerUrl;

    final modules = <_ModuleCardData>[
      if (auth.can(Mod.shipments))
        _ModuleCardData(
          icon: LucideIcons.clipboardList,
          color: c.accent,
          bg: c.accentSoft,
          title: 'Đơn PO / SO',
          subtitle: 'Mua hàng & bán hàng',
          onTap: () => pushPage(context, const OrdersScreen()),
        ),
      if (auth.can(Mod.partners))
        _ModuleCardData(
          icon: LucideIcons.building2,
          color: c.import,
          bg: c.importSoft,
          title: 'Đối tác & Bên A',
          subtitle: 'NCC, khách hàng, hãng tàu',
          onTap: () => pushPage(context, const PartnersScreen(initialTab: 1)),
        ),
      if (auth.can(Mod.reports))
        _ModuleCardData(
          icon: LucideIcons.chartColumn,
          color: c.export,
          bg: c.exportSoft,
          title: 'Báo cáo XNK',
          subtitle: 'Thống kê & xuất CSV',
          onTap: () => pushPage(context, const ReportsScreen()),
        ),
      if (auth.can(Mod.reports))
        _ModuleCardData(
          icon: LucideIcons.wallet,
          color: c.warn,
          bg: c.warnSoft,
          title: 'Tài chính & Giá vốn',
          subtitle: 'Thanh toán & phân bổ',
          onTap: () => pushPage(context, const FinanceScreen()),
        ),
    ];

    return Scaffold(
      appBar: AppBar(
        title: const Text('Danh mục & Cài đặt'),
        actions: const [ShellActions()],
      ),
      body: XConstrainedBody(
        maxWidth: 780,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 114),
          children: [
            // Dynamic Brand / Photo Profile Hero Card
            PressScale(
              onTap: () => pushPage(context, const ProfileScreen()),
              child: Container(
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(22),
                  boxShadow: [
                    BoxShadow(
                      color: c.primaryDark.withValues(alpha: dark ? 0.30 : 0.16),
                      blurRadius: 18,
                      offset: const Offset(0, 6),
                    ),
                  ],
                ),
                child: AppHeaderBackdrop(
                  borderRadius: BorderRadius.circular(22),
                  padding: const EdgeInsets.all(16),
                  child: Row(children: [
                    Container(
                      width: 50,
                      height: 50,
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: Colors.white.withValues(alpha: 0.20),
                        border: Border.all(color: Colors.white.withValues(alpha: 0.55), width: 1.6),
                      ),
                      child: Text(
                        auth.initials,
                        style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 17),
                      ),
                    ),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(
                          auth.fullName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: context.tt.titleMedium?.copyWith(color: Colors.white, fontSize: 16.5),
                        ),
                        const SizedBox(height: 3),
                        Text(
                          '@${auth.username} · ${auth.roleLabel}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: context.tt.bodySmall?.copyWith(color: Colors.white.withValues(alpha: 0.84)),
                        ),
                      ]),
                    ),
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 6),
                      decoration: BoxDecoration(
                        color: Colors.white.withValues(alpha: 0.20),
                        borderRadius: BorderRadius.circular(Sp.rPill),
                      ),
                      child: const Row(mainAxisSize: MainAxisSize.min, children: [
                        Text('Hồ sơ', style: TextStyle(color: Colors.white, fontSize: 12, fontWeight: FontWeight.w700)),
                        SizedBox(width: 3),
                        Icon(LucideIcons.chevronRight, size: 14, color: Colors.white),
                      ]),
                    ),
                  ]),
                ),
              ),
            ),

            // 2-Column Visual Module Hub
            if (modules.isNotEmpty)
              XSection(
                title: 'Nghiệp vụ',
                boxed: false,
                child: LayoutBuilder(builder: (ctx, box) {
                  final cols = box.maxWidth >= 560 ? 4 : 2;
                  final rows = <Widget>[];
                  for (var i = 0; i < modules.length; i += cols) {
                    if (i > 0) rows.add(const SizedBox(height: 11));
                    rows.add(Row(children: [
                      for (var j = 0; j < cols; j++) ...[
                        if (j > 0) const SizedBox(width: 11),
                        Expanded(
                          child: i + j < modules.length
                              ? _ModuleCard(data: modules[i + j])
                              : const SizedBox.shrink(),
                        ),
                      ],
                    ]));
                  }
                  return Column(children: rows);
                }),
              ),

            // Personalization & Appearance Hub
            XSection(
              title: 'Giao diện & Cá nhân hóa',
              child: InfoList([
                Padding(
                  padding: const EdgeInsets.fromLTRB(15, 13, 15, 13),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Text('Chế độ hiển thị', style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                    const SizedBox(height: 10),
                    XSegmented<ThemeMode>(
                      options: const [
                        (ThemeMode.light, 'Sáng'),
                        (ThemeMode.dark, 'Tối'),
                        (ThemeMode.system, 'Hệ thống'),
                      ],
                      selected: app.themeMode,
                      onChanged: (m) => ref.read(appearanceProvider.notifier).setThemeMode(m),
                    ),
                  ]),
                ),
                XListRow(
                  icon: LucideIcons.palette,
                  iconColor: c.primary,
                  title: 'Màu sắc, ảnh nền & phông chữ',
                  subtitle: '${app.primaryHex} · ${app.headerSummary} · ${app.fontStyle.label}',
                  trailing: Container(
                    width: 24,
                    height: 24,
                    decoration: BoxDecoration(
                      color: app.primaryColor,
                      shape: BoxShape.circle,
                      border: Border.all(color: c.surface, width: 2),
                      boxShadow: [BoxShadow(color: app.primaryColor.withValues(alpha: 0.35), blurRadius: 6)],
                    ),
                  ),
                  showChevron: true,
                  onTap: () => pushPage(context, const AppearanceScreen()),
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
                    subtitle: 'Tỷ giá, cảnh báo ETA & thông tin công ty',
                    showChevron: true,
                    onTap: () => pushPage(context, const SystemSettingsScreen()),
                  ),
                  XListRow(
                    icon: LucideIcons.users,
                    iconColor: c.export,
                    title: 'Người dùng & phân quyền',
                    subtitle: 'Tài khoản, vai trò & ma trận RBAC',
                    showChevron: true,
                    onTap: () => pushPage(context, const UsersRolesScreen()),
                  ),
                  XListRow(
                    icon: LucideIcons.history,
                    iconColor: c.accent,
                    title: 'Nhật ký thao tác',
                    subtitle: 'Lịch sử tạo, sửa, xoá & so sánh JSON',
                    showChevron: true,
                    onTap: () => pushPage(context, const AuditLogsScreen()),
                  ),
                  XListRow(
                    icon: LucideIcons.databaseBackup,
                    iconColor: c.warn,
                    title: 'Sao lưu & khôi phục DB',
                    subtitle: 'Bản sao PostgreSQL trên VPS & R2',
                    showChevron: true,
                    onTap: () => pushPage(context, const BackupScreen()),
                  ),
                ]),
              ),

            XSection(
              title: 'Tài khoản & Bảo mật',
              child: InfoList([
                XListRow(
                  icon: LucideIcons.keyRound,
                  iconColor: c.warn,
                  title: 'Đổi mật khẩu',
                  showChevron: true,
                  onTap: () => pushPage(context, const ChangePasswordScreen()),
                ),
                XListRow(
                  icon: LucideIcons.shieldCheck,
                  iconColor: c.export,
                  title: 'Quyền riêng tư & dữ liệu cá nhân',
                  showChevron: true,
                  onTap: () => pushPage(context, const PrivacyScreen()),
                ),
                XListRow(
                  icon: LucideIcons.megaphone,
                  iconColor: c.accent,
                  title: 'Thông báo hệ thống',
                  showChevron: true,
                  onTap: () => pushPage(context, const AnnouncementsScreen()),
                ),
              ]),
            ),

            XSection(
              title: 'Ứng dụng & Đồng bộ',
              child: InfoList([
                XListRow(
                  icon: LucideIcons.server,
                  iconColor: c.export,
                  title: 'Máy chủ đồng bộ',
                  subtitle: host,
                  trailing: const StatusChip('HTTPS', tone: Tone.export, dense: true),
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
      ),
    );
  }
}

class _ModuleCardData {
  final IconData icon;
  final Color color;
  final Color bg;
  final String title;
  final String subtitle;
  final VoidCallback onTap;
  const _ModuleCardData({
    required this.icon,
    required this.color,
    required this.bg,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });
}

class _ModuleCard extends StatelessWidget {
  final _ModuleCardData data;
  const _ModuleCard({required this.data});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return PressScale(
      onTap: data.onTap,
      child: XCard(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: data.bg,
              borderRadius: BorderRadius.circular(14),
            ),
            child: Icon(data.icon, size: 21, color: data.color),
          ),
          const SizedBox(height: 12),
          Text(
            data.title,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: context.tt.titleSmall?.copyWith(color: c.text),
          ),
          const SizedBox(height: 2),
          Text(
            data.subtitle,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: context.tt.bodySmall?.copyWith(color: c.muted, fontSize: 11.5),
          ),
        ]),
      ),
    );
  }
}
