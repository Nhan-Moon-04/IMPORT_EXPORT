import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:open_filex/open_filex.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/widgets/common_widgets.dart';
import '../shipments/shipment_detail_screen.dart';

class DocsHubScreen extends ConsumerStatefulWidget {
  const DocsHubScreen({super.key});

  @override
  ConsumerState<DocsHubScreen> createState() => _DocsHubScreenState();
}

class _DocsHubScreenState extends ConsumerState<DocsHubScreen> {
  // 0: Hợp đồng (SC), 1: Hóa đơn, 2: Packing List, 3: Vận đơn B/L, 4: C/O, 5: Tờ khai HQ, 6: Kho tài liệu
  int _tab = 0;
  final _searchCtrl = TextEditingController();
  bool _loading = true;
  String? _error;

  List<Map<String, dynamic>> _invoices = [];
  List<Map<String, dynamic>> _packingLists = [];
  List<Map<String, dynamic>> _shipments = [];
  List<Map<String, dynamic>> _declarations = [];
  List<Map<String, dynamic>> _documents = [];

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
        api.get('/api/invoices', query: {'pageSize': 250}, forceRefresh: force),
        api.get('/api/packinglists', query: {'pageSize': 250}, forceRefresh: force),
        api.get('/api/shipments', query: {'pageSize': 250}, forceRefresh: force),
        api.get('/api/customsdeclarations', query: {'pageSize': 250}, forceRefresh: force),
        api.get('/api/documents', query: {'pageSize': 250}, forceRefresh: force),
      ]);
      if (!mounted) return;
      setState(() {
        _invoices = extractList(res[0]);
        _packingLists = extractList(res[1]);
        _shipments = extractList(res[2]);
        _declarations = extractList(res[3]);
        _documents = extractList(res[4]);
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

  String _docTypeLabel(dynamic raw) {
    final s = safeStr(raw).toLowerCase();
    if (s.contains('contract')) return 'Hợp đồng (SC)';
    if (s.contains('proforma')) return 'Proforma Invoice';
    if (s.contains('debit')) return 'Debit Note';
    if (s.contains('packing')) return 'Packing List';
    if (s.contains('commercial') || s.contains('invoice')) return 'Commercial Invoice';
    return safeStr(raw, 'Chứng từ');
  }

  Future<void> _openInvoiceDetail(Map<String, dynamic> summary) async {
    try {
      final res = await ref.read(apiClientProvider).get('/api/invoices/${summary['id']}');
      final inv = extractMap(res);
      if (!mounted) return;
      final curr = safeStr(inv['currency'], 'USD');
      final items = (inv['items'] as List? ?? [])
          .whereType<Map>()
          .map((e) => Map<String, dynamic>.from(e))
          .toList();

      await showModalBottomSheet<void>(
        context: context,
        isScrollControlled: true,
        showDragHandle: true,
        builder: (ctx) => DraggableScrollableSheet(
          initialChildSize: 0.85,
          minChildSize: 0.5,
          maxChildSize: 0.95,
          expand: false,
          builder: (_, scrollCtrl) => ListView(
            controller: scrollCtrl,
            padding: const EdgeInsets.fromLTRB(18, 0, 18, 28),
            children: [
              Row(
                children: [
                  Expanded(
                    child: Wrap(
                      spacing: 6,
                      runSpacing: 4,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        MonoTag(safeStr(inv['invoiceNumber'])),
                        StatusPill(
                          label: _docTypeLabel(inv['type']),
                          color: AppColors.cobalt,
                        ),
                      ],
                    ),
                  ),
                  if (inv['shipmentId'] != null)
                    TextButton.icon(
                      onPressed: () {
                        Navigator.pop(ctx);
                        pushXnkScreen(
                          context,
                          ShipmentDetailScreen(
                              shipmentId: safeStr(inv['shipmentId'])),
                        );
                      },
                      icon: const Icon(LucideIcons.externalLink, size: 14),
                      label: Text(safeStr(inv['shipmentCode'], 'Mở lô')),
                    ),
                ],
              ),
              const SizedBox(height: 12),
              XnkCard(
                color: AppColors.subtle(ctx),
                child: Column(
                  children: [
                    KeyValueRow(label: 'Đối tác', value: safeStr(inv['partnerName'], '—')),
                    KeyValueRow(label: 'Ngày lập', value: fmtDate(inv['invoiceDate']), mono: true),
                    KeyValueRow(label: 'Thanh toán', value: safeStr(inv['paymentTerms'], 'Theo HĐ')),
                    KeyValueRow(
                      label: 'Tổng giá trị',
                      value: fmtMoney(inv['totalValue'], curr),
                      mono: true,
                      valueColor: AppColors.primary(ctx),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 16),
              Text('Danh sách mặt hàng (${items.length})',
                  style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
              const SizedBox(height: 8),
              if (items.isEmpty)
                const Text('Không có chi tiết mặt hàng')
              else
                XnkCard(
                  padding: EdgeInsets.zero,
                  child: Column(
                    children: items.asMap().entries.map((e) {
                      final it = e.value;
                      final qty = safeNum(it['quantity']);
                      final price = safeNum(it['unitPrice']);
                      final amt = safeNum(it['amount'], qty * price);
                      return Column(
                        children: [
                          if (e.key > 0) Divider(height: 1, color: AppColors.border(ctx)),
                          Padding(
                            padding: const EdgeInsets.all(13),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Expanded(
                                      child: Wrap(
                                        spacing: 6,
                                        children: [
                                          MonoTag(safeStr(it['productCode'], '#${e.key + 1}')),
                                        ],
                                      ),
                                    ),
                                    const SizedBox(width: 8),
                                    Text(
                                      fmtMoney(amt, curr),
                                      style: AppTheme.mono(
                                        size: 13.5,
                                        weight: FontWeight.w700,
                                        color: AppColors.emerald,
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                Text(
                                  safeStr(it['productName'], safeStr(it['description'], '—')),
                                  style: TextStyle(
                                    fontSize: 12.5,
                                    fontWeight: FontWeight.w500,
                                    color: AppColors.text(ctx),
                                    height: 1.4,
                                  ),
                                ),
                                const SizedBox(height: 5),
                                Text(
                                  '${fmtQty(qty, unit: safeStr(it['unit'], 'kg'))} × ${fmtMoney(price, curr, 4)}',
                                  style: AppTheme.mono(
                                      size: 11.5,
                                      weight: FontWeight.w500,
                                      color: AppColors.muted(ctx)),
                                ),
                              ],
                            ),
                          ),
                        ],
                      );
                    }).toList(),
                  ),
                ),
            ],
          ),
        ),
      );
    } catch (e) {
      if (mounted) showXnkSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _openCreateDeclarationSheet({Map<String, dynamic>? existing}) async {
    final isEdit = existing != null;
    final numCtrl = TextEditingController(text: safeStr(existing?['declarationNumber']));
    final typeCtrl = TextEditingController(text: safeStr(existing?['declarationType'], 'E21 / A11'));
    final branchCtrl = TextEditingController(text: safeStr(existing?['customsBranch'], '02IK'));
    final noteCtrl = TextEditingController(text: safeStr(existing?['notes']));
    String? shipmentId = existing?['shipmentId']?.toString();
    int status = safeInt(existing?['status'], 0);
    DateTime date = DateTime.tryParse(safeStr(existing?['declarationDate'])) ?? DateTime.now();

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
                  icon: LucideIcons.fileCheck,
                  title: isEdit ? 'Sửa Tờ khai Hải quan' : 'Thêm Tờ khai Hải quan',
                  subtitle: 'Khai báo số VNACCS, loại hình và phân luồng.',
                ),
                DropdownButtonFormField<String>(
                  initialValue: _shipments.any((s) => safeStr(s['id']) == shipmentId)
                      ? shipmentId
                      : null,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Lô hàng liên kết *'),
                  items: _shipments
                      .map((s) => DropdownMenuItem(
                            value: safeStr(s['id']),
                            child: Text(
                              '${safeStr(s['shipmentCode'])} — ${safeStr(s['supplierName'], safeStr(s['customerName']))}',
                              overflow: TextOverflow.ellipsis,
                            ),
                          ))
                      .toList(),
                  onChanged: (v) => setModal(() => shipmentId = v),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: numCtrl,
                  style: AppTheme.mono(size: 13.5),
                  decoration: const InputDecoration(labelText: 'Số tờ khai VNACCS *'),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: typeCtrl,
                        decoration: const InputDecoration(labelText: 'Loại hình (A11/E21/B11)'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: branchCtrl,
                        decoration: const InputDecoration(labelText: 'Chi cục HQ'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: DropdownButtonFormField<int>(
                        initialValue: status,
                        decoration: const InputDecoration(labelText: 'Phân luồng'),
                        items: const [
                          DropdownMenuItem(value: 0, child: Text('Luồng Xanh')),
                          DropdownMenuItem(value: 1, child: Text('Luồng Vàng')),
                          DropdownMenuItem(value: 2, child: Text('Luồng Đỏ')),
                          DropdownMenuItem(value: 3, child: Text('Đã thông quan')),
                        ],
                        onChanged: (v) => setModal(() => status = v ?? 0),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: InkWell(
                        onTap: () async {
                          final picked = await showDatePicker(
                            context: context,
                            initialDate: date,
                            firstDate: DateTime(2020),
                            lastDate: DateTime(2035),
                          );
                          if (picked != null) setModal(() => date = picked);
                        },
                        child: InputDecorator(
                          decoration: const InputDecoration(labelText: 'Ngày đăng ký'),
                          child: Text(fmtDate(date.toIso8601String()),
                              style: AppTheme.mono(size: 13)),
                        ),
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
                      if (shipmentId == null || numCtrl.text.trim().isEmpty) {
                        showXnkSnack(context, 'Vui lòng chọn lô hàng và nhập số tờ khai',
                            isError: true);
                        return;
                      }
                      final payload = {
                        'shipmentId': shipmentId,
                        'declarationNumber': numCtrl.text.trim(),
                        'declarationDate': date.toUtc().toIso8601String(),
                        'declarationType': typeCtrl.text.trim(),
                        'customsBranch': branchCtrl.text.trim(),
                        'status': status,
                        'notes': noteCtrl.text.trim(),
                      };
                      try {
                        final api = ref.read(apiClientProvider);
                        if (isEdit) {
                          await api.put('/api/customsdeclarations/${existing['id']}', data: payload);
                        } else {
                          await api.post('/api/customsdeclarations', data: payload);
                        }
                        if (ctx.mounted) Navigator.pop(ctx);
                        if (mounted) {
                          showXnkSnack(context, 'Đã lưu tờ khai hải quan', isSuccess: true);
                          _load();
                        }
                      } catch (e) {
                        if (mounted) showXnkSnack(context, e.toString(), isError: true);
                      }
                    },
                    child: const Text('Lưu tờ khai'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  Future<void> _uploadNewDoc() async {
    final picked = await FilePicker.platform.pickFiles();
    if (picked == null || picked.files.isEmpty || picked.files.first.path == null) return;
    final file = picked.files.first;
    String? shipmentId;
    String category = 'Other';

    if (!mounted) return;
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: const Text('Tải lên kho chứng từ'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(file.name, style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: shipmentId,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Gắn với lô hàng (tùy chọn)'),
                items: [
                  const DropdownMenuItem(value: null, child: Text('Không gắn lô cụ thể')),
                  ..._shipments.map((s) => DropdownMenuItem(
                        value: safeStr(s['id']),
                        child: Text(safeStr(s['shipmentCode']), overflow: TextOverflow.ellipsis),
                      )),
                ],
                onChanged: (v) => setDlg(() => shipmentId = v),
              ),
              const SizedBox(height: 10),
              DropdownButtonFormField<String>(
                initialValue: category,
                decoration: const InputDecoration(labelText: 'Phân loại'),
                items: const [
                  DropdownMenuItem(value: 'Contract', child: Text('Sales Contract')),
                  DropdownMenuItem(value: 'Invoice', child: Text('Commercial Invoice')),
                  DropdownMenuItem(value: 'PackingList', child: Text('Packing List')),
                  DropdownMenuItem(value: 'BillOfLading', child: Text('Vận đơn (B/L)')),
                  DropdownMenuItem(value: 'CO', child: Text('Chứng nhận C/O')),
                  DropdownMenuItem(value: 'Customs', child: Text('Tờ khai HQ')),
                  DropdownMenuItem(value: 'Other', child: Text('Tài liệu khác')),
                ],
                onChanged: (v) => setDlg(() => category = v ?? 'Other'),
              ),
            ],
          ),
          actions: [
            TextButton(onPressed: () => Navigator.pop(ctx, false), child: const Text('Hủy')),
            FilledButton(onPressed: () => Navigator.pop(ctx, true), child: const Text('Tải lên')),
          ],
        ),
      ),
    );
    if (ok != true) return;
    try {
      await ref.read(apiClientProvider).uploadFile(
        '/api/documents/upload',
        filePath: file.path!,
        fileName: file.name,
        extraFields: {
          'shipmentId': ?shipmentId,
          'category': category,
          'description': file.name,
        },
      );
      if (mounted) {
        showXnkSnack(context, 'Đã tải lên kho chứng từ', isSuccess: true);
        _load();
      }
    } catch (e) {
      if (mounted) showXnkSnack(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final contracts = _invoices
        .where((i) => safeStr(i['type']).toLowerCase().contains('contract'))
        .toList();
    final commercialInvs = _invoices
        .where((i) => !safeStr(i['type']).toLowerCase().contains('contract'))
        .toList();

    return Scaffold(
      backgroundColor: AppColors.canvas(context),
      floatingActionButton: (_tab == 5 || _tab == 6)
          ? CompactFab(
              onPressed: _tab == 5 ? () => _openCreateDeclarationSheet() : _uploadNewDoc,
              icon: _tab == 5 ? LucideIcons.plus : LucideIcons.upload,
              label: _tab == 5 ? 'Tờ khai' : 'Upload',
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
                    'Hợp đồng (${contracts.length})',
                    'Invoice (${commercialInvs.length})',
                    'Packing List (${_packingLists.length})',
                    'Vận đơn B/L',
                    'C/O',
                    'Tờ khai HQ (${_declarations.length})',
                    'Kho tệp (${_documents.length})',
                  ],
                  selectedIndex: _tab,
                  onChanged: (i) => setState(() => _tab = i),
                ),
                Divider(height: 1, color: AppColors.border(context)),
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
                  child: SearchFilterBar(
                    controller: _searchCtrl,
                    hint: 'Tìm số hợp đồng, hóa đơn, tờ khai, vận đơn...',
                    onChanged: (_) => setState(() {}),
                  ),
                ),
              ],
            ),
          ),
          Divider(height: 1, color: AppColors.border(context)),
          Expanded(
            child: _loading
                ? const XnkShimmerList(count: 5, itemHeight: 102)
                : _error != null
                    ? ErrorRetryView(message: _error!, onRetry: _load)
                    : _buildTabBody(contracts, commercialInvs),
          ),
        ],
      ),
    );
  }

  Widget _buildTabBody(
    List<Map<String, dynamic>> contracts,
    List<Map<String, dynamic>> commercialInvs,
  ) {
    final kw = _searchCtrl.text.trim().toLowerCase();

    if (_tab == 0 || _tab == 1) {
      final source = _tab == 0 ? contracts : commercialInvs;
      final list = source.where((i) {
        if (kw.isEmpty) return true;
        return '${i['invoiceNumber']} ${i['partnerName']} ${i['shipmentCode']}'
            .toLowerCase()
            .contains(kw);
      }).toList();
      if (list.isEmpty) {
        return EmptyPlaceholder(
          icon: LucideIcons.fileText,
          title: _tab == 0 ? 'Chưa có Hợp đồng ngoại thương' : 'Chưa có Hóa đơn thương mại',
        );
      }
      return RefreshIndicator(
        onRefresh: () => _load(force: true),
        child: ListView.builder(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 32),
          itemCount: list.length,
          itemBuilder: (_, i) {
            final inv = list[i];
            final curr = safeStr(inv['currency'], 'USD');
            final isExp = safeStr(inv['shipmentType']).toLowerCase() == 'export';
            return XnkCard(
              margin: const EdgeInsets.only(bottom: 10),
              accentStripColor: isExp ? AppColors.emerald : AppColors.cobalt,
              onTap: () => _openInvoiceDetail(inv),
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
                            MonoTag(safeStr(inv['invoiceNumber'])),
                            if (safeStr(inv['shipmentCode']).isNotEmpty)
                              StatusPill(
                                label: safeStr(inv['shipmentCode']),
                                color: isExp ? AppColors.emerald : AppColors.cobalt,
                              ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        fmtMoney(inv['totalValue'], curr),
                        style: AppTheme.mono(size: 14, weight: FontWeight.w700),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    safeStr(inv['partnerName'], '—'),
                    style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'Ngày: ${fmtDate(inv['invoiceDate'])} · ${safeStr(inv['paymentTerms'], 'Theo HĐ')}',
                    style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
                  ),
                ],
              ),
            );
          },
        ),
      );
    }

    if (_tab == 2) {
      final list = _packingLists.where((p) {
        if (kw.isEmpty) return true;
        return '${p['packingListNumber']} ${p['shipmentCode']} ${p['invoiceNumber']}'
            .toLowerCase()
            .contains(kw);
      }).toList();
      if (list.isEmpty) {
        return const EmptyPlaceholder(
          icon: LucideIcons.package,
          title: 'Chưa có Packing List',
        );
      }
      return RefreshIndicator(
        onRefresh: () => _load(force: true),
        child: ListView.builder(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 32),
          itemCount: list.length,
          itemBuilder: (_, i) {
            final p = list[i];
            return XnkCard(
              margin: const EdgeInsets.only(bottom: 10),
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
                            MonoTag(safeStr(p['packingListNumber'])),
                            if (safeStr(p['shipmentCode']).isNotEmpty)
                              StatusPill(
                                label: safeStr(p['shipmentCode']),
                                color: AppColors.cobalt,
                              ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      Text(
                        fmtDate(p['date']),
                        style: AppTheme.mono(size: 11.5, color: AppColors.muted(context)),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  Text(
                    '${safeInt(p['totalPackages'])} kiện · NW: ${fmtQty(p['totalNetWeight'])} · GW: ${fmtQty(p['totalGrossWeight'])}',
                    style: AppTheme.mono(size: 12.5, weight: FontWeight.w600),
                  ),
                ],
              ),
            );
          },
        ),
      );
    }

    if (_tab == 3) {
      final blList = _shipments.where((s) {
        if (kw.isEmpty) return true;
        return '${s['shipmentCode']} ${s['blNumber']} ${s['supplierName']} ${s['customerName']}'
            .toLowerCase()
            .contains(kw);
      }).toList();
      return RefreshIndicator(
        onRefresh: () => _load(force: true),
        child: ListView.builder(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 32),
          itemCount: blList.length,
          itemBuilder: (_, i) {
            final s = blList[i];
            final isExp = safeStr(s['type']).toLowerCase() == 'export';
            return XnkCard(
              margin: const EdgeInsets.only(bottom: 10),
              onTap: () => Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => ShipmentDetailScreen(shipmentId: safeStr(s['id'])),
                ),
              ),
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
                            MonoTag(safeStr(s['blNumber'], 'Chưa cập nhật B/L')),
                          ],
                        ),
                      ),
                      const SizedBox(width: 8),
                      StatusPill(
                        label: safeStr(s['shipmentCode']),
                        color: isExp ? AppColors.emerald : AppColors.cobalt,
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    '${safeStr(s['portOfLoading'], 'POL ?')} → ${safeStr(s['portOfDischarge'], 'POD ?')}',
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w700),
                  ),
                  const SizedBox(height: 4),
                  Text(
                    'ETA: ${fmtDate(s['expectedDate'])} · ${safeStr(s['deliveryTerm'], '—')} · ${isExp ? safeStr(s['customerName']) : safeStr(s['supplierName'])}',
                    style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
                  ),
                ],
              ),
            );
          },
        ),
      );
    }

    if (_tab == 4) {
      final coShipments = _shipments.where((s) => s['requireCO'] == true).toList();
      if (coShipments.isEmpty) {
        return const EmptyPlaceholder(
          icon: LucideIcons.badgeCheck,
          title: 'Không có lô hàng yêu cầu C/O',
          subtitle: 'Bật "Yêu cầu C/O" trong chi tiết lô hàng để theo dõi tại đây.',
        );
      }
      return RefreshIndicator(
        onRefresh: () => _load(force: true),
        child: ListView.builder(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 32),
          itemCount: coShipments.length,
          itemBuilder: (_, i) {
            final s = coShipments[i];
            final coDocs = _documents
                .where((d) =>
                    safeStr(d['shipmentId']) == safeStr(s['id']) &&
                    safeStr(d['category']).toUpperCase().contains('CO'))
                .length;
            return XnkCard(
              margin: const EdgeInsets.only(bottom: 10),
              onTap: () => Navigator.push(
                context,
                MaterialPageRoute(
                  builder: (_) => ShipmentDetailScreen(shipmentId: safeStr(s['id'])),
                ),
              ),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        MonoTag(safeStr(s['shipmentCode'])),
                        const SizedBox(height: 6),
                        Text(
                          safeStr(s['supplierName'], safeStr(s['customerName'], '—')),
                          style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w700),
                        ),
                      ],
                    ),
                  ),
                  StatusPill(
                    label: coDocs > 0 ? 'Đã có $coDocs bản C/O' : 'Thiếu file C/O',
                    color: coDocs > 0 ? AppColors.emerald : AppColors.amber,
                  ),
                ],
              ),
            );
          },
        ),
      );
    }

    if (_tab == 5) {
      final list = _declarations.where((d) {
        if (kw.isEmpty) return true;
        return '${d['declarationNumber']} ${d['shipmentCode']} ${d['customsBranch']} ${d['declarationType']}'
            .toLowerCase()
            .contains(kw);
      }).toList();
      if (list.isEmpty) {
        return const EmptyPlaceholder(
          icon: LucideIcons.fileCheck,
          title: 'Chưa có Tờ khai Hải quan',
        );
      }
      return RefreshIndicator(
        onRefresh: () => _load(force: true),
        child: ListView.builder(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 88),
          itemCount: list.length,
          itemBuilder: (_, i) {
            final d = list[i];
            final ch = customsChannelMeta(d['status']);
            return XnkCard(
              margin: const EdgeInsets.only(bottom: 10),
              accentStripColor: ch.color,
              onTap: () => _openCreateDeclarationSheet(existing: d),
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
                            MonoTag(safeStr(d['declarationNumber'])),
                            StatusPill(label: ch.label, color: ch.color, dot: true),
                          ],
                        ),
                      ),
                      IconButton(
                        icon: Icon(LucideIcons.trash2,
                            size: 16.5, color: AppColors.danger(context)),
                        visualDensity: VisualDensity.compact,
                        constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                        padding: EdgeInsets.zero,
                        onPressed: () async {
                          final ok = await showXnkConfirm(
                            context,
                            title: 'Xóa tờ khai ${safeStr(d['declarationNumber'])}',
                            message: 'Bạn có chắc muốn xóa tờ khai này?',
                            isDanger: true,
                          );
                          if (!ok) return;
                          try {
                            await ref.read(apiClientProvider)
                                .delete('/api/customsdeclarations/${d['id']}');
                            _load();
                          } catch (e) {
                            if (mounted) showXnkSnack(context, e.toString(), isError: true);
                          }
                        },
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    'Lô: ${safeStr(d['shipmentCode'], '—')} · Loại: ${safeStr(d['declarationType'], '—')} · Chi cục: ${safeStr(d['customsBranch'], '—')}',
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    'Ngày đăng ký: ${fmtDate(d['declarationDate'])}',
                    style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
                  ),
                ],
              ),
            );
          },
        ),
      );
    }

    // Tab 6: Documents Warehouse
    final docs = _documents.where((d) {
      if (kw.isEmpty) return true;
      return '${d['originalFileName']} ${d['fileName']} ${d['category']} ${d['shipmentCode']}'
          .toLowerCase()
          .contains(kw);
    }).toList();
    if (docs.isEmpty) {
      return const EmptyPlaceholder(
        icon: LucideIcons.folderOpen,
        title: 'Kho chứng từ đang trống',
        subtitle: 'Bấm "Upload" để tải hợp đồng, B/L, Invoice từ điện thoại.',
      );
    }
    return RefreshIndicator(
      onRefresh: () => _load(force: true),
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 88),
        itemCount: docs.length,
        itemBuilder: (_, i) {
          final doc = docs[i];
          return XnkCard(
            margin: const EdgeInsets.only(bottom: 8),
            onTap: () async {
              try {
                showXnkSnack(context, 'Đang mở tệp...');
                final f = await ref.read(apiClientProvider).downloadFile(
                  '/api/documents/${doc['id']}/download',
                  suggestedFileName: safeStr(doc['originalFileName'], safeStr(doc['fileName'], 'file.bin')),
                );
                await OpenFilex.open(f.path);
              } catch (e) {
                if (mounted) showXnkSnack(context, e.toString(), isError: true);
              }
            },
            child: Row(
              children: [
                Container(
                  width: 38,
                  height: 38,
                  decoration: BoxDecoration(
                    color: AppColors.primarySoft(context),
                    borderRadius: BorderRadius.circular(10),
                  ),
                  child: Icon(LucideIcons.fileText,
                      color: AppColors.primary(context), size: 18),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        safeStr(doc['originalFileName'], safeStr(doc['fileName'])),
                        style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${safeStr(doc['category'], 'Khác')}${safeStr(doc['shipmentCode']).isNotEmpty ? ' · ${safeStr(doc['shipmentCode'])}' : ''} · ${fmtFileSize(safeInt(doc['fileSize']))}',
                        style: TextStyle(fontSize: 11.5, color: AppColors.muted(context)),
                      ),
                    ],
                  ),
                ),
                IconButton(
                  icon: Icon(LucideIcons.trash2,
                      size: 16.5, color: AppColors.danger(context)),
                  onPressed: () async {
                    final ok = await showXnkConfirm(
                      context,
                      title: 'Xóa tệp chứng từ',
                      message: 'Bạn có chắc muốn xóa tệp này khỏi kho?',
                      isDanger: true,
                    );
                    if (!ok) return;
                    try {
                      await ref.read(apiClientProvider).delete('/api/documents/${doc['id']}');
                      _load();
                    } catch (e) {
                      if (mounted) showXnkSnack(context, e.toString(), isError: true);
                    }
                  },
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
