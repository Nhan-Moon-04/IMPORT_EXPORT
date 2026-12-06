import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:shimmer/shimmer.dart';
import '../config/server_config.dart';
import '../theme/app_theme.dart';

/// Smooth route helper for consistent push animations
Future<T?> pushXnkScreen<T>(BuildContext context, Widget page) {
  return Navigator.push<T>(
    context,
    MaterialPageRoute<T>(builder: (_) => page),
  );
}

/// Signature IMEX N Architectural Brand Mark (Matches Web Sidebar Emblem)
class XnkBrandMark extends StatelessWidget {
  final double size;
  final bool darkSurface;

  const XnkBrandMark({
    super.key,
    this.size = 34,
    this.darkSurface = true,
  });

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: darkSurface ? AppColors.ocean : AppColors.navy,
        borderRadius: BorderRadius.circular(size * 0.28),
        border: Border.all(
          color: darkSurface
              ? const Color(0xFF5CB5F7).withValues(alpha: 0.38)
              : AppColors.ocean.withValues(alpha: 0.25),
          width: 1,
        ),
      ),
      child: Icon(
        LucideIcons.ship,
        size: size * 0.52,
        color: Colors.white,
      ),
    );
  }
}

void showXnkSnack(
  BuildContext context,
  String message, {
  bool isError = false,
  bool isSuccess = false,
}) {
  if (!context.mounted) return;
  if (isError) {
    HapticFeedback.heavyImpact();
  } else if (isSuccess) {
    HapticFeedback.lightImpact();
  }
  ScaffoldMessenger.of(context).hideCurrentSnackBar();
  ScaffoldMessenger.of(context).showSnackBar(
    SnackBar(
      content: Row(
        children: [
          Container(
            width: 26,
            height: 26,
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.16),
              borderRadius: BorderRadius.circular(7),
            ),
            child: Icon(
              isError
                  ? LucideIcons.circleAlert
                  : isSuccess
                      ? LucideIcons.circleCheck
                      : LucideIcons.sparkles,
              color: Colors.white,
              size: 15,
            ),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 13,
                fontWeight: FontWeight.w500,
                height: 1.35,
              ),
            ),
          ),
        ],
      ),
      backgroundColor: isError
          ? AppColors.crimson
          : isSuccess
              ? AppColors.emerald
              : AppColors.navy,
      behavior: SnackBarBehavior.floating,
      elevation: 6,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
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
  HapticFeedback.selectionClick();
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) {
      final accent = isDanger ? AppColors.danger(ctx) : AppColors.primary(ctx);
      final accentBg =
          isDanger ? AppColors.crimsonBg(ctx) : AppColors.primarySoft(ctx);
      return AlertDialog(
        contentPadding: const EdgeInsets.fromLTRB(20, 14, 20, 6),
        actionsPadding: const EdgeInsets.fromLTRB(16, 8, 16, 16),
        title: Row(
          children: [
            Container(
              width: 34,
              height: 34,
              decoration: BoxDecoration(
                color: accentBg,
                borderRadius: BorderRadius.circular(9),
              ),
              child: Icon(
                isDanger ? LucideIcons.triangleAlert : LucideIcons.circleCheck,
                size: 18,
                color: accent,
              ),
            ),
            const SizedBox(width: 11),
            Expanded(
              child: Text(
                title,
                style: AppTheme.display(
                  size: 15.5,
                  weight: FontWeight.w700,
                  color: AppColors.text(ctx),
                ),
              ),
            ),
          ],
        ),
        content: Text(
          message,
          style: TextStyle(
            fontSize: 13.3,
            height: 1.48,
            color: AppColors.textSub(ctx),
          ),
        ),
        actions: [
          OutlinedButton(
            style: OutlinedButton.styleFrom(minimumSize: const Size(76, 40)),
            onPressed: () => Navigator.pop(ctx, false),
            child: Text(cancelLabel),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              minimumSize: const Size(88, 40),
              backgroundColor: isDanger
                  ? AppColors.crimson
                  : AppColors.primaryButton(ctx),
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: Text(confirmLabel),
          ),
        ],
      );
    },
  );
  return ok == true;
}

