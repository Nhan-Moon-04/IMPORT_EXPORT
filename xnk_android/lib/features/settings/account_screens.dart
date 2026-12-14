import 'dart:convert';
import 'dart:io';
import 'dart:math';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:path_provider/path_provider.dart';
import 'package:share_plus/share_plus.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import '../auth/auth_provider.dart';
import '../notifications/alerts_provider.dart';

// ═════════════════════════ 1. Profile + Permissions + Activity ═════════════════════════

class ProfileScreen extends ConsumerStatefulWidget {
  const ProfileScreen({super.key});

  @override
  ConsumerState<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends ConsumerState<ProfileScreen> {
  final _form = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _email = TextEditingController();
  final _phone = TextEditingController();
  final _dept = TextEditingController();
  final _pos = TextEditingController();
  bool _saving = false;
  bool _initDone = false;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    _phone.dispose();
    _dept.dispose();
    _pos.dispose();
    super.dispose();
  }

  void _fill(Map<String, dynamic> u) {
    if (_initDone) return;
    _initDone = true;
    _name.text = safeStr(u['fullName']);
    _email.text = safeStr(u['email']);
    _phone.text = safeStr(u['phone']);
    _dept.text = safeStr(u['department']);
    _pos.text = safeStr(u['position']);
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _saving = true);
    try {
      await ref.read(apiClientProvider).put('/api/auth/profile', data: {
        'fullName': _name.text.trim(),
        'email': _email.text.trim(),
        'phone': strOrNull(_phone.text),
        'department': strOrNull(_dept.text),
        'position': strOrNull(_pos.text),
      });
      await ref.read(authProvider.notifier).refreshProfile();
      if (mounted) {
        setState(() => _saving = false);
        showSnack(context, 'Đã cập nhật hồ sơ cá nhân');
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

    return Scaffold(
      appBar: AppBar(title: const Text('Hồ sơ cá nhân')),
      body: AsyncView<({Map<String, dynamic> me, List<Map<String, dynamic>> logs})>(
        load: (f) async {
          final me = extractMap(await api.get('/api/auth/me', forceRefresh: f));
          List<Map<String, dynamic>> logs = [];
          if (auth.can(Mod.system)) {
            try {
              final p = await api.getPage('/api/system/audit-logs',
                  page: 1, pageSize: 12, query: {'search': safeStr(me['username'])}, forceRefresh: f);
              logs = p.items;
            } catch (_) {}
          }
          return (me: me, logs: logs);
        },
        builder: (ctx, data, reload) {
          _fill(data.me);
          final c = ctx.c;
          final perms = listOf(data.me['permissions']);
          return RefreshIndicator(
            onRefresh: reload,
            child: Form(
              key: _form,
              child: ListView(padding: Sp.page, children: [
                XCard(
                  child: Row(children: [
                    XAvatar(auth.initials, size: 52),
                    const SizedBox(width: 14),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(safeStr(data.me['fullName'], auth.fullName), style: ctx.tt.titleMedium),
                        Text('@${safeStr(data.me['username'], auth.username)} · ${auth.roleLabel}',
                            style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
                        if (parseDate(data.me['lastLoginAt']) != null)
                          Text('Đăng nhập gần nhất: ${fmtDateTime(data.me['lastLoginAt'])}',
                              style: ctx.tt.bodySmall?.copyWith(color: c.muted)),
                      ]),
                    ),
                  ]),
                ),
                const SizedBox(height: 16),
                const FormGroupTitle('Thông tin cá nhân'),
                XTextField(controller: _name, label: 'Họ và tên', required: true),
                XTextField(controller: _email, label: 'Email', required: true, keyboardType: TextInputType.emailAddress, validator: V.email),
                XTextField(controller: _phone, label: 'Số điện thoại', keyboardType: TextInputType.phone),
                Row(children: [
                  Expanded(child: XTextField(controller: _dept, label: 'Phòng ban')),
                  const SizedBox(width: 12),
                  Expanded(child: XTextField(controller: _pos, label: 'Chức vụ')),
                ]),
                XButton(label: 'Lưu thay đổi', icon: LucideIcons.check, loading: _saving, onPressed: _save),
                if (perms.isNotEmpty)
                  XSection(
                    title: 'Quyền hạn của tài khoản (${perms.length} phân hệ)',
                    child: InfoList([
                      for (final p in perms)
                        XListRow(
                          title: safeStr(p['name'], safeStr(p['module'])),
                          subtitle: [
                            if (p['canView'] == true) 'Xem',
                            if (p['canCreate'] == true) 'Tạo',
                            if (p['canEdit'] == true) 'Sửa',
                            if (p['canDelete'] == true) 'Xoá',
                            if (p['canUpload'] == true) 'Tải lên',
                            if (p['canDownload'] == true) 'Tải về',
                            if (p['canExport'] == true) 'Xuất',
                          ].join(' · '),
                          trailing: StatusChip(p['canView'] == true ? 'Mở' : 'Khoá',
                              tone: p['canView'] == true ? Tone.export : Tone.neutral, dense: true),
                        ),
                    ]),
                  ),
                if (data.logs.isNotEmpty)
                  XSection(
                    title: 'Hoạt động gần đây',
                    child: InfoList([
                      for (final l in data.logs)
                        XListRow(
                          title: safeStr(l['description'], '${safeStr(l['action'])} ${safeStr(l['entityType'])}'),
                          subtitle: '${fmtDateTime(l['timestamp'])} · ${safeStr(l['module'])}',
                        ),
                    ]),
                  ),
              ]),
            ),
          );
        },
      ),
    );
  }
}

