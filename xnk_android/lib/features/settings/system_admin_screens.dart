import 'dart:convert';
import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../notifications/alerts_provider.dart';

// ═════════════════════════ 1. System Settings (sends ALL fields on PUT) ═════════════════════════

class SystemSettingsScreen extends ConsumerStatefulWidget {
  const SystemSettingsScreen({super.key});

  @override
  ConsumerState<SystemSettingsScreen> createState() => _SystemSettingsScreenState();
}

class _SystemSettingsScreenState extends ConsumerState<SystemSettingsScreen> {
  final _form = GlobalKey<FormState>();
  final _company = TextEditingController();
  final _tax = TextEditingController();
  final _address = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _rate = TextEditingController();
  final _customs = TextEditingController();
  final _etaDays = TextEditingController();
  final _retention = TextEditingController();

  String _currency = 'USD';
  String _incoterm = 'CIF';
  bool _autoBackup = true;
  bool _loaded = false;
  bool _saving = false;

  @override
  void dispose() {
    _company.dispose();
    _tax.dispose();
    _address.dispose();
    _phone.dispose();
    _email.dispose();
    _rate.dispose();
    _customs.dispose();
    _etaDays.dispose();
    _retention.dispose();
    super.dispose();
  }

  void _apply(Map<String, dynamic> d) {
    if (_loaded) return;
    _loaded = true;
    _company.text = safeStr(d['companyName']);
    _tax.text = safeStr(d['taxCode']);
    _address.text = safeStr(d['address']);
    _phone.text = safeStr(d['phone']);
    _email.text = safeStr(d['email']);
    _currency = safeStr(d['currency'], 'USD');
    _rate.text = safeNum(d['exchangeRate'], 25450).toStringAsFixed(0);
    _customs.text = safeStr(d['defaultCustoms'], '02IK');
    final inc = safeStr(d['defaultIncoterm'], 'CIF');
    _incoterm = kDeliveryTerms.contains(inc) ? inc : 'CIF';
    _etaDays.text = '${safeInt(d['notifyEtaDays'], 3)}';
    _autoBackup = d['autoBackup'] == true;
    _retention.text = '${safeInt(d['backupRetentionDays'], 30)}';
  }

  Future<void> _save() async {
    if (!_loaded) return;
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _saving = true);
    try {
      await ref.read(apiClientProvider).put('/api/system/settings', data: {
        'companyName': _company.text.trim(),
        'taxCode': _tax.text.trim(),
        'address': _address.text.trim(),
        'phone': _phone.text.trim(),
        'email': _email.text.trim(),
        'currency': _currency,
        'exchangeRate': safeNum(_rate.text, 25450),
        'defaultCustoms': _customs.text.trim(),
        'defaultIncoterm': _incoterm,
        'notifyEtaDays': safeInt(_etaDays.text, 3).clamp(1, 30),
        'autoBackup': _autoBackup,
        'backupRetentionDays': safeInt(_retention.text, 30).clamp(1, 365),
      });
      ref.invalidate(alertsProvider);
      ref.invalidate(systemSettingsSnapshotProvider);
      if (mounted) {
        setState(() => _saving = false);
        showSnack(context, 'Đã lưu cấu hình hệ thống');
      }
    } catch (e) {
      if (mounted) {
        setState(() => _saving = false);
        showSnack(context, e.toString(), error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiClientProvider);
    final auth = ref.watch(authProvider);
    final canEdit = auth.can(Mod.system, Act.edit);

    return Scaffold(
      appBar: AppBar(title: const Text('Cấu hình hệ thống')),
      body: AsyncView<Map<String, dynamic>>(
        load: (f) async => extractMap(await api.get('/api/system/settings', forceRefresh: f)),
        builder: (ctx, d, _) {
          _apply(d);
          return Column(children: [
            Expanded(
              child: XConstrainedBody(
                maxWidth: 760,
                child: Form(
                  key: _form,
                  child: ListView(padding: Sp.page, children: [
                    const FormGroupTitle('Thông tin doanh nghiệp'),
                    XTextField(controller: _company, label: 'Tên công ty', enabled: canEdit),
                    XTextField(controller: _tax, label: 'Mã số thuế', enabled: canEdit),
                    XTextField(controller: _address, label: 'Địa chỉ', maxLines: 2, enabled: canEdit),
                    Row(children: [
                      Expanded(child: XTextField(controller: _phone, label: 'Điện thoại', enabled: canEdit)),
                      const SizedBox(width: 12),
                      Expanded(child: XTextField(controller: _email, label: 'Email', enabled: canEdit)),
                    ]),
                    const FormGroupTitle('Mặc định nghiệp vụ'),
                    Row(children: [
                      Expanded(
                        child: XDropdown<String>(
                          label: 'Tiền tệ mặc định',
                          value: _currency,
                          items: const [('USD', 'USD'), ('VND', 'VND')],
                          onChanged: canEdit ? (v) => setState(() => _currency = v ?? 'USD') : null,
                        ),
                      ),
                      const SizedBox(width: 12),
                      Expanded(child: XNumberField(controller: _rate, label: 'Tỷ giá USD/VND', enabled: canEdit)),
                    ]),
                    Row(children: [
                      Expanded(child: XTextField(controller: _customs, label: 'Chi cục HQ mặc định', enabled: canEdit)),
                      const SizedBox(width: 12),
                      Expanded(
                        child: XDropdown<String>(
                          label: 'Incoterm mặc định',
                          value: _incoterm,
                          items: [for (final t in kDeliveryTerms) (t, t)],
                          onChanged: canEdit ? (v) => setState(() => _incoterm = v ?? 'CIF') : null,
                        ),
                      ),
                    ]),
                    const FormGroupTitle('Cảnh báo & sao lưu'),
                    Row(children: [
                      Expanded(child: XNumberField(controller: _etaDays, label: 'Cảnh báo trước ETA (ngày)', integer: true, enabled: canEdit)),
                      const SizedBox(width: 12),
                      Expanded(child: XNumberField(controller: _retention, label: 'Giữ backup (ngày)', integer: true, enabled: canEdit)),
                    ]),
                    XSwitchRow(
                      title: 'Tự động sao lưu CSDL',
                      value: _autoBackup,
                      onChanged: canEdit ? (v) => setState(() => _autoBackup = v) : null,
                    ),
                  ]),
                ),
              ),
            ),
            if (canEdit)
              XBottomBar(children: [
                XButton(label: 'Lưu cấu hình', icon: LucideIcons.check, loading: _saving, onPressed: _save),
              ]),
          ]);
        },
      ),
    );
  }
}

// ═════════════════════════ 2. Users & Roles (CRUD + Reset + 8×7 Matrix) ═════════════════════════

class UsersRolesScreen extends ConsumerStatefulWidget {
  const UsersRolesScreen({super.key});

