import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../notifications/alerts_provider.dart';

class _ShipLine {
  final String productId;
  final String sku;
  final String name;
  final String unit;
  double quantity;
  double unitPrice;
  double grossWeight;
  int packages;
  String notes;
  final bool priceLocked;

  _ShipLine({
    required this.productId,
    required this.sku,
    required this.name,
    this.unit = 'kg',
    required this.quantity,
    required this.unitPrice,
    required this.grossWeight,
    this.packages = 0,
    this.notes = '',
    this.priceLocked = false,
  });

  double get total => quantity * unitPrice;
}

class ShipmentFormScreen extends ConsumerStatefulWidget {
  final String? shipmentId;
  final String? fixedType; // 'Import' | 'Export'
  final Map<String, dynamic>? cloneFrom;

  const ShipmentFormScreen({super.key, this.shipmentId, this.fixedType, this.cloneFrom});

  @override
  ConsumerState<ShipmentFormScreen> createState() => _ShipmentFormScreenState();
}

class _ShipmentFormScreenState extends ConsumerState<ShipmentFormScreen> {
  final _form = GlobalKey<FormState>();
  final _code = TextEditingController();
  final _pol = TextEditingController();
  final _pod = TextEditingController();
  final _notes = TextEditingController();

  String? _activeId; // becomes non-null after create so retry doesn't duplicate
  String _type = 'Import';
  String _currency = 'USD';
  String _term = 'CIF';
  bool _requireCo = false;
  DateTime? _eta;

  String? _partnerId;
  String? _partnerName;

  List<Map<String, dynamic>> _suppliers = [];
  List<Map<String, dynamic>> _customers = [];
  List<Map<String, dynamic>> _products = [];
  List<Map<String, dynamic>> _buyPrices = [];
  List<Map<String, dynamic>> _sellPrices = [];
  String _defaultExportPol = 'HO CHI MINH CITY, VIETNAM';

  final List<_ShipLine> _lines = [];
  bool _loading = true;
  bool _saving = false;
  bool _dirty = false;
  String? _loadError;

  bool get _isEdit => _activeId != null;

  @override
  void initState() {
    super.initState();
    _activeId = widget.shipmentId;
    _type = widget.fixedType ?? safeStr(widget.cloneFrom?['type'], 'Import');
    _term = isImport(_type) ? 'CIF' : 'FOB';
    _bootstrap();
  }

  @override
  void dispose() {
    _code.dispose();
    _pol.dispose();
    _pod.dispose();
    _notes.dispose();
    super.dispose();
  }

  String _genCode() {
    final n = 100 + Random().nextInt(900);
    return 'SHP-${DateFormat('yyyyMMdd').format(DateTime.now())}-$n';
  }

  Future<void> _bootstrap() async {
    setState(() {
      _loading = true;
      _loadError = null;
    });
    final api = ref.read(apiClientProvider);
    try {
      Future<List<Map<String, dynamic>>> safeAll(String path) async {
        try {
          return await api.getAll(path);
        } catch (_) {
          return [];
        }
      }

      Future<List<Map<String, dynamic>>> safeList(String path) async {
        try {
          return extractList(await api.get(path));
        } catch (_) {
          return [];
        }
      }

      final res = await Future.wait([
        safeAll('/api/suppliers'),
        safeAll('/api/customers'),
        safeAll('/api/products'),
        safeList('/api/purchase-prices'),
        safeList('/api/sale-prices'),
      ]);

      try {
        final def = extractMap(await api.get('/api/company-profiles/default'));
        final p = safeStr(def['defaultPortOfLoading']);
        if (p.isNotEmpty) _defaultExportPol = p;
      } catch (_) {}
      try {
        final sys = extractMap(await api.get('/api/system/settings'));
        final fx = safeNum(sys['exchangeRate']);
        if (fx > 1000) _defaultExchangeRate = fx;
      } catch (_) {}

      _suppliers = res[0];
      _customers = res[1];
      _products = res[2];
      _buyPrices = res[3];
      _sellPrices = res[4];

      if (widget.shipmentId != null) {
        final s = extractMap(await api.get('/api/shipments/${widget.shipmentId}', forceRefresh: true));
        var items = listOf(s['items']);
        if (items.isEmpty) {
          try {
            items = extractList(await api.get('/api/shipments/${widget.shipmentId}/items'));
          } catch (_) {}
        }
        _applyShipment(s, items, isClone: false);
      } else if (widget.cloneFrom != null) {
        final c = widget.cloneFrom!;
        List<Map<String, dynamic>> items = [];
        if (safeStr(c['id']).isNotEmpty) {
          try {
            items = extractList(await api.get('/api/shipments/${c['id']}/items'));
          } catch (_) {}
        }
        _applyShipment(c, items, isClone: true);
      } else {
        _code.text = _genCode();
        if (!isImport(_type)) _pol.text = _defaultExportPol;
      }

      if (mounted) setState(() => _loading = false);
    } catch (e) {
      if (mounted) {
        setState(() {
          _loadError = e.toString();
          _loading = false;
        });
      }
    }
  }

