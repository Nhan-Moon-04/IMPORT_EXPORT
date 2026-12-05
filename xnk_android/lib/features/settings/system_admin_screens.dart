import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:open_filex/open_filex.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../../core/widgets/common_widgets.dart';
import '../auth/auth_provider.dart';
import '../shipments/shipment_detail_screen.dart';

// ─── 1. Account Profile & Change Password ─────────────────────────────────────
class AccountProfileScreen extends ConsumerStatefulWidget {
  const AccountProfileScreen({super.key});

  @override
  ConsumerState<AccountProfileScreen> createState() => _AccountProfileScreenState();
}

class _AccountProfileScreenState extends ConsumerState<AccountProfileScreen> {
  late final TextEditingController _nameCtrl;
  late final TextEditingController _emailCtrl;
  late final TextEditingController _phoneCtrl;
  late final TextEditingController _deptCtrl;
  late final TextEditingController _posCtrl;
  final _curPwdCtrl = TextEditingController();
  final _newPwdCtrl = TextEditingController();
  bool _savingProfile = false;
  bool _savingPwd = false;

  @override
  void initState() {
    super.initState();
    final u = ref.read(authProvider).user ?? {};
    _nameCtrl = TextEditingController(text: safeStr(u['fullName']));
    _emailCtrl = TextEditingController(text: safeStr(u['email']));
    _phoneCtrl = TextEditingController(text: safeStr(u['phone']));
    _deptCtrl = TextEditingController(text: safeStr(u['department']));
    _posCtrl = TextEditingController(text: safeStr(u['position']));
  }