  @override
  ConsumerState<UsersRolesScreen> createState() => _UsersRolesScreenState();
}

class _UsersRolesScreenState extends ConsumerState<UsersRolesScreen> with SingleTickerProviderStateMixin {
  late final TabController _tabs = TabController(length: 2, vsync: this);
  int _reloadKey = 0;
  String _search = '';
  int _tabIdx = 0;

  @override
  void initState() {
    super.initState();
    _tabs.addListener(() {
      if (_tabs.index != _tabIdx && mounted) setState(() => _tabIdx = _tabs.index);
    });
  }

  @override
  void dispose() {
    _tabs.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiClientProvider);
    final auth = ref.watch(authProvider);

    return AsyncView<({List<Map<String, dynamic>> users, List<Map<String, dynamic>> roles})>(
      key: ValueKey(_reloadKey),
      load: (f) async {
        final r = await Future.wait([
          api.get('/api/system/users', forceRefresh: f).then(extractList),
          api.get('/api/system/roles', forceRefresh: f).then(extractList),
        ]);
        return (users: r[0], roles: r[1]);
      },
      loading: Scaffold(appBar: AppBar(title: const Text('Người dùng & phân quyền')), body: const XLoadingList()),
      builder: (ctx, data, reload) {
        final c = ctx.c;
        final filtered = filterRows(data.users, _search, ['fullName', 'username', 'email', 'roleName']);

        return Scaffold(
          appBar: AppBar(
            title: const Text('Người dùng & phân quyền'),
            bottom: TabBar(
              controller: _tabs,
              tabs: [
                Tab(text: 'Người dùng (${data.users.length})'),
                Tab(text: 'Vai trò (${data.roles.length})'),
              ],
            ),
          ),
          body: TabBarView(controller: _tabs, children: [
            Column(children: [
              XSearchField(hint: 'Tìm tên, tài khoản, email…', onChanged: (v) => setState(() => _search = v)),
              Expanded(
                child: RefreshIndicator(
                  onRefresh: reload,
                  child: ListView.separated(
                    padding: const EdgeInsets.fromLTRB(16, 4, 16, 96),
                    itemCount: filtered.length,
                    separatorBuilder: (_, _) => const SizedBox(height: 8),
                    itemBuilder: (ctx, i) {
                      final u = filtered[i];
                      final active = u['isActive'] == true;
                      return XCard(
                        accent: active ? c.export : c.danger,
                        onTap: () => _openUserActions(u, data.roles),
                        child: Row(children: [
                          XAvatar(safeStr(u['fullName'], 'U')),
                          const SizedBox(width: 12),
                          Expanded(
                            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                              Text(safeStr(u['fullName']), style: ctx.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                              Text('@${safeStr(u['username'])} · ${safeStr(u['email'])}',
                                  maxLines: 1, overflow: TextOverflow.ellipsis, style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
                              const SizedBox(height: 4),
                              Row(children: [
                                StatusChip(safeStr(u['roleName']), tone: Tone.primary, dense: true),
                                const SizedBox(width: 6),
                                StatusChip(active ? 'Đang hoạt động' : 'Đã khoá',
                                    tone: active ? Tone.export : Tone.danger, dense: true),
                              ]),
                            ]),
                          ),
                          Icon(LucideIcons.chevronRight, size: 18, color: c.muted),
                        ]),
                      );
                    },
                  ),
                ),
              ),
            ]),
            RefreshIndicator(
              onRefresh: reload,
              child: ListView.separated(
                padding: Sp.page,
                itemCount: data.roles.length,
                separatorBuilder: (_, _) => const SizedBox(height: 10),
                itemBuilder: (ctx, i) {
                  final r = data.roles[i];
                  return XCard(
                    padding: EdgeInsets.zero,
                    onTap: () async {
                      final changed = await pushPage<bool>(ctx, _RolePermissionsScreen(role: r));
                      if (changed == true && mounted) setState(() => _reloadKey++);
                    },
                    child: XListRow(
                      icon: LucideIcons.shield,
                      iconColor: safeStr(r['name']).toLowerCase() == 'admin' ? c.danger : c.primary,
                      title: safeStr(r['name']),
                      subtitle: safeStr(r['description'], 'Chạm để xem & sửa ma trận phân quyền'),
                      trailing: StatusChip('${safeInt(r['userCount'])} người', dense: true),
                      showChevron: true,
                    ),
                  );
                },
              ),
            ),
          ]),
          floatingActionButton: (_tabIdx == 0 && auth.can(Mod.system, Act.create))
              ? FloatingActionButton.extended(
                  heroTag: 'fab_user',
                  onPressed: () async {
                    final ok = await showXSheet<bool>(
                      ctx,
                      title: 'Tạo tài khoản mới',
                      expand: true,
                      builder: (_) => _UserFormSheet(roles: data.roles),
                    );
                    if (ok == true && mounted) setState(() => _reloadKey++);
                  },
                  icon: const Icon(LucideIcons.userPlus, size: 18),
                  label: const Text('Thêm người dùng'),
                )
              : null,
        );
      },
    );
  }