  void _applyShipment(Map<String, dynamic> s, List<Map<String, dynamic>> items, {required bool isClone}) {
    _type = safeStr(s['type'], _type);
    _code.text = isClone ? _genCode() : safeStr(s['shipmentCode']);
    _currency = safeStr(s['currency'], 'USD');
    _term = safeStr(s['deliveryTerm'], isImport(_type) ? 'CIF' : 'FOB');
    if (!kDeliveryTerms.contains(_term)) _term = isImport(_type) ? 'CIF' : 'FOB';
    _requireCo = s['requireCO'] == true;
    _eta = isClone ? null : parseDate(s['expectedDate']);
    _pol.text = safeStr(s['portOfLoading']);
    _pod.text = safeStr(s['portOfDischarge']);
    _notes.text = safeStr(s['notes']);
    if (isImport(_type)) {
      _partnerId = strOrNull(safeStr(s['supplierId']));
      _partnerName = strOrNull(safeStr(s['supplierName']));
    } else {
      _partnerId = strOrNull(safeStr(s['customerId']));
      _partnerName = strOrNull(safeStr(s['customerName']));
    }
    _lines.clear();
    for (final it in items) {
      final pid = safeStr(it['productId']);
      if (pid.isEmpty) continue;
      final qty = safeNum(it['quantity']);
      _lines.add(_ShipLine(
        productId: pid,
        sku: safeStr(it['sku']),
        name: safeStr(it['productName'], safeStr(it['sku'])),
        unit: safeStr(it['unit'], 'kg'),
        quantity: qty,
        unitPrice: safeNum(it['unitPrice']),
        grossWeight: safeNum(it['grossWeight'], qty),
        packages: safeInt(it['packages']),
        notes: safeStr(it['notes']),
      ));
    }
  }

  void _onTypeChanged(String next) {
    if (_type == next) return;
    setState(() {
      _type = next;
      _dirty = true;
      _partnerId = null;
      _partnerName = null;
      _lines.clear();
      _term = isImport(next) ? 'CIF' : 'FOB';
      if (!isImport(next) && _pol.text.trim().isEmpty) _pol.text = _defaultExportPol;
    });
  }

