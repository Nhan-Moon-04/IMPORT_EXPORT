import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/widgets/common_widgets.dart';

class _DraftItem {
  String? productId;
  String productName;
  String sku;
  double quantity;
  double unitPrice;
  double grossWeight;
  int packages;
  bool priceLocked;

  _DraftItem({
    this.productId,
    this.productName = '',
    this.sku = '',
    this.quantity = 0,
    this.unitPrice = 0,
    this.grossWeight = 0,
    this.packages = 0,
    this.priceLocked = false,
  });

  double get total => quantity * unitPrice;
}

class ShipmentFormScreen extends ConsumerStatefulWidget {
  final String? shipmentId;
  final String? fixedType; // 'Import' | 'Export' | null

  const ShipmentFormScreen({
    super.key,
    this.shipmentId,
    this.fixedType,
  });

  @override
  ConsumerState<ShipmentFormScreen> createState() => _ShipmentFormScreenState();
}

class _ShipmentFormScreenState extends ConsumerState<ShipmentFormScreen> {
  final _formKey = GlobalKey<FormState>();
  final _codeCtrl = TextEditingController();
  final _polCtrl = TextEditingController();
  final _podCtrl = TextEditingController();
  final _notesCtrl = TextEditingController();

  bool _loading = true;
  bool _saving = false;
  late String _type;
  String _currency = 'USD';
  String _deliveryTerm = 'CIF';
  DateTime? _expectedDate;
  bool _requireCO = false;
  String? _supplierId;
  String? _customerId;

  List<Map<String, dynamic>> _suppliers = [];
  List<Map<String, dynamic>> _customers = [];
  List<Map<String, dynamic>> _products = [];
  List<Map<String, dynamic>> _purchasePrices = [];
  List<Map<String, dynamic>> _salePrices = [];
  final List<_DraftItem> _items = [];

  bool get _isEdit =>
      widget.shipmentId != null && widget.shipmentId!.isNotEmpty;
  bool get _isTypeLocked => _isEdit || widget.fixedType != null;

  @override
  void initState() {
    super.initState();
    _type = widget.fixedType ?? 'Import';
    _deliveryTerm = _type == 'Export' ? 'FOB' : 'CIF';
    _loadData();
  }

  @override
  void dispose() {
    _codeCtrl.dispose();
    _polCtrl.dispose();
    _podCtrl.dispose();
    _notesCtrl.dispose();
    super.dispose();
  }

  Future<void> _loadData() async {
    try {
      final api = ref.read(apiClientProvider);
      final futures = <Future<dynamic>>[
        api.get('/api/suppliers', query: {'pageSize': 300}),
        api.get('/api/customers', query: {'pageSize': 300}),
        api.get('/api/products', query: {'pageSize': 500}),
        api.get('/api/purchase-prices'),
        api.get('/api/sale-prices'),
      ];
      if (_isEdit) {
        futures.add(api.get('/api/shipments/${widget.shipmentId}'));
      }
      final res = await Future.wait(futures);
      if (!mounted) return;

      _suppliers = extractList(res[0]);
      _customers = extractList(res[1]);
      _products = extractList(res[2]);
      _purchasePrices = extractList(res[3]);
      _salePrices = extractList(res[4]);

      if (_isEdit) {
        final s = extractMap(res[5]);
        _codeCtrl.text = safeStr(s['shipmentCode']);
        _type = safeStr(s['type'], _type);
        _currency = safeStr(s['currency'], 'USD').toUpperCase();
        _deliveryTerm =
            safeStr(s['deliveryTerm'], _type == 'Export' ? 'FOB' : 'CIF');
        _polCtrl.text = safeStr(s['portOfLoading']);
        _podCtrl.text = safeStr(s['portOfDischarge']);
        _notesCtrl.text = safeStr(s['notes']);
        _requireCO = s['requireCO'] == true;
        _supplierId = s['supplierId']?.toString();
        _customerId = s['customerId']?.toString();
        if (s['expectedDate'] != null) {
          _expectedDate = DateTime.tryParse(s['expectedDate'].toString());
        }
        final existingItems = (s['items'] as List?) ?? [];
        for (final it in existingItems) {
          if (it is Map) {
            _items.add(_DraftItem(
              productId: it['productId']?.toString(),
              productName: safeStr(it['productName']),
              sku: safeStr(it['sku']),
              quantity: safeNum(it['quantity']),
              unitPrice: safeNum(it['unitPrice']),
              grossWeight: safeNum(it['grossWeight']),
              packages: safeInt(it['packages']),
              priceLocked: true,
            ));
          }
        }
      } else {
        final now = DateTime.now();
        final stamp =
            '${now.year}${now.month.toString().padLeft(2, '0')}${now.day.toString().padLeft(2, '0')}';
        final rand = (now.millisecondsSinceEpoch % 900 + 100).toString();
        _codeCtrl.text = 'SHP-$stamp-$rand';
        if (_type == 'Export') {
          _polCtrl.text = 'HO CHI MINH PORT, VIETNAM';
        }
      }

      setState(() => _loading = false);
    } catch (e) {
      if (!mounted) return;
      showXnkSnack(context, 'Lỗi tải dữ liệu: $e', isError: true);
      Navigator.pop(context);
    }
  }

