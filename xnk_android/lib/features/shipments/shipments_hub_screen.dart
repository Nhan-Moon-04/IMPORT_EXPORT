import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/widgets/app_shell.dart';
import '../../core/widgets/common_widgets.dart';
import 'shipment_detail_screen.dart';
import 'shipment_form_sheet.dart';

class ShipmentsHubScreen extends ConsumerStatefulWidget {
  const ShipmentsHubScreen({super.key});

  @override
  ConsumerState<ShipmentsHubScreen> createState() => _ShipmentsHubScreenState();
}

class _ShipmentsHubScreenState extends ConsumerState<ShipmentsHubScreen> {
  // 0: Nhập khẩu, 1: Xuất khẩu, 2: Tất cả, 3: PO / SO
  int _segment = 0;
  String _statusFilter = 'ALL'; // ALL | OPEN | ETA | DONE
  final _searchCtrl = TextEditingController();

  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _shipments = [];
  List<Map<String, dynamic>> _purchaseOrders = [];
  List<Map<String, dynamic>> _salesOrders = [];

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
        api.get('/api/shipments', query: {'pageSize': 250}, forceRefresh: force),
        api.get('/api/orders/purchase', query: {'pageSize': 200}, forceRefresh: force),
        api.get('/api/orders/sales', query: {'pageSize': 200}, forceRefresh: force),
      ]);
      if (!mounted) return;
      setState(() {
        _shipments = extractList(res[0]);
        _purchaseOrders = extractList(res[1]);
        _salesOrders = extractList(res[2]);
        _loading = false;
      });
      if (force) ref.invalidate(liveAlertSummaryProvider);
    } catch (e) {
      if (!mounted) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  List<Map<String, dynamic>> _filteredShipments() {
    final kw = _searchCtrl.text.trim().toLowerCase();
    return _shipments.where((s) {
      final isExp = safeStr(s['type']).toLowerCase() == 'export';
      if (_segment == 0 && isExp) return false;
      if (_segment == 1 && !isExp) return false;

      final done = isShipmentCompleted(s['status']);
      final cancelled = isShipmentCancelled(s['status']);
      if (_statusFilter == 'OPEN' && (done || cancelled)) return false;
      if (_statusFilter == 'DONE' && !done) return false;
      if (_statusFilter == 'ETA' && getEtaStatus(s)?.urgent != true) {
        return false;
      }

      if (kw.isNotEmpty) {
        final hay = [
          s['shipmentCode'],
          s['supplierName'],
          s['customerName'],
          s['blNumber'],
          ...(s['productNames'] as List? ?? []),
          ...(s['invoiceNumbers'] as List? ?? []),
          ...(s['declarationNumbers'] as List? ?? []),
          ...(s['containerNumbers'] as List? ?? []),
        ].join(' ').toLowerCase();
        if (!hay.contains(kw)) return false;
      }
      return true;
    }).toList();
  }

  Future<void> _deleteShipment(Map<String, dynamic> s) async {
    final ok = await showXnkConfirm(
      context,
      title: 'Xóa lô hàng',
      message: 'Bạn có chắc muốn xóa lô hàng ${safeStr(s['shipmentCode'])}?',
      confirmLabel: 'Xóa lô',
      isDanger: true,
    );
    if (!ok) return;
    try {
      await ref.read(apiClientProvider).delete('/api/shipments/${s['id']}');
      if (!mounted) return;
      showXnkSnack(context, 'Đã xóa lô hàng', isSuccess: true);
      _load();
    } catch (e) {
      if (!mounted) return;
      showXnkSnack(context, e.toString(), isError: true);
    }
  }

  Future<void> _openCreateOrderSheet() async {
    String orderType = 'PO';
    final numCtrl = TextEditingController(
      text:
          'PO-${DateTime.now().year}-${(DateTime.now().millisecondsSinceEpoch % 900 + 100)}',
    );
    final termCtrl = TextEditingController(text: 'CIF');
    final noteCtrl = TextEditingController();
    String currency = 'USD';
    String? partnerId;
    String? productId;
    final qtyCtrl = TextEditingController();
    final priceCtrl = TextEditingController();

    final api = ref.read(apiClientProvider);
    final loaded = await Future.wait([
      api.get('/api/suppliers', query: {'pageSize': 300}),
      api.get('/api/customers', query: {'pageSize': 300}),
      api.get('/api/products', query: {'pageSize': 300}),
    ]);
    final sups = extractList(loaded[0]);
    final cuss = extractList(loaded[1]);
    final prods = extractList(loaded[2]);
    if (!mounted) return;

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => StatefulBuilder(
        builder: (ctx, setModal) {
          final partners = orderType == 'PO' ? sups : cuss;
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
                    icon: LucideIcons.clipboardList,
                    title: 'Tạo đơn đặt hàng (PO / SO)',
                    subtitle: 'Khởi tạo đơn mua sợi hoặc đơn bán xuất khẩu.',
                  ),
                  XnkSegmentedControl<String>(
                    selected: orderType,
                    onChanged: (v) {
                      setModal(() {
                        orderType = v;
                        partnerId = null;
                        numCtrl.text = numCtrl.text.replaceFirst(
                          RegExp(r'^(PO|SO)'),
                          orderType,
                        );
                      });
                    },
                    items: const [
                      (
                        value: 'PO',
                        label: 'Đơn mua (PO)',
                        icon: LucideIcons.arrowDownLeft
                      ),
                      (
                        value: 'SO',
                        label: 'Đơn bán (SO)',
                        icon: LucideIcons.arrowUpRight
                      ),
                    ],
                  ),
                  const SizedBox(height: 14),
                  XnkFieldLabel(orderType == 'PO' ? 'Số PO' : 'Số SO',
                      required: true),
                  TextField(
                    controller: numCtrl,
                    style: AppTheme.mono(size: 13),
                    decoration: const InputDecoration(
                      prefixIcon: Icon(LucideIcons.tag, size: 16),
                    ),
                  ),
                  const SizedBox(height: 11),
                  XnkFieldLabel(
                    orderType == 'PO' ? 'Nhà cung cấp' : 'Khách hàng',
                    required: true,
                  ),
                  DropdownButtonFormField<String>(
                    initialValue:
                        partners.any((p) => safeStr(p['id']) == partnerId)
                            ? partnerId
                            : null,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      hintText: 'Chọn đối tác',
                      prefixIcon: Icon(LucideIcons.building2, size: 16),
                    ),
                    items: partners
                        .map((p) => DropdownMenuItem(
                              value: safeStr(p['id']),
                              child: Text(safeStr(p['companyName']),
                                  overflow: TextOverflow.ellipsis),
                            ))
                        .toList(),
                    onChanged: (v) => setModal(() => partnerId = v),
                  ),
                  const SizedBox(height: 11),
                  const XnkFieldLabel('Mặt hàng sợi', required: true),
                  DropdownButtonFormField<String>(
                    initialValue:
                        prods.any((p) => safeStr(p['id']) == productId)
                            ? productId
                            : null,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      hintText: 'Chọn sản phẩm sợi',
                      prefixIcon: Icon(LucideIcons.package, size: 16),
                    ),
                    items: prods
                        .map((p) => DropdownMenuItem(
                              value: safeStr(p['id']),
                              child: Text(
                                '${safeStr(p['sku'])} — ${safeStr(p['name'])}',
                                overflow: TextOverflow.ellipsis,
                              ),
                            ))
                        .toList(),
                    onChanged: (v) => setModal(() => productId = v),
                  ),
                  const SizedBox(height: 11),
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const XnkFieldLabel('Số lượng (kg)',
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
                            XnkFieldLabel('Đơn giá ($currency)',
                                required: true),
                            TextField(
                              controller: priceCtrl,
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
                    ],
                  ),
                  const SizedBox(height: 11),
                  Row(
                    children: [
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            const XnkFieldLabel('Tiền tệ'),
                            DropdownButtonFormField<String>(
                              initialValue: currency,
                              items: const [
                                DropdownMenuItem(
                                    value: 'USD', child: Text('USD')),
                                DropdownMenuItem(
                                    value: 'VND', child: Text('VND')),
                              ],
                              onChanged: (v) =>
                                  setModal(() => currency = v ?? 'USD'),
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
                            TextField(
                              controller: termCtrl,
                              style: AppTheme.mono(size: 13),
                            ),
                          ],
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 11),
                  const XnkFieldLabel('Ghi chú'),
                  TextField(
                    controller: noteCtrl,
                    decoration: const InputDecoration(
                      hintText: 'Điều khoản giao nhận, ghi chú nội bộ...',
                    ),
                  ),
                  const SizedBox(height: 18),
                  SizedBox(
                    width: double.infinity,
                    child: FilledButton.icon(
                      icon: const Icon(LucideIcons.check, size: 17),
                      onPressed: () async {
                        if (partnerId == null || productId == null) {
                          showXnkSnack(
                            context,
                            'Vui lòng chọn đối tác và sản phẩm',
                            isError: true,
                          );
                          return;
                        }
                        try {
                          final items = [
                            {
                              'productId': productId,
                              'quantity': safeNum(qtyCtrl.text),
                              'unitPrice': safeNum(priceCtrl.text),
                            }
                          ];
                          if (orderType == 'PO') {
                            await api.post('/api/orders/purchase', data: {
                              'poNumber': numCtrl.text.trim(),
                              'poDate': DateTime.now().toUtc().toIso8601String(),
                              'supplierId': partnerId,
                              'currency': currency,
                              'deliveryTerm': termCtrl.text.trim(),
                              'notes': noteCtrl.text.trim(),
                              'items': items,
                            });
                          } else {
                            await api.post('/api/orders/sales', data: {
                              'soNumber': numCtrl.text.trim(),
                              'soDate': DateTime.now().toUtc().toIso8601String(),
                              'customerId': partnerId,
                              'currency': currency,
                              'deliveryTerm': termCtrl.text.trim(),
                              'notes': noteCtrl.text.trim(),
                              'items': items,
                            });
                          }
                          if (ctx.mounted) Navigator.pop(ctx);
                          if (mounted) {
                            showXnkSnack(
                              context,
                              'Đã tạo đơn $orderType thành công',
                              isSuccess: true,
                            );
                            _load();
                          }
                        } catch (e) {
                          if (mounted) {
                            showXnkSnack(context, e.toString(), isError: true);
                          }
                        }
                      },
                      label: const Text('Lưu đơn hàng'),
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
    final impPending = _shipments
        .where((s) =>
            safeStr(s['type']).toLowerCase() != 'export' &&
            !isShipmentCompleted(s['status']) &&
            !isShipmentCancelled(s['status']))
        .length;
    final expPending = _shipments
        .where((s) =>
            safeStr(s['type']).toLowerCase() == 'export' &&
            !isShipmentCompleted(s['status']) &&
            !isShipmentCancelled(s['status']))
        .length;

    return Scaffold(
      backgroundColor: AppColors.canvas(context),
      floatingActionButton: CompactFab(
        onPressed: () async {
          if (_segment == 3) {
            await _openCreateOrderSheet();
            return;
          }
          final created = await pushXnkScreen<bool>(
            context,
            ShipmentFormScreen(
              fixedType: _segment == 0
                  ? 'Import'
                  : _segment == 1
                      ? 'Export'
                      : null,
            ),
          );
          if (created == true) _load();
        },
        icon: LucideIcons.plus,
        label: _segment == 0
            ? 'Lô nhập'
            : _segment == 1
                ? 'Lô xuất'
                : _segment == 3
                    ? 'Tạo PO/SO'
                    : 'Thêm lô',
      ),
      body: Column(
        children: [
          Container(
            color: AppColors.surface(context),
            child: Column(
              children: [
                UnderlineTabStrip(
                  labels: [
                    'Nhập khẩu',
                    'Xuất khẩu',
                    'Tất cả (${_shipments.length})',
                    'PO / SO (${_purchaseOrders.length + _salesOrders.length})',
                  ],
                  badges: [impPending, expPending, null, null],
                  selectedIndex: _segment,
                  onChanged: (i) => setState(() => _segment = i),
                ),
                Divider(height: 1, color: AppColors.border(context)),
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
                  child: Column(
                    children: [
                      SearchFilterBar(
                        controller: _searchCtrl,
                        hint: _segment == 3
                            ? 'Tìm số PO/SO, đối tác...'
                            : 'Tìm mã lô, đối tác, sợi, Invoice, B/L...',
                        onChanged: (_) => setState(() {}),
                      ),
                      if (_segment != 3) ...[
                        const SizedBox(height: 9),
                        SizedBox(
                          height: 32,
                          child: ListView(
                            scrollDirection: Axis.horizontal,
                            children: [
                              _filterPill('ALL', 'Tất cả'),
                              const SizedBox(width: 6),
                              _filterPill('OPEN', 'Đang mở'),
                              const SizedBox(width: 6),
                              _filterPill('ETA', 'Cảnh báo ETA'),
                              const SizedBox(width: 6),
                              _filterPill('DONE', 'Đã chốt sổ'),
                            ],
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
                ? const XnkShimmerList(count: 5, itemHeight: 118)
                : _error != null
                    ? ErrorRetryView(message: _error!, onRetry: _load)
                    : _segment == 3
                        ? _buildOrdersList()
                        : _buildShipmentsList(),
          ),
        ],
      ),
    );
  }

  Widget _filterPill(String key, String label) {
    final active = _statusFilter == key;
    return GestureDetector(
      onTap: () {
        HapticFeedback.selectionClick();
        setState(() => _statusFilter = key);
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

  Widget _buildShipmentsList() {
    final list = _filteredShipments();
    if (list.isEmpty) {
      return RefreshIndicator(
        onRefresh: () => _load(force: true),
        child: ListView(
          children: const [
            SizedBox(height: 80),
            EmptyPlaceholder(
              icon: LucideIcons.ship,
              title: 'Không tìm thấy lô hàng phù hợp',
              subtitle:
                  'Thử đổi bộ lọc trạng thái hoặc bấm nút tạo lô hàng mới bên dưới.',
            ),
          ],
        ),
      );
    }

    return RefreshIndicator(
      color: AppColors.primary(context),
      onRefresh: () => _load(force: true),
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 92),
        itemCount: list.length,
        itemBuilder: (ctx, i) {
          final s = list[i];
          final isExp = safeStr(s['type']).toLowerCase() == 'export';
          final done = isShipmentCompleted(s['status']);
          final cancelled = isShipmentCancelled(s['status']);
          final incomplete = !done && !cancelled;
          final st = shipmentStatusMeta(s['status']);
          final eta = getEtaStatus(s);
          final partner = isExp
              ? safeStr(s['customerName'], safeStr(s['supplierName'], '—'))
              : safeStr(s['supplierName'], safeStr(s['customerName'], '—'));
          final curr = safeStr(s['currency'], 'USD');
          final prods =
              (s['productNames'] as List? ?? []).map((e) => e.toString()).toList();
          final invs =
              (s['invoiceNumbers'] as List? ?? []).map((e) => e.toString()).toList();
          final decls = (s['declarationNumbers'] as List? ?? [])
              .map((e) => e.toString())
              .toList();
          final pol = safeStr(s['portOfLoading']);
          final pod = safeStr(s['portOfDischarge']);

          return XnkCard(
            margin: const EdgeInsets.only(bottom: 10),
            color: incomplete ? AppColors.pendingRowBg(context) : null,
            accentStripColor: incomplete
                ? AppColors.amber
                : (isExp ? AppColors.emerald : AppColors.ocean),
            onTap: () async {
              await pushXnkScreen(
                context,
                ShipmentDetailScreen(shipmentId: safeStr(s['id'])),
              );
              _load();
            },
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          Text(
                            safeStr(s['shipmentCode']),
                            style: AppTheme.mono(
                              size: 13.8,
                              weight: FontWeight.w700,
                              color: AppColors.primary(context),
                            ),
                          ),
                          StatusPill(
                            label: isExp ? 'Xuất khẩu' : 'Nhập khẩu',
                            color: isExp ? AppColors.emerald : AppColors.ocean,
                          ),
                          if (done)
                            Icon(LucideIcons.lock,
                                size: 13.5, color: AppColors.teal(context)),
                        ],
                      ),
                    ),
                    Text(
                      fmtMoney(s['totalValue'], curr),
                      style: AppTheme.mono(
                        size: 13.8,
                        weight: FontWeight.w700,
                        color: AppColors.text(context),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(
                  partner,
                  style: TextStyle(
                    fontSize: 13.4,
                    fontWeight: FontWeight.w700,
                    color: AppColors.text(context),
                  ),
                ),
                if (pol.isNotEmpty || pod.isNotEmpty) ...[
                  const SizedBox(height: 3.5),
                  Row(
                    children: [
                      Icon(LucideIcons.anchor,
                          size: 12, color: AppColors.muted(context)),
                      const SizedBox(width: 5),
                      Expanded(
                        child: Text(
                          '${pol.isEmpty ? 'POL ?' : pol} → ${pod.isEmpty ? 'POD ?' : pod}',
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: TextStyle(
                            fontSize: 11.6,
                            color: AppColors.muted(context),
                          ),
                        ),
                      ),
                    ],
                  ),
                ],
                if (prods.isNotEmpty) ...[
                  const SizedBox(height: 4),
                  Text(
                    prods.first +
                        (prods.length > 1
                            ? ' (+${prods.length - 1} mặt hàng)'
                            : ''),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: TextStyle(
                      fontSize: 12.2,
                      color: AppColors.textSub(context),
                    ),
                  ),
                ],
                if (invs.isNotEmpty || decls.isNotEmpty) ...[
                  const SizedBox(height: 7),
                  Wrap(
                    spacing: 6,
                    runSpacing: 4,
                    children: [
                      ...invs.take(2).map((inv) => MonoTag('INV: $inv')),
                      ...decls.take(2).map((d) => MonoTag(
                            'TK: $d',
                            color: AppColors.emerald,
                            bgColor: AppColors.emeraldBg(context),
                          )),
                    ],
                  ),
                ],
                const SizedBox(height: 8),
                Row(
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: [
                    Expanded(
                      child: Wrap(
                        spacing: 6,
                        runSpacing: 4,
                        crossAxisAlignment: WrapCrossAlignment.center,
                        children: [
                          StatusPill(label: st.label, color: st.color, dot: true),
                          if (eta != null)
                            StatusPill(
                              label: eta.label,
                              color: eta.color,
                              icon: eta.urgent ? LucideIcons.clock : null,
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      fmtQty(s['totalQuantity']),
                      style: AppTheme.mono(
                        size: 11.8,
                        weight: FontWeight.w600,
                        color: AppColors.muted(context),
                      ),
                    ),
                    if (!done)
                      PopupMenuButton<String>(
                        padding: EdgeInsets.zero,
                        icon: Icon(
                          LucideIcons.ellipsisVertical,
                          size: 18,
                          color: AppColors.muted(context),
                        ),
                        onSelected: (act) async {
                          if (act == 'edit') {
                            final ok = await pushXnkScreen<bool>(
                              context,
                              ShipmentFormScreen(
                                shipmentId: safeStr(s['id']),
                                fixedType: safeStr(s['type']),
                              ),
                            );
                            if (ok == true) _load();
                          } else if (act == 'del') {
                            _deleteShipment(s);
                          }
                        },
                        itemBuilder: (_) => [
                          const PopupMenuItem(
                            value: 'edit',
                            child: Row(
                              children: [
                                Icon(LucideIcons.pencil, size: 15),
                                SizedBox(width: 8),
                                Text('Chỉnh sửa lô'),
                              ],
                            ),
                          ),
                          PopupMenuItem(
                            value: 'del',
                            child: Row(
                              children: [
                                Icon(LucideIcons.trash2,
                                    size: 15, color: AppColors.danger(context)),
                                const SizedBox(width: 8),
                                Text(
                                  'Xóa lô hàng',
                                  style: TextStyle(
                                      color: AppColors.danger(context)),
                                ),
                              ],
                            ),
                          ),
                        ],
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

  Widget _buildOrdersList() {
    final kw = _searchCtrl.text.trim().toLowerCase();
    final combined = <Map<String, dynamic>>[
      ..._purchaseOrders.map((e) => {...e, '_kind': 'PO'}),
      ..._salesOrders.map((e) => {...e, '_kind': 'SO'}),
    ].where((o) {
      if (kw.isEmpty) return true;
      final hay = [
        o['poNumber'],
        o['soNumber'],
        o['supplierName'],
        o['customerName'],
      ].join(' ').toLowerCase();
      return hay.contains(kw);
    }).toList();

    if (combined.isEmpty) {
      return const EmptyPlaceholder(
        icon: LucideIcons.clipboardList,
        title: 'Chưa có đơn hàng PO / SO',
        subtitle: 'Bấm "Tạo PO/SO" để khởi tạo đơn mua vào hoặc đơn bán ra.',
      );
    }

    return RefreshIndicator(
      color: AppColors.primary(context),
      onRefresh: () => _load(force: true),
      child: ListView.builder(
        padding: const EdgeInsets.fromLTRB(14, 12, 14, 92),
        itemCount: combined.length,
        itemBuilder: (_, i) {
          final o = combined[i];
          final isPo = o['_kind'] == 'PO';
          final num = isPo ? safeStr(o['poNumber']) : safeStr(o['soNumber']);
          final partner =
              isPo ? safeStr(o['supplierName']) : safeStr(o['customerName']);
          final date = isPo ? o['poDate'] : o['soDate'];
          final curr = safeStr(o['currency'], 'USD');

          return XnkCard(
            margin: const EdgeInsets.only(bottom: 10),
            accentStripColor: isPo ? AppColors.ocean : AppColors.emerald,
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
                            num,
                            color: isPo ? AppColors.ocean : AppColors.emerald,
                            bgColor: isPo
                                ? AppColors.primarySoft(context)
                                : AppColors.emeraldBg(context),
                          ),
                          StatusPill(
                            label: isPo ? 'Đơn mua PO' : 'Đơn bán SO',
                            color: isPo ? AppColors.ocean : AppColors.emerald,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(width: 8),
                    Text(
                      fmtMoney(o['totalValue'], curr),
                      style: AppTheme.mono(size: 13.5, weight: FontWeight.w700),
                    ),
                    IconButton(
                      icon: Icon(LucideIcons.trash2,
                          size: 16.5, color: AppColors.danger(context)),
                      visualDensity: VisualDensity.compact,
                      constraints:
                          const BoxConstraints(minWidth: 32, minHeight: 32),
                      padding: EdgeInsets.zero,
                      onPressed: () async {
                        final ok = await showXnkConfirm(
                          context,
                          title: 'Xóa đơn $num',
                          message: 'Bạn có chắc muốn xóa đơn hàng này?',
                          confirmLabel: 'Xóa đơn',
                          isDanger: true,
                        );
                        if (!ok) return;
                        try {
                          await ref.read(apiClientProvider).delete(
                              '/api/orders/${isPo ? 'purchase' : 'sales'}/${o['id']}');
                          _load();
                        } catch (e) {
                          if (mounted) {
                            showXnkSnack(context, e.toString(), isError: true);
                          }
                        }
                      },
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(partner,
                    style: const TextStyle(
                        fontSize: 13.5, fontWeight: FontWeight.w700)),
                const SizedBox(height: 4),
                Text(
                  'Ngày lập: ${fmtDate(date)} · ${safeStr(o['deliveryTerm'], '—')} · ${safeStr(o['status'], 'Mới tạo')}',
                  style:
                      TextStyle(fontSize: 12, color: AppColors.muted(context)),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}