  Future<void> _pickPartner() async {
    final imp = isImport(_type);
    final list = imp ? _suppliers : _customers;
    final picked = await pickFromList(
      context,
      title: imp ? 'Chọn nhà cung cấp' : 'Chọn khách hàng',
      hint: 'Tìm tên công ty, mã…',
      selectedId: _partnerId,
      loader: (q) async => filterRows(list, q, ['companyName', 'tradeName', 'country']),
      titleOf: (p) => safeStr(p['companyName']),
      subtitleOf: (p) => [
        if (safeStr(p['tradeName']).isNotEmpty) safeStr(p['tradeName']),
        fmtCountry(safeStr(p['country'])),
      ].where((e) => e.isNotEmpty && e != '—').join(' · '),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _dirty = true;
      _partnerId = safeStr(picked['id']);
      _partnerName = safeStr(picked['companyName']);
      if (!imp) {
        final pod = safeStr(picked['defaultPortOfDestination']);
        if (pod.isNotEmpty) _pod.text = pod;
        final t = safeStr(picked['defaultShippingTerm'], safeStr(picked['deliveryTerm']));
        if (kDeliveryTerms.contains(t)) _term = t;
      } else {
        final t = safeStr(picked['deliveryTerm']);
        if (kDeliveryTerms.contains(t)) _term = t;
      }
    });
  }

  double _defaultExchangeRate = 25450.0;

  double _convertPrice(double price, String fromCur, double? rate) {
    final f = fromCur.toUpperCase();
    final t = _currency.toUpperCase();
    if (f == t) return price;
    final r = (rate != null && rate > 0) ? rate : _defaultExchangeRate;
    if (f == 'USD' && t == 'VND') return price * r;
    if (f == 'VND' && t == 'USD') return price / r;
    return price;
  }

  Future<void> _addLine() async {
    final imp = isImport(_type);
    final alreadyIds = _lines.map((e) => e.productId).toSet();
    final productBySku = {for (final p in _products) safeStr(p['sku']).toUpperCase(): p};
    final productById = {for (final p in _products) safeStr(p['id']): p};

    final catalog = <Map<String, dynamic>>[];
    if (imp && _partnerId != null) {
      for (final bp in _buyPrices) {
        if (safeStr(bp['supplierId']) != _partnerId) continue;
        final pid = safeStr(bp['productId']);
        if (pid.isEmpty || alreadyIds.contains(pid)) continue;
        catalog.add({
          'id': pid,
          'sku': safeStr(bp['productSku']),
          'name': safeStr(bp['productName']),
          'unit': safeStr(productById[pid]?['unit'], 'kg'),
          'price': _convertPrice(safeNum(bp['unitPrice']), safeStr(bp['currency'], 'USD'), null),
          'locked': true,
          'sub': 'Giá mua ${fmtMoney(bp['unitPrice'], safeStr(bp['currency'], 'USD'), 3)}',
        });
      }
    } else if (!imp && _partnerId != null) {
      final normPartner = (_partnerName ?? '').trim().toLowerCase();
      for (final sp in _sellPrices) {
        final spCid = safeStr(sp['customerId']);
        final spCname = safeStr(sp['customerName']).toLowerCase();
        final matchesCustomer = spCid == _partnerId || (spCid.isEmpty && normPartner.isNotEmpty && spCname == normPartner);
        if (!matchesCustomer) continue;
        final prod = productBySku[safeStr(sp['inputProductSku']).toUpperCase()];
        final pid = safeStr(prod?['id']);
        if (pid.isEmpty || alreadyIds.contains(pid)) continue; // never fall back to purchasePriceId
        catalog.add({
          'id': pid,
          'sku': safeStr(sp['outputSku'], safeStr(sp['inputProductSku'])),
          'name': safeStr(sp['outputProductName'], safeStr(sp['inputProductName'])),
          'unit': safeStr(prod?['unit'], 'kg'),
          'price': _convertPrice(safeNum(sp['unitPrice']), safeStr(sp['currency'], 'USD'), numOrNull(sp['exchangeRate'])),
          'locked': true,
          'sub': 'Giá bán ${fmtMoney(sp['unitPrice'], safeStr(sp['currency'], 'USD'), 3)}',
        });
      }
    }

    final fallbackToAll = catalog.isEmpty;
    if (fallbackToAll) {
      for (final p in _products) {
        final pid = safeStr(p['id']);
        if (pid.isEmpty || alreadyIds.contains(pid)) continue;
        catalog.add({
          'id': pid,
          'sku': safeStr(p['sku']),
          'name': safeStr(p['name']),
          'unit': safeStr(p['unit'], 'kg'),
          'price': 0.0,
          'locked': false,
          'sub': safeStr(p['hsCode']).isEmpty ? fmtCountry(safeStr(p['countryOfOrigin'])) : 'HS ${safeStr(p['hsCode'])}',
        });
      }
    }

    final picked = await pickFromList(
      context,
      title: fallbackToAll ? 'Chọn sản phẩm' : (imp ? 'Sản phẩm theo bảng giá mua' : 'Sản phẩm theo bảng giá bán'),
      hint: 'Tìm SKU, tên sợi…',
      loader: (q) async => filterRows(catalog, q, ['sku', 'name']),
      titleOf: (r) => '${safeStr(r['sku'])} · ${safeStr(r['name'])}',
      subtitleOf: (r) => safeStr(r['sub']),
      emptyText: 'Không còn sản phẩm khả dụng',
    );
    if (picked == null || !mounted) return;

    final line = await _openLineEditor(
      _ShipLine(
        productId: safeStr(picked['id']),
        sku: safeStr(picked['sku']),
        name: safeStr(picked['name']),
        unit: safeStr(picked['unit'], 'kg'),
        quantity: 0,
        unitPrice: safeNum(picked['price']),
        grossWeight: 0,
        priceLocked: picked['locked'] == true,
      ),
    );
    if (line != null && mounted) {
      setState(() {
        _lines.add(line);
        _dirty = true;
      });
    }
  }

  Future<_ShipLine?> _openLineEditor(_ShipLine initial) {
    return showXSheet<_ShipLine>(
      context,
      title: initial.sku.isEmpty ? initial.name : '${initial.sku} · ${initial.name}',
      builder: (_) => _LineEditorSheet(initial: initial, currency: _currency),
    );
  }

  double get _totalQty => _lines.fold(0.0, (s, l) => s + l.quantity);
  double get _totalGw => _lines.fold(0.0, (s, l) => s + l.grossWeight);
  int get _totalPkg => _lines.fold(0, (s, l) => s + l.packages);
  double get _totalVal => _lines.fold(0.0, (s, l) => s + l.total);

  void _autoFillGw() {
    setState(() {
      for (final l in _lines) {
        if (l.grossWeight <= 0 && l.quantity > 0) l.grossWeight = double.parse((l.quantity * 1.05).toStringAsFixed(2));
      }
      _dirty = true;
    });
    showSnack(context, 'Đã điền Gross Weight = Net × 1.05');
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    if (_partnerId == null) {
      showSnack(context, isImport(_type) ? 'Vui lòng chọn nhà cung cấp' : 'Vui lòng chọn khách hàng', error: true);
      return;
    }
    setState(() => _saving = true);
    final api = ref.read(apiClientProvider);

    Map<String, dynamic> buildBody(String code) => {
          'shipmentCode': code,
          'type': _type,
          'expectedDate': toApiDate(_eta),
          'portOfLoading': strOrNull(_pol.text),
          'portOfDischarge': strOrNull(_pod.text),
          'deliveryTerm': _term,
          'currency': _currency,
          'requireCO': isImport(_type) ? _requireCo : false,
          'notes': strOrNull(_notes.text),
          'supplierId': isImport(_type) ? _partnerId : null,
          'customerId': isImport(_type) ? null : _partnerId,
          'totalQuantity': _totalQty,
          'totalGrossWeight': _totalGw,
          'totalValue': _totalVal,
        };

    try {
      String id;
      if (_isEdit) {
        await api.put('/api/shipments/$_activeId', data: buildBody(_code.text.trim()));
        id = _activeId!;
      } else {
        try {
          final res = await api.post('/api/shipments', data: buildBody(_code.text.trim()));
          id = safeStr(extractMap(res)['id']);
        } on ApiException catch (e) {
          // Retry once with suffix on duplicate shipmentCode (mirrors web behaviour)
          if (e.statusCode == 400 && e.message.toLowerCase().contains('tồn tại')) {
            final nextCode = '${_code.text.trim()}-${10 + Random().nextInt(89)}';
            _code.text = nextCode;
            final res = await api.post('/api/shipments', data: buildBody(nextCode));
            id = safeStr(extractMap(res)['id']);
          } else {
            rethrow;
          }
        }
        if (id.isEmpty) throw ApiException('Không nhận được mã ID lô hàng từ máy chủ.');
        _activeId = id; // lock to edit mode so a retry on items failure won't duplicate
      }

      if (_lines.isNotEmpty || widget.shipmentId != null) {
        await api.post('/api/shipments/$id/items', data: {
          'items': [
            for (final l in _lines)
              {
                'productId': l.productId,
                'quantity': l.quantity,
                'unitPrice': l.unitPrice,
                'netWeight': l.quantity,
                'grossWeight': l.grossWeight > 0 ? l.grossWeight : l.quantity,
                'packages': l.packages > 0 ? l.packages : null,
                'notes': strOrNull(l.notes),
              },
          ],
        });
      }

      ref.invalidate(alertsProvider);
      if (!mounted) return;
      _dirty = false;
      showSnack(context, widget.shipmentId != null ? 'Đã lưu thay đổi lô ${_code.text.trim()}' : 'Đã tạo lô ${_code.text.trim()}');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  Future<bool> _confirmLeave() async {
    if (!_dirty) return true;
    return confirmAction(
      context,
      title: 'Bỏ thay đổi chưa lưu?',
      message: 'Dữ liệu bạn đang nhập sẽ bị mất.',
      confirmLabel: 'Rời khỏi',
      danger: true,
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final imp = isImport(_type);
    final typeLocked = _isEdit || widget.fixedType != null;

    return PopScope(
      canPop: !_dirty,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        if (await _confirmLeave() && context.mounted) Navigator.pop(context);
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text(widget.shipmentId != null
              ? 'Sửa lô hàng'
              : (widget.cloneFrom != null ? 'Nhân bản lô hàng' : 'Tạo lô hàng')),
        ),
        body: _loading
            ? const XLoadingList()
            : _loadError != null
                ? XError(message: _loadError!, onRetry: _bootstrap)
                : Form(
                    key: _form,
                    onChanged: () {
                      if (!_dirty) setState(() => _dirty = true);
                    },
                    child: XConstrainedBody(
                      maxWidth: 760,
                      child: ListView(
                        padding: Sp.page,
                        children: [
                        const FormGroupTitle('Thông tin chung'),
                        if (!typeLocked)
                          Padding(
                            padding: const EdgeInsets.only(bottom: 14),
                            child: SizedBox(
                              width: double.infinity,
                              child: XSegmented<String>(
                                options: const [('Import', 'Nhập khẩu'), ('Export', 'Xuất khẩu')],
                                selected: _type,
                                onChanged: _onTypeChanged,
                              ),
                            ),
                          ),
                        XTextField(
                          controller: _code,
                          label: 'Mã lô hàng',
                          required: true,
                          textCapitalization: TextCapitalization.characters,
                        ),
                        Row(children: [
                          Expanded(
                            child: XDropdown<String>(
                              label: 'Tiền tệ',
                              value: _currency,
                              items: const [('USD', 'USD'), ('VND', 'VND')],
                              onChanged: (v) {
                                final nextCur = v ?? 'USD';
                                if (nextCur == _currency) return;
                                final prevCur = _currency;
                                setState(() {
                                  _currency = nextCur;
                                  for (final l in _lines) {
                                    if (l.unitPrice > 0) {
                                      l.unitPrice = double.parse(
                                        _convertPrice(l.unitPrice, prevCur, _defaultExchangeRate)
                                            .toStringAsFixed(nextCur == 'VND' ? 0 : 4),
                                      );
                                    }
                                  }
                                  _dirty = true;
                                });
                              },
                            ),
                          ),
                          const SizedBox(width: 12),
                          Expanded(
                            child: XDropdown<String>(
                              label: 'Incoterm',
                              value: _term,
                              items: [for (final t in kDeliveryTerms) (t, t)],
                              onChanged: (v) => setState(() {
                                _term = v ?? 'CIF';
                                _dirty = true;
                              }),
                            ),
                          ),
                        ]),
                        const FormGroupTitle('Đối tác & lộ trình'),
                        XPickerField(
                          label: imp ? 'Nhà cung cấp' : 'Khách hàng',
                          required: true,
                          valueLabel: _partnerName,
                          onTap: _pickPartner,
                        ),
                        XDateField(
                          label: 'Ngày dự kiến đến (ETA)',
                          value: _eta,
                          onChanged: (d) => setState(() {
                            _eta = d;
                            _dirty = true;
                          }),
                        ),
                        Row(children: [
                          Expanded(child: XTextField(controller: _pol, label: 'Cảng đi (POL)')),
                          const SizedBox(width: 12),
                          Expanded(child: XTextField(controller: _pod, label: 'Cảng đến (POD)')),
                        ]),
                        if (imp)
                          XSwitchRow(
                            title: 'Yêu cầu chứng nhận xuất xứ (C/O)',
                            subtitle: 'Bắt buộc có tệp C/O trước khi chốt sổ lô',
                            value: _requireCo,
                            onChanged: (v) => setState(() {
                              _requireCo = v;
                              _dirty = true;
                            }),
                          ),
                        Row(children: [
                          Expanded(child: FormGroupTitle('Hàng hoá (${_lines.length})')),
                          if (_lines.any((l) => l.grossWeight <= 0))
                            TextButton(onPressed: _autoFillGw, child: const Text('Điền GW +5%')),
                          TextButton.icon(
                            onPressed: _addLine,
                            icon: const Icon(LucideIcons.plus, size: 16),
                            label: const Text('Thêm hàng'),
                          ),
                        ]),
                        if (_lines.isEmpty)
                          XCard(
                            onTap: _addLine,
                            color: c.subtle,
                            child: Row(children: [
                              Icon(LucideIcons.packagePlus, size: 20, color: c.primary),
                              const SizedBox(width: 12),
                              Expanded(
                                child: Text('Chọn mặt hàng sợi từ bảng giá hoặc danh mục sản phẩm.',
                                    style: context.tt.bodySmall?.copyWith(color: c.textSub)),
                              ),
                            ]),
                          )
                        else ...[
                          for (var i = 0; i < _lines.length; i++)
                            XCard(
                              margin: const EdgeInsets.only(bottom: 8),
                              onTap: () async {
                                final updated = await _openLineEditor(_lines[i]);
                                if (updated != null && mounted) {
                                  setState(() {
                                    _lines[i] = updated;
                                    _dirty = true;
                                  });
                                }
                              },
                              child: Row(children: [
                                Expanded(
                                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                                    Text('${_lines[i].sku} · ${_lines[i].name}',
                                        maxLines: 2,
                                        overflow: TextOverflow.ellipsis,
                                        style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                                    const SizedBox(height: 4),
                                    Text(
                                      '${fmtQty(_lines[i].quantity, unit: _lines[i].unit)} × ${fmtMoney(_lines[i].unitPrice, _currency, 3)}'
                                      '${_lines[i].packages > 0 ? ' · ${_lines[i].packages} kiện' : ''}'
                                      '${_lines[i].grossWeight > 0 ? ' · GW ${fmtQty(_lines[i].grossWeight)}' : ''}',
                                      style: AppTheme.num(size: 12.5, weight: FontWeight.w500, color: c.muted),
                                    ),
                                  ]),
                                ),
                                const SizedBox(width: 8),
                                Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                                  Text(fmtMoney(_lines[i].total, _currency),
                                      style: AppTheme.num(size: 14, weight: FontWeight.w700, color: c.text)),
                                  IconButton(
                                    tooltip: 'Xoá dòng',
                                    icon: Icon(LucideIcons.trash2, size: 17, color: c.danger),
                                    onPressed: () => setState(() {
                                      _lines.removeAt(i);
                                      _dirty = true;
                                    }),
                                  ),
                                ]),
                              ]),
                            ),
                          const SizedBox(height: 6),
                          MetricGrid([
                            MetricTile(label: 'Tổng khối lượng', value: fmtQty(_totalQty)),
                            MetricTile(label: 'Tổng giá trị', value: fmtMoney(_totalVal, _currency), tone: Tone.primary),
                            MetricTile(label: 'Tổng GW', value: fmtQty(_totalGw)),
                            MetricTile(label: 'Tổng kiện', value: '$_totalPkg kiện'),
                          ]),
                        ],
                        const SizedBox(height: 16),
                        XTextField(controller: _notes, label: 'Ghi chú lô hàng', maxLines: 3),
                      ],
                    ),
                    ),
                  ),
        bottomNavigationBar: _loading || _loadError != null
            ? null
            : XBottomBar(children: [
                XButton(
                  label: _isEdit ? 'Lưu thay đổi' : 'Tạo lô hàng',
                  icon: LucideIcons.check,
                  loading: _saving,
                  onPressed: _save,
                ),
              ]),
      ),
    );
  }
}

