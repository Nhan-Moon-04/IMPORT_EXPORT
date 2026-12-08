import 'dart:convert';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import 'partner_detail_screen.dart';
import 'partner_forms.dart';

class PartnersScreen extends ConsumerStatefulWidget {
  final int initialTab;
  const PartnersScreen({super.key, this.initialTab = 0});

  @override
  ConsumerState<PartnersScreen> createState() => _PartnersScreenState();
}

class _PartnersScreenState extends ConsumerState<PartnersScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 4, vsync: this, initialIndex: widget.initialTab.clamp(0, 3));
  int _idx = 0;
  int _profileKey = 0;
  final _supCtl = PagedListController();
  final _cusCtl = PagedListController();
  int _fwdKey = 0;

  @override
  void initState() {
    super.initState();
    _idx = widget.initialTab.clamp(0, 3);
    _tabs.addListener(() {
      if (_tabs.index != _idx && mounted) setState(() => _idx = _tabs.index);
    });
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  Widget? _buildFab(AuthState auth) {
    if (_idx == 0 && auth.can(Mod.partners, Act.create)) {
      return FloatingActionButton.extended(
        heroTag: 'fab_comp',
        onPressed: () async {
          if (await pushPage<bool>(context, const CompanyProfileFormScreen()) == true && mounted) {
            setState(() => _profileKey++);
          }
        },
        icon: const Icon(LucideIcons.plus, size: 18),
        label: const Text('Thêm Bên A'),
      );
    }
    if (_idx == 1 && auth.can(Mod.partners, Act.create)) {
      return FloatingActionButton.extended(
        heroTag: 'fab_sup',
        onPressed: () async {
          if (await pushPage<bool>(context, const PartnerFormScreen(isSupplier: true)) == true) _supCtl.refresh();
        },
        icon: const Icon(LucideIcons.plus, size: 18),
        label: const Text('Thêm NCC'),
      );
    }
    if (_idx == 2 && (auth.isAdmin || auth.can(Mod.partners, Act.create))) {
      return FloatingActionButton.extended(
        heroTag: 'fab_cus',
        onPressed: () async {
          if (await pushPage<bool>(context, const PartnerFormScreen(isSupplier: false)) == true) _cusCtl.refresh();
        },
        icon: const Icon(LucideIcons.plus, size: 18),
        label: const Text('Thêm khách hàng'),
      );
    }
    if (_idx == 3 && auth.can(Mod.partners, Act.create)) {
      return FloatingActionButton.extended(
        heroTag: 'fab_fwd',
        onPressed: () async {
          if (await showXSheet<bool>(context, title: 'Thêm hãng tàu / Forwarder', builder: (_) => const _ForwarderFormSheet()) == true && mounted) {
            setState(() => _fwdKey++);
          }
        },
        icon: const Icon(LucideIcons.plus, size: 18),
        label: const Text('Thêm hãng tàu'),
      );
    }
    return null;
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Đối tác'),
        bottom: TabBar(
          controller: _tabs,
          isScrollable: true,
          tabs: const [
            Tab(child: Row(mainAxisSize: MainAxisSize.min, children: [Icon(LucideIcons.landmark, size: 15), SizedBox(width: 6), Text('Bên A')])),
            Tab(child: Row(mainAxisSize: MainAxisSize.min, children: [Icon(LucideIcons.factory, size: 15), SizedBox(width: 6), Text('Nhà cung cấp')])),
            Tab(child: Row(mainAxisSize: MainAxisSize.min, children: [Icon(LucideIcons.building2, size: 15), SizedBox(width: 6), Text('Khách hàng')])),
            Tab(child: Row(mainAxisSize: MainAxisSize.min, children: [Icon(LucideIcons.ship, size: 15), SizedBox(width: 6), Text('Hãng tàu')])),
          ],
        ),
      ),
      body: TabBarView(
        controller: _tabs,
        children: [
          _CompanyProfilesTab(key: ValueKey(_profileKey)),
          _PartnerListTab(isSupplier: true, controller: _supCtl),
          _PartnerListTab(isSupplier: false, controller: _cusCtl),
          _ForwardersTab(key: ValueKey(_fwdKey)),
        ],
      ),
      floatingActionButton: _buildFab(auth),
    );
  }
}

// ═════════════════════════ Tab 0: Company Profiles (Bên A) ═════════════════════════

