import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../notifications/alerts_provider.dart';

class ExportPackScreen extends ConsumerStatefulWidget {
  final String shipmentId;
  final String shipmentCode;
  const ExportPackScreen({super.key, required this.shipmentId, required this.shipmentCode});

  @override
  ConsumerState<ExportPackScreen> createState() => _ExportPackScreenState();
}

class _ExportPackScreenState extends ConsumerState<ExportPackScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 3, vsync: this);

  Map<String, dynamic> _pack = {};
  List<Map<String, dynamic>> _lots = [];
  List<Map<String, dynamic>> _histories = [];
  List<Map<String, dynamic>> _profiles = [];
  List<Map<String, dynamic>> _salePrices = [];
  List<Map<String, dynamic>> _products = [];
  List<Map<String, dynamic>> _customerSpecs = [];

  final _contractNo = TextEditingController();
  final _pol = TextEditingController();
  final _pod = TextEditingController();
  final _shipTerm = TextEditingController();
  final _container = TextEditingController();
  final _seal = TextEditingController();
  final _buyerName = TextEditingController();
  final _buyerAddr = TextEditingController();
  final _buyerAcct = TextEditingController();
  final _buyerBank = TextEditingController();
  final _buyerRep = TextEditingController();
  final _art2 = TextEditingController();
  final _art3 = TextEditingController();
  final _art4 = TextEditingController();

  String? _companyProfileId;
  bool _saveTermsToCustomer = false;
  bool _loading = true;
  bool _saving = false;
  bool _dirty = false;
  String? _error;
  int _previewDoc = 0;

  bool get _locked => isShipmentCompleted(_pack['shipmentStatus']);

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _tabs.dispose();
    _contractNo.dispose();
    _pol.dispose();
    _pod.dispose();
    _shipTerm.dispose();
    _container.dispose();
    _seal.dispose();
    _buyerName.dispose();
    _buyerAddr.dispose();
    _buyerAcct.dispose();
    _buyerBank.dispose();
    _buyerRep.dispose();
    _art2.dispose();
    _art3.dispose();
    _art4.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    final api = ref.read(apiClientProvider);
    try {
      final pack = extractMap(await api.get('/api/export-packs/${widget.shipmentId}', forceRefresh: true));
      final aux = await Future.wait([
        api.get('/api/company-profiles').then(extractList).catchError((_) => <Map<String, dynamic>>[]),
        api.get('/api/sale-prices').then(extractList).catchError((_) => <Map<String, dynamic>>[]),
        api.getAll('/api/products').catchError((_) => <Map<String, dynamic>>[]),
      ]);
      _profiles = aux[0];
      _salePrices = aux[1];
      _products = aux[2];

      final cid = safeStr(pack['customerId']);
      final bname = safeStr(pack['buyerCompanyName']);
      if (cid.isNotEmpty || bname.isNotEmpty) {
        try {
          _customerSpecs = extractList(await api.get('/api/export-packs/customer-specs', query: {
            if (cid.isNotEmpty) 'customerId': cid,
            if (bname.isNotEmpty) 'buyerName': bname,
            'excludeShipmentId': widget.shipmentId,
          }));
        } catch (_) {}
      }

      if (!mounted) return;
      setState(() {
        _applyPack(pack);
        _dirty = false;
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

  void _applyPack(Map<String, dynamic> p) {
    _pack = Map<String, dynamic>.from(p);
    _lots = listOf(p['lots']).map((l) {
      final copy = Map<String, dynamic>.from(l);
      copy['cartons'] = listOf(l['cartons']).map((c) => Map<String, dynamic>.from(c)).toList();
      return copy;
    }).toList();
    _histories = listOf(p['uploadHistories']);
    _companyProfileId = strOrNull(safeStr(p['companyProfileId']));
    _contractNo.text = safeStr(p['contractNo'], widget.shipmentCode);
    _pol.text = safeStr(p['portOfLoading']);
    _pod.text = safeStr(p['portOfDestination']);
    _shipTerm.text = safeStr(p['shippingTerm']);
    _container.text = safeStr(p['containerNo']);
    _seal.text = safeStr(p['sealNo']);
    _buyerName.text = safeStr(p['buyerCompanyName']);
    _buyerAddr.text = safeStr(p['buyerAddress']);
    _buyerAcct.text = safeStr(p['buyerBankAccount']);
    _buyerBank.text = safeStr(p['buyerBankName']);
    _buyerRep.text = safeStr(p['buyerRepresentative']);
    _art2.text = safeStr(p['art2Body']);
    _art3.text = safeStr(p['art3Body']);
    _art4.text = safeStr(p['art4Body']);
  }

  int get _totalCartons => _lots.fold(0, (s, l) => s + listOf(l['cartons']).length);
  double get _totalNw => _lots.fold(0.0, (s, l) => s + listOf(l['cartons']).fold(0.0, (a, c) => a + safeNum(c['netWeight'])));
  double get _totalGw => _lots.fold(0.0, (s, l) => s + listOf(l['cartons']).fold(0.0, (a, c) => a + safeNum(c['grossWeight'])));
  double get _totalAmount => _lots.fold(0.0, (s, l) {
        final nw = listOf(l['cartons']).fold(0.0, (a, c) => a + safeNum(c['netWeight']));
        return s + nw * safeNum(l['unitPrice']);
      });

  Future<bool> _save() async {
    if (_locked) return false;
    setState(() => _saving = true);
    try {
      final payload = {
        'companyProfileId': _companyProfileId,
        'contractNo': _contractNo.text.trim().isEmpty ? widget.shipmentCode : _contractNo.text.trim(),
        'documentDate': _pack['documentDate'] ?? DateTime.now().toUtc().toIso8601String(),
        'packingDate': _pack['packingDate'],
        'sailingDate': _pack['sailingDate'],
        'portOfLoading': _pol.text.trim(),
        'portOfDestination': _pod.text.trim(),
        'shippingTerm': _shipTerm.text.trim(),
        'containerNo': _container.text.trim(),
        'sealNo': _seal.text.trim(),
        'nmPkgNo': _pack['nmPkgNo'],
        'hideCno': _pack['hideCno'] == true,
        'commodityHeader': _pack['commodityHeader'],
        'marksPrefix': _pack['marksPrefix'],
        'deliveryNoteNo': _pack['deliveryNoteNo'],
        'deliveryDate': _pack['deliveryDate'],
        'poNo': _pack['poNo'],
        'licensePlate': _pack['licensePlate'],
        'deliveryCustomerName': _pack['deliveryCustomerName'],
        'deliveryTaxCode': _pack['deliveryTaxCode'],
        'deliveryAddress': _pack['deliveryAddress'],
        'deliveryTel': _pack['deliveryTel'],
        'deliveryFax': _pack['deliveryFax'],
        'buyerCompanyName': _buyerName.text.trim(),
        'buyerAddress': _buyerAddr.text.trim(),
        'buyerTel': _pack['buyerTel'],
        'buyerFax': _pack['buyerFax'],
        'buyerBankAccount': _buyerAcct.text.trim(),
        'buyerBankName': _buyerBank.text.trim(),
        'buyerBankAddress': _pack['buyerBankAddress'],
        'buyerRepresentative': _buyerRep.text.trim(),
        'art2Title': _pack['art2Title'],
        'art2Body': _art2.text.trim(),
        'art3Title': _pack['art3Title'],
        'art3Body': _art3.text.trim(),
        'art4Title': _pack['art4Title'],
        'art4Body': _art4.text.trim(),
        'notes': _pack['notes'],
        'saveTermsToCustomer': _saveTermsToCustomer,
        'lots': [
          for (var i = 0; i < _lots.length; i++)
            {
              'id': _lots[i]['id'],
              'shipmentItemId': _lots[i]['shipmentItemId'],
              'productId': _lots[i]['productId'],
              'lotOrder': i + 1,
              'goodsName': safeStr(_lots[i]['goodsName']),
              'itemCode': safeStr(_lots[i]['itemCode']),
              'chineseName': safeStr(_lots[i]['chineseName']),
              'unitPrice': safeNum(_lots[i]['unitPrice']),
              'colorBelt': safeStr(_lots[i]['colorBelt']),
              'colorCone': safeStr(_lots[i]['colorCone']),
              'weightPerCone': safeNum(_lots[i]['weightPerCone']),
              'cartons': [
                for (var j = 0; j < listOf(_lots[i]['cartons']).length; j++)
                  {
                    'id': listOf(_lots[i]['cartons'])[j]['id'],
                    'cartonNo': safeInt(listOf(_lots[i]['cartons'])[j]['cartonNo'], j + 1),
                    'sortOrder': j + 1,
                    'netWeight': safeNum(listOf(_lots[i]['cartons'])[j]['netWeight']),
                    'grossWeight': safeNum(listOf(_lots[i]['cartons'])[j]['grossWeight']),
                    'colorBelt': safeStr(listOf(_lots[i]['cartons'])[j]['colorBelt']),
                    'colorCone': safeStr(listOf(_lots[i]['cartons'])[j]['colorCone']),
                    'weightPerCone': safeNum(listOf(_lots[i]['cartons'])[j]['weightPerCone']),
                  },
              ],
            },
        ],
      };

      final res = await ref.read(apiClientProvider).put('/api/export-packs/${widget.shipmentId}', data: payload);
      final updated = extractMap(res);
      ref.invalidate(alertsProvider);
      if (!mounted) return false;
      setState(() {
        if (updated.isNotEmpty) _applyPack(updated);
        _dirty = false;
        _saving = false;
      });
      showSnack(context, 'Đã lưu & đồng bộ bộ chứng từ xuất khẩu');
      return true;
    } catch (e) {
      if (!mounted) return false;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
      return false;
    }
  }

  Future<void> _downloadXlsm() async {
    if (_dirty) {
      final saveFirst = await confirmAction(
        context,
        title: 'Lưu trước khi tải Excel?',
        message: 'Bạn có thay đổi chưa lưu. Cần lưu lên máy chủ để tệp .xlsm có dữ liệu mới nhất.',
        confirmLabel: 'Lưu & tải',
      );
      if (!saveFirst) return;
      if (!await _save() || !mounted) return;
    }
    await downloadAndOpen(
      context,
      ref.read(apiClientProvider),
      '/api/export-packs/${widget.shipmentId}/download-xlsm',
      fileName: '${safeStr(_contractNo.text, widget.shipmentCode)}_ExportPack.xlsm',
    );
  }

  Future<void> _uploadExcel() async {
    if (_locked) return;
    final f = await pickUploadFile(context, extensions: const ['xlsx', 'xlsm']);
    if (f == null || f.path == null || !mounted) return;
    try {
      final res = await ref.read(apiClientProvider).uploadFile(
            '/api/export-packs/${widget.shipmentId}/upload-excel',
            filePath: f.path!,
            fileName: f.name,
          );
      final updated = extractMap(res);
      if (!mounted) return;
      if (updated.isNotEmpty) {
        setState(() {
          _applyPack(updated);
          _dirty = false;
        });
      }
      showSnack(context, 'Đã nạp bộ chứng từ từ Excel');
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  Future<void> _runSync(String path, String label) async {
    if (_dirty) {
      final ok = await confirmAction(
        context,
        title: 'Ghi đè thay đổi chưa lưu?',
        message: 'Thao tác "$label" sẽ lấy lại dữ liệu từ máy chủ.',
        confirmLabel: 'Tiếp tục',
        danger: true,
      );
      if (!ok) return;
    }
    try {
      final res = await ref.read(apiClientProvider).post(path);
      final updated = extractMap(res);
      if (!mounted) return;
      if (updated.isNotEmpty) {
        setState(() {
          _applyPack(updated);
          _dirty = false;
        });
      }
      showSnack(context, 'Đã $label');
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  void _markDirty() {
    if (!_dirty) {
      setState(() => _dirty = true);
    }
  }

  Future<void> _addLot() async {
    final cid = safeStr(_pack['customerId']);
    final cname = _buyerName.text.trim().toLowerCase();
    final prodBySku = {for (final p in _products) safeStr(p['sku']).toUpperCase(): p};
    final matchedPrices = _salePrices.where((sp) {
      if (cid.isEmpty) return true;
      final spCid = safeStr(sp['customerId']);
      final spCname = safeStr(sp['customerName']).toLowerCase();
      return spCid == cid || (spCid.isEmpty && cname.isNotEmpty && spCname == cname);
    }).toList();

    final useProductsFallback = matchedPrices.isEmpty;
    final catalog = useProductsFallback
        ? [
            for (final p in _products)
              {
                'outputSku': safeStr(p['sku']),
                'inputProductSku': safeStr(p['sku']),
                'outputProductName': safeStr(p['name']),
                'inputProductName': safeStr(p['name']),
                'unitPrice': 0.0,
                'currency': 'USD',
                'productId': p['id'],
              },
          ]
        : matchedPrices;

    final picked = await pickFromList(
      context,
      title: useProductsFallback ? 'Chọn sản phẩm (chưa có bảng giá riêng)' : 'Thêm mã hàng (Lot)',
      hint: 'Tìm SKU, tên hàng…',
      loader: (q) async => filterRows(catalog, q, ['outputSku', 'outputProductName', 'inputProductSku']),
      titleOf: (sp) => safeStr(sp['outputSku'], safeStr(sp['inputProductSku'])),
      subtitleOf: (sp) =>
          '${safeStr(sp['outputProductName'], safeStr(sp['inputProductName']))} · ${fmtMoney(sp['unitPrice'], safeStr(sp['currency'], 'USD'), 3)}',
    );
    if (picked == null || !mounted) return;
    final prod = prodBySku[safeStr(picked['inputProductSku']).toUpperCase()];
    final startNo = _totalCartons + 1;
    final spec = _customerSpecs.firstWhere(
      (cs) => safeStr(cs['itemCode']).toUpperCase() == safeStr(picked['outputSku']).toUpperCase(),
      orElse: () => const {},
    );
    final rawPrice = safeNum(picked['unitPrice']);
    final priceCur = safeStr(picked['currency'], 'USD').toUpperCase();
    final fx = safeNum(picked['exchangeRate'], 25450);
    final unitPriceUsd = (priceCur == 'VND' || priceCur == 'VNĐ') && fx > 0 ? rawPrice / fx : rawPrice;
    setState(() {
      _lots.add({
        'productId': picked['productId'] ?? prod?['id'],
        'itemCode': safeStr(picked['outputSku'], safeStr(picked['inputProductSku'])),
        'goodsName': safeStr(picked['outputProductName'], safeStr(picked['inputProductName'])),
        'chineseName': safeStr(spec['chineseName']),
        'unitPrice': double.parse(unitPriceUsd.toStringAsFixed(4)),
        'colorBelt': safeStr(spec['colorBelt']),
        'colorCone': safeStr(spec['colorCone']),
        'weightPerCone': safeNum(spec['weightPerCone']),
        'cartons': [
          {'cartonNo': startNo, 'sortOrder': 1, 'netWeight': 25.0, 'grossWeight': 27.0, 'colorBelt': '', 'colorCone': '', 'weightPerCone': safeNum(spec['weightPerCone'])},
        ],
      });
      _dirty = true;
    });
  }

  Future<void> _editLot(int index) async {
    final updated = await showXSheet<Map<String, dynamic>>(
      context,
      title: safeStr(_lots[index]['itemCode'], 'Lot ${index + 1}'),
      subtitle: safeStr(_lots[index]['goodsName']),
      expand: true,
      builder: (_) => _LotEditorSheet(
        lot: _lots[index],
        locked: _locked,
        specs: _customerSpecs,
      ),
    );
    if (updated != null && mounted) {
      setState(() {
        _lots[index] = updated;
        _dirty = true;
      });
    }
  }

  Future<void> _openHistory() async {
    final api = ref.read(apiClientProvider);
    await showXSheet<void>(
      context,
      title: 'Lịch sử nạp Excel (${_histories.length})',
      builder: (ctx) => _histories.isEmpty
          ? const XEmpty(icon: LucideIcons.history, title: 'Chưa có phiên bản Excel nào')
          : ListView(
              shrinkWrap: true,
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 24),
              children: [
                for (final h in _histories)
                  XCard(
                    margin: const EdgeInsets.only(bottom: 10),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        StatusChip('v${safeInt(h['versionNumber'])}', tone: Tone.primary, dense: true),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(safeStr(h['originalFileName']),
                              maxLines: 1, overflow: TextOverflow.ellipsis, style: ctx.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                        ),
                      ]),
                      const SizedBox(height: 6),
                      Text(
                        '${safeInt(h['totalCartons'])} thùng · NW ${fmtQty(h['totalNetWeight'])} · ${fmtDateTime(h['uploadedAt'])}',
                        style: ctx.tt.bodySmall?.copyWith(color: ctx.c.muted),
                      ),
                      const SizedBox(height: 10),
                      Row(children: [
                        OutlinedButton.icon(
                          onPressed: () => downloadAndOpen(
                            ctx,
                            api,
                            '/api/export-packs/${widget.shipmentId}/history/${h['id']}/download',
                            fileName: safeStr(h['originalFileName'], 'history.xlsx'),
                          ),
                          icon: const Icon(LucideIcons.download, size: 15),
                          label: const Text('Tải về'),
                        ),
                        const SizedBox(width: 8),
                        if (!_locked)
                          FilledButton.icon(
                            onPressed: () async {
                              Navigator.pop(ctx);
                              await _runSync(
                                '/api/export-packs/${widget.shipmentId}/history/${h['id']}/restore',
                                'khôi phục phiên bản v${safeInt(h['versionNumber'])}',
                              );
                            },
                            icon: const Icon(LucideIcons.rotateCcw, size: 15),
                            label: const Text('Khôi phục'),
                          ),
                      ]),
                    ]),
                  ),
              ],
            ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final auth = ref.watch(authProvider);
    final canEdit = !_locked && auth.can(Mod.documents, Act.edit);
    final canUpload = !_locked && auth.can(Mod.documents, Act.upload);
    final canDownload = auth.can(Mod.documents, Act.download);
    final canSync = !_locked && auth.can(Mod.documents, Act.create);

    return PopScope(
      canPop: !_dirty,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final leave = await confirmAction(
          context,
          title: 'Bỏ thay đổi chưa lưu?',
          message: 'Bộ chứng từ xuất khẩu có thay đổi chưa được lưu.',
          confirmLabel: 'Rời khỏi',
          danger: true,
        );
        if (leave && context.mounted) Navigator.pop(context);
      },
      child: Scaffold(
        appBar: AppBar(
          title: Text('Bộ chứng từ · ${widget.shipmentCode}'),
          actions: [
            if (canDownload)
              IconButton(tooltip: 'Tải tệp .xlsm', icon: const Icon(LucideIcons.download), onPressed: _loading ? null : _downloadXlsm),
            if (canUpload)
              IconButton(tooltip: 'Nạp từ Excel', icon: const Icon(LucideIcons.upload), onPressed: _loading ? null : _uploadExcel),
            IconButton(tooltip: 'Lịch sử nạp Excel', icon: const Icon(LucideIcons.history), onPressed: _loading ? null : _openHistory),
          ],
          bottom: XPillTabBar(
            controller: _tabs,
            isScrollable: true,
            tabs: [
              Tab(text: 'Detail PL (${_lots.length})'),
              const Tab(text: 'Xem 6 chứng từ'),
              const Tab(text: 'Thông số & A/B'),
            ],
          ),
        ),
        body: _loading
            ? const XLoadingList()
            : _error != null
                ? XError(message: _error!, onRetry: _load)
                : XConstrainedBody(
                    child: TabBarView(
                      controller: _tabs,
                      children: [
                        _buildDetailPlTab(c, canEdit: canEdit, canSync: canSync),
                        _buildPreviewTab(c),
                        _buildConfigTab(c, canEdit: canEdit, canSync: canSync),
                      ],
                    ),
                  ),
        bottomNavigationBar: _loading || _error != null || !canEdit
            ? null
            : XBottomBar(children: [
                XButton(
                  label: _dirty ? 'Lưu & đồng bộ *' : 'Lưu & đồng bộ',
                  icon: LucideIcons.check,
                  loading: _saving,
                  onPressed: _save,
                ),
              ]),
      ),
    );
  }

  Widget _buildDetailPlTab(XColors c, {required bool canEdit, required bool canSync}) {
    return ListView(padding: Sp.page, children: [
      Padding(
        padding: const EdgeInsets.only(bottom: 12),
        child: MetricGrid([
          MetricTile(label: 'Tổng thùng', value: '$_totalCartons', icon: LucideIcons.boxes),
          MetricTile(label: 'Tổng tiền (USD)', value: fmtMoney(_totalAmount, 'USD'), tone: Tone.export, icon: LucideIcons.dollarSign),
          MetricTile(label: 'Net Weight', value: fmtQty(_totalNw), icon: LucideIcons.scale),
          MetricTile(label: 'Gross Weight', value: fmtQty(_totalGw), icon: LucideIcons.package),
        ]),
      ),
      if (_locked)
        const Padding(
          padding: EdgeInsets.only(bottom: 12),
          child: XBanner(tone: Tone.export, message: 'Lô hàng đã chốt sổ — chỉ xem.'),
        )
      else if (canEdit || canSync)
        Padding(
          padding: const EdgeInsets.only(bottom: 12),
          child: Row(children: [
            if (canEdit)
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _addLot,
                  icon: const Icon(LucideIcons.plus, size: 16),
                  label: const Text('Thêm mã hàng'),
                ),
              ),
            if (canEdit && canSync) const SizedBox(width: 8),
            if (canSync)
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => _runSync('/api/export-packs/${widget.shipmentId}/sync-items-from-shipment', 'đồng bộ từ lô XK'),
                  icon: const Icon(LucideIcons.refreshCw, size: 16),
                  label: const Text('Đồng bộ lô XK'),
                ),
              ),
          ]),
        ),
      if (_lots.isEmpty)
        const XEmpty(icon: LucideIcons.boxes, title: 'Chưa có Lot hàng hoá')
      else
        for (var i = 0; i < _lots.length; i++)
          Builder(builder: (ctx) {
            final l = _lots[i];
            final ctns = listOf(l['cartons']);
            final nw = ctns.fold(0.0, (a, x) => a + safeNum(x['netWeight']));
            final gw = ctns.fold(0.0, (a, x) => a + safeNum(x['grossWeight']));
            final amt = nw * safeNum(l['unitPrice']);
            return XCard(
              margin: const EdgeInsets.only(bottom: 10),
              onTap: () => _editLot(i),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  StatusChip(safeStr(l['itemCode'], 'Lot ${i + 1}'), tone: Tone.export, dense: true),
                  const SizedBox(width: 8),
                  Text('${ctns.length} thùng', style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
                  const Spacer(),
                  Text(fmtMoney(amt, 'USD'), style: AppTheme.num(size: 14, weight: FontWeight.w700, color: c.text)),
                  if (!_locked)
                    IconButton(
                      tooltip: 'Xoá Lot',
                      icon: Icon(LucideIcons.trash2, size: 17, color: c.danger),
                      onPressed: () => setState(() {
                        _lots.removeAt(i);
                        _dirty = true;
                      }),
                    ),
                ]),
                const SizedBox(height: 6),
                Text(safeStr(l['goodsName']), style: ctx.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                if (safeStr(l['chineseName']).isNotEmpty)
                  Text(safeStr(l['chineseName']), style: ctx.tt.bodySmall?.copyWith(color: c.textSub)),
                const SizedBox(height: 6),
                Text(
                  'ĐG ${fmtMoney(l['unitPrice'], 'USD', 3)} · NW ${fmtQty(nw)} · GW ${fmtQty(gw)}',
                  style: AppTheme.num(size: 12.5, weight: FontWeight.w500, color: c.muted),
                ),
              ]),
            );
          }),
    ]);
  }

  Widget _buildPreviewTab(XColors c) {
    const docs = [
      (0, 'Packing List'),
      (1, 'Commercial Invoice'),
      (2, 'Sales Contract'),
      (3, '首頁 (Đài Loan)'),
      (4, 'Phiếu Xuất Kho'),
      (5, 'Detail PL'),
    ];
    final seller = safeStr((_pack['companyProfile'] as Map?)?['companyName'], 'Bên A');

    return ListView(padding: Sp.page, children: [
      XFilterChips<int>(
        padding: EdgeInsets.zero,
        options: docs,
        selected: _previewDoc,
        onChanged: (v) => setState(() => _previewDoc = v),
      ),
      const SizedBox(height: 12),
      XSection(
        title: docs[_previewDoc].$2,
        subtitle: 'Tóm tắt dữ liệu xuất ra tệp .xlsm',
        padding: EdgeInsets.zero,
        child: InfoList([
          InfoRow('Số hợp đồng / Invoice', _contractNo.text, numeric: true),
          InfoRow('Bên bán (Party A)', seller),
          InfoRow('Bên mua (Party B)', _buyerName.text),
          InfoRow('Điều kiện giao', _shipTerm.text),
          InfoRow('Cảng đi → đến', '${_pol.text} → ${_pod.text}'),
          if (_previewDoc == 0 || _previewDoc == 5) ...[
            InfoRow('Tổng thùng', '$_totalCartons thùng', numeric: true),
            InfoRow('Tổng N.W / G.W', '${fmtQty(_totalNw)} / ${fmtQty(_totalGw)}', numeric: true),
          ],
          if (_previewDoc == 1 || _previewDoc == 2) ...[
            InfoRow('Tổng giá trị', fmtMoney(_totalAmount, 'USD'), numeric: true, valueColor: c.export),
            if (safeStr(_pack['sayAmountText']).isNotEmpty) InfoRow('Bằng chữ', safeStr(_pack['sayAmountText'])),
          ],
          if (_previewDoc == 3) ...[
            InfoRow('Container / Seal', '${_container.text} / ${_seal.text}'),
            InfoRow('Tên tiếng Hoa', _lots.map((l) => safeStr(l['chineseName'])).where((e) => e.isNotEmpty).join(', ')),
          ],
          if (_previewDoc == 4) ...[
            InfoRow('Số phiếu xuất', safeStr(_pack['deliveryNoteNo'], '—')),
            InfoRow('Biển số xe', safeStr(_pack['licensePlate'], '—')),
            InfoRow('Khách nhận', safeStr(_pack['deliveryCustomerName'], _buyerName.text)),
          ],
        ]),
      ),
    ]);
  }

  Widget _buildConfigTab(XColors c, {required bool canEdit, required bool canSync}) {
    return ListView(padding: Sp.page, children: [
      const FormGroupTitle('Bên bán (Party A) & vận chuyển'),
      XDropdown<String>(
        label: 'Hồ sơ công ty (Bên A)',
        value: _companyProfileId,
        items: [for (final p in _profiles) (safeStr(p['id']), safeStr(p['companyName']))],
        onChanged: !canEdit
            ? null
            : (v) => setState(() {
                  _companyProfileId = v;
                  _dirty = true;
                }),
      ),
      XTextField(controller: _contractNo, label: 'Số hợp đồng / Invoice', enabled: canEdit, onChanged: (_) => _markDirty()),
      XTextField(controller: _shipTerm, label: 'Shipping Term', enabled: canEdit, onChanged: (_) => _markDirty()),
      Row(children: [
        Expanded(child: XTextField(controller: _pol, label: 'Port of Loading', enabled: canEdit, onChanged: (_) => _markDirty())),
        const SizedBox(width: 10),
        Expanded(child: XTextField(controller: _pod, label: 'Port of Destination', enabled: canEdit, onChanged: (_) => _markDirty())),
      ]),
      Row(children: [
        Expanded(child: XTextField(controller: _container, label: 'Container No.', enabled: canEdit, onChanged: (_) => _markDirty())),
        const SizedBox(width: 10),
        Expanded(child: XTextField(controller: _seal, label: 'Seal No.', enabled: canEdit, onChanged: (_) => _markDirty())),
      ]),
      Row(children: [
        const Expanded(child: FormGroupTitle('Bên mua (Party B)')),
        if (canSync)
          TextButton.icon(
            onPressed: () => _runSync('/api/export-packs/${widget.shipmentId}/sync-buyer', 'đồng bộ từ khách hàng'),
            icon: const Icon(LucideIcons.refreshCw, size: 15),
            label: const Text('Đồng bộ từ KH'),
          ),
      ]),
      XTextField(controller: _buyerName, label: 'Tên công ty mua', enabled: canEdit, onChanged: (_) => _markDirty()),
      XTextField(controller: _buyerAddr, label: 'Địa chỉ', enabled: canEdit, maxLines: 2, onChanged: (_) => _markDirty()),
      XTextField(controller: _buyerRep, label: 'Người đại diện', enabled: canEdit, onChanged: (_) => _markDirty()),
      Row(children: [
        Expanded(child: XTextField(controller: _buyerBank, label: 'Ngân hàng', enabled: canEdit, onChanged: (_) => _markDirty())),
        const SizedBox(width: 10),
        Expanded(child: XTextField(controller: _buyerAcct, label: 'Số tài khoản', enabled: canEdit, onChanged: (_) => _markDirty())),
      ]),
      const FormGroupTitle('Điều khoản hợp đồng (Art. 2 – 4)'),
      XTextField(controller: _art2, label: safeStr(_pack['art2Title'], 'Article 2'), maxLines: 3, enabled: canEdit, onChanged: (_) => _markDirty()),
      XTextField(controller: _art3, label: safeStr(_pack['art3Title'], 'Article 3'), maxLines: 3, enabled: canEdit, onChanged: (_) => _markDirty()),
      XTextField(controller: _art4, label: safeStr(_pack['art4Title'], 'Article 4'), maxLines: 3, enabled: canEdit, onChanged: (_) => _markDirty()),
      if (canEdit)
        XSwitchRow(
          title: 'Lưu điều khoản này về hồ sơ khách hàng',
          value: _saveTermsToCustomer,
          onChanged: (v) => setState(() {
            _saveTermsToCustomer = v;
            _dirty = true;
          }),
        ),
    ]);
  }
}

