import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:shimmer/shimmer.dart';
import '../theme/app_theme.dart';
import '../utils/formatters.dart';

// ═════════════════════════ Navigation & feedback ═════════════════════════

/// Silky iOS/fintech-style horizontal slide route with native swipe-back gesture.
Future<T?> pushPage<T>(BuildContext context, Widget page) =>
    Navigator.of(context).push<T>(CupertinoPageRoute(builder: (_) => page));

/// Subtle tactile spring-scale button wrapper (like MoMo / banking quick tiles).
class PressScale extends StatefulWidget {
  final Widget child;
  final VoidCallback? onTap;
  final double scale;
  final BorderRadius? borderRadius;

  const PressScale({
    super.key,
    required this.child,
    this.onTap,
    this.scale = 0.95,
    this.borderRadius,
  });

  @override
  State<PressScale> createState() => _PressScaleState();
}

class _PressScaleState extends State<PressScale> {
  bool _down = false;

  @override
  Widget build(BuildContext context) {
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
        scale: _down ? widget.scale : 1.0,
        duration: const Duration(milliseconds: 120),
        curve: Curves.easeOutCubic,
        child: widget.child,
      ),
    );
  }
}

/// Floating snackbar. Uses the root ScaffoldMessenger so it shows above sheets.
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
          style: danger ? FilledButton.styleFrom(backgroundColor: ctx.c.danger, foregroundColor: Colors.white) : null,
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
          decoration: InputDecoration(labelText: label, errorText: err),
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

/// Scroll-controlled, keyboard-aware bottom sheet with a title row.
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
    builder: (ctx) {
      final body = Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.of(ctx).viewInsets.bottom),
        child: Column(
          mainAxisSize: expand ? MainAxisSize.max : MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, 0, 8, 8),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(title, style: ctx.tt.titleMedium),
                    if (subtitle != null)
                      Text(subtitle, style: ctx.tt.bodySmall?.copyWith(color: ctx.c.muted)),
                  ]),
                ),
                IconButton(
                  tooltip: 'Đóng',
                  onPressed: () => Navigator.pop(ctx),
                  icon: const Icon(LucideIcons.x, size: 20),
                ),
              ]),
            ),
            Divider(color: ctx.c.border),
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
    builder: (ctx) => SafeArea(
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (title != null)
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 0, 20, 8),
            child: Text(title, style: ctx.tt.titleSmall?.copyWith(color: ctx.c.muted)),
          ),
        for (final a in actions)
          ListTile(
            leading: Icon(a.icon, size: 20, color: a.danger ? ctx.c.danger : ctx.c.textSub),
            title: Text(a.label, style: TextStyle(color: a.danger ? ctx.c.danger : null, fontWeight: FontWeight.w500)),
            subtitle: a.subtitle == null ? null : Text(a.subtitle!),
            onTap: () => Navigator.pop(ctx, a.value),
          ),
        const SizedBox(height: 8),
      ]),
    ),
  );
}

// ═════════════════════════ Surfaces ═════════════════════════

/// Bordered card. [accent] draws a 3px left rule (used for type / alert level).
class XCard extends StatelessWidget {
  final Widget child;
  final VoidCallback? onTap;
  final VoidCallback? onLongPress;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry? margin;
  final Color? accent;
  final Color? color;

  const XCard({
    super.key,
    required this.child,
    this.onTap,
    this.onLongPress,
    this.padding = const EdgeInsets.all(14),
    this.margin,
    this.accent,
    this.color,
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    Widget content = Padding(padding: padding, child: child);
    if (accent != null) {
      content = DecoratedBox(
        decoration: BoxDecoration(border: Border(left: BorderSide(color: accent!, width: 3))),
        child: content,
      );
    }
    return Padding(
      padding: margin ?? EdgeInsets.zero,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(Sp.rCard),
          boxShadow: [
            BoxShadow(color: c.cardShadow, blurRadius: 16, offset: const Offset(0, 4)),
          ],
        ),
        child: Material(
          color: color ?? c.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(Sp.rCard),
            side: BorderSide(color: c.border.withValues(alpha: 0.7)),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(onTap: onTap, onLongPress: onLongPress, child: content),
        ),
      ),
    );
  }
}

