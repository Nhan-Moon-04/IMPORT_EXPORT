import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/widgets/common_widgets.dart';
import '../shipments/shipment_detail_screen.dart';

class FinanceScreen extends ConsumerStatefulWidget {
  final int initialTab; // 0: Giá trị lô nhập, 1: Thanh toán & Dòng tiền, 2: Phân bổ giá vốn

  const FinanceScreen({super.key, this.initialTab = 0});

  @override
  ConsumerState<FinanceScreen> createState() => _FinanceScreenState();
}

class _FinanceScreenState extends ConsumerState<FinanceScreen> {
  late int _tab;
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _shipments = [];

  // Cost allocation quick simulator
  String? _allocShipmentId;
  final _freightCtrl = TextEditingController(text: '1200');
  final _customsFeeCtrl = TextEditingController(text: '350');
  final _truckingCtrl = TextEditingController(text: '250');

  @override
  void initState() {
    super.initState();
    _tab = widget.initialTab;
    _load();
  }

  @override
  void dispose() {
    _freightCtrl.dispose();
    _customsFeeCtrl.dispose();
    _truckingCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(apiClientProvider).get('/api/shipments', query: {'pageSize': 250});
      if (!mounted) return;
      final list = extractList(res);
      setState(() {
        _shipments = list;
        if (_allocShipmentId == null && list.isNotEmpty) {
          _allocShipmentId = safeStr(list.first['id']);
        }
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

  @override
  Widget build(BuildContext context) {
    final impUsd = _shipments
        .where((s) =>
            safeStr(s['type']).toLowerCase() != 'export' &&
            safeStr(s['currency'], 'USD').toUpperCase() == 'USD')
        .fold<double>(0, (sum, s) => sum + safeNum(s['totalValue']));
    final expUsd = _shipments
        .where((s) =>
            safeStr(s['type']).toLowerCase() == 'export' &&
            safeStr(s['currency'], 'USD').toUpperCase() == 'USD')
        .fold<double>(0, (sum, s) => sum + safeNum(s['totalValue']));

    return Scaffold(
      appBar: AppBar(title: const Text('Tài chính & Giá vốn')),
      body: Column(
        children: [
          Container(
            color: AppColors.surface(context),
            padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  ChoiceChip(
                    label: const Text('Giá trị lô nhập'),
                    selected: _tab == 0,
                    onSelected: (_) => setState(() => _tab = 0),
                  ),
                  const SizedBox(width: 8),
                  ChoiceChip(
                    label: const Text('Thanh toán & Dòng tiền'),
                    selected: _tab == 1,
                    onSelected: (_) => setState(() => _tab = 1),
                  ),
                  const SizedBox(width: 8),
                  ChoiceChip(
                    label: const Text('Phân bổ giá vốn'),
                    selected: _tab == 2,
                    onSelected: (_) => setState(() => _tab = 2),
                  ),
                ],
              ),
            ),
          ),
          Divider(height: 1, color: AppColors.border(context)),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _error != null
                    ? ErrorRetryView(message: _error!, onRetry: _load)
                    : _tab == 2
                        ? _buildCostAllocation()
                        : _buildLedger(impUsd, expUsd),
          ),
        ],
      ),
    );
  }

  Widget _buildLedger(double impUsd, double expUsd) {
    final list = _tab == 0
        ? _shipments
            .where((s) => safeStr(s['type']).toLowerCase() != 'export')
            .toList()
        : _shipments;

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        padding: const EdgeInsets.all(14),
        children: [
          Row(
            children: [
              Expanded(
                child: XnkCard(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Tổng chi Nhập (USD)',
                          style: TextStyle(fontSize: 11.5, color: AppColors.muted(context))),
                      const SizedBox(height: 4),
                      Text(
                        fmtMoney(impUsd, 'USD'),
                        style: AppTheme.mono(size: 15, color: AppColors.cobalt),
                      ),
                    ],
                  ),
                ),
              ),
              const SizedBox(width: 10),
              Expanded(
                child: XnkCard(
                  padding: const EdgeInsets.all(12),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text('Tổng thu Xuất (USD)',
                          style: TextStyle(fontSize: 11.5, color: AppColors.muted(context))),
                      const SizedBox(height: 4),
                      Text(
                        fmtMoney(expUsd, 'USD'),
                        style: AppTheme.mono(size: 15, color: AppColors.emerald),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
          const SizedBox(height: 12),
          ...list.map((s) {
            final isExp = safeStr(s['type']).toLowerCase() == 'export';
            final curr = safeStr(s['currency'], 'USD');
            final st = shipmentStatusMeta(s['status']);
            return XnkCard(
              margin: const EdgeInsets.only(bottom: 10),
              accentStripColor: isExp ? AppColors.emerald : AppColors.cobalt,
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
                    children: [
                      MonoTag(safeStr(s['shipmentCode'])),
                      const SizedBox(width: 6),
                      StatusPill(label: st.label, color: st.color, dot: true),
                      const Spacer(),
                      Text(
                        fmtMoney(s['totalValue'], curr),
                        style: AppTheme.mono(
                          size: 14,
                          weight: FontWeight.w700,
                          color: isExp ? AppColors.emerald : AppColors.cobalt,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(
                    isExp
                        ? safeStr(s['customerName'], '—')
                        : safeStr(s['supplierName'], '—'),
                    style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                  ),
                  const SizedBox(height: 3),
                  Text(
                    'KL: ${fmtQty(s['totalQuantity'])} · ${safeStr(s['deliveryTerm'], '—')} · ${fmtDate(s['createdAt'])}',
                    style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
                  ),
                ],
              ),
            );
          }),
        ],
      ),
    );
  }

  Widget _buildCostAllocation() {
    final selected = _shipments.firstWhere(
      (s) => safeStr(s['id']) == _allocShipmentId,
      orElse: () => _shipments.isNotEmpty ? _shipments.first : {},
    );
    final qty = safeNum(selected['totalQuantity']);
    final baseVal = safeNum(selected['totalValue']);
    final curr = safeStr(selected['currency'], 'USD');
    final extra = safeNum(_freightCtrl.text) +
        safeNum(_customsFeeCtrl.text) +
        safeNum(_truckingCtrl.text);
    final landedTotal = baseVal + extra;
    final perKg = qty > 0 ? landedTotal / qty : 0.0;
    final extraPerKg = qty > 0 ? extra / qty : 0.0;

    return ListView(
      padding: const EdgeInsets.all(14),
      children: [
        XnkCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const Text('Phân bổ chi phí Logistics vào giá vốn / kg',
                  style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
              const SizedBox(height: 12),
              DropdownButtonFormField<String>(
                initialValue: _shipments.any((s) => safeStr(s['id']) == _allocShipmentId)
                    ? _allocShipmentId
                    : null,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Chọn lô hàng phân bổ'),
                items: _shipments
                    .map((s) => DropdownMenuItem(
                          value: safeStr(s['id']),
                          child: Text(
                            '${safeStr(s['shipmentCode'])} (${fmtQty(s['totalQuantity'])})',
                            overflow: TextOverflow.ellipsis,
                          ),
                        ))
                    .toList(),
                onChanged: (v) => setState(() => _allocShipmentId = v),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: _freightCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: InputDecoration(labelText: 'Cước tàu ($curr)'),
                      onChanged: (_) => setState(() {}),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _customsFeeCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: InputDecoration(labelText: 'Phí HQ/Local ($curr)'),
                      onChanged: (_) => setState(() {}),
                    ),
                  ),
                  const SizedBox(width: 8),
                  Expanded(
                    child: TextField(
                      controller: _truckingCtrl,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      decoration: InputDecoration(labelText: 'Vận tải ($curr)'),
                      onChanged: (_) => setState(() {}),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: 12),
        XnkCard(
          color: AppColors.primarySoft(context),
          child: Column(
            children: [
              KeyValueRow(label: 'Giá trị hàng hóa gốc', value: fmtMoney(baseVal, curr), mono: true),
              KeyValueRow(label: 'Tổng chi phí phát sinh', value: fmtMoney(extra, curr), mono: true),
              KeyValueRow(label: 'Chi phí phân bổ / kg', value: '${fmtMoney(extraPerKg, curr, 4)}/kg', mono: true),
              const Divider(),
              KeyValueRow(
                label: 'Tổng Landed Cost cả lô',
                value: fmtMoney(landedTotal, curr),
                mono: true,
                valueColor: AppColors.primary(context),
              ),
              KeyValueRow(
                label: 'Đơn giá vốn về kho / kg',
                value: '${fmtMoney(perKg, curr, 4)}/kg',
                mono: true,
                valueColor: AppColors.emerald,
              ),
            ],
          ),
        ),
      ],
    );
  }
}
