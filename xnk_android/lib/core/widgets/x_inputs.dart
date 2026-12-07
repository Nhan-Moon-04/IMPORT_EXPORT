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

  static String? email(String? v) {
    if (v == null || v.trim().isEmpty) return null;
    return RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(v.trim()) ? null : 'Email không hợp lệ';
  }

  static String? Function(String?) minLen(int n, [String label = 'Giá trị']) =>
      (v) => (v ?? '').length < n ? '$label tối thiểu $n ký tự' : null;
}

/// Labelled text field with visible label (never placeholder-only).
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
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: TextFormField(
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
          labelText: required ? '$label *' : label,
          hintText: hint,
          helperText: helper,
          suffixIcon: suffix,
          prefixIcon: prefixIcon == null ? null : Icon(prefixIcon, size: 18),
        ),
      ),
    );
  }
}

/// Decimal number field (accepts `1,234.5`).
class XNumberField extends StatelessWidget {
  final TextEditingController controller;
  final String label;
  final String? suffixText;
  final bool required;
  final bool positive;
  final bool integer;
  final bool enabled;
  final String? helper;
  final ValueChanged<String>? onChanged;
  final String? Function(String?)? validator;

  const XNumberField({
    super.key,
    required this.controller,
    required this.label,
    this.suffixText,
    this.required = false,
    this.positive = false,
    this.integer = false,
    this.enabled = true,
    this.helper,
    this.onChanged,
    this.validator,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: TextFormField(
        controller: controller,
        enabled: enabled,
        onChanged: onChanged,
        keyboardType: TextInputType.numberWithOptions(decimal: !integer),
        inputFormatters: [FilteringTextInputFormatter.allow(RegExp(integer ? r'[0-9]' : r'[0-9.,\-]'))],
        style: AppTheme.num(size: 15, weight: FontWeight.w500, color: context.c.text),
        validator: validator ??
            (v) {
              if ((v ?? '').trim().isEmpty) return required ? '$label là bắt buộc' : null;
              return positive ? V.positive(label)(v) : V.nonNegative(label)(v);
            },
        decoration: InputDecoration(
          labelText: required ? '$label *' : label,
          suffixText: suffixText,
          helperText: helper,
        ),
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
  });

  @override
  Widget build(BuildContext context) {
    final text = value == null ? '' : DateFormat('dd/MM/yyyy').format(value!);
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: FormField<DateTime>(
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
            isEmpty: text.isEmpty,
            decoration: InputDecoration(
              labelText: required ? '$label *' : label,
              errorText: state.errorText,
              enabled: enabled,
              suffixIcon: clearable && value != null && enabled
                  ? IconButton(
                      tooltip: 'Xoá ngày',
                      icon: const Icon(LucideIcons.x, size: 18),
                      onPressed: () {
                        onChanged(null);
                        state.didChange(null);
                      },
                    )
                  : const Icon(LucideIcons.calendar, size: 18),
            ),
            child: Text(text, style: AppTheme.num(size: 15, weight: FontWeight.w500, color: context.c.text)),
          ),
        ),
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

  const XDropdown({super.key, required this.label, required this.value, required this.items, this.onChanged, this.required = false});

  @override
  Widget build(BuildContext context) {
    final has = items.any((e) => e.$1 == value);
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: DropdownButtonFormField<T>(
        initialValue: has ? value : null,
        isExpanded: true,
        onChanged: onChanged,
        validator: (v) => required && v == null ? '$label là bắt buộc' : null,
        decoration: InputDecoration(labelText: required ? '$label *' : label),
        borderRadius: BorderRadius.circular(Sp.rCard),
        dropdownColor: context.c.surface,
        items: [
          for (final i in items)
            DropdownMenuItem<T>(value: i.$1, child: Text(i.$2, overflow: TextOverflow.ellipsis)),
        ],
      ),
    );
  }
}

/// Field that looks like an input and opens a picker (use with [pickFromList]).
class XPickerField extends StatelessWidget {
  final String label;
  final String? valueLabel;
  final VoidCallback? onTap;
  final bool required;
  final String? errorText;
  final VoidCallback? onClear;
  final IconData icon;

  const XPickerField({
    super.key,
    required this.label,
    required this.valueLabel,
    required this.onTap,
    this.required = false,
    this.errorText,
    this.onClear,
    this.icon = LucideIcons.chevronsUpDown,
  });

  @override
  Widget build(BuildContext context) {
    final has = (valueLabel ?? '').isNotEmpty;
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: FormField<String>(
        validator: (_) => required && !has ? '$label là bắt buộc' : null,
        builder: (state) => InkWell(
          borderRadius: BorderRadius.circular(Sp.rInput),
          onTap: onTap,
          child: InputDecorator(
            isEmpty: !has,
            decoration: InputDecoration(
              labelText: required ? '$label *' : label,
              errorText: errorText ?? state.errorText,
              enabled: onTap != null,
              suffixIcon: has && onClear != null && onTap != null
                  ? IconButton(tooltip: 'Bỏ chọn', icon: const Icon(LucideIcons.x, size: 18), onPressed: onClear)
                  : Icon(icon, size: 18),
            ),
            child: Text(valueLabel ?? '', maxLines: 2, overflow: TextOverflow.ellipsis,
                style: TextStyle(fontSize: 15, color: onTap == null ? context.c.muted : context.c.text)),
          ),
        ),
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
    return SwitchListTile(
      contentPadding: EdgeInsets.zero,
      title: Text(title, style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
      subtitle: subtitle == null ? null : Text(subtitle!, style: context.tt.bodySmall?.copyWith(color: context.c.muted)),
      value: value,
      onChanged: onChanged,
    );
  }
}

/// Small heading inside forms to group fields.
class FormGroupTitle extends StatelessWidget {
  final String text;
  const FormGroupTitle(this.text, {super.key});

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(top: 8, bottom: 12),
        child: Text(text, style: context.tt.titleSmall?.copyWith(color: context.c.primary)),
      );
}

/// Searchable picker sheet over an async or static list.
///
/// [loader] receives the current query (debounced) and returns rows. For a
/// static list, filter locally inside the loader.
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
          decoration: InputDecoration(hintText: widget.hint, prefixIcon: const Icon(LucideIcons.search, size: 18)),
          onChanged: (v) {
            _debounce?.cancel();
            _debounce = Timer(const Duration(milliseconds: 280), () => _load(v));
          },
        ),
      ),
      Expanded(
        child: _loading
            ? const Center(child: CircularProgressIndicator())
            : _error != null
                ? XError(message: _error!, onRetry: () => _load(_ctl.text))
                : _rows.isEmpty
                    ? XEmpty(icon: LucideIcons.searchX, title: widget.emptyText)
                    : ListView.separated(
                        padding: const EdgeInsets.only(bottom: 24),
                        itemCount: _rows.length,
                        separatorBuilder: (_, _) => Divider(height: 1, indent: 16, color: c.border),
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

/// Debounced search box for list screens.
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
    this.debounce = const Duration(milliseconds: 350),
    this.initial = '',
    this.padding = const EdgeInsets.fromLTRB(16, 8, 16, 8),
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
    return Padding(
      padding: widget.padding,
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
          prefixIcon: const Icon(LucideIcons.search, size: 18),
          suffixIcon: _ctl.text.isEmpty
              ? null
              : IconButton(
                  tooltip: 'Xoá tìm kiếm',
                  icon: const Icon(LucideIcons.x, size: 18),
                  onPressed: () {
                    _ctl.clear();
                    setState(() {});
                    widget.onChanged('');
                  },
                ),
        ),
      ),
    );
  }
}
