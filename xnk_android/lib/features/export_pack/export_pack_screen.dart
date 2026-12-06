import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:open_filex/open_filex.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/widgets/common_widgets.dart';

class ExportPackScreen extends ConsumerStatefulWidget {
  final String shipmentId;
  final String shipmentCode;

  const ExportPackScreen({
    super.key,
    required this.shipmentId,
    required this.shipmentCode,
  });

  @override
  ConsumerState<ExportPackScreen> createState() => _ExportPackScreenState();
}

class _ExportPackScreenState extends ConsumerState<ExportPackScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabCtrl;
  bool _loading = true;
  bool _saving = false;
  bool _dirty = false;
  String? _error;

  Map<String, dynamic> _pack = {};
  List<Map<String, dynamic>> _lots = [];
  List<Map<String, dynamic>> _histories = [];
  List<Map<String, dynamic>> _companyProfiles = [];
  List<Map<String, dynamic>> _customerSpecs = [];
  List<Map<String, dynamic>> _salePrices = [];
  int _docPreviewIdx = 0;
  bool _saveTermsToCustomer = false;

  // Controllers for header/meta
  final _contractNoCtrl = TextEditingController();
  final _polCtrl = TextEditingController();
  final _podCtrl = TextEditingController();
  final _shipTermCtrl = TextEditingController();
  final _contCtrl = TextEditingController();
  final _sealCtrl = TextEditingController();
  final _buyerNameCtrl = TextEditingController();
  final _buyerAddrCtrl = TextEditingController();
  final _buyerBankCtrl = TextEditingController();
  final _buyerAcctCtrl = TextEditingController();
  final _buyerRepCtrl = TextEditingController();
  final _art2Ctrl = TextEditingController();
  final _art3Ctrl = TextEditingController();
  final _art4Ctrl = TextEditingController();

  bool get _isLocked => isShipmentCompleted(_pack['shipmentStatus']);

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 3, vsync: this);
    _load();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    _contractNoCtrl.dispose();
    _polCtrl.dispose();
    _podCtrl.dispose();
    _shipTermCtrl.dispose();
    _contCtrl.dispose();
    _sealCtrl.dispose();
    _buyerNameCtrl.dispose();
    _buyerAddrCtrl.dispose();
    _buyerBankCtrl.dispose();
    _buyerAcctCtrl.dispose();
    _buyerRepCtrl.dispose();
    _art2Ctrl.dispose();
    _art3Ctrl.dispose();
    _art4Ctrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = ref.read(apiClientProvider);
      final res = await Future.wait([
        api.get('/api/export-packs/${widget.shipmentId}'),
        api.get('/api/company-profiles'),
        api.get('/api/sale-prices'),
      ]);
      if (!mounted) return;
      final pack = extractMap(res[0]);
      _companyProfiles = extractList(res[1]);
      _salePrices = extractList(res[2]);
      _applyPack(pack);

      // Load per-(Customer + Product) spec suggestions
      try {
        final specRes = await api.get('/api/export-packs/customer-specs', query: {
          if (pack['customerId'] != null) 'customerId': pack['customerId'],
          if (safeStr(pack['buyerCompanyName']).isNotEmpty)
            'buyerName': pack['buyerCompanyName'],
          'excludeShipmentId': widget.shipmentId,
        });
        _customerSpecs = extractList(specRes);
      } catch (_) {}

      if (mounted) setState(() => _loading = false);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  void _applyPack(Map<String, dynamic> pack) {
    _pack = pack;
    _lots = ((pack['lots'] as List?) ?? [])
        .whereType<Map>()
        .map((l) {
          final m = Map<String, dynamic>.from(l);
          m['cartons'] = ((m['cartons'] as List?) ?? [])
              .whereType<Map>()
              .map((c) => Map<String, dynamic>.from(c))
              .toList();
          return m;
        })
        .toList();
    _histories = ((pack['uploadHistories'] as List?) ?? [])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();

    _contractNoCtrl.text = safeStr(pack['contractNo']);
    _polCtrl.text = safeStr(pack['portOfLoading']);
    _podCtrl.text = safeStr(pack['portOfDestination']);
    _shipTermCtrl.text = safeStr(pack['shippingTerm'], 'FOB');
    _contCtrl.text = safeStr(pack['containerNo']);
    _sealCtrl.text = safeStr(pack['sealNo']);
    _buyerNameCtrl.text = safeStr(pack['buyerCompanyName']);
    _buyerAddrCtrl.text = safeStr(pack['buyerAddress']);
    _buyerBankCtrl.text = safeStr(pack['buyerBankName']);
    _buyerAcctCtrl.text = safeStr(pack['buyerBankAccount']);
    _buyerRepCtrl.text = safeStr(pack['buyerRepresentative']);
    _art2Ctrl.text = safeStr(pack['art2Body']);
    _art3Ctrl.text = safeStr(pack['art3Body']);
    _art4Ctrl.text = safeStr(pack['art4Body']);
    _dirty = false;
  }

  int get _totalCartons =>
      _lots.fold(0, (s, l) => s + ((l['cartons'] as List?)?.length ?? 0));
  double get _totalNet => _lots.fold(0, (s, l) {
        final ctns = (l['cartons'] as List?) ?? [];
        return s + ctns.fold<double>(0, (cs, c) => cs + safeNum(c['netWeight']));
      });
  double get _totalGross => _lots.fold(0, (s, l) {
        final ctns = (l['cartons'] as List?) ?? [];
        return s + ctns.fold<double>(0, (cs, c) => cs + safeNum(c['grossWeight']));
      });
  double get _totalAmount => _lots.fold(0, (s, l) {
        final ctns = (l['cartons'] as List?) ?? [];
        final nw = ctns.fold<double>(0, (cs, c) => cs + safeNum(c['netWeight']));
        return s + nw * safeNum(l['unitPrice']);
      });

  Map<String, dynamic>? _findSpecSuggestion(Map<String, dynamic> lot) {
    final pid = safeStr(lot['productId']).toLowerCase();
    final sku = safeStr(lot['itemCode']).toLowerCase();
    for (final s in _customerSpecs) {
      if (pid.isNotEmpty && safeStr(s['productId']).toLowerCase() == pid) return s;
      if (sku.isNotEmpty && safeStr(s['itemCode']).toLowerCase() == sku) return s;
    }
    return null;
  }

  Future<void> _savePack() async {
    if (_isLocked) return;
    setState(() => _saving = true);
    try {
      final api = ref.read(apiClientProvider);
      final payload = <String, dynamic>{
        'companyProfileId': _pack['companyProfileId'],
        'contractNo': _contractNoCtrl.text.trim(),
        'documentDate': _pack['documentDate'] ?? DateTime.now().toUtc().toIso8601String(),
        'packingDate': _pack['packingDate'],
        'sailingDate': _pack['sailingDate'],
        'portOfLoading': _polCtrl.text.trim(),
        'portOfDestination': _podCtrl.text.trim(),
        'shippingTerm': _shipTermCtrl.text.trim(),
        'containerNo': _contCtrl.text.trim(),
        'sealNo': _sealCtrl.text.trim(),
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
        'buyerCompanyName': _buyerNameCtrl.text.trim(),
        'buyerAddress': _buyerAddrCtrl.text.trim(),
        'buyerTel': _pack['buyerTel'],
        'buyerFax': _pack['buyerFax'],
        'buyerBankAccount': _buyerAcctCtrl.text.trim(),
        'buyerBankName': _buyerBankCtrl.text.trim(),
        'buyerBankAddress': _pack['buyerBankAddress'],
        'buyerRepresentative': _buyerRepCtrl.text.trim(),
        'art2Title': _pack['art2Title'],
        'art2Body': _art2Ctrl.text.trim(),
        'art3Title': _pack['art3Title'],
        'art3Body': _art3Ctrl.text.trim(),
        'art4Title': _pack['art4Title'],
        'art4Body': _art4Ctrl.text.trim(),
        'notes': _pack['notes'],
        'saveTermsToCustomer': _saveTermsToCustomer,
        'lots': _lots.asMap().entries.map((e) {
          final l = e.value;
          final ctns = (l['cartons'] as List? ?? []);
          return {
            'id': l['id'],
            'shipmentItemId': l['shipmentItemId'],
            'productId': l['productId'],
            'lotOrder': e.key + 1,
            'goodsName': safeStr(l['goodsName']),
            'itemCode': safeStr(l['itemCode']),
            'chineseName': safeStr(l['chineseName']),
            'unitPrice': safeNum(l['unitPrice']),
            'colorBelt': safeStr(l['colorBelt']),
            'colorCone': safeStr(l['colorCone']),
            'weightPerCone': safeNum(l['weightPerCone']),
            'cartons': ctns.asMap().entries.map((ce) {
              final c = ce.value;
              return {
                'id': c['id'],
                'cartonNo': safeInt(c['cartonNo'], ce.key + 1),
                'sortOrder': ce.key + 1,
                'netWeight': safeNum(c['netWeight']),
                'grossWeight': safeNum(c['grossWeight']),
                'colorBelt': safeStr(c['colorBelt']),
                'colorCone': safeStr(c['colorCone']),
                'weightPerCone': safeNum(c['weightPerCone']),
              };
            }).toList(),
          };
        }).toList(),
      };

      final res = await api.put('/api/export-packs/${widget.shipmentId}', data: payload);
      final updated = extractMap(res);
      if (mounted) {
        setState(() {
          if (updated.isNotEmpty) _applyPack(updated);
          _dirty = false;
        });
        showXnkSnack(context, 'Đã lưu & đồng bộ 6 chứng từ xuất khẩu!', isSuccess: true);
      }
    } catch (e) {
      if (mounted) showXnkSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _downloadXlsm() async {
    try {
      showXnkSnack(context, 'Đang xuất tệp Excel .xlsm...');
      final f = await ref.read(apiClientProvider).downloadFile(
        '/api/export-packs/${widget.shipmentId}/download-xlsm',
        suggestedFileName: '${_contractNoCtrl.text.trim().isEmpty ? widget.shipmentCode : _contractNoCtrl.text.trim()}.xlsm',
      );
      await OpenFilex.open(f.path);
    } catch (e) {
      if (mounted) showXnkSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _uploadExcel() async {
    if (_isLocked) return;
    final picked = await FilePicker.platform.pickFiles(
      type: FileType.custom,
      allowedExtensions: ['xlsx', 'xlsm'],
    );
    if (picked == null || picked.files.isEmpty || picked.files.first.path == null) {
      return;
    }
    if (!mounted) return;
    try {
      showXnkSnack(context, 'Đang nạp dữ liệu từ Excel...');
      final res = await ref.read(apiClientProvider).uploadFile(
        '/api/export-packs/${widget.shipmentId}/upload-excel',
        filePath: picked.files.first.path!,
        fileName: picked.files.first.name,
      );
      final updated = extractMap(res);
      if (mounted) {
        if (updated.isNotEmpty) setState(() => _applyPack(updated));
        showXnkSnack(context, 'Đã nạp & đồng bộ bộ chứng từ từ Excel!', isSuccess: true);
      }
    } catch (e) {
      if (mounted) showXnkSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _openHistorySheet() async {
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => Padding(
        padding: const EdgeInsets.fromLTRB(18, 0, 18, 24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            XnkSheetHeader(
              icon: LucideIcons.history,
              title: 'Lịch sử Upload Excel (${_histories.length}/3)',
              subtitle: 'Tải về hoặc khôi phục lại phiên bản trước.',
            ),
            if (_histories.isEmpty)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 20),
                child: Center(child: Text('Chưa có bản Excel nào được tải lên')),
              )
            else
              ..._histories.map((h) => XnkCard(
                    margin: const EdgeInsets.only(bottom: 8),
                    child: Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text('v${h['versionNumber']} · ${safeStr(h['originalFileName'])}',
                                  style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                              Text(
                                '${safeInt(h['totalCartons'])} thùng · NW ${fmtQty(h['totalNetWeight'])} · ${fmtDateTime(h['uploadedAt'])}',
                                style: TextStyle(fontSize: 11.5, color: AppColors.muted(ctx)),
                              ),
                            ],
                          ),
                        ),
                        IconButton(
                          tooltip: 'Tải về',
                          icon: const Icon(Icons.download_rounded, size: 20),
                          onPressed: () async {
                            try {
                              final f = await ref.read(apiClientProvider).downloadFile(
                                '/api/export-packs/${widget.shipmentId}/history/${h['id']}/download',
                                suggestedFileName: safeStr(h['originalFileName'], 'backup.xlsm'),
                              );
                              await OpenFilex.open(f.path);
                            } catch (e) {
                              if (mounted) showXnkSnack(context, e.toString(), isError: true);
                            }
                          },
                        ),
                        if (!_isLocked)
                          IconButton(
                            tooltip: 'Khôi phục bản này',
                            icon: const Icon(Icons.restore_rounded, size: 20, color: AppColors.cobalt),
                            onPressed: () async {
                              Navigator.pop(ctx);
                              try {
                                final res = await ref.read(apiClientProvider).post(
                                  '/api/export-packs/${widget.shipmentId}/history/${h['id']}/restore',
                                );
                                final updated = extractMap(res);
                                if (mounted && updated.isNotEmpty) {
                                  setState(() => _applyPack(updated));
                                  showXnkSnack(context, 'Đã khôi phục phiên bản v${h['versionNumber']}',
                                      isSuccess: true);
                                }
                              } catch (e) {
                                if (mounted) showXnkSnack(context, e.toString(), isError: true);
                              }
                            },
                          ),
                      ],
                    ),
                  )),
          ],
        ),
      ),
    );
  }

  Future<void> _openAddLotSheet() async {
    final custId = safeStr(_pack['customerId']);
    final customerSales = _salePrices
        .where((sp) => custId.isEmpty || safeStr(sp['customerId']) == custId)
        .toList();
    String kw = '';
    Map<String, dynamic>? pickedSale;
    final cnCtrl = TextEditingController();
    final beltCtrl = TextEditingController();
    final coneCtrl = TextEditingController();
    final ctnCountCtrl = TextEditingController(text: '5');

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) {
          final filtered = customerSales.where((sp) {
            if (kw.isEmpty) return true;
            final hay =
                '${sp['outputSku']} ${sp['outputProductName']} ${sp['inputProductSku']} ${sp['inputProductName']}'
                    .toLowerCase();
            return hay.contains(kw.toLowerCase());
          }).toList();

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
                  const XnkSheetHeader(
                    icon: LucideIcons.layers,
                    title: 'Thêm dòng hàng (Lot)',
                    subtitle: 'Chọn mặt hàng từ bảng giá bán của khách.',
                  ),
                  TextField(
                    decoration: const InputDecoration(
                      hintText: 'Tìm mã SKU / tên sợi bán cho khách hàng này...',
                      prefixIcon: Icon(LucideIcons.search, size: 17),
                    ),
                    onChanged: (v) => setModal(() => kw = v),
                  ),
                  const SizedBox(height: 8),
                  Container(
                    constraints: const BoxConstraints(maxHeight: 180),
                    decoration: BoxDecoration(
                      border: Border.all(color: AppColors.border(ctx)),
                      borderRadius: BorderRadius.circular(10),
                    ),
                    child: filtered.isEmpty
                        ? const Padding(
                            padding: EdgeInsets.all(14),
                            child: Text('Không có mặt hàng bán cho khách hàng này'),
                          )
                        : ListView.separated(
                            shrinkWrap: true,
                            itemCount: filtered.length,
                            separatorBuilder: (_, _) =>
                                Divider(height: 1, color: AppColors.border(ctx)),
                            itemBuilder: (_, i) {
                              final sp = filtered[i];
                              final sel = pickedSale?['id'] == sp['id'];
                              return ListTile(
                                dense: true,
                                selected: sel,
                                selectedTileColor: AppColors.primarySoft(ctx),
                                title: Text(
                                  safeStr(sp['outputSku'], safeStr(sp['inputProductSku'])),
                                  style: AppTheme.mono(size: 12.5, weight: FontWeight.w700),
                                ),
                                subtitle: Text(
                                  safeStr(sp['outputProductName'], safeStr(sp['inputProductName'])),
                                  style: const TextStyle(fontSize: 12),
                                ),
                                trailing: Text(
                                  fmtMoney(sp['unitPrice'], safeStr(sp['currency'], 'USD'), 2),
                                  style: AppTheme.mono(size: 12, color: AppColors.emerald),
                                ),
                                onTap: () {
                                  setModal(() {
                                    pickedSale = sp;
                                    // Auto-suggest Chinese name / belt / cone from customer-specs!
                                    final sku = safeStr(sp['outputSku'], safeStr(sp['inputProductSku']))
                                        .toLowerCase();
                                    final spec = _customerSpecs.firstWhere(
                                      (cs) => safeStr(cs['itemCode']).toLowerCase() == sku,
                                      orElse: () => {},
                                    );
                                    if (spec.isNotEmpty) {
                                      cnCtrl.text = safeStr(spec['chineseName']);
                                      beltCtrl.text = safeStr(spec['colorBelt']);
                                      coneCtrl.text = safeStr(spec['colorCone']);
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
                        child: TextField(
                          controller: cnCtrl,
                          decoration: const InputDecoration(labelText: 'Tên tiếng Hoa (品名)'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: ctnCountCtrl,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(labelText: 'Số thùng tạo sẵn'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: beltCtrl,
                          decoration: const InputDecoration(labelText: 'Color Belt (打包帶)'),
                        ),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: TextField(
                          controller: coneCtrl,
                          decoration: const InputDecoration(labelText: 'Color Cone (管色)'),
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 16),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton(
                      onPressed: () {
                        if (pickedSale == null) {
                          showXnkSnack(context, 'Vui lòng chọn mặt hàng', isError: true);
                          return;
                        }
                        final count = safeInt(ctnCountCtrl.text, 1).clamp(1, 500);
                        int nextNo = 1;
                        for (final l in _lots) {
                          for (final c in (l['cartons'] as List? ?? [])) {
                            final n = safeInt(c['cartonNo']);
                            if (n >= nextNo) nextNo = n + 1;
                          }
                        }
                        final ctns = List.generate(
                          count,
                          (i) => <String, dynamic>{
                            'cartonNo': nextNo + i,
                            'sortOrder': i + 1,
                            'netWeight': 0.0,
                            'grossWeight': 0.0,
                            'colorBelt': beltCtrl.text.trim(),
                            'colorCone': coneCtrl.text.trim(),
                            'weightPerCone': 0.0,
                          },
                        );
                        setState(() {
                          _lots.add({
                            'goodsName': safeStr(
                                pickedSale!['outputProductName'],
                                safeStr(pickedSale!['inputProductName'])),
                            'itemCode': safeStr(
                                pickedSale!['outputSku'],
                                safeStr(pickedSale!['inputProductSku'])),
                            'unitPrice': safeNum(pickedSale!['unitPrice']),
                            'chineseName': cnCtrl.text.trim(),
                            'colorBelt': beltCtrl.text.trim(),
                            'colorCone': coneCtrl.text.trim(),
                            'weightPerCone': 0.0,
                            'cartons': ctns,
                          });
                          _dirty = true;
                        });
                        Navigator.pop(ctx);
                      },
                      child: const Text('Thêm dòng hàng & tạo thùng'),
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

  Future<void> _openEditLotCartonsSheet(int lotIdx) async {
    final lot = _lots[lotIdx];
    final cnCtrl = TextEditingController(text: safeStr(lot['chineseName']));
    final beltCtrl = TextEditingController(text: safeStr(lot['colorBelt']));
    final coneCtrl = TextEditingController(text: safeStr(lot['colorCone']));
    final addCountCtrl = TextEditingController(text: '5');
    final bulkNwCtrl = TextEditingController();
    final bulkGwCtrl = TextEditingController();
    final suggestion = _findSpecSuggestion(lot);

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) {
          final ctns = (lot['cartons'] as List<Map<String, dynamic>>);
          return DraggableScrollableSheet(
            initialChildSize: 0.88,
            minChildSize: 0.5,
            maxChildSize: 0.96,
            expand: false,
            builder: (_, scrollCtrl) => ListView(
              controller: scrollCtrl,
              padding: EdgeInsets.fromLTRB(
                16,
                0,
                16,
                MediaQuery.of(ctx).viewInsets.bottom + 24,
              ),
              children: [
                Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Expanded(
                      child: Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        children: [
                          MonoTag('Lô ${lotIdx + 1} · ${safeStr(lot['itemCode'])}'),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      '${fmtMoney(lot['unitPrice'], 'USD', 2)}/kg',
                      style: AppTheme.mono(size: 13, color: AppColors.emerald),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  safeStr(lot['goodsName']),
                  style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700),
                ),
                if (suggestion != null && !_isLocked) ...[
                  const SizedBox(height: 10),
                  Container(
                    padding: const EdgeInsets.all(10),
                    decoration: BoxDecoration(
                      color: AppColors.primarySoft(ctx),
                      borderRadius: BorderRadius.circular(10),
                      border: Border.all(
                        color: AppColors.primary(ctx).withValues(alpha: 0.3),
                      ),
                    ),
                    child: Row(
                      children: [
                        Icon(Icons.auto_awesome_rounded,
                            size: 18, color: AppColors.primary(ctx)),
                        const SizedBox(width: 8),
                        Expanded(
                          child: Text(
                            'Gợi ý lần xuất trước: 品名 "${safeStr(suggestion['chineseName'], '-')}" · Belt "${safeStr(suggestion['colorBelt'], '-')}" · Cone "${safeStr(suggestion['colorCone'], '-')}"',
                            style: const TextStyle(fontSize: 12),
                          ),
                        ),
                        TextButton(
                          onPressed: () {
                            setModal(() {
                              cnCtrl.text = safeStr(suggestion['chineseName']);
                              beltCtrl.text = safeStr(suggestion['colorBelt']);
                              coneCtrl.text = safeStr(suggestion['colorCone']);
                              lot['chineseName'] = cnCtrl.text;
                              lot['colorBelt'] = beltCtrl.text;
                              lot['colorCone'] = coneCtrl.text;
                              for (final c in ctns) {
                                c['colorBelt'] = beltCtrl.text;
                                c['colorCone'] = coneCtrl.text;
                              }
                            });
                            setState(() => _dirty = true);
                          },
                          child: const Text('Điền sẵn'),
                        ),
                      ],
                    ),
                  ),
                ],
                const SizedBox(height: 12),
                TextField(
                  controller: cnCtrl,
                  readOnly: _isLocked,
                  decoration: const InputDecoration(labelText: 'Tên tiếng Hoa (品名)'),
                  onChanged: (v) {
                    lot['chineseName'] = v;
                    setState(() => _dirty = true);
                  },
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: beltCtrl,
                        readOnly: _isLocked,
                        decoration: const InputDecoration(labelText: 'Color Belt (打包帶)'),
                        onChanged: (v) {
                          lot['colorBelt'] = v;
                          setState(() => _dirty = true);
                        },
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: coneCtrl,
                        readOnly: _isLocked,
                        decoration: const InputDecoration(labelText: 'Color Cone (管色)'),
                        onChanged: (v) {
                          lot['colorCone'] = v;
                          setState(() => _dirty = true);
                        },
                      ),
                    ),
                  ],
                ),
                if (!_isLocked) ...[
                  const SizedBox(height: 10),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    children: [
                      OutlinedButton.icon(
                        onPressed: () {
                          setModal(() {
                            for (final c in ctns) {
                              c['colorBelt'] = beltCtrl.text.trim();
                              c['colorCone'] = coneCtrl.text.trim();
                            }
                          });
                          setState(() => _dirty = true);
                          showXnkSnack(context, 'Đã áp Color Belt & Cone cho ${ctns.length} thùng',
                              isSuccess: true);
                        },
                        icon: const Icon(Icons.format_color_fill_rounded, size: 16),
                        label: const Text('Áp màu/ống cho cả lô'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  // Bulk NW/GW fill (mobile equivalent of Ctrl+D!)
                  Row(
                    children: [
                      Expanded(
                        child: TextField(
                          controller: bulkNwCtrl,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          decoration: const InputDecoration(labelText: 'Điền nhanh NW cả lô'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Expanded(
                        child: TextField(
                          controller: bulkGwCtrl,
                          keyboardType: const TextInputType.numberWithOptions(decimal: true),
                          decoration: const InputDecoration(labelText: 'Điền nhanh GW cả lô'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton.tonal(
                        onPressed: () {
                          final nw = double.tryParse(bulkNwCtrl.text);
                          final gw = double.tryParse(bulkGwCtrl.text);
                          setModal(() {
                            for (final c in ctns) {
                              if (nw != null) c['netWeight'] = nw;
                              if (gw != null) c['grossWeight'] = gw;
                            }
                          });
                          setState(() => _dirty = true);
                        },
                        child: const Text('Áp tất cả'),
                      ),
                    ],
                  ),
                  const SizedBox(height: 10),
                  Row(
                    children: [
                      SizedBox(
                        width: 90,
                        child: TextField(
                          controller: addCountCtrl,
                          keyboardType: TextInputType.number,
                          decoration: const InputDecoration(labelText: 'Thêm thùng'),
                        ),
                      ),
                      const SizedBox(width: 8),
                      FilledButton.tonalIcon(
                        onPressed: () {
                          final addN = safeInt(addCountCtrl.text, 1).clamp(1, 200);
                          int maxNo = ctns.isEmpty
                              ? 0
                              : ctns.map((c) => safeInt(c['cartonNo'])).reduce((a, b) => a > b ? a : b);
                          setModal(() {
                            for (int i = 1; i <= addN; i++) {
                              ctns.add({
                                'cartonNo': maxNo + i,
                                'sortOrder': ctns.length + 1,
                                'netWeight': ctns.isNotEmpty ? safeNum(ctns.last['netWeight']) : 0.0,
                                'grossWeight': ctns.isNotEmpty ? safeNum(ctns.last['grossWeight']) : 0.0,
                                'colorBelt': beltCtrl.text.trim(),
                                'colorCone': coneCtrl.text.trim(),
                                'weightPerCone': 0.0,
                              });
                            }
                          });
                          setState(() => _dirty = true);
                        },
                        icon: const Icon(Icons.add_box_outlined, size: 17),
                        label: const Text('Nối thêm thùng'),
                      ),
                    ],
                  ),
                ],
                const SizedBox(height: 14),
                Text('Danh sách thùng (${ctns.length} thùng)',
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
                const SizedBox(height: 8),
                ...ctns.asMap().entries.map((ce) {
                  final ci = ce.key;
                  final c = ce.value;
                  return Padding(
                    padding: const EdgeInsets.only(bottom: 8),
                    child: XnkCard(
                      padding: const EdgeInsets.all(10),
                      child: Row(
                        children: [
                          SizedBox(
                            width: 44,
                            child: Text(
                              '#${safeInt(c['cartonNo'], ci + 1)}',
                              style: AppTheme.mono(size: 12.5, weight: FontWeight.w700),
                            ),
                          ),
                          Expanded(
                            child: TextFormField(
                              key: ValueKey('nw_${lotIdx}_${ci}_${c['netWeight']}'),
                              initialValue: safeNum(c['netWeight']).toString(),
                              readOnly: _isLocked,
                              keyboardType: const TextInputType.numberWithOptions(decimal: true),
                              style: AppTheme.mono(size: 12.5),
                              decoration: const InputDecoration(labelText: 'NW (kg)'),
                              onChanged: (v) {
                                c['netWeight'] = safeNum(v);
                                setState(() => _dirty = true);
                              },
                            ),
                          ),
                          const SizedBox(width: 8),
                          Expanded(
                            child: TextFormField(
                              key: ValueKey('gw_${lotIdx}_${ci}_${c['grossWeight']}'),
                              initialValue: safeNum(c['grossWeight']).toString(),
                              readOnly: _isLocked,
                              keyboardType: const TextInputType.numberWithOptions(decimal: true),
                              style: AppTheme.mono(size: 12.5),
                              decoration: const InputDecoration(labelText: 'GW (kg)'),
                              onChanged: (v) {
                                c['grossWeight'] = safeNum(v);
                                setState(() => _dirty = true);
                              },
                            ),
                          ),
                          if (!_isLocked)
                            IconButton(
                              icon: const Icon(Icons.close_rounded,
                                  size: 18, color: AppColors.crimson),
                              onPressed: () {
                                setModal(() => ctns.removeAt(ci));
                                setState(() => _dirty = true);
                              },
                            ),
                        ],
                      ),
                    ),
                  );
                }),
                const SizedBox(height: 12),
                FilledButton(
                  onPressed: () => Navigator.pop(ctx),
                  child: const Text('Xong'),
                ),
              ],
            ),
          );
        },
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.canvas(context),
      appBar: AppBar(
        title: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Bộ Chứng Từ Xuất Khẩu', style: TextStyle(fontSize: 15.5)),
            Text(
              '${widget.shipmentCode}${_dirty ? ' · Chưa lưu' : ''}',
              style: AppTheme.mono(
                size: 11.2,
                color: _dirty
                    ? const Color(0xFFFBBF24)
                    : const Color(0xFF9EC0E2),
              ),
            ),
          ],
        ),
        actions: [
          if (!_loading && _error == null && !_isLocked)
            Padding(
              padding: const EdgeInsets.only(right: 10),
              child: FilledButton.icon(
                style: FilledButton.styleFrom(
                  backgroundColor: AppColors.emerald,
                  minimumSize: const Size(0, 36),
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                ),
                onPressed: _saving ? null : _savePack,
                icon: _saving
                    ? const SizedBox(
                        width: 14,
                        height: 14,
                        child: CircularProgressIndicator(
                            strokeWidth: 2, color: Colors.white),
                      )
                    : const Icon(LucideIcons.check, size: 15),
                label: const Text('Lưu', style: TextStyle(fontSize: 12.5)),
              ),
            ),
        ],
        bottom: _loading || _error != null
            ? null
            : TabBar(
                controller: _tabCtrl,
                tabs: const [
                  Tab(text: 'Detail PL (Thùng)'),
                  Tab(text: 'Xem 6 chứng từ'),
                  Tab(text: 'Thông số & A/B'),
                ],
              ),
      ),
      body: _loading
          ? const XnkShimmerList(count: 4, itemHeight: 110)
          : _error != null
              ? ErrorRetryView(message: _error!, onRetry: _load)
              : Column(
                  children: [
                    // Summary + Excel Actions Strip
                    Container(
                      color: AppColors.surface(context),
                      padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
                      child: Column(
                        children: [
                          Row(
                            mainAxisAlignment: MainAxisAlignment.spaceBetween,
                            children: [
                              _miniSum('Thùng', '$_totalCartons'),
                              _miniSum('NW (kg)', fmtQty(_totalNet, unit: '')),
                              _miniSum('GW (kg)', fmtQty(_totalGross, unit: '')),
                              _miniSum('Trị giá', fmtMoney(_totalAmount, 'USD'),
                                  color: AppColors.emerald),
                            ],
                          ),
                          const SizedBox(height: 10),
                          SingleChildScrollView(
                            scrollDirection: Axis.horizontal,
                            child: Row(
                              children: [
                                OutlinedButton.icon(
                                  onPressed: _downloadXlsm,
                                  icon: const Icon(LucideIcons.fileSpreadsheet, size: 15.5),
                                  label: const Text('Tải .xlsm'),
                                ),
                                const SizedBox(width: 8),
                                if (!_isLocked) ...[
                                  OutlinedButton.icon(
                                    onPressed: _uploadExcel,
                                    icon: const Icon(LucideIcons.upload, size: 15.5),
                                    label: const Text('Upload Excel'),
                                  ),
                                  const SizedBox(width: 8),
                                ],
                                OutlinedButton.icon(
                                  onPressed: _openHistorySheet,
                                  icon: const Icon(LucideIcons.history, size: 15.5),
                                  label: Text('Lịch sử (${_histories.length}/3)'),
                                ),
                              ],
                            ),
                          ),
                        ],
                      ),
                    ),
                    Divider(height: 1, color: AppColors.border(context)),
                    Expanded(
                      child: TabBarView(
                        controller: _tabCtrl,
                        children: [
                          _buildDetailLotsTab(),
                          _buildSixDocsPreviewTab(),
                          _buildMetaPartyTab(),
                        ],
                      ),
                    ),
                  ],
                ),
    );
  }

  Widget _miniSum(String label, String val, {Color? color}) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: TextStyle(fontSize: 11, color: AppColors.muted(context))),
        Text(
          val,
          style: AppTheme.mono(
            size: 13.5,
            weight: FontWeight.w700,
            color: color ?? AppColors.text(context),
          ),
        ),
      ],
    );
  }

  Widget _buildDetailLotsTab() {
    return ListView(
      padding: const EdgeInsets.fromLTRB(14, 12, 14, 32),
      children: [
        if (!_isLocked)
          Padding(
            padding: const EdgeInsets.only(bottom: 12),
            child: Row(
              children: [
                Expanded(
                  child: FilledButton.tonalIcon(
                    onPressed: _openAddLotSheet,
                    icon: const Icon(Icons.add_rounded, size: 18),
                    label: const Text('Thêm dòng hàng'),
                  ),
                ),
                const SizedBox(width: 8),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () async {
                      try {
                        final res = await ref.read(apiClientProvider).post(
                          '/api/export-packs/${widget.shipmentId}/sync-items-from-shipment',
                        );
                        final updated = extractMap(res);
                        if (mounted && updated.isNotEmpty) {
                          setState(() => _applyPack(updated));
                          showXnkSnack(context, 'Đã đồng bộ hàng từ Lô XK', isSuccess: true);
                        }
                      } catch (e) {
                        if (mounted) showXnkSnack(context, e.toString(), isError: true);
                      }
                    },
                    icon: const Icon(Icons.sync_rounded, size: 17),
                    label: const Text('Đồng bộ Lô XK'),
                  ),
                ),
              ],
            ),
          ),
        if (_lots.isEmpty)
          const XnkCard(
            child: EmptyPlaceholder(
              icon: Icons.inventory_outlined,
              title: 'Chưa có dòng hàng trong Detail Packing List',
              subtitle: 'Bấm "Thêm dòng hàng" hoặc "Đồng bộ Lô XK".',
            ),
          )
        else
          ..._lots.asMap().entries.map((e) {
            final idx = e.key;
            final l = e.value;
            final ctns = (l['cartons'] as List? ?? []);
            final nw = ctns.fold<double>(0, (s, c) => s + safeNum(c['netWeight']));
            final gw = ctns.fold<double>(0, (s, c) => s + safeNum(c['grossWeight']));
            final amt = nw * safeNum(l['unitPrice']);
            return XnkCard(
              margin: const EdgeInsets.only(bottom: 10),
              onTap: () => _openEditLotCartonsSheet(idx),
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
                            MonoTag('Lô ${idx + 1} · ${safeStr(l['itemCode'])}'),
                            StatusPill(label: '${ctns.length} thùng', color: AppColors.cobalt),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        fmtMoney(amt, 'USD'),
                        style: AppTheme.mono(
                          size: 13.5,
                          weight: FontWeight.w700,
                          color: AppColors.emerald,
                        ),
                      ),
                      if (!_isLocked)
                        IconButton(
                          icon: const Icon(Icons.delete_outline_rounded,
                              size: 18, color: AppColors.crimson),
                          visualDensity: VisualDensity.compact,
                          constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                          padding: EdgeInsets.zero,
                          onPressed: () {
                            setState(() {
                              _lots.removeAt(idx);
                              _dirty = true;
                            });
                          },
                        ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    safeStr(l['goodsName']),
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 6),
                  Wrap(
                    spacing: 10,
                    runSpacing: 4,
                    children: [
                      Text('品名: ${safeStr(l['chineseName'], '—')}',
                          style: TextStyle(fontSize: 12, color: AppColors.textSub(context))),
                      Text('Belt: ${safeStr(l['colorBelt'], '—')}',
                          style: TextStyle(fontSize: 12, color: AppColors.textSub(context))),
                      Text('Cone: ${safeStr(l['colorCone'], '—')}',
                          style: TextStyle(fontSize: 12, color: AppColors.textSub(context))),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          'NW: ${fmtQty(nw)} · GW: ${fmtQty(gw)} · Giá: ${fmtMoney(l['unitPrice'], 'USD', 2)}/kg',
                          style: AppTheme.mono(size: 11.5, color: AppColors.muted(context)),
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        'Sửa thùng ›',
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
          }),
      ],
    );
  }

  Widget _buildSixDocsPreviewTab() {
    const titles = [
      'Packing List',
      'Commercial Invoice',
      'Sales Contract',
      '首頁 (Đài Loan)',
      'Phiếu Xuất Kho',
    ];
    final partyA = _pack['companyProfile'] is Map
        ? Map<String, dynamic>.from(_pack['companyProfile'])
        : <String, dynamic>{};

    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          child: Row(
            children: List.generate(titles.length, (i) {
              return Padding(
                padding: const EdgeInsets.only(right: 8),
                child: ChoiceChip(
                  label: Text(titles[i]),
                  selected: _docPreviewIdx == i,
                  onSelected: (_) => setState(() => _docPreviewIdx = i),
                ),
              );
            }),
          ),
        ),
        const SizedBox(height: 12),
        XnkCard(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                titles[_docPreviewIdx].toUpperCase(),
                style: TextStyle(
                  fontSize: 16,
                  fontWeight: FontWeight.w800,
                  color: AppColors.primary(context),
                ),
              ),
              const SizedBox(height: 8),
              KeyValueRow(label: 'Seller (Bên A)', value: safeStr(partyA['companyName'], '—')),
              KeyValueRow(label: 'Buyer (Bên B)', value: _buyerNameCtrl.text),
              KeyValueRow(label: 'No. / Contract', value: _contractNoCtrl.text, mono: true),
              KeyValueRow(label: 'Date', value: fmtDate(_pack['documentDate']), mono: true),
              KeyValueRow(label: 'From → To', value: '${_polCtrl.text} → ${_podCtrl.text}'),
              KeyValueRow(label: 'Term', value: _shipTermCtrl.text, mono: true),
              if (_contCtrl.text.isNotEmpty || _sealCtrl.text.isNotEmpty)
                KeyValueRow(
                  label: 'Cont / Seal',
                  value: '${_contCtrl.text} / ${_sealCtrl.text}',
                  mono: true,
                ),
              const Divider(height: 20),
              ..._lots.asMap().entries.map((e) {
                final l = e.value;
                final ctns = (l['cartons'] as List? ?? []);
                final nw = ctns.fold<double>(0, (s, c) => s + safeNum(c['netWeight']));
                final gw = ctns.fold<double>(0, (s, c) => s + safeNum(c['grossWeight']));
                final amt = nw * safeNum(l['unitPrice']);
                return Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        '${e.key + 1}. ${_docPreviewIdx == 3 ? safeStr(l['chineseName'], safeStr(l['goodsName'])) : safeStr(l['goodsName'])}',
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                      ),
                      const SizedBox(height: 3),
                      Text(
                        '${ctns.length} CTNS · NW ${fmtQty(nw)} · GW ${fmtQty(gw)} · ${fmtMoney(l['unitPrice'], 'USD', 2)}/kg = ${fmtMoney(amt, 'USD')}',
                        style: AppTheme.mono(size: 11.5, color: AppColors.textSub(context)),
                      ),
                    ],
                  ),
                );
              }),
              const Divider(height: 20),
              KeyValueRow(
                label: 'TỔNG CỘNG',
                value: '$_totalCartons CTNS · ${fmtQty(_totalNet)} · ${fmtMoney(_totalAmount, 'USD')}',
                mono: true,
                valueColor: AppColors.emerald,
              ),
              if (_docPreviewIdx == 1 || _docPreviewIdx == 2) ...[
                const SizedBox(height: 6),
                Text(
                  'SAY TOTAL: ${safeStr(_pack['sayAmountText'], '—')}',
                  style: TextStyle(
                      fontSize: 11.5,
                      fontStyle: FontStyle.italic,
                      color: AppColors.muted(context)),
                ),
              ],
              if (_docPreviewIdx == 2) ...[
                const Divider(height: 20),
                const Text('Điều khoản Hợp đồng (Art. 2 – Art. 4)',
                    style: TextStyle(fontWeight: FontWeight.w700, fontSize: 13)),
                const SizedBox(height: 6),
                if (_art2Ctrl.text.isNotEmpty) Text('• ${_art2Ctrl.text}', style: const TextStyle(fontSize: 12)),
                if (_art3Ctrl.text.isNotEmpty) Text('• ${_art3Ctrl.text}', style: const TextStyle(fontSize: 12)),
                if (_art4Ctrl.text.isNotEmpty) Text('• ${_art4Ctrl.text}', style: const TextStyle(fontSize: 12)),
              ],
            ],
          ),
        ),
      ],
    );
  }

  Widget _buildMetaPartyTab() {
    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        XnkCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Thông số Chứng từ & Vận tải',
                  style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
              const SizedBox(height: 12),
              if (_companyProfiles.isNotEmpty) ...[
                DropdownButtonFormField<String>(
                  initialValue: _companyProfiles
                          .any((c) => safeStr(c['id']) == safeStr(_pack['companyProfileId']))
                      ? safeStr(_pack['companyProfileId'])
                      : null,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Công ty Bên A (Seller)'),
                  items: _companyProfiles
                      .map((c) => DropdownMenuItem(
                            value: safeStr(c['id']),
                            child: Text(safeStr(c['companyName']),
                                overflow: TextOverflow.ellipsis),
                          ))
                      .toList(),
                  onChanged: _isLocked
                      ? null
                      : (v) => setState(() {
                            _pack['companyProfileId'] = v;
                            _dirty = true;
                          }),
                ),
                const SizedBox(height: 10),
              ],
              TextField(
                controller: _contractNoCtrl,
                readOnly: _isLocked,
                style: AppTheme.mono(size: 13),
                decoration: const InputDecoration(labelText: 'Mã HĐ / INV / PL'),
                onChanged: (_) => setState(() => _dirty = true),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _polCtrl,
                      readOnly: _isLocked,
                      decoration: const InputDecoration(labelText: 'Cảng đi (POL)'),
                      onChanged: (_) => setState(() => _dirty = true),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: _podCtrl,
                      readOnly: _isLocked,
                      decoration: const InputDecoration(labelText: 'Cảng đích (POD)'),
                      onChanged: (_) => setState(() => _dirty = true),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _shipTermCtrl,
                      readOnly: _isLocked,
                      decoration: const InputDecoration(labelText: 'Shipping Term'),
                      onChanged: (_) => setState(() => _dirty = true),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: _contCtrl,
                      readOnly: _isLocked,
                      decoration: const InputDecoration(labelText: 'Container No'),
                      onChanged: (_) => setState(() => _dirty = true),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: _sealCtrl,
                      readOnly: _isLocked,
                      decoration: const InputDecoration(labelText: 'Seal No'),
                      onChanged: (_) => setState(() => _dirty = true),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        XnkCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                mainAxisAlignment: MainAxisAlignment.spaceBetween,
                children: [
                  const Text('Thông tin Bên B (Buyer)',
                      style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
                  if (!_isLocked)
                    TextButton(
                      onPressed: () async {
                        try {
                          final res = await ref.read(apiClientProvider).post(
                            '/api/export-packs/${widget.shipmentId}/sync-buyer',
                          );
                          final updated = extractMap(res);
                          if (mounted && updated.isNotEmpty) {
                            setState(() => _applyPack(updated));
                            showXnkSnack(context, 'Đã đồng bộ Bên B từ hồ sơ Khách hàng',
                                isSuccess: true);
                          }
                        } catch (e) {
                          if (mounted) showXnkSnack(context, e.toString(), isError: true);
                        }
                      },
                      child: const Text('Đồng bộ từ KH'),
                    ),
                ],
              ),
              const SizedBox(height: 8),
              TextField(
                controller: _buyerNameCtrl,
                readOnly: _isLocked,
                decoration: const InputDecoration(labelText: 'Tên công ty mua'),
                onChanged: (_) => setState(() => _dirty = true),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _buyerAddrCtrl,
                readOnly: _isLocked,
                maxLines: 2,
                decoration: const InputDecoration(labelText: 'Địa chỉ Buyer'),
                onChanged: (_) => setState(() => _dirty = true),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _buyerBankCtrl,
                readOnly: _isLocked,
                decoration: const InputDecoration(labelText: 'Ngân hàng Bên B'),
                onChanged: (_) => setState(() => _dirty = true),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _buyerAcctCtrl,
                      readOnly: _isLocked,
                      decoration: const InputDecoration(labelText: 'Số TK Bên B'),
                      onChanged: (_) => setState(() => _dirty = true),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: _buyerRepCtrl,
                      readOnly: _isLocked,
                      decoration: const InputDecoration(labelText: 'Người đại diện'),
                      onChanged: (_) => setState(() => _dirty = true),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
              TextField(
                controller: _art2Ctrl,
                readOnly: _isLocked,
                maxLines: 2,
                decoration: const InputDecoration(labelText: 'Điều khoản 2 (Payment)'),
                onChanged: (_) => setState(() => _dirty = true),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _art3Ctrl,
                readOnly: _isLocked,
                maxLines: 2,
                decoration: const InputDecoration(labelText: 'Điều khoản 3 (Shipment)'),
                onChanged: (_) => setState(() => _dirty = true),
              ),
              const SizedBox(height: 10),
              TextField(
                controller: _art4Ctrl,
                readOnly: _isLocked,
                maxLines: 2,
                decoration: const InputDecoration(labelText: 'Điều khoản 4 (Quality/Claim)'),
                onChanged: (_) => setState(() => _dirty = true),
              ),
              if (!_isLocked)
                SwitchListTile.adaptive(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Lưu điều khoản & ngân hàng về hồ sơ Khách hàng',
                      style: TextStyle(fontSize: 13)),
                  value: _saveTermsToCustomer,
                  onChanged: (v) => setState(() {
                    _saveTermsToCustomer = v;
                    _dirty = true;
                  }),
                ),
            ],
          ),
        ),
      ],
    );
  }
}
