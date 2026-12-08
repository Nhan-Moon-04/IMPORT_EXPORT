import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../theme/app_theme.dart';
import '../utils/formatters.dart';
import 'x_basics.dart';

/// Validators (return Vietnamese messages).
class V {
  static String? Function(String?) required([String label = 'Trường này']) =>
      (v) => (v == null || v.trim().isEmpty) ? '$label là bắt buộc' : null;

  static String? Function(String?) positive([String label = 'Giá trị']) => (v) {
        final n = numOrNull(v);
        if (n == null) return '$label phải là số';
        if (n <= 0) return '$label phải lớn hơn 0';
        return null;
      };

  static String? Function(String?) nonNegative([String label = 'Giá trị']) => (v) {
        if (v == null || v.trim().isEmpty) return null;
        final n = numOrNull(v);
        if (n == null) return '$label phải là số';
        if (n < 0) return '$label không được âm';
        return null;
      };

  static String? Function(String?) anyNumber([String label = 'Giá trị']) => (v) {
        if (v == null || v.trim().isEmpty) return null;
        final n = numOrNull(v);
        if (n == null) return '$label phải là số';
        return null;
      };

  static String? email(String? v) {
    if (v == null || v.trim().isEmpty) return null;
    return RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(v.trim()) ? null : 'Email không hợp lệ';
  }

  static String? Function(String?) minLen(int n, [String label = 'Giá trị']) =>
      (v) => (v ?? '').length < n ? '$label tối thiểu $n ký tự' : null;
}

/// Clean Fintech top-label wrapper — labels sit cleanly above the rounded input
/// so long Vietnamese labels NEVER collide with borders or truncate.
class _FieldLabel extends StatelessWidget {
  final String label;
  final bool required;
  const _FieldLabel(this.label, {this.required = false});

  @override
  Widget build(BuildContext context) {
    if (label.trim().isEmpty) return const SizedBox.shrink();
    final c = context.c;
    return Padding(
      padding: const EdgeInsets.only(left: 2, bottom: 6),
      child: Text.rich(
        TextSpan(children: [
          TextSpan(
            text: label,
            style: context.tt.labelMedium?.copyWith(color: c.textSub, fontWeight: FontWeight.w600),
          ),
          if (required) TextSpan(text: ' *', style: TextStyle(color: c.danger, fontWeight: FontWeight.w700)),
        ]),
        maxLines: 2,
        overflow: TextOverflow.ellipsis,
      ),
    );
  }
}

/// Modern top-labelled soft-filled text field.
class XTextField extends StatelessWidget {
  final TextEditingController? controller;
  final String label;
  final String? hint;
  final String? helper;
  final bool required;
  final TextInputType? keyboardType;
  final int maxLines;
  final String? Function(String?)? validator;
  final bool readOnly;
  final bool enabled;
  final VoidCallback? onTap;
  final ValueChanged<String>? onChanged;
  final Widget? suffix;
  final IconData? prefixIcon;
  final List<TextInputFormatter>? inputFormatters;
  final TextCapitalization textCapitalization;
  final bool obscureText;
  final String? initialValue;
  final TextInputAction? textInputAction;
  final Iterable<String>? autofillHints;
  final EdgeInsetsGeometry margin;

  const XTextField({
    super.key,
    this.controller,
    required this.label,
    this.hint,
    this.helper,
    this.required = false,
    this.keyboardType,
    this.maxLines = 1,
    this.validator,
    this.readOnly = false,
    this.enabled = true,
    this.onTap,
    this.onChanged,
    this.suffix,
    this.prefixIcon,
    this.inputFormatters,
    this.textCapitalization = TextCapitalization.none,
    this.obscureText = false,
    this.initialValue,
    this.textInputAction,
    this.autofillHints,
    this.margin = const EdgeInsets.only(bottom: 14),
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: margin,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          _FieldLabel(label, required: required),
          TextFormField(
            controller: controller,
            initialValue: controller == null ? initialValue : null,
            keyboardType: keyboardType,
            maxLines: obscureText ? 1 : maxLines,
            minLines: 1,
            readOnly: readOnly,
            enabled: enabled,
            onTap: onTap,
            onChanged: onChanged,
            obscureText: obscureText,
            inputFormatters: inputFormatters,
            textCapitalization: textCapitalization,
            textInputAction: textInputAction ?? (maxLines > 1 ? TextInputAction.newline : TextInputAction.next),
            autofillHints: autofillHints,
            validator: validator ?? (required ? V.required(label) : null),
            decoration: InputDecoration(
              hintText: hint ?? (label.isNotEmpty ? 'Nhập ${label.toLowerCase()}…' : null),
              helperText: helper,
              suffixIcon: suffix,
              prefixIcon: prefixIcon == null ? null : Icon(prefixIcon, size: 17),
            ),
          ),
        ],
      ),
    );
  }
}

