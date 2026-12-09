import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:shimmer/shimmer.dart';
import '../theme/app_theme.dart';
import '../utils/formatters.dart';

// ═════════════════════════ Navigation & feedback ═════════════════════════

/// Horizontal slide route with native swipe-back gesture.
Future<T?> pushPage<T>(BuildContext context, Widget page) =>
    Navigator.of(context).push<T>(CupertinoPageRoute(builder: (_) => page));

/// Responsive centering wrapper so wide tablet screens keep comfortable reading measure.
/// Pass [shrinkHeight: true] when placed inside a finite-loose slot such as `bottomNavigationBar`.
class XConstrainedBody extends StatelessWidget {
  final Widget child;
  final double maxWidth;
  final bool shrinkHeight;
  const XConstrainedBody({
    super.key,
    required this.child,
    this.maxWidth = 1040,
    this.shrinkHeight = false,
  });

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.topCenter,
      heightFactor: shrinkHeight ? 1.0 : null,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: maxWidth),
        child: child,
      ),
    );
  }
}

/// Subtle tactile press wrapper (zero layout shift, respects reduced motion).
class PressScale extends StatefulWidget {
  final Widget child;
  final VoidCallback? onTap;
  final double scale;
  final BorderRadius? borderRadius;

  const PressScale({
    super.key,
    required this.child,
    this.onTap,
    this.scale = 0.965,
    this.borderRadius,
  });

  @override
  State<PressScale> createState() => _PressScaleState();
}

class _PressScaleState extends State<PressScale> {
  bool _down = false;

  @override
  Widget build(BuildContext context) {
    final reduce = MediaQuery.disableAnimationsOf(context);
    return GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTapDown: widget.onTap == null ? null : (_) => setState(() => _down = true),
      onTapUp: widget.onTap == null
          ? null
          : (_) {
              setState(() => _down = false);
              HapticFeedback.selectionClick();
              widget.onTap?.call();
            },
      onTapCancel: () => setState(() => _down = false),
      child: AnimatedScale(
        scale: (_down && !reduce) ? widget.scale : 1.0,
        duration: reduce ? Duration.zero : const Duration(milliseconds: 115),
        curve: Curves.easeOutCubic,
        child: widget.child,
      ),
    );
  }
}

/// Floating snackbar. Uses root ScaffoldMessenger so it renders cleanly above sheets.
void showSnack(BuildContext context, String message, {bool error = false}) {
  final m = ScaffoldMessenger.maybeOf(context);
  if (m == null) return;
  if (error) HapticFeedback.mediumImpact();
  final c = context.c;
  m
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(
      content: Row(children: [
        Icon(error ? LucideIcons.circleAlert : LucideIcons.circleCheck,
            size: 18, color: error ? c.danger : c.export),
        const SizedBox(width: 10),
        Expanded(child: Text(message)),
      ]),
      margin: const EdgeInsets.fromLTRB(16, 0, 16, 16),
      duration: Duration(milliseconds: error ? 4500 : 2600),
    ));
}

Future<bool> confirmAction(
  BuildContext context, {
  required String title,
  required String message,
  String confirmLabel = 'Xác nhận',
  String cancelLabel = 'Huỷ',
  bool danger = false,
}) async {
  final ok = await showDialog<bool>(
    context: context,
    builder: (ctx) => AlertDialog(
      title: Text(title, style: ctx.tt.titleMedium),
      content: Text(message, style: ctx.tt.bodyMedium?.copyWith(color: ctx.c.textSub)),
      actions: [
        TextButton(onPressed: () => Navigator.pop(ctx, false), child: Text(cancelLabel)),
        FilledButton(
          style: danger
              ? FilledButton.styleFrom(backgroundColor: ctx.c.danger, foregroundColor: ctx.c.onDanger)
              : null,
          onPressed: () => Navigator.pop(ctx, true),
          child: Text(confirmLabel),
        ),
      ],
    ),
  );
  return ok == true;
}