/// Precision Hairline Ledger Card (Matches Web `.card` & top-cap / left-strip accents)
class XnkCard extends StatelessWidget {
  final Widget child;
  final EdgeInsetsGeometry padding;
  final Color? color;
  final Color? accentStripColor;
  final Color? topCapColor;
  final VoidCallback? onTap;
  final EdgeInsetsGeometry? margin;
  final double radius;

  const XnkCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(14),
    this.color,
    this.accentStripColor,
    this.topCapColor,
    this.onTap,
    this.margin,
    this.radius = 12,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = AppColors.isDark(context);
    final bg = color ?? AppColors.surface(context);
    final border = AppColors.border(context);
    Widget inner = Padding(padding: padding, child: child);

    if (accentStripColor != null) {
      inner = Container(
        decoration: BoxDecoration(
          border: Border(
            left: BorderSide(
              color: AppColors.adaptive(context, accentStripColor!),
              width: 3,
            ),
          ),
        ),
        child: inner,
      );
    }

    if (topCapColor != null) {
      inner = Container(
        decoration: BoxDecoration(
          border: Border(
            top: BorderSide(
              color: AppColors.adaptive(context, topCapColor!),
              width: 2.2,
            ),
          ),
        ),
        child: inner,
      );
    }

    return Container(
      margin: margin,
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(radius),
        border: Border.all(color: border, width: 0.9),
        boxShadow: isDark
            ? null
            : const [
                BoxShadow(
                  color: Color(0x090C1D33),
                  blurRadius: 10,
                  offset: Offset(0, 2),
                ),
              ],
      ),
      clipBehavior: Clip.antiAlias,
      child: onTap != null
          ? Material(
              color: Colors.transparent,
              child: InkWell(
                onTap: () {
                  HapticFeedback.selectionClick();
                  onTap!();
                },
                child: inner,
              ),
            )
          : inner,
    );
  }
}

/// Web-Matched Sectioned Form Block ("1. THÔNG TIN CHUNG" + Lucide icon badge)
class XnkFormSection extends StatelessWidget {
  final String title;
  final String? subtitle;
  final IconData icon;
  final Widget? trailing;
  final Widget child;
  final EdgeInsetsGeometry? margin;

  const XnkFormSection({
    super.key,
    required this.title,
    this.subtitle,
    required this.icon,
    this.trailing,
    required this.child,
    this.margin,
  });

  @override
  Widget build(BuildContext context) {
    return XnkCard(
      margin: margin ?? const EdgeInsets.only(bottom: 12),
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
            decoration: BoxDecoration(
              color: AppColors.subtle(context),
              border: Border(
                bottom: BorderSide(color: AppColors.border(context), width: 0.8),
              ),
            ),
            child: Row(
              children: [
                Container(
                  width: 26,
                  height: 26,
                  decoration: BoxDecoration(
                    color: AppColors.primarySoft(context),
                    borderRadius: BorderRadius.circular(7),
                  ),
                  child: Icon(icon, size: 14, color: AppColors.primary(context)),
                ),
                const SizedBox(width: 9),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        title.toUpperCase(),
                        style: TextStyle(
                          fontSize: 11.5,
                          fontWeight: FontWeight.w800,
                          letterSpacing: 0.45,
                          color: AppColors.text(context),
                        ),
                      ),
                      if (subtitle != null && subtitle!.isNotEmpty) ...[
                        const SizedBox(height: 1),
                        Text(
                          subtitle!,
                          style: TextStyle(
                            fontSize: 11,
                            color: AppColors.muted(context),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                ?trailing,
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.all(14),
            child: child,
          ),
        ],
      ),
    );
  }
}

/// Crisp Field Eyebrow Label (Matches Web Form Labels)
class XnkFieldLabel extends StatelessWidget {
  final String text;
  final bool required;