class _CompanyProfilesTab extends ConsumerStatefulWidget {
  const _CompanyProfilesTab({super.key});

  @override
  ConsumerState<_CompanyProfilesTab> createState() => _CompanyProfilesTabState();
}

class _CompanyProfilesTabState extends ConsumerState<_CompanyProfilesTab> with AutomaticKeepAliveClientMixin {
  int _key = 0;
  @override
  bool get wantKeepAlive => true;

  Future<void> _setDefault(String id) async {
    try {
      await ref.read(apiClientProvider).patch('/api/company-profiles/$id/set-default');
      if (mounted) {
        showSnack(context, 'Đã đặt làm hồ sơ mặc định');
        setState(() => _key++);
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  Future<void> _delete(Map<String, dynamic> p) async {
    final ok = await confirmAction(
      context,
      title: 'Xoá hồ sơ ${safeStr(p['companyName'])}?',
      message: 'Không thể xoá nếu đây là hồ sơ duy nhất.',
      confirmLabel: 'Xoá',
      danger: true,
    );
    if (!ok) return;
    try {
      await ref.read(apiClientProvider).delete('/api/company-profiles/${p['id']}');
      if (mounted) {
        showSnack(context, 'Đã xoá hồ sơ');
        setState(() => _key++);
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final api = ref.read(apiClientProvider);
    final auth = ref.watch(authProvider);

    return AsyncView<List<Map<String, dynamic>>>(
      key: ValueKey(_key),
      load: (f) async => extractList(await api.get('/api/company-profiles', forceRefresh: f)),
      builder: (ctx, list, reload) {
        final c = ctx.c;
        if (list.isEmpty) return const XEmpty(icon: LucideIcons.building2, title: 'Chưa có hồ sơ Bên A');
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView.separated(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 96),
            itemCount: list.length,
            separatorBuilder: (_, _) => const SizedBox(height: 10),
            itemBuilder: (ctx, i) {
              final p = list[i];
              final isDef = p['isDefault'] == true;
              return XCard(
                accent: isDef ? c.export : null,
                onTap: auth.can(Mod.partners, Act.edit)
                    ? () async {
                        if (await pushPage<bool>(ctx, CompanyProfileFormScreen(existing: p)) == true && mounted) {
                          setState(() => _key++);
                        }
                      }
                    : null,
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(
                      child: Text(safeStr(p['companyName']), style: ctx.tt.titleSmall),
                    ),
                    if (isDef) const StatusChip('Mặc định', tone: Tone.export, dense: true),
                  ]),
                  if (safeStr(p['companyNameVi']).isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.only(top: 3),
                      child: Text(safeStr(p['companyNameVi']), style: ctx.tt.bodySmall?.copyWith(color: c.textSub)),
                    ),
                  const SizedBox(height: 6),
                  Text(
                    [
                      if (safeStr(p['taxCode']).isNotEmpty) 'MST ${safeStr(p['taxCode'])}',
                      if (safeStr(p['defaultPortOfLoading']).isNotEmpty) 'POL ${safeStr(p['defaultPortOfLoading'])}',
                      if (safeStr(p['representative']).isNotEmpty) safeStr(p['representative']),
                    ].join(' · '),
                    style: ctx.tt.bodySmall?.copyWith(color: c.muted),
                  ),
                  if (auth.can(Mod.partners, Act.edit) || auth.can(Mod.partners, Act.delete)) ...[
                    const SizedBox(height: 10),
                    Row(children: [
                      if (!isDef && auth.can(Mod.partners, Act.edit))
                        OutlinedButton.icon(
                          onPressed: () => _setDefault(safeStr(p['id'])),
                          icon: const Icon(LucideIcons.star, size: 15),
                          label: const Text('Đặt mặc định'),
                        ),
                      const Spacer(),
                      if (auth.can(Mod.partners, Act.edit))
                        IconButton(
                          tooltip: 'Sửa',
                          icon: const Icon(LucideIcons.pencil, size: 18),
                          onPressed: () async {
                            if (await pushPage<bool>(ctx, CompanyProfileFormScreen(existing: p)) == true && mounted) {
                              setState(() => _key++);
                            }
                          },
                        ),
                      if (auth.can(Mod.partners, Act.delete))
                        IconButton(
                          tooltip: 'Xoá',
                          icon: Icon(LucideIcons.trash2, size: 18, color: c.danger),
                          onPressed: () => _delete(p),
                        ),
                    ]),
                  ],
                ]),
              );
            },
          ),
        );
      },
    );
  }
}