/// Asks for one line of text (e.g. a reason). Returns null when cancelled.
Future<String?> promptText(
  BuildContext context, {
  required String title,
  String? label,
  String? initial,
  String confirmLabel = 'Lưu',
  bool obscure = false,
  TextInputType? keyboardType,
  String? Function(String)? validator,
}) async {
  final ctl = TextEditingController(text: initial);
  String? err;
  final res = await showDialog<String>(
    context: context,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setD) => AlertDialog(
        title: Text(title, style: ctx.tt.titleMedium),
        content: TextField(
          controller: ctl,
          autofocus: true,
          obscureText: obscure,
          keyboardType: keyboardType,
          decoration: InputDecoration(hintText: label, errorText: err),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(ctx), child: const Text('Huỷ')),
          FilledButton(
            onPressed: () {
              final v = ctl.text.trim();
              final e = validator?.call(v);
              if (e != null) return setD(() => err = e);
              Navigator.pop(ctx, v);
            },
            child: Text(confirmLabel),
          ),
        ],
      ),
    ),
  );
  ctl.dispose();
  return res;
}

/// Scroll-controlled, keyboard-aware bottom sheet with tablet maxWidth discipline.
Future<T?> showXSheet<T>(
  BuildContext context, {
  required String title,
  String? subtitle,
  required Widget Function(BuildContext ctx) builder,
  bool expand = false,
}) {
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    constraints: const BoxConstraints(maxWidth: 580),
    builder: (ctx) {
      final body = Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
        child: Column(
          mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 10, 12),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(title, style: ctx.tt.titleMedium?.copyWith(fontSize: 16.5)),
                    if (subtitle != null && subtitle.trim().isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text(subtitle, style: ctx.tt.bodySmall?.copyWith(color: ctx.c.muted)),
                      ),
                  ]),
                ),
                Material(
                  color: ctx.c.subtle,
                  shape: const CircleBorder(),
                  child: InkWell(
                    customBorder: const CircleBorder(),
                    onTap: () => Navigator.pop(ctx),
                    child: Padding(
                      padding: const EdgeInsets.all(8),
                      child: Icon(LucideIcons.x, size: 17, color: ctx.c.textSub),
                    ),
                  ),
                ),
              ]),
            ),
            Divider(color: ctx.c.border, height: 1),
            Flexible(fit: expand ? FlexFit.tight : FlexFit.loose, child: builder(ctx)),
          ],
        ),
      );
      return expand
          ? FractionallySizedBox(heightFactor: 0.92, child: body)
          : ConstrainedBox(
              constraints: BoxConstraints(maxHeight: MediaQuery.of(ctx).size.height * 0.9),
              child: body,
            );
    },
  );
}

/// One option in an action sheet.
class SheetAction<T> {
  final T value;
  final String label;
  final IconData icon;
  final bool danger;
  final String? subtitle;
  const SheetAction(this.value, this.label, this.icon, {this.danger = false, this.subtitle});
}

Future<T?> showActionSheet<T>(BuildContext context, {String? title, required List<SheetAction<T>> actions}) {
  return showModalBottomSheet<T>(
    context: context,
    useSafeArea: true,
    constraints: const BoxConstraints(maxWidth: 560),
    builder: (ctx) => SafeArea(
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (title != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 10),
            child: Text(title, style: ctx.tt.titleSmall?.copyWith(color: ctx.c.muted)),
          ),
        for (final a in actions)
          ListTile(
            leading: Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(
                color: a.danger ? ctx.c.dangerSoft : ctx.c.primarySoft,
                borderRadius: BorderRadius.circular(12),
              ),
              child: Icon(a.icon, size: 18, color: a.danger ? ctx.c.danger : ctx.c.primary),
            ),
            title: Text(
              a.label,
              style: ctx.tt.bodyMedium?.copyWith(
                color: a.danger ? ctx.c.danger : ctx.c.text,
                fontWeight: FontWeight.w600,
              ),
            ),
            subtitle: a.subtitle == null ? null : Text(a.subtitle!, style: ctx.tt.bodySmall?.copyWith(color: ctx.c.muted)),
            onTap: () {
              HapticFeedback.selectionClick();
              Navigator.pop(ctx, a.value);
            },
          ),
        const SizedBox(height: 10),
      ]),
    ),
  );
}

// ═════════════════════════ Surfaces ═════════════════════════

/// Modern Soft-Depth Card (`rCard: 20`, airy ambient shadow, whisper-thin edge).
class XCard extends StatelessWidget {
  final Widget child;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final EdgeInsetsGeometry? padding;
  final EdgeInsetsGeometry? margin;
  final Color? accent;
  final Color? color;

