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

/// Responsive centering wrapper so wide tablet screens keep comfortable ERP measure.
class XConstrainedBody extends StatelessWidget {
  final Widget child;
  final double maxWidth;
  const XConstrainedBody({super.key, required this.child, this.maxWidth = 1040});

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: Alignment.topCenter,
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
    this.scale = 0.97,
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
        duration: reduce ? Duration.zero : const Duration(milliseconds: 110),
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
              padding: const EdgeInsets.fromLTRB(20, 0, 8, 10),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(title, style: ctx.tt.titleMedium),
                    if (subtitle != null && subtitle.trim().isNotEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 2),
                        child: Text(subtitle, style: ctx.tt.bodySmall?.copyWith(color: ctx.c.muted)),
                      ),
                  ]),
                ),
                IconButton(
                  tooltip: 'Đóng',
                  onPressed: () => Navigator.pop(ctx),
                  icon: const Icon(LucideIcons.x, size: 19),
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
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                color: a.danger ? ctx.c.dangerSoft : ctx.c.subtle,
                borderRadius: BorderRadius.circular(10),
              ),
              child: Icon(a.icon, size: 18, color: a.danger ? ctx.c.danger : ctx.c.textSub),
            ),
            title: Text(
              a.label,
              style: ctx.tt.bodyMedium?.copyWith(
                color: a.danger ? ctx.c.danger : ctx.c.text,
                fontWeight: FontWeight.w600,
              ),
            ),
            subtitle: a.subtitle == null ? null : Text(a.subtitle!, style: ctx.tt.bodySmall?.copyWith(color: ctx.c.muted)),
            onTap: () => Navigator.pop(ctx, a.value),
          ),
        const SizedBox(height: 8),
      ]),
    ),
  );
}

// ═════════════════════════ Surfaces ═════════════════════════

/// Precision Ledger Card: crisp 1px hairline border + subtle architectural depth.
/// Optional [accent] adds a restrained 2px top highlight hairline (zero noisy Bootstrap left bars).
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
      content = Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Container(height: 2.5, color: accent!.withValues(alpha: 0.78)),
          content,
        ],
      );
    }
    return Padding(
      padding: margin ?? EdgeInsets.zero,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(Sp.rCard),
          boxShadow: [
            BoxShadow(color: c.cardShadow, blurRadius: 8, offset: const Offset(0, 2)),
          ],
        ),
        child: Material(
          color: color ?? c.surface,
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(Sp.rCard),
            side: BorderSide(color: c.border, width: 0.9),
          ),
          clipBehavior: Clip.antiAlias,
          child: InkWell(onTap: onTap, onLongPress: onLongPress, child: content),
        ),
      ),
    );
  }
}

/// Titled ledger group: crisp header row + content (optionally boxed in a hairline card).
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
          padding: const EdgeInsets.only(left: 2, bottom: 8),
          child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(title, style: context.tt.titleSmall?.copyWith(color: c.text)),
                if (subtitle != null)
                  Padding(
                    padding: const EdgeInsets.only(top: 1),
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

/// Label/value ledger line used in detail views. Long-press copies when [copyable].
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
          ConstrainedBox(
            constraints: const BoxConstraints(minWidth: 100, maxWidth: 136),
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
                  const SizedBox(width: 5),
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

/// Stack of [InfoRow]s separated by crisp hairlines (put inside an [XSection]).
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

/// Tinted hairline status chip. Always carries text so colour is never the only signal.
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
      padding: EdgeInsets.symmetric(horizontal: dense ? 7 : 9, vertical: dense ? 2.5 : 4),
      decoration: BoxDecoration(
        color: context.toneSoft(tone),
        borderRadius: BorderRadius.circular(Sp.rChip),
        border: Border.all(color: fg.withValues(alpha: 0.22), width: 0.8),
      ),
      child: Row(mainAxisSize: MainAxisSize.min, children: [
        if (icon != null) ...[Icon(icon, size: dense ? 11.5 : 13, color: fg), const SizedBox(width: 4)],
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

/// "Nhập" / "Xuất" badge with unified Lucide direction arrow.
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

/// Crisp horizontal single-select filter pills (Precision Ledger style).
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
        for (final o in options) ...[
          _LedgerFilterChip(
            label: o.$2,
            count: counts?[o.$1],
            selected: o.$1 == selected,
            onTap: () {
              HapticFeedback.selectionClick();
              onChanged(o.$1);
            },
            c: c,
          ),
          const SizedBox(width: 7),
        ],
      ]),
    );
  }
}