  const XnkFieldLabel(this.text, {super.key, this.required = false});

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 5),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            text,
            style: TextStyle(
              fontSize: 12,
              fontWeight: FontWeight.w600,
              color: AppColors.textSub(context),
            ),
          ),
          if (required)
            Text(
              ' *',
              style: TextStyle(
                fontSize: 12,
                fontWeight: FontWeight.w700,
                color: AppColors.danger(context),
              ),
            ),
        ],
      ),
    );
  }
}

/// Web-Matched Recessed Segmented Control (Replaces chunky Material SegmentedButton)
class XnkSegmentedControl<T> extends StatelessWidget {
  final List<({T value, String label, IconData? icon})> items;
  final T selected;
  final ValueChanged<T> onChanged;
  final bool compact;

  const XnkSegmentedControl({
    super.key,
    required this.items,
    required this.selected,
    required this.onChanged,
    this.compact = false,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = AppColors.isDark(context);
    return Container(
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(
        color: AppColors.tray(context),
        borderRadius: BorderRadius.circular(10),
        border: Border.all(
          color: AppColors.border(context).withValues(alpha: 0.8),
          width: 0.8,
        ),
      ),
      child: Row(
        children: items.map((item) {
          final active = item.value == selected;
          return Expanded(
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () {
                if (!active) {
                  HapticFeedback.selectionClick();
                  onChanged(item.value);
                }
              },
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                curve: Curves.easeOutCubic,
                padding: EdgeInsets.symmetric(
                  horizontal: 8,
                  vertical: compact ? 6.5 : 8.5,
                ),
                decoration: BoxDecoration(
                  color: active ? AppColors.surface(context) : Colors.transparent,
                  borderRadius: BorderRadius.circular(7.5),
                  boxShadow: active && !isDark
                      ? const [
                          BoxShadow(
                            color: Color(0x140C1D33),
                            blurRadius: 4,
                            offset: Offset(0, 1),
                          ),
                        ]
                      : null,
                ),
                child: Row(
                  mainAxisAlignment: MainAxisAlignment.center,
                  children: [
                    if (item.icon != null) ...[
                      Icon(
                        item.icon,
                        size: compact ? 13 : 14.5,
                        color: active
                            ? AppColors.primary(context)
                            : AppColors.muted(context),
                      ),
                      const SizedBox(width: 5),
                    ],
                    Flexible(
                      child: Text(
                        item.label,
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: TextStyle(
                          fontSize: compact ? 11.8 : 12.6,
                          fontWeight: active ? FontWeight.w700 : FontWeight.w600,
                          color: active
                              ? AppColors.primary(context)
                              : AppColors.textSub(context),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          );
        }).toList(),
      ),
    );
  }
}

/// Flagship Structured Bottom Sheet Header (Lucide Badge + Title + Subtitle + Close)
class XnkSheetHeader extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? subtitle;
  final Color? accent;

  const XnkSheetHeader({
    super.key,
    required this.icon,
    required this.title,
    this.subtitle,
    this.accent,
  });

  @override
  Widget build(BuildContext context) {
    final c = accent != null
        ? AppColors.adaptive(context, accent!)
        : AppColors.primary(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(
        children: [
          Row(
            children: [
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: c.withValues(alpha: AppColors.isDark(context) ? 0.18 : 0.1),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, size: 18, color: c),
              ),
              const SizedBox(width: 11),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      title,
                      style: AppTheme.display(
                        size: 16,
                        weight: FontWeight.w700,
                        color: AppColors.text(context),
                      ),
                    ),
                    if (subtitle != null && subtitle!.isNotEmpty) ...[
                      const SizedBox(height: 1.5),
                      Text(
                        subtitle!,
                        style: TextStyle(
                          fontSize: 12,
                          color: AppColors.muted(context),
                        ),
                      ),
                    ],
                  ],
                ),
              ),
              IconButton(
                onPressed: () => Navigator.pop(context),
                icon: Icon(LucideIcons.x, size: 18, color: AppColors.muted(context)),
                style: IconButton.styleFrom(
                  backgroundColor: AppColors.subtle(context),
                  minimumSize: const Size(32, 32),
                  padding: EdgeInsets.zero,
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          Divider(height: 1, color: AppColors.border(context)),
        ],
      ),
    );
  }
}

/// Smooth Shimmer List Skeleton (Replaces raw CircularProgressIndicator)
class XnkShimmerList extends StatelessWidget {
  final int count;
  final double itemHeight;

  const XnkShimmerList({
    super.key,
    this.count = 5,
    this.itemHeight = 96,
  });

  @override
  Widget build(BuildContext context) {
    final isDark = AppColors.isDark(context);
    final base = isDark ? const Color(0xFF162338) : const Color(0xFFE3EAF2);
    final highlight = isDark ? const Color(0xFF223452) : const Color(0xFFF4F7FB);

    return Shimmer.fromColors(
      baseColor: base,
      highlightColor: highlight,
      period: const Duration(milliseconds: 1300),
      child: ListView.separated(
        physics: const NeverScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(14, 14, 14, 24),
        itemCount: count,
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (_, _) => Container(
          height: itemHeight,
          decoration: BoxDecoration(
            color: AppColors.surface(context),
            borderRadius: BorderRadius.circular(12),
          ),
        ),
      ),
    );
  }
}

/// Dashboard Shimmer Skeleton
class XnkDashboardSkeleton extends StatelessWidget {
  const XnkDashboardSkeleton({super.key});

  @override
  Widget build(BuildContext context) {
    final isDark = AppColors.isDark(context);
    final base = isDark ? const Color(0xFF162338) : const Color(0xFFE2E9F2);
    final highlight = isDark ? const Color(0xFF223452) : const Color(0xFFF5F8FC);

    Widget box(double h, {double r = 12}) => Container(
          height: h,
          decoration: BoxDecoration(
            color: Colors.white,
            borderRadius: BorderRadius.circular(r),
          ),
        );

    return Shimmer.fromColors(
      baseColor: base,
      highlightColor: highlight,
      child: ListView(
        physics: const NeverScrollableScrollPhysics(),
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
        children: [
          box(148, r: 16),
          const SizedBox(height: 12),
          Row(
            children: [
              Expanded(child: box(62)),
              const SizedBox(width: 10),
              Expanded(child: box(62)),
            ],
          ),
          const SizedBox(height: 10),
          Row(
            children: [
              Expanded(child: box(68)),
              const SizedBox(width: 10),
              Expanded(child: box(68)),
            ],
          ),
          const SizedBox(height: 14),
          box(220, r: 14),
          const SizedBox(height: 14),
          box(94),
          const SizedBox(height: 10),
          box(94),
        ],
      ),
    );
  }
}

/// Crisp adaptive semantic status pill (100% Dark Mode contrast parity!)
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
    final isDark = AppColors.isDark(context);
    final c = AppColors.adaptive(context, color);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7.5, vertical: 3.5),
      decoration: BoxDecoration(
        color: c.withValues(alpha: isDark ? 0.17 : 0.10),
        borderRadius: BorderRadius.circular(6),
        border: Border.all(
          color: c.withValues(alpha: isDark ? 0.30 : 0.18),
          width: 0.7,
        ),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (dot) ...[
            Container(
              width: 5.5,
              height: 5.5,
              decoration: BoxDecoration(color: c, shape: BoxShape.circle),
            ),
            const SizedBox(width: 5),
          ] else if (icon != null) ...[
            Icon(icon, size: 11.5, color: c),
            const SizedBox(width: 4),
          ],
          Flexible(
            child: Text(
              label,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: TextStyle(
                fontSize: 11,
                fontWeight: FontWeight.w700,
                color: c,
                height: 1.12,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Crisp monospace identifier tag (Shipment Code, SKU, Invoice, HS Code)
class MonoTag extends StatelessWidget {
  final String text;
  final Color? color;
  final Color? bgColor;

  const MonoTag(this.text, {super.key, this.color, this.bgColor});

  @override
  Widget build(BuildContext context) {
    final c = color != null
        ? AppColors.adaptive(context, color!)
        : AppColors.primary(context);
    final bg = bgColor ?? c.withValues(alpha: AppColors.isDark(context) ? 0.16 : 0.09);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7.5, vertical: 3.5),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(6),
        border: Border.all(
          color: c.withValues(alpha: AppColors.isDark(context) ? 0.28 : 0.16),
          width: 0.7,
        ),
      ),
      child: Text(
        text,
        style: AppTheme.mono(size: 11.5, weight: FontWeight.w700, color: c),
      ),
    );
  }
}

/// Horizontal Underline Tab Strip (Matches Web `.ntx-subbar` horizontal tabs)
class UnderlineTabStrip extends StatelessWidget {
  final List<String> labels;
  final List<int?>? badges;
  final int selectedIndex;
  final ValueChanged<int> onChanged;

  const UnderlineTabStrip({
    super.key,
    required this.labels,
    this.badges,
    required this.selectedIndex,
    required this.onChanged,
  });

  @override
  Widget build(BuildContext context) {
    final primary = AppColors.primary(context);
    final muted = AppColors.muted(context);

    return SizedBox(
      height: 43,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: const EdgeInsets.symmetric(horizontal: 14),
        itemCount: labels.length,
        separatorBuilder: (_, _) => const SizedBox(width: 20),
        itemBuilder: (_, i) {
          final active = selectedIndex == i;
          final badge =
              (badges != null && i < badges!.length) ? badges![i] : null;
          return GestureDetector(
            behavior: HitTestBehavior.opaque,
            onTap: () {
              if (!active) {
                HapticFeedback.selectionClick();
                onChanged(i);
              }
            },
            child: Column(
              mainAxisAlignment: MainAxisAlignment.end,
              children: [
                Row(
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      labels[i],
                      style: TextStyle(
                        fontSize: 13.2,
                        fontWeight: active ? FontWeight.w700 : FontWeight.w500,
                        color: active ? primary : muted,
                      ),
                    ),
                    if (badge != null && badge > 0) ...[
                      const SizedBox(width: 5),
                      Container(
                        padding: const EdgeInsets.symmetric(
                            horizontal: 5.5, vertical: 1.5),
                        decoration: BoxDecoration(
                          color: active
                              ? AppColors.primaryButton(context)
                              : AppColors.crimson,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: Text(
                          '$badge',
                          style: const TextStyle(
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            color: Colors.white,
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 9),
                AnimatedContainer(
                  duration: const Duration(milliseconds: 190),
                  curve: Curves.easeOutCubic,
                  height: 2.5,
                  width: active ? 30 : 0,
                  decoration: BoxDecoration(
                    color: primary,
                    borderRadius: BorderRadius.circular(2),
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// Compact Pill Floating Action Button (Deep Maritime Ocean)
class CompactFab extends StatelessWidget {
  final VoidCallback? onPressed;
  final IconData icon;
  final String label;

  const CompactFab({
    super.key,
    required this.onPressed,
    this.icon = LucideIcons.plus,
    required this.label,
  });

  @override
  Widget build(BuildContext context) {
    final disabled = onPressed == null;
    final bg = disabled
        ? AppColors.muted(context).withValues(alpha: 0.45)
        : AppColors.primaryButton(context);
    return Material(
      color: bg,
      borderRadius: BorderRadius.circular(999),
      elevation: disabled ? 0 : 5,
      shadowColor: AppColors.navy.withValues(alpha: 0.35),
      child: InkWell(
        borderRadius: BorderRadius.circular(999),
        onTap: disabled
            ? null
            : () {
                HapticFeedback.lightImpact();
                onPressed!();
              },
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 11.5),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              Icon(icon, size: 17, color: Colors.white),
              const SizedBox(width: 7),
              Text(
                label,
                style: const TextStyle(
                  color: Colors.white,
                  fontSize: 13,
                  fontWeight: FontWeight.w700,
                  letterSpacing: -0.1,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

class SectionHeader extends StatelessWidget {
  final String title;
  final String? actionLabel;
  final VoidCallback? onAction;
  final IconData? icon;

  const SectionHeader({
    super.key,
    required this.title,
    this.actionLabel,
    this.onAction,
    this.icon,
  });

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        if (icon != null) ...[
          Icon(icon, size: 15.5, color: AppColors.primary(context)),
          const SizedBox(width: 7),
        ],
        Expanded(
          child: Text(
            title,
            style: AppTheme.display(
              size: 14.5,
              weight: FontWeight.w700,
              color: AppColors.text(context),
            ),
          ),
        ),
        if (actionLabel != null && onAction != null)
          InkWell(
            borderRadius: BorderRadius.circular(6),
            onTap: () {
              HapticFeedback.selectionClick();
              onAction!();
            },
            child: Padding(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 3),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Text(
                    actionLabel!,
                    style: TextStyle(
                      fontSize: 12.2,
                      fontWeight: FontWeight.w700,
                      color: AppColors.primary(context),
                    ),
                  ),
                  const SizedBox(width: 2),
                  Icon(
                    LucideIcons.chevronRight,
                    size: 14,
                    color: AppColors.primary(context),
                  ),
                ],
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
          child: SizedBox(
            height: 41,
            child: TextField(
              controller: controller,
              onChanged: onChanged,
              style: const TextStyle(fontSize: 13.2),
              decoration: InputDecoration(
                hintText: hint,
                prefixIcon: Icon(
                  LucideIcons.search,
                  size: 16.5,
                  color: AppColors.muted(context),
                ),
                prefixIconConstraints: const BoxConstraints(minWidth: 38),
                suffixIcon: controller.text.isNotEmpty
                    ? IconButton(
                        icon: Icon(
                          LucideIcons.x,
                          size: 15,
                          color: AppColors.muted(context),
                        ),
                        onPressed: () {
                          controller.clear();
                          onChanged('');
                        },
                      )
                    : null,
                contentPadding:
                    const EdgeInsets.symmetric(horizontal: 10, vertical: 0),
              ),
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
                color: AppColors.primarySoft(context),
                borderRadius: BorderRadius.circular(16),
                border: Border.all(
                  color: AppColors.primary(context).withValues(alpha: 0.16),
                ),
              ),
              child: Icon(icon, size: 24, color: AppColors.primary(context)),
            ),
            const SizedBox(height: 14),
            Text(
              title,
              textAlign: TextAlign.center,
              style: AppTheme.display(
                size: 15,
                weight: FontWeight.w700,
                color: AppColors.text(context),
              ),
            ),
            if (subtitle != null) ...[
              const SizedBox(height: 6),
              Text(
                subtitle!,
                textAlign: TextAlign.center,
                style: TextStyle(
                  fontSize: 12.6,
                  color: AppColors.muted(context),
                  height: 1.45,
                ),
              ),
            ],
            if (actionLabel != null && onAction != null) ...[
              const SizedBox(height: 16),
              FilledButton.icon(
                onPressed: onAction,
                icon: const Icon(LucideIcons.refreshCw, size: 15),
                label: Text(actionLabel!),
              ),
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
      icon: LucideIcons.wifi,
      title: 'Không tải được dữ liệu',
      subtitle: message,
      actionLabel: 'Thử kết nối lại',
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
    final vc = valueColor != null
        ? AppColors.adaptive(context, valueColor!)
        : AppColors.text(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 5.5),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          SizedBox(
            width: 124,
            child: Text(
              label,
              style: TextStyle(
                fontSize: 12.4,
                fontWeight: FontWeight.w500,
                color: AppColors.muted(context),
              ),
            ),
          ),
          const SizedBox(width: 8),
          Expanded(
            child: Text(
              value.isEmpty ? '—' : value,
              textAlign: TextAlign.right,
              style: mono
                  ? AppTheme.mono(size: 12.5, weight: FontWeight.w600, color: vc)
                  : TextStyle(
                      fontSize: 13,
                      fontWeight: FontWeight.w600,
                      color: vc,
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
              18,
              0,
              18,
              MediaQuery.of(ctx).viewInsets.bottom + 24,
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const XnkSheetHeader(
                    icon: LucideIcons.server,
                    title: 'Máy chủ API (Local / LAN / VPS)',
                    subtitle: 'Chuyển nhanh giữa máy chủ nội bộ Docker và VPS.',
                  ),
                  ...kServerPresets.map((p) {
                    final selected = ctrl.text.trim() == p.url;
                    return Padding(
                      padding: const EdgeInsets.only(bottom: 8),
                      child: InkWell(
                        borderRadius: BorderRadius.circular(11),
                        onTap: () {
                          HapticFeedback.selectionClick();
                          setModal(() {
                            ctrl.text = p.url;
                            ping = null;
                          });
                        },
                        child: Container(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 12, vertical: 10.5),
                          decoration: BoxDecoration(
                            color: selected
                                ? AppColors.primarySoft(ctx)
                                : AppColors.subtle(ctx),
                            borderRadius: BorderRadius.circular(11),
                            border: Border.all(
                              color: selected
                                  ? AppColors.primary(ctx)
                                  : AppColors.border(ctx),
                              width: selected ? 1.2 : 0.8,
                            ),
                          ),
                          child: Row(
                            children: [
                              Container(
                                width: 20,
                                height: 20,
                                decoration: BoxDecoration(
                                  shape: BoxShape.circle,
                                  color: selected
                                      ? AppColors.primaryButton(ctx)
                                      : Colors.transparent,
                                  border: Border.all(
                                    color: selected
                                        ? AppColors.primaryButton(ctx)
                                        : AppColors.muted(ctx),
                                    width: 1.5,
                                  ),
                                ),
                                child: selected
                                    ? const Icon(
                                        LucideIcons.check,
                                        size: 12,
                                        color: Colors.white,
                                      )
                                    : null,
                              ),
                              const SizedBox(width: 11),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      p.label,
                                      style: TextStyle(
                                        fontSize: 13,
                                        fontWeight: FontWeight.w700,
                                        color: AppColors.text(ctx),
                                      ),
                                    ),
                                    const SizedBox(height: 1),
                                    Text(
                                      p.url,
                                      style: AppTheme.mono(
                                        size: 11.5,
                                        weight: FontWeight.w500,
                                        color: AppColors.muted(ctx),
                                      ),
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
                  const SizedBox(height: 6),
                  const XnkFieldLabel('URL máy chủ tùy chỉnh'),
                  TextField(
                    controller: ctrl,
                    keyboardType: TextInputType.url,
                    style: AppTheme.mono(size: 13),
                    decoration: const InputDecoration(
                      hintText: 'http://192.168.1.10:5000',
                      prefixIcon: Icon(LucideIcons.globe, size: 17),
                    ),
                    onChanged: (_) => setModal(() => ping = null),
                  ),
                  if (ping != null) ...[
                    const SizedBox(height: 10),
                    Container(
                      padding: const EdgeInsets.all(11),
                      decoration: BoxDecoration(
                        color: ping!.reachable
                            ? AppColors.emeraldBg(ctx)
                            : AppColors.crimsonBg(ctx),
                        borderRadius: BorderRadius.circular(10),
                        border: Border.all(
                          color: (ping!.reachable
                                  ? AppColors.teal(ctx)
                                  : AppColors.danger(ctx))
                              .withValues(alpha: 0.3),
                        ),
                      ),
                      child: Row(
                        children: [
                          Icon(
                            ping!.reachable
                                ? LucideIcons.circleCheck
                                : LucideIcons.circleAlert,
                            size: 17,
                            color: ping!.reachable
                                ? AppColors.teal(ctx)
                                : AppColors.danger(ctx),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: Text(
                              ping!.message,
                              style: TextStyle(
                                fontSize: 12.2,
                                fontWeight: FontWeight.w600,
                                color: ping!.reachable
                                    ? AppColors.teal(ctx)
                                    : AppColors.danger(ctx),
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
                                  final r =
                                      await ServerConfigNotifier.testConnection(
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
                                  child:
                                      CircularProgressIndicator(strokeWidth: 2),
                                )
                              : const Icon(LucideIcons.activity, size: 16),
                          label: const Text('Kiểm tra'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: FilledButton.icon(
                          icon: const Icon(LucideIcons.check, size: 16),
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
                          label: const Text('Áp dụng'),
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
