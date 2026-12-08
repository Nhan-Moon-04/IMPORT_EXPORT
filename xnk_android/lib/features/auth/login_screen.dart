import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/network/api_client.dart';
import '../../core/widgets/ui.dart';
import 'auth_provider.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _form = GlobalKey<FormState>();
  final _user = TextEditingController();
  final _pass = TextEditingController();
  bool _obscure = true;
  bool _remember = true;
  bool _consent = false;
  bool _consentError = false;

  @override
  void initState() {
    super.initState();
    ref.read(authProvider.notifier).getSavedUsername().then((u) {
      if (mounted && u.isNotEmpty) setState(() => _user.text = u);
    });
  }

  @override
  void dispose() {
    _user.dispose();
    _pass.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    final ok = _form.currentState?.validate() ?? false;
    setState(() => _consentError = !_consent);
    if (!ok || !_consent) return;
    FocusScope.of(context).unfocus();
    await ref.read(authProvider.notifier).login(_user.text, _pass.text, remember: _remember);
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    final auth = ref.watch(authProvider);

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(statusBarColor: Colors.transparent),
      child: Scaffold(
      backgroundColor: c.ink,
      body: SafeArea(
        bottom: false,
        child: LayoutBuilder(
          builder: (ctx, box) => SingleChildScrollView(
            child: ConstrainedBox(
              constraints: BoxConstraints(minHeight: box.maxHeight),
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                const _Hero(),
                Container(
                  constraints: BoxConstraints(minHeight: box.maxHeight * 0.62),
                  decoration: BoxDecoration(
                    color: c.surface,
                    borderRadius: const BorderRadius.vertical(top: Radius.circular(24)),
                  ),
                  padding: EdgeInsets.fromLTRB(24, 28, 24, 24 + MediaQuery.of(context).padding.bottom),
                  child: Center(
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(maxWidth: 440),
                      child: AutofillGroup(
                        child: Form(
                          key: _form,
                          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                            Text('Đăng nhập', style: context.tt.headlineSmall),
                            const SizedBox(height: 4),
                            Text('Dùng tài khoản được cấp trên hệ thống IMEX N.',
                                style: context.tt.bodyMedium?.copyWith(color: c.muted)),
                            const SizedBox(height: 24),
                            if (auth.error != null) ...[
                              XBanner(tone: Tone.danger, title: 'Không đăng nhập được', message: auth.error!),
                              const SizedBox(height: 16),
                            ],
                            XTextField(
                              controller: _user,
                              label: 'Tên đăng nhập',
                              prefixIcon: LucideIcons.user,
                              autofillHints: const [AutofillHints.username],
                              validator: V.required('Tên đăng nhập'),
                            ),
                            XTextField(
                              controller: _pass,
                              label: 'Mật khẩu',
                              prefixIcon: LucideIcons.lock,
                              obscureText: _obscure,
                              autofillHints: const [AutofillHints.password],
                              textInputAction: TextInputAction.done,
                              validator: V.required('Mật khẩu'),
                              suffix: IconButton(
                                tooltip: _obscure ? 'Hiện mật khẩu' : 'Ẩn mật khẩu',
                                icon: Icon(_obscure ? LucideIcons.eye : LucideIcons.eyeOff, size: 18),
                                onPressed: () => setState(() => _obscure = !_obscure),
                              ),
                            ),
                            _CheckRow(
                              value: _remember,
                              onChanged: (v) => setState(() => _remember = v),
                              child: Text('Ghi nhớ tên đăng nhập', style: context.tt.bodyMedium),
                            ),
                            _CheckRow(
                              value: _consent,
                              error: _consentError,
                              onChanged: (v) => setState(() {
                                _consent = v;
                                if (v) _consentError = false;
                              }),
                              child: Text.rich(
                                TextSpan(style: context.tt.bodyMedium, children: [
                                  const TextSpan(text: 'Tôi đồng ý với '),
                                  WidgetSpan(
                                    alignment: PlaceholderAlignment.baseline,
                                    baseline: TextBaseline.alphabetic,
                                    child: GestureDetector(
                                      onTap: () => _showPolicy(context),
                                      child: Text('chính sách bảo vệ dữ liệu cá nhân',
                                          style: context.tt.bodyMedium?.copyWith(
                                              color: c.primary,
                                              fontWeight: FontWeight.w600,
                                              decoration: TextDecoration.underline,
                                              decorationColor: c.primary)),
                                    ),
                                  ),
                                  const TextSpan(text: ' (Luật 91/2025/QH15).'),
                                ]),
                              ),
                            ),
                            if (_consentError)
                              Padding(
                                padding: const EdgeInsets.only(left: 48, top: 2),
                                child: Text('Cần đồng ý chính sách để tiếp tục',
                                    style: context.tt.bodySmall?.copyWith(color: c.danger)),
                              ),
                            const SizedBox(height: 20),
                            XButton(
                              label: 'Đăng nhập',
                              icon: LucideIcons.logIn,
                              loading: auth.loading,
                              onPressed: _submit,
                            ),
                          ]),
                        ),
                      ),
                    ),
                  ),
                ),
              ]),
            ),
          ),
        ),
      ),
    ));
  }

  void _showPolicy(BuildContext context) {
    showXSheet<void>(
      context,
      title: 'Chính sách bảo vệ dữ liệu cá nhân',
      builder: (ctx) => const _PolicyBody(),
    );
  }
}

