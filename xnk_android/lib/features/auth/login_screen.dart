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
    final topPad = MediaQuery.paddingOf(context).top;
    final bottomPad = MediaQuery.paddingOf(context).bottom;

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(statusBarColor: Colors.transparent),
      child: Scaffold(
        backgroundColor: c.canvas,
        body: SingleChildScrollView(
          physics: const ClampingScrollPhysics(),
          padding: EdgeInsets.only(bottom: bottomPad + 24),
          child: Stack(
            clipBehavior: Clip.none,
            children: [
              // Curved brand / photo header banner
              AppHeaderBackdrop(
                height: topPad + 244,
                borderRadius: const BorderRadius.vertical(bottom: Radius.circular(32)),
              ),

              Padding(
                padding: EdgeInsets.fromLTRB(20, topPad + 22, 20, 0),
                child: XConstrainedBody(
                  maxWidth: 460,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      // Brand Identity Header
                      Row(children: [
                        Container(
                          width: 46,
                          height: 46,
                          decoration: BoxDecoration(
                            color: Colors.white.withValues(alpha: 0.18),
                            borderRadius: BorderRadius.circular(15),
                            border: Border.all(color: Colors.white.withValues(alpha: 0.30), width: 1.2),
                          ),
                          child: const Icon(LucideIcons.ship, color: Colors.white, size: 23),
                        ),
                        const SizedBox(width: 12),
                        Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(
                            'IMEX N',
                            style: context.tt.titleLarge?.copyWith(color: Colors.white, letterSpacing: 1.1),
                          ),
                          Text(
                            'Quản trị Xuất Nhập Khẩu Sợi',
                            style: context.tt.bodySmall?.copyWith(color: Colors.white.withValues(alpha: 0.80)),
                          ),
                        ]),
                      ]),
                      const SizedBox(height: 22),
                      Text(
                        'Chào mừng trở lại',
                        style: context.tt.headlineSmall?.copyWith(color: Colors.white, fontSize: 25),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        'Theo dõi lô hàng, chứng từ, ETA và thanh toán đồng bộ mọi lúc.',
                        style: context.tt.bodyMedium?.copyWith(color: Colors.white.withValues(alpha: 0.82)),
                      ),
                      const SizedBox(height: 22),

                      // Floating Elevated Login Card
                      Container(
                        padding: const EdgeInsets.fromLTRB(20, 24, 20, 22),
                        decoration: BoxDecoration(
                          color: c.surface,
                          borderRadius: BorderRadius.circular(26),
                          border: Border.all(color: c.border.withValues(alpha: 0.7), width: 0.8),
                          boxShadow: [
                            BoxShadow(
                              color: c.primaryDark.withValues(alpha: context.isDark ? 0.24 : 0.11),
                              blurRadius: 24,
                              offset: const Offset(0, 10),
                            ),
                          ],
                        ),
                        child: AutofillGroup(
                          child: Form(
                            key: _form,
                            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                              Text('Đăng nhập hệ thống', style: context.tt.titleLarge),
                              const SizedBox(height: 4),
                              Text(
                                'Nhập tài khoản được cấp trên IMEX N.',
                                style: context.tt.bodySmall?.copyWith(color: c.muted),
                              ),
                              const SizedBox(height: 20),
                              if (auth.error != null) ...[
                                XBanner(tone: Tone.danger, title: 'Không đăng nhập được', message: auth.error!),
                                const SizedBox(height: 16),
                              ],
                              XTextField(
                                controller: _user,
                                label: 'Tên đăng nhập',
                                hint: 'Nhập tên đăng nhập…',
                                prefixIcon: LucideIcons.user,
                                autofillHints: const [AutofillHints.username],
                                validator: V.required('Tên đăng nhập'),
                              ),
                              XTextField(
                                controller: _pass,
                                label: 'Mật khẩu',
                                hint: 'Nhập mật khẩu…',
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
                              const SizedBox(height: 2),
                              _CheckRow(
                                value: _consent,
                                error: _consentError,
                                onChanged: (v) => setState(() {
                                  _consent = v;
                                  if (v) _consentError = false;
                                }),
                                child: Text.rich(
                                  TextSpan(style: context.tt.bodySmall?.copyWith(color: c.textSub, fontSize: 13), children: [
                                    const TextSpan(text: 'Tôi đồng ý với '),
                                    WidgetSpan(
                                      alignment: PlaceholderAlignment.baseline,
                                      baseline: TextBaseline.alphabetic,
                                      child: GestureDetector(
                                        onTap: () => _showPolicy(context),
                                        child: Text(
                                          'chính sách bảo vệ dữ liệu cá nhân',
                                          style: TextStyle(
                                            fontSize: 13,
                                            color: c.primary,
                                            fontWeight: FontWeight.w700,
                                            decoration: TextDecoration.underline,
                                            decorationColor: c.primary,
                                          ),
                                        ),
                                      ),
                                    ),
                                    const TextSpan(text: ' (Luật 91/2025/QH15).'),
                                  ]),
                                ),
                              ),
                              if (_consentError)
                                Padding(
                                  padding: const EdgeInsets.only(left: 36, top: 4),
                                  child: Text(
                                    'Cần đồng ý chính sách để tiếp tục',
                                    style: context.tt.bodySmall?.copyWith(color: c.danger, fontSize: 12),
                                  ),
                                ),
                              const SizedBox(height: 22),

                              // Primary Gradient CTA Button
                              PressScale(
                                onTap: auth.loading ? null : _submit,
                                child: Container(
                                  height: 52,
                                  alignment: Alignment.center,
                                  decoration: BoxDecoration(
                                    gradient: LinearGradient(
                                      begin: Alignment.topLeft,
                                      end: Alignment.bottomRight,
                                      colors: c.primaryGradient,
                                    ),
                                    borderRadius: BorderRadius.circular(16),
                                    boxShadow: [
                                      BoxShadow(
                                        color: c.primary.withValues(alpha: 0.34),
                                        blurRadius: 16,
                                        offset: const Offset(0, 6),
                                      ),
                                    ],
                                  ),
                                  child: auth.loading
                                      ? SizedBox(
                                          width: 22,
                                          height: 22,
                                          child: CircularProgressIndicator(strokeWidth: 2.4, color: c.onPrimary),
                                        )
                                      : Row(mainAxisSize: MainAxisSize.min, children: [
                                          Icon(LucideIcons.logIn, size: 18, color: c.onPrimary),
                                          const SizedBox(width: 9),
                                          Text(
                                            'Đăng nhập',
                                            style: TextStyle(
                                              fontSize: 15.5,
                                              fontWeight: FontWeight.w700,
                                              color: c.onPrimary,
                                            ),
                                          ),
                                        ]),
                                ),
                              ),
                            ]),
                          ),
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }

  void _showPolicy(BuildContext context) {
    showXSheet<void>(
      context,
      title: 'Chính sách bảo vệ dữ liệu cá nhân',
      builder: (ctx) => const _PolicyBody(),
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
    final c = context.c;
    return InkWell(
      borderRadius: BorderRadius.circular(10),
      onTap: () {
        HapticFeedback.selectionClick();
        onChanged(!value);
      },
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 6),
        child: Row(crossAxisAlignment: CrossAxisAlignment.center, children: [
          AnimatedContainer(
            duration: const Duration(milliseconds: 160),
            width: 22,
            height: 22,
            decoration: BoxDecoration(
              color: value ? c.primary : Colors.transparent,
              borderRadius: BorderRadius.circular(7),
              border: Border.all(
                color: error ? c.danger : (value ? c.primary : c.borderStrong),
                width: 1.7,
              ),
            ),
            child: value ? Icon(LucideIcons.check, size: 14, color: c.onPrimary) : null,
          ),
          const SizedBox(width: 11),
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
  late final Future<dynamic> _policyFuture;

  @override
  void initState() {
    super.initState();
    _policyFuture = ref.read(apiClientProvider).get('/api/privacy/policy');
  }

  @override
  Widget build(BuildContext context) {
    final c = context.c;
    return FutureBuilder<dynamic>(
      future: _policyFuture,
      builder: (ctx, snap) {
        if (snap.connectionState == ConnectionState.waiting) {
          return const Padding(padding: EdgeInsets.all(32), child: Center(child: CircularProgressIndicator()));
        }
        final m = snap.data is Map ? Map<String, dynamic>.from(snap.data as Map) : const {};
        final title = safeStr(m['title'], 'Chính sách bảo vệ dữ liệu cá nhân');
        final ver = safeStr(m['version']);
        final body = safeStr(
          m['content'],
          'Hệ thống IMEX N thu thập và xử lý dữ liệu tài khoản, hồ sơ chứng từ và nhật ký thao tác phục vụ quản trị xuất nhập khẩu theo Luật Bảo vệ dữ liệu cá nhân 91/2025/QH15. '
          'Bạn có quyền xem, xuất dữ liệu cá nhân và quản lý đồng ý trong mục Tài khoản → Quyền riêng tư.',
        );
        return SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(20, 14, 20, 24),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            if (ver.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(bottom: 10),
                child: StatusChip('Phiên bản $ver', tone: Tone.primary, dense: true),
              ),
            Text(title, style: ctx.tt.titleMedium),
            const SizedBox(height: 10),
            Text(body, style: ctx.tt.bodyMedium?.copyWith(color: c.textSub, height: 1.58)),
          ]),
        );
      },
    );
  }
}
