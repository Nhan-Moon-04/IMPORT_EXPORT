import 'dart:async';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../documents/invoice_detail_screen.dart';
import '../goods/product_detail_screen.dart';
import '../partners/partner_detail_screen.dart';
import '../shipments/shipment_detail_screen.dart';

class GlobalSearchScreen extends ConsumerStatefulWidget {
  const GlobalSearchScreen({super.key});

  @override
  ConsumerState<GlobalSearchScreen> createState() => _GlobalSearchScreenState();
}

class _GlobalSearchScreenState extends ConsumerState<GlobalSearchScreen> {
  final _ctl = TextEditingController();
  Timer? _debounce;
  String _entityType = 'all';
  List<Map<String, dynamic>> _results = [];
  bool _loading = false;
  String? _error;
  int _seq = 0;

  @override
  void dispose() {
    _debounce?.cancel();
    _ctl.dispose();
    super.dispose();
  }

  void _scheduleSearch() {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 280), _runSearch);
  }

  Future<void> _runSearch() async {
    final q = _ctl.text.trim();
    final seq = ++_seq;
    if (q.length < 2) {
      setState(() {
        _results = [];
        _loading = false;
        _error = null;
      });
      return;
    }
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(apiClientProvider).get(
        '/api/search',
        query: {
          'query': q,
          if (_entityType != 'all') 'entityType': _entityType,
        },
        forceRefresh: true,
      );
      if (!mounted || seq != _seq) return;
      setState(() {
        _results = extractList(res);
        _loading = false;
      });
    } catch (e) {
      if (!mounted || seq != _seq) return;
      setState(() {
        _error = e.toString();
        _loading = false;
      });
    }
  }

  (IconData, String, Tone) _meta(String type) => switch (type.toLowerCase()) {
        'shipment' => (LucideIcons.ship, 'Lô hàng', Tone.primary),
        'product' => (LucideIcons.package, 'Sản phẩm', Tone.export),
        'supplier' => (LucideIcons.factory, 'Nhà cung cấp', Tone.primary),
        'customer' => (LucideIcons.building2, 'Khách hàng', Tone.export),
        'invoice' => (LucideIcons.receiptText, 'Chứng từ', Tone.warn),
        'customsdeclaration' => (LucideIcons.shieldCheck, 'Tờ khai HQ', Tone.warn),
        'booking' => (LucideIcons.anchor, 'Booking', Tone.neutral),
        'container' => (LucideIcons.container, 'Container', Tone.neutral),
        _ => (LucideIcons.fileSearch, type, Tone.neutral),
      };

  Future<void> _openResult(Map<String, dynamic> r) async {
    final type = safeStr(r['entityType']).toLowerCase();
    final id = safeStr(r['id']);
    if (id.isEmpty) return;

    switch (type) {
      case 'shipment':
        await pushPage(context, ShipmentDetailScreen(shipmentId: id));
      case 'product':
        await pushPage(context, ProductDetailScreen(productId: id));
      case 'supplier':
        await pushPage(context, PartnerDetailScreen(partnerId: id, isSupplier: true));
      case 'customer':
        await pushPage(context, PartnerDetailScreen(partnerId: id, isSupplier: false));
      case 'invoice':
        await pushPage(context, InvoiceDetailScreen(invoiceId: id));
      case 'customsdeclaration':
        try {
          final cd = extractMap(await ref.read(apiClientProvider).get('/api/customsdeclarations/$id'));
          final sid = safeStr(cd['shipmentId']);
          if (sid.isNotEmpty && mounted) {
            await pushPage(context, ShipmentDetailScreen(shipmentId: sid, initialTab: 2));
            return;
          }
        } catch (_) {}
        if (mounted) _showQuickInfo(r);
      default:
        _showQuickInfo(r);
    }
  }

  void _showQuickInfo(Map<String, dynamic> r) {
    final m = _meta(safeStr(r['entityType']));
    showXSheet<void>(
      context,
      title: safeStr(r['title']),
      subtitle: m.$2,
      builder: (_) => Padding(
        padding: const EdgeInsets.fromLTRB(20, 14, 20, 28),
        child: InfoList([
          InfoRow('Loại', m.$2),
          InfoRow('Tiêu đề', safeStr(r['title']), copyable: true),
          if (safeStr(r['subTitle']).isNotEmpty) InfoRow('Thông tin phụ', safeStr(r['subTitle'])),
          if (safeStr(r['description']).isNotEmpty) InfoRow('Mô tả', safeStr(r['description'])),
          if (parseDate(r['date']) != null) InfoRow('Ngày', fmtDate(r['date'])),
        ]),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        titleSpacing: 0,
        title: Padding(
          padding: const EdgeInsets.only(right: 12),
          child: TextField(
            controller: _ctl,
            autofocus: true,
            textInputAction: TextInputAction.search,
            onChanged: (_) {
              setState(() {});
              _scheduleSearch();
            },
            onSubmitted: (_) => _runSearch(),
            decoration: InputDecoration(
              hintText: 'Tìm mã lô, SKU, đối tác, invoice, tờ khai…',
              isDense: true,
              suffixIcon: _ctl.text.isEmpty
                  ? null
                  : IconButton(
                      tooltip: 'Xoá',
                      icon: const Icon(LucideIcons.x, size: 18),
                      onPressed: () {
                        _ctl.clear();
                        _runSearch();
                      },
                    ),
            ),
          ),
        ),
      ),
      body: Column(children: [
        Padding(
          padding: const EdgeInsets.symmetric(vertical: 8),
          child: XFilterChips<String>(
            options: const [
              ('all', 'Tất cả'),
              ('shipment', 'Lô hàng'),
              ('product', 'Sản phẩm'),
              ('supplier', 'NCC'),
              ('customer', 'Khách hàng'),
              ('invoice', 'Chứng từ'),
              ('customsdeclaration', 'Tờ khai'),
            ],
            selected: _entityType,
            onChanged: (v) {
              setState(() => _entityType = v);
              _runSearch();
            },
          ),
        ),
        Expanded(
          child: _ctl.text.trim().length < 2
              ? const XEmpty(
                  icon: LucideIcons.search,
                  title: 'Nhập tối thiểu 2 ký tự để tra cứu',
                  message: 'Hỗ trợ tìm mã lô, số B/L, SKU sợi, nhà cung cấp, khách hàng, Invoice và tờ khai.',
                )
              : _loading
                  ? const XLoadingList(count: 5, height: 72)
                  : _error != null
                      ? XError(message: _error!, onRetry: _runSearch)
                      : _results.isEmpty
                          ? XEmpty(
                              icon: LucideIcons.searchX,
                              title: 'Không tìm thấy kết quả cho "${_ctl.text.trim()}"',
                            )
                          : ListView.separated(
                              padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
                              itemCount: _results.length,
                              separatorBuilder: (_, _) => const SizedBox(height: 8),
                              itemBuilder: (ctx, i) {
                                final r = _results[i];
                                final m = _meta(safeStr(r['entityType']));
                                return XCard(
                                  accent: ctx.tone(m.$3),
                                  onTap: () => _openResult(r),
                                  padding: EdgeInsets.zero,
                                  child: XListRow(
                                    icon: m.$1,
                                    iconColor: ctx.tone(m.$3),
                                    title: safeStr(r['title'], '—'),
                                    subtitle: [
                                      safeStr(r['subTitle']),
                                      safeStr(r['description']),
                                      if (parseDate(r['date']) != null) fmtDate(r['date']),
                                    ].where((e) => e.isNotEmpty).join(' · '),
                                    trailing: StatusChip(m.$2, tone: m.$3, dense: true),
                                    showChevron: true,
                                  ),
                                );
                              },
                            ),
        ),
      ]),
    );
  }
}
