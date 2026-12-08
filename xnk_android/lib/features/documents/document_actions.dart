import 'dart:convert';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../notifications/alerts_provider.dart';
import '../shipments/shipment_detail_screen.dart';

/// Shared document creation / edit / upload flows used by Shipments and Documents.
/// Each returns `true` when data changed.

Future<bool?> openInvoiceForm(
  BuildContext context, {
  String? shipmentId,
  String type = 'CommercialInvoice',
}) {
  if (type.toLowerCase() == 'billoflading') {
    return pushPage<bool>(context, _BillOfLadingFormPage(shipmentId: shipmentId));
  }
  return pushPage<bool>(context, _InvoiceFormPage(shipmentId: shipmentId, initialType: type));
}

Future<bool?> openPackingListForm(BuildContext context, {String? shipmentId}) {
  return pushPage<bool>(context, _PackingListFormPage(shipmentId: shipmentId));
}

Future<bool?> openCustomsForm(
  BuildContext context, {
  Map<String, dynamic>? existing,
  String? shipmentId,
}) {
  return pushPage<bool>(context, _CustomsFormPage(existing: existing, shipmentId: shipmentId));
}

Future<bool?> openUploadDocument(
  BuildContext context, {
  String? shipmentId,
  String? category,
  String? entityType,
  String? entityId,
}) {
  return showXSheet<bool>(
    context,
    title: 'Tải lên chứng từ',
    expand: true,
    builder: (_) => _UploadDocSheet(
      shipmentId: shipmentId,
      initialCategory: category,
      entityType: entityType,
      entityId: entityId,
    ),
  );
}

Future<bool?> openUploadCoSheet(BuildContext context, {String? shipmentId, bool? shipmentRequireCo}) {
  return showXSheet<bool>(
    context,
    title: 'Tải lên C/O xuất xứ',
    expand: true,
    builder: (_) => _UploadCoSheet(shipmentId: shipmentId, shipmentRequireCo: shipmentRequireCo),
  );
}

Future<bool?> openPackingListDetail(BuildContext context, String packingListId, {bool canDelete = false}) {
  return showXSheet<bool>(
    context,
    title: 'Chi tiết Packing List',
    expand: true,
    builder: (_) => _PackingListDetailSheet(packingListId: packingListId, canDelete: canDelete),
  );
}

/// Parses JSON stored in B/L or Customs `notes` defensively.
Map<String, dynamic>? tryParseJsonMap(dynamic raw) {
  final s = safeStr(raw);
  if (!s.startsWith('{') || !s.endsWith('}')) return null;
  try {
    final decoded = jsonDecode(s);
    if (decoded is Map) return Map<String, dynamic>.from(decoded);
  } catch (_) {}
  return null;
}

String _guessCategory(String fileName) {
  final l = fileName.toLowerCase();
  if (l.contains('contract') || l.contains('hopdong') || l.contains('hd_') || l.contains('sc_')) {
    return 'Contract';
  }
  if (l.contains('invoice') || l.contains('ci_') || l.contains('inv_') || l.contains('pi_')) {
    return 'CommercialInvoice';
  }
  if (l.contains('packing') || l.contains('pl_') || l.contains('pkl')) return 'PackingList';
  if (l.contains('bl_') || l.contains('b_l') || l.contains('bill') || l.contains('vandon')) {
    return 'BillOfLading';
  }
  if (l.contains('co_') || l.contains('c_o') || l.contains('origin') || l.contains('xuatxu')) {
    return 'CertificateOfOrigin';
  }
  if (l.contains('customs') || l.contains('tokhai') || l.contains('tkhq') || l.contains('vnaccs')) {
    return 'CustomsDeclaration';
  }
  if (l.contains('booking')) return 'BookingConfirmation';
  if (l.contains('insurance') || l.contains('baohiem')) return 'InsuranceCertificate';
  return 'Other';
}

Future<Map<String, dynamic>?> _pickOpenShipment(BuildContext context, ApiClient api, {String? selectedId}) {
  return pickFromList(
    context,
    title: 'Chọn lô hàng',
    hint: 'Tìm mã lô, đối tác…',
    selectedId: selectedId,
    loader: (q) async {
      final all = await api.getAll('/api/shipments', pageSize: 200, maxItems: 500, query: {'search': q});
      return all.where((s) => !isShipmentCompleted(s['status']) && !isShipmentCancelled(s['status'])).toList();
    },
    titleOf: (s) => safeStr(s['shipmentCode'], '—'),
    subtitleOf: (s) {
      final partner = isImport(s['type']) ? safeStr(s['supplierName']) : safeStr(s['customerName']);
      return '${shipmentTypeLabel(s['type'])}${partner.isEmpty ? '' : ' · $partner'}';
    },
    trailingOf: (s) => StatusChip.meta(shipmentStatusMeta(s['status']), dense: true),
  );
}

// ═════════════════════════ 1. Invoice / Sales Contract Form ═════════════════════════

class _InvLine {
  final TextEditingController code;
  final TextEditingController name;
  final TextEditingController unit;
  final TextEditingController qty;
  final TextEditingController price;
  final String? productId;
  final String? hsCode;
  final String? origin;

  _InvLine({
    String code = '',
    String name = '',
    String unit = 'kg',
    String qty = '',
    String price = '',
    this.productId,
    this.hsCode,
    this.origin,
  })  : code = TextEditingController(text: code),
        name = TextEditingController(text: name),
        unit = TextEditingController(text: unit),
        qty = TextEditingController(text: qty),
        price = TextEditingController(text: price);

  double get amount => safeNum(qty.text) * safeNum(price.text);

  void dispose() {
    code.dispose();
    name.dispose();
    unit.dispose();
    qty.dispose();
    price.dispose();
  }
}

class _InvoiceFormPage extends ConsumerStatefulWidget {
  final String? shipmentId;
  final String initialType;
  const _InvoiceFormPage({this.shipmentId, required this.initialType});

  @override
  ConsumerState<_InvoiceFormPage> createState() => _InvoiceFormPageState();
}

class _InvoiceFormPageState extends ConsumerState<_InvoiceFormPage> {
  final _form = GlobalKey<FormState>();
  final _number = TextEditingController();
  final _payTerms = TextEditingController();
  final _discount = TextEditingController(text: '0');
  final _other = TextEditingController(text: '0');
  final _notes = TextEditingController();
  final List<_InvLine> _lines = [];

  late String _type = widget.initialType;
  String _currency = 'USD';
  DateTime _date = DateTime.now();
  String? _shipmentId;
  String? _shipmentCode;
  bool _loadingShip = false;
  bool _saving = false;

  bool get _isContract => _type == 'SalesContract';

  @override
  void initState() {
    super.initState();
    _shipmentId = widget.shipmentId;
    final tag = DateFormat('yyyyMMdd').format(_date);
    _number.text = _isContract ? 'SC-$tag' : 'INV-$tag';
    if (_shipmentId != null) {
      _loadShipment(_shipmentId!);
    }
  }

  @override
  void dispose() {
    _number.dispose();
    _payTerms.dispose();
    _discount.dispose();
    _other.dispose();
    _notes.dispose();
    for (final l in _lines) {
      l.dispose();
    }
    super.dispose();
  }

