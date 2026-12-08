import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import 'order_detail_screen.dart';

class OrdersScreen extends ConsumerStatefulWidget {
  const OrdersScreen({super.key});

  @override
  ConsumerState<OrdersScreen> createState() => _OrdersScreenState();
}

class _OrdersScreenState extends ConsumerState<OrdersScreen> {
  final _listCtl = PagedListController();
  bool _isPurchase = true;
  String _search = '';

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final api = ref.read(apiClientProvider);
    final auth = ref.watch(authProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Đơn mua / bán (PO · SO)')),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 2),
          child: SizedBox(
            width: double.infinity,
            child: XSegmented<bool>(
              options: const [(true, 'Đơn mua (PO)'), (false, 'Đơn bán (SO)')],
              selected: _isPurchase,
              onChanged: (v) => setState(() => _isPurchase = v),
            ),
          ),
        ),
        XSearchField(
          hint: _isPurchase ? 'Tìm số PO, nhà cung cấp…' : 'Tìm số SO, khách hàng…',
          onChanged: (v) => setState(() => _search = v),
        ),
        Expanded(
          child: PagedList(
            key: ValueKey('$_isPurchase|$_search'),
            controller: _listCtl,
            fetch: (page, size) => api.getPage(
              _isPurchase ? '/api/orders/purchase' : '/api/orders/sales',
              page: page,
              pageSize: size,
              query: {'search': _search},
            ),
            empty: XEmpty(
              icon: LucideIcons.clipboardList,
              title: _isPurchase ? 'Chưa có đơn mua hàng (PO)' : 'Chưa có đơn bán hàng (SO)',
            ),
            itemBuilder: (ctx, o, _) {
              final cur = safeStr(o['currency'], 'USD');
              final ordered = safeNum(o['orderedQuantity']);
              final delivered = safeNum(o['deliveredQuantity']);
              final pct = ordered > 0 ? (delivered / ordered).clamp(0.0, 1.0) : 0.0;

              return XCard(
                accent: _isPurchase ? c.import : c.export,
                onTap: () async {
                  final changed = await pushPage<bool>(
                    ctx,
                    OrderDetailScreen(orderId: safeStr(o['id']), isPurchase: _isPurchase),
                  );
                  if (changed == true) _listCtl.refresh();
                },
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(
                      child: Text(
                        safeStr(_isPurchase ? o['poNumber'] : o['soNumber'], '—'),
                        style: AppTheme.num(size: 15, weight: FontWeight.w700, color: c.text),
                      ),
                    ),
                    StatusChip.meta(orderStatusMeta(o['status']), dense: true),
                  ]),
                  const SizedBox(height: 5),
                  Text(
                    safeStr(_isPurchase ? o['supplierName'] : o['customerName'], '—'),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: ctx.tt.bodyMedium?.copyWith(color: c.textSub),
                  ),
                  const SizedBox(height: 8),
                  Row(children: [
                    Text(fmtDate(_isPurchase ? o['poDate'] : o['soDate']), style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
                    if (safeStr(o['deliveryTerm']).isNotEmpty) ...[
                      Text(' · ', style: TextStyle(color: c.muted)),
                      Text(safeStr(o['deliveryTerm']), style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
                    ],
                    if (ordered > 0) ...[
                      Text(' · ', style: TextStyle(color: c.muted)),
                      Text(fmtQty(ordered), style: AppTheme.num(size: 12.5, weight: FontWeight.w500, color: c.muted)),
                    ],
                    const Spacer(),
                    Text(fmtMoney(o['totalValue'], cur), style: AppTheme.num(size: 14.5, weight: FontWeight.w700, color: c.text)),
                  ]),
                  if (ordered > 0 && delivered > 0) ...[
                    const SizedBox(height: 8),
                    LinearProgressIndicator(value: pct, minHeight: 4, borderRadius: BorderRadius.circular(2)),
                  ],
                ]),
              );
            },
          ),
        ),
      ]),
      floatingActionButton: auth.can(Mod.shipments, Act.create)
          ? FloatingActionButton.extended(
              heroTag: 'fab_order',
              onPressed: () async {
                if (await pushPage<bool>(context, _OrderFormPage(isPurchase: _isPurchase)) == true) _listCtl.refresh();
              },
              icon: const Icon(LucideIcons.plus, size: 18),
              label: Text(_isPurchase ? 'Tạo PO' : 'Tạo SO'),
            )
          : null,
    );
  }
}

class _OrdLine {
  final String productId;
  final String sku;
  final String name;
  final TextEditingController qty;
  final TextEditingController price;
  _OrdLine({required this.productId, required this.sku, required this.name, double q = 1000, double p = 0})
      : qty = TextEditingController(text: q > 0 ? '$q' : ''),
        price = TextEditingController(text: p > 0 ? '$p' : '');
  double get total => safeNum(qty.text) * safeNum(price.text);
  void dispose() {
    qty.dispose();
    price.dispose();
  }
}

class _OrderFormPage extends ConsumerStatefulWidget {
  final bool isPurchase;
  const _OrderFormPage({required this.isPurchase});

