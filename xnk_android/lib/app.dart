import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'core/network/api_client.dart';
import 'core/services/app_update_service.dart';
import 'core/services/app_update_sheet.dart';
import 'core/services/fcm_service.dart';
import 'core/widgets/ui.dart';
import 'features/auth/auth_provider.dart';
import 'features/auth/login_screen.dart';
import 'features/notifications/alerts_provider.dart';
import 'features/shell/app_shell.dart';

final GlobalKey<NavigatorState> rootNavigatorKey = GlobalKey<NavigatorState>();

class ImexApp extends ConsumerWidget {
  const ImexApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final appearance = ref.watch(appearanceProvider);
    final auth = ref.watch(authProvider);

    // Reset per-session UI state and deactivate FCM device token on logout.
    ref.listen<AuthState>(authProvider, (prev, next) {
      if (prev?.status == AuthStatus.authenticated && next.status == AuthStatus.unauthenticated) {
        FcmService.instance.unregisterFromBackend(ref.read(apiClientProvider));
        ref.invalidate(shellTabProvider);
        ref.invalidate(alertsProvider);
        ref.invalidate(systemSettingsSnapshotProvider);
      }
    });

    return MaterialApp(
      navigatorKey: rootNavigatorKey,
      title: 'IMEX N',
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(appearance),
      darkTheme: AppTheme.dark(appearance),
      themeMode: appearance.themeMode,
      locale: const Locale('vi', 'VN'),
      supportedLocales: const [Locale('vi', 'VN'), Locale('en', 'US')],
      localizationsDelegates: const [
        GlobalMaterialLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
      ],
      home: AnimatedSwitcher(
        duration: const Duration(milliseconds: 260),
        switchInCurve: Curves.easeOutCubic,
        switchOutCurve: Curves.easeInCubic,
        child: switch (auth.status) {
          AuthStatus.checking => const _SplashScreen(key: ValueKey('splash')),
          AuthStatus.authenticated => const _UpdateGate(key: ValueKey('shell'), child: AppShell()),
          AuthStatus.unauthenticated => const LoginScreen(key: ValueKey('login')),
        },
      ),
    );
  }
}

/// Checks for a newer APK once per launch, after login.
class _UpdateGate extends ConsumerStatefulWidget {
  final Widget child;
  const _UpdateGate({super.key, required this.child});

  @override
  ConsumerState<_UpdateGate> createState() => _UpdateGateState();
}

class _UpdateGateState extends ConsumerState<_UpdateGate> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      FcmService.instance.syncWithBackend(ref.read(apiClientProvider));
      _check();
    });
  }

  Future<void> _check() async {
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
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light.copyWith(statusBarColor: Colors.transparent),
      child: Scaffold(
        body: AppHeaderBackdrop(
          borderRadius: BorderRadius.zero,
          child: Center(
            child: Column(mainAxisSize: MainAxisSize.min, children: [
              Container(
                width: 72,
                height: 72,
                decoration: BoxDecoration(
                  color: Colors.white.withValues(alpha: 0.16),
                  borderRadius: BorderRadius.circular(22),
                  border: Border.all(color: Colors.white.withValues(alpha: 0.28), width: 1.4),
                  boxShadow: [
                    BoxShadow(
                      color: Colors.black.withValues(alpha: 0.18),
                      blurRadius: 24,
                      offset: const Offset(0, 10),
                    ),
                  ],
                ),
                child: const Icon(LucideIcons.ship, size: 34, color: Colors.white),
              ),
              const SizedBox(height: 18),
              Text(
                'IMEX N',
                style: context.tt.headlineSmall?.copyWith(color: Colors.white, letterSpacing: 1.2),
              ),
              const SizedBox(height: 6),
              Text(
                'Quản lý Xuất Nhập Khẩu & Chứng từ',
                style: context.tt.bodySmall?.copyWith(color: Colors.white.withValues(alpha: 0.78)),
              ),
              const SizedBox(height: 28),
              const SizedBox(
                width: 24,
                height: 24,
                child: CircularProgressIndicator(strokeWidth: 2.2, color: Colors.white),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}