  const XCard({
    super.key,
    required this.child,
    this.onTap,
    this.onLongPress,
    this.padding,
    this.margin,
    this.accent,
    this.color,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final defaultPad = c.compact ? const EdgeInsets.all(12) : const EdgeInsets.all(15);
    final effectivePad = padding ?? defaultPad;
    final radius = c.compact ? 16.0 : Sp.rCard;

    return Padding(
      padding: margin ?? EdgeInsets.zero,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(radius),
          boxShadow: [
            BoxShadow(
              color: accent != null ? accent!.withValues(alpha: context.isDark ? 0.16 : 0.08) : c.cardShadow,
              blurRadius: 16,
              offset: const Offset(0, 5),
            ),
          ],
        ),
        child: Material(
          color: color ?? c.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(radius),
            side: BorderSide(
              color: accent != null
                  ? accent!.withValues(alpha: context.isDark ? 0.34 : 0.22)
                  : c.border.withValues(alpha: context.isDark ? 0.9 : 0.65),
              width: accent != null ? 1.0 : 0.8,
            ),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(
            onTap: onTap,
            onLongPress: onLongPress,
            splashColor: c.primary.withValues(alpha: 0.07),
            highlightColor: c.primary.withValues(alpha: 0.03),
            child: Padding(padding: effectivePad, child: child),
          ),
        ),
      ),
    );
  }
}

/// Titled section group: clean bold heading + content (optionally wrapped in a soft card).
class XSection extends StatelessWidget {
  final String title;
  final String? subtitle;
  final Widget? trailing;
  final Widget child;
  final bool boxed;
  final EdgeInsetsGeometry padding;

  const XSection({
    super.key,
    required this.title,
    required this.child,
    this.subtitle,
    this.trailing,
    this.boxed = true,
    this.padding = const EdgeInsets.only(top: 18),
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: padding,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.only(left: 4, bottom: 10),
          child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: context.tt.titleMedium?.copyWith(color: c.text)),
                if (subtitle != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Text(subtitle!, style: context.tt.bodySmall?.copyWith(color: c.muted)),
                  ),
              ]),
            ),
            ?trailing,
          ]),
        ),
        boxed ? XCard(padding: EdgeInsets.zero, child: child) : child,
      ]),
    );
  }
}

/// Label/value line used in detail views. Long-press copies when [copyable].
class InfoRow extends StatelessWidget {
  final String label;
  final String value;
  final Color? valueColor;
  final bool numeric;
  final bool copyable;
  final VoidCallback? onTap;

  const InfoRow(
    this.label,
    this.value, {
    super.key,
    this.valueColor,
    this.numeric = false,
    this.copyable = false,
    this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final v = value.trim().isEmpty ? '—' : value;
    final style = numeric
        ? AppTheme.num(size: 13.5, weight: FontWeight.w600, color: valueColor ?? c.text)
        : context.tt.bodyMedium?.copyWith(color: valueColor ?? c.text, fontWeight: FontWeight.w600);
    return InkWell(
      onTap: onTap,
      onLongPress: copyable && v != '—'
          ? () {
              Clipboard.setData(ClipboardData(text: v));
              showSnack(context, 'Đã sao chép "$v"');
            }
          : null,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          ConstrainedBox(
            constraints: const BoxConstraints(minWidth: 100, maxWidth: 138),
            child: Text(label, style: context.tt.bodySmall?.copyWith(color: c.muted, fontSize: 13)),
          ),
          const SizedBox(width: 10),
          Expanded(
            child: Row(
              mainAxisAlignment: MainAxisAlignment.end,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Flexible(child: Text(v, style: style, textAlign: TextAlign.right)),
                if (copyable && v != '—' && onTap == null) ...[
                  const SizedBox(width: 6),
                  Padding(
                    padding: const EdgeInsets.only(top: 2),
                    child: Icon(LucideIcons.copy, size: 12, color: c.muted.withValues(alpha: 0.7)),
                  ),
                ],
              ],
            ),
          ),
          if (onTap != null) ...[
            const SizedBox(width: 4),
            Padding(
              padding: const EdgeInsets.only(top: 1),
              child: Icon(LucideIcons.chevronRight, size: 16, color: c.muted),
            ),
          ],
        ]),
      ),
    );
  }
}