  Future<void> _loadShipment(String id) async {
    setState(() => _loadingShip = true);
    try {
      final api = ref.read(apiClientProvider);
      final s = extractMap(await api.get('/api/shipments/$id'));
      var items = listOf(s['items']);
      if (items.isEmpty) {
        items = extractList(await api.get('/api/shipments/$id/items'));
      }
      if (!mounted) return;
      for (final l in _lines) {
        l.dispose();
      }
      _lines.clear();
      for (final it in items) {
        _lines.add(_InvLine(
          code: safeStr(it['sku']),
          name: safeStr(it['productName']),
          unit: safeStr(it['unit'], 'kg'),
          qty: safeNum(it['quantity']).toString(),
          price: safeNum(it['unitPrice']).toString(),
          productId: strOrNull(safeStr(it['productId'])),
          hsCode: strOrNull(safeStr(it['hsCode'])),
          origin: strOrNull(safeStr(it['origin'])),
        ));
      }
      setState(() {
        _shipmentId = id;
        _shipmentCode = safeStr(s['shipmentCode']);
        _currency = safeStr(s['currency'], 'USD');
        if (_number.text.endsWith(DateFormat('yyyyMMdd').format(_date)) && _shipmentCode!.isNotEmpty) {
          _number.text = '${_isContract ? 'SC' : 'INV'}-$_shipmentCode';
        }
        _loadingShip = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() => _loadingShip = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  double get _subTotal => _lines.fold(0.0, (s, l) => s + l.amount);
  double get _total => _subTotal - safeNum(_discount.text) + safeNum(_other.text);

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    if (_shipmentId == null) {
      showSnack(context, 'Vui lòng chọn lô hàng', error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      final api = ref.read(apiClientProvider);
      final body = {
        'invoiceNumber': _number.text.trim(),
        'invoiceDate': toApiDate(_date),
        'type': _type,
        'paymentTerms': strOrNull(_payTerms.text),
        'currency': _currency,
        'discount': safeNum(_discount.text),
        'otherCharges': safeNum(_other.text),
        'notes': strOrNull(_notes.text),
        'shipmentId': _shipmentId,
        'items': [
          for (final l in _lines)
            if (l.name.text.trim().isNotEmpty || safeNum(l.qty.text) > 0)
              {
                'productCode': strOrNull(l.code.text),
                'productName': strOrNull(l.name.text),
                'description': strOrNull(l.name.text),
                'unit': strOrNull(l.unit.text) ?? 'kg',
                'quantity': safeNum(l.qty.text),
                'unitPrice': safeNum(l.price.text),
                'hsCode': ?l.hsCode,
                'countryOfOrigin': ?l.origin,
                'productId': ?l.productId,
              },
        ],
      };
      final res = await api.post('/api/invoices', data: body);
      final created = extractMap(res);
      ref.invalidate(alertsProvider);
      if (!mounted) return;
      showSnack(context, 'Đã tạo ${invoiceTypeLabel(_type)} ${_number.text.trim()}');

      final newId = safeStr(created['id']);
      if (newId.isNotEmpty) {
        final attach = await confirmAction(
          context,
          title: 'Đính kèm tệp bản scan?',
          message: 'Bạn có muốn tải tệp PDF/Excel cho chứng từ vừa tạo không?',
          confirmLabel: 'Tải tệp lên',
          cancelLabel: 'Để sau',
        );
        if (attach && mounted) {
          await openUploadDocument(
            context,
            shipmentId: _shipmentId,
            category: _isContract ? 'Contract' : 'CommercialInvoice',
            entityType: 'Invoice',
            entityId: newId,
          );
        }
      }
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final typeOptions = _isContract
        ? const [('SalesContract', 'Hợp đồng (Sales Contract)')]
        : const [
            ('CommercialInvoice', 'Commercial Invoice'),
            ('ProformaInvoice', 'Proforma Invoice'),
            ('DebitNote', 'Debit Note'),
            ('CreditNote', 'Credit Note'),
          ];

    return Scaffold(
      appBar: AppBar(title: Text(_isContract ? 'Tạo hợp đồng' : 'Tạo Invoice')),
      body: Form(
        key: _form,
        child: ListView(
          padding: Sp.page,
          children: [
            const FormGroupTitle('Thông tin chứng từ'),
            XPickerField(
              label: 'Lô hàng',
              required: true,
              valueLabel: _shipmentCode ?? (_loadingShip ? 'Đang tải…' : null),
              onTap: widget.shipmentId != null
                  ? null
                  : () async {
                      final picked = await _pickOpenShipment(context, ref.read(apiClientProvider), selectedId: _shipmentId);
                      if (picked != null) _loadShipment(safeStr(picked['id']));
                    },
            ),
            XDropdown<String>(
              label: 'Loại chứng từ',
              required: true,
              value: _type,
              items: typeOptions,
              onChanged: _isContract ? null : (v) => setState(() => _type = v ?? 'CommercialInvoice'),
            ),
            XTextField(controller: _number, label: _isContract ? 'Số hợp đồng' : 'Số Invoice', required: true),
            Row(children: [
              Expanded(
                child: XDateField(
                  label: _isContract ? 'Ngày ký' : 'Ngày Invoice',
                  required: true,
                  clearable: false,
                  value: _date,
                  onChanged: (d) {
                    if (d != null) setState(() => _date = d);
                  },
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: XDropdown<String>(
                  label: 'Tiền tệ',
                  value: _currency,
                  items: [for (final k in kCurrencies) (k, k)],
                  onChanged: (v) => setState(() => _currency = v ?? 'USD'),
                ),
              ),
            ]),
            XTextField(controller: _payTerms, label: 'Điều khoản thanh toán', hint: 'VD: T/T 30% đặt cọc, 70% trước khi giao'),
            Row(children: [
              Expanded(
                child: XNumberField(
                  controller: _discount,
                  label: 'Chiết khấu',
                  suffixText: _currency,
                  onChanged: (_) => setState(() {}),
                ),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: XNumberField(
                  controller: _other,
                  label: 'Phí khác',
                  suffixText: _currency,
                  onChanged: (_) => setState(() {}),
                ),
              ),
            ]),
            Row(children: [
              const Expanded(child: FormGroupTitle('Dòng hàng hoá')),
              TextButton.icon(
                onPressed: () => setState(() => _lines.add(_InvLine())),
                icon: const Icon(LucideIcons.plus, size: 16),
                label: const Text('Thêm dòng'),
              ),
            ]),
            if (_loadingShip)
              const Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator()))
            else if (_lines.isEmpty)
              XCard(
                padding: const EdgeInsets.all(16),
                child: Text('Chưa có dòng hàng. Chọn lô hàng để tự điền hoặc bấm "Thêm dòng".',
                    style: context.tt.bodySmall?.copyWith(color: c.muted)),
              )
            else
              for (var i = 0; i < _lines.length; i++)
                XCard(
                  margin: const EdgeInsets.only(bottom: 10),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                    Row(children: [
                      Text('Dòng ${i + 1}', style: context.tt.titleSmall),
                      const Spacer(),
                      Text(fmtMoney(_lines[i].amount, _currency),
                          style: AppTheme.num(size: 14, weight: FontWeight.w700, color: c.primary)),
                      IconButton(
                        tooltip: 'Xoá dòng',
                        icon: Icon(LucideIcons.trash2, size: 18, color: c.danger),
                        onPressed: () => setState(() => _lines.removeAt(i).dispose()),
                      ),
                    ]),
                    const SizedBox(height: 8),
                    Row(children: [
                      Expanded(flex: 2, child: XTextField(controller: _lines[i].code, label: 'Mã SKU')),
                      const SizedBox(width: 10),
                      Expanded(flex: 3, child: XTextField(controller: _lines[i].name, label: 'Tên hàng', required: true)),
                    ]),
                    Row(children: [
                      Expanded(
                        child: XNumberField(
                          controller: _lines[i].qty,
                          label: 'Số lượng',
                          positive: true,
                          required: true,
                          onChanged: (_) => setState(() {}),
                        ),
                      ),
                      const SizedBox(width: 8),
                      SizedBox(width: 72, child: XTextField(controller: _lines[i].unit, label: 'ĐVT')),
                      const SizedBox(width: 8),
                      Expanded(
                        child: XNumberField(
                          controller: _lines[i].price,
                          label: 'Đơn giá',
                          required: true,
                          onChanged: (_) => setState(() {}),
                        ),
                      ),
                    ]),
                  ]),
                ),
            const SizedBox(height: 12),
            XCard(
              color: c.subtle,
              child: Column(children: [
                InfoRow('Tạm tính', fmtMoney(_subTotal, _currency), numeric: true),
                Divider(height: 1, color: c.border),
                InfoRow('Tổng cộng', fmtMoney(_total, _currency), numeric: true, valueColor: c.primary),
              ]),
            ),
            const SizedBox(height: 16),
            XTextField(controller: _notes, label: 'Ghi chú', maxLines: 3),
          ],
        ),
      ),
      bottomNavigationBar: XBottomBar(children: [
        XButton(label: 'Lưu chứng từ', icon: LucideIcons.check, loading: _saving, onPressed: _save),
      ]),
    );
  }
}

// ═════════════════════════ 2. Bill of Lading Form ═════════════════════════

class _BillOfLadingFormPage extends ConsumerStatefulWidget {
  final String? shipmentId;
  const _BillOfLadingFormPage({this.shipmentId});

  @override
  ConsumerState<_BillOfLadingFormPage> createState() => _BillOfLadingFormPageState();
}

class _BillOfLadingFormPageState extends ConsumerState<_BillOfLadingFormPage> {
  final _form = GlobalKey<FormState>();
  final _blNo = TextEditingController();
  final _line = TextEditingController();
  final _vessel = TextEditingController();
  final _pol = TextEditingController();
  final _pod = TextEditingController();
  final _container = TextEditingController();
  final _seal = TextEditingController();
  final _packages = TextEditingController();
  final _gw = TextEditingController();
  final _notes = TextEditingController();

  String? _shipmentId;
  String? _shipmentCode;
  DateTime _date = DateTime.now();
  String _blType = 'Master B/L';
  String _freightTerm = 'Freight Prepaid';
  String _status = 'Original';
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _shipmentId = widget.shipmentId;
    if (_shipmentId != null) _loadShipment(_shipmentId!);
  }

  @override
  void dispose() {
    _blNo.dispose();
    _line.dispose();
    _vessel.dispose();
    _pol.dispose();
    _pod.dispose();
    _container.dispose();
    _seal.dispose();
    _packages.dispose();
    _gw.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _loadShipment(String id) async {
    try {
      final s = extractMap(await ref.read(apiClientProvider).get('/api/shipments/$id'));
      if (!mounted) return;
      final term = safeStr(s['deliveryTerm']).toUpperCase();
      setState(() {
        _shipmentId = id;
        _shipmentCode = safeStr(s['shipmentCode']);
        _pol.text = safeStr(s['portOfLoading']);
        _pod.text = safeStr(s['portOfDischarge']);
        if (s['totalGrossWeight'] != null) _gw.text = safeNum(s['totalGrossWeight']).toString();
        if (term == 'FOB' || term == 'EXW') _freightTerm = 'Freight Collect';
      });
    } catch (_) {}
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    if (_shipmentId == null) {
      showSnack(context, 'Vui lòng chọn lô hàng', error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      final meta = {
        'blType': _blType,
        'shippingLine': _line.text.trim(),
        'vesselVoyage': _vessel.text.trim(),
        'pol': _pol.text.trim(),
        'pod': _pod.text.trim(),
        'containerNo': _container.text.trim(),
        'sealNo': _seal.text.trim(),
        'packages': safeInt(_packages.text),
        'grossWeight': safeNum(_gw.text),
        'freightTerm': _freightTerm,
        'status': _status,
        'notes': _notes.text.trim(),
      };
      final res = await ref.read(apiClientProvider).post('/api/invoices', data: {
        'invoiceNumber': _blNo.text.trim(),
        'invoiceDate': toApiDate(_date),
        'type': 'BillOfLading',
        'paymentTerms': _freightTerm,
        'currency': 'USD',
        'notes': jsonEncode(meta),
        'shipmentId': _shipmentId,
        'items': const [],
      });
      final created = extractMap(res);
      ref.invalidate(alertsProvider);
      if (!mounted) return;
      showSnack(context, 'Đã tạo vận đơn ${_blNo.text.trim()}');
      final newId = safeStr(created['id']);
      if (newId.isNotEmpty) {
        final attach = await confirmAction(
          context,
          title: 'Đính kèm bản scan B/L?',
          message: 'Tải lên tệp PDF/hình ảnh cho vận đơn vừa tạo?',
          confirmLabel: 'Tải tệp lên',
          cancelLabel: 'Để sau',
        );
        if (attach && mounted) {
          await openUploadDocument(
            context,
            shipmentId: _shipmentId,
            category: 'BillOfLading',
            entityType: 'Invoice',
            entityId: newId,
          );
        }
      }
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Tạo vận đơn B/L')),
      body: Form(
        key: _form,
        child: ListView(padding: Sp.page, children: [
          const FormGroupTitle('Thông tin vận đơn'),
          XPickerField(
            label: 'Lô hàng',
            required: true,
            valueLabel: _shipmentCode,
            onTap: widget.shipmentId != null
                ? null
                : () async {
                    final s = await _pickOpenShipment(context, ref.read(apiClientProvider), selectedId: _shipmentId);
                    if (s != null) _loadShipment(safeStr(s['id']));
                  },
          ),
          XTextField(controller: _blNo, label: 'Số B/L', required: true, textCapitalization: TextCapitalization.characters),
          Row(children: [
            Expanded(
              child: XDateField(
                label: 'Ngày lên tàu (On-board)',
                required: true,
                clearable: false,
                value: _date,
                onChanged: (d) {
                  if (d != null) setState(() => _date = d);
                },
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: XDropdown<String>(
                label: 'Loại B/L',
                value: _blType,
                items: const [
                  ('Master B/L', 'Master B/L'),
                  ('House B/L', 'House B/L'),
                  ('Telex Release', 'Telex Release'),
                  ('Seaway Bill', 'Seaway Bill'),
                ],
                onChanged: (v) => setState(() => _blType = v ?? 'Master B/L'),
              ),
            ),
          ]),
          Row(children: [
            Expanded(
              child: XDropdown<String>(
                label: 'Cước phí',
                value: _freightTerm,
                items: const [('Freight Prepaid', 'Freight Prepaid'), ('Freight Collect', 'Freight Collect')],
                onChanged: (v) => setState(() => _freightTerm = v ?? 'Freight Prepaid'),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: XDropdown<String>(
                label: 'Trạng thái B/L',
                value: _status,
                items: const [
                  ('Draft', 'Draft'),
                  ('Original', 'Original'),
                  ('Surrendered', 'Surrendered'),
                  ('Telex', 'Telex'),
                  ('Released', 'Released'),
                ],
                onChanged: (v) => setState(() => _status = v ?? 'Original'),
              ),
            ),
          ]),
          const FormGroupTitle('Tàu & Container'),
          XTextField(controller: _line, label: 'Hãng tàu', hint: 'COSCO, SITC, ONE, EMC…'),
          XTextField(controller: _vessel, label: 'Tàu / Chuyến (Vessel / Voyage)'),
          Row(children: [
            Expanded(child: XTextField(controller: _pol, label: 'Cảng đi (POL)')),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _pod, label: 'Cảng đến (POD)')),
          ]),
          Row(children: [
            Expanded(child: XTextField(controller: _container, label: 'Số Container', textCapitalization: TextCapitalization.characters)),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _seal, label: 'Số Seal', textCapitalization: TextCapitalization.characters)),
          ]),
          Row(children: [
            Expanded(child: XNumberField(controller: _packages, label: 'Số kiện', integer: true)),
            const SizedBox(width: 12),
            Expanded(child: XNumberField(controller: _gw, label: 'Tổng GW', suffixText: 'kg')),
          ]),
          XTextField(controller: _notes, label: 'Ghi chú', maxLines: 2),
        ]),
      ),
      bottomNavigationBar: XBottomBar(children: [
        XButton(label: 'Lưu vận đơn', icon: LucideIcons.check, loading: _saving, onPressed: _save),
      ]),
    );
  }
}

// ═════════════════════════ 3. Packing List Form & Detail ═════════════════════════

class _PlLine {
  final TextEditingController code;
  final TextEditingController name;
  final TextEditingController packages;
  final TextEditingController weight;
  final TextEditingController lot;
  final TextEditingController container;
  final String? productId;