// ═════════════════════════ 2. Change Password ═════════════════════════

class ChangePasswordScreen extends ConsumerStatefulWidget {
  const ChangePasswordScreen({super.key});

  @override
  ConsumerState<ChangePasswordScreen> createState() => _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends ConsumerState<ChangePasswordScreen> {
  final _form = GlobalKey<FormState>();
  final _cur = TextEditingController();
  final _next = TextEditingController();
  final _confirm = TextEditingController();
  bool _hideCur = true;
  bool _hideNext = true;
  bool _saving = false;

  @override
  void dispose() {
    _cur.dispose();
    _next.dispose();
    _confirm.dispose();
    super.dispose();
  }

  void _generateStrong() {
    const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789@#\$%';
    final rnd = Random.secure();
    final pass = List.generate(12, (_) => chars[rnd.nextInt(chars.length)]).join();
    setState(() {
      _next.text = pass;
      _confirm.text = pass;
      _hideNext = false;
    });
  }

  Future<void> _submit() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _saving = true);
    try {
      await ref.read(apiClientProvider).post('/api/auth/change-password', data: {
        'currentPassword': _cur.text,
        'newPassword': _next.text,
      });
      if (!mounted) return;
      showSnack(context, 'Đã đổi mật khẩu thành công');
      Navigator.pop(context);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Đổi mật khẩu')),
      body: Form(
        key: _form,
        child: ListView(padding: Sp.page, children: [
          XTextField(
            controller: _cur,
            label: 'Mật khẩu hiện tại',
            required: true,
            obscureText: _hideCur,
            suffix: IconButton(
              tooltip: _hideCur ? 'Hiện mật khẩu' : 'Ẩn mật khẩu',
              icon: Icon(_hideCur ? LucideIcons.eye : LucideIcons.eyeOff, size: 18),
              onPressed: () => setState(() => _hideCur = !_hideCur),
            ),
          ),
          XTextField(
            controller: _next,
            label: 'Mật khẩu mới',
            required: true,
            obscureText: _hideNext,
            helper: 'Tối thiểu 6 ký tự, khác mật khẩu cũ',
            validator: (v) {
              if ((v ?? '').length < 6) return 'Mật khẩu tối thiểu 6 ký tự';
              if (v == _cur.text) return 'Mật khẩu mới phải khác mật khẩu hiện tại';
              return null;
            },
            suffix: IconButton(
              tooltip: _hideNext ? 'Hiện mật khẩu' : 'Ẩn mật khẩu',
              icon: Icon(_hideNext ? LucideIcons.eye : LucideIcons.eyeOff, size: 18),
              onPressed: () => setState(() => _hideNext = !_hideNext),
            ),
          ),
          XTextField(
            controller: _confirm,
            label: 'Nhập lại mật khẩu mới',
            required: true,
            obscureText: _hideNext,
            validator: (v) => v != _next.text ? 'Mật khẩu xác nhận không khớp' : null,
          ),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: _generateStrong,
              icon: const Icon(LucideIcons.keyRound, size: 16),
              label: const Text('Tạo mật khẩu mạnh'),
            ),
          ),
        ]),
      ),
      bottomNavigationBar: XBottomBar(children: [
        XButton(label: 'Đổi mật khẩu', icon: LucideIcons.check, loading: _saving, onPressed: _submit),
      ]),
    );
  }
}

