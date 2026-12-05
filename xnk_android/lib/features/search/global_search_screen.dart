import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/widgets/common_widgets.dart';
import '../shipments/shipment_detail_screen.dart';

class GlobalSearchScreen extends ConsumerStatefulWidget {
  const GlobalSearchScreen({super.key});

  @override
  ConsumerState<GlobalSearchScreen> createState() => _GlobalSearchScreenState();
}

class _GlobalSearchScreenState extends ConsumerState<GlobalSearchScreen> {
  final _ctrl = TextEditingController();
  Timer? _debounce;
  String _entityType = '';
  bool _loading = false;
  List<Map<String, dynamic>> _results = [];

  @override
  void dispose() {
    _debounce?.cancel();
    _ctrl.dispose();
    super.dispose();
  }

  void _onChanged(String val) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 280), _search);
  }

  Future<void> _search() async {
    final kw = _ctrl.text.trim();
    if (kw.isEmpty) {
      setState(() => _results = []);
      return;
    }
    setState(() => _loading = true);
    try {
      final res = await ref.read(apiClientProvider).get('/api/search', query: {
        'keyword': kw,
        if (_entityType.isNotEmpty) 'entityType': _entityType,
        'pageSize': 50,
      });
      if (!mounted) return;
      setState(() {
        _results = extractList(res);
        _loading = false;
      });
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: TextField(
          controller: _ctrl,
          autofocus: true,
          onChanged: _onChanged,
          onSubmitted: (_) => _search(),
          decoration: const InputDecoration(
            hintText: 'Tìm mã lô, B/L, SKU sợi, NCC, KH, Invoice...',
            border: InputBorder.none,
            enabledBorder: InputBorder.none,
            focusedBorder: InputBorder.none,
            fillColor: Colors.transparent,
            filled: false,
          ),
        ),
        actions: [
          if (_ctrl.text.isNotEmpty)
            IconButton(
              icon: const Icon(Icons.close_rounded),
              onPressed: () {
                _ctrl.clear();
                setState(() => _results = []);
              },
            ),
        ],
      ),
      body: Column(
        children: [
          Container(
            color: AppColors.surface(context),
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
            child: SingleChildScrollView(
              scrollDirection: Axis.horizontal,
              child: Row(
                children: [
                  _chip('', 'Tất cả'),
                  _chip('Shipment', 'Lô hàng'),
                  _chip('Product', 'Sản phẩm'),
                  _chip('Supplier', 'NCC'),
                  _chip('Customer', 'Khách hàng'),
                  _chip('Invoice', 'Hóa đơn/HĐ'),
                ],
              ),
            ),
          ),
          Divider(height: 1, color: AppColors.border(context)),
          Expanded(
            child: _loading
                ? const Center(child: CircularProgressIndicator())
                : _results.isEmpty
                    ? EmptyPlaceholder(
                        icon: Icons.search_rounded,
                        title: _ctrl.text.trim().isEmpty
                            ? 'Tra cứu nhanh toàn hệ thống'
                            : 'Không tìm thấy kết quả phù hợp',
                        subtitle:
                            'Nhập mã lô, số B/L, mã sợi, tên đối tác hoặc số hóa đơn.',
                      )
                    : ListView.builder(
                        padding: const EdgeInsets.all(14),
                        itemCount: _results.length,
                        itemBuilder: (_, i) {
                          final r = _results[i];
                          final type = safeStr(r['entityType']);
                          return XnkCard(
                            margin: const EdgeInsets.only(bottom: 8),
                            onTap: () {
                              if (type.toLowerCase().contains('shipment')) {
                                Navigator.push(
                                  context,
                                  MaterialPageRoute(
                                    builder: (_) =>
                                        ShipmentDetailScreen(shipmentId: safeStr(r['id'])),
                                  ),
                                );
                              }
                            },
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      StatusPill(label: type, color: AppColors.cobalt),
                                      const SizedBox(height: 5),
                                      Text(
                                        safeStr(r['title']),
                                        style: const TextStyle(
                                            fontSize: 13.5, fontWeight: FontWeight.w700),
                                      ),
                                      if (safeStr(r['subTitle']).isNotEmpty)
                                        Text(
                                          safeStr(r['subTitle']),
                                          style: TextStyle(
                                              fontSize: 12, color: AppColors.muted(context)),
                                        ),
                                    ],
                                  ),
                                ),
                                if (r['date'] != null)
                                  Text(fmtDate(r['date']),
                                      style: AppTheme.mono(
                                          size: 11.5, color: AppColors.muted(context))),
                              ],
                            ),
                          );
                        },
                      ),
          ),
        ],
      ),
    );
  }

  Widget _chip(String key, String label) {
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: ChoiceChip(
        label: Text(label),
        selected: _entityType == key,
        visualDensity: VisualDensity.compact,
        onSelected: (_) {
          setState(() => _entityType = key);
          _search();
        },
      ),
    );
  }
}
