import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../shipments/shipment_detail_screen.dart';
import 'product_form_screen.dart';

class _ProdBundle {
  final Map<String, dynamic> product;
  final Map<String, dynamic> history;
  final List<Map<String, dynamic>> buyPrices;
  final List<Map<String, dynamic>> sellPrices;
  const _ProdBundle(this.product, this.history, this.buyPrices, this.sellPrices);
}

class ProductDetailScreen extends ConsumerStatefulWidget {
  final String productId;
  const ProductDetailScreen({super.key, required this.productId});

  @override
  ConsumerState<ProductDetailScreen> createState() => _ProductDetailScreenState();
}

class _ProductDetailScreenState extends ConsumerState<ProductDetailScreen> {
  int _reloadKey = 0;
  bool _changed = false;

  Future<_ProdBundle> _load(bool force) async {
    final api = ref.read(apiClientProvider);
    final auth = ref.read(authProvider);
    final p = extractMap(await api.get('/api/products/${widget.productId}', forceRefresh: force));
    Map<String, dynamic> hist = {};
    try {
      hist = extractMap(await api.get('/api/products/${widget.productId}/history', forceRefresh: force));
    } catch (_) {}
    List<Map<String, dynamic>> buys = [];
    List<Map<String, dynamic>> sells = [];
    if (auth.can(Mod.pricing)) {
      try {
        buys = extractList(await api.get('/api/purchase-prices', query: {'productId': widget.productId}, forceRefresh: force));
        final allSells = extractList(await api.get('/api/sale-prices', forceRefresh: force));
        final buyIds = buys.map((e) => safeStr(e['id'])).toSet();
        sells = allSells.where((s) => buyIds.contains(safeStr(s['purchasePriceId']))).toList();
      } catch (_) {}
    }
    return _ProdBundle(p, hist, buys, sells);
  }

