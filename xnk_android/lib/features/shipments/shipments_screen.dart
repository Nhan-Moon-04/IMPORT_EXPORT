import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../notifications/alerts_provider.dart';
import '../shell/app_shell.dart';
import 'shipment_detail_screen.dart';
import 'shipment_form_screen.dart';
import 'widgets/shipment_card.dart';

class ShipmentsScreen extends ConsumerStatefulWidget {
  const ShipmentsScreen({super.key});

  @override
  ConsumerState<ShipmentsScreen> createState() => _ShipmentsScreenState();
}

class _ShipmentsScreenState extends ConsumerState<ShipmentsScreen> {
  final _listCtl = PagedListController();
  String _type = 'ALL'; // ALL | Import | Export
  String _statusGroup = 'OPEN'; // ALL | OPEN | PREP | TRANSIT | CUSTOMS | PAY | Completed | Cancelled
  String _search = '';
  String _sortBy = ''; // '' (createdAt) | date | value | code
  bool _sortDesc = true;
  DateTime? _fromDate;
  DateTime? _toDate;
  String? _dateLabel;

  String? get _serverStatus => (_statusGroup == 'Completed' || _statusGroup == 'Cancelled') ? _statusGroup : null;

  bool Function(Map<String, dynamic>)? get _clientFilter {
    switch (_statusGroup) {
      case 'OPEN':
        return (s) => !isShipmentCompleted(s['status']) && !isShipmentCancelled(s['status']);
      case 'PREP':
        return (s) => voyageStage(s['status']) == 0;
      case 'TRANSIT':
        return (s) => voyageStage(s['status']) == 1 || voyageStage(s['status']) == 2;
      case 'CUSTOMS':
        return (s) => voyageStage(s['status']) == 3;
      case 'PAY':
        return (s) => voyageStage(s['status']) == 4;
      default:
        return null;
    }
  }

  Future<void> _pickDateFilter() async {
    final now = DateTime.now();
    final choice = await showActionSheet<String>(
      context,
      title: 'Lọc lô hàng theo thời gian',
      actions: [
        const SheetAction('all', 'Toàn thời gian', LucideIcons.calendarOff),
        SheetAction('this_month', 'Tháng này (${now.month}/${now.year})', LucideIcons.calendar),
        SheetAction('last_month', 'Tháng trước', LucideIcons.calendarClock),
        SheetAction('this_quarter', 'Quý này', LucideIcons.calendarRange),
        SheetAction('this_year', 'Năm ${now.year}', LucideIcons.calendarDays),
        const SheetAction('custom', 'Chọn khoảng ngày tuỳ chỉnh…', LucideIcons.slidersHorizontal),
      ],
    );
    if (choice == null || !mounted) return;
    if (choice == 'all') {
      setState(() {
        _fromDate = null;
        _toDate = null;
        _dateLabel = null;
      });
      return;
    }
    if (choice == 'this_month') {
      setState(() {
        _fromDate = DateTime(now.year, now.month, 1);
        _toDate = DateTime(now.year, now.month + 1, 0);
        _dateLabel = 'Tháng ${now.month}/${now.year}';
      });
      return;
    }
    if (choice == 'last_month') {
      final prev = DateTime(now.year, now.month - 1, 1);
      setState(() {
        _fromDate = prev;
        _toDate = DateTime(prev.year, prev.month + 1, 0);
        _dateLabel = 'Tháng ${prev.month}/${prev.year}';
      });
      return;
    }
    if (choice == 'this_quarter') {
      final qStartMonth = ((now.month - 1) ~/ 3) * 3 + 1;
      setState(() {
        _fromDate = DateTime(now.year, qStartMonth, 1);
        _toDate = DateTime(now.year, qStartMonth + 3, 0);
        _dateLabel = 'Quý ${(qStartMonth - 1) ~/ 3 + 1}/${now.year}';
      });
      return;
    }
    if (choice == 'this_year') {
      setState(() {
        _fromDate = DateTime(now.year, 1, 1);
        _toDate = DateTime(now.year, 12, 31);
        _dateLabel = 'Năm ${now.year}';
      });
      return;
    }
    if (choice == 'custom') {
      final picked = await showDateRangePicker(
        context: context,
        firstDate: DateTime(now.year - 5),
        lastDate: DateTime(now.year + 2),
        initialDateRange: (_fromDate != null && _toDate != null)
            ? DateTimeRange(start: _fromDate!, end: _toDate!)
            : DateTimeRange(start: DateTime(now.year, now.month, 1), end: now),
        helpText: 'Chọn khoảng thời gian',
        cancelText: 'Huỷ',
        confirmText: 'Áp dụng',
      );
      if (picked != null && mounted) {
        final fmt = DateFormat('dd/MM/yy');
        setState(() {
          _fromDate = picked.start;
          _toDate = picked.end;
          _dateLabel = '${fmt.format(picked.start)} – ${fmt.format(picked.end)}';
        });
      }
    }
  }

