import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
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
      backgroundColor: AppColors.canvas(context),
      appBar: AppBar(
        title: TextField(
          controller: _ctrl,
          autofocus: true,
          onChanged: _onChanged,
          onSubmitted: (_) => _search(),
          style: const TextStyle(color: Colors.white, fontSize: 14.5),
          cursorColor: const Color(0xFF5CB5F7),
          decoration: InputDecoration(
            hintText: 'Tìm mã lô, B/L, SKU sợi, NCC, KH, Invoice...',
            hintStyle: TextStyle(
              color: Colors.white.withValues(alpha: 0.55),
              fontSize: 13.5,
            ),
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
              icon: const Icon(LucideIcons.x, size: 18),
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
                ? const XnkShimmerList(count: 5, itemHeight: 78)
                : _results.isEmpty
                    ? EmptyPlaceholder(
                        icon: LucideIcons.search,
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
    final active = _entityType == key;
    return Padding(
      padding: const EdgeInsets.only(right: 6),
      child: GestureDetector(
        onTap: () {
          HapticFeedback.selectionClick();
          setState(() => _entityType = key);
          _search();
        },
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 160),
          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6.5),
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
      ),
    );
  }
}