  void _onCustomerChanged(String? id) {
    setState(() {
      _customerId = id;
      if (id != null) {
        final cus = _customers.firstWhere(
          (c) => safeStr(c['id']) == id,
          orElse: () => {},
        );
        final defaultPod = safeStr(cus['defaultPortOfDestination']);
        if (defaultPod.isNotEmpty) {
          _podCtrl.text = defaultPod;
        }
        final defaultTerm =
            safeStr(cus['defaultShippingTerm'], safeStr(cus['deliveryTerm']));
        if (defaultTerm.isNotEmpty) {
          _deliveryTerm = defaultTerm;
        }
      }
    });
  }

  void _openAddItemSheet({_DraftItem? editing, int? index}) {
    String? selProductId = editing?.productId;
    final qtyCtrl = TextEditingController(
      text: editing != null && editing.quantity > 0
          ? editing.quantity.toString()
          : '',
    );
    final gwCtrl = TextEditingController(
      text: editing != null && editing.grossWeight > 0
          ? editing.grossWeight.toString()
          : '',
    );
    final pkgCtrl = TextEditingController(
      text: editing != null && editing.packages > 0
          ? editing.packages.toString()
          : '',
    );
    final priceCtrl = TextEditingController(
      text: editing != null && editing.unitPrice > 0
          ? editing.unitPrice.toString()
          : '',
    );
    bool lockedPrice = editing?.priceLocked ?? false;
    String searchKw = '';

    List<Map<String, dynamic>> resolveCatalog() {
      if (_type == 'Export' && _customerId != null) {
        final matchedSales = _salePrices
            .where((sp) => safeStr(sp['customerId']) == _customerId)
            .toList();
        if (matchedSales.isNotEmpty) {
          return matchedSales.map((sp) {
            final prod = _products.firstWhere(
              (p) =>
                  safeStr(p['sku']).toUpperCase() ==
                      safeStr(sp['outputSku']).toUpperCase() ||
                  safeStr(p['sku']).toUpperCase() ==
                      safeStr(sp['inputProductSku']).toUpperCase(),
              orElse: () => {},
            );
            return <String, dynamic>{
              'id': safeStr(prod['id'], safeStr(sp['purchasePriceId'])),
              'sku': safeStr(sp['outputSku'], safeStr(sp['inputProductSku'])),
              'name': safeStr(
                  sp['outputProductName'], safeStr(sp['inputProductName'])),
              'unitPrice': safeNum(sp['unitPrice']),
              'currency': safeStr(sp['currency'], 'USD'),
              'hasRefPrice': true,
            };
          }).toList();
        }
      }
      if (_type == 'Import' && _supplierId != null) {
        final matchedBuy = _purchasePrices
            .where((pp) => safeStr(pp['supplierId']) == _supplierId)
            .toList();
        if (matchedBuy.isNotEmpty) {
          return matchedBuy
              .map((pp) => <String, dynamic>{
                    'id': safeStr(pp['productId']),
                    'sku': safeStr(pp['productSku']),
                    'name': safeStr(pp['productName']),
                    'unitPrice': safeNum(pp['unitPrice']),
                    'currency': safeStr(pp['currency'], 'USD'),
                    'hasRefPrice': true,
                  })
              .toList();
        }
      }
      return _products
          .map((p) => <String, dynamic>{
                'id': safeStr(p['id']),
                'sku': safeStr(p['sku']),
                'name': safeStr(p['name']),
                'unitPrice': 0.0,
                'currency': _currency,
                'hasRefPrice': false,
              })
          .toList();
    }

    final catalog = resolveCatalog();

    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) {
          final filtered = catalog.where((c) {
            if (searchKw.isEmpty) return true;
            final hay = '${c['sku']} ${c['name']}'.toLowerCase();
            return hay.contains(searchKw.toLowerCase());
          }).toList();

          return Padding(
            padding: EdgeInsets.fromLTRB(
              18,
              0,
              18,
              MediaQuery.of(ctx).viewInsets.bottom + 20,
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  XnkSheetHeader(
                    icon: LucideIcons.package,
                    title: editing == null
                        ? 'Thêm mặt hàng sợi vào lô'
                        : 'Cập nhật dòng hàng',
                    subtitle: 'Tự động áp đơn giá theo bảng giá đối tác.',
                  ),
                  TextField(
                    decoration: const InputDecoration(
                      hintText: 'Tìm nhanh theo mã SKU hoặc tên sợi...',
                      prefixIcon: Icon(LucideIcons.search, size: 17),
                    ),
                    onChanged: (v) => setModal(() => searchKw = v),
                  ),
                  const SizedBox(height: 8),
                  Container(
                    constraints: const BoxConstraints(maxHeight: 190),
                    decoration: BoxDecoration(
                      border: Border.all(color: AppColors.border(ctx)),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: filtered.isEmpty
                        ? const Padding(
                            padding: EdgeInsets.all(14),
                            child: Text('Không tìm thấy sản phẩm phù hợp'),
                          )
                        : ListView.separated(
                            shrinkWrap: true,
                            itemCount: filtered.length,
                            separatorBuilder: (_, _) => Divider(
                                height: 1, color: AppColors.border(ctx)),
                            itemBuilder: (_, i) {
                              final c = filtered[i];
                              final selected = selProductId == c['id'];
                              return ListTile(
                                dense: true,
                                selected: selected,
                                selectedTileColor: AppColors.primarySoft(ctx),
                                title: Text(
                                  safeStr(c['sku']),
                                  style: AppTheme.mono(
                                    size: 12.5,
                                    weight: FontWeight.w700,
                                    color: AppColors.primary(ctx),
                                  ),
                                ),
                                subtitle: Text(
                                  safeStr(c['name']),
                                  maxLines: 2,
                                  overflow: TextOverflow.ellipsis,
                                  style: const TextStyle(fontSize: 12),
                                ),
                                trailing: safeNum(c['unitPrice']) > 0
                                    ? Text(
                                        fmtMoney(
                                          c['unitPrice'],
                                          safeStr(c['currency'], 'USD'),
                                          2,
                                        ),
                                        style: AppTheme.mono(
                                          size: 12,
                                          color: AppColors.teal(ctx),
                                        ),
                                      )
                                    : null,
                                onTap: () {
                                  HapticFeedback.selectionClick();
                                  setModal(() {
                                    selProductId = safeStr(c['id']);
                                    final refP = safeNum(c['unitPrice']);
                                    if (refP > 0) {
                                      priceCtrl.text = refP.toString();
                                      lockedPrice = true;
                                    } else {
                                      lockedPrice = false;
                                    }
                                  });
                                },
                              );
                            },
                          ),
                  ),
                  const SizedBox(height: 12),
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const XnkFieldLabel('Số lượng / NW (kg)',
                                required: true),
                            TextField(
                              controller: qtyCtrl,
                              style: AppTheme.mono(size: 13),
                              keyboardType:
                                  const TextInputType.numberWithOptions(
                                      decimal: true),
                              decoration:
                                  const InputDecoration(hintText: '0.00'),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            XnkFieldLabel('Đơn giá ($_currency/kg)'),
                            TextField(
                              controller: priceCtrl,
                              readOnly: lockedPrice,
                              style: AppTheme.mono(size: 13),
                              keyboardType:
                                  const TextInputType.numberWithOptions(
                                      decimal: true),
                              decoration: InputDecoration(
                                hintText: '0.00',
                                suffixIcon: lockedPrice
                                    ? const Icon(LucideIcons.lock, size: 15)
                                    : null,
                              ),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const XnkFieldLabel('Gross Weight (kg)'),
                            TextField(
                              controller: gwCtrl,
                              style: AppTheme.mono(size: 13),
                              keyboardType:
                                  const TextInputType.numberWithOptions(
                                      decimal: true),
                              decoration:
                                  const InputDecoration(hintText: 'Tự lấy NW'),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const XnkFieldLabel('Số kiện / thùng'),
                            TextField(
                              controller: pkgCtrl,
                              style: AppTheme.mono(size: 13),
                              keyboardType: TextInputType.number,
                              decoration: const InputDecoration(hintText: '0'),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      icon: const Icon(LucideIcons.check, size: 17),
                      onPressed: () {
                        if (selProductId == null || selProductId!.isEmpty) {
                          showXnkSnack(context, 'Vui lòng chọn sản phẩm sợi',
                              isError: true);
                          return;
                        }
                        final prod = catalog.firstWhere(
                          (c) => c['id'] == selProductId,
                          orElse: () => {'sku': '', 'name': ''},
                        );
                        final qty = safeNum(qtyCtrl.text);
                        if (qty <= 0) {
                          showXnkSnack(context, 'Số lượng phải lớn hơn 0',
                              isError: true);
                          return;
                        }
                        final item = _DraftItem(
                          productId: selProductId,
                          sku: safeStr(prod['sku']),
                          productName: safeStr(prod['name']),
                          quantity: qty,
                          unitPrice: safeNum(priceCtrl.text),
                          grossWeight: safeNum(gwCtrl.text, qty),
                          packages: safeInt(pkgCtrl.text),
                          priceLocked: lockedPrice,
                        );
                        setState(() {
                          if (index != null) {
                            _items[index] = item;
                          } else {
                            _items.add(item);
                          }
                        });
                        Navigator.pop(ctx);
                      },
                      label: Text(editing == null
                          ? 'Thêm vào lô hàng'
                          : 'Cập nhật dòng hàng'),
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }

  Future<void> _save() async {
    if (!_formKey.currentState!.validate()) return;
    HapticFeedback.lightImpact();
    setState(() => _saving = true);
    try {
      final api = ref.read(apiClientProvider);
      final totalQty = _items.fold<double>(0, (s, i) => s + i.quantity);
      final totalGw = _items.fold<double>(0, (s, i) => s + i.grossWeight);
      final totalVal = _items.fold<double>(0, (s, i) => s + i.total);

      final payload = <String, dynamic>{
        'shipmentCode': _codeCtrl.text.trim(),
        'type': _type,
        'expectedDate': _expectedDate?.toUtc().toIso8601String(),
        'portOfLoading':
            _polCtrl.text.trim().isEmpty ? null : _polCtrl.text.trim(),
        'portOfDischarge':
            _podCtrl.text.trim().isEmpty ? null : _podCtrl.text.trim(),
        'deliveryTerm': _deliveryTerm,
        'currency': _currency,
        'requireCO': _requireCO,
        'notes':
            _notesCtrl.text.trim().isEmpty ? null : _notesCtrl.text.trim(),
        'supplierId': _type == 'Import' ? _supplierId : null,
        'customerId': _type == 'Export' ? _customerId : null,
        'totalQuantity': totalQty,
        'totalGrossWeight': totalGw,
        'totalValue': totalVal,
      };

      String id;
      if (_isEdit) {
        await api.put('/api/shipments/${widget.shipmentId}', data: payload);
        id = widget.shipmentId!;
      } else {
        final res = await api.post('/api/shipments', data: payload);
        final created = extractMap(res);
        id = safeStr(created['id']);
      }

      if (id.isNotEmpty) {
        await api.post('/api/shipments/$id/items', data: {
          'items': _items
              .where((i) => i.productId != null && i.productId!.isNotEmpty)
              .map((i) => {
                    'productId': i.productId,
                    'quantity': i.quantity,
                    'unitPrice': i.unitPrice,
                    'netWeight': i.quantity,
                    'grossWeight': i.grossWeight > 0 ? i.grossWeight : i.quantity,
                    'packages': i.packages,
                  })
              .toList(),
        });
      }

      if (!mounted) return;
      showXnkSnack(
        context,
        _isEdit
            ? 'Đã cập nhật lô hàng thành công'
            : 'Đã tạo lô hàng mới thành công',
        isSuccess: true,
      );
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      showXnkSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final totalQty = _items.fold<double>(0, (s, i) => s + i.quantity);
    final totalVal = _items.fold<double>(0, (s, i) => s + i.total);

    return Scaffold(
      backgroundColor: AppColors.canvas(context),
      appBar: AppBar(
        title: Text(_isEdit
            ? 'Sửa lô hàng'
            : (_type == 'Export'
                ? 'Tạo lô hàng Xuất khẩu'
                : 'Tạo lô hàng Nhập khẩu')),
      ),
      bottomNavigationBar: _loading
          ? null
          : Container(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
              decoration: BoxDecoration(
                color: AppColors.surface(context),
                border: Border(
                  top: BorderSide(color: AppColors.border(context), width: 0.9),
                ),
              ),
              child: SafeArea(
                top: false,
                child: Row(
                  children: [
                    Expanded(
                      child: Column(
                        mainAxisSize: MainAxisSize.min,
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            '${_items.length} dòng · ${fmtQty(totalQty)}',
                            style: AppTheme.mono(
                              size: 11.5,
                              color: AppColors.muted(context),
                            ),
                          ),
                          Text(
                            fmtMoney(totalVal, _currency),
                            style: AppTheme.mono(
                              size: 15.5,
                              weight: FontWeight.w700,
                              color: AppColors.primary(context),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 12),
                    FilledButton.icon(
                      onPressed: _saving ? null : _save,
                      icon: _saving
                          ? const SizedBox(
                              width: 15,
                              height: 15,
                              child: CircularProgressIndicator(
                                  strokeWidth: 2, color: Colors.white),
                            )
                          : const Icon(LucideIcons.check, size: 17),
                      label: Text(_isEdit ? 'Lưu thay đổi' : 'Lưu lô hàng'),
                    ),
                  ],
                ),
              ),
            ),
      body: _loading
          ? const XnkShimmerList(count: 3, itemHeight: 150)
          : Form(
              key: _formKey,
              child: ListView(
                padding: const EdgeInsets.fromLTRB(14, 14, 14, 28),
                children: [
                  // Section 1: Identity & Partner
                  XnkFormSection(
                    title: '1. Thông tin chung & Đối tác',
                    subtitle: 'Định danh lô hàng, loại hình và tiền tệ giao dịch',
                    icon: LucideIcons.fileText,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        if (!_isTypeLocked) ...[
                          XnkSegmentedControl<String>(
                            selected: _type,
                            onChanged: (v) => setState(() {
                              _type = v;
                              _deliveryTerm = v == 'Export' ? 'FOB' : 'CIF';
                            }),
                            items: const [
                              (
                                value: 'Import',
                                label: 'Nhập khẩu',
                                icon: LucideIcons.arrowDownLeft
                              ),
                              (
                                value: 'Export',
                                label: 'Xuất khẩu',
                                icon: LucideIcons.arrowUpRight
                              ),
                            ],
                          ),
                          const SizedBox(height: 14),
                        ],
                        const XnkFieldLabel('Mã lô hàng', required: true),
                        TextFormField(
                          controller: _codeCtrl,
                          style: AppTheme.mono(
                              size: 13.5, weight: FontWeight.w700),
                          decoration: const InputDecoration(
                            prefixIcon: Icon(LucideIcons.tag, size: 16),
                          ),
                          validator: (v) => (v == null || v.trim().isEmpty)
                              ? 'Vui lòng nhập mã lô'
                              : null,
                        ),
                        const SizedBox(height: 12),
                        Row(
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const XnkFieldLabel('Tiền tệ'),
                                  DropdownButtonFormField<String>(
                                    initialValue: _currency,
                                    items: const [
                                      DropdownMenuItem(
                                          value: 'USD', child: Text('USD')),
                                      DropdownMenuItem(
                                          value: 'VND', child: Text('VND')),
                                    ],
                                    onChanged: (v) =>
                                        setState(() => _currency = v ?? 'USD'),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 10),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  const XnkFieldLabel('Incoterms'),
                                  DropdownButtonFormField<String>(
                                    initialValue: [
                                      'CIF',
                                      'FOB',
                                      'CFR',
                                      'CNF',
                                      'EXW',
                                      'DDP'
                                    ].contains(_deliveryTerm)
                                        ? _deliveryTerm
                                        : 'CIF',
                                    items: const [
                                      'CIF',
                                      'FOB',
                                      'CFR',
                                      'CNF',
                                      'EXW',
                                      'DDP'
                                    ]
                                        .map((t) => DropdownMenuItem(
                                            value: t, child: Text(t)))
                                        .toList(),
                                    onChanged: (v) => setState(
                                        () => _deliveryTerm = v ?? 'CIF'),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                        const SizedBox(height: 12),
                        XnkFieldLabel(
                          _type == 'Import' ? 'Nhà cung cấp' : 'Khách hàng',
                          required: true,
                        ),
                        if (_type == 'Import')
                          DropdownButtonFormField<String>(
                            initialValue: _suppliers.any(
                                    (s) => safeStr(s['id']) == _supplierId)
                                ? _supplierId
                                : null,
                            isExpanded: true,
                            decoration: const InputDecoration(
                              hintText: 'Chọn nhà cung cấp',
                              prefixIcon: Icon(LucideIcons.factory, size: 16),
                            ),
                            items: _suppliers
                                .map((s) => DropdownMenuItem(
                                      value: safeStr(s['id']),
                                      child: Text(
                                        safeStr(s['companyName']),
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ))
                                .toList(),
                            onChanged: (v) => setState(() => _supplierId = v),
                          )
                        else
                          DropdownButtonFormField<String>(
                            initialValue: _customers.any(
                                    (c) => safeStr(c['id']) == _customerId)
                                ? _customerId
                                : null,
                            isExpanded: true,
                            decoration: const InputDecoration(
                              hintText: 'Chọn khách hàng xuất khẩu',
                              prefixIcon: Icon(LucideIcons.users, size: 16),
                            ),
                            items: _customers
                                .map((c) => DropdownMenuItem(
                                      value: safeStr(c['id']),
                                      child: Text(
                                        safeStr(c['companyName']),
                                        overflow: TextOverflow.ellipsis,
                                      ),
                                    ))
                                .toList(),
                            onChanged: _onCustomerChanged,
                          ),
                      ],
                    ),
                  ),

                  // Section 2: Maritime Route & ETA
                  XnkFormSection(
                    title: '2. Hành trình, Cảng & Lịch tàu',
                    subtitle: 'Cảng đi/đến, ngày dự kiến ETA và yêu cầu C/O',
                    icon: LucideIcons.anchor,
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        const XnkFieldLabel('Ngày ETA dự kiến'),
                        InkWell(
                          borderRadius: BorderRadius.circular(10),
                          onTap: () async {
                            final picked = await showDatePicker(
                              context: context,
                              initialDate: _expectedDate ?? DateTime.now(),
                              firstDate: DateTime(2020),
                              lastDate: DateTime(2035),
                            );
                            if (picked != null) {
                              setState(() => _expectedDate = picked);
                            }
                          },
                          child: InputDecorator(
                            decoration: const InputDecoration(
                              prefixIcon: Icon(LucideIcons.calendar, size: 16),
                              suffixIcon:
                                  Icon(LucideIcons.chevronDown, size: 16),
                            ),
                            child: Text(
                              _expectedDate == null
                                  ? 'Chọn ngày dự kiến cập cảng'
                                  : fmtDate(_expectedDate!.toIso8601String()),
                              style: _expectedDate == null
                                  ? TextStyle(
                                      fontSize: 13,
                                      color: AppColors.muted(context))
                                  : AppTheme.mono(size: 13),
                            ),
                          ),
                        ),
                        const SizedBox(height: 12),
                        const XnkFieldLabel('Cảng xếp hàng (POL)'),
                        TextFormField(
                          controller: _polCtrl,
                          decoration: const InputDecoration(
                            hintText: 'VD: SHANGHAI PORT / HO CHI MINH PORT',
                            prefixIcon: Icon(LucideIcons.mapPin, size: 16),
                          ),
                        ),
                        const SizedBox(height: 12),
                        const XnkFieldLabel('Cảng dỡ hàng (POD)'),
                        TextFormField(
                          controller: _podCtrl,
                          decoration: const InputDecoration(
                            hintText: 'Tự động điền theo khách hàng xuất khẩu',
                            prefixIcon: Icon(LucideIcons.compass, size: 16),
                          ),
                        ),
                        const SizedBox(height: 8),
                        SwitchListTile.adaptive(
                          contentPadding: EdgeInsets.zero,
                          title: const Text(
                            'Yêu cầu Chứng nhận xuất xứ (C/O)',
                            style: TextStyle(
                                fontSize: 13.2, fontWeight: FontWeight.w600),
                          ),
                          value: _requireCO,
                          onChanged: (v) => setState(() => _requireCO = v),
                        ),
                        const SizedBox(height: 4),
                        const XnkFieldLabel('Ghi chú lô hàng'),
                        TextFormField(
                          controller: _notesCtrl,
                          maxLines: 2,
                          decoration: const InputDecoration(
                            hintText: 'Ghi chú chứng từ, vận chuyển...',
                          ),
                        ),
                      ],
                    ),
                  ),

                  // Section 3: Yarn Items
                  XnkFormSection(
                    title: '3. Mặt hàng sợi (${_items.length})',
                    subtitle: 'Quy cách, sản lượng và đơn giá theo kg',
                    icon: LucideIcons.package,
                    trailing: FilledButton.tonalIcon(
                      style: FilledButton.styleFrom(
                        minimumSize: const Size(0, 34),
                        padding: const EdgeInsets.symmetric(
                            horizontal: 10, vertical: 6),
                        textStyle: const TextStyle(
                            fontSize: 12, fontWeight: FontWeight.w700),
                      ),
                      onPressed: () => _openAddItemSheet(),
                      icon: const Icon(LucideIcons.plus, size: 14),
                      label: const Text('Thêm sợi'),
                    ),
                    child: _items.isEmpty
                        ? const EmptyPlaceholder(
                            icon: LucideIcons.package,
                            title: 'Chưa có mặt hàng trong lô',
                            subtitle:
                                'Bấm "Thêm sợi" để chọn từ danh mục & tự áp đơn giá.',
                          )
                        : Column(
                            children: _items.asMap().entries.map((entry) {
                              final i = entry.key;
                              final it = entry.value;
                              return XnkCard(
                                margin: EdgeInsets.only(
                                    bottom: i == _items.length - 1 ? 0 : 10),
                                color: AppColors.subtle(context),
                                onTap: () =>
                                    _openAddItemSheet(editing: it, index: i),
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Row(
                                      children: [
                                        Expanded(
                                          child: Wrap(
                                            spacing: 6,
                                            runSpacing: 4,
                                            children: [
                                              MonoTag(it.sku.isEmpty
                                                  ? 'SP #${i + 1}'
                                                  : it.sku),
                                            ],
                                          ),
                                        ),
                                        const SizedBox(width: 8),
                                        Text(
                                          fmtMoney(it.total, _currency),
                                          style: AppTheme.mono(
                                            size: 13.5,
                                            weight: FontWeight.w700,
                                            color: AppColors.teal(context),
                                          ),
                                        ),
                                        IconButton(
                                          icon: Icon(LucideIcons.trash2,
                                              size: 16.5,
                                              color: AppColors.danger(context)),
                                          visualDensity: VisualDensity.compact,
                                          constraints: const BoxConstraints(
                                              minWidth: 32, minHeight: 32),
                                          padding: EdgeInsets.zero,
                                          onPressed: () => setState(
                                              () => _items.removeAt(i)),
                                        ),
                                      ],
                                    ),
                                    const SizedBox(height: 6),
                                    Text(
                                      it.productName,
                                      style: const TextStyle(
                                          fontSize: 13,
                                          fontWeight: FontWeight.w600),
                                    ),
                                    const SizedBox(height: 4),
                                    Text(
                                      'NW: ${fmtQty(it.quantity)} · Giá: ${fmtMoney(it.unitPrice, _currency, 3)}/kg · ${it.packages} kiện',
                                      style: AppTheme.mono(
                                        size: 11.5,
                                        color: AppColors.muted(context),
                                      ),
                                    ),
                                  ],
                                ),
                              );
                            }).toList(),
                          ),
                  ),
                ],
              ),
            ),
    );
  }
}