  Future<void> _openUserActions(Map<String, dynamic> u, List<Map<String, dynamic>> roles) async {
    final auth = ref.read(authProvider);
    final api = ref.read(apiClientProvider);
    final id = safeStr(u['id']);
    final active = u['isActive'] == true;
    final act = await showActionSheet<String>(
      context,
      title: '${safeStr(u['fullName'])} (@${safeStr(u['username'])})',
      actions: [
        if (auth.can(Mod.system, Act.edit)) const SheetAction('edit', 'Sửa thông tin & vai trò', LucideIcons.pencil),
        if (auth.can(Mod.system, Act.edit))
          SheetAction('toggle', active ? 'Khoá tài khoản' : 'Mở khoá tài khoản', active ? LucideIcons.lock : LucideIcons.lockOpen),
        if (auth.can(Mod.system, Act.create)) const SheetAction('reset', 'Đặt lại mật khẩu', LucideIcons.keyRound),
        if (auth.can(Mod.system, Act.delete)) const SheetAction('del', 'Xoá người dùng', LucideIcons.trash2, danger: true),
      ],
    );
    if (!mounted || act == null) return;

    if (act == 'edit') {
      final ok = await showXSheet<bool>(
        context,
        title: 'Sửa người dùng',
        expand: true,
        builder: (_) => _UserFormSheet(roles: roles, existing: u),
      );
      if (ok == true && mounted) setState(() => _reloadKey++);
    } else if (act == 'toggle') {
      try {
        await api.patch('/api/system/users/$id/toggle-active');
        if (mounted) {
          showSnack(context, active ? 'Đã khoá tài khoản' : 'Đã mở khoá tài khoản');
          setState(() => _reloadKey++);
        }
      } catch (e) {
        if (mounted) showSnack(context, e.toString(), error: true);
      }
    } else if (act == 'reset') {
      final newPass = await promptText(
        context,
        title: 'Đặt lại mật khẩu',
        label: 'Mật khẩu mới (tối thiểu 6 ký tự)',
        obscure: true,
        confirmLabel: 'Đặt lại',
        validator: (v) => v.length < 6 ? 'Tối thiểu 6 ký tự' : null,
      );
      if (newPass == null || !mounted) return;
      try {
        await api.post('/api/system/users/$id/reset-password', data: {'newPassword': newPass});
        if (mounted) showSnack(context, 'Đã đặt lại mật khẩu');
      } catch (e) {
        if (mounted) showSnack(context, e.toString(), error: true);
      }
    } else if (act == 'del') {
      final ok = await confirmAction(
        context,
        title: 'Xoá @${safeStr(u['username'])}?',
        message: 'Tài khoản sẽ bị vô hiệu hoá và xoá khỏi danh sách.',
        confirmLabel: 'Xoá',
        danger: true,
      );
      if (!ok) return;
      try {
        await api.delete('/api/system/users/$id');
        if (mounted) {
          showSnack(context, 'Đã xoá người dùng');
          setState(() => _reloadKey++);
        }
      } catch (e) {
        if (mounted) showSnack(context, e.toString(), error: true);
      }
    }
  }
}

class _UserFormSheet extends ConsumerStatefulWidget {
  final List<Map<String, dynamic>> roles;
  final Map<String, dynamic>? existing;
  const _UserFormSheet({required this.roles, this.existing});

  @override
  ConsumerState<_UserFormSheet> createState() => _UserFormSheetState();
}

class _UserFormSheetState extends ConsumerState<_UserFormSheet> {
  final _form = GlobalKey<FormState>();
  final _username = TextEditingController();
  final _password = TextEditingController();
  final _fullName = TextEditingController();
  final _email = TextEditingController();
  final _phone = TextEditingController();
  final _dept = TextEditingController();
  final _pos = TextEditingController();

  String? _roleId;
  bool _isActive = true;
  bool _saving = false;