// ═════════════════════════ Tab 1 & 2: Suppliers / Customers ═════════════════════════

class _PartnerListTab extends ConsumerStatefulWidget {
  final bool isSupplier;
  final PagedListController controller;
  const _PartnerListTab({required this.isSupplier, required this.controller});

  @override
  ConsumerState<_PartnerListTab> createState() => _PartnerListTabState();
}

class _PartnerListTabState extends ConsumerState<_PartnerListTab> with AutomaticKeepAliveClientMixin {
  String _search = '';
  String _country = '';

  @override
  bool get wantKeepAlive => true;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final c = context.c;
    final api = ref.read(apiClientProvider);
    final base = widget.isSupplier ? '/api/suppliers' : '/api/customers';

    return Column(children: [
      XSearchField(
        hint: widget.isSupplier ? 'Tìm nhà cung cấp, mã, liên hệ…' : 'Tìm khách hàng, người liên hệ…',
        onChanged: (v) => setState(() => _search = v),
      ),
      Padding(
        padding: const EdgeInsets.only(bottom: 6),
        child: XFilterChips<String>(
          options: const [
            ('', 'Tất cả'),
            ('Trung Quốc', 'Trung Quốc'),
            ('Đài Loan', 'Đài Loan'),
            ('Việt Nam', 'Việt Nam'),
            ('Hàn Quốc', 'Hàn Quốc'),
          ],
          selected: _country,
          onChanged: (v) => setState(() => _country = v),
        ),
      ),
      Expanded(
        child: PagedList(
          key: ValueKey('$_country|$_search'),
          controller: widget.controller,
          // Client-normalized country filter matches both English ("China") & Vietnamese ("Trung Quốc") stored values
          where: _country.isEmpty ? null : (p) => fmtCountry(safeStr(p['country'])) == _country,
          fetch: (page, size) => api.getPage(
            base,
            page: page,
            pageSize: size,
            query: {'search': _search},
          ),
          empty: XEmpty(
            icon: widget.isSupplier ? LucideIcons.factory : LucideIcons.building2,
            title: widget.isSupplier ? 'Chưa có nhà cung cấp' : 'Chưa có khách hàng',
          ),
          itemBuilder: (ctx, p, _) => XCard(
            accent: widget.isSupplier ? c.import : c.export,
            onTap: () async {
              final changed = await pushPage<bool>(
                ctx,
                PartnerDetailScreen(partnerId: safeStr(p['id']), isSupplier: widget.isSupplier),
              );
              if (changed == true) widget.controller.refresh();
            },
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                if (safeStr(p['tradeName']).isNotEmpty) ...[
                  StatusChip(safeStr(p['tradeName']), tone: Tone.primary, dense: true),
                  const SizedBox(width: 6),
                ],
                Expanded(
                  child: Text(safeStr(p['companyName'], '—'),
                      maxLines: 2, overflow: TextOverflow.ellipsis, style: ctx.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                ),
                const SizedBox(width: 8),
                if (safeStr(p['deliveryTerm']).isNotEmpty) StatusChip(safeStr(p['deliveryTerm']), dense: true),
              ]),
              const SizedBox(height: 6),
              Text(
                [
                  fmtCountry(safeStr(p['country'])),
                  if (safeStr(p['contactPerson']).isNotEmpty) safeStr(p['contactPerson']),
                  if (safeStr(p['phone']).isNotEmpty) safeStr(p['phone']),
                ].where((e) => e != '—' && e.isNotEmpty).join(' · '),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: ctx.tt.bodySmall?.copyWith(color: c.muted),
              ),
            ]),
          ),
        ),
      ),
    ]);
  }
}

// ═════════════════════════ Tab 3: Forwarders (Local + Booking-derived) ═════════════════════════