/// Titled group: small heading row + content (optionally boxed in a card).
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
    this.padding = const EdgeInsets.only(top: 20),
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: padding,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Padding(
          padding: const EdgeInsets.only(left: 2, bottom: 8),
          child: Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: context.tt.titleSmall?.copyWith(color: c.text)),
                if (subtitle != null)
                  Text(subtitle!, style: context.tt.bodySmall?.copyWith(color: c.muted)),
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

/// Label/value line used in detail views. Long-press copies the value.
class InfoRow extends StatelessWidget {
  final String label;
  final String value;
  final Color? valueColor;
  final bool numeric;
  final bool copyable;
  final VoidCallback? onTap;

  const InfoRow(this.label, this.value,
      {super.key, this.valueColor, this.numeric = false, this.copyable = false, this.onTap});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final v = value.trim().isEmpty ? '—' : value;
    final style = numeric
        ? AppTheme.num(size: 14, color: valueColor ?? c.text)
        : context.tt.bodyMedium?.copyWith(color: valueColor ?? c.text, fontWeight: FontWeight.w500);
    return InkWell(
      onTap: onTap,
      onLongPress: copyable && v != '—'
          ? () {
              Clipboard.setData(ClipboardData(text: v));
              showSnack(context, 'Đã sao chép "$v"');
            }
          : null,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 11),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          SizedBox(
            width: 128,
            child: Text(label, style: context.tt.bodyMedium?.copyWith(color: c.muted)),
          ),
          const SizedBox(width: 8),
          Expanded(child: Text(v, style: style, textAlign: TextAlign.right)),
          if (onTap != null) ...[
            const SizedBox(width: 4),
            Icon(LucideIcons.chevronRight, size: 16, color: c.muted),
          ],
        ]),
      ),
    );
  }
}

/// Stack of [InfoRow]s separated by hairlines (put inside an [XSection]).
class InfoList extends StatelessWidget {
  final List<Widget> rows;
  const InfoList(this.rows, {super.key});

  @override
  Widget build(BuildContext context) {
    final items = <Widget>[];
    for (var i = 0; i < rows.length; i++) {
      if (i > 0) items.add(Divider(height: 1, indent: 14, endIndent: 14, color: context.c.border));
      items.add(rows[i]);
    }
    return Column(children: items);
  }
}

// ═════════════════════════ Badges & chips ═════════════════════════

/// Tinted status chip. Always carries text so colour is never the only signal.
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
      padding: EdgeInsets.symmetric(horizontal: dense ? 6 : 8, vertical: dense ? 2 : 4),
      decoration: BoxDecoration(
        color: context.toneSoft(tone),
        borderRadius: BorderRadius.circular(Sp.rChip),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (icon != null) ...[Icon(icon, size: dense ? 12 : 13, color: fg), const SizedBox(width: 4)],
        Flexible(
          child: Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            style: TextStyle(fontSize: dense ? 11.5 : 12, fontWeight: FontWeight.w600, color: fg, height: 1.2),
          ),
        ),
      ]),
    );
  }
}

/// "Nhập" / "Xuất" badge with direction arrow.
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
      icon: imp ? Icons.south_west_rounded : Icons.north_east_rounded,
      dense: dense,
    );
  }
}

/// Horizontal single-select chips (filters).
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
      padding: padding,
      child: Row(children: [
        for (final o in options)
          Padding(
            padding: const EdgeInsets.only(right: 8),
            child: ChoiceChip(
              label: Text(counts?[o.$1] != null ? '${o.$2} · ${counts![o.$1]}' : o.$2),
              selected: o.$1 == selected,
              onSelected: (_) => onChanged(o.$1),
              labelStyle: TextStyle(
                fontSize: 13,
                fontWeight: o.$1 == selected ? FontWeight.w700 : FontWeight.w500,
                color: o.$1 == selected ? c.primary : c.textSub,
              ),
              side: BorderSide(color: o.$1 == selected ? c.primary.withValues(alpha: 0.5) : c.border),
            ),
          ),
      ]),
    );
  }
}

