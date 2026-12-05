import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../config/server_config.dart';
import '../theme/app_theme.dart';

void showXnkSnack(
  BuildContext context,
  String message, {
  bool isError = false,
  bool isSuccess = false,
}) {
  if (!context.mounted) return;
  ScaffoldMessenger.of(context).hideCurrentSnackBar();
  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(
      content: Row(
        children: [
          Icon(
            isError
                ? Icons.error_outline_rounded
                : isSuccess
                    ? Icons.check_circle_outline_rounded
                    : Icons.info_outline_rounded,
            color: Colors.white,
            size: 18,
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(color: Colors.white, fontSize: 13.5),
            ),
          ),
        ],
      ),
      backgroundColor: isError
          ? AppColors.crimson
          : isSuccess
              ? AppColors.emerald
              : AppColors.ink,
      behavior: SnackBarBehavior.floating,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      duration: Duration(seconds: isError ? 4 : 2),
    ),
  );
}

Future<bool> showXnkConfirm(
  BuildContext context, {
  required String title,
  required String message,
  String confirmLabel = 'Xác nhận',
  String cancelLabel = 'Hủy',
  bool isDanger = false,
}) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title, style: const TextStyle(fontSize: 16.5, fontWeight: FontWeight.w700)),
      content: Text(message, style: const TextStyle(fontSize: 14, height: 1.45)),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      actions: [
        TextButton(
          onPressed: () => Navigator.pop(ctx, false),
          child: Text(cancelLabel),
        ),
        FilledButton(
          style: isDanger
              ? FilledButton.styleFrom(backgroundColor: AppColors.crimson)
              : null,
          onPressed: () => Navigator.pop(ctx, true),
          child: Text(confirmLabel),
        ),
      ],
    ),
  );
  return ok == true;
}

class XnkCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color? color;
  final Color? accentStripColor;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry? margin;

  const XnkCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(14),
    this.color,
    this.accentStripColor,
    this.onTap,
    this.margin,
  });

  @override
  Widget build(BuildContext context) {
    final bg = color ?? AppColors.surface(context);
    final border = AppColors.border(context);
    Widget inner = Padding(padding: padding, child: child);

    if (accentStripColor != null) {
      inner = Container(
        decoration: BoxDecoration(
          border: Border(left: BorderSide(color: accentStripColor!, width: 3.5)),
        ),
        child: inner,
      );
    }

    return Container(
      margin: margin,
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(14),
        border: Border.all(color: border),
      ),
      clipBehavior: Clip.antiAlias,
      child: onTap != null
          ? Material(
              color: Colors.transparent,
              child: InkWell(onTap: onTap, child: inner),
            )
          : inner,
    );
  }
}

class StatusPill extends StatelessWidget {
  final String label;
  final Color color;
  final IconData? icon;
  final bool dot;

  const StatusPill({
    super.key,
    required this.label,
    required this.color,
    this.icon,
    this.dot = false,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3.5),
      decoration: BoxDecoration(
        color: color.withValues(alpha: isDark ? 0.18 : 0.11),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: color.withValues(alpha: 0.28)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (dot) ...[
            Container(
              width: 6,
              height: 6,
              decoration: BoxDecoration(color: color, shape: BoxShape.circle),
            ),
            const SizedBox(width: 5),
          ] else if (icon != null) ...[
            Icon(icon, size: 12, color: color),
            const SizedBox(width: 4),
          ],
          Text(
            label,
            style: TextStyle(
              fontSize: 11.5,
              fontWeight: FontWeight.w600,
              color: color,
              height: 1.15,
            ),
          ),
        ],
      ),
    );
  }
}

class MonoTag extends StatelessWidget {
  final String text;
  final Color? color;
  final Color? bgColor;

  const MonoTag(this.text, {super.key, this.color, this.bgColor});

  @override
  Widget build(BuildContext context) {
    final c = color ?? AppColors.primary(context);
    final bg = bgColor ?? AppColors.primarySoft(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 3),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(color: c.withValues(alpha: 0.22)),
      ),
      child: Text(
        text,
        style: AppTheme.mono(size: 11.5, weight: FontWeight.w700, color: c),
      ),
    );
  }
}

class SectionHeader extends StatelessWidget {
  final String title;
  final String? actionLabel;
  final VoidCallback? onAction;