  @override
  void dispose() {
    _nameCtrl.dispose();
    _emailCtrl.dispose();
    _phoneCtrl.dispose();
    _deptCtrl.dispose();
    _posCtrl.dispose();
    _curPwdCtrl.dispose();
    _newPwdCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Hồ sơ & Đổi mật khẩu')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          XnkCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Thông tin cá nhân',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                const SizedBox(height: 12),
                TextField(controller: _nameCtrl, decoration: const InputDecoration(labelText: 'Họ và tên *')),
                const SizedBox(height: 10),
                TextField(controller: _emailCtrl, decoration: const InputDecoration(labelText: 'Email *')),
                const SizedBox(height: 10),
                TextField(controller: _phoneCtrl, decoration: const InputDecoration(labelText: 'Số điện thoại')),
                const SizedBox(height: 10),
                Row(
                  children: [
                    Expanded(
                      child: TextField(controller: _deptCtrl, decoration: const InputDecoration(labelText: 'Phòng ban')),
                    ),
                    const SizedBox(width: 10),
                    Expanded(
                      child: TextField(controller: _posCtrl, decoration: const InputDecoration(labelText: 'Chức vụ')),
                    ),
                  ],
                ),
                const SizedBox(height: 14),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: _savingProfile
                        ? null
                        : () async {
                            setState(() => _savingProfile = true);
                            try {
                              await ref.read(apiClientProvider).put('/api/auth/profile', data: {
                                'fullName': _nameCtrl.text.trim(),
                                'email': _emailCtrl.text.trim(),
                                'phone': _phoneCtrl.text.trim(),
                                'department': _deptCtrl.text.trim(),
                                'position': _posCtrl.text.trim(),
                              });
                              await ref.read(authProvider.notifier).refreshProfile();
                              if (context.mounted) {
                                showXnkSnack(context, 'Đã cập nhật hồ sơ cá nhân', isSuccess: true);
                              }
                            } catch (e) {
                              if (context.mounted) showXnkSnack(context, e.toString(), isError: true);
                            } finally {
                              if (mounted) setState(() => _savingProfile = false);
                            }
                          },
                    child: const Text('Lưu thông tin cá nhân'),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 14),
          XnkCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text('Đổi mật khẩu',
                    style: TextStyle(fontSize: 15, fontWeight: FontWeight.w700)),
                const SizedBox(height: 12),
                TextField(
                  controller: _curPwdCtrl,
                  obscureText: true,
                  decoration: const InputDecoration(labelText: 'Mật khẩu hiện tại *'),
                ),
                const SizedBox(height: 10),
                TextField(
                  controller: _newPwdCtrl,
                  obscureText: true,
                  decoration: const InputDecoration(labelText: 'Mật khẩu mới (tối thiểu 6 ký tự) *'),
                ),
                const SizedBox(height: 14),
                SizedBox(
                  width: double.infinity,
                  child: OutlinedButton(
                    onPressed: _savingPwd
                        ? null
                        : () async {
                            if (_newPwdCtrl.text.length < 6) {
                              showXnkSnack(context, 'Mật khẩu mới tối thiểu 6 ký tự', isError: true);
                              return;
                            }
                            setState(() => _savingPwd = true);
                            try {
                              await ref.read(apiClientProvider).post('/api/auth/change-password', data: {
                                'currentPassword': _curPwdCtrl.text,
                                'newPassword': _newPwdCtrl.text,
                              });
                              _curPwdCtrl.clear();
                              _newPwdCtrl.clear();
                              if (context.mounted) {
                                showXnkSnack(context, 'Đã đổi mật khẩu thành công', isSuccess: true);
                              }
                            } catch (e) {
                              if (context.mounted) showXnkSnack(context, e.toString(), isError: true);
                            } finally {
                              if (mounted) setState(() => _savingPwd = false);
                            }
                          },
                    child: const Text('Cập nhật mật khẩu'),
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

// ─── 2. System Settings ───────────────────────────────────────────────────────
class SystemSettingsScreen extends ConsumerStatefulWidget {
  const SystemSettingsScreen({super.key});

  @override
  ConsumerState<SystemSettingsScreen> createState() => _SystemSettingsScreenState();
}

class _SystemSettingsScreenState extends ConsumerState<SystemSettingsScreen> {
  bool _loading = true;
  bool _saving = false;
  final _companyCtrl = TextEditingController();
  final _taxCtrl = TextEditingController();
  final _addrCtrl = TextEditingController();
  final _phoneCtrl = TextEditingController();
  final _emailCtrl = TextEditingController();
  final _customsCtrl = TextEditingController();
  final _incotermCtrl = TextEditingController();
  final _etaDaysCtrl = TextEditingController();
  bool _autoBackup = true;

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void dispose() {
    _companyCtrl.dispose();
    _taxCtrl.dispose();
    _addrCtrl.dispose();
    _phoneCtrl.dispose();
    _emailCtrl.dispose();
    _customsCtrl.dispose();
    _incotermCtrl.dispose();
    _etaDaysCtrl.dispose();
    super.dispose();
  }

  Future<void> _load() async {
    try {
      final res = await ref.read(apiClientProvider).get('/api/system/settings');
      final d = extractMap(res);
      if (!mounted) return;
      _companyCtrl.text = safeStr(d['companyName']);
      _taxCtrl.text = safeStr(d['taxCode']);
      _addrCtrl.text = safeStr(d['address']);
      _phoneCtrl.text = safeStr(d['phone']);
      _emailCtrl.text = safeStr(d['email']);
      _customsCtrl.text = safeStr(d['defaultCustoms'], '02IK');
      _incotermCtrl.text = safeStr(d['defaultIncoterm'], 'CIF');
      _etaDaysCtrl.text = safeInt(d['notifyEtaDays'], 3).toString();
      _autoBackup = d['autoBackup'] == true;
      setState(() => _loading = false);
    } catch (e) {
      if (mounted) {
        showXnkSnack(context, e.toString(), isError: true);
        setState(() => _loading = false);
      }
    }
  }

  Future<void> _save() async {
    setState(() => _saving = true);
    try {
      await ref.read(apiClientProvider).put('/api/system/settings', data: {
        'companyName': _companyCtrl.text.trim(),
        'taxCode': _taxCtrl.text.trim(),
        'address': _addrCtrl.text.trim(),
        'phone': _phoneCtrl.text.trim(),
        'email': _emailCtrl.text.trim(),
        'currency': 'USD',
        'defaultCustoms': _customsCtrl.text.trim(),
        'defaultIncoterm': _incotermCtrl.text.trim(),
        'notifyEtaDays': safeInt(_etaDaysCtrl.text, 3),
        'autoBackup': _autoBackup,
        'backupRetentionDays': 30,
      });
      if (mounted) showXnkSnack(context, 'Đã lưu cấu hình hệ thống', isSuccess: true);
    } catch (e) {
      if (mounted) showXnkSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('Cấu hình hệ thống'),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: FilledButton(
              onPressed: (_loading || _saving) ? null : _save,
              child: const Text('Lưu'),
            ),
          ),
        ],
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : ListView(
              padding: const EdgeInsets.all(14),
              children: [
                XnkCard(
                  child: Column(
                    children: [
                      TextField(controller: _companyCtrl, decoration: const InputDecoration(labelText: 'Tên doanh nghiệp')),
                      const SizedBox(height: 10),
                      TextField(controller: _taxCtrl, decoration: const InputDecoration(labelText: 'Mã số thuế')),
                      const SizedBox(height: 10),
                      TextField(controller: _addrCtrl, maxLines: 2, decoration: const InputDecoration(labelText: 'Địa chỉ')),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(child: TextField(controller: _phoneCtrl, decoration: const InputDecoration(labelText: 'Điện thoại'))),
                          const SizedBox(width: 10),
                          Expanded(child: TextField(controller: _emailCtrl, decoration: const InputDecoration(labelText: 'Email'))),
                        ],
                      ),
                      const SizedBox(height: 10),
                      Row(
                        children: [
                          Expanded(child: TextField(controller: _customsCtrl, decoration: const InputDecoration(labelText: 'Chi cục HQ mặc định'))),
                          const SizedBox(width: 10),
                          Expanded(child: TextField(controller: _incotermCtrl, decoration: const InputDecoration(labelText: 'Incoterm mặc định'))),
                        ],
                      ),
                      const SizedBox(height: 10),
                      TextField(
                        controller: _etaDaysCtrl,
                        keyboardType: TextInputType.number,
                        decoration: const InputDecoration(labelText: 'Cảnh báo trước ETA (số ngày)'),
                      ),
                      SwitchListTile.adaptive(
                        contentPadding: EdgeInsets.zero,
                        title: const Text('Tự động sao lưu CSDL PostgreSQL', style: TextStyle(fontSize: 13.5)),
                        value: _autoBackup,
                        onChanged: (v) => setState(() => _autoBackup = v),
                      ),
                    ],
                  ),
                ),
              ],
            ),
    );
  }
}