  Future<void> _pickSort() async {
    final choice = await showActionSheet<String>(
      context,
      title: 'Sắp xếp lô hàng',
      actions: const [
        SheetAction('created_desc', 'Mới tạo gần nhất', LucideIcons.clock),
        SheetAction('date_asc', 'ETA gần nhất trước', LucideIcons.calendarClock),
        SheetAction('date_desc', 'ETA xa nhất trước', LucideIcons.calendar),
        SheetAction('value_desc', 'Giá trị cao nhất', LucideIcons.trendingUp),
        SheetAction('code_asc', 'Mã lô A → Z', LucideIcons.arrowDownAZ),
      ],
    );
    if (choice == null) return;
    setState(() {
      switch (choice) {
        case 'date_asc':
          _sortBy = 'date';
          _sortDesc = false;
        case 'date_desc':
          _sortBy = 'date';
          _sortDesc = true;
        case 'value_desc':
          _sortBy = 'value';
          _sortDesc = true;
        case 'code_asc':
          _sortBy = 'code';
          _sortDesc = false;
        default:
          _sortBy = '';
          _sortDesc = true;
      }
    });
  }

  Future<void> _createShipment() async {
    String? fixed = _type == 'ALL' ? null : _type;
    if (fixed == null) {
      fixed = await showActionSheet<String>(
        context,
        title: 'Chọn loại lô hàng mới',
        actions: const [
          SheetAction('Import', 'Lô nhập khẩu', LucideIcons.arrowDownLeft, subtitle: 'Mua từ nhà cung cấp'),
          SheetAction('Export', 'Lô xuất khẩu', LucideIcons.arrowUpRight, subtitle: 'Bán cho khách hàng'),
        ],
      );
      if (fixed == null || !mounted) return;
    }
    final ok = await pushPage<bool>(context, ShipmentFormScreen(fixedType: fixed));
    if (ok == true) {
      ref.invalidate(alertsProvider);
      _listCtl.refresh();
    }
  }

  Future<void> _openActions(Map<String, dynamic> s) async {
    final auth = ref.read(authProvider);
    final api = ref.read(apiClientProvider);
    final id = safeStr(s['id']);
    final code = safeStr(s['shipmentCode']);
    final locked = isShipmentCompleted(s['status']);

    final act = await showActionSheet<String>(
      context,
      title: code,
      actions: [
        const SheetAction('open', 'Xem hồ sơ lô hàng', LucideIcons.eye),
        if (!locked && auth.can(Mod.shipments, Act.edit)) const SheetAction('edit', 'Sửa thông tin lô', LucideIcons.pencil),
        if (!locked && auth.can(Mod.shipments, Act.edit))
          const SheetAction('status', 'Đổi trạng thái', LucideIcons.gitBranch),
        if (auth.can(Mod.shipments, Act.create)) const SheetAction('clone', 'Nhân bản thành lô mới', LucideIcons.copy),
        if (auth.can(Mod.documents, Act.download)) const SheetAction('zip', 'Tải toàn bộ chứng từ (ZIP)', LucideIcons.archive),
        if (!locked && auth.can(Mod.shipments, Act.delete))
          const SheetAction('delete', 'Xoá lô hàng', LucideIcons.trash2, danger: true),
      ],
    );
    if (!mounted || act == null) return;

    switch (act) {
      case 'open':
        final changed = await pushPage<bool>(context, ShipmentDetailScreen(shipmentId: id));
        if (changed == true) _listCtl.refresh();
      case 'edit':
        final ok = await pushPage<bool>(context, ShipmentFormScreen(shipmentId: id, fixedType: safeStr(s['type'])));
        if (ok == true) {
          ref.invalidate(alertsProvider);
          _listCtl.refresh();
        }
      case 'clone':
        final ok = await pushPage<bool>(context, ShipmentFormScreen(cloneFrom: s, fixedType: safeStr(s['type'])));
        if (ok == true) {
          ref.invalidate(alertsProvider);
          _listCtl.refresh();
        }
      case 'status':
        await _quickChangeStatus(s);
      case 'zip':
        await downloadAndOpen(
          context,
          api,
          '/api/documents/download-zip',
          fileName: '${code}_chung_tu.zip',
          method: 'POST',
          data: {'shipmentId': id, 'zipFileName': '${code}_chung_tu.zip'},
          share: true,
        );
      case 'delete':
        final ok = await confirmAction(
          context,
          title: 'Xoá lô $code?',
          message: 'Lô hàng sẽ bị ẩn khỏi danh sách.',
          confirmLabel: 'Xoá',
          danger: true,
        );
        if (!ok) return;
        try {
          await api.delete('/api/shipments/$id');
          ref.invalidate(alertsProvider);
          if (mounted) {
            showSnack(context, 'Đã xoá lô $code');
            _listCtl.refresh();
          }
        } catch (e) {
          if (mounted) showSnack(context, e.toString(), error: true);
        }
    }
  }