  const SectionHeader({
    super.key,
    required this.title,
    this.actionLabel,
    this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          title,
          style: TextStyle(
            fontSize: 15,
            fontWeight: FontWeight.w700,
            color: AppColors.text(context),
          ),
        ),
        if (actionLabel != null && onAction != null)
          TextButton(
            onPressed: onAction,
            style: TextButton.styleFrom(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              minimumSize: Size.zero,
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
            child: Text(
              actionLabel!,
              style: TextStyle(
                fontSize: 13,
                fontWeight: FontWeight.w600,
                color: AppColors.primary(context),
              ),
            ),
          ),
      ],
    );
  }
}

class SearchFilterBar extends StatelessWidget {
  final TextEditingController controller;
  final String hint;
  final ValueChanged<String> onChanged;
  final Widget? trailing;

  const SearchFilterBar({
    super.key,
    required this.controller,
    required this.hint,
    required this.onChanged,
    this.trailing,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(
          child: TextField(
            controller: controller,
            onChanged: onChanged,
            style: const TextStyle(fontSize: 13.5),
            decoration: InputDecoration(
              hintText: hint,
              prefixIcon: Icon(Icons.search_rounded, size: 19, color: AppColors.muted(context)),
              suffixIcon: controller.text.isNotEmpty
                  ? IconButton(
                      icon: const Icon(Icons.close_rounded, size: 18),
                      onPressed: () {
                        controller.clear();
                        onChanged('');
                      },
                    )
                  : null,
              contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
            ),
          ),
        ),
        if (trailing != null) ...[
          const SizedBox(width: 8),
          trailing!,
        ],
      ],
    );
  }
}

class EmptyPlaceholder extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? subtitle;
  final String? actionLabel;
  final VoidCallback? onAction;

  const EmptyPlaceholder({
    super.key,
    required this.icon,
    required this.title,
    this.subtitle,
    this.actionLabel,
    this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 56,
              height: 56,
              decoration: BoxDecoration(
                color: AppColors.subtle(context),
                shape: BoxShape.circle,
                border: Border.all(color: AppColors.border(context)),
              ),
              child: Icon(icon, size: 26, color: AppColors.muted(context)),
            ),
            const SizedBox(height: 14),
            Text(
              title,
              textAlign: TextAlign.center,
              style: TextStyle(
                fontSize: 15,
                fontWeight: FontWeight.w700,
                color: AppColors.text(context),
              ),
            ),
            if (subtitle != null) ...[
              const SizedBox(height: 6),
              Text(
                subtitle!,
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 13, color: AppColors.muted(context), height: 1.4),
              ),
            ],
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: 16),
              FilledButton(onPressed: onAction, child: Text(actionLabel!)),
            ],
          ],
        ),
      ),
    );
  }
}

class ErrorRetryView extends StatelessWidget {
  final String message;
  final VoidCallback onRetry;

  const ErrorRetryView({
    super.key,
    required this.message,
    required this.onRetry,
  });

  @override
  Widget build(BuildContext context) {
    return EmptyPlaceholder(
      icon: Icons.cloud_off_rounded,
      title: 'Không tải được dữ liệu',
      subtitle: message,
      actionLabel: 'Thử lại',
      onAction: onRetry,
    );
  }
}

class KeyValueRow extends StatelessWidget {
  final String label;
  final String value;
  final bool mono;
  final Color? valueColor;

  const KeyValueRow({
    super.key,
    required this.label,
    required this.value,
    this.mono = false,
    this.valueColor,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 126,
            child: Text(
              label,
              style: TextStyle(fontSize: 12.5, color: AppColors.muted(context)),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              value.isEmpty ? '—' : value,
              textAlign: TextAlign.right,
              style: mono
                  ? AppTheme.mono(
                      size: 12.5,
                      weight: FontWeight.w600,
                      color: valueColor ?? AppColors.text(context),
                    )
                  : TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: valueColor ?? AppColors.text(context),
                    ),
            ),
          ),
        ],
      ),
    );
  }
}