class _LotEditorSheet extends StatefulWidget {
  final Map<String, dynamic> lot;
  final bool locked;
  final List<Map<String, dynamic>> specs;
  const _LotEditorSheet({required this.lot, required this.locked, required this.specs});

  @override
  State<_LotEditorSheet> createState() => _LotEditorSheetState();
}

class _LotEditorSheetState extends State<_LotEditorSheet> {
  late final _cnName = TextEditingController(text: safeStr(widget.lot['chineseName']));
  late final _belt = TextEditingController(text: safeStr(widget.lot['colorBelt']));
  late final _cone = TextEditingController(text: safeStr(widget.lot['colorCone']));
  late final _weightPerCone = TextEditingController(
      text: safeNum(widget.lot['weightPerCone']) > 0 ? '${safeNum(widget.lot['weightPerCone'])}' : '');
  late final _bulkNw = TextEditingController(text: '25');
  late final _bulkGw = TextEditingController(text: '27');
  late final _addCount = TextEditingController(text: '10');
  late List<Map<String, dynamic>> _cartons;

  @override
  void initState() {
    super.initState();
    _cartons = listOf(widget.lot['cartons']).map((c) => Map<String, dynamic>.from(c)).toList();
  }

  @override
  void dispose() {
    _cnName.dispose();
    _belt.dispose();
    _cone.dispose();
    _weightPerCone.dispose();
    _bulkNw.dispose();
    _bulkGw.dispose();
    _addCount.dispose();
    super.dispose();
  }