// ═════════════════════════ 3. Privacy & Personal Data (Law 91/2025) ═════════════════════════

class PrivacyScreen extends ConsumerStatefulWidget {
  const PrivacyScreen({super.key});

  @override
  ConsumerState<PrivacyScreen> createState() => _PrivacyScreenState();
}

class _PrivacyScreenState extends ConsumerState<PrivacyScreen> {
  int _key = 0;

  Future<void> _exportJson(Map<String, dynamic> myData) async {
    try {
      final dir = await getTemporaryDirectory();
      final file = File('${dir.path}${Platform.pathSeparator}imex_my_privacy_data.json');
      await file.writeAsString(const JsonEncoder.withIndent('  ').convert(myData));
      await Share.shareXFiles([XFile(file.path)], text: 'Dữ liệu cá nhân IMEX N');
    } catch (e) {
      if (mounted) showSnack(context, e.toString(), error: true);
    }
  }

  Future<void> _openRequestSheet() async {
    final ok = await showXSheet<bool>(
      context,
      title: 'Gửi yêu cầu quyền dữ liệu',
      builder: (_) => const _PrivacyRequestSheet(),
    );
    if (ok == true && mounted) setState(() => _key++);
  }

  @override
  Widget build(BuildContext context) {
    final api = ref.read(apiClientProvider);
    return Scaffold(
      appBar: AppBar(title: const Text('Quyền riêng tư')),
      body: AsyncView<({Map<String, dynamic> legal, Map<String, dynamic> mine})>(
        key: ValueKey(_key),
        load: (f) async {
          final r = await Future.wait([
            api.get('/api/auth/legal-info', forceRefresh: f).then(extractMap).catchError((_) => <String, dynamic>{}),
            api.get('/api/auth/my-privacy-data', forceRefresh: f).then(extractMap),
          ]);
          return (legal: r[0], mine: r[1]);
        },
        builder: (ctx, d, reload) {
          final consents = listOf(d.mine['consentRecords']);
          final requests = listOf(d.mine['rightsRequests']);
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView(padding: Sp.page, children: [
              if (d.legal.isNotEmpty)
                XSection(
                  title: 'Đơn vị kiểm soát dữ liệu',
                  padding: EdgeInsets.zero,
                  child: InfoList([
                    InfoRow('Đơn vị', safeStr(d.legal['controllerNameVi'], safeStr(d.legal['controllerName']))),
                    InfoRow('Căn cứ pháp lý', safeStr(d.legal['lawReference'], 'Luật 91/2025/QH15')),
                    InfoRow('Phiên bản', safeStr(d.legal['policyVersion'])),
                    if (safeStr(d.legal['dpoDepartment']).isNotEmpty) InfoRow('Bộ phận phụ trách', safeStr(d.legal['dpoDepartment'])),
                    if (safeStr(d.legal['email']).isNotEmpty) InfoRow('Email liên hệ', safeStr(d.legal['email'])),
                  ]),
                ),
              const SizedBox(height: 16),
              Row(children: [
                Expanded(
                  child: XButton(
                    label: 'Xuất dữ liệu (JSON)',
                    icon: LucideIcons.download,
                    outlined: true,
                    onPressed: () => _exportJson(d.mine),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(
                  child: XButton(
                    label: 'Gửi yêu cầu',
                    icon: LucideIcons.send,
                    onPressed: _openRequestSheet,
                  ),
                ),
              ]),
              XSection(
                title: 'Lịch sử đồng ý (${consents.length})',
                boxed: consents.isNotEmpty,
                child: consents.isEmpty
                    ? const XEmpty(icon: LucideIcons.shieldCheck, title: 'Chưa có bản ghi đồng ý')
                    : InfoList([
                        for (final r in consents)
                          XListRow(
                            title: safeStr(r['description'], 'Đồng ý xử lý dữ liệu'),
                            subtitle: '${fmtDateTime(r['timestampUtc'])}${safeStr(r['ipAddress']).isEmpty ? '' : ' · IP ${safeStr(r['ipAddress'])}'}',
                          ),
                      ]),
              ),
              XSection(
                title: 'Yêu cầu đã gửi (${requests.length})',
                boxed: requests.isNotEmpty,
                child: requests.isEmpty
                    ? const XEmpty(icon: LucideIcons.inbox, title: 'Chưa gửi yêu cầu nào')
                    : InfoList([
                        for (final r in requests)
                          XListRow(
                            title: safeStr(r['description'], 'Yêu cầu quyền dữ liệu'),
                            subtitle: fmtDateTime(r['timestampUtc']),
                          ),
                      ]),
              ),
            ]),
          );
        },
      ),
    );
  }
}

class _PrivacyRequestSheet extends ConsumerStatefulWidget {
  const _PrivacyRequestSheet();