  Future<void> _delete(Map<String, dynamic> p) async {
    final ok = await confirmAction(
      context,
      title: 'Xoá sản phẩm ${safeStr(p['sku'])}?',
      message: 'Sản phẩm sẽ bị xoá mềm khỏi danh mục.',
      confirmLabel: 'Xoá',
      danger: true,
    );
    if (!ok) return;
    try {
      await ref.read(apiClientProvider).delete('/api/products/${widget.productId}');
      if (mounted) {
        showSnack(context, 'Đã xoá sản phẩm');
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    return PopScope(
      canPop: false,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop) Navigator.pop(context, _changed);
      },
      child: Scaffold(
      appBar: AppBar(title: const Text('Chi tiết sản phẩm')),
      body: AsyncView<_ProdBundle>(
        key: ValueKey(_reloadKey),
        load: _load,
        builder: (ctx, b, reload) {
          final c = ctx.c;
          final p = b.product;
          final spec = p['specification'] is Map ? Map<String, dynamic>.from(p['specification'] as Map) : <String, dynamic>{};
          final histItems = listOf(b.history['history']);
          final unit = safeStr(p['unit'], 'kg');

          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: Sp.page, children: [
              XCard(
                accent: c.primary,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Expanded(
                      child: Wrap(
                        spacing: 8,
                        runSpacing: 6,
                        children: [
                          StatusChip(safeStr(p['sku'], '—'), tone: Tone.primary),
                          if (safeStr(p['hsCode']).isNotEmpty) StatusChip('HS ${safeStr(p['hsCode'])}'),
                        ],
                      ),
                    ),
                    if (auth.can(Mod.products, Act.edit))
                      IconButton(
                        tooltip: 'Sửa sản phẩm',
                        icon: const Icon(LucideIcons.pencil, size: 19),
                        onPressed: () async {
                          if (await pushPage<bool>(ctx, ProductFormScreen(existing: p)) == true && mounted) {
                            _changed = true;
                            setState(() => _reloadKey++);
                          }
                        },
                      ),
                    if (auth.can(Mod.products, Act.delete))
                      IconButton(
                        tooltip: 'Xoá sản phẩm',
                        icon: Icon(LucideIcons.trash2, size: 19, color: c.danger),
                        onPressed: () => _delete(p),
                      ),
                  ]),
                  const SizedBox(height: 10),
                  Text(safeStr(p['name'], '—'), style: ctx.tt.titleLarge),
                  if (safeStr(p['nameVi']).isNotEmpty && safeStr(p['nameVi']) != safeStr(p['name']))
                    Padding(
                      padding: const EdgeInsets.only(top: 4),
                      child: Text(safeStr(p['nameVi']), style: ctx.tt.bodySmall?.copyWith(color: c.textSub)),
                    ),
                ]),
              ),
              if (b.history.isNotEmpty) ...[
                const SizedBox(height: 14),
                MetricGrid([
                  MetricTile(
                    label: 'Tổng nhập (${safeInt(b.history['totalImports'])} lô)',
                    value: fmtQty(b.history['totalImportQuantity'], unit: unit),
                    tone: Tone.primary,
                  ),
                  MetricTile(
                    label: 'Tổng xuất (${safeInt(b.history['totalExports'])} lô)',
                    value: fmtQty(b.history['totalExportQuantity'], unit: unit),
                    tone: Tone.export,
                  ),
                  MetricTile(label: 'Tồn ước tính', value: fmtQty(b.history['remainingQuantity'], unit: unit)),
                  MetricTile(
                    label: 'Giá nhập TB',
                    value: b.history['averageImportPrice'] == null
                        ? '—'
                        : fmtMoney(b.history['averageImportPrice'], 'USD', 3),
                  ),
                ]),
              ],
              XSection(
                title: 'Thông số kỹ thuật',
                child: InfoList([
                  InfoRow('Loại sợi', safeStr(spec['yarnType'], safeStr(p['productGroup'], '—'))),
                  InfoRow('Thành phần', safeStr(spec['composition'], safeStr(p['composition'], '—'))),
                  if (safeStr(spec['denierCount']).isNotEmpty)
                    InfoRow('Denier / Filament', '${safeStr(spec['denierCount'])}${spec['filamentCount'] != null ? '/${spec['filamentCount']}F' : ''}'),
                  if (safeStr(spec['sDorTBR'] ?? spec['sdorTBR']).isNotEmpty)
                    InfoRow('Độ bóng', safeStr(spec['sDorTBR'] ?? spec['sdorTBR'])),
                  if (safeStr(spec['color']).isNotEmpty) InfoRow('Màu sắc', safeStr(spec['color'])),
                  if (safeStr(spec['tpm']).isNotEmpty) InfoRow('Độ xoắn (TPM)', safeStr(spec['tpm'])),
                  InfoRow('Xuất xứ', fmtCountry(safeStr(p['countryOfOrigin']))),
                  if (safeStr(p['manufacturer']).isNotEmpty) InfoRow('Nhà sản xuất', safeStr(p['manufacturer'])),
                  if (safeStr(spec['qualityStandard']).isNotEmpty) InfoRow('Tiêu chuẩn', safeStr(spec['qualityStandard'])),
                  if (safeStr(spec['certifications']).isNotEmpty) InfoRow('Chứng nhận', safeStr(spec['certifications'])),
                  if (safeStr(p['notes']).isNotEmpty) InfoRow('Ghi chú', safeStr(p['notes'])),
                ]),
              ),
              if (auth.can(Mod.pricing))
                XSection(
                  title: 'Bảng giá hiện hành',
                  boxed: b.buyPrices.isNotEmpty || b.sellPrices.isNotEmpty,
                  child: (b.buyPrices.isEmpty && b.sellPrices.isEmpty)
                      ? const XEmpty(icon: LucideIcons.tag, title: 'Chưa thiết lập giá cho sản phẩm này')
                      : InfoList([
                          for (final bp in b.buyPrices)
                            XListRow(
                              icon: LucideIcons.arrowDownLeft,
                              iconColor: c.import,
                              title: 'Giá mua · ${safeStr(bp['supplierName'], 'NCC')}',
                              subtitle: 'Hiệu lực ${fmtDate(bp['effectiveDate'])}',
                              trailing: Text(fmtMoney(bp['unitPrice'], safeStr(bp['currency'], 'USD'), 3),
                                  style: AppTheme.num(size: 14, weight: FontWeight.w700, color: c.import)),
                            ),
                          for (final sp in b.sellPrices)
                            XListRow(
                              icon: LucideIcons.arrowUpRight,
                              iconColor: c.export,
                              title: 'Giá bán · ${safeStr(sp['customerName'], safeStr(sp['outputSku']))}',
                              subtitle: '${safeStr(sp['outputSku'])} · Hiệu lực ${fmtDate(sp['effectiveDate'])}',
                              trailing: Text(fmtMoney(sp['unitPrice'], safeStr(sp['currency'], 'USD'), 3),
                                  style: AppTheme.num(size: 14, weight: FontWeight.w700, color: c.export)),
                            ),
                        ]),
                ),
              XSection(
                title: 'Lịch sử nhập / xuất (${histItems.length})',
                boxed: histItems.isNotEmpty,
                child: histItems.isEmpty
                    ? const XEmpty(icon: LucideIcons.history, title: 'Chưa có giao dịch nhập/xuất')
                    : InfoList([
                        for (final h in histItems)
                          XListRow(
                            icon: isImport(h['shipmentType']) ? LucideIcons.arrowDownLeft : LucideIcons.arrowUpRight,
                            iconColor: isImport(h['shipmentType']) ? c.import : c.export,
                            title: '${safeStr(h['shipmentCode'])} · ${safeStr(h['partnerName'], '—')}',
                            subtitle: '${fmtDate(h['date'])} · ${fmtQty(h['quantity'], unit: unit)} · ĐG ${fmtMoney(h['unitPrice'], safeStr(h['currency'], 'USD'), 3)}',
                            trailing: Text(fmtMoney(h['totalAmount'], safeStr(h['currency'], 'USD')),
                                style: AppTheme.num(size: 13.5, weight: FontWeight.w700)),
                            showChevron: true,
                            onTap: safeStr(h['shipmentId']).isEmpty
                                ? null
                                : () => pushPage(ctx, ShipmentDetailScreen(shipmentId: safeStr(h['shipmentId']))),
                          ),
                      ]),
              ),
            ]),
          );
        },
      ),
    ),
    );
  }
}