  bool get _isEdit => widget.existing != null;

  @override
  void initState() {
    super.initState();
    final e = widget.existing;
    if (e != null) {
      _username.text = safeStr(e['username']);
      _fullName.text = safeStr(e['fullName']);
      _email.text = safeStr(e['email']);
      _phone.text = safeStr(e['phone']);
      _dept.text = safeStr(e['department']);
      _pos.text = safeStr(e['position']);
      _roleId = strOrNull(safeStr(e['roleId']));
      _isActive = e['isActive'] == true;
    } else if (widget.roles.isNotEmpty) {
      _roleId = safeStr(widget.roles.first['id']);
    }
  }

  @override
  void dispose() {
    _username.dispose();
    _password.dispose();
    _fullName.dispose();
    _email.dispose();
    _phone.dispose();
    _dept.dispose();
    _pos.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    if (_roleId == null) {
      showSnack(context, 'Vui lòng chọn vai trò', error: true);
      return;
    }
    setState(() => _saving = true);
    try {
      final api = ref.read(apiClientProvider);
      if (_isEdit) {
        await api.put('/api/system/users/${widget.existing!['id']}', data: {
          'fullName': _fullName.text.trim(),
          'email': _email.text.trim(),
          'phone': strOrNull(_phone.text),
          'department': strOrNull(_dept.text),
          'position': strOrNull(_pos.text),
          'roleId': _roleId,
          'isActive': _isActive,
        });
      } else {
        await api.post('/api/system/users', data: {
          'username': _username.text.trim(),
          'password': _password.text,
          'fullName': _fullName.text.trim(),
          'email': _email.text.trim(),
          'phone': strOrNull(_phone.text),
          'department': strOrNull(_dept.text),
          'position': strOrNull(_pos.text),
          'roleId': _roleId,
          'isActive': _isActive,
        });
      }
      if (!mounted) return;
      showSnack(context, _isEdit ? 'Đã cập nhật người dùng' : 'Đã tạo tài khoản ${_username.text.trim()}');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(children: [
      Expanded(
        child: Form(
          key: _form,
          child: ListView(padding: const EdgeInsets.fromLTRB(20, 12, 20, 20), children: [
            if (!_isEdit) ...[
              XTextField(controller: _username, label: 'Tên đăng nhập', required: true),
              XTextField(
                controller: _password,
                label: 'Mật khẩu ban đầu',
                required: true,
                obscureText: true,
                validator: V.minLen(6, 'Mật khẩu'),
              ),
            ],
            XTextField(controller: _fullName, label: 'Họ và tên', required: true),
            XTextField(controller: _email, label: 'Email', required: true, keyboardType: TextInputType.emailAddress, validator: V.email),
            XDropdown<String>(
              label: 'Vai trò',
              required: true,
              value: _roleId,
              items: [for (final r in widget.roles) (safeStr(r['id']), safeStr(r['name']))],
              onChanged: (v) => setState(() => _roleId = v),
            ),
            XTextField(controller: _phone, label: 'Điện thoại', keyboardType: TextInputType.phone),
            Row(children: [
              Expanded(child: XTextField(controller: _dept, label: 'Phòng ban')),
              const SizedBox(width: 10),
              Expanded(child: XTextField(controller: _pos, label: 'Chức vụ')),
            ]),
            XSwitchRow(title: 'Cho phép hoạt động', value: _isActive, onChanged: (v) => setState(() => _isActive = v)),
          ]),
        ),
      ),
      XBottomBar(children: [
        XButton(label: _isEdit ? 'Lưu thay đổi' : 'Tạo người dùng', icon: LucideIcons.check, loading: _saving, onPressed: _save),
      ]),
    ]);
  }
}

class _RolePermissionsScreen extends ConsumerStatefulWidget {
  final Map<String, dynamic> role;
  const _RolePermissionsScreen({required this.role});

  @override
  ConsumerState<_RolePermissionsScreen> createState() => _RolePermissionsScreenState();
}

class _RolePermissionsScreenState extends ConsumerState<_RolePermissionsScreen> {
  late List<Map<String, dynamic>> _perms;
  bool _saving = false;

  bool get _isAdminRole => safeStr(widget.role['name']).toLowerCase() == 'admin';

  static const _actions = <(String, String)>[
    ('canView', 'Xem'),
    ('canCreate', 'Tạo'),
    ('canEdit', 'Sửa'),
    ('canDelete', 'Xoá'),
    ('canUpload', 'Tải lên'),
    ('canDownload', 'Tải về'),
    ('canExport', 'Xuất'),
  ];

  @override
  void initState() {
    super.initState();
    _perms = listOf(widget.role['permissions']).map((e) => Map<String, dynamic>.from(e)).toList();
  }