/// Stack of rows separated by soft inset dividers.
class InfoList extends StatelessWidget {
  final List<Widget> rows;
  const InfoList(this.rows, {super.key});

  @override
  Widget build(BuildContext context) {
    final items = <Widget>[];
    for (var i = 0; i < rows.length; i++) {
      if (i > 0) items.add(Divider(height: 1, indent: 16, endIndent: 16, color: context.c.border));
      items.add(rows[i]);
    }
    return Column(children: items);
  }
}

// ═════════════════════════ Badges, Chips & Pill Tabs ═════════════════════════

/// Soft pill status chip — clean tinted capsule without heavy harsh outlines.
class StatusChip extends StatelessWidget {
  final String label;
  final Tone tone;
  final IconData? icon;
  final bool dense;

  const StatusChip(this.label, {super.key, this.tone = Tone.neutral, this.icon, this.dense = false});

  factory StatusChip.meta(StatusMeta m, {Key? key, bool dense = false}) =>
      StatusChip(m.label, key: key, tone: m.tone, dense: dense);

  @override
  Widget build(BuildContext context) {
    final fg = context.tone(tone);
    return Container(
      padding: EdgeInsets.symmetric(horizontal: dense ? 8.5 : 10.5, vertical: dense ? 3.5 : 5),
      decoration: BoxDecoration(
        color: context.toneSoft(tone),
        borderRadius: BorderRadius.circular(Sp.rPill),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (icon != null) ...[Icon(icon, size: dense ? 11.5 : 13, color: fg), const SizedBox(width: 4)],
        Flexible(
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: dense ? 11.5 : 12, fontWeight: FontWeight.w700, color: fg, height: 1.15),
          ),
        ),
      ]),
    );
  }
}

/// "Nhập" / "Xuất" pill badge with Lucide arrow.
class TypeBadge extends StatelessWidget {
  final dynamic type;
  final bool dense;
  const TypeBadge(this.type, {super.key, this.dense = true});

  @override
  Widget build(BuildContext context) {
    final imp = isImport(type);
    return StatusChip(
      imp ? 'Nhập' : 'Xuất',
      tone: imp ? Tone.primary : Tone.export,
      icon: imp ? LucideIcons.arrowDownLeft : LucideIcons.arrowUpRight,
      dense: dense,
    );
  }
}

/// Sleek horizontal stadium filter pills with active primary glow.
class XFilterChips<T> extends StatelessWidget {
  final List<(T, String)> options;
  final T selected;
  final ValueChanged<T> onChanged;
  final EdgeInsetsGeometry padding;
  final Map<T, int>? counts;

  const XFilterChips({
    super.key,
    required this.options,
    required this.selected,
    required this.onChanged,
    this.padding = const EdgeInsets.symmetric(horizontal: 16),
    this.counts,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return SingleChildScrollView(
      scrollDirection: Axis.horizontal,
      physics: const BouncingScrollPhysics(),
      padding: padding,
      child: Row(children: [
        for (final o in options) ...[
          _PillFilterChip(
            label: o.$2,
            count: counts?[o.$1],
            selected: o.$1 == selected,
            onTap: () {
              HapticFeedback.selectionClick();
              onChanged(o.$1);
            },
            c: c,
          ),
          const SizedBox(width: 8),
        ],
      ]),
    );
  }
}

class _PillFilterChip extends StatelessWidget {
  final String label;
  final int? count;
  final bool selected;
  final VoidCallback onTap;
  final XColors c;

