import 'dart:io';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';

/// Client-side Appearance & Personalization Studio (saved locally in SharedPreferences — zero backend impact).
class AppearanceScreen extends ConsumerWidget {
  const AppearanceScreen({super.key});

  Future<void> _pickPrimaryColor(BuildContext context, WidgetRef ref, AppearanceState app) async {
    await RgbColorPickerSheet.show(
      context: context,
      title: 'Màu chủ đạo ứng dụng',
      initialColor: app.primaryColor,
      defaultColor: AppearanceState.defaultPrimary,
      previewBuilder: (picked, grad) => Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: grad),
          borderRadius: BorderRadius.circular(20),
          boxShadow: [
            BoxShadow(color: picked.withValues(alpha: 0.30), blurRadius: 16, offset: const Offset(0, 6)),
          ],
        ),
        child: Row(children: [
          Container(
            width: 44,
            height: 44,
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.18),
              borderRadius: BorderRadius.circular(14),
            ),
            child: const Icon(LucideIcons.ship, color: Colors.white, size: 22),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              const Text('IMEX N · Xem trước màu', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 15)),
              const SizedBox(height: 2),
              Text(
                'Nút bấm, thanh điều hướng & biểu đồ tự đồng bộ',
                style: TextStyle(color: Colors.white.withValues(alpha: 0.84), fontSize: 12),
              ),
            ]),
          ),
        ]),
      ),
      onApply: (col, hex) async {
        await ref.read(appearanceProvider.notifier).setPrimaryColor(col);
        if (context.mounted) showSnack(context, 'Đã đổi màu chủ đạo sang $hex');
      },
    );
  }

  Future<void> _pickHeaderColor(BuildContext context, WidgetRef ref, AppearanceState app) async {
    await RgbColorPickerSheet.show(
      context: context,
      title: 'Màu nền Header Trang chủ',
      initialColor: app.headerMode == HeaderBackdropMode.color ? app.headerColor : app.primaryColor,
      defaultColor: app.primaryColor,
      resetLabel: 'Đồng bộ màu chủ đạo',
      onReset: () async {
        await ref.read(appearanceProvider.notifier).setHeaderSync();
        if (context.mounted) showSnack(context, 'Đã đồng bộ nền Header với màu chủ đạo');
      },
      previewBuilder: (picked, grad) => ClipRRect(
        borderRadius: BorderRadius.circular(20),
        child: Container(
          height: 112,
          padding: const EdgeInsets.all(16),
          decoration: BoxDecoration(
            gradient: LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: grad),
          ),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: Colors.white.withValues(alpha: 0.22),
                border: Border.all(color: Colors.white54),
              ),
              child: const Icon(LucideIcons.user, color: Colors.white, size: 18),
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                Text('Chào buổi tối', style: TextStyle(color: Colors.white.withValues(alpha: 0.82), fontSize: 11.5)),
                const Text('IMEX N Header', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 16)),
              ]),
            ),
          ]),
        ),
      ),
      onApply: (col, hex) async {
        await ref.read(appearanceProvider.notifier).setHeaderColor(col);
        if (context.mounted) showSnack(context, 'Đã cập nhật màu nền Header ($hex)');
      },
    );
  }

  Future<void> _pickHeaderImage(BuildContext context, WidgetRef ref, String userName) async {
    try {
      final result = await FilePicker.platform.pickFiles(type: FileType.image);
      final rawPath = result?.files.single.path;
      if (rawPath == null || rawPath.isEmpty || !context.mounted) return;
      final croppedPath = await pushPage<String>(
        context,
        HeaderImageCropScreen(imageFile: File(rawPath), userName: userName),
      );
      if (croppedPath != null && croppedPath.isNotEmpty) {
        await ref.read(appearanceProvider.notifier).setHeaderImage(croppedPath);
        if (context.mounted) showSnack(context, 'Đã áp dụng ảnh nền Header tuỳ chỉnh');
      }
    } catch (e) {
      if (context.mounted) showSnack(context, 'Không chọn được ảnh: $e', error: true);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final app = ref.watch(appearanceProvider);
    final auth = ref.watch(authProvider);
    final c = context.c;
    final notifier = ref.read(appearanceProvider.notifier);

    return Scaffold(
      appBar: AppBar(
        title: const Text('Giao diện & Cá nhân hóa'),
        actions: [
          TextButton(
            onPressed: () async {
              final ok = await confirmAction(
                context,
                title: 'Khôi phục giao diện mặc định?',
                message: 'Màu sắc, ảnh nền Header, phông chữ và thanh điều hướng sẽ trở về mặc định.',
                confirmLabel: 'Khôi phục',
              );
              if (ok) {
                await notifier.resetDefaults();
                if (context.mounted) showSnack(context, 'Đã khôi phục giao diện mặc định');
              }
            },
            child: const Text('Đặt lại'),
          ),
        ],
      ),
      body: XConstrainedBody(
        maxWidth: 760,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 36),
          children: [
            // Live Hero Preview Card
            Container(
              decoration: BoxDecoration(
                borderRadius: BorderRadius.circular(24),
                boxShadow: [BoxShadow(color: c.cardShadow, blurRadius: 18, offset: const Offset(0, 6))],
              ),
              child: ClipRRect(
                borderRadius: BorderRadius.circular(24),
                child: Column(children: [
                  AppHeaderBackdrop(
                    height: 112,
                    borderRadius: BorderRadius.zero,
                    padding: const EdgeInsets.fromLTRB(16, 16, 16, 14),
                    child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Container(
                        width: 40,
                        height: 40,
                        alignment: Alignment.center,
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: Colors.white.withValues(alpha: 0.22),
                          border: Border.all(color: Colors.white54, width: 1.4),
                        ),
                        child: Text(auth.initials, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800)),
                      ),
                      const SizedBox(width: 11),
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
                          Text('Xem trước trực tiếp', style: TextStyle(color: Colors.white.withValues(alpha: 0.82), fontSize: 11.5)),
                          Text(
                            auth.fullName,
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w800, fontSize: 16),
                          ),
                        ]),
                      ),
                      Container(
                        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
                        decoration: BoxDecoration(
                          color: Colors.white.withValues(alpha: 0.20),
                          borderRadius: BorderRadius.circular(Sp.rPill),
                        ),
                        child: Text(
                          app.primaryHex,
                          style: AppTheme.num(size: 11, weight: FontWeight.w700, color: Colors.white),
                        ),
                      ),
                    ]),
                  ),
                  Container(
                    color: c.surface,
                    padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                    child: Row(children: [
                      StatusChip(app.fontStyle.label, tone: Tone.primary, icon: LucideIcons.type, dense: true),
                      const SizedBox(width: 8),
                      StatusChip(
                        app.navStyle == AppNavStyle.floating ? 'Navbar Nổi' : 'Navbar Cố định',
                        tone: Tone.export,
                        dense: true,
                      ),
                      const Spacer(),
                      Text(
                        app.compactCards ? 'Thẻ gọn' : 'Thẻ thoáng',
                        style: context.tt.labelSmall?.copyWith(color: c.muted),
                      ),
                    ]),
                  ),
                ]),
              ),
            ),

            // 1. Light / Dark / System
            XSection(
              title: 'Chế độ sáng / tối',
              child: Padding(
                padding: const EdgeInsets.all(14),
                child: XSegmented<ThemeMode>(
                  options: const [
                    (ThemeMode.light, 'Sáng'),
                    (ThemeMode.dark, 'Tối'),
                    (ThemeMode.system, 'Hệ thống'),
                  ],
                  selected: app.themeMode,
                  onChanged: notifier.setThemeMode,
                ),
              ),
            ),

            // 2. Primary Accent Color (Presets + Full RGB Picker)
            XSection(
              title: 'Màu chủ đạo',
              child: Padding(
                padding: const EdgeInsets.all(15),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Wrap(
                    spacing: 10,
                    runSpacing: 10,
                    children: [
                      for (final p in RgbColorPickerSheet.presets)
                        GestureDetector(
                          onTap: () => notifier.setPrimaryColor(p.color),
                          child: AnimatedContainer(
                            duration: const Duration(milliseconds: 160),
                            width: 38,
                            height: 38,
                            decoration: BoxDecoration(
                              color: p.color,
                              borderRadius: BorderRadius.circular(13),
                              border: app.primaryColorValue == p.color.toARGB32()
                                  ? Border.all(color: c.text, width: 2.5)
                                  : null,
                              boxShadow: [
                                BoxShadow(
                                  color: p.color.withValues(alpha: 0.25),
                                  blurRadius: 8,
                                  offset: const Offset(0, 3),
                                ),
                              ],
                            ),
                            child: app.primaryColorValue == p.color.toARGB32()
                                ? const Icon(LucideIcons.check, color: Colors.white, size: 17)
                                : null,
                          ),
                        ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  SizedBox(
                    width: double.infinity,
                    child: OutlinedButton.icon(
                      onPressed: () => _pickPrimaryColor(context, ref, app),
                      icon: Icon(LucideIcons.palette, size: 17, color: c.primary),
                      label: Text('Chọn màu RGB tuỳ ý (${app.primaryHex})'),
                    ),
                  ),
                ]),
              ),
            ),

            // 3. Header Background (Sync / Custom RGB / Custom Photo with Studio Cropper)
            XSection(
              title: 'Nền đầu trang (Trang chủ & Đăng nhập)',
              child: InfoList([
                XListRow(
                  icon: LucideIcons.sparkles,
                  iconColor: c.primary,
                  title: 'Đồng bộ màu chủ đạo',
                  subtitle: 'Gradient tự động chuyển sắc theo màu chủ đạo',
                  trailing: app.headerMode == HeaderBackdropMode.sync
                      ? Icon(LucideIcons.circleCheck, size: 20, color: c.primary)
                      : null,
                  onTap: notifier.setHeaderSync,
                ),
                XListRow(
                  icon: LucideIcons.paintbrush,
                  iconColor: c.accent,
                  title: 'Màu gradient riêng',
                  subtitle: app.headerMode == HeaderBackdropMode.color
                      ? 'Đang dùng màu ${app.headerHex}'
                      : 'Chọn dải màu RGB riêng cho phần đầu trang',
                  trailing: app.headerMode == HeaderBackdropMode.color
                      ? Container(
                          width: 24,
                          height: 24,
                          decoration: BoxDecoration(
                            color: app.headerColor,
                            shape: BoxShape.circle,
                            border: Border.all(color: c.surface, width: 2),
                          ),
                        )
                      : null,
                  showChevron: true,
                  onTap: () => _pickHeaderColor(context, ref, app),
                ),
                XListRow(
                  icon: LucideIcons.image,
                  iconColor: c.export,
                  title: 'Ảnh nền tuỳ chỉnh',
                  subtitle: app.hasHeaderImage
                      ? 'Đang dùng ảnh cá nhân · Chạm để đổi ảnh hoặc căn khung'
                      : 'Tải ảnh từ máy · Hỗ trợ kéo chọn vùng, xoay, lật ngang/dọc',
                  trailing: app.hasHeaderImage
                      ? IconButton(
                          tooltip: 'Xoá ảnh nền',
                          icon: Icon(LucideIcons.trash2, size: 17, color: c.danger),
                          onPressed: () async {
                            await notifier.clearHeaderImage();
                            if (context.mounted) showSnack(context, 'Đã xoá ảnh nền tuỳ chỉnh');
                          },
                        )
                      : null,
                  showChevron: !app.hasHeaderImage,
                  onTap: () => _pickHeaderImage(context, ref, auth.fullName),
                ),
              ]),
            ),

            // 4. Navigation Bar Style
            XSection(
              title: 'Thanh điều hướng (Navbar)',
              child: InfoList([
                for (final st in AppNavStyle.values)
                  XListRow(
                    icon: st == AppNavStyle.floating ? LucideIcons.panelBottom : LucideIcons.dock,
                    iconColor: app.navStyle == st ? c.primary : c.muted,
                    title: st.label,
                    subtitle: st.subtitle,
                    trailing: app.navStyle == st ? Icon(LucideIcons.circleCheck, size: 20, color: c.primary) : null,
                    onTap: () => notifier.setNavStyle(st),
                  ),
              ]),
            ),

            // 5. Typography & Layout Density
            XSection(
              title: 'Phông chữ & Bố cục',
              child: InfoList([
                for (final f in AppFontStyle.values)
                  XListRow(
                    icon: LucideIcons.type,
                    iconColor: app.fontStyle == f ? c.primary : c.muted,
                    title: f.label,
                    subtitle: f.subtitle,
                    trailing: app.fontStyle == f ? Icon(LucideIcons.circleCheck, size: 20, color: c.primary) : null,
                    onTap: () => notifier.setFontStyle(f),
                  ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 15),
                  child: XSwitchRow(
                    title: 'Chế độ thẻ gọn (ERP mật độ cao)',
                    subtitle: 'Thu nhỏ khoảng đệm thẻ để hiển thị nhiều dòng hơn',
                    value: app.compactCards,
                    onChanged: notifier.setCompactCards,
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 15),
                  child: XSwitchRow(
                    title: 'Ẩn tổng kim ngạch ở Trang chủ',
                    subtitle: 'Che số tiền thành •••••••• khi mở máy nơi đông người',
                    value: app.hideAmounts,
                    onChanged: (_) => notifier.toggleHideAmounts(),
                  ),
                ),
              ]),
            ),
          ],
        ),
      ),
    );
  }
}