  void _toggle(int idx, String key, bool val) {
    setState(() {
      _perms[idx][key] = val;
      if (key == 'canView' && !val) {
        for (final a in _actions) {
          _perms[idx][a.$1] = false;
        }
      } else if (key != 'canView' && val) {
        _perms[idx]['canView'] = true;
      }
    });
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      await ref.read(apiClientProvider).put(
        '/api/system/roles/${widget.role['id']}/permissions',
        data: {'permissions': _perms},
      );
      if (!mounted) return;
      showSnack(context, 'Đã lưu phân quyền cho ${safeStr(widget.role['name'])}');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  Future<void> _resetDefaults() async {
    final ok = await confirmAction(
      context,
      title: 'Khôi phục quyền mặc định?',
      message: 'Đưa vai trò ${safeStr(widget.role['name'])} về cấu hình gốc của hệ thống.',
      confirmLabel: 'Khôi phục',
      danger: true,
    );
    if (!ok) return;
    try {
      await ref.read(apiClientProvider).post('/api/system/roles/${widget.role['id']}/reset-defaults');
      if (mounted) {
        showSnack(context, 'Đã khôi phục quyền mặc định');
        Navigator.pop(context, true);
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final canEdit = !_isAdminRole && auth.can(Mod.system, Act.edit);
    final canReset = !_isAdminRole && auth.can(Mod.system, Act.create);
    return Scaffold(
      appBar: AppBar(
        title: Text('Quyền · ${safeStr(widget.role['name'])}'),
        actions: [
          if (canReset)
            IconButton(tooltip: 'Khôi phục mặc định', icon: const Icon(LucideIcons.rotateCcw), onPressed: _resetDefaults),
        ],
      ),
      body: ListView(padding: Sp.page, children: [
        if (_isAdminRole)
          const Padding(
            padding: EdgeInsets.only(bottom: 12),
            child: XBanner(tone: Tone.primary, message: 'Vai trò Admin luôn có toàn quyền và không thể chỉnh sửa.'),
          ),
        for (var i = 0; i < _perms.length; i++)
          XCard(
            margin: const EdgeInsets.only(bottom: 10),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(safeStr(_perms[i]['name'], safeStr(_perms[i]['module'])), style: context.tt.titleSmall),
              const SizedBox(height: 8),
              Wrap(spacing: 6, runSpacing: 6, children: [
                for (final a in _actions)
                  FilterChip(
                    label: Text(a.$2),
                    selected: _perms[i][a.$1] == true,
                    onSelected: canEdit ? (v) => _toggle(i, a.$1, v) : null,
                  ),
              ]),
            ]),
          ),
      ]),
      bottomNavigationBar: canEdit
          ? XBottomBar(children: [
              XButton(label: 'Lưu ma trận quyền', icon: LucideIcons.check, loading: _saving, onPressed: _save),
            ])
          : null,
    );
  }
}

// ═════════════════════════ 3. Audit Logs (Paged + Filters + JSON Diff) ═════════════════════════

class AuditLogsScreen extends ConsumerStatefulWidget {
  const AuditLogsScreen({super.key});

  @override
  ConsumerState<AuditLogsScreen> createState() => _AuditLogsScreenState();
}

class _AuditLogsScreenState extends ConsumerState<AuditLogsScreen> {
  final _listCtl = PagedListController();
  String _search = '';
  String _action = '';
  Map<String, dynamic> _stats = {};

