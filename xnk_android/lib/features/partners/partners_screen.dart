import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/widgets/common_widgets.dart';

class PartnersScreen extends ConsumerStatefulWidget {
  final int initialTab; // 0: Bên A, 1: NCC, 2: Khách hàng, 3: Forwarder

  const PartnersScreen({super.key, this.initialTab = 1});

  @override
  ConsumerState<PartnersScreen> createState() => _PartnersScreenState();
}

class _PartnersScreenState extends ConsumerState<PartnersScreen> {
  late int _tab;
  final _searchCtrl = TextEditingController();
  bool _loading = true;
  String? _error;

  List<Map<String, dynamic>> _companyProfiles = [];
  List<Map<String, dynamic>> _suppliers = [];
  List<Map<String, dynamic>> _customers = [];
  List<Map<String, dynamic>> _forwarders = [];

  @override
  void initState() {
    super.initState();
    _tab = widget.initialTab;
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
        api.get('/api/company-profiles', forceRefresh: force),
        api.get('/api/suppliers', query: {'pageSize': 300}, forceRefresh: force),
        api.get('/api/customers', query: {'pageSize': 300}, forceRefresh: force),
        api.get('/api/shipments', query: {'pageSize': 250}, forceRefresh: force),
      ]);
      if (!mounted) return;
      final ships = extractList(res[3]);
      final fwdMap = <String, Map<String, dynamic>>{};
      for (final s in ships) {
        for (final b in (s['bookings'] as List? ?? [])) {
          if (b is Map && safeStr(b['shippingLine']).isNotEmpty) {
            final line = safeStr(b['shippingLine']);
            fwdMap.putIfAbsent(line, () => {'name': line, 'count': 0, 'vessels': <String>{}});
            fwdMap[line]!['count'] = (fwdMap[line]!['count'] as int) + 1;
            if (safeStr(b['vessel']).isNotEmpty) {
              (fwdMap[line]!['vessels'] as Set<String>).add(safeStr(b['vessel']));
            }
          }
        }
      }
      setState(() {
        _companyProfiles = extractList(res[0]);
        _suppliers = extractList(res[1]);
        _customers = extractList(res[2]);
        _forwarders = fwdMap.values.toList();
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

  Future<void> _openPartnerForm({
    required bool isSupplier,
    Map<String, dynamic>? existing,
  }) async {
    final isEdit = existing != null;
    final nameCtrl = TextEditingController(text: safeStr(existing?['companyName']));
    final countryCtrl = TextEditingController(text: safeStr(existing?['country']));
    final addrCtrl = TextEditingController(text: safeStr(existing?['address']));
    final taxCtrl = TextEditingController(text: safeStr(existing?['taxCode']));
    final contactCtrl = TextEditingController(text: safeStr(existing?['contactPerson']));
    final phoneCtrl = TextEditingController(text: safeStr(existing?['phone']));
    final emailCtrl = TextEditingController(text: safeStr(existing?['email']));
    final podCtrl = TextEditingController(text: safeStr(existing?['defaultPortOfDestination']));
    final termCtrl = TextEditingController(
      text: safeStr(existing?['defaultShippingTerm'], safeStr(existing?['deliveryTerm'])),
    );
    final bankNameCtrl = TextEditingController(text: safeStr(existing?['bankName']));
    final bankAcctCtrl = TextEditingController(text: safeStr(existing?['bankAccount']));
    final repCtrl = TextEditingController(text: safeStr(existing?['representative']));

    await showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (ctx) => Padding(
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
                icon: isSupplier ? LucideIcons.factory : LucideIcons.users,
                title: '${isEdit ? 'Sửa' : 'Thêm'} ${isSupplier ? 'Nhà cung cấp' : 'Khách hàng'}',
                subtitle: 'Thông tin pháp lý, cảng đích và thanh toán.',
              ),
              TextField(
                controller: nameCtrl,
                decoration: const InputDecoration(labelText: 'Tên công ty *'),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: countryCtrl,
                      decoration: const InputDecoration(labelText: 'Quốc gia'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: taxCtrl,
                      decoration: const InputDecoration(labelText: 'Mã số thuế'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              TextField(
                controller: addrCtrl,
                maxLines: 2,
                decoration: const InputDecoration(labelText: 'Địa chỉ'),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: podCtrl,
                      decoration: const InputDecoration(labelText: 'Cảng đích thường dùng (POD)'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: termCtrl,
                      decoration: const InputDecoration(labelText: 'Incoterm mặc định'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: contactCtrl,
                      decoration: const InputDecoration(labelText: 'Người liên hệ'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: phoneCtrl,
                      decoration: const InputDecoration(labelText: 'Điện thoại'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              TextField(
                controller: emailCtrl,
                decoration: const InputDecoration(labelText: 'Email'),
              ),
              const SizedBox(height: 10),
              Row(
                children: [
                  Expanded(
                    child: TextField(
                      controller: bankNameCtrl,
                      decoration: const InputDecoration(labelText: 'Ngân hàng'),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: TextField(
                      controller: bankAcctCtrl,
                      decoration: const InputDecoration(labelText: 'Số tài khoản'),
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 10),
              TextField(
                controller: repCtrl,
                decoration: const InputDecoration(labelText: 'Người đại diện ký HĐ'),
              ),
              const SizedBox(height: 16),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: () async {
                    if (nameCtrl.text.trim().isEmpty) {
                      showXnkSnack(context, 'Vui lòng nhập tên công ty', isError: true);
                      return;
                    }
                    final payload = {
                      'companyName': nameCtrl.text.trim(),
                      'country': countryCtrl.text.trim(),
                      'address': addrCtrl.text.trim(),
                      'taxCode': taxCtrl.text.trim(),
                      'contactPerson': contactCtrl.text.trim(),
                      'phone': phoneCtrl.text.trim(),
                      'email': emailCtrl.text.trim(),
                      'defaultPortOfDestination': podCtrl.text.trim(),
                      'defaultShippingTerm': termCtrl.text.trim(),
                      'deliveryTerm': termCtrl.text.trim(),
                      'bankName': bankNameCtrl.text.trim(),
                      'bankAccount': bankAcctCtrl.text.trim(),
                      'representative': repCtrl.text.trim(),
                    };
                    final ep = isSupplier ? '/api/suppliers' : '/api/customers';
                    try {
                      final api = ref.read(apiClientProvider);
                      if (isEdit) {
                        await api.put('$ep/${existing['id']}', data: payload);
                      } else {
                        await api.post(ep, data: payload);
                      }
                      if (ctx.mounted) Navigator.pop(ctx);
                      if (mounted) {
                        showXnkSnack(context, 'Đã lưu thông tin đối tác', isSuccess: true);
                        _load();
                      }
                    } catch (e) {
                      if (mounted) showXnkSnack(context, e.toString(), isError: true);
                    }
                  },
                  child: const Text('Lưu thông tin'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  Future<void> _openCompanyProfileForm({Map<String, dynamic>? existing}) async {
    final isEdit = existing != null;
    final nameCtrl = TextEditingController(text: safeStr(existing?['companyName']));
    final nameViCtrl = TextEditingController(text: safeStr(existing?['companyNameVi']));
    final nameCnCtrl = TextEditingController(text: safeStr(existing?['companyNameCn']));
    final taxCtrl = TextEditingController(text: safeStr(existing?['taxCode']));
    final addr1Ctrl = TextEditingController(text: safeStr(existing?['addressLine1']));
    final telCtrl = TextEditingController(text: safeStr(existing?['tel']));
    final bankCtrl = TextEditingController(text: safeStr(existing?['bankName']));
    final acctCtrl = TextEditingController(text: safeStr(existing?['bankAccount']));
    final swiftCtrl = TextEditingController(text: safeStr(existing?['swiftCode']));
    final polCtrl = TextEditingController(text: safeStr(existing?['defaultPortOfLoading']));
    final repCtrl = TextEditingController(text: safeStr(existing?['representative']));
    bool isDefault = existing?['isDefault'] == true;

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
                  icon: LucideIcons.building2,
                  title: isEdit ? 'Sửa hồ sơ Công ty (Bên A)' : 'Thêm hồ sơ Công ty (Bên A)',
                  subtitle: 'Dùng chung cho Sales Contract, Invoice, Packing List & .xlsm.',
                ),
                TextField(
                  controller: nameCtrl,
                  decoration: const InputDecoration(labelText: 'Tên tiếng Anh (In trên SC/INV) *'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: nameViCtrl,
                  decoration: const InputDecoration(labelText: 'Tên tiếng Việt'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: nameCnCtrl,
                  decoration: const InputDecoration(labelText: 'Tên tiếng Hoa (首頁 Đài Loan)'),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: taxCtrl,
                        decoration: const InputDecoration(labelText: 'Mã số thuế'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: telCtrl,
                        decoration: const InputDecoration(labelText: 'Điện thoại'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: addr1Ctrl,
                  maxLines: 2,
                  decoration: const InputDecoration(labelText: 'Địa chỉ trụ sở'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: bankCtrl,
                  decoration: const InputDecoration(labelText: 'Ngân hàng hưởng thụ'),
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: acctCtrl,
                        decoration: const InputDecoration(labelText: 'Số TK USD/VND'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: swiftCtrl,
                        decoration: const InputDecoration(labelText: 'SWIFT Code'),
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(
                        controller: polCtrl,
                        decoration: const InputDecoration(labelText: 'Cảng xuất mặc định'),
                      ),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(
                        controller: repCtrl,
                        decoration: const InputDecoration(labelText: 'Người đại diện'),
                      ),
                    ),
                  ],
                ),
                SwitchListTile.adaptive(
                  contentPadding: EdgeInsets.zero,
                  title: const Text('Đặt làm hồ sơ Bên A mặc định',
                      style: TextStyle(fontSize: 13.5)),
                  value: isDefault,
                  onChanged: (v) => setModal(() => isDefault = v),
                ),
                const SizedBox(height: 12),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: () async {
                      if (nameCtrl.text.trim().isEmpty) {
                        showXnkSnack(context, 'Vui lòng nhập tên công ty', isError: true);
                        return;
                      }
                      final payload = {
                        'companyName': nameCtrl.text.trim(),
                        'companyNameVi': nameViCtrl.text.trim(),
                        'companyNameCn': nameCnCtrl.text.trim(),
                        'taxCode': taxCtrl.text.trim(),
                        'addressLine1': addr1Ctrl.text.trim(),
                        'tel': telCtrl.text.trim(),
                        'bankName': bankCtrl.text.trim(),
                        'bankAccount': acctCtrl.text.trim(),
                        'swiftCode': swiftCtrl.text.trim(),
                        'defaultPortOfLoading': polCtrl.text.trim(),
                        'representative': repCtrl.text.trim(),
                        'isDefault': isDefault,
                      };
                      try {
                        final api = ref.read(apiClientProvider);
                        if (isEdit) {
                          await api.put('/api/company-profiles/${existing['id']}', data: payload);
                        } else {
                          await api.post('/api/company-profiles', data: payload);
                        }
                        if (ctx.mounted) Navigator.pop(ctx);
                        if (mounted) {
                          showXnkSnack(context, 'Đã lưu hồ sơ công ty Bên A', isSuccess: true);
                          _load();
                        }
                      } catch (e) {
                        if (mounted) showXnkSnack(context, e.toString(), isError: true);
                      }
                    },
                    child: const Text('Lưu hồ sơ'),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final kw = _searchCtrl.text.trim().toLowerCase();
    return Scaffold(
      backgroundColor: AppColors.canvas(context),
      appBar: AppBar(title: const Text('Đối tác & Hồ sơ Công ty')),
      floatingActionButton: _tab != 3
          ? CompactFab(
              icon: LucideIcons.plus,
              label: _tab == 0
                  ? 'Thêm Bên A'
                  : _tab == 1
                      ? 'Thêm NCC'
                      : 'Thêm Khách hàng',
              onPressed: () {
                if (_tab == 0) _openCompanyProfileForm();
                if (_tab == 1) _openPartnerForm(isSupplier: true);
                if (_tab == 2) _openPartnerForm(isSupplier: false);
              },
            )
          : null,
      body: Column(
        children: [
          Container(
            color: AppColors.surface(context),
            child: Column(
              children: [
                UnderlineTabStrip(
                  selectedIndex: _tab,
                  onChanged: (i) => setState(() => _tab = i),
                  labels: [
                    'Bên A (${_companyProfiles.length})',
                    'Nhà cung cấp (${_suppliers.length})',
                    'Khách hàng (${_customers.length})',
                    'Hãng tàu (${_forwarders.length})',
                  ],
                ),
                Divider(height: 1, color: AppColors.border(context)),
                Padding(
                  padding: const EdgeInsets.fromLTRB(14, 10, 14, 10),
                  child: SearchFilterBar(
                    controller: _searchCtrl,
                    hint: 'Tìm tên công ty, quốc gia, cảng đích, MST...',
                    onChanged: (_) => setState(() {}),
                  ),
                ),
              ],
            ),
          ),
          Divider(height: 1, color: AppColors.border(context)),
          Expanded(
            child: _loading
                ? const XnkShimmerList(count: 5, itemHeight: 108)
                : _error != null
                    ? ErrorRetryView(message: _error!, onRetry: _load)
                    : _buildBody(kw),
          ),
        ],
      ),
    );
  }

  Widget _buildBody(String kw) {
    if (_tab == 0) {
      final list = _companyProfiles.where((c) {
        if (kw.isEmpty) return true;
        return '${c['companyName']} ${c['companyNameVi']} ${c['taxCode']}'
            .toLowerCase()
            .contains(kw);
      }).toList();
      if (list.isEmpty) {
        return const EmptyPlaceholder(
            icon: LucideIcons.building2, title: 'Chưa có hồ sơ Công ty Bên A');
      }
      return RefreshIndicator(
        onRefresh: () => _load(force: true),
        child: ListView.builder(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 88),
          itemCount: list.length,
          itemBuilder: (_, i) {
            final c = list[i];
            return XnkCard(
              margin: const EdgeInsets.only(bottom: 10),
              accentStripColor: c['isDefault'] == true ? AppColors.emerald : AppColors.cobalt,
              onTap: () => _openCompanyProfileForm(existing: c),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      if (c['isDefault'] == true)
                        const StatusPill(label: 'Mặc định', color: AppColors.emerald),
                      const Spacer(),
                      Text('MST: ${safeStr(c['taxCode'], '—')}',
                          style: AppTheme.mono(size: 11.5, color: AppColors.muted(context))),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(safeStr(c['companyName']),
                      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
                  if (safeStr(c['companyNameVi']).isNotEmpty)
                    Text(safeStr(c['companyNameVi']),
                        style: TextStyle(fontSize: 12.5, color: AppColors.textSub(context))),
                  const SizedBox(height: 5),
                  Text(
                    'Bank: ${safeStr(c['bankName'], '—')} · TK: ${safeStr(c['bankAccount'], '—')}',
                    style: AppTheme.mono(size: 11.5, color: AppColors.muted(context)),
                  ),
                ],
              ),
            );
          },
        ),
      );
    }

    if (_tab == 1 || _tab == 2) {
      final isSup = _tab == 1;
      final source = isSup ? _suppliers : _customers;
      final list = source.where((p) {
        if (kw.isEmpty) return true;
        return '${p['companyName']} ${p['country']} ${p['defaultPortOfDestination']} ${p['contactPerson']}'
            .toLowerCase()
            .contains(kw);
      }).toList();
      if (list.isEmpty) {
        return EmptyPlaceholder(
          icon: isSup ? LucideIcons.factory : LucideIcons.users,
          title: isSup ? 'Không có Nhà cung cấp' : 'Không có Khách hàng',
        );
      }
      return RefreshIndicator(
        onRefresh: () => _load(force: true),
        child: ListView.builder(
          padding: const EdgeInsets.fromLTRB(14, 12, 14, 88),
          itemCount: list.length,
          itemBuilder: (_, i) {
            final p = list[i];
            return XnkCard(
              margin: const EdgeInsets.only(bottom: 10),
              accentStripColor: isSup ? AppColors.cobalt : AppColors.emerald,
              onTap: () => _openPartnerForm(isSupplier: isSup, existing: p),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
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
                              label: fmtCountry(p['country']?.toString()),
                              color: isSup ? AppColors.cobalt : AppColors.emerald,
                            ),
                            if (safeInt(p['shipmentCount']) > 0)
                              MonoTag('${safeInt(p['shipmentCount'])} lô'),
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
                            title: 'Xóa đối tác',
                            message: 'Xóa "${safeStr(p['companyName'])}"?',
                            isDanger: true,
                          );
                          if (!ok) return;
                          try {
                            await ref.read(apiClientProvider).delete(
                                '${isSup ? '/api/suppliers' : '/api/customers'}/${p['id']}');
                            _load();
                          } catch (e) {
                            if (mounted) showXnkSnack(context, e.toString(), isError: true);
                          }
                        },
                      ),
                    ],
                  ),
                  const SizedBox(height: 6),
                  Text(safeStr(p['companyName']),
                      style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
                  if (safeStr(p['defaultPortOfDestination']).isNotEmpty) ...[
                    const SizedBox(height: 4),
                    Text(
                      'Cảng đích (POD): ${safeStr(p['defaultPortOfDestination'])}',
                      style: TextStyle(
                          fontSize: 12.5,
                          fontWeight: FontWeight.w600,
                          color: AppColors.primary(context)),
                    ),
                  ],
                  if (safeStr(p['contactPerson']).isNotEmpty || safeStr(p['phone']).isNotEmpty) ...[
                    const SizedBox(height: 3),
                    Text(
                      '${safeStr(p['contactPerson'])} ${safeStr(p['phone']).isNotEmpty ? '· ${safeStr(p['phone'])}' : ''}',
                      style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
                    ),
                  ],
                ],
              ),
            );
          },
        ),
      );
    }

    // Forwarders
    if (_forwarders.isEmpty) {
      return const EmptyPlaceholder(
        icon: LucideIcons.ship,
        title: 'Chưa có dữ liệu Hãng tàu / Forwarder',
        subtitle: 'Tự động tổng hợp khi các lô hàng có thông tin Booking / Hãng tàu.',
      );
    }
    return ListView.builder(
      padding: const EdgeInsets.all(14),
      itemCount: _forwarders.length,
      itemBuilder: (_, i) {
        final f = _forwarders[i];
        final vessels = (f['vessels'] as Set<String>).join(', ');
        return XnkCard(
          margin: const EdgeInsets.only(bottom: 10),
          child: Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(safeStr(f['name']),
                        style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w700)),
                    if (vessels.isNotEmpty)
                      Text('Tàu: $vessels',
                          style: TextStyle(fontSize: 12, color: AppColors.muted(context))),
                  ],
                ),
              ),
              MonoTag('${f['count']} chuyến'),
            ],
          ),
        );
      },
    );
  }
}