  _PlLine({
    String code = '',
    String name = '',
    String packages = '',
    String weight = '',
    String lot = '',
    String container = '',
    this.productId,
  })  : code = TextEditingController(text: code),
        name = TextEditingController(text: name),
        packages = TextEditingController(text: packages),
        weight = TextEditingController(text: weight),
        lot = TextEditingController(text: lot),
        container = TextEditingController(text: container);

  void dispose() {
    code.dispose();
    name.dispose();
    packages.dispose();
    weight.dispose();
    lot.dispose();
    container.dispose();
  }
}

class _PackingListFormPage extends ConsumerStatefulWidget {
  final String? shipmentId;
  const _PackingListFormPage({this.shipmentId});

  @override
  ConsumerState<_PackingListFormPage> createState() => _PackingListFormPageState();
}

class _PackingListFormPageState extends ConsumerState<_PackingListFormPage> {
  final _form = GlobalKey<FormState>();
  final _number = TextEditingController();
  final _totalPkg = TextEditingController();
  final _nw = TextEditingController();
  final _gw = TextEditingController();
  final _pallets = TextEditingController();
  final _packType = TextEditingController(text: 'Cartons');
  final _notes = TextEditingController();
  final List<_PlLine> _lines = [];

  DateTime _date = DateTime.now();
  String? _shipmentId;
  String? _shipmentCode;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    _shipmentId = widget.shipmentId;
    _number.text = 'PL-${DateFormat('yyyyMMdd').format(_date)}';
    if (_shipmentId != null) _loadShipment(_shipmentId!);
  }

