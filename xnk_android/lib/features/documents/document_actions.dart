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
  bool supplementaryOnly = false,
}) {
  return showXSheet<bool>(
    context,
    title: supplementaryOnly ? 'Tải lên chứng từ bổ trợ' : 'Tải lên chứng từ',
    expand: true,
    builder: (_) => _UploadDocSheet(
      shipmentId: shipmentId,
      initialCategory: category,
      entityType: entityType,
      entityId: entityId,
      supplementaryOnly: supplementaryOnly,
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

String _guessCategory(String fileName, {bool supplementaryOnly = false}) {
  final l = fileName.toLowerCase();
  if (supplementaryOnly) {
    if (l.contains('insurance') || l.contains('baohiem') || l.contains('bao_hiem') || l.contains('survey')) {
      return 'InsuranceCertificate';
    }
    if (l.contains('booking') || l.contains('arrival') || l.contains('vgm') || l.contains('telex')) {
      return 'BookingConfirmation';
    }
    if (l.contains('sgs') || l.contains('coa') || l.contains('inspection') || l.contains('vinacontrol')) {
      return 'InspectionCertificate';
    }
    if (l.contains('test') || l.contains('lab')) return 'TestReport';
    if (l.contains('grs') || l.contains('tc_')) return 'GRS_TC';
    if (l.contains('oeko')) return 'OekoTex';
    if (l.contains('fumig') || l.contains('phyto') || l.contains('khutrung')) return 'FumigationCertificate';
    if (l.contains('swift') || l.contains('mt103') || l.contains('tax') || l.contains('thue')) return 'TaxPayment';
    return 'Correspondence';
  }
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

Future<Map<String, dynamic>?> _pickOpenShipment(
  BuildContext context,
  ApiClient api, {
  String? selectedId,
  Future<bool Function(Map<String, dynamic>)> Function()? buildFilter,
  String Function(Map<String, dynamic>)? extraNoteOf,
  String emptyText = 'Không có lô hàng khả dụng',
}) {
  return pickFromList(
    context,
    title: 'Chọn lô hàng khả dụng',
    hint: 'Tìm mã lô, đối tác…',
    selectedId: selectedId,
    emptyText: emptyText,
    loader: (q) async {
      final all = await api.getAll('/api/shipments', pageSize: 200, maxItems: 500, query: {'search': q});
      final filter = buildFilter != null ? await buildFilter() : null;
      return all.where((s) {
        if (isShipmentCompleted(s['status']) || isShipmentCancelled(s['status'])) return false;
        if (filter != null && !filter(s)) return false;
        return true;
      }).toList();
    },
    titleOf: (s) => safeStr(s['shipmentCode'], '—'),
    subtitleOf: (s) {
      final partner = isImport(s['type']) ? safeStr(s['supplierName']) : safeStr(s['customerName']);
      final extra = extraNoteOf?.call(s) ?? '';
      return '${shipmentTypeLabel(s['type'])}${partner.isEmpty ? '' : ' · $partner'}${extra.isEmpty ? '' : ' · $extra'}';
    },
    trailingOf: (s) => StatusChip.meta(shipmentStatusMeta(s['status']), dense: true),
  );
}

bool _isTrueInvoiceType(dynamic rawType) {
  final t = safeStr(rawType).toLowerCase();
  return t != 'packinglist' && t != 'salescontract' && t != 'billoflading';
}

/// Fetches existing invoices + optional packing lists + partners to evaluate 1:1 Web document limits.
Future<({
  List<Map<String, dynamic>> invoices,
  List<Map<String, dynamic>> packingLists,
  Map<String, Map<String, dynamic>> suppliers,
  Map<String, Map<String, dynamic>> customers,
})> _loadInvoiceConstraintSnapshot(ApiClient api, {bool needPartners = false, bool needPackingLists = false}) async {
  final futs = await Future.wait<List<Map<String, dynamic>>>([
    api.getAll('/api/invoices', pageSize: 200, maxItems: 1000, forceRefresh: true).catchError((_) => <Map<String, dynamic>>[]),
    needPackingLists
        ? api.getAll('/api/packinglists', pageSize: 200, maxItems: 1000, forceRefresh: true).catchError((_) => <Map<String, dynamic>>[])
        : Future.value(<Map<String, dynamic>>[]),
    needPartners
        ? api.getAll('/api/suppliers', pageSize: 200, maxItems: 500).catchError((_) => <Map<String, dynamic>>[])
        : Future.value(<Map<String, dynamic>>[]),
    needPartners
        ? api.getAll('/api/customers', pageSize: 200, maxItems: 500).catchError((_) => <Map<String, dynamic>>[])
        : Future.value(<Map<String, dynamic>>[]),
  ]);
  return (
    invoices: futs[0],
    packingLists: futs[1],
    suppliers: {for (final x in futs[2]) safeStr(x['id']).toLowerCase(): x},
    customers: {for (final x in futs[3]) safeStr(x['id']).toLowerCase(): x},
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
  String? _blockReason;
  bool _shipDualInvoice = false;
  bool _shipHasPi = false;
  bool _shipHasCi = false;

  bool get _isContract => _type == 'SalesContract';
  bool get _isPacking => _type == 'PackingList';
  bool get _isInvoiceMode => !_isContract && !_isPacking;

  @override
  void initState() {
    super.initState();
    _shipmentId = widget.shipmentId;
    final tag = DateFormat('yyyyMMdd').format(_date);
    _number.text = _isContract ? 'SC-$tag' : (_isPacking ? 'PL-$tag' : 'INV-$tag');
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
    setState(() {
      _loadingShip = true;
      _blockReason = null;
    });
    try {
      final api = ref.read(apiClientProvider);
      final s = extractMap(await api.get('/api/shipments/$id', forceRefresh: true));
      final snap = await _loadInvoiceConstraintSnapshot(
        api,
        needPartners: _isInvoiceMode,
        needPackingLists: _isPacking,
      );
      final sidLow = id.toLowerCase();
      String? block;
      var dual = false;
      var hasPi = false;
      var hasCi = false;
      var nextType = _type;

      if (isShipmentCompleted(s['status']) || isShipmentCancelled(s['status'])) {
        block = 'Lô hàng đã chốt sổ hoặc đã huỷ — không thể tạo thêm chứng từ.';
      } else if (_isContract) {
        final exists = snap.invoices.any(
          (i) => safeStr(i['shipmentId']).toLowerCase() == sidLow && safeStr(i['type']).toLowerCase() == 'salescontract',
        );
        if (exists) block = 'Mỗi lô hàng chỉ được phép có 1 Hợp đồng (Sales Contract)! Vui lòng xoá bản hiện tại nếu muốn lập lại.';
      } else if (_isPacking) {
        final existsInv = snap.invoices.any(
          (i) => safeStr(i['shipmentId']).toLowerCase() == sidLow && safeStr(i['type']).toLowerCase() == 'packinglist',
        );
        final existsPl = snap.packingLists.any((p) => safeStr(p['shipmentId']).toLowerCase() == sidLow);
        if (existsInv || existsPl) {
          block = 'Mỗi lô hàng chỉ được phép có 1 Packing List! Vui lòng xoá bản hiện tại nếu muốn lập lại.';
        }
      } else {
        final isExp = !isImport(s['type']);
        final pid = isExp ? safeStr(s['customerId']).toLowerCase() : safeStr(s['supplierId']).toLowerCase();
        final partner = isExp ? snap.customers[pid] : snap.suppliers[pid];
        final pol = resolvePartnerInvoicePolicy(partner);
        final existing = snap.invoices
            .where((i) => safeStr(i['shipmentId']).toLowerCase() == sidLow && _isTrueInvoiceType(i['type']))
            .toList();
        dual = pol.dualInvoice || existing.length >= 2;
        hasPi = existing.any((i) => safeStr(i['type']).toLowerCase() == 'proformainvoice');
        hasCi = existing.any((i) => safeStr(i['type']).toLowerCase() == 'commercialinvoice');
        if (!dual && existing.isNotEmpty) {
          block = 'Mỗi lô hàng chỉ được phép có 1 Hóa đơn (Invoice)! Vui lòng xoá hóa đơn hiện tại nếu muốn lập lại.';
        } else if (dual && existing.length >= 2) {
          block = 'Lô hàng này đã lập đủ 2/2 hóa đơn (Proforma + Commercial)! Vui lòng xoá bản cũ nếu muốn lập lại.';
        } else if (dual) {
          if (nextType == 'ProformaInvoice' && hasPi && !hasCi) nextType = 'CommercialInvoice';
          if (nextType == 'CommercialInvoice' && hasCi && !hasPi) nextType = 'ProformaInvoice';
        }
      }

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
        _blockReason = block;
        _shipDualInvoice = dual;
        _shipHasPi = hasPi;
        _shipHasCi = hasCi;
        _type = nextType;
        if (_number.text.endsWith(DateFormat('yyyyMMdd').format(_date)) && _shipmentCode!.isNotEmpty) {
          final prefix = _isContract ? 'SC' : (_isPacking ? 'PL' : 'INV');
          _number.text = '$prefix-$_shipmentCode';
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
    if (_blockReason != null) {
      showSnack(context, _blockReason!, error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      final api = ref.read(apiClientProvider);
      // Fresh server-side uniqueness guard (1:1 with Web invoices.js / salesContracts.js)
      final snap = await _loadInvoiceConstraintSnapshot(
        api,
        needPartners: _isInvoiceMode,
        needPackingLists: _isPacking,
      );
      final sidLow = _shipmentId!.toLowerCase();
      if (_isContract) {
        if (snap.invoices.any((i) => safeStr(i['shipmentId']).toLowerCase() == sidLow && safeStr(i['type']).toLowerCase() == 'salescontract')) {
          throw Exception('Mỗi lô hàng chỉ được phép có 1 Hợp đồng (Sales Contract)!');
        }
      } else if (_isPacking) {
        final hasPl = snap.packingLists.any((p) => safeStr(p['shipmentId']).toLowerCase() == sidLow) ||
            snap.invoices.any((i) => safeStr(i['shipmentId']).toLowerCase() == sidLow && safeStr(i['type']).toLowerCase() == 'packinglist');
        if (hasPl) throw Exception('Mỗi lô hàng chỉ được phép có 1 Packing List!');
      } else {
        final existing = snap.invoices
            .where((i) => safeStr(i['shipmentId']).toLowerCase() == sidLow && _isTrueInvoiceType(i['type']))
            .toList();
        if (!_shipDualInvoice && existing.isNotEmpty) {
          throw Exception('Mỗi lô hàng chỉ được phép có 1 Hóa đơn (Invoice)!');
        }
        if (_shipDualInvoice && existing.length >= 2) {
          throw Exception('Lô hàng này đã lập đủ 2/2 hóa đơn (Proforma + Commercial)!');
        }
        if (_shipDualInvoice && _type == 'ProformaInvoice' && existing.any((i) => safeStr(i['type']).toLowerCase() == 'proformainvoice')) {
          throw Exception('Lô hàng này đã có Proforma Invoice (PI) rồi!');
        }
        if (_shipDualInvoice && _type == 'CommercialInvoice' && existing.any((i) => safeStr(i['type']).toLowerCase() == 'commercialinvoice')) {
          throw Exception('Lô hàng này đã có Commercial Invoice (CI) rồi!');
        }
      }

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
            category: _isContract ? 'Contract' : (_isPacking ? 'PackingList' : 'CommercialInvoice'),
            entityType: 'Invoice',
            entityId: newId,
          );
        }
      }
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final typeOptions = _isContract
        ? const [('SalesContract', 'Hợp đồng (Sales Contract)')]
        : _isPacking
            ? const [('PackingList', 'Packing List')]
            : [
                if (!(_shipDualInvoice && _shipHasCi)) const ('CommercialInvoice', 'Commercial Invoice'),
                if (!(_shipDualInvoice && _shipHasPi)) const ('ProformaInvoice', 'Proforma Invoice'),
                const ('DebitNote', 'Debit Note'),
                const ('CreditNote', 'Credit Note'),
              ];

    return Scaffold(
      appBar: AppBar(
        title: Text(_isContract ? 'Tạo hợp đồng' : (_isPacking ? 'Tạo Packing List' : 'Tạo Invoice')),
      ),
      body: Form(
        key: _form,
        child: ListView(
          padding: Sp.page,
          children: [
            if (_blockReason != null) ...[
              XBanner(tone: Tone.warn, title: 'Đã đạt giới hạn chứng từ', message: _blockReason!),
              const SizedBox(height: 12),
            ],
            const FormGroupTitle('Thông tin chứng từ'),
            XPickerField(
              label: 'Lô hàng (chỉ hiện lô chưa đủ chứng từ)',
              required: true,
              valueLabel: _shipmentCode ?? (_loadingShip ? 'Đang tải…' : null),
              onTap: widget.shipmentId != null
                  ? null
                  : () async {
                      final api = ref.read(apiClientProvider);
                      final snap = await _loadInvoiceConstraintSnapshot(
                        api,
                        needPartners: _isInvoiceMode,
                        needPackingLists: _isPacking,
                      );
                      if (!context.mounted) return;
                      final picked = await _pickOpenShipment(
                        context,
                        api,
                        selectedId: _shipmentId,
                        emptyText: _isContract
                            ? 'Tất cả lô đang mở đều đã có Hợp đồng'
                            : (_isPacking
                                ? 'Tất cả lô đang mở đều đã có Packing List'
                                : 'Tất cả lô đang mở đều đã lập đủ Invoice'),
                        buildFilter: () async => (s) {
                          final sid = safeStr(s['id']).toLowerCase();
                          if (_isContract) {
                            return !snap.invoices.any(
                              (i) => safeStr(i['shipmentId']).toLowerCase() == sid && safeStr(i['type']).toLowerCase() == 'salescontract',
                            );
                          }
                          if (_isPacking) {
                            final hasPl = snap.packingLists.any((p) => safeStr(p['shipmentId']).toLowerCase() == sid) ||
                                snap.invoices.any(
                                  (i) => safeStr(i['shipmentId']).toLowerCase() == sid && safeStr(i['type']).toLowerCase() == 'packinglist',
                                );
                            return !hasPl;
                          }
                          final isExp = !isImport(s['type']);
                          final pid = isExp ? safeStr(s['customerId']).toLowerCase() : safeStr(s['supplierId']).toLowerCase();
                          final pol = resolvePartnerInvoicePolicy(isExp ? snap.customers[pid] : snap.suppliers[pid]);
                          final cnt = snap.invoices
                              .where((i) => safeStr(i['shipmentId']).toLowerCase() == sid && _isTrueInvoiceType(i['type']))
                              .length;
                          return pol.dualInvoice ? cnt < 2 : cnt == 0;
                        },
                        extraNoteOf: _isInvoiceMode
                            ? (s) {
                                final sid = safeStr(s['id']).toLowerCase();
                                final isExp = !isImport(s['type']);
                                final pid = isExp ? safeStr(s['customerId']).toLowerCase() : safeStr(s['supplierId']).toLowerCase();
                                final pol = resolvePartnerInvoicePolicy(isExp ? snap.customers[pid] : snap.suppliers[pid]);
                                if (!pol.dualInvoice) return '';
                                final cnt = snap.invoices
                                    .where((i) => safeStr(i['shipmentId']).toLowerCase() == sid && _isTrueInvoiceType(i['type']))
                                    .length;
                                return '2 HĐ: $cnt/2';
                              }
                            : null,
                      );
                      if (picked != null) _loadShipment(safeStr(picked['id']));
                    },
            ),
            XDropdown<String>(
              label: 'Loại chứng từ',
              required: true,
              value: _type,
              items: typeOptions,
              onChanged: (_isContract || _isPacking) ? null : (v) => setState(() => _type = v ?? 'CommercialInvoice'),
            ),
            XTextField(
              controller: _number,
              label: _isContract ? 'Số hợp đồng' : (_isPacking ? 'Số Packing List' : 'Số Invoice'),
              required: true,
            ),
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
        XButton(
          label: 'Lưu chứng từ',
          icon: LucideIcons.check,
          loading: _saving,
          onPressed: _blockReason != null ? null : _save,
        ),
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
  String? _blockReason;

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
      final api = ref.read(apiClientProvider);
      final s = extractMap(await api.get('/api/shipments/$id', forceRefresh: true));
      final snap = await _loadInvoiceConstraintSnapshot(api);
      final sidLow = id.toLowerCase();
      final hasBl = snap.invoices.any(
        (i) => safeStr(i['shipmentId']).toLowerCase() == sidLow && safeStr(i['type']).toLowerCase() == 'billoflading',
      );
      String? block;
      if (isShipmentCompleted(s['status']) || isShipmentCancelled(s['status'])) {
        block = 'Lô hàng đã chốt sổ hoặc đã huỷ — không thể thêm vận đơn B/L.';
      } else if (hasBl) {
        block = 'Mỗi lô hàng chỉ được phép có 1 Vận đơn (B/L)! Vui lòng xoá vận đơn hiện tại nếu muốn tạo lại.';
      }
      if (!mounted) return;
      final term = safeStr(s['deliveryTerm']).toUpperCase();
      setState(() {
        _shipmentId = id;
        _shipmentCode = safeStr(s['shipmentCode']);
        _blockReason = block;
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
    if (_blockReason != null) {
      showSnack(context, _blockReason!, error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      final api = ref.read(apiClientProvider);
      final snap = await _loadInvoiceConstraintSnapshot(api);
      final sidLow = _shipmentId!.toLowerCase();
      if (snap.invoices.any(
        (i) => safeStr(i['shipmentId']).toLowerCase() == sidLow && safeStr(i['type']).toLowerCase() == 'billoflading',
      )) {
        throw Exception('Mỗi lô hàng chỉ được phép có 1 Vận đơn (B/L)! Vui lòng xoá vận đơn hiện tại nếu muốn tạo lại.');
      }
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
      final res = await api.post('/api/invoices', data: {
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
      showSnack(context, e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Tạo vận đơn B/L')),
      body: Form(
        key: _form,
        child: ListView(padding: Sp.page, children: [
          if (_blockReason != null) ...[
            XBanner(tone: Tone.warn, title: 'Giới hạn 1 vận đơn B/L / lô hàng', message: _blockReason!),
            const SizedBox(height: 12),
          ],
          const FormGroupTitle('Thông tin vận đơn (Tối đa 1 B/L mỗi lô)'),
          XPickerField(
            label: 'Lô hàng (chỉ hiện lô chưa có B/L)',
            required: true,
            valueLabel: _shipmentCode,
            onTap: widget.shipmentId != null
                ? null
                : () async {
                    final api = ref.read(apiClientProvider);
                    final snap = await _loadInvoiceConstraintSnapshot(api);
                    final usedIds = snap.invoices
                        .where((i) => safeStr(i['type']).toLowerCase() == 'billoflading')
                        .map((i) => safeStr(i['shipmentId']).toLowerCase())
                        .toSet();
                    if (!context.mounted) return;
                    final s = await _pickOpenShipment(
                      context,
                      api,
                      selectedId: _shipmentId,
                      emptyText: 'Tất cả lô hàng đang mở đều đã có vận đơn B/L',
                      buildFilter: () async => (sh) => !usedIds.contains(safeStr(sh['id']).toLowerCase()),
                    );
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
        XButton(
          label: 'Lưu vận đơn',
          icon: LucideIcons.check,
          loading: _saving,
          onPressed: _blockReason != null ? null : _save,
        ),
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
  String? _blockReason;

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
      final s = extractMap(await api.get('/api/shipments/$id', forceRefresh: true));
      final snap = await _loadInvoiceConstraintSnapshot(api, needPackingLists: true);
      final sidLow = id.toLowerCase();
      final hasPl = snap.packingLists.any((p) => safeStr(p['shipmentId']).toLowerCase() == sidLow) ||
          snap.invoices.any(
            (i) => safeStr(i['shipmentId']).toLowerCase() == sidLow && safeStr(i['type']).toLowerCase() == 'packinglist',
          );
      String? block;
      if (isShipmentCompleted(s['status']) || isShipmentCancelled(s['status'])) {
        block = 'Lô hàng đã chốt sổ hoặc đã huỷ — không thể lập Packing List.';
      } else if (hasPl) {
        block = 'Mỗi lô hàng chỉ được phép có 1 Packing List! Vui lòng xoá bản hiện tại nếu muốn lập lại.';
      }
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
        _blockReason = block;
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
    if (_blockReason != null) {
      showSnack(context, _blockReason!, error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      final api = ref.read(apiClientProvider);
      final snap = await _loadInvoiceConstraintSnapshot(api, needPackingLists: true);
      final sidLow = _shipmentId!.toLowerCase();
      final hasPl = snap.packingLists.any((p) => safeStr(p['shipmentId']).toLowerCase() == sidLow) ||
          snap.invoices.any(
            (i) => safeStr(i['shipmentId']).toLowerCase() == sidLow && safeStr(i['type']).toLowerCase() == 'packinglist',
          );
      if (hasPl) {
        throw Exception('Mỗi lô hàng chỉ được phép có 1 Packing List! Vui lòng xoá bản hiện tại nếu muốn lập lại.');
      }
      final res = await api.post('/api/packinglists', data: {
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
      final created = extractMap(res);
      ref.invalidate(alertsProvider);
      if (!mounted) return;
      showSnack(context, 'Đã tạo Packing List ${_number.text.trim()}');
      final newId = safeStr(created['id']);
      if (newId.isNotEmpty) {
        final attach = await confirmAction(
          context,
          title: 'Đính kèm bản scan Packing List?',
          message: 'Bạn có muốn tải tệp PDF/Excel cho Packing List vừa tạo không?',
          confirmLabel: 'Tải tệp lên',
          cancelLabel: 'Để sau',
        );
        if (attach && mounted) {
          await openUploadDocument(
            context,
            shipmentId: _shipmentId,
            category: 'PackingList',
            entityType: 'PackingList',
            entityId: newId,
          );
        }
      }
      if (mounted) Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString().replaceFirst('Exception: ', ''), error: true);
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
          if (_blockReason != null) ...[
            XBanner(tone: Tone.warn, title: 'Giới hạn 1 Packing List / lô hàng', message: _blockReason!),
            const SizedBox(height: 12),
          ],
          const FormGroupTitle('Thông tin đóng gói (Tối đa 1 PL mỗi lô)'),
          XPickerField(
            label: 'Lô hàng (chỉ hiện lô chưa có Packing List)',
            required: true,
            valueLabel: _shipmentCode,
            onTap: widget.shipmentId != null
                ? null
                : () async {
                    final api = ref.read(apiClientProvider);
                    final snap = await _loadInvoiceConstraintSnapshot(api, needPackingLists: true);
                    final usedIds = <String>{
                      for (final p in snap.packingLists) safeStr(p['shipmentId']).toLowerCase(),
                      for (final i in snap.invoices)
                        if (safeStr(i['type']).toLowerCase() == 'packinglist') safeStr(i['shipmentId']).toLowerCase(),
                    };
                    if (!context.mounted) return;
                    final s = await _pickOpenShipment(
                      context,
                      api,
                      selectedId: _shipmentId,
                      emptyText: 'Tất cả lô hàng đang mở đều đã có Packing List',
                      buildFilter: () async => (sh) => !usedIds.contains(safeStr(sh['id']).toLowerCase()),
                    );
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
        XButton(
          label: 'Lưu Packing List',
          icon: LucideIcons.check,
          loading: _saving,
          onPressed: _blockReason != null ? null : _save,
        ),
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
  String? _blockReason;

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
      final api = ref.read(apiClientProvider);
      final s = extractMap(await api.get('/api/shipments/$id', forceRefresh: true));
      String? block;
      if (!_isEdit) {
        final existingDecls = await api
            .getAll('/api/customsdeclarations', pageSize: 200, maxItems: 1000, forceRefresh: true)
            .catchError((_) => <Map<String, dynamic>>[]);
        final sidLow = id.toLowerCase();
        if (isShipmentCompleted(s['status']) || isShipmentCancelled(s['status'])) {
          block = 'Lô hàng đã chốt sổ hoặc đã huỷ — không thể khai báo tờ khai.';
        } else if (existingDecls.any((d) => safeStr(d['shipmentId']).toLowerCase() == sidLow)) {
          block = 'Mỗi lô hàng chỉ có 1 Tờ khai Hải quan! Vui lòng sửa hoặc xoá tờ khai hiện tại nếu muốn khai báo lại.';
        }
      }
      if (!mounted) return;
      final isExp = !isImport(s['type']);
      setState(() {
        _shipmentId = id;
        _shipmentCode = safeStr(s['shipmentCode']);
        _shipmentType = isExp ? 'Export' : 'Import';
        _blockReason = block;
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
    if (!_isEdit && _blockReason != null) {
      showSnack(context, _blockReason!, error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      final api = ref.read(apiClientProvider);
      if (!_isEdit) {
        final existingDecls = await api
            .getAll('/api/customsdeclarations', pageSize: 200, maxItems: 1000, forceRefresh: true)
            .catchError((_) => <Map<String, dynamic>>[]);
        final sidLow = _shipmentId!.toLowerCase();
        if (existingDecls.any((d) => safeStr(d['shipmentId']).toLowerCase() == sidLow)) {
          throw Exception('Mỗi lô hàng chỉ được gắn 1 Tờ khai Hải quan!');
        }
      }
      String? notesOut;
      if (_preservedJsonMeta != null) {
        final copy = Map<String, dynamic>.from(_preservedJsonMeta!);
        final txt = _notes.text.trim();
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
      showSnack(context, e.toString().replaceFirst('Exception: ', ''), error: true);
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
          if (!_isEdit && _blockReason != null) ...[
            XBanner(tone: Tone.warn, title: 'Giới hạn 1 tờ khai HQ / lô hàng', message: _blockReason!),
            const SizedBox(height: 12),
          ],
          const FormGroupTitle('Thông tin tờ khai (Tối đa 1 TKHQ mỗi lô)'),
          XPickerField(
            label: _isEdit ? 'Lô hàng' : 'Lô hàng (chỉ hiện lô chưa có tờ khai HQ)',
            required: true,
            valueLabel: _shipmentCode,
            onTap: _isEdit || widget.shipmentId != null
                ? null
                : () async {
                    final api = ref.read(apiClientProvider);
                    final existingDecls = await api
                        .getAll('/api/customsdeclarations', pageSize: 200, maxItems: 1000, forceRefresh: true)
                        .catchError((_) => <Map<String, dynamic>>[]);
                    final usedIds = existingDecls.map((d) => safeStr(d['shipmentId']).toLowerCase()).toSet();
                    if (!context.mounted) return;
                    final s = await _pickOpenShipment(
                      context,
                      api,
                      selectedId: _shipmentId,
                      emptyText: 'Tất cả lô hàng đang mở đều đã có tờ khai hải quan',
                      buildFilter: () async => (sh) => !usedIds.contains(safeStr(sh['id']).toLowerCase()),
                    );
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
        XButton(
          label: _isEdit ? 'Lưu thay đổi' : 'Tạo tờ khai',
          icon: LucideIcons.check,
          loading: _saving,
          onPressed: (!_isEdit && _blockReason != null) ? null : _save,
        ),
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
  final bool supplementaryOnly;
  const _UploadDocSheet({
    this.shipmentId,
    this.initialCategory,
    this.entityType,
    this.entityId,
    this.supplementaryOnly = false,
  });

  @override
  ConsumerState<_UploadDocSheet> createState() => _UploadDocSheetState();
}

class _UploadDocSheetState extends ConsumerState<_UploadDocSheet> {
  final _refNo = TextEditingController();
  final _issuer = TextEditingController();
  final _note = TextEditingController();

  PlatformFile? _file;
  late String _category = widget.initialCategory ?? (widget.supplementaryOnly ? 'InsuranceCertificate' : 'Other');
  String? _shipmentId;
  String? _shipmentCode;
  DateTime? _issueDate;
  Map<String, dynamic>? _r2Quota;
  bool _uploading = false;
  String? _blockReason;
  String? _coreModuleWarn;
  List<Map<String, dynamic>> _shipmentDocs = const [];

  bool get _isBoundToEntity => widget.entityId != null && widget.entityId!.isNotEmpty;

  @override
  void initState() {
    super.initState();
    _shipmentId = widget.shipmentId;
    final api = ref.read(apiClientProvider);
    api.get('/api/documents/storage-status', forceRefresh: true).then((r) {
      if (mounted) setState(() => _r2Quota = extractMap(r));
    }).catchError((_) {});

    if (_isBoundToEntity) {
      api.get(
        '/api/documents',
        query: {
          if (widget.entityType != null) 'entityType': widget.entityType,
          'entityId': widget.entityId,
          'pageSize': 20,
        },
        forceRefresh: true,
      ).then((r) {
        final existing = extractList(r);
        if (mounted && existing.isNotEmpty) {
          final existingName = safeStr(existing.first['originalFileName'], safeStr(existing.first['fileName']));
          setState(() {
            _blockReason = 'Chứng từ này đã có tệp đính kèm ($existingName). Vui lòng xoá tệp cũ trước nếu muốn tải lên bản mới.';
          });
        }
      }).catchError((_) {});
    }

    if (_shipmentId != null) {
      _loadShipmentContext(_shipmentId!);
    }
  }

  Future<void> _loadShipmentContext(String sid) async {
    final api = ref.read(apiClientProvider);
    try {
      final results = await Future.wait<dynamic>([
        api.get('/api/shipments/$sid', forceRefresh: true),
        api.get('/api/documents', query: {'shipmentId': sid, 'pageSize': 200}, forceRefresh: true).catchError((_) => null),
      ]);
      if (!mounted) return;
      final s = extractMap(results[0]);
      final docs = results[1] == null ? <Map<String, dynamic>>[] : extractList(results[1]);
      setState(() {
        _shipmentCode = safeStr(s['shipmentCode']);
        _shipmentDocs = docs;
        if (isShipmentCompleted(s['status'])) {
          _blockReason = 'Lô hàng đã chốt sổ — không thể tải thêm chứng từ mới.';
        }
      });
    } catch (_) {}
  }

  @override
  void dispose() {
    _refNo.dispose();
    _issuer.dispose();
    _note.dispose();
    super.dispose();
  }

  bool _isDuplicateFileOnShipment(String fileName) {
    final target = fileName.trim().toLowerCase();
    if (target.isEmpty || _shipmentDocs.isEmpty) return false;
    return _shipmentDocs.any((d) {
      final orig = safeStr(d['originalFileName']).trim().toLowerCase();
      final stored = safeStr(d['fileName']).trim().toLowerCase();
      return orig == target || stored == target;
    });
  }

  Future<void> _pickFile() async {
    final f = await pickUploadFile(context);
    if (f == null || !mounted) return;
    final coreHit = widget.supplementaryOnly ? detectCoreDocModuleFromFilename(f.name) : null;
    setState(() {
      _file = f;
      _coreModuleWarn = coreHit;
      if (widget.initialCategory == null) {
        _category = _guessCategory(f.name, supplementaryOnly: widget.supplementaryOnly);
      }
    });
  }

  Future<void> _upload() async {
    if (_blockReason != null) {
      showSnack(context, _blockReason!, error: true);
      return;
    }
    if (_file == null || _file!.path == null) {
      showSnack(context, 'Vui lòng chọn tệp cần tải lên', error: true);
      return;
    }
    if (_shipmentId != null && _isDuplicateFileOnShipment(_file!.name)) {
      showSnack(
        context,
        'Tệp "${_file!.name}" đã tồn tại trong lô hàng này! Vui lòng xoá tệp cũ trước nếu muốn tải lại.',
        error: true,
      );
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
      final api = ref.read(apiClientProvider);
      if (_isBoundToEntity) {
        final existing = extractList(await api.get(
          '/api/documents',
          query: {
            if (widget.entityType != null) 'entityType': widget.entityType,
            'entityId': widget.entityId,
            'pageSize': 20,
          },
          forceRefresh: true,
        ));
        if (existing.isNotEmpty) {
          throw Exception('Chứng từ này đã có tệp đính kèm! Vui lòng xoá tệp cũ trước nếu muốn tải lại.');
        }
      }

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
      await api.uploadFile(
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
      showSnack(context, e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final catItems = widget.supplementaryOnly ? kSupplementaryDocCategories : kDocumentCategories;
    final safeCat = catItems.any((e) => e.$1 == _category) ? _category : catItems.first.$1;
    final isDup = _file != null && _shipmentId != null && _isDuplicateFileOnShipment(_file!.name);

    return Column(children: [
      Expanded(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 14, 20, 20), children: [
          if (_blockReason != null) ...[
            XBanner(tone: Tone.danger, title: 'Không thể tải thêm tệp', message: _blockReason!),
            const SizedBox(height: 12),
          ],
          if (widget.supplementaryOnly) ...[
            const XBanner(
              tone: Tone.primary,
              title: 'Kho chứng từ bổ trợ',
              message: 'Chuyên lưu Bảo hiểm, Booking/D-O/VGM, Giám định SGS/Lab, GRS, Oeko-Tex, Khử trùng & Thuế. Các chứng từ chính (Hợp đồng, Invoice, PL, B/L, C/O) quản lý tại mục riêng.',
            ),
            const SizedBox(height: 12),
          ],
          if (_r2Quota?['isConfigured'] == true) ...[
            _R2QuotaBanner(quota: _r2Quota!, incomingBytes: _file?.size ?? 0),
            const SizedBox(height: 12),
          ],
          XCard(
            onTap: (_uploading || _blockReason != null) ? null : _pickFile,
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
          if (isDup) ...[
            const SizedBox(height: 10),
            XBanner(
              tone: Tone.danger,
              title: 'Tệp bị trùng tên trên lô hàng',
              message: 'Tệp "${_file!.name}" đã có trong lô hàng này. Vui lòng xoá tệp cũ trước nếu muốn tải lên lại.',
            ),
          ],
          if (_coreModuleWarn != null) ...[
            const SizedBox(height: 10),
            XBanner(
              tone: Tone.warn,
              title: 'Tên tệp giống $_coreModuleWarn',
              message: 'Nên đính kèm tệp này trực tiếp vào mục $_coreModuleWarn thay vì Kho chứng từ bổ trợ.',
            ),
          ],
          const SizedBox(height: 16),
          XDropdown<String>(
            label: 'Phân loại chứng từ',
            required: true,
            value: safeCat,
            items: catItems,
            onChanged: _isBoundToEntity ? null : (v) => setState(() => _category = v ?? catItems.first.$1),
          ),
          XPickerField(
            label: 'Gắn với lô hàng (tuỳ chọn)',
            valueLabel: _shipmentCode,
            onClear: widget.shipmentId != null
                ? null
                : () => setState(() {
                      _shipmentId = null;
                      _shipmentCode = null;
                      _shipmentDocs = const [];
                    }),
            onTap: widget.shipmentId != null
                ? null
                : () async {
                    final s = await _pickOpenShipment(context, ref.read(apiClientProvider), selectedId: _shipmentId);
                    if (s != null) {
                      final sid = safeStr(s['id']);
                      setState(() {
                        _shipmentId = sid;
                        _shipmentCode = safeStr(s['shipmentCode']);
                      });
                      _loadShipmentContext(sid);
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
        XButton(
          label: 'Tải lên',
          icon: LucideIcons.upload,
          loading: _uploading,
          onPressed: (_blockReason != null || isDup) ? null : _upload,
        ),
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
  String? _blockReason;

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
      _checkShipmentCo(_shipmentId!);
    }
  }

  Future<void> _checkShipmentCo(String sid) async {
    final api = ref.read(apiClientProvider);
    try {
      final res = await Future.wait<dynamic>([
        api.get('/api/shipments/$sid', forceRefresh: true),
        api.get('/api/documents', query: {'category': 'CertificateOfOrigin', 'shipmentId': sid, 'pageSize': 20}, forceRefresh: true),
      ]);
      if (!mounted) return;
      final s = extractMap(res[0]);
      final existingCos = extractList(res[1]);
      String? block;
      if (isShipmentCompleted(s['status'])) {
        block = 'Lô hàng đã chốt sổ — không thể tải thêm C/O.';
      } else if (existingCos.isNotEmpty) {
        final fn = safeStr(existingCos.first['originalFileName'], safeStr(existingCos.first['fileName']));
        block = 'Lô hàng này đã có tệp C/O ($fn). Vui lòng xoá tệp cũ trước nếu muốn tải lên lại.';
      }
      setState(() {
        _shipmentId = sid;
        _shipmentCode = safeStr(s['shipmentCode']);
        _requireCo = s['requireCO'] == true;
        _blockReason = block;
      });
    } catch (_) {}
  }

  @override
  void dispose() {
    _coNumber.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_blockReason != null) {
      showSnack(context, _blockReason!, error: true);
      return;
    }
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
      final existingCos = extractList(await api.get(
        '/api/documents',
        query: {'category': 'CertificateOfOrigin', 'shipmentId': _shipmentId, 'pageSize': 20},
        forceRefresh: true,
      ));
      if (existingCos.isNotEmpty) {
        throw Exception('Lô hàng này đã có tệp C/O! Vui lòng xoá tệp cũ trước nếu muốn tải lên lại.');
      }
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
      showSnack(context, e.toString().replaceFirst('Exception: ', ''), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Column(children: [
      Expanded(
        child: ListView(padding: const EdgeInsets.fromLTRB(20, 14, 20, 20), children: [
          if (_blockReason != null) ...[
            XBanner(tone: Tone.warn, title: 'Lô hàng đã có tệp C/O', message: _blockReason!),
            const SizedBox(height: 12),
          ],
          if (_r2Quota?['isConfigured'] == true) ...[
            _R2QuotaBanner(quota: _r2Quota!, incomingBytes: _file?.size ?? 0),
            const SizedBox(height: 12),
          ],
          XCard(
            onTap: (_uploading || _blockReason != null)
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
            label: 'Lô hàng (chỉ hiện lô chưa có tệp C/O)',
            required: true,
            valueLabel: _shipmentCode,
            onTap: widget.shipmentId != null
                ? null
                : () async {
                    final api = ref.read(apiClientProvider);
                    final existingCos = await api
                        .getAll('/api/documents', query: {'category': 'CertificateOfOrigin'}, forceRefresh: true)
                        .catchError((_) => <Map<String, dynamic>>[]);
                    final usedIds = existingCos.map((d) => safeStr(d['shipmentId']).toLowerCase()).toSet();
                    if (!context.mounted) return;
                    final s = await _pickOpenShipment(
                      context,
                      api,
                      selectedId: _shipmentId,
                      emptyText: 'Tất cả lô hàng đang mở đều đã có tệp C/O',
                      buildFilter: () async => (sh) => !usedIds.contains(safeStr(sh['id']).toLowerCase()),
                      extraNoteOf: (sh) => sh['requireCO'] == true ? 'Yêu cầu C/O' : '',
                    );
                    if (s != null) {
                      _checkShipmentCo(safeStr(s['id']));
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
        XButton(
          label: 'Lưu C/O',
          icon: LucideIcons.upload,
          loading: _uploading,
          onPressed: _blockReason != null ? null : _submit,
        ),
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