  Future<void> _cleanup() async {
    final daysStr = await promptText(
      context,
      title: 'Dọn nhật ký cũ',
      label: 'Xoá nhật ký cũ hơn bao nhiêu ngày? (≥ 7)',
      initial: '90',
      keyboardType: TextInputType.number,
      confirmLabel: 'Dọn dẹp',
      validator: (v) => safeInt(v) < 7 ? 'Tối thiểu 7 ngày' : null,
    );
    if (daysStr == null || !mounted) return;
    try {
      final res = await ref.read(apiClientProvider).delete('/api/system/audit-logs/cleanup', query: {'olderThanDays': safeInt(daysStr)});
      final del = safeInt(extractMap(res)['deleted']);
      if (mounted) {
        showSnack(context, 'Đã xoá $del bản ghi nhật ký cũ');
        _listCtl.refresh();
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  void _openDiff(Map<String, dynamic> log) {
    Map<String, dynamic> parseJson(dynamic raw) {
      final s = safeStr(raw);
      if (s.isEmpty) return {};
      try {
        final d = jsonDecode(s);
        if (d is Map) return Map<String, dynamic>.from(d);
      } catch (_) {}
      return {};
    }

    final oldMap = parseJson(log['oldValues']);
    final newMap = parseJson(log['newValues']);
    final keys = {...oldMap.keys, ...newMap.keys}.toList()..sort();

    showXSheet<void>(
      context,
      title: '${safeStr(log['action'])} · ${safeStr(log['entityType'], safeStr(log['module']))}',
      subtitle: '${safeStr(log['userName'])} · ${fmtDateTime(log['timestamp'])}',
      expand: true,
      builder: (ctx) => ListView(padding: const EdgeInsets.fromLTRB(16, 12, 16, 28), children: [
        XSection(
          title: 'Thông tin sự kiện',
          padding: EdgeInsets.zero,
          child: InfoList([
            InfoRow('Người thao tác', safeStr(log['userName'], 'Hệ thống')),
            InfoRow('Hành động', safeStr(log['action'])),
            InfoRow('Phân hệ', safeStr(log['module'], '—')),
            if (safeStr(log['ipAddress']).isNotEmpty) InfoRow('Địa chỉ IP', safeStr(log['ipAddress'])),
            if (safeStr(log['description']).isNotEmpty) InfoRow('Mô tả', safeStr(log['description'])),
          ]),
        ),
        if (keys.isNotEmpty)
          XSection(
            title: 'Thay đổi dữ liệu (${keys.length} trường)',
            child: InfoList([
              for (final k in keys)
                if ('${oldMap[k]}' != '${newMap[k]}')
                  XListRow(
                    title: k,
                    subtitle: '${oldMap[k] ?? '—'}  →  ${newMap[k] ?? '—'}',
                  ),
            ]),
          ),
      ]),
    );
  }

  Tone _actionTone(String act) => switch (act.toLowerCase()) {
        'create' => Tone.export,
        'update' => Tone.primary,
        'delete' => Tone.danger,
        'login' || 'logout' => Tone.neutral,
        _ => Tone.warn,
      };

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiClientProvider);
    final auth = ref.watch(authProvider);
    final c = context.c;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Nhật ký thao tác'),
        actions: [
          if (auth.can(Mod.system, Act.delete))
            IconButton(tooltip: 'Dọn nhật ký cũ', icon: const Icon(LucideIcons.trash2), onPressed: _cleanup),
        ],
      ),
      body: Column(children: [
        XSearchField(hint: 'Tìm người dùng, mô tả, đối tượng…', onChanged: (v) => setState(() => _search = v)),
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: XFilterChips<String>(
            options: const [
              ('', 'Tất cả'),
              ('Create', 'Tạo mới'),
              ('Update', 'Cập nhật'),
              ('Delete', 'Xoá'),
              ('Login', 'Đăng nhập'),
              ('Upload', 'Tải lên'),
            ],
            selected: _action,
            onChanged: (v) => setState(() => _action = v),
          ),
        ),
        Expanded(
          child: PagedList(
            key: ValueKey('$_action|$_search'),
            controller: _listCtl,
            pageSize: 30,
            header: _stats.isEmpty
                ? null
                : Padding(
                    padding: const EdgeInsets.only(bottom: 12),
                    child: MetricGrid([
                      MetricTile(label: 'Hôm nay', value: '${safeInt(_stats['todayCount'])}', tone: Tone.primary),
                      MetricTile(label: 'Tạo / Sửa', value: '${safeInt(_stats['createCount'])} / ${safeInt(_stats['updateCount'])}'),
                      MetricTile(label: 'Xoá', value: '${safeInt(_stats['deleteCount'])}', tone: Tone.danger),
                      MetricTile(label: 'Đăng nhập', value: '${safeInt(_stats['loginCount'])}'),
                    ]),
                  ),
            fetch: (page, size) async {
              final raw = await api.get(
                '/api/system/audit-logs',
                query: {
                  'page': page,
                  'pageSize': size,
                  if (_search.isNotEmpty) 'search': _search,
                  if (_action.isNotEmpty) 'action': _action,
                },
                forceRefresh: true,
              );
              final map = extractMap(raw);
              if (page == 1 && map['stats'] is Map && mounted) {
                setState(() => _stats = Map<String, dynamic>.from(map['stats'] as Map));
              }
              return PageResult.from(raw, page: page, pageSize: size);
            },
            empty: const XEmpty(icon: LucideIcons.scrollText, title: 'Chưa có nhật ký nào'),
            itemBuilder: (ctx, l, _) {
              final act = safeStr(l['action']);
              return XCard(
                accent: ctx.tone(_actionTone(act)),
                onTap: () => _openDiff(l),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    StatusChip(act, tone: _actionTone(act), dense: true),
                    const SizedBox(width: 8),
                    Expanded(
                      child: Text(safeStr(l['userName'], 'Hệ thống'),
                          maxLines: 1, overflow: TextOverflow.ellipsis, style: ctx.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w600)),
                    ),
                    Text(fmtRelative(l['timestamp']), style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
                  ]),
                  const SizedBox(height: 5),
                  Text(safeStr(l['description'], '${safeStr(l['module'])} · ${safeStr(l['entityType'])}'),
                      maxLines: 2, overflow: TextOverflow.ellipsis, style: ctx.tt.bodySmall?.copyWith(color: c.textSub)),
                ]),
              );
            },
          ),
        ),
      ]),
    );
  }
}

// ═════════════════════════ 4. Backup & Restore PostgreSQL ═════════════════════════

class BackupScreen extends ConsumerStatefulWidget {
  const BackupScreen({super.key});

  @override
  ConsumerState<BackupScreen> createState() => _BackupScreenState();
}

class _BackupScreenState extends ConsumerState<BackupScreen> {
  int _key = 0;
  bool _busy = false;