  @override
  void dispose() {
    _number.dispose();
    _totalPkg.dispose();
    _nw.dispose();
    _gw.dispose();
    _pallets.dispose();
    _packType.dispose();
    _notes.dispose();
    for (final l in _lines) {
      l.dispose();
    }
    super.dispose();
  }

  Future<void> _loadShipment(String id) async {
    try {
      final api = ref.read(apiClientProvider);
      final s = extractMap(await api.get('/api/shipments/$id'));
      var items = listOf(s['items']);
      if (items.isEmpty) items = extractList(await api.get('/api/shipments/$id/items'));
      if (!mounted) return;
      for (final l in _lines) {
        l.dispose();
      }
      _lines.clear();
      var sumPkg = 0;
      var sumNw = 0.0;
      var sumGw = 0.0;
      for (final it in items) {
        final pkg = safeInt(it['packages']);
        final nw = safeNum(it['netWeight'] ?? it['quantity']);
        final gw = safeNum(it['grossWeight'], nw * 1.05);
        sumPkg += pkg;
        sumNw += nw;
        sumGw += gw;
        _lines.add(_PlLine(
          code: safeStr(it['sku']),
          name: safeStr(it['productName']),
          packages: pkg > 0 ? '$pkg' : '',
          weight: nw > 0 ? '$nw' : '',
          productId: strOrNull(safeStr(it['productId'])),
        ));
      }
      setState(() {
        _shipmentId = id;
        _shipmentCode = safeStr(s['shipmentCode']);
        if (_shipmentCode!.isNotEmpty) _number.text = 'PL-$_shipmentCode';
        if (sumPkg > 0) _totalPkg.text = '$sumPkg';
        if (sumNw > 0) _nw.text = sumNw.toStringAsFixed(2);
        if (sumGw > 0) _gw.text = sumGw.toStringAsFixed(2);
      });
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    if (_shipmentId == null) {
      showSnack(context, 'Vui lòng chọn lô hàng', error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      final api = ref.read(apiClientProvider);
      await api.post('/api/packinglists', data: {
        'packingListNumber': _number.text.trim(),
        'date': toApiDate(_date),
        'totalPackages': safeInt(_totalPkg.text),
        'totalNetWeight': safeNum(_nw.text),
        'totalGrossWeight': safeNum(_gw.text),
        'totalPallets': _pallets.text.trim().isEmpty ? null : safeInt(_pallets.text),
        'packagingType': strOrNull(_packType.text),
        'notes': strOrNull(_notes.text),
        'shipmentId': _shipmentId,
        'items': [
          for (final l in _lines)
            if (l.name.text.trim().isNotEmpty || safeNum(l.weight.text) > 0)
              {
                'productCode': strOrNull(l.code.text),
                'productName': strOrNull(l.name.text),
                'numberOfPackages': safeInt(l.packages.text),
                'numberOfUnits': safeInt(l.packages.text),
                'totalWeight': safeNum(l.weight.text),
                'lotNumber': strOrNull(l.lot.text),
                'containerNumber': strOrNull(l.container.text),
                'productId': ?l.productId,
              },
        ],
      });
      ref.invalidate(alertsProvider);
      if (!mounted) return;
      showSnack(context, 'Đã tạo Packing List ${_number.text.trim()}');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Scaffold(
      appBar: AppBar(title: const Text('Tạo Packing List')),
      body: Form(
        key: _form,
        child: ListView(padding: Sp.page, children: [
          const FormGroupTitle('Thông tin đóng gói'),
          XPickerField(
            label: 'Lô hàng',
            required: true,
            valueLabel: _shipmentCode,
            onTap: widget.shipmentId != null
                ? null
                : () async {
                    final s = await _pickOpenShipment(context, ref.read(apiClientProvider), selectedId: _shipmentId);
                    if (s != null) _loadShipment(safeStr(s['id']));
                  },
          ),
          XTextField(controller: _number, label: 'Số Packing List', required: true),
          Row(children: [
            Expanded(
              child: XDateField(
                label: 'Ngày lập',
                required: true,
                clearable: false,
                value: _date,
                onChanged: (d) {
                  if (d != null) setState(() => _date = d);
                },
              ),
            ),
            const SizedBox(width: 12),
            Expanded(child: XTextField(controller: _packType, label: 'Quy cách đóng gói')),
          ]),
          Row(children: [
            Expanded(child: XNumberField(controller: _totalPkg, label: 'Tổng kiện/thùng', integer: true)),
            const SizedBox(width: 12),
            Expanded(child: XNumberField(controller: _pallets, label: 'Số pallet', integer: true)),
          ]),
          Row(children: [
            Expanded(child: XNumberField(controller: _nw, label: 'Tổng N.W', suffixText: 'kg')),
            const SizedBox(width: 12),
            Expanded(child: XNumberField(controller: _gw, label: 'Tổng G.W', suffixText: 'kg')),
          ]),
          Row(children: [
            const Expanded(child: FormGroupTitle('Chi tiết hàng hoá')),
            TextButton.icon(
              onPressed: () => setState(() => _lines.add(_PlLine())),
              icon: const Icon(LucideIcons.plus, size: 16),
              label: const Text('Thêm dòng'),
            ),
          ]),
          for (var i = 0; i < _lines.length; i++)
            XCard(
              margin: const EdgeInsets.only(bottom: 10),
              child: Column(children: [
                Row(children: [
                  Text('Dòng ${i + 1}', style: context.tt.titleSmall),
                  const Spacer(),
                  IconButton(
                    tooltip: 'Xoá dòng',
                    icon: Icon(LucideIcons.trash2, size: 18, color: c.danger),
                    onPressed: () => setState(() => _lines.removeAt(i).dispose()),
                  ),
                ]),
                Row(children: [
                  Expanded(flex: 2, child: XTextField(controller: _lines[i].code, label: 'SKU')),
                  const SizedBox(width: 10),
                  Expanded(flex: 3, child: XTextField(controller: _lines[i].name, label: 'Tên hàng', required: true)),
                ]),
                Row(children: [
                  Expanded(child: XNumberField(controller: _lines[i].packages, label: 'Số kiện', integer: true)),
                  const SizedBox(width: 10),
                  Expanded(child: XNumberField(controller: _lines[i].weight, label: 'Khối lượng', suffixText: 'kg')),
                ]),
                Row(children: [
                  Expanded(child: XTextField(controller: _lines[i].lot, label: 'Số Lot')),
                  const SizedBox(width: 10),
                  Expanded(child: XTextField(controller: _lines[i].container, label: 'Số Container')),
                ]),
              ]),
            ),
          XTextField(controller: _notes, label: 'Ghi chú', maxLines: 2),
        ]),
      ),
      bottomNavigationBar: XBottomBar(children: [
        XButton(label: 'Lưu Packing List', icon: LucideIcons.check, loading: _saving, onPressed: _save),
      ]),
    );
  }
}

class _PackingListDetailSheet extends ConsumerWidget {
  final String packingListId;
  final bool canDelete;
  const _PackingListDetailSheet({required this.packingListId, required this.canDelete});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final api = ref.read(apiClientProvider);
    final c = context.c;
    return AsyncView<Map<String, dynamic>>(
      load: (f) async => extractMap(await api.get('/api/packinglists/$packingListId', forceRefresh: f)),
      builder: (ctx, pl, reload) {
        final items = listOf(pl['items']);
        final shipId = safeStr(pl['shipmentId']);
        return ListView(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 32),
          children: [
            Row(children: [
              Expanded(
                child: Text(safeStr(pl['packingListNumber'], '—'),
                    style: AppTheme.num(size: 18, weight: FontWeight.w700, color: c.text)),
              ),
              if (canDelete)
                IconButton(
                  tooltip: 'Xoá Packing List',
                  icon: Icon(LucideIcons.trash2, size: 19, color: c.danger),
                  onPressed: () async {
                    final ok = await confirmAction(
                      ctx,
                      title: 'Xoá Packing List?',
                      message: 'Thao tác này không thể hoàn tác.',
                      confirmLabel: 'Xoá',
                      danger: true,
                    );
                    if (!ok) return;
                    try {
                      await api.delete('/api/packinglists/$packingListId');
                      ref.invalidate(alertsProvider);
                      if (ctx.mounted) {
                        showSnack(ctx, 'Đã xoá Packing List');
                        Navigator.pop(ctx, true);
                      }
                    } catch (e) {
                      if (ctx.mounted) showSnack(ctx, e.toString(), error: true);
                    }
                  },
                ),
            ]),
            const SizedBox(height: 12),
            MetricGrid([
              MetricTile(label: 'Tổng kiện', value: fmtNum(pl['totalPackages'], maxDec: 0)),
              MetricTile(label: 'Tổng pallet', value: fmtNum(pl['totalPallets'], maxDec: 0)),
              MetricTile(label: 'Net Weight', value: fmtQty(pl['totalNetWeight'])),
              MetricTile(label: 'Gross Weight', value: fmtQty(pl['totalGrossWeight'])),
            ]),
            XSection(
              title: 'Thông tin chung',
              child: InfoList([
                InfoRow('Ngày lập', fmtDate(pl['date'])),
                if (safeStr(pl['shipmentCode']).isNotEmpty)
                  InfoRow(
                    'Lô hàng',
                    safeStr(pl['shipmentCode']),
                    valueColor: c.primary,
                    onTap: shipId.isEmpty
                        ? null
                        : () {
                            final nav = Navigator.of(ctx, rootNavigator: true);
                            Navigator.pop(ctx);
                            nav.push(MaterialPageRoute<void>(
                              builder: (_) => ShipmentDetailScreen(shipmentId: shipId),
                            ));
                          },
                  ),
                if (safeStr(pl['invoiceNumber']).isNotEmpty) InfoRow('Invoice', safeStr(pl['invoiceNumber'])),
                if (safeStr(pl['packagingType']).isNotEmpty) InfoRow('Quy cách', safeStr(pl['packagingType'])),
                if (safeStr(pl['notes']).isNotEmpty) InfoRow('Ghi chú', safeStr(pl['notes'])),
              ]),
            ),
            XSection(
              title: 'Chi tiết đóng gói (${items.length})',
              boxed: items.isNotEmpty,
              child: items.isEmpty
                  ? const XEmpty(icon: LucideIcons.package, title: 'Chưa có dòng hàng')
                  : InfoList([
                      for (final it in items)
                        XListRow(
                          title: safeStr(it['productName'], safeStr(it['productCode'], '—')),
                          subtitle: [
                            if (safeStr(it['productCode']).isNotEmpty) safeStr(it['productCode']),
                            if (safeInt(it['numberOfPackages']) > 0) '${safeInt(it['numberOfPackages'])} kiện',
                            if (safeStr(it['lotNumber']).isNotEmpty) 'Lot ${safeStr(it['lotNumber'])}',
                            if (safeStr(it['containerNumber']).isNotEmpty) safeStr(it['containerNumber']),
                          ].join(' · '),
                          trailing: Text(fmtQty(it['totalWeight']), style: AppTheme.num(size: 13.5, color: c.text)),
                        ),
                    ]),
            ),
          ],
        );
      },
    );
  }
}

// ═════════════════════════ 4. Customs Declaration Form ═════════════════════════

class _CustomsFormPage extends ConsumerStatefulWidget {
  final Map<String, dynamic>? existing;
  final String? shipmentId;
  const _CustomsFormPage({this.existing, this.shipmentId});