// ─── 3. Users & Roles ─────────────────────────────────────────────────────────
class UsersRolesScreen extends ConsumerStatefulWidget {
  const UsersRolesScreen({super.key});

  @override
  ConsumerState<UsersRolesScreen> createState() => _UsersRolesScreenState();
}

class _UsersRolesScreenState extends ConsumerState<UsersRolesScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _users = [];
  List<Map<String, dynamic>> _roles = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = ref.read(apiClientProvider);
      final res = await Future.wait([
        api.get('/api/system/users'),
        api.get('/api/system/roles'),
      ]);
      if (!mounted) return;
      setState(() {
        _users = extractList(res[0]);
        _roles = extractList(res[1]);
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

  Future<void> _openCreateUser() async {
    final userCtrl = TextEditingController();
    final passCtrl = TextEditingController();
    final nameCtrl = TextEditingController();
    final emailCtrl = TextEditingController();
    String? roleId = _roles.isNotEmpty ? safeStr(_roles.first['id']) : null;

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
                const Text('Tạo tài khoản nhân sự mới',
                    style: TextStyle(fontSize: 16.5, fontWeight: FontWeight.w700)),
                const SizedBox(height: 12),
                TextField(controller: userCtrl, decoration: const InputDecoration(labelText: 'Tên đăng nhập *')),
                const SizedBox(height: 10),
                TextField(controller: passCtrl, obscureText: true, decoration: const InputDecoration(labelText: 'Mật khẩu (>= 6 ký tự) *')),
                const SizedBox(height: 10),
                TextField(controller: nameCtrl, decoration: const InputDecoration(labelText: 'Họ và tên *')),
                const SizedBox(height: 10),
                TextField(controller: emailCtrl, decoration: const InputDecoration(labelText: 'Email *')),
                const SizedBox(height: 10),
                DropdownButtonFormField<String>(
                  initialValue: roleId,
                  decoration: const InputDecoration(labelText: 'Vai trò'),
                  items: _roles
                      .map((r) => DropdownMenuItem(
                            value: safeStr(r['id']),
                            child: Text(safeStr(r['name'])),
                          ))
                      .toList(),
                  onChanged: (v) => setModal(() => roleId = v),
                ),
                const SizedBox(height: 16),
                SizedBox(
                  width: double.infinity,
                  child: FilledButton(
                    onPressed: () async {
                      try {
                        await ref.read(apiClientProvider).post('/api/system/users', data: {
                          'username': userCtrl.text.trim(),
                          'password': passCtrl.text,
                          'fullName': nameCtrl.text.trim(),
                          'email': emailCtrl.text.trim(),
                          'roleId': roleId,
                          'isActive': true,
                        });
                        if (ctx.mounted) Navigator.pop(ctx);
                        if (mounted) {
                          showXnkSnack(context, 'Đã tạo người dùng mới', isSuccess: true);
                          _load();
                        }
                      } catch (e) {
                        if (mounted) showXnkSnack(context, e.toString(), isError: true);
                      }
                    },
                    child: const Text('Tạo tài khoản'),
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
    return Scaffold(
      appBar: AppBar(title: const Text('Người dùng & Phân quyền')),
      floatingActionButton: CompactFab(
        onPressed: _openCreateUser,
        icon: Icons.person_add_outlined,
        label: 'Thêm nhân sự',
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorRetryView(message: _error!, onRetry: _load)
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(14, 12, 14, 88),
                    children: [
                      Text('Tài khoản hệ thống (${_users.length})',
                          style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 8),
                      ..._users.map((u) {
                        final active = u['isActive'] == true;
                        return XnkCard(
                          margin: const EdgeInsets.only(bottom: 10),
                          child: Row(
                            children: [
                              CircleAvatar(
                                backgroundColor: AppColors.primarySoft(context),
                                child: Text(
                                  safeStr(u['fullName'], 'U')[0].toUpperCase(),
                                  style: TextStyle(
                                      fontWeight: FontWeight.w700,
                                      color: AppColors.primary(context)),
                                ),
                              ),
                              const SizedBox(width: 10),
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(safeStr(u['fullName']),
                                        style: const TextStyle(
                                            fontSize: 13.5, fontWeight: FontWeight.w700)),
                                    Text(
                                      '@${safeStr(u['username'])} · ${safeStr(u['roleName'])}',
                                      style: TextStyle(
                                          fontSize: 12, color: AppColors.muted(context)),
                                    ),
                                  ],
                                ),
                              ),
                              StatusPill(
                                label: active ? 'Hoạt động' : 'Đã khóa',
                                color: active ? AppColors.emerald : AppColors.crimson,
                                dot: true,
                              ),
                              Switch(
                                value: active,
                                onChanged: (_) async {
                                  try {
                                    await ref
                                        .read(apiClientProvider)
                                        .patch('/api/system/users/${u['id']}/toggle-active');
                                    _load();
                                  } catch (e) {
                                    if (context.mounted) {
                                      showXnkSnack(context, e.toString(), isError: true);
                                    }
                                  }
                                },
                              ),
                            ],
                          ),
                        );
                      }),
                      const SizedBox(height: 12),
                      Text('Vai trò phân quyền (${_roles.length})',
                          style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 8),
                      ..._roles.map((r) => XnkCard(
                            margin: const EdgeInsets.only(bottom: 8),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(safeStr(r['name']),
                                          style: const TextStyle(
                                              fontSize: 13.5, fontWeight: FontWeight.w700)),
                                      if (safeStr(r['description']).isNotEmpty)
                                        Text(safeStr(r['description']),
                                            style: TextStyle(
                                                fontSize: 12, color: AppColors.muted(context))),
                                    ],
                                  ),
                                ),
                                MonoTag('${safeInt(r['userCount'])} user'),
                              ],
                            ),
                          )),
                    ],
                  ),
                ),
    );
  }
}