const _kForwardersKey = 'xnk_forwarders_catalog_v1';
const _kDefaultForwarders = [
  {'id': 'cosco', 'code': 'COSCO', 'name': 'COSCO Shipping Lines', 'type': 'SHIPPING_LINE', 'contact': '', 'phone': '', 'email': '', 'notes': ''},
  {'id': 'sitc', 'code': 'SITC', 'name': 'SITC Container Lines', 'type': 'SHIPPING_LINE', 'contact': '', 'phone': '', 'email': '', 'notes': ''},
  {'id': 'emc', 'code': 'EMC', 'name': 'Evergreen Marine Corp.', 'type': 'SHIPPING_LINE', 'contact': '', 'phone': '', 'email': '', 'notes': ''},
  {'id': 'one', 'code': 'ONE', 'name': 'Ocean Network Express', 'type': 'SHIPPING_LINE', 'contact': '', 'phone': '', 'email': '', 'notes': ''},
  {'id': 'whl', 'code': 'WHL', 'name': 'Wan Hai Lines', 'type': 'SHIPPING_LINE', 'contact': '', 'phone': '', 'email': '', 'notes': ''},
];

Future<List<Map<String, dynamic>>> _loadLocalForwarders() async {
  final prefs = await SharedPreferences.getInstance();
  final raw = prefs.getString(_kForwardersKey);
  if (raw == null || raw.isEmpty) {
    return _kDefaultForwarders.map((e) => Map<String, dynamic>.from(e)).toList();
  }
  try {
    final decoded = jsonDecode(raw);
    if (decoded is List) return decoded.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
  } catch (_) {}
  return _kDefaultForwarders.map((e) => Map<String, dynamic>.from(e)).toList();
}

Future<void> _saveLocalForwarders(List<Map<String, dynamic>> rows) async {
  final prefs = await SharedPreferences.getInstance();
  await prefs.setString(_kForwardersKey, jsonEncode(rows));
}

class _ForwardersTab extends ConsumerStatefulWidget {
  const _ForwardersTab({super.key});

  @override
  ConsumerState<_ForwardersTab> createState() => _ForwardersTabState();
}

class _ForwardersTabState extends ConsumerState<_ForwardersTab> with AutomaticKeepAliveClientMixin {
  int _key = 0;
  @override
  bool get wantKeepAlive => true;

  @override
  Widget build(BuildContext context) {
    super.build(context);
    final api = ref.read(apiClientProvider);

    return AsyncView<({List<Map<String, dynamic>> local, Map<String, int> bookingCounts})>(
      key: ValueKey(_key),
      load: (f) async {
        final local = await _loadLocalForwarders();
        final counts = <String, int>{};
        try {
          final ships = await api.getAll('/api/shipments', forceRefresh: f);
          for (final s in ships) {
            for (final b in listOf(s['bookings'])) {
              final line = safeStr(b['shippingLine']);
              if (line.isNotEmpty) counts[line] = (counts[line] ?? 0) + 1;
            }
          }
        } catch (_) {}
        return (local: local, bookingCounts: counts);
      },
      builder: (ctx, data, reload) {
        final c = ctx.c;
        return RefreshIndicator(
          onRefresh: reload,
          child: ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 96), children: [
            const Padding(
              padding: EdgeInsets.only(bottom: 12),
              child: XBanner(
                tone: Tone.primary,
                message: 'Danh bạ hãng tàu & Forwarder lưu cục bộ trên máy, kết hợp số lượng booking từ các lô hàng.',
              ),
            ),
            if (data.bookingCounts.isNotEmpty)
              XSection(
                title: 'Hãng tàu có trên lô hàng (${data.bookingCounts.length})',
                padding: const EdgeInsets.only(bottom: 14),
                child: InfoList([
                  for (final e in data.bookingCounts.entries)
                    XListRow(
                      icon: LucideIcons.ship,
                      iconColor: c.primary,
                      title: e.key,
                      trailing: StatusChip('${e.value} booking', tone: Tone.primary, dense: true),
                    ),
                ]),
              ),
            XSection(
              title: 'Danh bạ lưu trên máy (${data.local.length})',
              padding: EdgeInsets.zero,
              boxed: false,
              child: Column(children: [
                for (final f in data.local)
                  XCard(
                    margin: const EdgeInsets.only(bottom: 8),
                    onTap: () async {
                      if (await showXSheet<bool>(ctx, title: 'Sửa hãng tàu', builder: (_) => _ForwarderFormSheet(existing: f)) == true && mounted) {
                        setState(() => _key++);
                      }
                    },
                    child: Row(children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Row(children: [
                            StatusChip(safeStr(f['code'], '—'), tone: Tone.export, dense: true),
                            const SizedBox(width: 8),
                            Expanded(child: Text(safeStr(f['name']), style: ctx.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600))),
                          ]),
                          if (safeStr(f['contact']).isNotEmpty || safeStr(f['phone']).isNotEmpty)
                            Padding(
                              padding: const EdgeInsets.only(top: 4),
                              child: Text(
                                [safeStr(f['contact']), safeStr(f['phone']), safeStr(f['email'])]
                                    .where((e) => e.isNotEmpty)
                                    .join(' · '),
                                style: ctx.tt.bodySmall?.copyWith(color: c.muted),
                              ),
                            ),
                        ]),
                      ),
                      IconButton(
                        tooltip: 'Xoá',
                        icon: Icon(LucideIcons.trash2, size: 17, color: c.danger),
                        onPressed: () async {
                          final ok = await confirmAction(ctx, title: 'Xoá ${safeStr(f['code'])}?', message: 'Xoá khỏi danh bạ trên máy.', danger: true);
                          if (!ok) return;
                          final next = data.local.where((x) => safeStr(x['id']) != safeStr(f['id'])).toList();
                          await _saveLocalForwarders(next);
                          if (mounted) setState(() => _key++);
                        },
                      ),
                    ]),
                  ),
              ]),
            ),
          ]),
        );
      },
    );
  }
}