  @override
  ConsumerState<_CustomsFormPage> createState() => _CustomsFormPageState();
}

class _CustomsFormPageState extends ConsumerState<_CustomsFormPage> {
  final _form = GlobalKey<FormState>();
  final _number = TextEditingController();
  final _branch = TextEditingController(text: '02IK');
  final _notes = TextEditingController();

  String? _shipmentId;
  String? _shipmentCode;
  String _shipmentType = 'Import';
  String _declType = 'A12';
  int _lane = 0;
  DateTime _date = DateTime.now();
  Map<String, dynamic>? _preservedJsonMeta;
  bool _saving = false;

  bool get _isEdit => widget.existing != null;

  @override
  void initState() {
    super.initState();
    final e = widget.existing;
    if (e != null) {
      _shipmentId = strOrNull(safeStr(e['shipmentId'])) ?? widget.shipmentId;
      _shipmentCode = strOrNull(safeStr(e['shipmentCode']));
      _number.text = safeStr(e['declarationNumber']);
      _declType = safeStr(e['declarationType'], 'A12');
      _branch.text = safeStr(e['customsBranch'], '02IK');
      _lane = safeInt(e['status'], 0);
      _date = parseDate(e['declarationDate']) ?? DateTime.now();
      final meta = tryParseJsonMap(e['notes']);
      if (meta != null) {
        _preservedJsonMeta = meta;
        // Mirror Web vnaccsExcelParser.js: read userNotes first, fallback to notes/plainNotes
        _notes.text = safeStr(meta['userNotes'] ?? meta['notes'] ?? meta['plainNotes']);
      } else {
        _notes.text = safeStr(e['notes']);
      }
    } else {
      _shipmentId = widget.shipmentId;
    }
    if (_shipmentId != null && _shipmentCode == null) {
      _loadShipment(_shipmentId!);
    }
  }

