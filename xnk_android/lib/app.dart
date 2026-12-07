import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_animate/flutter_animate.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'core/services/app_update_service.dart';
import 'core/theme/app_theme.dart';
import 'core/widgets/app_shell.dart';
import 'features/auth/auth_provider.dart';
import 'features/auth/login_screen.dart';

class ImexApp extends ConsumerWidget {
  const ImexApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final themeMode = ref.watch(themeModeProvider);
    final auth = ref.watch(authProvider);

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle(
        statusBarColor: Colors.transparent,
        statusBarIconBrightness: Brightness.light,
        systemNavigationBarColor:
            themeMode == ThemeMode.dark ? AppColors.darkSurface : Colors.white,
        systemNavigationBarIconBrightness:
            themeMode == ThemeMode.dark ? Brightness.light : Brightness.dark,
      ),
      child: MaterialApp(
        title: 'IMEX N — Xuất Nhập Khẩu',
        debugShowCheckedModeBanner: false,
        theme: AppTheme.light(),
        darkTheme: AppTheme.dark(),
        themeMode: themeMode,
        home: _AutoUpdateGate(
          child: AnimatedSwitcher(
            duration: const Duration(milliseconds: 280),
            switchInCurve: Curves.easeOutCubic,
            switchOutCurve: Curves.easeInCubic,
            child: switch (auth.status) {
              AuthStatus.checking => const _SplashScreen(key: ValueKey('splash')),
              AuthStatus.authenticated => const AppShell(key: ValueKey('shell')),
              AuthStatus.unauthenticated => const LoginScreen(key: ValueKey('login')),
            },
          ),
        ),
      ),
    );
  }
}

class _AutoUpdateGate extends ConsumerStatefulWidget {
  final Widget child;
  const _AutoUpdateGate({required this.child});

  @override
  ConsumerState<_AutoUpdateGate> createState() => _AutoUpdateGateState();
}

class _AutoUpdateGateState extends ConsumerState<_AutoUpdateGate> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) => _checkOnLaunch());
  }

  Future<void> _checkOnLaunch() async {
    if (!mounted) return;
    final notifier = ref.read(appUpdateProvider.notifier);
    final res = await notifier.check(silent: true);
    if (!mounted || res == null || !res.hasUpdate) return;
    if (ref.read(appUpdateProvider).autoPrompted) return;
    notifier.markAutoPrompted();
    await showAppUpdateSheet(context, ref, initialResult: res);
  }

  @override
  Widget build(BuildContext context) => widget.child;
}

class _SplashScreen extends StatelessWidget {
  const _SplashScreen({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.navy,
      body: Stack(
        fit: StackFit.expand,
        children: [
          CustomPaint(painter: _HarborGridPainter()),
          Center(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(
                  width: 68,
                  height: 68,
                  decoration: BoxDecoration(
                    color: AppColors.ocean,
                    borderRadius: BorderRadius.circular(18),
                    border: Border.all(
                      color: const Color(0xFF5CB5F7).withValues(alpha: 0.35),
                      width: 1.2,
                    ),
                    boxShadow: [
                      BoxShadow(
                        color: const Color(0xFF060E1A).withValues(alpha: 0.45),
                        blurRadius: 24,
                        offset: const Offset(0, 10),
                      ),
                    ],
                  ),
                  child: const Icon(
                    LucideIcons.ship,
                    color: Colors.white,
                    size: 32,
                  ),
                )
                    .animate()
                    .fadeIn(duration: 320.ms)
                    .scale(
                      begin: const Offset(0.9, 0.9),
                      end: const Offset(1, 1),
                      curve: Curves.easeOutBack,
                    ),
                const SizedBox(height: 18),
                Text(
                  'IMEX N',
                  style: AppTheme.display(
                    size: 26,
                    weight: FontWeight.w800,
                    color: Colors.white,
                    letterSpacing: 0.6,
                  ),
                ).animate().fadeIn(delay: 90.ms, duration: 280.ms),
                const SizedBox(height: 5),
                Text(
                  'PRECISION HARBOR ERP · XUẤT NHẬP KHẨU SỢI',
                  style: TextStyle(
                    color: const Color(0xFF93B3D6),
                    fontSize: 10.5,
                    fontWeight: FontWeight.w600,
                    letterSpacing: 1.3,
                  ),
                ).animate().fadeIn(delay: 140.ms, duration: 280.ms),
                const SizedBox(height: 28),
                SizedBox(
                  width: 24,
                  height: 24,
                  child: CircularProgressIndicator(
                    strokeWidth: 2.2,
                    color: const Color(0xFF5CB5F7),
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

class _HarborGridPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final paint = Paint()
      ..color = Colors.white.withValues(alpha: 0.035)
      ..strokeWidth = 1;
    const step = 36.0;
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
