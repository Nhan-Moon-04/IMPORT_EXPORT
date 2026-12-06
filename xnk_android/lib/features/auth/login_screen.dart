import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import '../../core/config/server_config.dart';
import '../../core/theme/app_theme.dart';
import '../../core/widgets/common_widgets.dart';
import 'auth_provider.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _userCtrl = TextEditingController();
  final _passCtrl = TextEditingController();
  bool _obscure = true;
  bool _consentAccepted = false; // Luật 91/2025/QH15 Đ.9.4(d): Không tích sẵn
  bool _remember = false; // Luật 91/2025/QH15 Đ.9.4(a),(b): Tách biệt & không tích sẵn
  bool _consentError = false;

  @override
  void initState() {
    super.initState();
    Future.microtask(() async {
      final saved = await ref.read(authProvider.notifier).getSavedUsername();
      if (saved.isNotEmpty && mounted) {
        _userCtrl.text = saved;
      }
    });
  }

  @override
  void dispose() {
    _userCtrl.dispose();
    _passCtrl.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_formKey.currentState!.validate()) return;
    if (!_consentAccepted) {
      setState(() => _consentError = true);
      HapticFeedback.mediumImpact();
      return;
    }
    setState(() => _consentError = false);
    HapticFeedback.lightImpact();
    FocusScope.of(context).unfocus();
    await ref.read(authProvider.notifier).login(
          _userCtrl.text,
          _passCtrl.text,
          remember: _remember,
          consentAccepted: true,
        );
  }

  void _showLegalPolicySheet() {
    showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      backgroundColor: AppColors.surface(context),
      shape: const RoundedRectangleBorder(
        borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
      ),
      builder: (ctx) => DraggableScrollableSheet(
        expand: false,
        initialChildSize: 0.82,
        maxChildSize: 0.94,
        minChildSize: 0.5,
        builder: (_, ctrl) => Column(
          children: [
            const SizedBox(height: 10),
            Container(
              width: 40,
              height: 4,
              decoration: BoxDecoration(
                color: AppColors.border(ctx),
                borderRadius: BorderRadius.circular(99),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(18, 12, 12, 10),
              child: Row(
                children: [
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(
                          'LUẬT SỐ 91/2025/QH15 · NĐ 356/2025/NĐ-CP',
                          style: TextStyle(
                            fontSize: 10.5,
                            fontWeight: FontWeight.w700,
                            color: AppColors.primary(ctx),
                          ),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          'Chính Sách Bảo Vệ Dữ Liệu Cá Nhân',
                          style: TextStyle(
                            fontSize: 15.5,
                            fontWeight: FontWeight.w700,
                            color: AppColors.text(ctx),
                          ),
                        ),
                      ],
                    ),
                  ),
                  IconButton(
                    onPressed: () => Navigator.pop(ctx),
                    icon: const Icon(LucideIcons.x, size: 19),
                  ),
                ],
              ),
            ),
            Divider(height: 1, color: AppColors.border(ctx)),
            Expanded(
              child: ListView(
                controller: ctrl,
                padding: const EdgeInsets.fromLTRB(18, 14, 18, 24),
                children: const [
                  _PolicyItem(
                    '1. Căn cứ pháp lý',
                    'Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 (QH khóa XV thông qua ngày 26/06/2025, hiệu lực 01/01/2026) và Nghị định 356/2025/NĐ-CP (hiệu lực 01/01/2026, thay thế NĐ 13/2023/NĐ-CP).',
                  ),
                  _PolicyItem(
                    '2. Dữ liệu thu thập & Lưu trữ (Đ.11)',
                    'Chỉ xử lý tài khoản, họ tên, email, SĐT công vụ, vai trò phân quyền, IP truy cập và Nhật ký Audit Log. Không tích hợp cookie quảng cáo hay SDK theo dõi bên thứ ba.',
                  ),
                  _PolicyItem(
                    '3. Nguyên tắc Đồng ý hợp lệ (Đ.9.4)',
                    'Đồng ý riêng cho từng mục đích; không kèm điều kiện ép buộc; không tích sẵn checkbox; sự im lặng hoặc không phản hồi không được coi là sự đồng ý. Biên nhận điện tử lưu tại PostgreSQL AuditLog.',
                  ),
                  _PolicyItem(
                    '4. Quyền của Chủ thể dữ liệu (Đ.4, 10, 13, 14)',
                    'Quyền được biết, đồng ý/từ chối, rút lại sự đồng ý, xem & tải bản sao dữ liệu JSON, chỉnh sửa hồ sơ, yêu cầu xóa/hủy/hạn chế xử lý và khiếu nại qua Bộ phận BVDLCN (DPO).',
                  ),
                  _PolicyItem(
                    '5. Bảo mật & Thông báo sự cố ≤ 72 giờ (Đ.12, 23)',
                    'Mật khẩu băm BCrypt, xác thực JWT, vận hành PostgreSQL nội bộ. Khi có sự cố lộ/mất dữ liệu, cam kết thông báo Cục A05 (Bộ Công an) và chủ thể trong không quá 72 giờ.',
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final auth = ref.watch(authProvider);
    final serverUrl = ref.watch(serverConfigProvider);
    final isLocal = serverUrl.contains('127.0.0.1') ||
        serverUrl.contains('10.0.2.2') ||
        serverUrl.contains('192.168.') ||
        serverUrl.contains('localhost');
    final shortHost = serverUrl
        .replaceFirst('http://', '')
        .replaceFirst('https://', '');

    return Scaffold(
      backgroundColor: AppColors.canvas(context),
      body: LayoutBuilder(
        builder: (context, constraints) => SingleChildScrollView(
          child: ConstrainedBox(
            constraints: BoxConstraints(minHeight: constraints.maxHeight),
            child: Column(
              children: [
                // Architectural Deep Maritime Navy Hero Band
                Container(
                  width: double.infinity,
                  decoration: const BoxDecoration(
                    color: AppColors.navy,
                    borderRadius: BorderRadius.vertical(
                      bottom: Radius.circular(26),
                    ),
                  ),
                  child: Stack(
                    children: [
                      Positioned.fill(
                        child: ClipRRect(
                          borderRadius: const BorderRadius.vertical(
                            bottom: Radius.circular(26),
                          ),
                          child: CustomPaint(painter: _LoginGridPainter()),
                        ),
                      ),
                      SafeArea(
                        bottom: false,
                        child: Padding(
                          padding: const EdgeInsets.fromLTRB(20, 12, 20, 56),
                          child: Column(
                            children: [
                              // Top Row: Environment Server Switcher
                              Row(
                                mainAxisAlignment: MainAxisAlignment.end,
                                children: [
                                  Material(
                                    color: Colors.white.withValues(alpha: 0.09),
                                    borderRadius: BorderRadius.circular(999),
                                    child: InkWell(
                                      borderRadius: BorderRadius.circular(999),
                                      onTap: () =>
                                          showServerConfigSheet(context, ref),
                                      child: Container(
                                        padding: const EdgeInsets.symmetric(
                                            horizontal: 11, vertical: 6.5),
                                        decoration: BoxDecoration(
                                          borderRadius:
                                              BorderRadius.circular(999),
                                          border: Border.all(
                                            color: Colors.white
                                                .withValues(alpha: 0.16),
                                            width: 0.8,
                                          ),
                                        ),
                                        child: Row(
                                          mainAxisSize: MainAxisSize.min,
                                          children: [
                                            Container(
                                              width: 7,
                                              height: 7,
                                              decoration: BoxDecoration(
                                                color: isLocal
                                                    ? AppColors.darkTeal
                                                    : AppColors.darkOcean,
                                                shape: BoxShape.circle,
                                              ),
                                            ),
                                            const SizedBox(width: 6),
                                            Text(
                                              isLocal
                                                  ? 'Local Server'
                                                  : 'VPS Cloud',
                                              style: const TextStyle(
                                                fontSize: 11.8,
                                                fontWeight: FontWeight.w600,
                                                color: Colors.white,
                                              ),
                                            ),
                                            const SizedBox(width: 5),
                                            const Icon(
                                              LucideIcons.slidersHorizontal,
                                              size: 12.5,
                                              color: Color(0xFF93B3D6),
                                            ),
                                          ],
                                        ),
                                      ),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: 22),
                              const XnkBrandMark(size: 54, darkSurface: true)
                                  .animate()
                                  .fadeIn(duration: 260.ms)
                                  .scale(
                                    begin: const Offset(0.92, 0.92),
                                    end: const Offset(1, 1),
                                    curve: Curves.easeOutCubic,
                                  ),
                              const SizedBox(height: 14),
                              Text(
                                'IMEX N',
                                style: AppTheme.display(
                                  size: 27,
                                  weight: FontWeight.w800,
                                  color: Colors.white,
                                  letterSpacing: 0.4,
                                ),
                              ),
                              const SizedBox(height: 5),
                              Text(
                                'Hệ thống điều hành Xuất Nhập Khẩu Sợi',
                                textAlign: TextAlign.center,
                                style: TextStyle(
                                  fontSize: 13,
                                  fontWeight: FontWeight.w500,
                                  color: const Color(0xFF9EC0E2),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                ),

                // Overlapping Precision Form Card
                Transform.translate(
                  offset: const Offset(0, -32),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    child: XnkCard(
                      radius: 16,
                      padding: const EdgeInsets.fromLTRB(20, 20, 20, 22),
                      child: Form(
                        key: _formKey,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Row(
                              children: [
                                Container(
                                  width: 28,
                                  height: 28,
                                  decoration: BoxDecoration(
                                    color: AppColors.primarySoft(context),
                                    borderRadius: BorderRadius.circular(8),
                                  ),
                                  child: Icon(
                                    LucideIcons.shield,
                                    size: 15,
                                    color: AppColors.primary(context),
                                  ),
                                ),
                                const SizedBox(width: 9),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      'Đăng nhập tài khoản',
                                      style: AppTheme.display(
                                        size: 15.5,
                                        weight: FontWeight.w700,
                                        color: AppColors.text(context),
                                      ),
                                    ),
                                    Text(
                                      'Kết nối bảo mật JWT tới máy chủ doanh nghiệp',
                                      style: TextStyle(
                                        fontSize: 11.5,
                                        color: AppColors.muted(context),
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ),
                            const SizedBox(height: 16),
                            Divider(height: 1, color: AppColors.border(context)),
                            const SizedBox(height: 16),
                            if (auth.error != null) ...[
                              Container(
                                width: double.infinity,
                                padding: const EdgeInsets.all(11),
                                margin: const EdgeInsets.only(bottom: 14),
                                decoration: BoxDecoration(
                                  color: AppColors.crimsonBg(context),
                                  borderRadius: BorderRadius.circular(10),
                                  border: Border.all(
                                    color: AppColors.danger(context)
                                        .withValues(alpha: 0.3),
                                  ),
                                ),
                                child: Row(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Icon(
                                      LucideIcons.circleAlert,
                                      size: 16,
                                      color: AppColors.danger(context),
                                    ),
                                    const SizedBox(width: 8),
                                    Expanded(
                                      child: Text(
                                        auth.error!,
                                        style: TextStyle(
                                          fontSize: 12.4,
                                          fontWeight: FontWeight.w600,
                                          color: AppColors.danger(context),
                                          height: 1.4,
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            ],
                            const XnkFieldLabel('Tên đăng nhập', required: true),
                            TextFormField(
                              controller: _userCtrl,
                              textInputAction: TextInputAction.next,
                              decoration: const InputDecoration(
                                hintText: 'Nhập tên đăng nhập (VD: admin)',
                                prefixIcon: Icon(LucideIcons.user, size: 17),
                              ),
                              validator: (v) =>
                                  (v == null || v.trim().isEmpty)
                                      ? 'Vui lòng nhập tên đăng nhập'
                                      : null,
                            ),
                            const SizedBox(height: 14),
                            const XnkFieldLabel('Mật khẩu', required: true),
                            TextFormField(
                              controller: _passCtrl,
                              obscureText: _obscure,
                              textInputAction: TextInputAction.done,
                              onFieldSubmitted: (_) => _submit(),
                              decoration: InputDecoration(
                                hintText: 'Nhập mật khẩu',
                                prefixIcon:
                                    const Icon(LucideIcons.keyRound, size: 17),
                                suffixIcon: IconButton(
                                  onPressed: () =>
                                      setState(() => _obscure = !_obscure),
                                  icon: Icon(
                                    _obscure
                                        ? LucideIcons.eye
                                        : LucideIcons.eyeOff,
                                    size: 17,
                                  ),
                                ),
                              ),
                              validator: (v) => (v == null || v.isEmpty)
                                  ? 'Vui lòng nhập mật khẩu'
                                  : null,
                            ),
                            const SizedBox(height: 12),
                            Container(
                              padding: const EdgeInsets.all(11),
                              decoration: BoxDecoration(
                                color: _consentError
                                    ? AppColors.crimsonBg(context)
                                    : AppColors.canvas(context),
                                borderRadius: BorderRadius.circular(11),
                                border: Border.all(
                                  color: _consentError
                                      ? AppColors.danger(context)
                                      : AppColors.border(context),
                                ),
                              ),
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(
                                    'XÁC NHẬN THEO LUẬT BVDLCN 91/2025/QH15 (ĐIỀU 9)',
                                    style: TextStyle(
                                      fontSize: 10,
                                      fontWeight: FontWeight.w700,
                                      color: AppColors.primary(context),
                                      letterSpacing: 0.3,
                                    ),
                                  ),
                                  const SizedBox(height: 8),
                                  Row(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      SizedBox(
                                        height: 22,
                                        width: 22,
                                        child: Checkbox(
                                          value: _consentAccepted,
                                          onChanged: (v) => setState(() {
                                            _consentAccepted = v ?? false;
                                            if (_consentAccepted) {
                                              _consentError = false;
                                            }
                                          }),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: GestureDetector(
                                          onTap: () => setState(() {
                                            _consentAccepted =
                                                !_consentAccepted;
                                            if (_consentAccepted) {
                                              _consentError = false;
                                            }
                                          }),
                                          child: Text(
                                            'Tôi tự nguyện đồng ý xử lý dữ liệu cá nhân thiết yếu (tài khoản, phân quyền & Audit Log) theo Chính sách BVDLCN 91/2025/QH15. (Bắt buộc)',
                                            style: TextStyle(
                                              fontSize: 12,
                                              height: 1.4,
                                              color: AppColors.text(context),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  const SizedBox(height: 8),
                                  Row(
                                    crossAxisAlignment:
                                        CrossAxisAlignment.start,
                                    children: [
                                      SizedBox(
                                        height: 22,
                                        width: 22,
                                        child: Checkbox(
                                          value: _remember,
                                          onChanged: (v) => setState(
                                            () => _remember = v ?? false,
                                          ),
                                        ),
                                      ),
                                      const SizedBox(width: 8),
                                      Expanded(
                                        child: GestureDetector(
                                          onTap: () => setState(
                                            () => _remember = !_remember,
                                          ),
                                          child: Text(
                                            'Ghi nhớ tên đăng nhập trên thiết bị này (Tùy chọn)',
                                            style: TextStyle(
                                              fontSize: 12,
                                              height: 1.4,
                                              color: AppColors.textSub(context),
                                            ),
                                          ),
                                        ),
                                      ),
                                    ],
                                  ),
                                  if (_consentError) ...[
                                    const SizedBox(height: 8),
                                    Text(
                                      'Theo Điều 9.4(d) Luật 91/2025/QH15, cần tích chọn đồng ý xử lý dữ liệu cá nhân thiết yếu trước khi đăng nhập.',
                                      style: TextStyle(
                                        fontSize: 11.4,
                                        fontWeight: FontWeight.w600,
                                        color: AppColors.danger(context),
                                      ),
                                    ),
                                  ],
                                ],
                              ),
                            ),
                            const SizedBox(height: 16),
                            SizedBox(
                              width: double.infinity,
                              height: 48,
                              child: FilledButton(
                                onPressed: auth.loading ? null : _submit,
                                child: auth.loading
                                    ? const SizedBox(
                                        width: 20,
                                        height: 20,
                                        child: CircularProgressIndicator(
                                          strokeWidth: 2.2,
                                          color: Colors.white,
                                        ),
                                      )
                                    : const Row(
                                        mainAxisAlignment:
                                            MainAxisAlignment.center,
                                        children: [
                                          Text('Đăng nhập hệ thống'),
                                          SizedBox(width: 8),
                                          Icon(LucideIcons.arrowRight, size: 17),
                                        ],
                                      ),
                              ),
                            ),
                            const SizedBox(height: 12),
                            Center(
                              child: TextButton.icon(
                                onPressed: _showLegalPolicySheet,
                                icon: const Icon(LucideIcons.shieldCheck,
                                    size: 15),
                                label: const Text(
                                  'Đọc Chính sách BVDLCN (Luật 91/2025/QH15)',
                                  style: TextStyle(fontSize: 12.2),
                                ),
                              ),
                            ),
                          ],
                        ),
                      ),
                    )
                        .animate()
                        .fadeIn(delay: 80.ms, duration: 280.ms)
                        .slideY(begin: 0.04, end: 0, curve: Curves.easeOutCubic),
                  ),
                ),

                // Footer Server Status & Version
                Padding(
                  padding: const EdgeInsets.fromLTRB(20, 0, 20, 24),
                  child: Column(
                    children: [
                      InkWell(
                        borderRadius: BorderRadius.circular(8),
                        onTap: () => showServerConfigSheet(context, ref),
                        child: Padding(
                          padding: const EdgeInsets.symmetric(
                              horizontal: 10, vertical: 6),
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            children: [
                              Icon(LucideIcons.server,
                                  size: 13, color: AppColors.muted(context)),
                              const SizedBox(width: 6),
                              Text(
                                shortHost,
                                style: AppTheme.mono(
                                  size: 11.5,
                                  weight: FontWeight.w500,
                                  color: AppColors.muted(context),
                                ),
                              ),
                            ],
                          ),
                        ),
                      ),
                      const SizedBox(height: 4),
                      Text(
                        '© 2026 IMEX N · Precision Harbor ERP',
                        style: TextStyle(
                          fontSize: 11.5,
                          color: AppColors.muted(context),
                        ),
                      ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _LoginGridPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = Colors.white.withValues(alpha: 0.045)
      ..strokeWidth = 1;
    const step = 32.0;
    for (double x = 0; x < size.width; x += step) {
      canvas.drawLine(Offset(x, 0), Offset(x, size.height), paint);
    }
    for (double y = 0; y < size.height; y += step) {
      canvas.drawLine(Offset(0, y), Offset(size.width, y), paint);
    }
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _PolicyItem extends StatelessWidget {
  final String title;
  final String body;
  const _PolicyItem(this.title, this.body);

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            title,
            style: TextStyle(
              fontSize: 13.2,
              fontWeight: FontWeight.w700,
              color: AppColors.text(context),
            ),
          ),
          const SizedBox(height: 4),
          Text(
            body,
            style: TextStyle(
              fontSize: 12.4,
              height: 1.5,
              color: AppColors.textSub(context),
            ),
          ),
        ],
      ),
    );
  }
}