  void _applySpec() {
    final code = safeStr(widget.lot['itemCode']).toUpperCase();
    final match = widget.specs.firstWhere(
      (s) => safeStr(s['itemCode']).toUpperCase() == code || safeStr(s['productId']) == safeStr(widget.lot['productId']),
      orElse: () => const {},
    );
    if (match.isEmpty) {
      showSnack(context, 'Chưa có quy cách cũ cho mã $code', error: true);
      return;
    }
    setState(() {
      _cnName.text = safeStr(match['chineseName']);
      _belt.text = safeStr(match['colorBelt']);
      _cone.text = safeStr(match['colorCone']);
      final wpc = safeNum(match['weightPerCone']);
      if (wpc > 0) _weightPerCone.text = '$wpc';
    });
    showSnack(context, 'Đã điền quy cách từ đơn trước');
  }

  void _appendCartons() {
    final n = safeInt(_addCount.text, 1).clamp(1, 200);
    final nw = safeNum(_bulkNw.text, 25);
    final gw = safeNum(_bulkGw.text, 27);
    final maxNo = _cartons.fold(0, (m, c) => safeInt(c['cartonNo']) > m ? safeInt(c['cartonNo']) : m);
    setState(() {
      for (var i = 0; i < n; i++) {
        _cartons.add({
          'cartonNo': maxNo + i + 1,
          'sortOrder': _cartons.length + 1,
          'netWeight': nw,
          'grossWeight': gw,
          'colorBelt': _belt.text.trim(),
          'colorCone': _cone.text.trim(),
          'weightPerCone': safeNum(widget.lot['weightPerCone']),
        });
      }
    });
  }