// ─── 4. Audit Logs ────────────────────────────────────────────────────────────
class AuditLogsScreen extends ConsumerStatefulWidget {
  const AuditLogsScreen({super.key});

  @override
  ConsumerState<AuditLogsScreen> createState() => _AuditLogsScreenState();
}

class _AuditLogsScreenState extends ConsumerState<AuditLogsScreen> {
  bool _loading = true;
  String? _error;
  List<Map<String, dynamic>> _logs = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(apiClientProvider).get('/api/system/audit-logs', query: {'pageSize': 100});
      if (!mounted) return;
      setState(() {
        _logs = extractList(res);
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
    return Scaffold(
      appBar: AppBar(title: const Text('Nhật ký thao tác (Audit Log)')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorRetryView(message: _error!, onRetry: _load)
              : RefreshIndicator(
                  onRefresh: _load,
                  child: _logs.isEmpty
                      ? const EmptyPlaceholder(
                          icon: Icons.shield_outlined, title: 'Chưa có nhật ký hoạt động')
                      : ListView.builder(
                          padding: const EdgeInsets.all(14),
                          itemCount: _logs.length,
                          itemBuilder: (_, i) {
                            final l = _logs[i];
                            return XnkCard(
                              margin: const EdgeInsets.only(bottom: 8),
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
                                            MonoTag(safeStr(l['action'])),
                                            Text(
                                              safeStr(l['userName'], 'system'),
                                              style: const TextStyle(
                                                fontSize: 12.5,
                                                fontWeight: FontWeight.w700,
                                              ),
                                            ),
                                          ],
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Text(
                                        fmtDateTime(l['timestamp']),
                                        style: AppTheme.mono(
                                          size: 11,
                                          color: AppColors.muted(context),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 5),
                                  Text(
                                    safeStr(l['description'],
                                        '${safeStr(l['module'])} · ${safeStr(l['entityType'])}'),
                                    style: const TextStyle(fontSize: 12.5),
                                  ),
                                ],
                              ),
                            );
                          },
                        ),
                ),
    );
  }
}