/// Segmented control (2–4 options) for mode switches.
class XSegmented<T> extends StatelessWidget {
  final List<(T, String)> options;
  final T selected;
  final ValueChanged<T> onChanged;

  const XSegmented({super.key, required this.options, required this.selected, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    return SegmentedButton<T>(
      segments: [for (final o in options) ButtonSegment(value: o.$1, label: Text(o.$2))],
      selected: {selected},
      showSelectedIcon: false,
      onSelectionChanged: (s) => onChanged(s.first),
      style: ButtonStyle(
        visualDensity: VisualDensity.compact,
        textStyle: WidgetStatePropertyAll(context.tt.labelMedium),
      ),
    );
  }
}

// ═════════════════════════ Metrics ═════════════════════════

/// Compact figure for ledgers: label above, tabular number below.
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
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(Sp.rCard),
      child: Padding(
        padding: const EdgeInsets.all(14),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          Row(children: [
            if (icon != null) ...[Icon(icon, size: 15, color: tone == null ? c.muted : fg), const SizedBox(width: 6)],
            Expanded(
              child: Text(label,
                  maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall?.copyWith(color: c.muted)),
            ),
          ]),
          const SizedBox(height: 6),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(value, style: AppTheme.num(size: 20, weight: FontWeight.w700, color: fg)),
          ),
          if (sub != null) ...[
            const SizedBox(height: 2),
            Text(sub!, maxLines: 1, overflow: TextOverflow.ellipsis, style: context.tt.bodySmall?.copyWith(color: c.muted)),
          ],
        ]),
      ),
    );
  }
}

/// 2-column grid of [MetricTile]s inside one card with hairline dividers.
class MetricGrid extends StatelessWidget {
  final List<MetricTile> tiles;
  const MetricGrid(this.tiles, {super.key});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final rows = <Widget>[];
    for (var i = 0; i < tiles.length; i += 2) {
      if (i > 0) rows.add(Divider(height: 1, color: c.border));
      rows.add(IntrinsicHeight(
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Expanded(child: tiles[i]),
          VerticalDivider(width: 1, color: c.border),
          Expanded(child: i + 1 < tiles.length ? tiles[i + 1] : const SizedBox()),
        ]),
      ));
    }
    return XCard(padding: EdgeInsets.zero, child: Column(children: rows));
  }
}

// ═════════════════════════ List rows ═════════════════════════

/// Standard tappable list row inside cards/lists.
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
    return InkWell(
      onTap: onTap,
      onLongPress: onLongPress,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 56),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          child: Row(children: [
            if (icon != null) ...[
              Container(
                width: 40,
                height: 40,
                decoration: BoxDecoration(
                  color: (iconColor ?? c.textSub).withValues(alpha: 0.12),
                  borderRadius: BorderRadius.circular(12),
                ),
                child: Icon(icon, size: 20, color: iconColor ?? c.textSub),
              ),
              const SizedBox(width: 12),
            ],
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, maxLines: 2, overflow: TextOverflow.ellipsis,
                    style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                if (subtitle != null && subtitle!.isNotEmpty) ...[
                  const SizedBox(height: 2),
                  Text(subtitle!, maxLines: 2, overflow: TextOverflow.ellipsis,
                      style: context.tt.bodySmall?.copyWith(color: c.muted)),
                ],
              ]),
            ),
            if (trailing != null) ...[const SizedBox(width: 8), trailing!],
            if (showChevron) ...[const SizedBox(width: 4), Icon(Icons.chevron_right_rounded, size: 20, color: c.muted)],
          ]),
        ),
      ),
    );
  }
}

// ═════════════════════════ States ═════════════════════════

class XEmpty extends StatelessWidget {
  final IconData icon;
  final String title;
  final String? message;
  final String? actionLabel;
  final VoidCallback? onAction;

