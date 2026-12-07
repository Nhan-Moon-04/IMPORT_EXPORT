import 'dart:io';
import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/widgets/common_widgets.dart';

class ReportsScreen extends ConsumerStatefulWidget {
  const ReportsScreen({super.key});

  @override
  ConsumerState<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends ConsumerState<ReportsScreen> {
  String _mode = 'ALL'; // ALL | Import | Export
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _shipments = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load({bool force = false}) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(apiClientProvider).get('/api/shipments', query: {'pageSize': 250}, forceRefresh: force);
      if (!mounted) return;
      setState(() {
        _shipments = extractList(res);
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

  Future<void> _exportCsv(List<Map<String, dynamic>> list) async {
    try {
      final buf = StringBuffer();
      buf.writeln('\uFEFFMaLo,LoaiHinh,DoiTac,KhoiLuongKG,GiaTri,TienTe,TrangThai,NgayETA');
      for (final s in list) {
        final isExp = safeStr(s['type']).toLowerCase() == 'export';
        final partner = (isExp ? safeStr(s['customerName']) : safeStr(s['supplierName']))
            .replaceAll(',', ' ');
        buf.writeln(
          '${safeStr(s['shipmentCode'])},${isExp ? 'XuatKhau' : 'NhapKhau'},"$partner",${safeNum(s['totalQuantity'])},${safeNum(s['totalValue'])},${safeStr(s['currency'], 'USD')},${shipmentStatusMeta(s['status']).label},${fmtDate(s['expectedDate'])}',
        );
      }
      final dir = await getTemporaryDirectory();
      final f = File('${dir.path}${Platform.pathSeparator}BaoCao_XNK_${toIsoDate(DateTime.now())}.csv');
      await f.writeAsString(buf.toString());
      await Share.shareXFiles([XFile(f.path)], text: 'Báo cáo XNK IMEX N');
    } catch (e) {
      if (mounted) showXnkSnack(context, e.toString(), isError: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final filtered = _shipments.where((s) {
      if (_mode == 'ALL') return true;
      return safeStr(s['type']).toLowerCase() == _mode.toLowerCase();
    }).toList();

    final totalQty = filtered.fold<double>(0, (sum, s) => sum + safeNum(s['totalQuantity']));
    final usdVal = filtered
        .where((s) => safeStr(s['currency'], 'USD').toUpperCase() == 'USD')
        .fold<double>(0, (sum, s) => sum + safeNum(s['totalValue']));
    final vndVal = filtered
        .where((s) => safeStr(s['currency']).toUpperCase() == 'VND')
        .fold<double>(0, (sum, s) => sum + safeNum(s['totalValue']));

    final partnerTotals = <String, double>{};
    for (final s in filtered) {
      final isExp = safeStr(s['type']).toLowerCase() == 'export';
      final p = isExp
          ? safeStr(s['customerName'], 'Khác')
          : safeStr(s['supplierName'], 'Khác');
      partnerTotals[p] = (partnerTotals[p] ?? 0) + safeNum(s['totalValue']);
    }
    final rankedPartners = partnerTotals.entries.toList()
      ..sort((a, b) => b.value.compareTo(a.value));

    return Scaffold(
      backgroundColor: AppColors.canvas(context),
      appBar: AppBar(
        title: const Text('Báo cáo & Thống kê XNK'),
        actions: [
          IconButton(
            tooltip: 'Xuất & Chia sẻ CSV/Excel',
            icon: const Icon(LucideIcons.share2, size: 18.5),
            onPressed: filtered.isEmpty ? null : () => _exportCsv(filtered),
          ),
        ],
      ),
      body: _loading
          ? const XnkShimmerList(count: 4, itemHeight: 112)
          : _error != null
              ? ErrorRetryView(message: _error!, onRetry: _load)
              : RefreshIndicator(
                  color: AppColors.primary(context),
                  onRefresh: () => _load(force: true),
                  child: ListView(
                    padding: const EdgeInsets.all(14),
                    children: [
                      XnkSegmentedControl<String>(
                        selected: _mode,
                        onChanged: (v) => setState(() => _mode = v),
                        items: const [
                          (value: 'ALL', label: 'Tổng hợp', icon: LucideIcons.layoutDashboard),
                          (value: 'Import', label: 'Nhập khẩu', icon: LucideIcons.arrowDownLeft),
                          (value: 'Export', label: 'Xuất khẩu', icon: LucideIcons.arrowUpRight),
                        ],
                      ),
                      const SizedBox(height: 12),
                      Row(
                        children: [
                          Expanded(
                            child: XnkCard(
                              topCapColor: AppColors.ocean,
                              padding: const EdgeInsets.all(13),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('Số lô / Sản lượng',
                                      style: TextStyle(fontSize: 11.5, color: AppColors.muted(context))),
                                  const SizedBox(height: 4),
                                  Text('${filtered.length} lô · ${fmtQty(totalQty)}',
                                      style: AppTheme.mono(size: 13.5, weight: FontWeight.w700)),
                                ],
                              ),
                            ),
                          ),
                          const SizedBox(width: 10),
                          Expanded(
                            child: XnkCard(
                              topCapColor: AppColors.emerald,
                              padding: const EdgeInsets.all(13),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text('Kim ngạch nguyên tệ',
                                      style: TextStyle(fontSize: 11.5, color: AppColors.muted(context))),
                                  const SizedBox(height: 4),
                                  Text(fmtMoney(usdVal, 'USD'),
                                      style: AppTheme.mono(
                                          size: 14,
                                          weight: FontWeight.w700,
                                          color: AppColors.primary(context))),
                                  if (vndVal > 0)
                                    Text(fmtMoney(vndVal, 'VND'),
                                        style: AppTheme.mono(size: 12, color: AppColors.teal(context))),
                                ],
                              ),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 14),
                      if (rankedPartners.isNotEmpty) ...[
                        XnkCard(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              const Text('Tỷ trọng kim ngạch theo Đối tác',
                                  style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
                              const SizedBox(height: 14),
                              SizedBox(
                                height: 170,
                                child: PieChart(
                                  PieChartData(
                                    sectionsSpace: 2,
                                    centerSpaceRadius: 34,
                                    sections: rankedPartners.take(5).toList().asMap().entries.map((e) {
                                      const colors = [
                                        AppColors.cobalt,
                                        AppColors.emerald,
                                        AppColors.amber,
                                        Color(0xFF6366F1),
                                        Color(0xFF0EA5E9),
                                      ];
                                      return PieChartSectionData(
                                        color: colors[e.key % colors.length],
                                        value: e.value.value > 0 ? e.value.value : 1,
                                        title: '',
                                        radius: 42,
                                      );
                                    }).toList(),
                                  ),
                                ),
                              ),
                              const SizedBox(height: 12),
                              ...rankedPartners.take(8).map((e) => KeyValueRow(
                                    label: e.key,
                                    value: fmtMoney(e.value, 'USD'),
                                    mono: true,
                                  )),
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
    );
  }
}