Future<void> showServerConfigSheet(BuildContext context, WidgetRef ref) async {
  final ctrl = TextEditingController(text: ref.read(serverConfigProvider));
  ServerPingResult? ping;
  bool testing = false;

  await showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    showDragHandle: true,
    builder: (ctx) {
      return StatefulBuilder(
        builder: (ctx, setModal) {
          return Padding(
            padding: EdgeInsets.fromLTRB(
              20,
              4,
              20,
              MediaQuery.of(ctx).viewInsets.bottom + 24,
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text(
                    'Cấu hình máy chủ API (Local / VPS)',
                    style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Chọn cấu hình Local để kiểm thử ngay hoặc nhập domain VPS khi triển khai.',
                    style: TextStyle(fontSize: 13, color: AppColors.muted(ctx)),
                  ),
                  const SizedBox(height: 14),
                  ...kServerPresets.map((p) {
                    final selected = ctrl.text.trim() == p.url;
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(11),
                        onTap: () => setModal(() {
                          ctrl.text = p.url;
                          ping = null;
                        }),
                        child: Container(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                          decoration: BoxDecoration(
                            color: selected
                                ? AppColors.primarySoft(ctx)
                                : AppColors.subtle(ctx),
                            borderRadius: BorderRadius.circular(11),
                            border: Border.all(
                              color: selected
                                  ? AppColors.primary(ctx)
                                  : AppColors.border(ctx),
                            ),
                          ),
                          child: Row(
                            children: [
                              Icon(
                                selected
                                    ? Icons.radio_button_checked_rounded
                                    : Icons.radio_button_off_rounded,
                                size: 19,
                                color: selected
                                    ? AppColors.primary(ctx)
                                    : AppColors.muted(ctx),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      p.label,
                                      style: const TextStyle(
                                          fontSize: 13.5, fontWeight: FontWeight.w700),
                                    ),
                                    Text(
                                      '${p.url} — ${p.subtitle}',
                                      style: TextStyle(
                                          fontSize: 11.5, color: AppColors.muted(ctx)),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    );
                  }),
                  const SizedBox(height: 8),
                  TextField(
                    controller: ctrl,
                    keyboardType: TextInputType.url,
                    style: AppTheme.mono(size: 13),
                    decoration: const InputDecoration(
                      labelText: 'Địa chỉ API Backend',
                      hintText: 'http://127.0.0.1:5000 hoặc https://api.domain.com',
                      prefixIcon: Icon(Icons.dns_outlined, size: 19),
                    ),
                    onChanged: (_) => setModal(() => ping = null),
                  ),
                  if (ping != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(10),
                      decoration: BoxDecoration(
                        color: ping!.reachable
                            ? AppColors.emeraldBg(ctx)
                            : AppColors.crimsonBg(ctx),
                        borderRadius: BorderRadius.circular(10),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            ping!.reachable
                                ? Icons.check_circle_rounded
                                : Icons.error_rounded,
                            size: 18,
                            color: ping!.reachable
                                ? AppColors.emerald
                                : AppColors.crimson,
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              ping!.message,
                              style: TextStyle(
                                fontSize: 12.5,
                                fontWeight: FontWeight.w600,
                                color: ping!.reachable
                                    ? AppColors.emerald
                                    : AppColors.crimson,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                  const SizedBox(height: 16),
                  Row(
                    children: [
                      Expanded(
                        child: OutlinedButton.icon(
                          onPressed: testing
                              ? null
                              : () async {
                                  setModal(() => testing = true);
                                  final r = await ServerConfigNotifier.testConnection(
                                      ctrl.text);
                                  setModal(() {
                                    testing = false;
                                    ping = r;
                                  });
                                },
                          icon: testing
                              ? const SizedBox(
                                  width: 14,
                                  height: 14,
                                  child: CircularProgressIndicator(strokeWidth: 2),
                                )
                              : const Icon(Icons.network_check_rounded, size: 18),
                          label: const Text('Kiểm tra'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: FilledButton.icon(
                          onPressed: () async {
                            await ref
                                .read(serverConfigProvider.notifier)
                                .setServerUrl(ctrl.text);
                            if (ctx.mounted) Navigator.pop(ctx);
                            if (context.mounted) {
                              showXnkSnack(
                                context,
                                'Đã lưu máy chủ: ${ref.read(serverConfigProvider)}',
                                isSuccess: true,
                              );
                            }
                          },
                          icon: const Icon(Icons.save_rounded, size: 18),
                          label: const Text('Lưu cấu hình'),
                        ),
                      ),
                    ],
                  ),
                ],
              ),
            ),
          );
        },
      );
    },
  );
}