  const _PillFilterChip({
    required this.label,
    required this.count,
    required this.selected,
    required this.onTap,
    required this.c,
  });

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        curve: Curves.easeOutCubic,
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
        decoration: BoxDecoration(
          color: selected ? c.primary : c.surface,
          borderRadius: BorderRadius.circular(Sp.rPill),
          border: Border.all(
            color: selected ? c.primary : c.border.withValues(alpha: 0.9),
            width: 0.9,
          ),
          boxShadow: selected
              ? [BoxShadow(color: c.primary.withValues(alpha: 0.25), blurRadius: 10, offset: const Offset(0, 3))]
              : [BoxShadow(color: c.cardShadow, blurRadius: 6, offset: const Offset(0, 2))],
        ),
        child: Row(mainAxisSize: MainAxisSize.min, children: [
          Text(
            label,
            style: TextStyle(
              fontSize: 12.5,
              fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
              color: selected ? c.onPrimary : c.textSub,
            ),
          ),
          if (count != null) ...[
            const SizedBox(width: 6),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 1.5),
              decoration: BoxDecoration(
                color: selected ? c.onPrimary.withValues(alpha: 0.20) : c.subtle,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Text(
                '$count',
                style: AppTheme.num(
                  size: 11,
                  weight: FontWeight.w700,
                  color: selected ? c.onPrimary : c.muted,
                ),
              ),
            ),
          ],
        ]),
      ),
    );
  }
}

/// Smooth recessed sliding pill segmented control (2–4 options).
class XSegmented<T> extends StatelessWidget {
  final List<(T, String)> options;
  final T selected;
  final ValueChanged<T> onChanged;

  const XSegmented({super.key, required this.options, required this.selected, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: c.subtle,
        borderRadius: BorderRadius.circular(15),
      ),
      child: Row(children: [
        for (final o in options)
          Expanded(
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              onTap: () {
                if (o.$1 != selected) {
                  HapticFeedback.selectionClick();
                  onChanged(o.$1);
                }
              },
              child: AnimatedContainer(
                duration: const Duration(milliseconds: 180),
                curve: Curves.easeOutCubic,
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 9),
                decoration: BoxDecoration(
                  color: o.$1 == selected ? c.surface : Colors.transparent,
                  borderRadius: BorderRadius.circular(12),
                  boxShadow: o.$1 == selected
                      ? [BoxShadow(color: c.cardShadow, blurRadius: 8, offset: const Offset(0, 2))]
                      : null,
                ),
                alignment: Alignment.center,
                child: Text(
                  o.$2,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: o.$1 == selected ? FontWeight.w700 : FontWeight.w600,
                    color: o.$1 == selected ? c.primary : c.textSub,
                  ),
                ),
              ),
            ),
          ),
      ]),
    );
  }
}

/// Modern scrollable Pill TabBar replacing dated Material underline tabs.
class XPillTabBar extends StatelessWidget implements PreferredSizeWidget {
  final List<Widget> tabs;
  final TabController? controller;
  final bool isScrollable;

  const XPillTabBar({
    super.key,
    required this.tabs,
    this.controller,
    this.isScrollable = true,
  });

  @override
  Size get preferredSize => const Size.fromHeight(50);

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      height: 50,
      alignment: Alignment.centerLeft,
      padding: const EdgeInsets.fromLTRB(12, 4, 12, 8),
      color: c.canvas,
      child: TabBar(
        controller: controller,
        isScrollable: isScrollable,
        tabAlignment: isScrollable ? TabAlignment.start : TabAlignment.fill,
        splashBorderRadius: BorderRadius.circular(Sp.rPill),
        dividerColor: Colors.transparent,
        indicatorSize: TabBarIndicatorSize.tab,
        labelPadding: const EdgeInsets.symmetric(horizontal: 14),
        padding: EdgeInsets.zero,
        indicator: BoxDecoration(
          color: c.primary,
          borderRadius: BorderRadius.circular(Sp.rPill),
          boxShadow: [
            BoxShadow(color: c.primary.withValues(alpha: 0.24), blurRadius: 10, offset: const Offset(0, 3)),
          ],
        ),
        labelColor: c.onPrimary,
        unselectedLabelColor: c.textSub,
        labelStyle: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
        unselectedLabelStyle: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
        tabs: tabs,
      ),
    );
  }
}

/// Sleek gradient pill Floating Action Button with primary glow.
class XGradientFab extends StatelessWidget {
  final String heroTag;
  final String label;
  final IconData icon;
  final VoidCallback onPressed;