  void _fillAllWeights() {
    final nw = safeNum(_bulkNw.text);
    final gw = safeNum(_bulkGw.text);
    if (nw <= 0) return;
    setState(() {
      for (final c in _cartons) {
        c['netWeight'] = nw;
        c['grossWeight'] = gw > 0 ? gw : nw + 2;
      }
    });
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return Column(children: [
      Expanded(
        child: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 20), children: [
          if (!widget.locked && widget.specs.isNotEmpty)
            Align(
              alignment: Alignment.centerRight,
              child: TextButton.icon(
                onPressed: _applySpec,
                icon: const Icon(LucideIcons.sparkles, size: 15),
                label: const Text('Điền quy cách cũ'),
              ),
            ),
          XTextField(controller: _cnName, label: 'Tên tiếng Hoa (首頁)', enabled: !widget.locked),
          Row(children: [
            Expanded(child: XTextField(controller: _belt, label: 'Màu đai (Belt)', enabled: !widget.locked)),
            const SizedBox(width: 10),
            Expanded(child: XTextField(controller: _cone, label: 'Màu lõi (Cone)', enabled: !widget.locked)),
          ]),
          XNumberField(
            controller: _weightPerCone,
            label: 'Trọng lượng / ống sợi (Weight/Cone)',
            suffixText: 'kg',
            enabled: !widget.locked,
          ),
          if (!widget.locked) ...[
            const FormGroupTitle('Thêm nhanh / điền hàng loạt'),
            Row(children: [
              Expanded(child: XNumberField(controller: _bulkNw, label: 'NW/thùng', suffixText: 'kg')),
              const SizedBox(width: 8),
              Expanded(child: XNumberField(controller: _bulkGw, label: 'GW/thùng', suffixText: 'kg')),
              const SizedBox(width: 8),
              SizedBox(width: 72, child: XNumberField(controller: _addCount, label: 'SL', integer: true)),
            ]),
            Row(children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: _appendCartons,
                  icon: const Icon(LucideIcons.plus, size: 15),
                  label: const Text('Thêm thùng'),
                ),
              ),
              const SizedBox(width: 8),
              Expanded(
                child: OutlinedButton(onPressed: _fillAllWeights, child: const Text('Áp NW/GW tất cả')),
              ),
            ]),
            const SizedBox(height: 12),
          ],
          FormGroupTitle('Danh sách thùng (${_cartons.length})'),
          for (var i = 0; i < _cartons.length; i++)
            XCard(
              margin: const EdgeInsets.only(bottom: 6),
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
              child: Row(children: [
                Text('#${safeInt(_cartons[i]['cartonNo'], i + 1)}',
                    style: AppTheme.num(size: 13.5, weight: FontWeight.w700, color: c.primary)),
                const SizedBox(width: 12),
                Expanded(
                  child: Text('NW ${fmtQty(_cartons[i]['netWeight'])} · GW ${fmtQty(_cartons[i]['grossWeight'])}',
                      style: AppTheme.num(size: 13, color: c.text)),
                ),
                if (!widget.locked)
                  IconButton(
                    tooltip: 'Xoá thùng',
                    icon: Icon(LucideIcons.trash2, size: 16, color: c.danger),
                    onPressed: () => setState(() => _cartons.removeAt(i)),
                  ),
              ]),
            ),
        ]),
      ),
      if (!widget.locked)
        XBottomBar(children: [
          XButton(
            label: 'Xong',
            icon: LucideIcons.check,
            onPressed: () {
              final next = Map<String, dynamic>.from(widget.lot);
              next['chineseName'] = _cnName.text.trim();
              next['colorBelt'] = _belt.text.trim();
              next['colorCone'] = _cone.text.trim();
              next['weightPerCone'] = safeNum(_weightPerCone.text);
              next['cartons'] = _cartons;
              Navigator.pop(context, next);
            },
          ),
        ]),
    ]);
  }
}