class _ForwarderFormSheet extends StatefulWidget {
  final Map<String, dynamic>? existing;
  const _ForwarderFormSheet({this.existing});

  @override
  State<_ForwarderFormSheet> createState() => _ForwarderFormSheetState();
}

class _ForwarderFormSheetState extends State<_ForwarderFormSheet> {
  final _form = GlobalKey<FormState>();
  late final _code = TextEditingController(text: safeStr(widget.existing?['code']));
  late final _name = TextEditingController(text: safeStr(widget.existing?['name']));
  late final _contact = TextEditingController(text: safeStr(widget.existing?['contact']));
  late final _phone = TextEditingController(text: safeStr(widget.existing?['phone']));
  late final _email = TextEditingController(text: safeStr(widget.existing?['email']));
  late final _notes = TextEditingController(text: safeStr(widget.existing?['notes']));
  late String _type = safeStr(widget.existing?['type'], 'SHIPPING_LINE');

  @override
  void dispose() {
    _code.dispose();
    _name.dispose();
    _contact.dispose();
    _phone.dispose();
    _email.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    final list = await _loadLocalForwarders();
    final id = safeStr(widget.existing?['id'], 'fwd_${DateTime.now().millisecondsSinceEpoch}');
    final item = {
      'id': id,
      'code': _code.text.trim().toUpperCase(),
      'name': _name.text.trim(),
      'type': _type,
      'contact': _contact.text.trim(),
      'phone': _phone.text.trim(),
      'email': _email.text.trim(),
      'notes': _notes.text.trim(),
    };
    final idx = list.indexWhere((e) => safeStr(e['id']) == id);
    if (idx >= 0) {
      list[idx] = item;
    } else {
      list.insert(0, item);
    }
    await _saveLocalForwarders(list);
    if (mounted) Navigator.pop(context, true);
  }

  @override
  Widget build(BuildContext context) {
    return Form(
      key: _form,
      child: ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), children: [
        XDropdown<String>(
          label: 'Phân loại',
          value: _type,
          items: const [('SHIPPING_LINE', 'Hãng tàu'), ('FORWARDER', 'Forwarder')],
          onChanged: (v) => setState(() => _type = v ?? 'SHIPPING_LINE'),
        ),
        XTextField(controller: _code, label: 'Mã viết tắt', required: true, textCapitalization: TextCapitalization.characters),
        XTextField(controller: _name, label: 'Tên đơn vị', required: true),
        Row(children: [
          Expanded(child: XTextField(controller: _contact, label: 'Liên hệ')),
          const SizedBox(width: 10),
          Expanded(child: XTextField(controller: _phone, label: 'Điện thoại', keyboardType: TextInputType.phone)),
        ]),
        XTextField(controller: _email, label: 'Email', keyboardType: TextInputType.emailAddress),
        XTextField(controller: _notes, label: 'Ghi chú', maxLines: 2),
        XButton(label: 'Lưu', icon: LucideIcons.check, onPressed: _save),
      ]),
    );
  }
}