  @override
  ConsumerState<_PrivacyRequestSheet> createState() => _PrivacyRequestSheetState();
}

class _PrivacyRequestSheetState extends ConsumerState<_PrivacyRequestSheet> {
  final _form = GlobalKey<FormState>();
  final _reason = TextEditingController();
  String _type = 'RECTIFY_DATA';
  bool _saving = false;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    setState(() => _saving = true);
    try {
      final res = await ref.read(apiClientProvider).post('/api/auth/privacy-request', data: {
        'requestType': _type,
        'reason': _reason.text.trim(),
      });
      final receipt = safeStr(extractMap(res)['receiptCode']);
      if (!mounted) return;
      showSnack(context, receipt.isEmpty ? 'Đã gửi yêu cầu' : 'Đã tiếp nhận (mã $receipt)');
      Navigator.pop(context, true);
    } catch (e) {
      if (!mounted) return;
      setState(() => _saving = false);
      showSnack(context, e.toString(), error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Form(
      key: _form,
      child: ListView(shrinkWrap: true, padding: const EdgeInsets.fromLTRB(20, 12, 20, 24), children: [
        XDropdown<String>(
          label: 'Loại yêu cầu',
          value: _type,
          items: const [
            ('RECTIFY_DATA', 'Yêu cầu chỉnh sửa dữ liệu'),
            ('RESTRICT_PROCESSING', 'Hạn chế xử lý dữ liệu'),
            ('WITHDRAW_CONSENT', 'Rút lại sự đồng ý'),
            ('DELETE_DATA', 'Yêu cầu xoá dữ liệu'),
            ('COMPLAINT', 'Khiếu nại'),
          ],
          onChanged: (v) => setState(() => _type = v ?? 'RECTIFY_DATA'),
        ),
        XTextField(
          controller: _reason,
          label: 'Nội dung chi tiết',
          required: true,
          maxLines: 4,
          validator: V.minLen(5, 'Nội dung'),
        ),
        XButton(label: 'Gửi yêu cầu', icon: LucideIcons.send, loading: _saving, onPressed: _submit),
      ]),
    );
  }
}

// ═════════════════════════ 4. Active Announcements ═════════════════════════

class AnnouncementsScreen extends ConsumerWidget {
  const AnnouncementsScreen({super.key});

  Tone _tone(String sev) => switch (sev.toLowerCase()) {
        'urgent' => Tone.danger,
        'warning' || 'maintenance' => Tone.warn,
        _ => Tone.primary,
      };

