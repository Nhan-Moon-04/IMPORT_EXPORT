import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import 'hs_codes_data.dart';

const _yarnTypes = ['DTY', 'FDY', 'POY', 'PHTY', 'Khác'];
const _lusters = ['Semi Dull (SD)', 'Bright (BR)', 'Full Dull (FD)'];
const _countries = [
  'Trung Quốc',
  'Đài Loan',
  'Việt Nam',
  'Hàn Quốc',
  'Nhật Bản',
  'Thái Lan',
  'Ấn Độ',
  'Indonesia',
  'Malaysia',
  'Hoa Kỳ',
];

class ProductFormScreen extends ConsumerStatefulWidget {
  final Map<String, dynamic>? existing;
  const ProductFormScreen({super.key, this.existing});

  @override
  ConsumerState<ProductFormScreen> createState() => _ProductFormScreenState();
}

class _ProductFormScreenState extends ConsumerState<ProductFormScreen> {
  final _form = GlobalKey<FormState>();
  final _sku = TextEditingController();
  final _name = TextEditingController();
  final _nameVi = TextEditingController();
  final _nameEn = TextEditingController();
  final _group = TextEditingController();
  final _hsCode = TextEditingController();
  final _origin = TextEditingController(text: 'Trung Quốc');
  final _manufacturer = TextEditingController();
  final _composition = TextEditingController(text: '100% Polyester');
  final _denier = TextEditingController();
  final _filament = TextEditingController();
  final _twist = TextEditingController();
  final _tpm = TextEditingController();
  final _color = TextEditingController(text: 'Raw White');
  final _packaging = TextEditingController();
  final _quality = TextEditingController(text: 'Grade AA');
  final _certs = TextEditingController();
  final _notes = TextEditingController();

  String _yarnType = 'DTY';
  String _luster = 'Semi Dull (SD)';
  bool _saving = false;

  bool get _isEdit => widget.existing != null;

  @override
  void initState() {
    super.initState();
    final p = widget.existing;
    if (p != null) {
      final spec = p['specification'] is Map ? Map<String, dynamic>.from(p['specification'] as Map) : <String, dynamic>{};
      _sku.text = safeStr(p['sku']);
      _name.text = safeStr(p['name']);
      _nameVi.text = safeStr(p['nameVi']);
      _nameEn.text = safeStr(p['nameEn']);
      _group.text = safeStr(p['productGroup']);
      _hsCode.text = safeStr(p['hsCode']);
      _origin.text = safeStr(p['countryOfOrigin'], 'Trung Quốc');
      _manufacturer.text = safeStr(p['manufacturer']);
      _composition.text = safeStr(spec['composition'], safeStr(p['composition'], '100% Polyester'));
      _denier.text = safeStr(spec['denierCount']);
      _filament.text = spec['filamentCount'] == null ? '' : '${safeInt(spec['filamentCount'])}';
      _twist.text = safeStr(spec['twistDirection']);
      _tpm.text = safeStr(spec['tpm']);
      _color.text = safeStr(spec['color']);
      _packaging.text = safeStr(spec['packagingType']);
      _quality.text = safeStr(spec['qualityStandard']);
      _certs.text = safeStr(spec['certifications']);
      _notes.text = safeStr(p['notes']);
      final yt = safeStr(spec['yarnType'], 'DTY');
      _yarnType = _yarnTypes.contains(yt) ? yt : 'Khác';
      final lus = safeStr(spec['sDorTBR'] ?? spec['sdorTBR']);
      if (_lusters.contains(lus)) _luster = lus;
    }
  }