  const XGradientFab({
    super.key,
    required this.heroTag,
    required this.label,
    required this.icon,
    required this.onPressed,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Hero(
      tag: heroTag,
      child: PressScale(
        onTap: onPressed,
        child: Container(
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 13),
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: c.primaryGradient,
            ),
            borderRadius: BorderRadius.circular(Sp.rPill),
            boxShadow: [
              BoxShadow(
                color: c.primary.withValues(alpha: 0.36),
                blurRadius: 16,
                offset: const Offset(0, 6),
              ),
            ],
          ),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Icon(icon, size: 18, color: c.onPrimary),
            const SizedBox(width: 8),
            Text(
              label,
              style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700, color: c.onPrimary),
            ),
          ]),
        ),
      ),
    );
  }
}

// ═════════════════════════ Metrics ═════════════════════════

/// Crisp KPI metric cell.
class MetricTile extends StatelessWidget {
  final String label;
  final String value;
  final String? sub;
  final Tone? tone;
  final IconData? icon;
  final VoidCallback? onTap;

  const MetricTile({super.key, required this.label, required this.value, this.sub, this.tone, this.icon, this.onTap});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final fg = tone == null ? c.text : context.tone(tone!);
    final badgeBg = tone == null ? c.subtle : context.toneSoft(tone!);
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(Sp.rCard),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          Row(children: [
            if (icon != null) ...[
              Container(
                width: 26,
                height: 26,
                decoration: BoxDecoration(color: badgeBg, borderRadius: BorderRadius.circular(8)),
                child: Icon(icon, size: 14, color: tone == null ? c.textSub : fg),
              ),
              const SizedBox(width: 8),
            ],
            Expanded(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: context.tt.bodySmall?.copyWith(color: c.muted, fontSize: 12, fontWeight: FontWeight.w600),
              ),
            ),
          ]),
          const SizedBox(height: 8),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(value, style: AppTheme.num(size: 19, weight: FontWeight.w800, color: fg)),
          ),
          if (sub != null) ...[
            const SizedBox(height: 2),
            Text(sub!, maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall?.copyWith(color: c.muted, fontSize: 11.5)),
          ],
        ]),
      ),
    );
  }
}

/// Responsive hairline-divided KPI card grid (2 cols phone, 4 cols tablet).
class MetricGrid extends StatelessWidget {
  final List<MetricTile> tiles;
  const MetricGrid(this.tiles, {super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return LayoutBuilder(builder: (ctx, box) {
      final cols = (box.maxWidth >= 560 && tiles.length >= 4) ? 4 : 2;
      final rows = <Widget>[];
      for (var i = 0; i < tiles.length; i += cols) {
        if (i > 0) rows.add(Divider(height: 1, color: c.border));
        final rowChildren = <Widget>[];
        for (var j = 0; j < cols; j++) {
          if (j > 0) rowChildren.add(VerticalDivider(width: 1, color: c.border));
          rowChildren.add(Expanded(child: i + j < tiles.length ? tiles[i + j] : const SizedBox()));
        }
        rows.add(IntrinsicHeight(child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: rowChildren)));
      }
      return XCard(padding: EdgeInsets.zero, child: Column(children: rows));
    });
  }
}

// ═════════════════════════ List rows ═════════════════════════

/// Tappable settings/list row with soft tinted squircle icon badge.
class XListRow extends StatelessWidget {
  final IconData? icon;
  final Color? iconColor;
  final String title;
  final String? subtitle;
  final Widget? trailing;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final bool showChevron;

  const XListRow({
    super.key,
    this.icon,
    this.iconColor,
    required this.title,
    this.subtitle,
    this.trailing,
    this.onTap,
    this.onLongPress,
    this.showChevron = false,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final tint = iconColor ?? c.primary;
    return InkWell(
      onTap: onTap,
      onLongPress: onLongPress,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 15, vertical: 11),
          child: Row(children: [
            if (icon != null) ...[
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: tint.withValues(alpha: context.isDark ? 0.18 : 0.11),
                  borderRadius: BorderRadius.circular(13),
                ),
                child: Icon(icon, size: 19, color: tint),
              ),
              const SizedBox(width: 13),
            ],
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(
                  title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600),
                ),
                if (subtitle != null && subtitle!.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(
                    subtitle!,
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: context.tt.bodySmall?.copyWith(color: c.muted, fontSize: 12),
                  ),
                ],
              ]),
            ),
            if (trailing != null) ...[const SizedBox(width: 8), trailing!],
            if (showChevron) ...[const SizedBox(width: 4), Icon(LucideIcons.chevronRight, size: 17, color: c.muted)],
          ]),
        ),
      ),
    );
  }
}