  void _showDetailSheet(BuildContext context, Map<String, dynamic> a, bool isRead, VoidCallback onMarkRead) {
    final c = context.c;
    final title = safeStr(a['title'], 'Thông báo hệ thống');
    final message = safeStr(a['message']);
    final created = fmtDateTime(a['createdAt']);
    final isPinned = a['isPinned'] == true;
    showModalBottomSheet<void>(
      context: context,
      showDragHandle: true,
      backgroundColor: c.surface,
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
      ),
      builder: (sCtx) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(20, 4, 20, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(
                    child: Text(title, style: sCtx.tt.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
                  ),
                  if (isPinned)
                    Container(
                      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
                      decoration: BoxDecoration(color: c.primarySoft, borderRadius: BorderRadius.circular(99)),
                      child: Text('Ghim', style: sCtx.tt.labelSmall?.copyWith(color: c.primary, fontWeight: FontWeight.w700)),
                    ),
                ],
              ),
              if (created.isNotEmpty) ...[
                const SizedBox(height: 4),
                Text(created, style: sCtx.tt.bodySmall?.copyWith(color: c.muted)),
              ],
              const SizedBox(height: 14),
              Text(message, style: sCtx.tt.bodyMedium?.copyWith(height: 1.5)),
              const SizedBox(height: 18),
              Row(
                children: [
                  if (!isRead && !isPinned)
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: () {
                          onMarkRead();
                          Navigator.pop(sCtx);
                        },
                        icon: const Icon(LucideIcons.check, size: 16),
                        label: const Text('Đã đọc & Ẩn'),
                      ),
                    ),
                  if (!isRead && !isPinned) const SizedBox(width: 10),
                  Expanded(
                    child: FilledButton(
                      onPressed: () => Navigator.pop(sCtx),
                      child: const Text('Đóng'),
                    ),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final api = ref.read(apiClientProvider);
    final readIds = ref.watch(readAnnouncementsProvider);
    final c = context.c;
    List<Map<String, dynamic>> latestList = const [];

    return Scaffold(
      appBar: AppBar(
        title: const Text('Thông báo hệ thống'),
        actions: [
          TextButton.icon(
            onPressed: () {
              final ids = latestList
                  .where((a) => a['isPinned'] != true)
                  .map((a) => safeStr(a['id']))
                  .where((id) => id.isNotEmpty)
                  .toList();
              if (ids.isEmpty) return;
              ref.read(readAnnouncementsProvider.notifier).markAllRead(ids);
              showSnack(context, 'Đã đánh dấu tất cả thông báo là đã đọc');
            },
            icon: const Icon(LucideIcons.checkCheck, size: 16),
            label: const Text('Đọc hết'),
          ),
        ],
      ),
      body: AsyncView<List<Map<String, dynamic>>>(
        load: (f) async => extractList(await api.get('/api/admin/announcements/active', forceRefresh: f)),
        builder: (ctx, list, reload) {
          latestList = list;
          if (list.isEmpty) {
            return const XEmpty(icon: LucideIcons.megaphone, title: 'Không có thông báo mới');
          }
          // Show unread announcements first, then read ones below
          final sorted = [...list]..sort((a, b) {
              final ra = readIds.contains(safeStr(a['id'])) ? 1 : 0;
              final rb = readIds.contains(safeStr(b['id'])) ? 1 : 0;
              return ra.compareTo(rb);
            });
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView.separated(
              padding: Sp.page,
              itemCount: sorted.length,
              separatorBuilder: (_, _) => const SizedBox(height: 10),
              itemBuilder: (ctx, i) {
                final a = sorted[i];
                final id = safeStr(a['id']);
                final isPinned = a['isPinned'] == true;
                final isRead = !isPinned && id.isNotEmpty && readIds.contains(id);
                final t = isRead ? Tone.neutral : _tone(safeStr(a['severity']));
                return Opacity(
                  opacity: isRead ? 0.62 : 1.0,
                  child: PressScale(
                    onTap: () {
                      if (!isPinned && id.isNotEmpty) {
                        ref.read(readAnnouncementsProvider.notifier).markRead(id);
                      }
                      _showDetailSheet(ctx, a, isRead, () {
                        if (id.isNotEmpty) {
                          ref.read(readAnnouncementsProvider.notifier).markRead(id);
                        }
                      });
                    },
                    child: XBanner(
                      tone: t,
                      title: safeStr(a['title'], 'Thông báo'),
                      message: '${safeStr(a['message'])}\n${fmtDateTime(a['createdAt'])}',
                      action: isRead
                          ? Text(
                              'Đã đọc',
                              style: ctx.tt.labelSmall?.copyWith(color: c.muted, fontWeight: FontWeight.w600),
                            )
                          : (!isPinned && id.isNotEmpty)
                              ? IconButton(
                                  tooltip: 'Đánh dấu đã đọc',
                                  visualDensity: VisualDensity.compact,
                                  icon: Icon(LucideIcons.check, size: 17, color: c.primary),
                                  onPressed: () {
                                    ref.read(readAnnouncementsProvider.notifier).markRead(id);
                                  },
                                )
                              : null,
                    ),
                  ),
                );
              },
            ),
          );
        },
      ),
    );
  }
}