  Future<void> _quickChangeStatus(Map<String, dynamic> s) async {
    final id = safeStr(s['id']);
    final current = shipmentStatusMeta(s['status']).key;
    final picked = await showXSheet<String>(
      context,
      title: 'Đổi trạng thái · ${safeStr(s['shipmentCode'])}',
      expand: true,
      builder: (ctx) => ListView(
        padding: const EdgeInsets.only(bottom: 24),
        children: [
          for (final st in kShipmentStatuses)
            XListRow(
              title: st.label,
              trailing: st.key == current
                  ? Icon(LucideIcons.check, size: 18, color: ctx.c.primary)
                  : StatusChip.meta(st, dense: true),
              onTap: () => Navigator.pop(ctx, st.key),
            ),
        ],
      ),
    );
    if (picked == null || picked == current || !mounted) return;
    try {
      await ref.read(apiClientProvider).patch('/api/shipments/$id/status', data: {'status': picked});
      ref.invalidate(alertsProvider);
      if (mounted) {
        showSnack(context, 'Đã chuyển sang "${shipmentStatusMeta(picked).label}"');
        _listCtl.refresh();
      }
    } catch (e) {
      if (mounted) {
        showDialog<void>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: Text('Không đổi được trạng thái', style: ctx.tt.titleMedium),
            content: Text(e.toString(), style: ctx.tt.bodyMedium),
            actions: [FilledButton(onPressed: () => Navigator.pop(ctx), child: const Text('Đã hiểu'))],
          ),
        );
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final api = ref.read(apiClientProvider);
    final c = context.c;
    final hasDateFilter = _fromDate != null || _toDate != null;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Lô hàng'),
        actions: [
          PressScale(
            onTap: _pickDateFilter,
            child: Tooltip(
              message: 'Lọc theo thời gian',
              child: Container(
                width: 40,
                height: 40,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: hasDateFilter ? c.primarySoft : c.surface,
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: hasDateFilter ? c.primary.withValues(alpha: 0.4) : c.border.withValues(alpha: 0.8),
                    width: 0.8,
                  ),
                ),
                child: Stack(clipBehavior: Clip.none, children: [
                  Icon(LucideIcons.calendarRange, size: 18, color: hasDateFilter ? c.primary : c.text),
                  if (hasDateFilter)
                    Positioned(
                      top: -2,
                      right: -2,
                      child: Container(width: 7, height: 7, decoration: BoxDecoration(color: c.primary, shape: BoxShape.circle)),
                    ),
                ]),
              ),
            ),
          ),
          const SizedBox(width: 8),
          PressScale(
            onTap: _pickSort,
            child: Tooltip(
              message: 'Sắp xếp',
              child: Container(
                width: 40,
                height: 40,
                alignment: Alignment.center,
                decoration: BoxDecoration(
                  color: _sortBy.isNotEmpty ? c.primarySoft : c.surface,
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: _sortBy.isNotEmpty ? c.primary.withValues(alpha: 0.4) : c.border.withValues(alpha: 0.8),
                    width: 0.8,
                  ),
                ),
                child: Icon(LucideIcons.arrowUpDown, size: 18, color: _sortBy.isNotEmpty ? c.primary : c.text),
              ),
            ),
          ),
          const SizedBox(width: 8),
          const ShellActions(),
        ],
      ),
      body: Column(children: [
        XConstrainedBody(
          child: Column(children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 2),
              child: XSegmented<String>(
                options: const [('ALL', 'Tất cả'), ('Import', 'Nhập khẩu'), ('Export', 'Xuất khẩu')],
                selected: _type,
                onChanged: (v) => setState(() => _type = v),
              ),
            ),
            XSearchField(hint: 'Tìm mã lô, nhà cung cấp, khách hàng…', onChanged: (v) => setState(() => _search = v)),
            if (_dateLabel != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(16, 0, 16, 6),
                child: Row(children: [
                  StatusChip(
                    'Thời gian: $_dateLabel',
                    tone: Tone.primary,
                    icon: LucideIcons.calendar,
                  ),
                  const SizedBox(width: 6),
                  TextButton(
                    style: TextButton.styleFrom(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                      minimumSize: Size.zero,
                      tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                    ),
                    onPressed: () => setState(() {
                      _fromDate = null;
                      _toDate = null;
                      _dateLabel = null;
                    }),
                    child: const Text('Xoá lọc'),
                  ),
                ]),
              ),
            Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: XFilterChips<String>(
                options: const [
                  ('OPEN', 'Đang mở'),
                  ('ALL', 'Tất cả'),
                  ('PREP', 'Chuẩn bị'),
                  ('TRANSIT', 'Vận chuyển'),
                  ('CUSTOMS', 'Hải quan'),
                  ('PAY', 'Thanh toán'),
                  ('Completed', 'Đã chốt'),
                  ('Cancelled', 'Đã huỷ'),
                ],
                selected: _statusGroup,
                onChanged: (v) => setState(() => _statusGroup = v),
              ),
            ),
          ]),
        ),
        Expanded(
          child: PagedList(
            key: ValueKey('$_type|$_statusGroup|$_search|$_sortBy|$_sortDesc|$_fromDate|$_toDate'),
            controller: _listCtl,
            pageSize: 25,
            where: _clientFilter,
            fetch: (page, size) => api.getPage(
              '/api/shipments',
              page: page,
              pageSize: size,
              query: {
                'search': _search,
                'type': _type == 'ALL' ? null : _type,
                'status': _serverStatus,
                'sortBy': _sortBy,
                'sortDesc': _sortDesc.toString(),
                if (_fromDate != null) 'fromDate': toIsoDate(_fromDate!),
                if (_toDate != null) 'toDate': toIsoDate(_toDate!),
              },
            ),
            empty: XEmpty(
              icon: LucideIcons.ship,
              title: 'Không có lô hàng phù hợp',
              message: 'Thử đổi bộ lọc trạng thái, thời gian hoặc từ khoá tìm kiếm.',
              actionLabel: auth.can(Mod.shipments, Act.create) ? 'Tạo lô hàng' : null,
              onAction: auth.can(Mod.shipments, Act.create) ? _createShipment : null,
            ),
            itemBuilder: (ctx, s, _) => ShipmentCard(
              s,
              onTap: () async {
                final changed = await pushPage<bool>(ctx, ShipmentDetailScreen(shipmentId: safeStr(s['id'])));
                if (changed == true) _listCtl.refresh();
              },
              onLongPress: () => _openActions(s),
              trailingAction: SizedBox(
                width: 32,
                height: 32,
                child: IconButton(
                  padding: EdgeInsets.zero,
                  constraints: const BoxConstraints(minWidth: 32, minHeight: 32),
                  tooltip: 'Tuỳ chọn lô hàng',
                  icon: Icon(LucideIcons.ellipsisVertical, size: 17, color: ctx.c.muted),
                  onPressed: () => _openActions(s),
                ),
              ),
            ),
          ),
        ),
      ]),
      floatingActionButton: auth.can(Mod.shipments, Act.create)
          ? XGradientFab(
              heroTag: 'fab_shipments',
              onPressed: _createShipment,
              icon: LucideIcons.plus,
              label: 'Tạo lô hàng',
            )
          : null,
    );
  }
}