// ─── 5. PostgreSQL Backup & Restore ───────────────────────────────────────────
class BackupScreen extends ConsumerStatefulWidget {
  const BackupScreen({super.key});

  @override
  ConsumerState<BackupScreen> createState() => _BackupScreenState();
}

class _BackupScreenState extends ConsumerState<BackupScreen> {
  bool _loading = true;
  bool _creating = false;
  String? _error;
  Map<String, dynamic> _data = {};

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final res = await ref.read(apiClientProvider).get('/api/system/backups');
      if (!mounted) return;
      setState(() {
        _data = extractMap(res);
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

  Future<void> _createBackup() async {
    setState(() => _creating = true);
    try {
      await ref.read(apiClientProvider).post('/api/system/backups');
      if (mounted) {
        showXnkSnack(context, 'Đã tạo bản sao lưu PostgreSQL mới', isSuccess: true);
        _load();
      }
    } catch (e) {
      if (mounted) showXnkSnack(context, e.toString(), isError: true);
    } finally {
      if (mounted) setState(() => _creating = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final backups = ((_data['backups'] as List?) ?? [])
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();

    return Scaffold(
      appBar: AppBar(title: const Text('Sao lưu PostgreSQL')),
      floatingActionButton: CompactFab(
        onPressed: _creating ? null : _createBackup,
        icon: Icons.backup_outlined,
        label: _creating ? 'Đang sao lưu...' : 'Tạo bản sao lưu',
      ),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _error != null
              ? ErrorRetryView(message: _error!, onRetry: _load)
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView(
                    padding: const EdgeInsets.fromLTRB(14, 12, 14, 88),
                    children: [
                      XnkCard(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                const Text('Sức khỏe CSDL',
                                    style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
                                const Spacer(),
                                StatusPill(
                                  label: _data['connected'] == true ? 'Đã kết nối' : 'Mất kết nối',
                                  color: _data['connected'] == true
                                      ? AppColors.emerald
                                      : AppColors.crimson,
                                  dot: true,
                                ),
                              ],
                            ),
                            const Divider(),
                            KeyValueRow(label: 'Engine', value: safeStr(_data['databaseEngine'], 'PostgreSQL')),
                            KeyValueRow(label: 'Database', value: safeStr(_data['databaseName']), mono: true),
                            KeyValueRow(label: 'Dung lượng', value: safeStr(_data['databaseSizeFormatted']), mono: true),
                            KeyValueRow(label: 'Tổng bản ghi', value: '${safeInt(_data['totalRecords'])}', mono: true),
                          ],
                        ),
                      ),
                      const SizedBox(height: 14),
                      Text('Các bản sao lưu (${backups.length})',
                          style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700)),
                      const SizedBox(height: 8),
                      ...backups.map((b) => XnkCard(
                            margin: const EdgeInsets.only(bottom: 8),
                            child: Row(
                              children: [
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(safeStr(b['fileName']),
                                          style: AppTheme.mono(size: 12, weight: FontWeight.w700)),
                                      Text(
                                        '${safeStr(b['sizeFormatted'])} · ${fmtDateTime(b['createdAt'])}',
                                        style: TextStyle(
                                            fontSize: 11.5, color: AppColors.muted(context)),
                                      ),
                                    ],
                                  ),
                                ),
                                IconButton(
                                  icon: const Icon(Icons.download_rounded, size: 20),
                                  onPressed: () async {
                                    try {
                                      final f = await ref.read(apiClientProvider).downloadFile(
                                        '/api/system/backups/${b['fileName']}/download',
                                        suggestedFileName: safeStr(b['fileName'], 'backup.sql'),
                                      );
                                      await OpenFilex.open(f.path);
                                    } catch (e) {
                                      if (context.mounted) showXnkSnack(context, e.toString(), isError: true);
                                    }
                                  },
                                ),
                              ],
                            ),
                          )),
                    ],
                  ),
                ),
    );
  }
}

