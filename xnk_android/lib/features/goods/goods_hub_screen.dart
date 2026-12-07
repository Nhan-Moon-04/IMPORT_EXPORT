import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/widgets/common_widgets.dart';
import '../shipments/shipment_detail_screen.dart';
import 'hs_codes_data.dart';

class GoodsHubScreen extends ConsumerStatefulWidget {
  const GoodsHubScreen({super.key});

  @override
  ConsumerState<GoodsHubScreen> createState() => _GoodsHubScreenState();
}

class _GoodsHubScreenState extends ConsumerState<GoodsHubScreen> {
  // 0: Sản phẩm sợi, 1: Giá Mua Vào, 2: Giá Bán Ra, 3: Tổng hợp Mua/Bán, 4: Lịch sử XNK, 5: HS Code
  int _tab = 0;
  int _summaryMode = 0; // 0: Ma trận, 1: Theo NCC, 2: Theo KH
  String _hsGroup = 'ALL';
  final _searchCtrl = TextEditingController();

  bool _loading = true;
  String? _error;

  List<Map<String, dynamic>> _products = [];
  List<Map<String, dynamic>> _purchasePrices = [];
  List<Map<String, dynamic>> _salePrices = [];
  List<Map<String, dynamic>> _suppliers = [];
  List<Map<String, dynamic>> _customers = [];
  Map<String, dynamic> _historyData = {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _searchCtrl.dispose();
    super.dispose();
  }