/// Decimal/integer number field (supports negative values when [allowNegative]).
class XNumberField extends StatelessWidget {
  final TextEditingController controller;
  final String label;
  final String? suffixText;
  final bool required;
  final bool positive;
  final bool integer;
  final bool allowNegative;
  final bool enabled;
  final String? helper;
  final ValueChanged<String>? onChanged;
  final String? Function(String?)? validator;
  final EdgeInsetsGeometry margin;

  const XNumberField({
    super.key,
    required this.controller,
    required this.label,
    this.suffixText,
    this.required = false,
    this.positive = false,
    this.integer = false,
    this.allowNegative = false,
    this.enabled = true,
    this.helper,
    this.onChanged,
    this.validator,
    this.margin = const EdgeInsets.only(bottom: 14),
  });

  @override
  Widget build(BuildContext context) {
    final pattern = integer ? (allowNegative ? r'[0-9\-]' : r'[0-9]') : r'[0-9.,\-]';
    return Padding(
      padding: margin,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          _FieldLabel(label, required: required),
          TextFormField(
            controller: controller,
            enabled: enabled,
            onChanged: onChanged,
            keyboardType: TextInputType.numberWithOptions(decimal: !integer, signed: allowNegative),
            inputFormatters: [FilteringTextInputFormatter.allow(RegExp(pattern))],
            style: AppTheme.num(size: 14.5, weight: FontWeight.w600, color: context.c.text),
            validator: validator ??
                (v) {
                  if ((v ?? '').trim().isEmpty) return required ? '$label là bắt buộc' : null;
                  if (allowNegative) return V.anyNumber(label)(v);
                  return positive ? V.positive(label)(v) : V.nonNegative(label)(v);
                },
            decoration: InputDecoration(
              hintText: '0',
              suffixText: suffixText,
              helperText: helper,
            ),
          ),
        ],
      ),
    );
  }
}

/// Read-only field that opens a date picker. Shows dd/MM/yyyy.
class XDateField extends StatelessWidget {
  final String label;
  final DateTime? value;
  final ValueChanged<DateTime?> onChanged;
  final bool required;
  final bool clearable;
  final bool enabled;
  final DateTime? firstDate;
  final DateTime? lastDate;
  final EdgeInsetsGeometry margin;