// ─── 6. Notifications Center ──────────────────────────────────────────────────
class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  bool _loading = true;
  List<Map<String, dynamic>> _alerts = [];

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final res = await ref.read(apiClientProvider).get('/api/shipments', query: {'pageSize': 200});
      final ships = extractList(res);
      final alerts = ships.where((s) {
        final done = isShipmentCompleted(s['status']);
        final canc = isShipmentCancelled(s['status']);
        return !done && !canc;
      }).toList();
      if (mounted) {
        setState(() {
          _alerts = alerts;
          _loading = false;
        });
      }
    } catch (_) {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Thông báo & Nhắc việc ETA')),
      body: _loading
          ? const Center(child: CircularProgressIndicator())
          : _alerts.isEmpty
              ? const EmptyPlaceholder(
                  icon: Icons.notifications_none_rounded,
                  title: 'Không có cảnh báo mới',
                  subtitle: 'Tất cả lô hàng hiện đã được xử lý và chốt sổ.',
                )
              : RefreshIndicator(
                  onRefresh: _load,
                  child: ListView.builder(
                    padding: const EdgeInsets.all(14),
                    itemCount: _alerts.length,
                    itemBuilder: (_, i) {
                      final s = _alerts[i];
                      final eta = getEtaStatus(s);
                      final st = shipmentStatusMeta(s['status']);
                      return XnkCard(
                        margin: const EdgeInsets.only(bottom: 10),
                        accentStripColor: eta?.urgent == true ? AppColors.crimson : AppColors.amber,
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
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Expanded(
                                  child: Wrap(
                                    spacing: 6,
                                    runSpacing: 4,
                                    crossAxisAlignment: WrapCrossAlignment.center,
                                    children: [
                                      MonoTag(safeStr(s['shipmentCode'])),
                                      if (eta != null)
                                        StatusPill(label: eta.label, color: eta.color),
                                    ],
                                  ),
                                ),
                                const SizedBox(width: 8),
                                StatusPill(label: st.label, color: st.color, dot: true),
                              ],
                            ),
                            const SizedBox(height: 6),
                            Text(
                              'Lô hàng đang mở — ${safeStr(s['supplierName'], safeStr(s['customerName'], '—'))}',
                              style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600),
                            ),
                            Text(
                              'ETA: ${fmtDate(s['expectedDate'])} · Trị giá: ${fmtMoney(s['totalValue'], safeStr(s['currency'], 'USD'))}',
                              style: TextStyle(fontSize: 12, color: AppColors.muted(context)),
                            ),
                          ],
                        ),
                      );
                    },
                  ),
                ),
    );
  }
}