  @override
  void dispose() {
    _sku.dispose();
    _name.dispose();
    _nameVi.dispose();
    _nameEn.dispose();
    _group.dispose();
    _hsCode.dispose();
    _origin.dispose();
    _manufacturer.dispose();
    _composition.dispose();
    _denier.dispose();
    _filament.dispose();
    _twist.dispose();
    _tpm.dispose();
    _color.dispose();
    _packaging.dispose();
    _quality.dispose();
    _certs.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _pickHs() async {
    final rows = [
      for (final h in kVietnamYarnHsCodes)
        {'id': h.code, 'code': h.code, 'group': h.group, 'desc': h.description, 'tax': 'MFN ${h.mfnTax}% · VAT ${h.vat}%'},
    ];
    final picked = await pickFromList(
      context,
      title: 'Chọn mã HS sợi',
      hint: 'Tìm mã HS, DTY, FDY, POY…',
      loader: (q) async => filterRows(rows, q, ['code', 'group', 'desc']),
      titleOf: (r) => '${r['code']} (${r['group']})',
      subtitleOf: (r) => '${r['tax']} · ${r['desc']}',
    );
    if (picked != null) _hsCode.text = safeStr(picked['code']);
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _saving = true);
    try {
      final oldSpec = widget.existing?['specification'] is Map
          ? Map<String, dynamic>.from(widget.existing!['specification'] as Map)
          : <String, dynamic>{};

      final body = {
        'sku': _sku.text.trim(),
        'name': _name.text.trim(),
        'nameVi': strOrNull(_nameVi.text) ?? _name.text.trim(),
        'nameEn': strOrNull(_nameEn.text),
        'productGroup': strOrNull(_group.text) ?? _yarnType,
        'description': widget.existing?['description'],
        'unit': safeStr(widget.existing?['unit'], 'kg'),
        'composition': strOrNull(_composition.text),
        'manufacturer': strOrNull(_manufacturer.text),
        'countryOfOrigin': strOrNull(_origin.text),
        'hsCode': strOrNull(_hsCode.text),
        'notes': strOrNull(_notes.text),
        'specification': {
          'yarnType': _yarnType,
          'composition': strOrNull(_composition.text),
          'denierCount': strOrNull(_denier.text),
          'filamentCount': _filament.text.trim().isEmpty ? null : safeInt(_filament.text),
          'twistDirection': strOrNull(_twist.text),
          'tpm': strOrNull(_tpm.text),
          'color': strOrNull(_color.text),
          'sDorTBR': _luster,
          'packagingType': strOrNull(_packaging.text),
          'weightPerUnit': oldSpec['weightPerUnit'],
          'qualityStandard': strOrNull(_quality.text),
          'certifications': strOrNull(_certs.text),
        },
      };

      final api = ref.read(apiClientProvider);
      if (_isEdit) {
        await api.put('/api/products/${widget.existing!['id']}', data: body);
      } else {
        await api.post('/api/products', data: body);
      }
      if (!mounted) return;
      showSnack(context, _isEdit ? 'Đã cập nhật sản phẩm' : 'Đã tạo sản phẩm ${_sku.text.trim()}');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: Text(_isEdit ? 'Sửa sản phẩm' : 'Thêm sản phẩm')),
      body: Form(
        key: _form,
        child: ListView(padding: Sp.page, children: [
          const FormGroupTitle('Định danh sản phẩm'),
          XTextField(controller: _sku, label: 'Mã SKU', required: true, textCapitalization: TextCapitalization.characters),
          XTextField(controller: _name, label: 'Tên sản phẩm', required: true),
          XTextField(controller: _nameVi, label: 'Tên tiếng Việt / khai hải quan'),
          XTextField(controller: _nameEn, label: 'Tên tiếng Anh'),
          Row(children: [
            Expanded(
              child: XDropdown<String>(
                label: 'Loại sợi',
                value: _yarnType,
                items: [for (final t in _yarnTypes) (t, t)],
                onChanged: (v) => setState(() => _yarnType = v ?? 'DTY'),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _group, label: 'Nhóm hàng', hint: 'DTY, FDY, POY…')),
          ]),
          const FormGroupTitle('Thông số kỹ thuật sợi'),
          XTextField(controller: _composition, label: 'Thành phần'),
          Row(children: [
            Expanded(child: XTextField(controller: _denier, label: 'Denier', hint: 'VD: 150D')),
            const SizedBox(width: 12),
            Expanded(child: XNumberField(controller: _filament, label: 'Số sợi (Filament)', integer: true)),
          ]),
          XDropdown<String>(
            label: 'Độ bóng (Luster)',
            value: _luster,
            items: [for (final l in _lusters) (l, l)],
            onChanged: (v) => setState(() => _luster = v ?? _lusters.first),
          ),
          Row(children: [
            Expanded(child: XTextField(controller: _color, label: 'Màu sắc')),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _tpm, label: 'Độ xoắn (TPM)')),
          ]),
          Row(children: [
            Expanded(child: XTextField(controller: _twist, label: 'Chiều xoắn (S/Z)')),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _packaging, label: 'Đóng gói')),
          ]),
          Row(children: [
            Expanded(child: XTextField(controller: _quality, label: 'Tiêu chuẩn chất lượng')),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _certs, label: 'Chứng nhận', hint: 'GRS, Oeko-Tex…')),
          ]),
          const FormGroupTitle('Hải quan & xuất xứ'),
          XTextField(
            controller: _hsCode,
            label: 'Mã HS Code',
            hint: 'VD: 5402.33.90',
            suffix: IconButton(tooltip: 'Chọn mã HS gợi ý', icon: const Icon(LucideIcons.list, size: 18), onPressed: _pickHs),
          ),
          XTextField(
            controller: _origin,
            label: 'Xuất xứ',
            suffix: IconButton(
              tooltip: 'Chọn quốc gia',
              icon: const Icon(LucideIcons.globe, size: 18),
              onPressed: () async {
                final picked = await pickFromList(
                  context,
                  title: 'Chọn nước xuất xứ',
                  loader: (q) async => filterRows([for (final c in _countries) {'id': c, 'name': c}], q, ['name']),
                  titleOf: (r) => safeStr(r['name']),
                );
                if (picked != null) _origin.text = safeStr(picked['name']);
              },
            ),
          ),
          XTextField(controller: _manufacturer, label: 'Nhà sản xuất'),
          XTextField(controller: _notes, label: 'Ghi chú', maxLines: 3),
        ]),
      ),
      bottomNavigationBar: XBottomBar(children: [
        XButton(label: _isEdit ? 'Lưu thay đổi' : 'Tạo sản phẩm', icon: LucideIcons.check, loading: _saving, onPressed: _save),
      ]),
    );
  }
}