  @override
  void dispose() {
    _number.dispose();
    _branch.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _loadShipment(String id) async {
    try {
      final s = extractMap(await ref.read(apiClientProvider).get('/api/shipments/$id'));
      if (!mounted) return;
      final isExp = !isImport(s['type']);
      setState(() {
        _shipmentId = id;
        _shipmentCode = safeStr(s['shipmentCode']);
        _shipmentType = isExp ? 'Export' : 'Import';
        if (!_isEdit) _declType = isExp ? 'B11' : 'A12';
      });
    } catch (_) {}
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    if (_shipmentId == null) {
      showSnack(context, 'Vui lòng chọn lô hàng', error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      String? notesOut;
      if (_preservedJsonMeta != null) {
        final copy = Map<String, dynamic>.from(_preservedJsonMeta!);
        final txt = _notes.text.trim();
        // Write BOTH userNotes (Web VNACCS key) & notes for 100% round-trip sync with Web
        copy['userNotes'] = txt;
        copy['notes'] = txt;
        notesOut = jsonEncode(copy);
      } else {
        notesOut = strOrNull(_notes.text);
      }

      final body = {
        'declarationNumber': _number.text.trim(),
        'declarationDate': toApiDate(_date),
        'declarationType': _declType,
        'customsBranch': strOrNull(_branch.text),
        'status': _lane,
        'notes': notesOut,
        'shipmentId': _shipmentId,
      };
      final api = ref.read(apiClientProvider);
      String? createdId;
      if (_isEdit) {
        await api.put('/api/customsdeclarations/${widget.existing!['id']}', data: body);
      } else {
        final res = await api.post('/api/customsdeclarations', data: body);
        createdId = safeStr(extractMap(res)['id']);
      }
      ref.invalidate(alertsProvider);
      if (!mounted) return;
      showSnack(context, _isEdit ? 'Đã cập nhật tờ khai' : 'Đã tạo tờ khai ${_number.text.trim()}');

      if (!_isEdit && createdId != null && createdId.isNotEmpty) {
        final attach = await confirmAction(
          context,
          title: 'Đính kèm tệp tờ khai?',
          message: 'Bạn có muốn tải tệp PDF/Excel tờ khai hải quan vừa tạo không?',
          confirmLabel: 'Tải tệp lên',
          cancelLabel: 'Để sau',
        );
        if (attach && mounted) {
          await openUploadDocument(
            context,
            shipmentId: _shipmentId,
            category: 'CustomsDeclaration',
            entityType: 'CustomsDeclaration',
            entityId: createdId,
          );
        }
      }
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final types = _shipmentType == 'Export'
        ? [...kCustomsTypesExport, ...kCustomsTypesImport]
        : [...kCustomsTypesImport, ...kCustomsTypesExport];
    if (!types.contains(_declType)) types.insert(0, _declType);

    return Scaffold(
      appBar: AppBar(title: Text(_isEdit ? 'Sửa tờ khai hải quan' : 'Tạo tờ khai hải quan')),
      body: Form(
        key: _form,
        child: ListView(padding: Sp.page, children: [
          const FormGroupTitle('Thông tin tờ khai'),
          XPickerField(
            label: 'Lô hàng',
            required: true,
            valueLabel: _shipmentCode,
            onTap: _isEdit || widget.shipmentId != null
                ? null
                : () async {
                    final s = await _pickOpenShipment(context, ref.read(apiClientProvider), selectedId: _shipmentId);
                    if (s != null) _loadShipment(safeStr(s['id']));
                  },
          ),
          XTextField(
            controller: _number,
            label: 'Số tờ khai',
            hint: 'VD: 106812345670',
            required: true,
            textCapitalization: TextCapitalization.characters,
          ),
          Row(children: [
            Expanded(
              child: XDateField(
                label: 'Ngày đăng ký',
                required: true,
                clearable: false,
                value: _date,
                onChanged: (d) {
                  if (d != null) setState(() => _date = d);
                },
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: XDropdown<String>(
                label: 'Loại hình',
                value: _declType,
                items: [for (final t in types) (t, t)],
                onChanged: (v) => setState(() => _declType = v ?? 'A12'),
              ),
            ),
          ]),
          XTextField(
            controller: _branch,
            label: 'Chi cục hải quan',
            hint: '02IK - Cát Lái',
            suffix: IconButton(
              tooltip: 'Chọn chi cục gợi ý',
              icon: const Icon(LucideIcons.list, size: 18),
              onPressed: () async {
                final picked = await pickFromList(
                  context,
                  title: 'Chi cục hải quan',
                  loader: (q) async => filterRows(
                    [for (final b in kCustomsBranches) {'id': b.$1, 'code': b.$1, 'name': b.$2}],
                    q,
                    ['code', 'name'],
                  ),
                  titleOf: (r) => safeStr(r['code']),
                  subtitleOf: (r) => safeStr(r['name']),
                );
                if (picked != null) _branch.text = '${picked['code']} - ${picked['name']}';
              },
            ),
          ),
          const FormGroupTitle('Phân luồng hải quan'),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              for (final ch in kCustomsChannels)
                ChoiceChip(
                  label: Text(ch.$2),
                  selected: _lane == ch.$1,
                  onSelected: (_) => setState(() => _lane = ch.$1),
                  selectedColor: context.toneSoft(customsChannelMeta(ch.$1).tone),
                  labelStyle: TextStyle(
                    fontWeight: _lane == ch.$1 ? FontWeight.w700 : FontWeight.w500,
                    color: _lane == ch.$1 ? context.tone(customsChannelMeta(ch.$1).tone) : c.textSub,
                  ),
                ),
            ],
          ),
          const SizedBox(height: 16),
          if (_preservedJsonMeta != null) ...[
            XSection(
              title: 'Dữ liệu thuế từ VNACCS (chỉ xem)',
              padding: const EdgeInsets.only(bottom: 16),
              child: InfoList([
                if (_preservedJsonMeta!['exchangeRate'] != null)
                  InfoRow('Tỷ giá tính thuế', fmtNum(_preservedJsonMeta!['exchangeRate']), numeric: true),
                if (_preservedJsonMeta!['taxableValueVnd'] != null)
                  InfoRow('Trị giá tính thuế', fmtMoney(_preservedJsonMeta!['taxableValueVnd'], 'VND'), numeric: true),
                if (_preservedJsonMeta!['importTaxAmount'] != null)
                  InfoRow('Thuế nhập khẩu', fmtMoney(_preservedJsonMeta!['importTaxAmount'], 'VND'), numeric: true),
                if (_preservedJsonMeta!['vatAmount'] != null)
                  InfoRow('Thuế GTGT (VAT)', fmtMoney(_preservedJsonMeta!['vatAmount'], 'VND'), numeric: true),
                if (_preservedJsonMeta!['otherTaxAmount'] != null && safeNum(_preservedJsonMeta!['otherTaxAmount']) > 0)
                  InfoRow('Thuế khác', fmtMoney(_preservedJsonMeta!['otherTaxAmount'], 'VND'), numeric: true),
                if ((_preservedJsonMeta!['totalTaxAmount'] ?? _preservedJsonMeta!['totalTaxVnd']) != null)
                  InfoRow(
                    'Tổng thuế phải nộp',
                    fmtMoney(_preservedJsonMeta!['totalTaxAmount'] ?? _preservedJsonMeta!['totalTaxVnd'], 'VND'),
                    numeric: true,
                    valueColor: c.danger,
                  ),
              ]),
            ),
          ],
          XTextField(controller: _notes, label: 'Ghi chú', maxLines: 3),
        ]),
      ),
      bottomNavigationBar: XBottomBar(children: [
        XButton(label: _isEdit ? 'Lưu thay đổi' : 'Tạo tờ khai', icon: LucideIcons.check, loading: _saving, onPressed: _save),
      ]),
    );
  }
}

// ═════════════════════════ 5. Upload Document Sheet ═════════════════════════

class _UploadDocSheet extends ConsumerStatefulWidget {
  final String? shipmentId;
  final String? initialCategory;
  final String? entityType;
  final String? entityId;
  const _UploadDocSheet({this.shipmentId, this.initialCategory, this.entityType, this.entityId});

  @override
  ConsumerState<_UploadDocSheet> createState() => _UploadDocSheetState();
}

class _UploadDocSheetState extends ConsumerState<_UploadDocSheet> {
  final _refNo = TextEditingController();
  final _issuer = TextEditingController();
  final _note = TextEditingController();

  PlatformFile? _file;
  late String _category = widget.initialCategory ?? 'Other';
  String? _shipmentId;
  String? _shipmentCode;
  DateTime? _issueDate;
  Map<String, dynamic>? _r2Quota;
  bool _uploading = false;

  @override
  void initState() {
    super.initState();
    _shipmentId = widget.shipmentId;
    final api = ref.read(apiClientProvider);
    api.get('/api/documents/storage-status', forceRefresh: true).then((r) {
      if (mounted) setState(() => _r2Quota = extractMap(r));
    }).catchError((_) {});
    if (_shipmentId != null) {
      api.get('/api/shipments/$_shipmentId').then((r) {
        if (mounted) setState(() => _shipmentCode = safeStr(extractMap(r)['shipmentCode']));
      }).catchError((_) {});
    }
  }

  @override
  void dispose() {
    _refNo.dispose();
    _issuer.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _pickFile() async {
    final f = await pickUploadFile(context);
    if (f == null || !mounted) return;
    setState(() {
      _file = f;
      if (widget.initialCategory == null) _category = _guessCategory(f.name);
    });
  }

  Future<void> _upload() async {
    if (_file == null || _file!.path == null) {
      showSnack(context, 'Vui lòng chọn tệp cần tải lên', error: true);
      return;
    }
    if (_r2Quota?['isConfigured'] == true) {
      final rem = safeInt(_r2Quota?['remainingBytes'], -1);
      if (rem >= 0 && _file!.size > rem) {
        showSnack(
          context,
          'Tệp (${fmtFileSize(_file!.size)}) vượt dung lượng trống Cloudflare R2 (${safeStr(_r2Quota?['remainingFormatted'])} / 9.00 GB)',
          error: true,
        );
        return;
      }
    }
    setState(() => _uploading = true);
    try {
      final descParts = <String>[
        if (_refNo.text.trim().isNotEmpty) 'Số CT: ${_refNo.text.trim()}',
        if (_issuer.text.trim().isNotEmpty) 'Đơn vị: ${_issuer.text.trim()}',
        if (_issueDate != null) 'Ngày: ${DateFormat('dd/MM/yyyy').format(_issueDate!)}',
        if (_note.text.trim().isNotEmpty) _note.text.trim(),
      ];
      final extra = <String, dynamic>{
        'category': _category,
        'description': descParts.isEmpty ? _file!.name : descParts.join(' | '),
        'shipmentId': ?_shipmentId,
        'entityType': ?widget.entityType,
        'entityId': ?widget.entityId,
      };
      await ref.read(apiClientProvider).uploadFile(
            '/api/documents/upload',
            filePath: _file!.path!,
            fileName: _file!.name,
            extraFields: extra,
          );
      ref.invalidate(alertsProvider);
      if (!mounted) return;
      showSnack(context, 'Đã tải lên "${_file!.name}"');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _uploading = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Column(children: [
      Expanded(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 14, 20, 20), children: [
          if (_r2Quota?['isConfigured'] == true) ...[
            _R2QuotaBanner(quota: _r2Quota!, incomingBytes: _file?.size ?? 0),
            const SizedBox(height: 12),
          ],
          XCard(
            onTap: _uploading ? null : _pickFile,
            color: _file != null ? c.primarySoft : c.subtle,
            child: Row(children: [
              Icon(_file != null ? LucideIcons.fileCheck : LucideIcons.upload,
                  size: 24, color: _file != null ? c.primary : c.muted),
              const SizedBox(width: 12),
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(_file?.name ?? 'Chọn tệp từ thiết bị',
                      maxLines: 2,
                      overflow: TextOverflow.ellipsis,
                      style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                  Text(_file == null ? 'PDF, Excel, Word, hình ảnh · Tối đa 15 MB' : fmtFileSize(_file!.size),
                      style: context.tt.bodySmall?.copyWith(color: c.muted)),
                ]),
              ),
              Text(_file == null ? 'Chọn' : 'Đổi', style: context.tt.labelLarge?.copyWith(color: c.primary)),
            ]),
          ),
          const SizedBox(height: 16),
          XDropdown<String>(
            label: 'Phân loại chứng từ',
            required: true,
            value: _category,
            items: kDocumentCategories,
            onChanged: (v) => setState(() => _category = v ?? 'Other'),
          ),
          XPickerField(
            label: 'Gắn với lô hàng (tuỳ chọn)',
            valueLabel: _shipmentCode,
            onClear: widget.shipmentId != null
                ? null
                : () => setState(() {
                      _shipmentId = null;
                      _shipmentCode = null;
                    }),
            onTap: widget.shipmentId != null
                ? null
                : () async {
                    final s = await _pickOpenShipment(context, ref.read(apiClientProvider), selectedId: _shipmentId);
                    if (s != null) {
                      setState(() {
                        _shipmentId = safeStr(s['id']);
                        _shipmentCode = safeStr(s['shipmentCode']);
                      });
                    }
                  },
          ),
          Row(children: [
            Expanded(child: XTextField(controller: _refNo, label: 'Số chứng từ')),
            const SizedBox(width: 10),
            Expanded(
              child: XDateField(
                label: 'Ngày chứng từ',
                value: _issueDate,
                onChanged: (d) => setState(() => _issueDate = d),
              ),
            ),
          ]),
          XTextField(controller: _issuer, label: 'Đơn vị phát hành'),
          XTextField(controller: _note, label: 'Ghi chú', maxLines: 2),
        ]),
      ),
      XBottomBar(children: [
        XButton(label: 'Tải lên', icon: LucideIcons.upload, loading: _uploading, onPressed: _upload),
      ]),
    ]);
  }
}

// ═════════════════════════ 6. Upload C/O Sheet ═════════════════════════

const _coForms = [
  'Form E',
  'Form D',
  'Form AK',
  'Form VK',
  'Form AJ',
  'Form VJ',
  'Form AI',
  'Form RCEP',
  'Form CPTPP',
  'Form EUR.1',
  'C/O Đài Loan',
  'C/O thường',
];

class _UploadCoSheet extends ConsumerStatefulWidget {
  final String? shipmentId;
  final bool? shipmentRequireCo;
  const _UploadCoSheet({this.shipmentId, this.shipmentRequireCo});