class _LedgerFilterChip extends StatelessWidget {
  final String label;
  final int? count;
  final bool selected;
  final VoidCallback onTap;
  final XColors c;

  const _LedgerFilterChip({
    required this.label,
    required this.count,
    required this.selected,
    required this.onTap,
    required this.c,
  });

  @override
  Widget build(BuildContext context) {
    return Material(
      color: selected ? c.primary : c.surface,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(Sp.rChip + 2),
        side: BorderSide(color: selected ? c.primary : c.border, width: 0.9),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 11, vertical: 7),
          child: Row(mainAxisSize: MainAxisSize.min, children: [
            Text(
              label,
              style: TextStyle(
                fontSize: 12.5,
                fontWeight: selected ? FontWeight.w700 : FontWeight.w500,
                color: selected ? c.onPrimary : c.textSub,
              ),
            ),
            if (count != null) ...[
              const SizedBox(width: 5),
              Container(
                padding: const EdgeInsets.symmetric(horizontal: 5, vertical: 1),
                decoration: BoxDecoration(
                  color: selected ? c.onPrimary.withValues(alpha: 0.18) : c.subtle,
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
      ),
    );
  }
}

/// Calm recessed sliding segmented control (2–4 options), matching Web ledger tabs.
class XSegmented<T> extends StatelessWidget {
  final List<(T, String)> options;
  final T selected;
  final ValueChanged<T> onChanged;

  const XSegmented({super.key, required this.options, required this.selected, required this.onChanged});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Container(
      padding: const EdgeInsets.all(3),
      decoration: BoxDecoration(
        color: c.subtle,
        borderRadius: BorderRadius.circular(Sp.rInput),
        border: Border.all(color: c.border, width: 0.8),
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
                duration: const Duration(milliseconds: 160),
                curve: Curves.easeOutCubic,
                padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
                decoration: BoxDecoration(
                  color: o.$1 == selected ? c.surface : Colors.transparent,
                  borderRadius: BorderRadius.circular(Sp.rInput - 2),
                  border: o.$1 == selected ? Border.all(color: c.border, width: 0.7) : null,
                  boxShadow: o.$1 == selected
                      ? [BoxShadow(color: c.cardShadow, blurRadius: 4, offset: const Offset(0, 1))]
                      : null,
                ),
                alignment: Alignment.center,
                child: Text(
                  o.$2,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 12.5,
                    fontWeight: o.$1 == selected ? FontWeight.w700 : FontWeight.w500,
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

// ═════════════════════════ Metrics ═════════════════════════

/// Compact executive KPI figure: tracked label above, bold tabular number below.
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
        padding: const EdgeInsets.symmetric(horizontal: 13, vertical: 12),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, mainAxisSize: MainAxisSize.min, children: [
          Row(children: [
            if (icon != null) ...[
              Container(
                width: 24,
                height: 24,
                decoration: BoxDecoration(color: badgeBg, borderRadius: BorderRadius.circular(6)),
                child: Icon(icon, size: 13.5, color: tone == null ? c.textSub : fg),
              ),
              const SizedBox(width: 7),
            ],
            Expanded(
              child: Text(
                label,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: context.tt.bodySmall?.copyWith(color: c.muted, fontSize: 12, fontWeight: FontWeight.w500),
              ),
            ),
          ]),
          const SizedBox(height: 7),
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(value, style: AppTheme.num(size: 19, weight: FontWeight.w700, color: fg)),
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

/// Responsive hairline-divided KPI ledger grid (2 cols on phone, 4 cols on tablet >= 600dp).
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

/// Standard tappable list row inside cards/lists (unified Lucide icons & chevrons).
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
    final tint = iconColor ?? c.textSub;
    return InkWell(
      onTap: onTap,
      onLongPress: onLongPress,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: 54),
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          child: Row(children: [
            if (icon != null) ...[
              Container(
                width: 36,
                height: 36,
                decoration: BoxDecoration(
                  color: tint.withValues(alpha: context.isDark ? 0.18 : 0.11),
                  borderRadius: BorderRadius.circular(10),
                ),
                child: Icon(icon, size: 18, color: tint),
              ),
              const SizedBox(width: 12),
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
                    style: context.tt.bodySmall?.copyWith(color: c.muted),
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

// ═════════════════════════ States & Skeletons ═════════════════════════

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
        padding: const EdgeInsets.symmetric(horizontal: 28, vertical: 36),
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          Container(
            width: 56,
            height: 56,
            decoration: BoxDecoration(
              color: c.subtle,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: c.border),
            ),
            child: Icon(icon, size: 26, color: c.muted),
          ),
          const SizedBox(height: 14),
          Text(title, textAlign: TextAlign.center, style: context.tt.titleSmall),
          if (message != null) ...[
            const SizedBox(height: 5),
            Text(message!, textAlign: TextAlign.center, style: context.tt.bodySmall?.copyWith(color: c.muted)),
          ],
          if (actionLabel != null && onAction != null) ...[
            const SizedBox(height: 16),
            OutlinedButton.icon(onPressed: onAction, icon: const Icon(LucideIcons.plus, size: 16), label: Text(actionLabel!)),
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
            width: 56,
            height: 56,
            decoration: BoxDecoration(
              color: c.dangerSoft,
              borderRadius: BorderRadius.circular(16),
              border: Border.all(color: c.danger.withValues(alpha: 0.25)),
            ),
            child: Icon(LucideIcons.cloudOff, size: 26, color: c.danger),
          ),
          const SizedBox(height: 14),
          Text('Không tải được dữ liệu', style: context.tt.titleSmall),
          const SizedBox(height: 6),
          Text(message, textAlign: TextAlign.center, style: context.tt.bodySmall?.copyWith(color: c.muted)),
          if (onRetry != null) ...[
            const SizedBox(height: 16),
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

/// Structured anatomy card skeleton while loading lists.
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
    final c = context.c;
    final bar = c.border;
    return Shimmer.fromColors(
      baseColor: c.subtle,
      highlightColor: c.surface,
      child: ListView.separated(
        shrinkWrap: shrinkWrap,
        physics: const NeverScrollableScrollPhysics(),
        padding: padding,
        itemCount: count,
        separatorBuilder: (_, _) => const SizedBox(height: 10),
        itemBuilder: (_, _) => Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(
            color: c.surface,
            borderRadius: BorderRadius.circular(Sp.rCard),
            border: Border.all(color: c.border),
          ),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Container(width: 52, height: 18, decoration: BoxDecoration(color: bar, borderRadius: BorderRadius.circular(6))),
              const SizedBox(width: 8),
              Container(width: 118, height: 16, decoration: BoxDecoration(color: bar, borderRadius: BorderRadius.circular(6))),
              const Spacer(),
              Container(width: 68, height: 18, decoration: BoxDecoration(color: bar, borderRadius: BorderRadius.circular(6))),
            ]),
            const SizedBox(height: 10),
            Container(width: 210, height: 13, decoration: BoxDecoration(color: bar, borderRadius: BorderRadius.circular(5))),
            if (height >= 80) ...[
              const SizedBox(height: 8),
              Row(children: [
                Container(width: 96, height: 12, decoration: BoxDecoration(color: bar, borderRadius: BorderRadius.circular(5))),
                const Spacer(),
                Container(width: 72, height: 12, decoration: BoxDecoration(color: bar, borderRadius: BorderRadius.circular(5))),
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

/// Sticky bottom action bar for forms/details (respects safe area & tablet measure).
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
        child: XConstrainedBody(
          maxWidth: 780,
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
            child: CircularProgressIndicator(strokeWidth: 2, color: spinnerColor),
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
                side: BorderSide(color: c.danger.withValues(alpha: 0.45)),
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