// ═════════════════════════ States & Real Shimmer Skeletons ═════════════════════════

class XEmpty extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? message;
  final String? actionLabel;
  final VoidCallback? onAction;

  const XEmpty({
    super.key,
    this.icon = LucideIcons.inbox,
    required this.title,
    this.message,
    this.actionLabel,
    this.onAction,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 40),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 64,
            height: 64,
            decoration: BoxDecoration(
              color: c.primarySoft,
              borderRadius: BorderRadius.circular(20),
            ),
            child: Icon(icon, size: 28, color: c.primary),
          ),
          const SizedBox(height: 14),
          Text(title, textAlign: TextAlign.center, style: context.tt.titleMedium),
          if (message != null) ...[
            const SizedBox(height: 6),
            Text(message!, textAlign: TextAlign.center, style: context.tt.bodySmall?.copyWith(color: c.muted)),
          ],
          if (actionLabel != null && onAction != null) ...[
            const SizedBox(height: 16),
            FilledButton.tonalIcon(
              onPressed: onAction,
              icon: const Icon(LucideIcons.plus, size: 16),
              label: Text(actionLabel!),
            ),
          ],
        ]),
      ),
    );
  }
}

class XError extends StatelessWidget {
  final String message;
  final VoidCallback? onRetry;
  const XError({super.key, required this.message, this.onRetry});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(28),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 64,
            height: 64,
            decoration: BoxDecoration(
              color: c.dangerSoft,
              borderRadius: BorderRadius.circular(20),
            ),
            child: Icon(LucideIcons.cloudOff, size: 28, color: c.danger),
          ),
          const SizedBox(height: 14),
          Text('Không tải được dữ liệu', style: context.tt.titleMedium),
          const SizedBox(height: 6),
          Text(message, textAlign: TextAlign.center, style: context.tt.bodySmall?.copyWith(color: c.muted)),
          if (onRetry != null) ...[
            const SizedBox(height: 18),
            FilledButton.icon(
              onPressed: onRetry,
              icon: const Icon(LucideIcons.refreshCw, size: 16),
              label: const Text('Thử lại'),
            ),
          ],
        ]),
      ),
    );
  }
}

/// Real animated skeleton cards — Shimmer applies strictly to placeholder bars inside each card.
class XLoadingList extends StatelessWidget {
  final int count;
  final double height;
  final EdgeInsetsGeometry padding;
  final bool shrinkWrap;

  const XLoadingList({
    super.key,
    this.count = 5,
    this.height = 96,
    this.padding = const EdgeInsets.all(16),
    this.shrinkWrap = false,
  });

  @override
  Widget build(BuildContext context) {
    final dark = context.isDark;
    final base = dark ? const Color(0xFF21283D) : const Color(0xFFE7ECF4);
    final hi = dark ? const Color(0xFF313B58) : const Color(0xFFF6F8FC);

    Widget bar(double w, double h, [double r = 6]) => Container(
          width: w,
          height: h,
          decoration: BoxDecoration(color: base, borderRadius: BorderRadius.circular(r)),
        );

    return ListView.separated(
      shrinkWrap: shrinkWrap,
      physics: const NeverScrollableScrollPhysics(),
      padding: padding,
      itemCount: count,
      separatorBuilder: (_, _) => const SizedBox(height: 12),
      itemBuilder: (_, _) => XCard(
        padding: const EdgeInsets.all(15),
        child: Shimmer.fromColors(
          baseColor: base,
          highlightColor: hi,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              bar(56, 20, 10),
              const SizedBox(width: 8),
              bar(124, 16, 6),
              const Spacer(),
              bar(68, 20, 10),
            ]),
            const SizedBox(height: 12),
            bar(210, 14, 6),
            if (height >= 80) ...[
              const SizedBox(height: 10),
              Row(children: [
                bar(96, 12, 6),
                const Spacer(),
                bar(78, 12, 6),
              ]),
            ],
          ]),
        ),
      ),
    );
  }
}

/// Inline banner for warnings / info inside pages.
class XBanner extends StatelessWidget {
  final String message;
  final String? title;
  final Tone tone;
  final IconData? icon;
  final Widget? action;