  const XDateField({
    super.key,
    required this.label,
    required this.value,
    required this.onChanged,
    this.required = false,
    this.clearable = true,
    this.enabled = true,
    this.firstDate,
    this.lastDate,
    this.margin = const EdgeInsets.only(bottom: 14),
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final text = value == null ? '' : DateFormat('dd/MM/yyyy').format(value!);
    return Padding(
      padding: margin,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          _FieldLabel(label, required: required),
          FormField<DateTime>(
            initialValue: value,
            validator: (_) => required && value == null ? '$label là bắt buộc' : null,
            builder: (state) => InkWell(
              borderRadius: BorderRadius.circular(Sp.rInput),
              onTap: !enabled
                  ? null
                  : () async {
                      final now = DateTime.now();
                      final picked = await showDatePicker(
                        context: context,
                        initialDate: value ?? now,
                        firstDate: firstDate ?? DateTime(now.year - 10),
                        lastDate: lastDate ?? DateTime(now.year + 5),
                        helpText: label,
                        cancelText: 'Huỷ',
                        confirmText: 'Chọn',
                      );
                      if (picked != null) {
                        onChanged(picked);
                        state.didChange(picked);
                      }
                    },
              child: InputDecorator(
                decoration: InputDecoration(
                  errorText: state.errorText,
                  enabled: enabled,
                  suffixIconConstraints: const BoxConstraints(minWidth: 40, minHeight: 40),
                  suffixIcon: clearable && value != null && enabled
                      ? IconButton(
                          tooltip: 'Xoá ngày',
                          icon: const Icon(LucideIcons.x, size: 16),
                          onPressed: () {
                            onChanged(null);
                            state.didChange(null);
                          },
                        )
                      : const Icon(LucideIcons.calendar, size: 17),
                ),
                child: Text(
                  text.isEmpty ? 'Chọn ngày…' : text,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: text.isEmpty
                      ? TextStyle(fontSize: 13.5, color: c.muted)
                      : AppTheme.num(size: 14.5, weight: FontWeight.w600, color: c.text),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Dropdown for short fixed lists.
class XDropdown<T> extends StatelessWidget {
  final String label;
  final T? value;
  final List<(T, String)> items;
  final ValueChanged<T?>? onChanged;
  final bool required;
  final EdgeInsetsGeometry margin;

  const XDropdown({
    super.key,
    required this.label,
    required this.value,
    required this.items,
    this.onChanged,
    this.required = false,
    this.margin = const EdgeInsets.only(bottom: 14),
  });

  @override
  Widget build(BuildContext context) {
    final has = items.any((e) => e.$1 == value);
    return Padding(
      padding: margin,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          _FieldLabel(label, required: required),
          DropdownButtonFormField<T>(
            initialValue: has ? value : null,
            isExpanded: true,
            onChanged: onChanged,
            validator: (v) => required && v == null ? '$label là bắt buộc' : null,
            decoration: const InputDecoration(),
            icon: Icon(LucideIcons.chevronDown, size: 17, color: context.c.muted),
            borderRadius: BorderRadius.circular(16),
            dropdownColor: context.c.surface,
            items: [
              for (final i in items)
                DropdownMenuItem<T>(value: i.$1, child: Text(i.$2, overflow: TextOverflow.ellipsis)),
            ],
          ),
        ],
      ),
    );
  }
}

/// Field that looks like a soft input and opens a picker sheet.
class XPickerField extends StatelessWidget {
  final String label;
  final String? valueLabel;
  final VoidCallback? onTap;
  final bool required;
  final String? errorText;
  final VoidCallback? onClear;
  final IconData icon;
  final EdgeInsetsGeometry margin;

  const XPickerField({
    super.key,
    required this.label,
    required this.valueLabel,
    required this.onTap,
    this.required = false,
    this.errorText,
    this.onClear,
    this.icon = LucideIcons.chevronsUpDown,
    this.margin = const EdgeInsets.only(bottom: 14),
  });

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final has = (valueLabel ?? '').isNotEmpty;
    return Padding(
      padding: margin,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          _FieldLabel(label, required: required),
          FormField<String>(
            validator: (_) => required && !has ? '$label là bắt buộc' : null,
            builder: (state) => InkWell(
              borderRadius: BorderRadius.circular(Sp.rInput),
              onTap: onTap,
              child: InputDecorator(
                decoration: InputDecoration(
                  errorText: errorText ?? state.errorText,
                  enabled: onTap != null,
                  suffixIconConstraints: const BoxConstraints(minWidth: 40, minHeight: 40),
                  suffixIcon: has && onClear != null && onTap != null
                      ? IconButton(tooltip: 'Bỏ chọn', icon: const Icon(LucideIcons.x, size: 16), onPressed: onClear)
                      : Icon(icon, size: 17),
                ),
                child: Text(
                  has ? valueLabel! : 'Chọn ${label.toLowerCase()}…',
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(
                    fontSize: 14,
                    fontWeight: has ? FontWeight.w600 : FontWeight.w500,
                    color: !has ? c.muted : (onTap == null ? c.muted : c.text),
                  ),
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// Switch row with title and optional description.
class XSwitchRow extends StatelessWidget {
  final String title;
  final String? subtitle;
  final bool value;
  final ValueChanged<bool>? onChanged;

  const XSwitchRow({super.key, required this.title, this.subtitle, required this.value, this.onChanged});

  @override
  Widget build(BuildContext context) {
    return SwitchListTile.adaptive(
      contentPadding: EdgeInsets.zero,
      title: Text(title, style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
      subtitle: subtitle == null ? null : Text(subtitle!, style: context.tt.bodySmall?.copyWith(color: context.c.muted)),
      value: value,
      onChanged: onChanged,
    );
  }
}

/// Section heading inside forms to group related fields with clear visual rhythm.
class FormGroupTitle extends StatelessWidget {
  final String text;
  const FormGroupTitle(this.text, {super.key});

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 12, bottom: 10),
        child: Row(children: [
          Container(
            width: 4,
            height: 16,
            decoration: BoxDecoration(
              color: context.c.primary,
              borderRadius: BorderRadius.circular(3),
            ),
          ),
          const SizedBox(width: 9),
          Expanded(
            child: Text(
              text,
              style: context.tt.titleSmall?.copyWith(color: context.c.primary, letterSpacing: -0.1),
            ),
          ),
        ]),
      );
}

/// Searchable picker sheet over an async or static list.
Future<Map<String, dynamic>?> pickFromList(
  BuildContext context, {
  required String title,
  required Future<List<Map<String, dynamic>>> Function(String query) loader,
  required String Function(Map<String, dynamic>) titleOf,
  String Function(Map<String, dynamic>)? subtitleOf,
  Widget Function(Map<String, dynamic>)? trailingOf,
  String hint = 'Tìm kiếm…',
  String? selectedId,
  String emptyText = 'Không có dữ liệu phù hợp',
}) {
  return showXSheet<Map<String, dynamic>>(
    context,
    title: title,
    expand: true,
    builder: (ctx) => _PickerBody(
      loader: loader,
      titleOf: titleOf,
      subtitleOf: subtitleOf,
      trailingOf: trailingOf,
      hint: hint,
      selectedId: selectedId,
      emptyText: emptyText,
    ),
  );
}

/// Filter helper for static lists used with [pickFromList].
List<Map<String, dynamic>> filterRows(List<Map<String, dynamic>> rows, String q, List<String> keys) {
  final s = q.trim().toLowerCase();
  if (s.isEmpty) return rows;
  return rows.where((r) => keys.any((k) => safeStr(r[k]).toLowerCase().contains(s))).toList();
}

class _PickerBody extends StatefulWidget {
  final Future<List<Map<String, dynamic>>> Function(String) loader;
  final String Function(Map<String, dynamic>) titleOf;
  final String Function(Map<String, dynamic>)? subtitleOf;
  final Widget Function(Map<String, dynamic>)? trailingOf;
  final String hint;
  final String? selectedId;
  final String emptyText;

  const _PickerBody({
    required this.loader,
    required this.titleOf,
    this.subtitleOf,
    this.trailingOf,
    required this.hint,
    this.selectedId,
    required this.emptyText,
  });

  @override
  State<_PickerBody> createState() => _PickerBodyState();
}

class _PickerBodyState extends State<_PickerBody> {
  final _ctl = TextEditingController();
  Timer? _debounce;
  List<Map<String, dynamic>> _rows = [];
  bool _loading = true;
  String? _error;
  int _seq = 0;

  @override
  void initState() {
    super.initState();
    _load('');
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _ctl.dispose();
    super.dispose();
  }

  Future<void> _load(String q) async {
    final seq = ++_seq;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final rows = await widget.loader(q);
      if (!mounted || seq != _seq) return;
      setState(() {
        _rows = rows;
        _loading = false;
      });
    } catch (e) {
      if (!mounted || seq != _seq) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Column(children: [
      Padding(
        padding: const EdgeInsets.fromLTRB(16, 12, 16, 8),
        child: TextField(
          controller: _ctl,
          autofocus: false,
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(
            hintText: widget.hint,
            fillColor: c.subtle,
            prefixIcon: const Icon(LucideIcons.search, size: 17),
            suffixIcon: _ctl.text.isEmpty
                ? null
                : IconButton(
                    tooltip: 'Xoá tìm kiếm',
                    icon: const Icon(LucideIcons.x, size: 16),
                    onPressed: () {
                      _ctl.clear();
                      setState(() {});
                      _load('');
                    },
                  ),
          ),
          onChanged: (v) {
            setState(() {});
            _debounce?.cancel();
            _debounce = Timer(const Duration(milliseconds: 260), () => _load(v));
          },
        ),
      ),
      Expanded(
        child: _loading
            ? const XLoadingList(count: 6, height: 64)
            : _error != null
                ? XError(message: _error!, onRetry: () => _load(_ctl.text))
                : _rows.isEmpty
                    ? XEmpty(icon: LucideIcons.searchX, title: widget.emptyText)
                    : ListView.separated(
                        padding: const EdgeInsets.only(bottom: 24),
                        itemCount: _rows.length,
                        separatorBuilder: (_, _) => Divider(height: 1, indent: 16, endIndent: 16, color: c.border),
                        itemBuilder: (_, i) {
                          final r = _rows[i];
                          final sel = widget.selectedId != null && safeStr(r['id']) == widget.selectedId;
                          return XListRow(
                            title: widget.titleOf(r),
                            subtitle: widget.subtitleOf?.call(r),
                            trailing: sel
                                ? Icon(LucideIcons.check, size: 18, color: c.primary)
                                : widget.trailingOf?.call(r),
                            onTap: () => Navigator.pop(context, r),
                          );
                        },
                      ),
      ),
    ]);
  }
}

/// Debounced elevated pill search box for list screens.
class XSearchField extends StatefulWidget {
  final String hint;
  final ValueChanged<String> onChanged;
  final Duration debounce;
  final String initial;
  final EdgeInsetsGeometry padding;

  const XSearchField({
    super.key,
    required this.hint,
    required this.onChanged,
    this.debounce = const Duration(milliseconds: 300),
    this.initial = '',
    this.padding = const EdgeInsets.fromLTRB(16, 6, 16, 8),
  });

  @override
  State<XSearchField> createState() => _XSearchFieldState();
}

class _XSearchFieldState extends State<XSearchField> {
  late final TextEditingController _ctl = TextEditingController(text: widget.initial);
  Timer? _t;

  @override
  void dispose() {
    _t?.cancel();
    _ctl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Padding(
      padding: widget.padding,
      child: DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(16),
          boxShadow: [
            BoxShadow(color: c.cardShadow, blurRadius: 12, offset: const Offset(0, 3)),
          ],
        ),
        child: TextField(
          controller: _ctl,
          textInputAction: TextInputAction.search,
          onChanged: (v) {
            setState(() {});
            _t?.cancel();
            _t = Timer(widget.debounce, () => widget.onChanged(v.trim()));
          },
          onSubmitted: (v) {
            _t?.cancel();
            widget.onChanged(v.trim());
          },
          decoration: InputDecoration(
            hintText: widget.hint,
            fillColor: c.surface,
            contentPadding: const EdgeInsets.symmetric(horizontal: 16, vertical: 13),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(16),
              borderSide: BorderSide(color: c.border.withValues(alpha: 0.75), width: 0.8),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(16),
              borderSide: BorderSide(color: c.primary, width: 1.5),
            ),
            prefixIcon: Icon(LucideIcons.search, size: 17, color: c.muted),
            suffixIcon: _ctl.text.isEmpty
                ? null
                : IconButton(
                    tooltip: 'Xoá tìm kiếm',
                    icon: const Icon(LucideIcons.x, size: 16),
                    onPressed: () {
                      _ctl.clear();
                      setState(() {});
                      widget.onChanged('');
                    },
                  ),
          ),
        ),
      ),
    );
  }
}