  Future<void> _load({bool force = false}) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = ref.read(apiClientProvider);
      final res = await Future.wait([
        api.get('/api/products', query: {'pageSize': 500}, forceRefresh: force),
        api.get('/api/purchase-prices', forceRefresh: force),
        api.get('/api/sale-prices', forceRefresh: force),
        api.get('/api/suppliers', query: {'pageSize': 300}, forceRefresh: force),
        api.get('/api/customers', query: {'pageSize': 300}, forceRefresh: force),
        api.get('/api/products/history', forceRefresh: force),
      ]);
      if (!mounted) return;
      setState(() {
        _products = extractList(res[0]);
        _purchasePrices = extractList(res[1]);
        _salePrices = extractList(res[2]);
        _suppliers = extractList(res[3]);
        _customers = extractList(res[4]);
        _historyData = extractMap(res[5]);
        _loading = false;
      });
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  // ─── CRUD: Product ──────────────────────────────────────────────────────────
  Future<void> _openProductForm({Map<String, dynamic>? existing}) async {
    final isEdit = existing != null;
    final spec = existing?['specification'] is Map
        ? Map<String, dynamic>.from(existing!['specification'])
        : <String, dynamic>{};

    final skuCtrl = TextEditingController(text: safeStr(existing?['sku']));
    final nameCtrl = TextEditingController(text: safeStr(existing?['name']));
    final hsCtrl = TextEditingController(text: safeStr(existing?['hsCode']));
    final originCtrl = TextEditingController(text: safeStr(existing?['countryOfOrigin'], 'Trung Quốc'));
    final yarnTypeCtrl = TextEditingController(text: safeStr(spec['yarnType'], 'FDY'));
    final denierCtrl = TextEditingController(text: safeStr(spec['denierCount']));
    final filCtrl = TextEditingController(
      text: spec['filamentCount'] != null ? spec['filamentCount'].toString() : '',
    );
    final colorCtrl = TextEditingController(text: safeStr(spec['color']));
    final lusterCtrl = TextEditingController(text: safeStr(spec['sDorTBR'], safeStr(spec['sdorTBR'])));
    final noteCtrl = TextEditingController(text: safeStr(existing?['notes']));

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => Padding(
        padding: EdgeInsets.fromLTRB(
          18,
          0,
          18,
          MediaQuery.of(ctx).viewInsets.bottom + 24,
        ),
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              XnkSheetHeader(
                icon: LucideIcons.package,
                title: isEdit ? 'Sửa sản phẩm sợi' : 'Thêm sản phẩm sợi mới',
                subtitle: 'Định danh SKU, quy cách Denier/Filament và mã HS.',
              ),
              TextField(
                controller: skuCtrl,
                style: AppTheme.mono(size: 13),
                decoration: const InputDecoration(labelText: 'Mã SKU *'),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: nameCtrl,
                maxLines: 2,
                decoration: const InputDecoration(labelText: 'Tên sản phẩm sợi *'),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: hsCtrl,
                      style: AppTheme.mono(size: 13),
                      decoration: const InputDecoration(labelText: 'Mã HS Code'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: originCtrl,
                      decoration: const InputDecoration(labelText: 'Xuất xứ'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: yarnTypeCtrl,
                      decoration: const InputDecoration(labelText: 'Loại sợi (DTY/FDY/POY)'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: denierCtrl,
                      decoration: const InputDecoration(labelText: 'Denier (VD: 100D)'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: filCtrl,
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Filament'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: colorCtrl,
                      decoration: const InputDecoration(labelText: 'Màu sắc'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: lusterCtrl,
                      decoration: const InputDecoration(labelText: 'Độ bóng (SD/TBR/RW)'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              // WeightPerUnit locked per business rule
              const TextField(
                readOnly: true,
                enabled: false,
                decoration: InputDecoration(
                  labelText: 'Trọng lượng mỗi cuộn/cone (kg) — Tạm khóa',
                  hintText: 'Tùy biến theo từng lô / từng thùng',
                  suffixIcon: Icon(Icons.lock_outline_rounded, size: 16),
                ),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: noteCtrl,
                decoration: const InputDecoration(labelText: 'Ghi chú'),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: () async {
                    if (skuCtrl.text.trim().isEmpty || nameCtrl.text.trim().isEmpty) {
                      showXnkSnack(context, 'Vui lòng nhập Mã SKU và Tên sản phẩm', isError: true);
                      return;
                    }
                    final payload = {
                      'sku': skuCtrl.text.trim(),
                      'name': nameCtrl.text.trim(),
                      'hsCode': hsCtrl.text.trim(),
                      'countryOfOrigin': originCtrl.text.trim(),
                      'unit': 'kg',
                      'notes': noteCtrl.text.trim(),
                      'specification': {
                        'yarnType': yarnTypeCtrl.text.trim(),
                        'denierCount': denierCtrl.text.trim(),
                        'filamentCount': int.tryParse(filCtrl.text.trim()),
                        'color': colorCtrl.text.trim(),
                        'sDorTBR': lusterCtrl.text.trim(),
                      },
                    };
                    try {
                      final api = ref.read(apiClientProvider);
                      if (isEdit) {
                        await api.put('/api/products/${existing['id']}', data: payload);
                      } else {
                        await api.post('/api/products', data: payload);
                      }
                      if (ctx.mounted) Navigator.pop(ctx);
                      if (mounted) {
                        showXnkSnack(context, isEdit ? 'Đã cập nhật sản phẩm' : 'Đã thêm sản phẩm',
                            isSuccess: true);
                        _load();
                      }
                    } catch (e) {
                      if (mounted) showXnkSnack(context, e.toString(), isError: true);
                    }
                  },
                  child: Text(isEdit ? 'Lưu thay đổi' : 'Tạo sản phẩm'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  // ─── CRUD: Purchase Price ───────────────────────────────────────────────────
  Future<void> _openPurchasePriceForm({Map<String, dynamic>? adjusting}) async {
    final isAdj = adjusting != null;
    String? productId = adjusting?['productId']?.toString();
    String? supplierId = adjusting?['supplierId']?.toString();
    String currency = safeStr(adjusting?['currency'], 'USD');
    final priceCtrl = TextEditingController(
      text: isAdj ? safeNum(adjusting['unitPrice']).toString() : '',
    );
    final noteCtrl = TextEditingController(text: safeStr(adjusting?['notes']));

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => Padding(
          padding: EdgeInsets.fromLTRB(
            18,
            0,
            18,
            MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                XnkSheetHeader(
                  icon: LucideIcons.wallet,
                  title: isAdj
                      ? 'Điều chỉnh giá mua · ${safeStr(adjusting['productSku'])}'
                      : 'Thêm giá mua vào mới',
                  subtitle: 'Lưu lịch sử biến động đơn giá theo nhà cung cấp.',
                ),
                DropdownButtonFormField<String>(
                  initialValue: _products.any((p) => safeStr(p['id']) == productId) ? productId : null,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Sản phẩm sợi *'),
                  items: _products
                      .map((p) => DropdownMenuItem(
                            value: safeStr(p['id']),
                            child: Text('${safeStr(p['sku'])} — ${safeStr(p['name'])}',
                                overflow: TextOverflow.ellipsis),
                          ))
                      .toList(),
                  onChanged: isAdj ? null : (v) => setModal(() => productId = v),
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: _suppliers.any((s) => safeStr(s['id']) == supplierId) ? supplierId : null,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Nhà cung cấp *'),
                  items: _suppliers
                      .map((s) => DropdownMenuItem(
                            value: safeStr(s['id']),
                            child: Text(
                              '${safeStr(s['companyName'])} (${fmtCountry(s['country']?.toString())})',
                              overflow: TextOverflow.ellipsis,
                            ),
                          ))
                      .toList(),
                  onChanged: isAdj ? null : (v) => setModal(() => supplierId = v),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: currency,
                        decoration: InputDecoration(
                          labelText: isAdj ? 'Tiền tệ (Khóa)' : 'Tiền tệ',
                        ),
                        items: const [
                          DropdownMenuItem(value: 'USD', child: Text('USD')),
                          DropdownMenuItem(value: 'VND', child: Text('VND')),
                        ],
                        onChanged: isAdj ? null : (v) => setModal(() => currency = v ?? 'USD'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: priceCtrl,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        style: AppTheme.mono(size: 13.5),
                        decoration: InputDecoration(labelText: 'Đơn giá ($currency/kg) *'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: noteCtrl,
                  decoration: const InputDecoration(labelText: 'Ghi chú / Lý do điều chỉnh'),
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: () async {
                      if (productId == null || safeNum(priceCtrl.text) <= 0) {
                        showXnkSnack(context, 'Vui lòng chọn sản phẩm và nhập đơn giá > 0',
                            isError: true);
                        return;
                      }
                      try {
                        await ref.read(apiClientProvider).post('/api/purchase-prices', data: {
                          'productId': productId,
                          'supplierId': supplierId,
                          'currency': currency,
                          'unitPrice': safeNum(priceCtrl.text),
                          'notes': noteCtrl.text.trim(),
                          'isPriceAdjustment': isAdj,
                        });
                        if (ctx.mounted) Navigator.pop(ctx);
                        if (mounted) {
                          showXnkSnack(context, 'Đã lưu giá mua vào', isSuccess: true);
                          _load();
                        }
                      } catch (e) {
                        if (mounted) showXnkSnack(context, e.toString(), isError: true);
                      }
                    },
                    child: Text(isAdj ? 'Lưu điều chỉnh giá' : 'Lưu giá mua vào'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  // ─── CRUD: Sale Price ───────────────────────────────────────────────────────
  Future<void> _openSalePriceForm({Map<String, dynamic>? adjusting}) async {
    final isAdj = adjusting != null;
    String? ppId = adjusting?['purchasePriceId']?.toString();
    String? customerId = adjusting?['customerId']?.toString();
    String custType = safeStr(adjusting?['customerType'], 'ForeignBuyer');
    String currency = safeStr(adjusting?['currency'], 'USD');
    final outSkuCtrl = TextEditingController(text: safeStr(adjusting?['outputSku']));
    final outNameCtrl = TextEditingController(text: safeStr(adjusting?['outputProductName']));
    final priceCtrl = TextEditingController(
      text: isAdj ? safeNum(adjusting['unitPrice']).toString() : '',
    );
    final noteCtrl = TextEditingController(text: safeStr(adjusting?['notes']));

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) => Padding(
          padding: EdgeInsets.fromLTRB(
            18,
            0,
            18,
            MediaQuery.of(ctx).viewInsets.bottom + 24,
          ),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                XnkSheetHeader(
                  icon: LucideIcons.tag,
                  title: isAdj
                      ? 'Điều chỉnh giá bán · ${safeStr(adjusting['outputSku'])}'
                      : 'Thiết lập giá bán ra mới',
                  subtitle: 'Ánh xạ mã sợi xuất bán theo từng khách hàng.',
                ),
                DropdownButtonFormField<String>(
                  initialValue: _purchasePrices.any((p) => safeStr(p['id']) == ppId) ? ppId : null,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Nguồn giá mua vào *'),
                  items: _purchasePrices
                      .map((p) => DropdownMenuItem(
                            value: safeStr(p['id']),
                            child: Text(
                              '${safeStr(p['productSku'])} (${fmtMoney(p['unitPrice'], safeStr(p['currency'], 'USD'))}) · ${safeStr(p['supplierName'])}',
                              overflow: TextOverflow.ellipsis,
                            ),
                          ))
                      .toList(),
                  onChanged: isAdj
                      ? null
                      : (v) {
                          setModal(() {
                            ppId = v;
                            final found = _purchasePrices.firstWhere(
                              (p) => safeStr(p['id']) == v,
                              orElse: () => {},
                            );
                            if (outNameCtrl.text.isEmpty && found.isNotEmpty) {
                              outNameCtrl.text = safeStr(found['productName']);
                            }
                          });
                        },
                ),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: _customers.any((c) => safeStr(c['id']) == customerId) ? customerId : null,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Khách hàng đầu ra *'),
                  items: _customers
                      .map((c) => DropdownMenuItem(
                            value: safeStr(c['id']),
                            child: Text(safeStr(c['companyName']), overflow: TextOverflow.ellipsis),
                          ))
                      .toList(),
                  onChanged: isAdj ? null : (v) => setModal(() => customerId = v),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: outSkuCtrl,
                        style: AppTheme.mono(size: 13),
                        decoration: const InputDecoration(labelText: 'Mã SP bán ra *'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: ['ParentCompany', 'ForeignBuyer', 'Domestic'].contains(custType)
                            ? custType
                            : 'ForeignBuyer',
                        decoration: const InputDecoration(labelText: 'Phân loại KH'),
                        items: const [
                          DropdownMenuItem(value: 'ForeignBuyer', child: Text('Khách ngoại')),
                          DropdownMenuItem(value: 'ParentCompany', child: Text('Công ty Mẹ')),
                          DropdownMenuItem(value: 'Domestic', child: Text('Nội địa')),
                        ],
                        onChanged: (v) => setModal(() => custType = v ?? 'ForeignBuyer'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: outNameCtrl,
                  decoration: const InputDecoration(labelText: 'Tên mặt hàng xuất bán'),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<String>(
                        initialValue: currency,
                        decoration: InputDecoration(
                          labelText: isAdj ? 'Tiền tệ (Khóa)' : 'Tiền tệ',
                        ),
                        items: const [
                          DropdownMenuItem(value: 'USD', child: Text('USD')),
                          DropdownMenuItem(value: 'VND', child: Text('VND')),
                        ],
                        onChanged: isAdj ? null : (v) => setModal(() => currency = v ?? 'USD'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: priceCtrl,
                        keyboardType: const TextInputType.numberWithOptions(decimal: true),
                        style: AppTheme.mono(size: 13.5),
                        decoration: InputDecoration(labelText: 'Giá bán ($currency/kg) *'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: noteCtrl,
                  decoration: const InputDecoration(labelText: 'Ghi chú'),
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: () async {
                      if (ppId == null || outSkuCtrl.text.trim().isEmpty || safeNum(priceCtrl.text) <= 0) {
                        showXnkSnack(context, 'Vui lòng điền đủ nguồn giá, mã bán và đơn giá > 0',
                            isError: true);
                        return;
                      }
                      final cus = _customers.firstWhere(
                        (c) => safeStr(c['id']) == customerId,
                        orElse: () => {},
                      );
                      try {
                        await ref.read(apiClientProvider).post('/api/sale-prices', data: {
                          'purchasePriceId': ppId,
                          'outputSku': outSkuCtrl.text.trim(),
                          'outputProductName': outNameCtrl.text.trim(),
                          'customerId': customerId,
                          'customerName': safeStr(cus['companyName']),
                          'customerType': custType,
                          'destinationCountry': safeStr(cus['country']),
                          'currency': currency,
                          'unitPrice': safeNum(priceCtrl.text),
                          'notes': noteCtrl.text.trim(),
                          'isPriceAdjustment': isAdj,
                        });
                        if (ctx.mounted) Navigator.pop(ctx);
                        if (mounted) {
                          showXnkSnack(context, 'Đã lưu giá bán ra', isSuccess: true);
                          _load();
                        }
                      } catch (e) {
                        if (mounted) showXnkSnack(context, e.toString(), isError: true);
                      }
                    },
                    child: Text(isAdj ? 'Lưu điều chỉnh giá bán' : 'Lưu giá bán ra'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _openHsTaxCalculator(HsCodeEntry hs) async {
    final valCtrl = TextEditingController(text: '20000');
    bool hasCo = true;
    final cbpgCtrl = TextEditingController(text: hs.cbpg ? '20.5' : '0');

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) {
          final cif = safeNum(valCtrl.text);
          final impRate = hasCo ? hs.prefTax : hs.mfnTax;
          final cbpgRate = hs.cbpg ? safeNum(cbpgCtrl.text) : 0.0;
          final impTax = cif * (impRate / 100);
          final cbpgTax = cif * (cbpgRate / 100);
          final vatTax = (cif + impTax + cbpgTax) * (hs.vat / 100);
          final totalTax = impTax + cbpgTax + vatTax;

          return Padding(
            padding: EdgeInsets.fromLTRB(
              18,
              0,
              18,
              MediaQuery.of(ctx).viewInsets.bottom + 24,
            ),
            child: SingleChildScrollView(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  XnkSheetHeader(
                    icon: LucideIcons.calculator,
                    title: 'Tính thuế nhập khẩu · HS ${hs.code}',
                    subtitle: '${hs.group} · ${hs.coForms}',
                  ),
                  Text(hs.description,
                      style: const TextStyle(fontSize: 13.3, fontWeight: FontWeight.w600, height: 1.4)),
                  const SizedBox(height: 6),
                  Text(hs.notes, style: TextStyle(fontSize: 12, color: AppColors.muted(ctx))),
                  const Divider(height: 20),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: valCtrl,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          style: AppTheme.mono(size: 13.5),
                          decoration: const InputDecoration(labelText: 'Trị giá CIF (USD)'),
                          onChanged: (_) => setModal(() {}),
                        ),
                      ),
                      if (hs.cbpg) ...[
                        const SizedBox(width: 10),
                        Expanded(
                          child: TextField(
                            controller: cbpgCtrl,
                            keyboardType: const TextInputType.numberWithOptions(decimal: true),
                            style: AppTheme.mono(size: 13.5),
                            decoration: const InputDecoration(labelText: 'Thuế CBPG (%)'),
                            onChanged: (_) => setModal(() {}),
                          ),
                        ),
                      ],
                    ],
                  ),
                  SwitchListTile.adaptive(
                    contentPadding: EdgeInsets.zero,
                    title: Text('Có C/O ưu đãi (${hs.coForms})',
                        style: const TextStyle(fontSize: 13)),
                    value: hasCo,
                    onChanged: (v) => setModal(() => hasCo = v),
                  ),
                  XnkCard(
                    color: AppColors.subtle(ctx),
                    child: Column(
                      children: [
                        KeyValueRow(
                          label: 'Thuế NK (${impRate.toStringAsFixed(1)}%)',
                          value: fmtMoney(impTax, 'USD'),
                          mono: true,
                        ),
                        if (hs.cbpg)
                          KeyValueRow(
                            label: 'Thuế CBPG (${cbpgRate.toStringAsFixed(2)}%)',
                            value: fmtMoney(cbpgTax, 'USD'),
                            mono: true,
                            valueColor: AppColors.crimson,
                          ),
                        KeyValueRow(
                          label: 'Thuế VAT (${hs.vat.toStringAsFixed(0)}%)',
                          value: fmtMoney(vatTax, 'USD'),
                          mono: true,
                        ),
                        const Divider(),
                        KeyValueRow(
                          label: 'Tổng thuế dự kiến',
                          value: fmtMoney(totalTax, 'USD'),
                          mono: true,
                          valueColor: AppColors.primary(ctx),
                        ),
                      ],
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

  @override
  Widget build(BuildContext context) {
    final showFab = _tab == 0 || _tab == 1 || _tab == 2;
    return Scaffold(
      backgroundColor: AppColors.canvas(context),
      floatingActionButton: showFab
          ? CompactFab(
              onPressed: () {
                if (_tab == 0) _openProductForm();
                if (_tab == 1) _openPurchasePriceForm();
                if (_tab == 2) _openSalePriceForm();
              },
              icon: LucideIcons.plus,
              label: _tab == 0
                  ? 'Thêm sợi'
                  : _tab == 1
                      ? 'Giá mua'
                      : 'Giá bán',
            )
          : null,
      body: Column(
        children: [
          Container(
            color: AppColors.surface(context),
            child: Column(
              children: [
                UnderlineTabStrip(
                  labels: [
                    'Sản phẩm (${_products.length})',
                    'Giá Mua (${_purchasePrices.length})',
                    'Giá Bán (${_salePrices.length})',
                    'Tổng hợp',
                    'Lịch sử XNK',
                    'HS Code',
                  ],
                  selectedIndex: _tab,
                  onChanged: (i) => setState(() => _tab = i),
                ),
                Divider(height: 1, color: AppColors.border(context)),
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
                  child: Column(
                    children: [
                      SearchFilterBar(
                        controller: _searchCtrl,
                        hint: 'Tìm mã SKU, tên sợi, đối tác, HS Code...',
                        onChanged: (_) => setState(() {}),
                      ),
                      if (_tab == 3) ...[
                        const SizedBox(height: 9),
                        XnkSegmentedControl<int>(
                          compact: true,
                          selected: _summaryMode,
                          onChanged: (v) => setState(() => _summaryMode = v),
                          items: const [
                            (value: 0, label: 'Ma trận', icon: LucideIcons.layoutDashboard),
                            (value: 1, label: 'Theo NCC', icon: LucideIcons.factory),
                            (value: 2, label: 'Theo KH', icon: LucideIcons.users),
                          ],
                        ),
                      ],
                      if (_tab == 5) ...[
                        const SizedBox(height: 8),
                        SizedBox(
                          height: 30,
                          child: ListView(
                            scrollDirection: Axis.horizontal,
                            children: ['ALL', 'DTY', 'POY', 'FDY', 'OTHER'].map((g) {
                              return Padding(
                                padding: const EdgeInsets.only(right: 6),
                                child: _miniFilter(
                                  0,
                                  g == 'ALL' ? 'Tất cả' : g == 'OTHER' ? 'Khác' : g,
                                  _hsGroup == g,
                                  () => setState(() => _hsGroup = g),
                                ),
                              );
                            }).toList(),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ],
            ),
          ),
          Divider(height: 1, color: AppColors.border(context)),
          Expanded(
            child: _loading
                ? const XnkShimmerList(count: 5, itemHeight: 104)
                : _error != null
                    ? ErrorRetryView(message: _error!, onRetry: _load)
                    : _buildActiveTab(),
          ),
        ],
      ),
    );
  }

  Widget _miniFilter(int _, String label, bool active, VoidCallback onTap) {
    return GestureDetector(
      onTap: () {
        HapticFeedback.selectionClick();
        onTap();
      },
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 160),
        alignment: Alignment.center,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        decoration: BoxDecoration(
          color: active
              ? AppColors.primaryButton(context)
              : AppColors.subtle(context),
          borderRadius: BorderRadius.circular(8),
          border: Border.all(
            color: active
                ? AppColors.primaryButton(context)
                : AppColors.border(context),
            width: 0.8,
          ),
        ),
        child: Text(
          label,
          style: TextStyle(
            fontSize: 12,
            fontWeight: active ? FontWeight.w700 : FontWeight.w500,
            color: active ? Colors.white : AppColors.textSub(context),
          ),
        ),
      ),
    );
  }

  Widget _buildActiveTab() {
    switch (_tab) {
      case 0:
        return _buildProductsList();
      case 1:
        return _buildPurchasePricesList();
      case 2:
        return _buildSalePricesList();
      case 3:
        return _buildPricingSummary();
      case 4:
        return _buildHistoryView();
      default:
        return _buildHsCodesList();
    }
  }

  Widget _buildProductsList() {
    final kw = _searchCtrl.text.trim().toLowerCase();
    final list = _products.where((p) {
      if (kw.isEmpty) return true;
      final hay = '${p['sku']} ${p['name']} ${p['hsCode']} ${p['countryOfOrigin']}'.toLowerCase();
      return hay.contains(kw);
    }).toList();

    if (list.isEmpty) {
      return const EmptyPlaceholder(
        icon: LucideIcons.package,
        title: 'Không có sản phẩm sợi phù hợp',
      );
    }

    return RefreshIndicator(
      onRefresh: () => _load(force: true),
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 88),
        itemCount: list.length,
        itemBuilder: (_, i) {
          final p = list[i];
          final spec = p['specification'] is Map ? p['specification'] as Map : {};
          final metaParts = <String>[
            if (safeStr(p['countryOfOrigin']).isNotEmpty)
              fmtCountry(p['countryOfOrigin']?.toString()),
            if (safeStr(spec['yarnType']).isNotEmpty) safeStr(spec['yarnType']),
            if (safeStr(spec['denierCount']).isNotEmpty)
              '${safeStr(spec['denierCount'])}${spec['filamentCount'] != null ? '/${spec['filamentCount']}F' : ''}',
            if (safeStr(spec['color']).isNotEmpty) safeStr(spec['color']),
            if (safeStr(p['hsCode']).isNotEmpty) 'HS ${safeStr(p['hsCode'])}',
          ];
          return XnkCard(
            margin: const EdgeInsets.only(bottom: 10),
            onTap: () => _openProductForm(existing: p),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          MonoTag(safeStr(p['sku'])),
                        ],
                      ),
                    ),
                    const SizedBox(width: 4),
                    InkWell(
                      borderRadius: BorderRadius.circular(8),
                      onTap: () async {
                        final ok = await showXnkConfirm(
                          context,
                          title: 'Xóa sản phẩm ${safeStr(p['sku'])}',
                          message: 'Bạn có chắc muốn xóa mã sợi này?',
                          isDanger: true,
                        );
                        if (!ok) return;
                        try {
                          await ref.read(apiClientProvider).delete('/api/products/${p['id']}');
                          _load();
                        } catch (e) {
                          if (mounted) showXnkSnack(context, e.toString(), isError: true);
                        }
                      },
                      child: Padding(
                        padding: const EdgeInsets.all(4),
                        child: Icon(LucideIcons.trash2,
                            size: 16.5, color: AppColors.muted(context)),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 7),
                Text(
                  safeStr(p['name']),
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                    color: AppColors.text(context),
                    height: 1.4,
                  ),
                ),
                if (metaParts.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  Text(
                    metaParts.join(' · '),
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w500,
                      color: AppColors.muted(context),
                    ),
                  ),
                ],
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildPurchasePricesList() {
    final kw = _searchCtrl.text.trim().toLowerCase();
    final list = _purchasePrices.where((p) {
      if (kw.isEmpty) return true;
      final hay = '${p['productSku']} ${p['productName']} ${p['supplierName']}'.toLowerCase();
      return hay.contains(kw);
    }).toList();

    if (list.isEmpty) {
      return const EmptyPlaceholder(
        icon: LucideIcons.wallet,
        title: 'Chưa có bảng giá mua vào',
      );
    }

    return RefreshIndicator(
      onRefresh: () => _load(force: true),
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 88),
        itemCount: list.length,
        itemBuilder: (_, i) {
          final p = list[i];
          final curr = safeStr(p['currency'], 'USD');
          return XnkCard(
            margin: const EdgeInsets.only(bottom: 10),
            onTap: () => _openPurchasePriceForm(adjusting: p),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          MonoTag(safeStr(p['productSku'])),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      '${fmtMoney(p['unitPrice'], curr, 2)}/kg',
                      style: AppTheme.mono(
                        size: 14,
                        weight: FontWeight.w700,
                        color: AppColors.primary(context),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 7),
                Text(
                  safeStr(p['productName']),
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                    color: AppColors.text(context),
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 6),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        '${safeStr(p['supplierName'], 'Chưa gán NCC')} · ${fmtCountry(p['countryOfOrigin']?.toString())}',
                        style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
                      ),
                    ),
                    const SizedBox(width: 6),
                    Text(
                      fmtDate(p['effectiveDate']),
                      style: AppTheme.mono(size: 11, color: AppColors.muted(context)),
                    ),
                  ],
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  Widget _buildSalePricesList() {
    final kw = _searchCtrl.text.trim().toLowerCase();
    final list = _salePrices.where((s) {
      if (kw.isEmpty) return true;
      final hay =
          '${s['outputSku']} ${s['outputProductName']} ${s['inputProductSku']} ${s['customerName']} ${s['inputSupplierName']}'
              .toLowerCase();
      return hay.contains(kw);
    }).toList();

    if (list.isEmpty) {
      return const EmptyPlaceholder(
        icon: LucideIcons.tag,
        title: 'Chưa có bảng giá bán ra',
      );
    }

    return RefreshIndicator(
      onRefresh: () => _load(force: true),
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 88),
        itemCount: list.length,
        itemBuilder: (_, i) {
          final s = list[i];
          final sCurr = safeStr(s['currency'], 'USD');
          final bCurr = safeStr(s['inputCurrency'], 'USD');
          return XnkCard(
            margin: const EdgeInsets.only(bottom: 10),
            onTap: () => _openSalePriceForm(adjusting: s),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Expanded(
                      child: Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          MonoTag(
                            safeStr(s['outputSku']),
                            color: AppColors.emerald,
                            bgColor: AppColors.emeraldBg(context),
                          ),
                          Text(
                            '← ${safeStr(s['inputProductSku'])}',
                            style: AppTheme.mono(size: 11, color: AppColors.muted(context)),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      '${fmtMoney(s['unitPrice'], sCurr, 2)}/kg',
                      style: AppTheme.mono(
                        size: 14,
                        weight: FontWeight.w700,
                        color: AppColors.emerald,
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 7),
                Text(
                  safeStr(s['outputProductName'], safeStr(s['inputProductName'])),
                  style: TextStyle(
                    fontSize: 13,
                    fontWeight: FontWeight.w500,
                    color: AppColors.text(context),
                    height: 1.4,
                  ),
                ),
                const SizedBox(height: 5),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        safeStr(s['customerName'], 'Khách chung'),
                        style: TextStyle(
                            fontSize: 12.5,
                            fontWeight: FontWeight.w600,
                            color: AppColors.textSub(context)),
                      ),
                    ),
                    Text(
                      'Mua: ${fmtMoney(s['inputUnitPrice'], bCurr, 2)}',
                      style: AppTheme.mono(size: 11.5, color: AppColors.muted(context)),
                    ),
                  ],
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  /// Native Currency Pricing Summary — USD stays USD, VND stays VND (ZERO FX conversion!)
  Widget _buildPricingSummary() {
    final kw = _searchCtrl.text.trim().toLowerCase();
    final mappedPpIds = _salePrices.map((s) => safeStr(s['purchasePriceId']).toLowerCase()).toSet();

    final rows = <Map<String, dynamic>>[
      ..._salePrices.map((s) {
        final bCurr = safeStr(s['inputCurrency'], 'USD').toUpperCase();
        final sCurr = safeStr(s['currency'], 'USD').toUpperCase();
        final bVal = safeNum(s['inputUnitPrice']);
        final sVal = safeNum(s['unitPrice']);
        final sameCurr = bCurr == sCurr;
        final diff = sameCurr ? (sVal - bVal) : null;
        final pct = (sameCurr && bVal > 0) ? ((sVal - bVal) / bVal) * 100 : null;
        return {
          'mapped': true,
          'supplierName': safeStr(s['inputSupplierName'], 'Chưa gán NCC'),
          'inputSku': safeStr(s['inputProductSku']),
          'inputName': safeStr(s['inputProductName']),
          'buyPrice': bVal,
          'buyCurrency': bCurr,
          'customerName': safeStr(s['customerName'], 'Khách chung'),
          'outputSku': safeStr(s['outputSku']),
          'outputName': safeStr(s['outputProductName'], safeStr(s['outputSku'])),
          'sellPrice': sVal,
          'sellCurrency': sCurr,
          'sameCurrency': sameCurr,
          'diff': diff,
          'pct': pct,
        };
      }),
      ..._purchasePrices
          .where((p) => !mappedPpIds.contains(safeStr(p['id']).toLowerCase()))
          .map((p) => {
                'mapped': false,
                'supplierName': safeStr(p['supplierName'], 'Chưa gán NCC'),
                'inputSku': safeStr(p['productSku']),
                'inputName': safeStr(p['productName']),
                'buyPrice': safeNum(p['unitPrice']),
                'buyCurrency': safeStr(p['currency'], 'USD').toUpperCase(),
                'customerName': '',
                'outputSku': '',
                'outputName': '',
                'sellPrice': null,
                'sellCurrency': '',
                'sameCurrency': true,
                'diff': null,
                'pct': null,
              }),
    ].where((r) {
      if (kw.isEmpty) return true;
      final hay =
          '${r['supplierName']} ${r['inputSku']} ${r['inputName']} ${r['customerName']} ${r['outputSku']}'
              .toLowerCase();
      return hay.contains(kw);
    }).toList();

    if (rows.isEmpty) {
      return const EmptyPlaceholder(
        icon: LucideIcons.arrowLeftRight,
        title: 'Không có dòng đối soát giá phù hợp',
      );
    }

    if (_summaryMode == 1 || _summaryMode == 2) {
      final keyField = _summaryMode == 1 ? 'supplierName' : 'customerName';
      final grouped = <String, List<Map<String, dynamic>>>{};
      for (final r in rows) {
        final k = safeStr(r[keyField]);
        if (k.isEmpty) continue;
        grouped.putIfAbsent(k, () => []).add(r);
      }
      final keys = grouped.keys.toList()..sort();
      return RefreshIndicator(
        onRefresh: () => _load(force: true),
        child: ListView.builder(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 32),
          itemCount: keys.length,
          itemBuilder: (_, i) {
            final groupName = keys[i];
            final list = grouped[groupName]!;
            return XnkCard(
              margin: const EdgeInsets.only(bottom: 10),
              child: ExpansionTile(
                tilePadding: EdgeInsets.zero,
                childrenPadding: const EdgeInsets.only(top: 6),
                title: Text(groupName,
                    style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700)),
                subtitle: Text('${list.length} dòng giá',
                    style: TextStyle(fontSize: 12, color: AppColors.muted(context))),
                children: list.map((r) => _buildSummaryRowInner(r)).toList(),
              ),
            );
          },
        ),
      );
    }

    return RefreshIndicator(
      onRefresh: () => _load(force: true),
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 32),
        itemCount: rows.length,
        itemBuilder: (_, i) {
          final r = rows[i];
          return XnkCard(
            margin: const EdgeInsets.only(bottom: 10),
            child: _buildSummaryRowInner(r),
          );
        },
      ),
    );
  }

  Widget _buildSummaryRowInner(Map<String, dynamic> r) {
    final mapped = r['mapped'] == true;
    final sameCurr = r['sameCurrency'] == true;
    final double? pct = r['pct'] as double?;
    final double? diff = r['diff'] as double?;
    final bCurr = safeStr(r['buyCurrency'], 'USD');
    final sCurr = safeStr(r['sellCurrency'], 'USD');

    Color pillColor = AppColors.emerald;
    if (pct != null && pct < 0) pillColor = AppColors.crimson;
    if (pct != null && pct >= 0 && pct < 3) pillColor = AppColors.amber;

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 4),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Wrap(
                  spacing: 5,
                  runSpacing: 4,
                  crossAxisAlignment: WrapCrossAlignment.center,
                  children: [
                    MonoTag(safeStr(r['inputSku'])),
                    if (mapped) ...[
                      Icon(LucideIcons.arrowRight,
                          size: 13, color: AppColors.muted(context)),
                      MonoTag(
                        safeStr(r['outputSku']),
                        color: AppColors.emerald,
                        bgColor: AppColors.emeraldBg(context),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(width: 6),
              if (!mapped)
                const StatusPill(label: 'Chưa có giá bán', color: AppColors.amber)
              else if (!sameCurr)
                StatusPill(label: '$bCurr / $sCurr', color: const Color(0xFF64748B))
              else if (pct != null)
                StatusPill(
                  label: '${pct >= 0 ? '+' : ''}${pct.toFixed(1)}%',
                  color: pillColor,
                ),
            ],
          ),
          const SizedBox(height: 6),
          Text(
            safeStr(r['inputName']),
            style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, height: 1.35),
          ),
          const SizedBox(height: 5),
          Row(
            children: [
              Expanded(
                child: Text(
                  'NCC: ${safeStr(r['supplierName'])}${mapped ? '\nKH: ${safeStr(r['customerName'])}' : ''}',
                  style: TextStyle(fontSize: 12, color: AppColors.muted(context), height: 1.35),
                ),
              ),
              Column(
                crossAxisAlignment: CrossAxisAlignment.end,
                children: [
                  Text(
                    'Mua: ${fmtMoney(r['buyPrice'], bCurr, 2)}',
                    style: AppTheme.mono(size: 12, color: AppColors.primary(context)),
                  ),
                  if (mapped)
                    Text(
                      'Bán: ${fmtMoney(r['sellPrice'], sCurr, 2)}',
                      style: AppTheme.mono(size: 12, color: AppColors.emerald),
                    ),
                  if (diff != null)
                    Text(
                      '${diff >= 0 ? '+' : '-'}${fmtMoney(diff.abs(), sCurr, 2)}',
                      style: AppTheme.mono(size: 11.5, color: pillColor),
                    ),
                ],
              ),
            ],
          ),
        ],
      ),
    );
  }

  Widget _buildHistoryView() {
    final kw = _searchCtrl.text.trim().toLowerCase();
    final items = ((_historyData['items'] as List?) ?? [])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .where((it) {
      if (kw.isEmpty) return true;
      final hay =
          '${it['sku']} ${it['productName']} ${it['shipmentCode']} ${it['partnerName']}'
              .toLowerCase();
      return hay.contains(kw);
    }).toList();

    return RefreshIndicator(
      onRefresh: () => _load(force: true),
      child: ListView(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 32),
        children: [
          Row(
            children: [
              Expanded(
                child: XnkCard(
                  padding: const EdgeInsets.all(11),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Tổng nhập', style: TextStyle(fontSize: 11.5, color: AppColors.muted(context))),
                      const SizedBox(height: 3),
                      Text(
                        fmtQty(_historyData['totalImportQuantity']),
                        style: AppTheme.mono(size: 13.5, color: AppColors.cobalt),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: XnkCard(
                  padding: const EdgeInsets.all(11),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Tổng xuất', style: TextStyle(fontSize: 11.5, color: AppColors.muted(context))),
                      const SizedBox(height: 3),
                      Text(
                        fmtQty(_historyData['totalExportQuantity']),
                        style: AppTheme.mono(size: 13.5, color: AppColors.emerald),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: XnkCard(
                  padding: const EdgeInsets.all(11),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Tồn kho', style: TextStyle(fontSize: 11.5, color: AppColors.muted(context))),
                      const SizedBox(height: 3),
                      Text(
                        fmtQty(_historyData['totalRemainingQuantity']),
                        style: AppTheme.mono(size: 13.5, color: AppColors.text(context)),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          if (items.isEmpty)
            const EmptyPlaceholder(
              icon: LucideIcons.history,
              title: 'Chưa có lịch sử nhập / xuất sợi',
            )
          else
            ...items.map((it) {
              final isExp = safeStr(it['shipmentType']).toLowerCase() == 'export';
              final curr = safeStr(it['currency'], 'USD');
              return XnkCard(
                margin: const EdgeInsets.only(bottom: 8),
                accentStripColor: isExp ? AppColors.emerald : AppColors.cobalt,
                onTap: () {
                  final sid = safeStr(it['shipmentId']);
                  if (sid.isNotEmpty) {
                    Navigator.push(
                      context,
                      MaterialPageRoute(builder: (_) => ShipmentDetailScreen(shipmentId: sid)),
                    );
                  }
                },
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(
                          child: Wrap(
                            spacing: 6,
                            runSpacing: 4,
                            crossAxisAlignment: WrapCrossAlignment.center,
                            children: [
                              MonoTag(safeStr(it['shipmentCode'])),
                              StatusPill(
                                label: isExp ? 'Xuất' : 'Nhập',
                                color: isExp ? AppColors.emerald : AppColors.cobalt,
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 8),
                        Text(
                          fmtDate(it['date']),
                          style: AppTheme.mono(size: 11.5, color: AppColors.muted(context)),
                        ),
                      ],
                    ),
                    const SizedBox(height: 6),
                    Text(
                      '${safeStr(it['sku'])} — ${safeStr(it['productName'])}',
                      style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(height: 4),
                    Row(
                      children: [
                        Expanded(
                          child: Text(
                            safeStr(it['partnerName'], '—'),
                            style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
                          ),
                        ),
                        Text(
                          '${fmtQty(it['quantity'])} · ${fmtMoney(it['totalAmount'], curr)}',
                          style: AppTheme.mono(size: 12, weight: FontWeight.w700),
                        ),
                      ],
                    ),
                  ],
                ),
              );
            }),
        ],
      ),
    );
  }

  Widget _buildHsCodesList() {
    final kw = _searchCtrl.text.trim().toLowerCase();
    final list = kVietnamYarnHsCodes.where((h) {
      if (_hsGroup != 'ALL' && h.group != _hsGroup) return false;
      if (kw.isEmpty) return true;
      return '${h.code} ${h.description} ${h.notes}'.toLowerCase().contains(kw);
    }).toList();

    return ListView.builder(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 32),
      itemCount: list.length,
      itemBuilder: (_, i) {
        final h = list[i];
        return XnkCard(
          margin: const EdgeInsets.only(bottom: 10),
          onTap: () => _openHsTaxCalculator(h),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    child: Wrap(
                      spacing: 6,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        MonoTag(h.code),
                        StatusPill(label: h.group, color: AppColors.cobalt),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  if (h.cbpg)
                    StatusPill(label: 'CBPG ${h.cbpgRange}', color: AppColors.crimson)
                  else
                    const StatusPill(label: 'Không CBPG', color: AppColors.emerald),
                ],
              ),
              const SizedBox(height: 7),
              Text(
                h.description,
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, height: 1.38),
              ),
              const SizedBox(height: 6),
              Row(
                children: [
                  Expanded(
                    child: Text(
                      'MFN: ${h.mfnTax.toStringAsFixed(0)}% · C/O: ${h.prefTax.toStringAsFixed(0)}% · VAT: ${h.vat.toStringAsFixed(0)}%',
                      style: AppTheme.mono(size: 11.5, color: AppColors.textSub(context)),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    'Tính thuế ›',
                    style: TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w700,
                      color: AppColors.primary(context),
                    ),
                  ),
                ],
              ),
            ],
          ),
        );
      },
    );
  }
}

extension _DoubleFixed on double {
  String toFixed(int n) => toStringAsFixed(n);
}