  const XEmpty({super.key, this.icon = LucideIcons.inbox, required this.title, this.message, this.actionLabel, this.onAction});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 32, vertical: 40),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Icon(icon, size: 36, color: c.muted),
          const SizedBox(height: 12),
          Text(title, textAlign: TextAlign.center, style: context.tt.titleSmall),
          if (message != null) ...[
            const SizedBox(height: 6),
            Text(message!, textAlign: TextAlign.center, style: context.tt.bodyMedium?.copyWith(color: c.muted)),
          ],
          if (actionLabel != null && onAction != null) ...[
            const SizedBox(height: 16),
            OutlinedButton.icon(onPressed: onAction, icon: const Icon(LucideIcons.plus, size: 18), label: Text(actionLabel!)),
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
        padding: const EdgeInsets.all(32),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Icon(LucideIcons.cloudOff, size: 36, color: c.danger),
          const SizedBox(height: 12),
          Text('Không tải được dữ liệu', style: context.tt.titleSmall),
          const SizedBox(height: 6),
          Text(message, textAlign: TextAlign.center, style: context.tt.bodyMedium?.copyWith(color: c.muted)),
          if (onRetry != null) ...[
            const SizedBox(height: 16),
            FilledButton.icon(onPressed: onRetry, icon: const Icon(LucideIcons.refreshCw, size: 18), label: const Text('Thử lại')),
          ],
        ]),
      ),
    );
  }
}

/// Skeleton placeholder rows while loading.
class XLoadingList extends StatelessWidget {
  final int count;
  final double height;
  final EdgeInsetsGeometry padding;
  const XLoadingList({super.key, this.count = 6, this.height = 88, this.padding = const EdgeInsets.all(16)});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Shimmer.fromColors(
      baseColor: c.subtle,
      highlightColor: c.surface,
      child: ListView.separated(
        physics: const NeverScrollableScrollPhysics(),
        padding: padding,
        itemCount: count,
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (_, _) => Container(
          height: height,
          decoration: BoxDecoration(color: c.subtle, borderRadius: BorderRadius.circular(Sp.rCard)),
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
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(
        color: context.toneSoft(tone),
        borderRadius: BorderRadius.circular(Sp.rInput),
        border: Border.all(color: fg.withValues(alpha: 0.25)),
      ),
      child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Icon(icon ?? (tone == Tone.danger ? LucideIcons.octagonAlert : LucideIcons.info), size: 18, color: fg),
        const SizedBox(width: 10),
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

/// Sticky bottom action bar for forms/details (respects safe area).
class XBottomBar extends StatelessWidget {
  final List<Widget> children;
  const XBottomBar({super.key, required this.children});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      decoration: BoxDecoration(color: c.surface, border: Border(top: BorderSide(color: c.border))),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 10),
          child: Row(children: [
            for (var i = 0; i < children.length; i++) ...[
              if (i > 0) const SizedBox(width: 10),
              Expanded(child: children[i]),
            ],
          ]),
        ),
      ),
    );
  }
}

/// Filled button with inline spinner while [loading].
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
    final child = loading
        ? SizedBox(
            width: 20,
            height: 20,
            child: CircularProgressIndicator(strokeWidth: 2, color: outlined ? c.primary : c.onPrimary),
          )
        : Row(mainAxisSize: MainAxisSize.min, children: [
            if (icon != null) ...[Icon(icon, size: 18), const SizedBox(width: 8)],
            Flexible(child: Text(label, overflow: TextOverflow.ellipsis)),
          ]);
    final cb = loading ? null : onPressed;
    if (outlined) {
      return OutlinedButton(
        onPressed: cb,
        style: danger ? OutlinedButton.styleFrom(foregroundColor: c.danger, side: BorderSide(color: c.danger.withValues(alpha: 0.5))) : null,
        child: child,
      );
    }
    return FilledButton(
      onPressed: cb,
      style: danger ? FilledButton.styleFrom(backgroundColor: c.danger, foregroundColor: Colors.white) : null,
      child: child,
    );
  }
}
