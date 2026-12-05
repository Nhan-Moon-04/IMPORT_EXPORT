import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:open_filex/open_filex.dart';
import 'package:share_plus/share_plus.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/widgets/common_widgets.dart';
import '../export_pack/export_pack_screen.dart';
import 'shipment_form_sheet.dart';

class ShipmentDetailScreen extends ConsumerStatefulWidget {
  final String shipmentId;

  const ShipmentDetailScreen({super.key, required this.shipmentId});

  @override
  ConsumerState<ShipmentDetailScreen> createState() =>
      _ShipmentDetailScreenState();
}

class _ShipmentDetailScreenState extends ConsumerState<ShipmentDetailScreen>
    with SingleTickerProviderStateMixin {
  late final TabController _tabCtrl;
  bool _loading = true;
  String? _error;

  Map<String, dynamic> _shipment = {};
  List<Map<String, dynamic>> _invoices = [];
  List<Map<String, dynamic>> _documents = [];
  List<Map<String, dynamic>> _declarations = [];

  bool get _isCompleted => isShipmentCompleted(_shipment['status']);
  bool get _isExport =>
      safeStr(_shipment['type']).toLowerCase() == 'export';

  @override
  void initState() {
    super.initState();
    _tabCtrl = TabController(length: 6, vsync: this);
    _load();
  }

  @override
  void dispose() {
    _tabCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = ref.read(apiClientProvider);
      final id = widget.shipmentId;
      final res = await Future.wait([
        api.get('/api/shipments/$id'),
        api.get('/api/invoices', query: {'shipmentId': id, 'pageSize': 100}),
        api.get('/api/documents', query: {'shipmentId': id, 'pageSize': 100}),
        api.get('/api/customsdeclarations',
            query: {'shipmentId': id, 'pageSize': 100}),
      ]);
      if (!mounted) return;
      setState(() {
        _shipment = extractMap(res[0]);
        _invoices = extractList(res[1]);
        _documents = extractList(res[2]);
        _declarations = extractList(res[3]);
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

  Future<void> _changeStatus(String newStatus) async {
    try {
      await ref.read(apiClientProvider).patch(
        '/api/shipments/${widget.shipmentId}/status',
        data: {'status': newStatus},
      );
      if (!mounted) return;
      showXnkSnack(context, 'Đã cập nhật trạng thái lô hàng', isSuccess: true);
      _load();
    } catch (e) {
      if (!mounted) return;
      showXnkSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _openUnlockDialog() async {
    final ctrl = TextEditingController();
    final ok = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Mở khóa lô hàng đã chốt sổ'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Gõ chính xác cụm từ "mở khóa" để mở lại quyền chỉnh sửa chứng từ và hàng hóa cho lô này:',
              style: TextStyle(fontSize: 13.5, height: 1.4),
            ),
            const SizedBox(height: 12),
            TextField(
              controller: ctrl,
              autofocus: true,
              decoration: const InputDecoration(hintText: 'mở khóa'),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Hủy'),
          ),
          FilledButton(
            onPressed: () {
              if (ctrl.text.trim().toLowerCase() == 'mở khóa') {
                Navigator.pop(ctx, true);
              } else {
                showXnkSnack(context, 'Vui lòng gõ đúng chữ "mở khóa"',
                    isError: true);
              }
            },
            child: const Text('Xác nhận mở khóa'),
          ),
        ],
      ),
    );
    if (ok == true) {
      await _changeStatus('PreparingDocuments');
    }
  }

  Future<void> _openStatusPicker() async {
    if (_isCompleted) {
      await _openUnlockDialog();
      return;
    }
    await showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      builder: (ctx) => ListView(
        shrinkWrap: true,
        padding: const EdgeInsets.fromLTRB(16, 0, 16, 20),
        children: [
          const Padding(
            padding: EdgeInsets.only(bottom: 10),
            child: Text(
              'Cập nhật trạng thái lô hàng',
              style: TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
            ),
          ),
          ...kShipmentStatuses.map((st) {
            final cur = shipmentStatusMeta(_shipment['status']).key == st.key;
            return ListTile(
              dense: true,
              leading: Container(
                width: 10,
                height: 10,
                decoration: BoxDecoration(color: st.color, shape: BoxShape.circle),
              ),
              title: Text(st.label,
                  style: TextStyle(
                      fontWeight: cur ? FontWeight.w700 : FontWeight.w500)),
              trailing: cur
                  ? Icon(Icons.check_rounded, color: AppColors.primary(ctx))
                  : null,
              onTap: () {
                Navigator.pop(ctx);
                _changeStatus(st.key);
              },
            );
          }),
        ],
      ),
    );
  }

  Future<void> _uploadDocument() async {
    if (_isCompleted) return;
    final picked = await FilePicker.platform.pickFiles();
    if (picked == null || picked.files.isEmpty) return;
    final file = picked.files.first;
    if (file.path == null) return;

    String category = 'Other';
    if (!mounted) return;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setDlg) => AlertDialog(
          title: const Text('Tải lên tệp chứng từ'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text('Tệp: ${file.name}',
                  style: const TextStyle(fontWeight: FontWeight.w600, fontSize: 13)),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: category,
                decoration: const InputDecoration(labelText: 'Phân loại chứng từ'),
                items: const [
                  DropdownMenuItem(value: 'Contract', child: Text('Hợp đồng (SC)')),
                  DropdownMenuItem(value: 'Invoice', child: Text('Hóa đơn (Invoice)')),
                  DropdownMenuItem(value: 'PackingList', child: Text('Packing List')),
                  DropdownMenuItem(value: 'BillOfLading', child: Text('Vận đơn (B/L)')),
                  DropdownMenuItem(value: 'CO', child: Text('Chứng nhận C/O')),
                  DropdownMenuItem(value: 'Customs', child: Text('Tờ khai Hải quan')),
                  DropdownMenuItem(value: 'Other', child: Text('Khác')),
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
    if (confirmed != true) return;

    try {
      await ref.read(apiClientProvider).uploadFile(
        '/api/documents/upload',
        filePath: file.path!,
        fileName: file.name,
        extraFields: {
          'shipmentId': widget.shipmentId,
          'category': category,
          'description': file.name,
        },
      );
      if (!mounted) return;
      showXnkSnack(context, 'Đã tải lên tệp thành công', isSuccess: true);
      _load();
    } catch (e) {
      if (!mounted) return;
      showXnkSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _downloadDocument(Map<String, dynamic> doc) async {
    try {
      showXnkSnack(context, 'Đang tải xuống ${safeStr(doc['originalFileName'], safeStr(doc['fileName']))}...');
      final f = await ref.read(apiClientProvider).downloadFile(
        '/api/documents/${doc['id']}/download',
        suggestedFileName: safeStr(doc['originalFileName'], safeStr(doc['fileName'], 'document.bin')),
      );
      await OpenFilex.open(f.path);
    } catch (e) {
      if (!mounted) return;
      showXnkSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _downloadZipAll() async {
    if (_documents.isEmpty) return;
    try {
      showXnkSnack(context, 'Đang nén và tải toàn bộ hồ sơ ZIP...');
      final f = await ref.read(apiClientProvider).downloadFile(
        '/api/documents/download-zip',
        method: 'POST',
        data: {'documentIds': _documents.map((d) => d['id']).toList()},
        suggestedFileName: '${safeStr(_shipment['shipmentCode'], 'HoSo')}_Docs.zip',
      );
      await Share.shareXFiles([XFile(f.path)], text: 'Hồ sơ chứng từ ${safeStr(_shipment['shipmentCode'])}');
    } catch (e) {
      if (!mounted) return;
      showXnkSnack(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final code = safeStr(_shipment['shipmentCode'], 'Chi tiết lô hàng');
    final st = shipmentStatusMeta(_shipment['status']);
    final curr = safeStr(_shipment['currency'], 'USD');

    return Scaffold(
      appBar: AppBar(
        title: Text(code, style: AppTheme.mono(size: 16, weight: FontWeight.w700)),
        actions: [
          if (!_loading && _error == null && !_isCompleted)
            IconButton(
              tooltip: 'Chỉnh sửa lô',
              icon: const Icon(Icons.edit_outlined),
              onPressed: () async {
                final ok = await Navigator.push<bool>(
                  context,
                  MaterialPageRoute(
                    builder: (_) => ShipmentFormScreen(
                      shipmentId: widget.shipmentId,
                      fixedType: safeStr(_shipment['type']),
                    ),
                  ),
                );
                if (ok == true) _load();
              },
            ),
          IconButton(
            tooltip: 'Làm mới',
            icon: const Icon(Icons.refresh_rounded),
            onPressed: _load,
          ),
        ],
        bottom: _loading || _error != null
            ? null
            : TabBar(
                controller: _tabCtrl,
                isScrollable: true,
                tabAlignment: TabAlignment.start,
                tabs: [
                  const Tab(text: 'Tổng quan'),
                  Tab(text: 'Hàng hóa (${(_shipment['items'] as List? ?? []).length})'),
                  Tab(text: 'Chứng từ (${_invoices.length})'),
                  Tab(text: 'Tờ khai (${_declarations.length})'),
                  Tab(text: 'Tệp (${_documents.length})'),
                  const Tab(text: 'Thanh toán'),
                ],
              ),
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorRetryView(message: _error!, onRetry: _load)
              : Column(
                  children: [
                    // Compact Action / Summary Strip
                    Container(
                      color: AppColors.surface(context),
                      padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
                      child: Column(
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.center,
                            children: [
                              Expanded(
                                child: Wrap(
                                  spacing: 6,
                                  runSpacing: 4,
                                  crossAxisAlignment: WrapCrossAlignment.center,
                                  children: [
                                    StatusPill(
                                      label: _isExport ? 'Xuất khẩu' : 'Nhập khẩu',
                                      color: _isExport ? AppColors.emerald : AppColors.cobalt,
                                    ),
                                    InkWell(
                                      borderRadius: BorderRadius.circular(999),
                                      onTap: _openStatusPicker,
                                      child: StatusPill(
                                        label: st.label,
                                        color: st.color,
                                        icon: _isCompleted ? Icons.lock_rounded : null,
                                        dot: !_isCompleted,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              const SizedBox(width: 8),
                              Text(
                                fmtMoney(_shipment['totalValue'], curr),
                                style: AppTheme.mono(
                                  size: 15,
                                  weight: FontWeight.w700,
                                  color: AppColors.primary(context),
                                ),
                              ),
                            ],
                          ),
                          if (_isExport) ...[
                            const SizedBox(height: 10),
                            SizedBox(
                              width: double.infinity,
                              child: FilledButton.icon(
                                style: FilledButton.styleFrom(
                                  backgroundColor: AppColors.emerald,
                                  minimumSize: const Size(0, 40),
                                ),
                                onPressed: () async {
                                  await Navigator.push(
                                    context,
                                    MaterialPageRoute(
                                      builder: (_) => ExportPackScreen(
                                        shipmentId: widget.shipmentId,
                                        shipmentCode: code,
                                      ),
                                    ),
                                  );
                                  _load();
                                },
                                icon: const Icon(Icons.layers_rounded, size: 18),
                                label: const Text('Mở Bộ Chứng Từ Xuất Khẩu Liên Kết'),
                              ),
                            ),
                          ],
                        ],
                      ),
                    ),
                    Divider(height: 1, color: AppColors.border(context)),
                    Expanded(
                      child: TabBarView(
                        controller: _tabCtrl,
                        children: [
                          _buildOverviewTab(curr),
                          _buildItemsTab(curr),
                          _buildInvoicesTab(),
                          _buildDeclarationsTab(),
                          _buildDocumentsTab(),
                          _buildPaymentTab(curr),
                        ],
                      ),
                    ),
                  ],
                ),
    );
  }

  Widget _buildOverviewTab(String curr) {
    final partner = _isExport
        ? safeStr(_shipment['customerName'], '—')
        : safeStr(_shipment['supplierName'], '—');
    final bookings = (_shipment['bookings'] as List? ?? []);
    final containers = (_shipment['containers'] as List? ?? []);

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(14),
        children: [
          XnkCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  mainAxisAlignment: MainAxisAlignment.spaceBetween,
                  children: [
                    const Text('Thông tin lô hàng',
                        style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
                    if (_isCompleted)
                      TextButton.icon(
                        onPressed: _openUnlockDialog,
                        icon: const Icon(Icons.lock_open_rounded, size: 16),
                        label: const Text('Mở khóa'),
                      )
                    else
                      TextButton.icon(
                        onPressed: _openStatusPicker,
                        icon: const Icon(Icons.sync_alt_rounded, size: 16),
                        label: const Text('Đổi trạng thái'),
                      ),
                  ],
                ),
                const Divider(),
                KeyValueRow(
                  label: _isExport ? 'Khách hàng' : 'Nhà cung cấp',
                  value: partner,
                ),
                KeyValueRow(label: 'Cảng xếp (POL)', value: safeStr(_shipment['portOfLoading'], '—')),
                KeyValueRow(label: 'Cảng dỡ (POD)', value: safeStr(_shipment['portOfDischarge'], '—')),
                KeyValueRow(label: 'Incoterms', value: safeStr(_shipment['deliveryTerm'], '—'), mono: true),
                KeyValueRow(label: 'Số Vận đơn (B/L)', value: safeStr(_shipment['blNumber'], '—'), mono: true),
                KeyValueRow(label: 'Ngày ETA dự kiến', value: fmtDate(_shipment['expectedDate']), mono: true),
                KeyValueRow(label: 'Khối lượng Net', value: fmtQty(_shipment['totalQuantity']), mono: true),
                KeyValueRow(label: 'Khối lượng Gross', value: fmtQty(_shipment['totalGrossWeight']), mono: true),
                KeyValueRow(
                  label: 'Tổng trị giá',
                  value: fmtMoney(_shipment['totalValue'], curr),
                  mono: true,
                  valueColor: AppColors.primary(context),
                ),
                if (safeStr(_shipment['notes']).isNotEmpty)
                  KeyValueRow(label: 'Ghi chú', value: safeStr(_shipment['notes'])),
              ],
            ),
          ),
          const SizedBox(height: 12),
          XnkCard(
            child: SwitchListTile.adaptive(
              contentPadding: EdgeInsets.zero,
              title: const Text('Yêu cầu C/O (Certificate of Origin)',
                  style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600)),
              subtitle: Text(
                _shipment['requireCO'] == true
                    ? 'Lô hàng bắt buộc đối chiếu chứng nhận C/O'
                    : 'Không yêu cầu C/O',
                style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
              ),
              value: _shipment['requireCO'] == true,
              onChanged: _isCompleted
                  ? null
                  : (v) async {
                      try {
                        await ref.read(apiClientProvider).patch(
                          '/api/shipments/${widget.shipmentId}/require-co',
                          data: {'requireCO': v},
                        );
                        _load();
                      } catch (e) {
                        if (mounted) showXnkSnack(context, e.toString(), isError: true);
                      }
                    },
            ),
          ),
          if (bookings.isNotEmpty) ...[
            const SizedBox(height: 12),
            XnkCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  const Text('Thông tin Tàu & Booking',
                      style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
                  const Divider(),
                  ...bookings.map((b) => Column(
                        children: [
                          KeyValueRow(label: 'Số Booking', value: safeStr(b['bookingNumber'], '—'), mono: true),
                          KeyValueRow(label: 'Hãng tàu', value: safeStr(b['shippingLine'], '—')),
                          KeyValueRow(label: 'Tàu / Chuyến', value: '${safeStr(b['vessel'], '—')} / ${safeStr(b['voyage'], '—')}'),
                          KeyValueRow(label: 'ETD → ETA', value: '${fmtDate(b['etd'])} → ${fmtDate(b['eta'])}', mono: true),
                        ],
                      )),
                ],
              ),
            ),
          ],
          if (containers.isNotEmpty) ...[
            const SizedBox(height: 12),
            XnkCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Container & Seal (${containers.length})',
                      style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
                  const Divider(),
                  ...containers.map((c) => Padding(
                        padding: const EdgeInsets.symmetric(vertical: 4),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.center,
                          children: [
                            Expanded(
                              child: Wrap(
                                spacing: 8,
                                runSpacing: 4,
                                crossAxisAlignment: WrapCrossAlignment.center,
                                children: [
                                  MonoTag(safeStr(c['containerNumber'], '—')),
                                  Text(
                                    'Seal: ${safeStr(c['sealNumber'], '—')}',
                                    style: AppTheme.mono(size: 12),
                                  ),
                                ],
                              ),
                            ),
                            const SizedBox(width: 8),
                            Text(
                              safeStr(c['containerType'], '40HC'),
                              style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
                            ),
                          ],
                        ),
                      )),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  Widget _buildItemsTab(String curr) {
    final items = (_shipment['items'] as List? ?? [])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();

    if (items.isEmpty) {
      return const EmptyPlaceholder(
        icon: Icons.inventory_2_outlined,
        title: 'Chưa có hàng hóa trong lô',
      );
    }

    return ListView.builder(
      padding: const EdgeInsets.all(14),
      itemCount: items.length,
      itemBuilder: (_, i) {
        final it = items[i];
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
                        MonoTag(safeStr(it['sku'], 'SP #${i + 1}')),
                        if (safeStr(it['hsCode']).isNotEmpty)
                          MonoTag(
                            'HS ${safeStr(it['hsCode'])}',
                            color: AppColors.muted(context),
                            bgColor: AppColors.subtle(context),
                          ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    fmtMoney(it['totalValue'], curr),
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
                safeStr(it['productName'], '—'),
                style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w600, height: 1.35),
              ),
              const SizedBox(height: 8),
              Wrap(
                spacing: 12,
                runSpacing: 4,
                children: [
                  Text('SL/NW: ${fmtQty(it['quantity'])}',
                      style: AppTheme.mono(size: 12, color: AppColors.textSub(context))),
                  Text('GW: ${fmtQty(it['grossWeight'])}',
                      style: AppTheme.mono(size: 12, color: AppColors.textSub(context))),
                  Text('Kiện: ${safeInt(it['packages'])}',
                      style: AppTheme.mono(size: 12, color: AppColors.textSub(context))),
                  Text('Giá: ${fmtMoney(it['unitPrice'], curr, 3)}/kg',
                      style: AppTheme.mono(size: 12, color: AppColors.primary(context))),
                ],
              ),
            ],
          ),
        );
      },
    );
  }

  String _friendlyInvoiceType(dynamic raw) {
    final s = safeStr(raw).toLowerCase();
    if (s.contains('contract') || s == 'sc') return 'Hợp đồng (SC)';
    if (s.contains('proforma') || s == 'pi') return 'Proforma Invoice';
    if (s.contains('commercial') || s == 'invoice' || s == 'ci') {
      return 'Commercial Invoice';
    }
    return safeStr(raw, 'Chứng từ');
  }

  Widget _buildInvoicesTab() {
    if (_invoices.isEmpty) {
      return const EmptyPlaceholder(
        icon: Icons.description_outlined,
        title: 'Chưa có Hợp đồng / Hóa đơn liên kết',
      );
    }
    return ListView.builder(
      padding: const EdgeInsets.all(14),
      itemCount: _invoices.length,
      itemBuilder: (_, i) {
        final inv = _invoices[i];
        final curr = safeStr(inv['currency'], 'USD');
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
                        MonoTag(safeStr(inv['invoiceNumber'])),
                        StatusPill(
                          label: _friendlyInvoiceType(inv['type']),
                          color: AppColors.cobalt,
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: 8),
                  Text(
                    fmtMoney(inv['totalValue'], curr),
                    style: AppTheme.mono(size: 13.5, weight: FontWeight.w700),
                  ),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                'Ngày lập: ${fmtDate(inv['invoiceDate'])} · ${safeStr(inv['paymentTerms'], 'Theo HĐ')}',
                style: TextStyle(fontSize: 12.5, color: AppColors.muted(context)),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildDeclarationsTab() {
    if (_declarations.isEmpty) {
      return const EmptyPlaceholder(
        icon: Icons.fact_check_outlined,
        title: 'Chưa có Tờ khai Hải quan',
      );
    }
    return ListView.builder(
      padding: const EdgeInsets.all(14),
      itemCount: _declarations.length,
      itemBuilder: (_, i) {
        final d = _declarations[i];
        final ch = customsChannelMeta(d['status']);
        return XnkCard(
          margin: const EdgeInsets.only(bottom: 10),
          accentStripColor: ch.color,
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
                      children: [MonoTag(safeStr(d['declarationNumber']))],
                    ),
                  ),
                  const SizedBox(width: 8),
                  StatusPill(label: ch.label, color: ch.color, dot: true),
                ],
              ),
              const SizedBox(height: 6),
              Text(
                'Loại hình: ${safeStr(d['declarationType'], '—')} · Chi cục: ${safeStr(d['customsBranch'], '—')}',
                style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
              ),
              const SizedBox(height: 4),
              Text(
                'Ngày đăng ký: ${fmtDate(d['declarationDate'])}',
                style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
              ),
            ],
          ),
        );
      },
    );
  }

  Widget _buildDocumentsTab() {
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 4),
          child: Row(
            children: [
              if (!_isCompleted)
                Expanded(
                  child: FilledButton.icon(
                    onPressed: _uploadDocument,
                    icon: const Icon(Icons.upload_file_rounded, size: 18),
                    label: const Text('Tải tệp lên'),
                  ),
                ),
              if (!_isCompleted && _documents.isNotEmpty) const SizedBox(width: 10),
              if (_documents.isNotEmpty)
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: _downloadZipAll,
                    icon: const Icon(Icons.folder_zip_outlined, size: 18),
                    label: const Text('Tải trọn bộ ZIP'),
                  ),
                ),
            ],
          ),
        ),
        Expanded(
          child: _documents.isEmpty
              ? const EmptyPlaceholder(
                  icon: Icons.folder_open_outlined,
                  title: 'Chưa có tệp chứng từ đính kèm',
                  subtitle: 'Tải lên hợp đồng scan, B/L, Invoice, C/O từ điện thoại.',
                )
              : ListView.builder(
                  padding: const EdgeInsets.all(14),
                  itemCount: _documents.length,
                  itemBuilder: (_, i) {
                    final doc = _documents[i];
                    return XnkCard(
                      margin: const EdgeInsets.only(bottom: 8),
                      onTap: () => _downloadDocument(doc),
                      child: Row(
                        children: [
                          Container(
                            width: 38,
                            height: 38,
                            decoration: BoxDecoration(
                              color: AppColors.primarySoft(context),
                              borderRadius: BorderRadius.circular(10),
                            ),
                            child: Icon(Icons.insert_drive_file_outlined,
                                color: AppColors.primary(context), size: 20),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  safeStr(doc['originalFileName'], safeStr(doc['fileName'])),
                                  style: const TextStyle(
                                      fontSize: 13, fontWeight: FontWeight.w600),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  '${safeStr(doc['category'], 'Khác')} · ${fmtFileSize(safeInt(doc['fileSize']))} · ${fmtDate(doc['createdAt'])}',
                                  style: TextStyle(
                                      fontSize: 11.5, color: AppColors.muted(context)),
                                ),
                              ],
                            ),
                          ),
                          IconButton(
                            icon: const Icon(Icons.download_rounded, size: 20),
                            onPressed: () => _downloadDocument(doc),
                          ),
                        ],
                      ),
                    );
                  },
                ),
        ),
      ],
    );
  }

  Widget _buildPaymentTab(String curr) {
    final total = safeNum(_shipment['totalValue']);
    final st = shipmentStatusMeta(_shipment['status']);

    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        XnkCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Tổng hợp thanh toán lô hàng',
                  style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
              const SizedBox(height: 10),
              KeyValueRow(label: 'Trạng thái hiện tại', value: st.label, valueColor: st.color),
              KeyValueRow(
                label: 'Tổng giá trị hợp đồng',
                value: fmtMoney(total, curr),
                mono: true,
                valueColor: AppColors.primary(context),
              ),
              KeyValueRow(
                label: 'Đặt cọc 30% (tham chiếu)',
                value: fmtMoney(total * 0.3, curr),
                mono: true,
              ),
              KeyValueRow(
                label: 'Thanh toán 70% còn lại',
                value: fmtMoney(total * 0.7, curr),
                mono: true,
              ),
            ],
          ),
        ),
        if (!_isCompleted) ...[
          const SizedBox(height: 14),
          const Text('Cập nhật nhanh mốc thanh toán',
              style: TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            runSpacing: 8,
            children: [
              OutlinedButton(
                onPressed: () => _changeStatus('PendingPayment'),
                child: const Text('Chờ thanh toán'),
              ),
              OutlinedButton(
                onPressed: () => _changeStatus('Paid30'),
                child: const Text('Đã TT 30%'),
              ),
              OutlinedButton(
                onPressed: () => _changeStatus('Paid70'),
                child: const Text('Đã TT 70%'),
              ),
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: AppColors.emerald),
                onPressed: () async {
                  final ok = await showXnkConfirm(
                    context,
                    title: 'Chốt sổ & khóa lô hàng',
                    message:
                        'Sau khi chốt sổ, mọi chứng từ và hàng hóa sẽ được khóa bảo vệ.',
                    confirmLabel: 'Chốt sổ ngay',
                  );
                  if (ok) await _changeStatus('Completed');
                },
                icon: const Icon(Icons.lock_rounded, size: 17),
                label: const Text('Hoàn thành & Chốt sổ'),
              ),
            ],
          ),
        ],
      ],
    );
  }
}