  @override
  ConsumerState<_OrderFormPage> createState() => _OrderFormPageState();
}

class _OrderFormPageState extends ConsumerState<_OrderFormPage> {
  final _form = GlobalKey<FormState>();
  final _number = TextEditingController();
  final _notes = TextEditingController();
  final List<_OrdLine> _lines = [];

  DateTime _date = DateTime.now();
  DateTime? _expected;
  String _currency = 'USD';
  late String _term = widget.isPurchase ? 'CIF' : 'FOB';
  String? _partnerId;
  String? _partnerName;

  List<Map<String, dynamic>> _partners = [];
  List<Map<String, dynamic>> _products = [];
  List<Map<String, dynamic>> _prices = [];
  bool _loading = true;
  bool _saving = false;

  @override
  void initState() {
    super.initState();
    final r = 100 + Random().nextInt(900);
    _number.text = '${widget.isPurchase ? 'PO' : 'SO'}-${DateFormat('yyyyMMdd').format(_date)}-$r';
    _bootstrap();
  }

  @override
  void dispose() {
    _number.dispose();
    _notes.dispose();
    for (final l in _lines) {
      l.dispose();
    }
    super.dispose();
  }

  Future<void> _bootstrap() async {
    final api = ref.read(apiClientProvider);
    try {
      final res = await Future.wait([
        api.getAll(widget.isPurchase ? '/api/suppliers' : '/api/customers').catchError((_) => <Map<String, dynamic>>[]),
        api.getAll('/api/products').catchError((_) => <Map<String, dynamic>>[]),
        api.get(widget.isPurchase ? '/api/purchase-prices' : '/api/sale-prices').then(extractList).catchError((_) => <Map<String, dynamic>>[]),
      ]);
      if (!mounted) return;
      setState(() {
        _partners = res[0];
        _products = res[1];
        _prices = res[2];
        _loading = false;
      });
    } catch (e) {
      if (mounted) {
        setState(() => _loading = false);
        showSnack(context, e.toString(), error: true);
      }
    }
  }

  double _suggestPrice(Map<String, dynamic> product) {
    final pid = safeStr(product['id']);
    final sku = safeStr(product['sku']).toUpperCase();
    final normPartner = (_partnerName ?? '').trim().toLowerCase();
    for (final pr in _prices) {
      final matches = widget.isPurchase
          ? safeStr(pr['productId']) == pid && (_partnerId == null || safeStr(pr['supplierId']) == _partnerId)
          : safeStr(pr['inputProductSku']).toUpperCase() == sku &&
              (_partnerId == null ||
                  safeStr(pr['customerId']) == _partnerId ||
                  (safeStr(pr['customerId']).isEmpty &&
                      normPartner.isNotEmpty &&
                      safeStr(pr['customerName']).toLowerCase() == normPartner));
      if (!matches) continue;
      final raw = safeNum(pr['unitPrice']);
      final fromCur = safeStr(pr['currency'], 'USD').toUpperCase();
      final toCur = _currency.toUpperCase();
      if (fromCur == toCur) return raw;
      final fx = safeNum(pr['exchangeRate'], 25450);
      if (fromCur == 'USD' && toCur == 'VND') return double.parse((raw * fx).toStringAsFixed(0));
      if (fromCur == 'VND' && toCur == 'USD' && fx > 0) return double.parse((raw / fx).toStringAsFixed(4));
      return raw;
    }
    return 0;
  }