  const XBanner({super.key, required this.message, this.title, this.tone = Tone.warn, this.icon, this.action});

  @override
  Widget build(BuildContext context) {
    final fg = context.tone(tone);
    return Container(
      padding: const EdgeInsets.all(14),
      decoration: BoxDecoration(
        color: context.toneSoft(tone),
        borderRadius: BorderRadius.circular(16),
      ),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Container(
          width: 32,
          height: 32,
          decoration: BoxDecoration(
            color: fg.withValues(alpha: 0.14),
            borderRadius: BorderRadius.circular(10),
          ),
          child: Icon(icon ?? (tone == Tone.danger ? LucideIcons.octagonAlert : LucideIcons.info), size: 16, color: fg),
        ),
        const SizedBox(width: 11),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (title != null) Text(title!, style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w700, color: fg)),
            Text(message, style: context.tt.bodySmall?.copyWith(color: context.c.textSub)),
          ]),
        ),
        ?action,
      ]),
    );
  }
}

/// Avatar with initials.
class XAvatar extends StatelessWidget {
  final String text;
  final double size;
  final Color? color;
  const XAvatar(this.text, {super.key, this.size = 40, this.color});

  @override
  Widget build(BuildContext context) {
    final c = color ?? context.c.primary;
    final t = text.trim().isEmpty ? '?' : text.trim();
    return Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: c.withValues(alpha: 0.14), shape: BoxShape.circle),
      child: Text(
        t.length > 2 ? t.substring(0, 2).toUpperCase() : t.toUpperCase(),
        style: TextStyle(color: c, fontWeight: FontWeight.w700, fontSize: size * 0.36),
      ),
    );
  }
}

/// Sticky bottom action bar for forms/details (soft shadow, respects safe area & tablet measure).
class XBottomBar extends StatelessWidget {
  final List<Widget> children;
  const XBottomBar({super.key, required this.children});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      decoration: BoxDecoration(
        color: c.surface,
        border: Border(top: BorderSide(color: c.border, width: 0.8)),
        boxShadow: [
          BoxShadow(color: c.cardShadow, blurRadius: 16, offset: const Offset(0, -4)),
        ],
      ),
      child: SafeArea(
        top: false,
        child: Center(
          heightFactor: 1.0,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 780),
            child: Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
              child: Row(children: [
                for (var i = 0; i < children.length; i++) ...[
                  if (i > 0) const SizedBox(width: 10),
                  Expanded(child: children[i]),
                ],
              ]),
            ),
          ),
        ),
      ),
    );
  }
}

/// Filled/outlined button with inline spinner and accessible dark-mode danger contrast.
class XButton extends StatelessWidget {
  final String label;
  final IconData? icon;
  final VoidCallback? onPressed;
  final bool loading;
  final bool outlined;
  final bool danger;

  const XButton({
    super.key,
    required this.label,
    this.icon,
    this.onPressed,
    this.loading = false,
    this.outlined = false,
    this.danger = false,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final spinnerColor = outlined ? (danger ? c.danger : c.primary) : (danger ? c.onDanger : c.onPrimary);
    final child = loading
        ? SizedBox(
            width: 19,
            height: 19,
            child: CircularProgressIndicator(strokeWidth: 2.2, color: spinnerColor),
          )
        : Row(mainAxisSize: MainAxisSize.min, children: [
            if (icon != null) ...[Icon(icon, size: 17), const SizedBox(width: 8)],
            Flexible(child: Text(label, overflow: TextOverflow.ellipsis)),
          ]);
    final cb = loading ? null : onPressed;
    if (outlined) {
      return OutlinedButton(
        onPressed: cb,
        style: danger
            ? OutlinedButton.styleFrom(
                foregroundColor: c.danger,
                backgroundColor: c.dangerSoft.withValues(alpha: context.isDark ? 0.45 : 0.6),
                side: BorderSide(color: c.danger.withValues(alpha: 0.35)),
              )
            : null,
        child: child,
      );
    }
    return FilledButton(
      onPressed: cb,
      style: danger ? FilledButton.styleFrom(backgroundColor: c.danger, foregroundColor: c.onDanger) : null,
      child: child,
    );
  }
}