  @override
  ConsumerState<_UploadCoSheet> createState() => _UploadCoSheetState();
}

class _UploadCoSheetState extends ConsumerState<_UploadCoSheet> {
  final _coNumber = TextEditingController();
  final _note = TextEditingController();

  PlatformFile? _file;
  String _formName = 'Form E';
  DateTime _issueDate = DateTime.now();
  String? _shipmentId;
  String? _shipmentCode;
  Map<String, dynamic>? _r2Quota;
  bool _requireCo = false;
  bool _uploading = false;

  @override
  void initState() {
    super.initState();
    _shipmentId = widget.shipmentId;
    _requireCo = widget.shipmentRequireCo ?? false;
    final api = ref.read(apiClientProvider);
    api.get('/api/documents/storage-status', forceRefresh: true).then((r) {
      if (mounted) setState(() => _r2Quota = extractMap(r));
    }).catchError((_) {});
    if (_shipmentId != null) {
      api.get('/api/shipments/$_shipmentId').then((r) {
        final s = extractMap(r);
        if (!mounted) return;
        setState(() {
          _shipmentCode = safeStr(s['shipmentCode']);
          _requireCo = s['requireCO'] == true;
        });
      }).catchError((_) {});
    }
  }

  @override
  void dispose() {
    _coNumber.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_shipmentId == null) {
      showSnack(context, 'Vui lòng chọn lô hàng', error: true);
      return;
    }
    if (_file == null || _file!.path == null) {
      showSnack(context, 'Vui lòng chọn tệp C/O', error: true);
      return;
    }
    if (_r2Quota?['isConfigured'] == true) {
      final rem = safeInt(_r2Quota?['remainingBytes'], -1);
      if (rem >= 0 && _file!.size > rem) {
        showSnack(
          context,
          'Tệp C/O (${fmtFileSize(_file!.size)}) vượt dung lượng trống Cloudflare R2 (${safeStr(_r2Quota?['remainingFormatted'])} / 9.00 GB)',
          error: true,
        );
        return;
      }
    }
    setState(() => _uploading = true);
    try {
      final api = ref.read(apiClientProvider);
      final desc = [
        _formName,
        if (_coNumber.text.trim().isNotEmpty) 'Số C/O: ${_coNumber.text.trim()}',
        'Ngày cấp: ${DateFormat('dd/MM/yyyy').format(_issueDate)}',
        if (_note.text.trim().isNotEmpty) _note.text.trim(),
      ].join(' | ');
      await api.uploadFile(
        '/api/documents/upload',
        filePath: _file!.path!,
        fileName: _file!.name,
        extraFields: {
          'category': 'CertificateOfOrigin',
          'entityType': 'CertificateOfOrigin',
          'shipmentId': _shipmentId,
          'description': desc,
        },
      );
      if (!_requireCo) {
        try {
          await api.patch('/api/shipments/$_shipmentId/require-co', data: {'requireCO': true});
        } catch (_) {}
      }
      ref.invalidate(alertsProvider);
      if (!mounted) return;
      showSnack(context, 'Đã tải lên C/O $_formName');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _uploading = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Column(children: [
      Expanded(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 14, 20, 20), children: [
          if (_r2Quota?['isConfigured'] == true) ...[
            _R2QuotaBanner(quota: _r2Quota!, incomingBytes: _file?.size ?? 0),
            const SizedBox(height: 12),
          ],
          XCard(
            onTap: _uploading
                ? null
                : () async {
                    final f = await pickUploadFile(context);
                    if (f != null && mounted) setState(() => _file = f);
                  },
            color: _file != null ? c.exportSoft : c.subtle,
            child: Row(children: [
              Icon(_file != null ? LucideIcons.fileCheck : LucideIcons.upload,
                  size: 22, color: _file != null ? c.export : c.muted),
              const SizedBox(width: 12),
              Expanded(
                child: Text(_file?.name ?? 'Chọn tệp scan C/O *',
                    maxLines: 2,
                    overflow: TextOverflow.ellipsis,
                    style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
              ),
              Text(_file == null ? 'Chọn' : 'Đổi', style: context.tt.labelLarge?.copyWith(color: c.primary)),
            ]),
          ),
          const SizedBox(height: 16),
          XPickerField(
            label: 'Lô hàng',
            required: true,
            valueLabel: _shipmentCode,
            onTap: widget.shipmentId != null
                ? null
                : () async {
                    final s = await _pickOpenShipment(context, ref.read(apiClientProvider), selectedId: _shipmentId);
                    if (s != null) {
                      setState(() {
                        _shipmentId = safeStr(s['id']);
                        _shipmentCode = safeStr(s['shipmentCode']);
                        _requireCo = s['requireCO'] == true;
                      });
                    }
                  },
          ),
          XDropdown<String>(
            label: 'Mẫu C/O',
            required: true,
            value: _formName,
            items: [for (final f in _coForms) (f, f)],
            onChanged: (v) => setState(() => _formName = v ?? 'Form E'),
          ),
          XTextField(controller: _coNumber, label: 'Số C/O', textCapitalization: TextCapitalization.characters),
          XDateField(
            label: 'Ngày cấp',
            clearable: false,
            value: _issueDate,
            onChanged: (d) {
              if (d != null) setState(() => _issueDate = d);
            },
          ),
          XTextField(controller: _note, label: 'Ghi chú', maxLines: 2),
        ]),
      ),
      XBottomBar(children: [
        XButton(label: 'Lưu C/O', icon: LucideIcons.upload, loading: _uploading, onPressed: _submit),
      ]),
    ]);
  }
}