class _LineEditorSheet extends StatefulWidget {
  final _ShipLine initial;
  final String currency;
  const _LineEditorSheet({required this.initial, required this.currency});

  @override
  State<_LineEditorSheet> createState() => _LineEditorSheetState();
}

class _LineEditorSheetState extends State<_LineEditorSheet> {
  final _form = GlobalKey<FormState>();
  late final _qty = TextEditingController(text: widget.initial.quantity > 0 ? '${widget.initial.quantity}' : '');
  late final _price = TextEditingController(text: widget.initial.unitPrice > 0 ? '${widget.initial.unitPrice}' : '');
  late final _gw = TextEditingController(text: widget.initial.grossWeight > 0 ? '${widget.initial.grossWeight}' : '');
  late final _pkg = TextEditingController(text: widget.initial.packages > 0 ? '${widget.initial.packages}' : '');
  late final _notes = TextEditingController(text: widget.initial.notes);

  @override
  void dispose() {
    _qty.dispose();
    _price.dispose();
    _gw.dispose();
    _pkg.dispose();
    _notes.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final total = safeNum(_qty.text) * safeNum(_price.text);
    return Form(
      key: _form,
      child: ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
        children: [
          Row(children: [
            Expanded(
              child: XNumberField(
                controller: _qty,
                label: 'Khối lượng (${widget.initial.unit})',
                required: true,
                positive: true,
                onChanged: (_) => setState(() {}),
              ),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: XNumberField(
                controller: _price,
                label: 'Đơn giá (${widget.currency})',
                required: true,
                enabled: !widget.initial.priceLocked,
                helper: widget.initial.priceLocked ? 'Theo bảng giá' : null,
                onChanged: (_) => setState(() {}),
              ),
            ),
          ]),
          Row(children: [
            Expanded(child: XNumberField(controller: _gw, label: 'Gross Weight', suffixText: 'kg')),
            const SizedBox(width: 12),
            Expanded(child: XNumberField(controller: _pkg, label: 'Số kiện', integer: true)),
          ]),
          XTextField(controller: _notes, label: 'Ghi chú dòng hàng'),
          Padding(
            padding: const EdgeInsets.only(bottom: 16),
            child: Row(children: [
              Text('Thành tiền', style: context.tt.bodyMedium?.copyWith(color: c.muted)),
              const Spacer(),
              Text(fmtMoney(total, widget.currency), style: AppTheme.num(size: 16, weight: FontWeight.w700, color: c.primary)),
            ]),
          ),
          XButton(
            label: 'Xác nhận dòng hàng',
            icon: LucideIcons.check,
            onPressed: () {
              if (!(_form.currentState?.validate() ?? false)) return;
              final q = safeNum(_qty.text);
              Navigator.pop(
                context,
                _ShipLine(
                  productId: widget.initial.productId,
                  sku: widget.initial.sku,
                  name: widget.initial.name,
                  unit: widget.initial.unit,
                  quantity: q,
                  unitPrice: safeNum(_price.text),
                  grossWeight: safeNum(_gw.text, q),
                  packages: safeInt(_pkg.text),
                  notes: _notes.text.trim(),
                  priceLocked: widget.initial.priceLocked,
                ),
              );
            },
          ),
        ],
      ),
    );
  }
}