class _Hero extends StatelessWidget {
  const _Hero();

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(24, 36, 24, 28),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.1),
              borderRadius: BorderRadius.circular(10),
              border: Border.all(color: Colors.white.withValues(alpha: 0.18)),
            ),
            child: const Icon(LucideIcons.ship, color: Colors.white, size: 22),
          ),
          const SizedBox(width: 12),
          Text('IMEX N',
              style: context.tt.titleLarge?.copyWith(color: Colors.white, letterSpacing: 1.5)),
        ]),
        const SizedBox(height: 28),
        Text('Mọi lô hàng sợi,\nmột hải trình rõ ràng.',
            style: context.tt.headlineSmall?.copyWith(color: Colors.white, height: 1.3)),
        const SizedBox(height: 8),
        Text('Theo dõi chứng từ, ETA, hải quan và thanh toán ngay trên điện thoại.',
            style: context.tt.bodyMedium?.copyWith(color: Colors.white.withValues(alpha: 0.72))),
        const SizedBox(height: 24),
        // Echo of the voyage track: Đài Loan / Trung Quốc → Việt Nam.
        ExcludeSemantics(
          child: Row(children: [
            Text('TW · CN', style: AppTheme.mono(size: 11.5, color: Colors.white70)),
            const SizedBox(width: 10),
            Expanded(
              child: Row(children: [
                for (var i = 0; i < 6; i++) ...[
                  Container(
                    width: i == 2 ? 12 : 6.5,
                    height: i == 2 ? 12 : 6.5,
                    decoration: BoxDecoration(
                      shape: BoxShape.circle,
                      color: i <= 2 ? XColors.dark.primary : Colors.transparent,
                      border: Border.all(color: i <= 2 ? XColors.dark.primary : Colors.white38, width: 1.5),
                    ),
                  ),
                  if (i < 5)
                    Expanded(child: Container(height: 2, color: i < 2 ? XColors.dark.primary : Colors.white24)),
                ],
              ]),
            ),
            const SizedBox(width: 10),
            Text('VN', style: AppTheme.mono(size: 11.5, color: Colors.white70)),
          ]),
        ),
      ]),
    );
  }
}

class _CheckRow extends StatelessWidget {
  final bool value;
  final ValueChanged<bool> onChanged;
  final Widget child;
  final bool error;

  const _CheckRow({required this.value, required this.onChanged, required this.child, this.error = false});

  @override
  Widget build(BuildContext context) {
    return InkWell(
      borderRadius: BorderRadius.circular(8),
      onTap: () => onChanged(!value),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 2),
        child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
          Checkbox(
            value: value,
            onChanged: (v) => onChanged(v ?? false),
            side: BorderSide(color: error ? context.c.danger : context.c.borderStrong, width: 1.5),
          ),
          const SizedBox(width: 4),
          Expanded(child: child),
        ]),
      ),
    );
  }
}

class _PolicyBody extends ConsumerStatefulWidget {
  const _PolicyBody();

  @override
  ConsumerState<_PolicyBody> createState() => _PolicyBodyState();
}

class _PolicyBodyState extends ConsumerState<_PolicyBody> {
  late final Future<Map<String, dynamic>> _future = ref
      .read(apiClientProvider)
      .get('/api/auth/legal-info')
      .then(extractMap)
      .catchError((_) => <String, dynamic>{});

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return FutureBuilder<Map<String, dynamic>>(
      future: _future,
      builder: (ctx, snap) {
        final d = snap.data ?? const {};
        final items = <(String, String)>[
          ('Dữ liệu thu thập', 'Họ tên, tên đăng nhập, email, số điện thoại, phòng ban và nhật ký thao tác trên hệ thống.'),
          ('Mục đích', 'Xác thực, phân quyền và lưu vết nghiệp vụ xuất nhập khẩu nội bộ.'),
          ('Lưu trữ', 'Dữ liệu lưu trên máy chủ của công ty; token đăng nhập được mã hoá trên thiết bị.'),
          ('Quyền của bạn', 'Xem, xuất, yêu cầu chỉnh sửa, hạn chế xử lý hoặc xoá dữ liệu tại mục Thêm › Quyền riêng tư.'),
          ('Sự cố', 'Thông báo sự cố dữ liệu trong vòng ${safeStr(d['incidentNotificationMaxHours'], '72')} giờ theo quy định.'),
        ];
        return ListView(
          shrinkWrap: true,
          padding: const EdgeInsets.fromLTRB(20, 16, 20, 32),
          children: [
            if (d.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(bottom: 16),
                child: Text(
                  '${safeStr(d['controllerNameVi'], safeStr(d['controllerName']))}\n'
                  'Phiên bản ${safeStr(d['policyVersion'], 'PDP-91/2025-v1.0')} · ${safeStr(d['lawReference'], 'Luật 91/2025/QH15')}',
                  style: context.tt.bodySmall?.copyWith(color: c.muted),
                ),
              ),
            for (final it in items) ...[
              Text(it.$1, style: context.tt.titleSmall),
              const SizedBox(height: 4),
              Text(it.$2, style: context.tt.bodyMedium?.copyWith(color: c.textSub)),
              const SizedBox(height: 14),
            ],
          ],
        );
      },
    );
  }
}