class _R2QuotaBanner extends StatelessWidget {
  final Map<String, dynamic> quota;
  final int incomingBytes;
  const _R2QuotaBanner({required this.quota, required this.incomingBytes});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final used = safeInt(quota['usedBytes']);
    final cap = safeInt(quota['quotaBytes'], 9000000000);
    final rem = (cap - used).clamp(0, cap);
    final exceeds = incomingBytes > rem;
    final projectedPct = cap > 0 ? ((used + incomingBytes) / cap * 100).clamp(0.0, 100.0) : 0.0;
    final barColor = (exceeds || projectedPct >= 90)
        ? c.danger
        : (projectedPct >= 75 ? c.warn : c.primary);

    return XCard(
      accent: barColor,
      color: exceeds ? c.dangerSoft : c.subtle,
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Icon(LucideIcons.cloud, size: 16, color: barColor),
          const SizedBox(width: 6),
          Expanded(
            child: Text(
              'Cloudflare R2 (${safeStr(quota['quotaFormatted'], '9.00 GB')})',
              style: context.tt.bodySmall?.copyWith(fontWeight: FontWeight.w700),
            ),
          ),
          Text(
            '${safeStr(quota['usedFormatted'], '0 B')} / ${safeStr(quota['quotaFormatted'], '9.00 GB')}',
            style: context.tt.labelSmall?.copyWith(color: barColor, fontWeight: FontWeight.w700),
          ),
        ]),
        const SizedBox(height: 6),
        ClipRRect(
          borderRadius: BorderRadius.circular(999),
          child: LinearProgressIndicator(
            value: (projectedPct / 100).clamp(0.0, 1.0),
            minHeight: 5,
            backgroundColor: c.border,
            valueColor: AlwaysStoppedAnimation<Color>(barColor),
          ),
        ),
        const SizedBox(height: 6),
        Text(
          exceeds
              ? 'Vượt hạn mức 9 GB! Còn trống ${safeStr(quota['remainingFormatted'])}, tệp chọn ${fmtFileSize(incomingBytes)}.'
              : 'Còn trống ${safeStr(quota['remainingFormatted'])}${incomingBytes > 0 ? ' · Tệp này chiếm ${fmtFileSize(incomingBytes)} (sau tải còn ${fmtFileSize((rem - incomingBytes).clamp(0, cap))})' : ''}',
          style: context.tt.bodySmall?.copyWith(
            color: exceeds ? c.danger : c.textSub,
            fontWeight: exceeds ? FontWeight.w600 : FontWeight.w400,
          ),
        ),
      ]),
    );
  }
}