  Future<void> _addProduct() async {
    final picked = await pickFromList(
      context,
      title: 'Chọn sản phẩm',
      hint: 'Tìm SKU, tên sợi…',
      loader: (q) async => filterRows(_products, q, ['sku', 'name']),
      titleOf: (p) => '${safeStr(p['sku'])} · ${safeStr(p['name'])}',
      subtitleOf: (p) => fmtCountry(safeStr(p['countryOfOrigin'])),
    );
    if (picked == null || !mounted) return;
    setState(() {
      _lines.add(_OrdLine(
        productId: safeStr(picked['id']),
        sku: safeStr(picked['sku']),
        name: safeStr(picked['name']),
        p: _suggestPrice(picked),
      ));
    });
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    if (_partnerId == null) {
      showSnack(context, widget.isPurchase ? 'Vui lòng chọn nhà cung cấp' : 'Vui lòng chọn khách hàng', error: true);
      return;
    }
    if (_lines.isEmpty) {
      showSnack(context, 'Vui lòng thêm ít nhất 1 dòng hàng', error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      final items = [
        for (final l in _lines) {'productId': l.productId, 'quantity': safeNum(l.qty.text), 'unitPrice': safeNum(l.price.text)},
      ];
      final path = widget.isPurchase ? '/api/orders/purchase' : '/api/orders/sales';
      final body = widget.isPurchase
          ? {
              'poNumber': _number.text.trim(),
              'poDate': toApiDate(_date),
              'supplierId': _partnerId,
              'currency': _currency,
              'deliveryTerm': _term,
              'expectedDeliveryDate': toApiDate(_expected),
              'notes': strOrNull(_notes.text),
              'items': items,
            }
          : {
              'soNumber': _number.text.trim(),
              'soDate': toApiDate(_date),
              'customerId': _partnerId,
              'currency': _currency,
              'deliveryTerm': _term,
              'expectedDeliveryDate': toApiDate(_expected),
              'notes': strOrNull(_notes.text),
              'items': items,
            };
      await ref.read(apiClientProvider).post(path, data: body);
      if (!mounted) return;
      showSnack(context, 'Đã tạo đơn ${_number.text.trim()}');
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
    final total = _lines.fold(0.0, (s, l) => s + l.total);
    return Scaffold(
      appBar: AppBar(title: Text(widget.isPurchase ? 'Tạo đơn mua (PO)' : 'Tạo đơn bán (SO)')),
      body: _loading
          ? const XLoadingList()
          : Form(
              key: _form,
              child: ListView(padding: Sp.page, children: [
                const FormGroupTitle('Thông tin đơn hàng'),
                XTextField(controller: _number, label: widget.isPurchase ? 'Số PO' : 'Số SO', required: true),
                XPickerField(
                  label: widget.isPurchase ? 'Nhà cung cấp' : 'Khách hàng',
                  required: true,
                  valueLabel: _partnerName,
                  onTap: () async {
                    final p = await pickFromList(
                      context,
                      title: widget.isPurchase ? 'Chọn nhà cung cấp' : 'Chọn khách hàng',
                      selectedId: _partnerId,
                      loader: (q) async => filterRows(_partners, q, ['companyName', 'tradeName', 'country']),
                      titleOf: (r) => safeStr(r['companyName']),
                      subtitleOf: (r) => fmtCountry(safeStr(r['country'])),
                    );
                    if (p != null) {
                      setState(() {
                        _partnerId = safeStr(p['id']);
                        _partnerName = safeStr(p['companyName']);
                      });
                    }
                  },
                ),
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
                  Expanded(
                    child: XDateField(
                      label: 'Ngày giao dự kiến',
                      value: _expected,
                      onChanged: (d) => setState(() => _expected = d),
                    ),
                  ),
                ]),
                Row(children: [
                  Expanded(
                    child: XDropdown<String>(
                      label: 'Tiền tệ',
                      value: _currency,
                      items: const [('USD', 'USD'), ('VND', 'VND')],
                      onChanged: (v) => setState(() => _currency = v ?? 'USD'),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(
                    child: XDropdown<String>(
                      label: 'Incoterm',
                      value: _term,
                      items: [for (final t in kDeliveryTerms) (t, t)],
                      onChanged: (v) => setState(() => _term = v ?? 'CIF'),
                    ),
                  ),
                ]),
                Row(children: [
                  Expanded(child: FormGroupTitle('Mặt hàng (${_lines.length})')),
                  TextButton.icon(
                    onPressed: _addProduct,
                    icon: const Icon(LucideIcons.plus, size: 16),
                    label: const Text('Thêm hàng'),
                  ),
                ]),
                for (var i = 0; i < _lines.length; i++)
                  XCard(
                    margin: const EdgeInsets.only(bottom: 10),
                    child: Column(children: [
                      Row(children: [
                        Expanded(
                          child: Text('${_lines[i].sku} · ${_lines[i].name}',
                              maxLines: 2, overflow: TextOverflow.ellipsis, style: context.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                        ),
                        IconButton(
                          tooltip: 'Xoá dòng',
                          icon: Icon(LucideIcons.trash2, size: 17, color: c.danger),
                          onPressed: () => setState(() => _lines.removeAt(i).dispose()),
                        ),
                      ]),
                      const SizedBox(height: 6),
                      Row(children: [
                        Expanded(
                          child: XNumberField(
                            controller: _lines[i].qty,
                            label: 'Khối lượng (kg)',
                            required: true,
                            positive: true,
                            onChanged: (_) => setState(() {}),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: XNumberField(
                            controller: _lines[i].price,
                            label: 'Đơn giá ($_currency)',
                            required: true,
                            onChanged: (_) => setState(() {}),
                          ),
                        ),
                      ]),
                      Align(
                        alignment: Alignment.centerRight,
                        child: Text('Thành tiền: ${fmtMoney(_lines[i].total, _currency)}',
                            style: AppTheme.num(size: 13, weight: FontWeight.w700, color: c.primary)),
                      ),
                    ]),
                  ),
                if (_lines.isNotEmpty)
                  Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: XCard(
                      color: c.subtle,
                      child: InfoRow('Tổng giá trị đơn', fmtMoney(total, _currency), numeric: true, valueColor: c.primary),
                    ),
                  ),
                XTextField(controller: _notes, label: 'Ghi chú', maxLines: 2),
              ]),
            ),
      bottomNavigationBar: _loading
          ? null
          : XBottomBar(children: [
              XButton(label: 'Tạo đơn hàng', icon: LucideIcons.check, loading: _saving, onPressed: _save),
            ]),
    );
  }
}