  Future<void> _createBackup() async {
    setState(() => _busy = true);
    try {
      await ref.read(apiClientProvider).post('/api/system/backups', data: {});
      if (mounted) {
        showSnack(context, 'Đã tạo bản sao lưu PostgreSQL mới');
        setState(() {
          _busy = false;
          _key++;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showSnack(context, e.toString(), error: true);
      }
    }
  }

  Future<void> _uploadBackup({int? remainingR2Bytes}) async {
    final res = await FilePicker.platform.pickFiles(type: FileType.any);
    final f = res?.files.single;
    if (f == null || f.path == null || !mounted) return;
    final lower = f.name.toLowerCase();
    if (!lower.endsWith('.sql') && !lower.endsWith('.gz') && !lower.endsWith('.dump')) {
      showSnack(context, 'Chỉ chấp nhận tệp .sql, .sql.gz, .gz hoặc .dump', error: true);
      return;
    }
    if (f.size > 100 * 1024 * 1024) {
      showSnack(context, 'Dung lượng tệp sao lưu vượt quá giới hạn 100 MB', error: true);
      return;
    }
    if (remainingR2Bytes != null && remainingR2Bytes >= 0 && f.size > remainingR2Bytes) {
      showSnack(
        context,
        'Tệp (${fmtFileSize(f.size)}) vượt dung lượng trống Cloudflare R2 (${fmtFileSize(remainingR2Bytes)} / 9.00 GB)',
        error: true,
      );
      return;
    }
    setState(() => _busy = true);
    try {
      await ref.read(apiClientProvider).uploadFile('/api/system/backups/upload', filePath: f.path!, fileName: f.name);
      if (mounted) {
        showSnack(context, 'Đã tải bản sao lưu lên Cloudflare R2 & VPS');
        setState(() {
          _busy = false;
          _key++;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showSnack(context, e.toString(), error: true);
      }
    }
  }

  Future<void> _restore(String fileName) async {
    final typed = await promptText(
      context,
      title: 'Khôi phục CSDL từ $fileName?',
      label: 'Nhập "KHÔI PHỤC" để xác nhận ghi đè toàn bộ dữ liệu',
      confirmLabel: 'Khôi phục',
      validator: (v) => v.toUpperCase() == 'KHÔI PHỤC' || v.toUpperCase() == 'KHOI PHUC'
          ? null
          : 'Vui lòng nhập chính xác "KHÔI PHỤC"',
    );
    if (typed == null || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(apiClientProvider).post('/api/system/backups/${Uri.encodeComponent(fileName)}/restore');
      if (mounted) {
        showSnack(context, 'Đã khôi phục cơ sở dữ liệu thành công');
        setState(() {
          _busy = false;
          _key++;
        });
      }
    } catch (e) {
      if (mounted) {
        setState(() => _busy = false);
        showSnack(context, e.toString(), error: true);
      }
    }
  }

  Future<void> _delete(String fileName) async {
    final ok = await confirmAction(
      context,
      title: 'Xoá bản sao lưu?',
      message: 'Xoá tệp $fileName khỏi máy chủ.',
      confirmLabel: 'Xoá',
      danger: true,
    );
    if (!ok) return;
    try {
      await ref.read(apiClientProvider).delete('/api/system/backups/${Uri.encodeComponent(fileName)}');
      if (mounted) {
        showSnack(context, 'Đã xoá bản sao lưu');
        setState(() => _key++);
      }
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiClientProvider);
    final auth = ref.watch(authProvider);

    return Scaffold(
      appBar: AppBar(title: const Text('Sao lưu & khôi phục')),
      body: AsyncView<Map<String, dynamic>>(
        key: ValueKey(_key),
        load: (f) async => extractMap(await api.get('/api/system/backups', forceRefresh: f)),
        builder: (ctx, d, reload) {
          final c = ctx.c;
          final backups = listOf(d['backups']);
          final ok = d['connected'] == true;
          final cloudBackups = backups.where((b) => safeStr(b['storageLocation']) == 'Cloud').toList();
          final vpsBackups = backups.where((b) => safeStr(b['storageLocation']) != 'Cloud').toList();
          final maxCloud = safeInt(d['maxCloudBackups'], 5);
          final maxTotal = safeInt(d['maxTotalBackups'], 15);
          final maxVps = (maxTotal - maxCloud).clamp(0, maxTotal);

          final r2 = d['cloudStorage'] is Map ? Map<String, dynamic>.from(d['cloudStorage'] as Map) : null;
          final r2Ok = r2?['isConfigured'] == true;
          final r2Pct = safeNum(r2?['usedPercent']).clamp(0, 100).toDouble();
          final r2RemBytes = r2Ok ? safeInt(r2?['remainingBytes'], -1) : null;
          final r2Color = r2Pct >= 90 ? c.danger : (r2Pct >= 75 ? c.warn : c.primary);

          Widget buildBackupRow(Map<String, dynamic> b, {required bool isCloud}) {
            final fn = safeStr(b['fileName']);
            final rank = safeInt(b['rank']);
            return XListRow(
              icon: isCloud ? LucideIcons.cloud : LucideIcons.hardDrive,
              iconColor: isCloud ? c.primary : c.muted,
              title: fn,
              subtitle: '#$rank · ${safeStr(b['sizeFormatted'])} · ${fmtDateTime(b['createdAt'])}${isCloud ? ' · Ẩn trùng VPS' : ''}',
              trailing: StatusChip(isCloud ? 'R2 #$rank' : 'VPS #$rank', tone: isCloud ? Tone.primary : Tone.neutral, dense: true),
              onTap: () async {
                final act = await showActionSheet<String>(
                  ctx,
                  title: fn,
                  actions: [
                    if (auth.can(Mod.system, Act.download))
                      const SheetAction('dl', 'Tải & chia sẻ tệp', LucideIcons.download),
                    if (auth.can(Mod.system, Act.create))
                      const SheetAction('restore', 'Khôi phục từ bản này', LucideIcons.rotateCcw, danger: true),
                    if (auth.can(Mod.system, Act.delete))
                      const SheetAction('del', 'Xoá tệp sao lưu', LucideIcons.trash2, danger: true),
                  ],
                );
                if (!ctx.mounted || act == null) return;
                if (act == 'dl') {
                  await downloadAndOpen(ctx, api, '/api/system/backups/${Uri.encodeComponent(fn)}/download', fileName: fn, share: true);
                } else if (act == 'restore') {
                  await _restore(fn);
                } else if (act == 'del') {
                  await _delete(fn);
                }
              },
            );
          }

          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: Sp.page, children: [
              MetricGrid([
                MetricTile(
                  label: 'Trạng thái DB',
                  value: ok ? 'Kết nối tốt' : 'Mất kết nối',
                  tone: ok ? Tone.export : Tone.danger,
                  sub: safeStr(d['databaseName']),
                ),
                MetricTile(label: 'Dung lượng DB', value: safeStr(d['databaseSizeFormatted'], '—')),
                MetricTile(label: 'Cloud R2', value: '${cloudBackups.length}/$maxCloud', tone: Tone.primary, sub: '5 bản mới nhất'),
                MetricTile(label: 'VPS (#6–#15)', value: '${vpsBackups.length}/$maxVps', sub: 'Tổng ${backups.length}/$maxTotal bản'),
              ]),
              if (r2Ok) ...[
                const SizedBox(height: 12),
                XCard(
                  accent: r2Color,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Icon(LucideIcons.cloud, size: 18, color: r2Color),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          'Cloudflare R2 · Giới hạn ${safeStr(r2?['quotaFormatted'], '9.00 GB')}',
                          style: ctx.tt.bodyMedium?.copyWith(fontWeight: FontWeight.w700),
                        ),
                      ),
                      Text(
                        '${r2Pct.toStringAsFixed(1)}%',
                        style: ctx.tt.labelLarge?.copyWith(color: r2Color, fontWeight: FontWeight.w700),
                      ),
                    ]),
                    const SizedBox(height: 8),
                    ClipRRect(
                      borderRadius: BorderRadius.circular(999),
                      child: LinearProgressIndicator(
                        value: (r2Pct / 100).clamp(0.0, 1.0),
                        minHeight: 7,
                        backgroundColor: c.subtle,
                        valueColor: AlwaysStoppedAnimation<Color>(r2Color),
                      ),
                    ),
                    const SizedBox(height: 8),
                    Text(
                      'Đã dùng ${safeStr(r2?['usedFormatted'], '0 B')} · Còn trống ${safeStr(r2?['remainingFormatted'], '9.00 GB')}',
                      style: ctx.tt.bodySmall?.copyWith(color: c.textSub, fontWeight: FontWeight.w600),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      'Chứng từ: ${safeStr(r2?['documentUsedFormatted'], '0 B')} (${safeInt(r2?['documentObjectCount'])}) · Sao lưu: ${safeStr(r2?['backupUsedFormatted'], '0 B')} (${safeInt(r2?['backupObjectCount'])})',
                      style: ctx.tt.bodySmall?.copyWith(color: c.muted),
                    ),
                  ]),
                ),
              ],
              const SizedBox(height: 14),
              Row(children: [
                if (auth.can(Mod.system, Act.create))
                  Expanded(
                    child: XButton(
                      label: 'Sao lưu ngay',
                      icon: LucideIcons.databaseBackup,
                      loading: _busy,
                      onPressed: _createBackup,
                    ),
                  ),
                if (auth.can(Mod.system, Act.upload)) ...[
                  const SizedBox(width: 10),
                  Expanded(
                    child: XButton(
                      label: 'Tải lên .sql.gz',
                      icon: LucideIcons.upload,
                      outlined: true,
                      onPressed: _busy ? null : () => _uploadBackup(remainingR2Bytes: r2RemBytes),
                    ),
                  ),
                ],
              ]),
              XSection(
                title: 'Cloudflare R2 · $maxCloud bản mới nhất (${cloudBackups.length}/$maxCloud)',
                boxed: cloudBackups.isNotEmpty,
                child: cloudBackups.isEmpty
                    ? const XEmpty(
                        icon: LucideIcons.cloud,
                        title: 'Chưa có bản sao lưu trên Cloudflare R2',
                        message: '5 bản sao lưu mới nhất sẽ tự động lưu mã hóa lên R2 (ẩn bản trùng trên VPS).',
                      )
                    : InfoList([for (final b in cloudBackups) buildBackupRow(b, isCloud: true)]),
              ),
              XSection(
                title: 'VPS cục bộ · $maxVps bản cận kề #${maxCloud + 1}–#$maxTotal (${vpsBackups.length}/$maxVps)',
                boxed: vpsBackups.isNotEmpty,
                child: vpsBackups.isEmpty
                    ? const XEmpty(
                        icon: LucideIcons.hardDrive,
                        title: 'Chưa có bản sao lưu tầng VPS (#6–#15)',
                        message: 'Bản sao lưu từ hạng #6 đến #15 sẽ hiển thị tại đây; bản cũ hơn #15 tự động xoá.',
                      )
                    : InfoList([for (final b in vpsBackups) buildBackupRow(b, isCloud: false)]),
              ),
            ]),
          );
        },
      ),
    );
  }
}
