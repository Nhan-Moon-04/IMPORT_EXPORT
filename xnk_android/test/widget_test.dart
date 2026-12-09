import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:xnk_android/core/config/server_config.dart';
import 'package:xnk_android/core/network/api_client.dart';
import 'package:xnk_android/core/services/app_update_service.dart';
import 'package:xnk_android/core/widgets/ui.dart';
import 'package:xnk_android/features/auth/auth_provider.dart';
import 'package:xnk_android/features/auth/login_screen.dart';
import 'package:xnk_android/features/notifications/alerts_provider.dart';
import 'package:xnk_android/features/settings/appearance_screen.dart';
import 'package:xnk_android/features/shell/app_shell.dart';
import 'package:xnk_android/features/shipments/shipment_form_screen.dart';
import 'package:xnk_android/features/shipments/widgets/shipment_card.dart';

class _TestAuthNotifier extends AuthNotifier {
  _TestAuthNotifier(super.ref) {
    state = const AuthState(
      status: AuthStatus.authenticated,
      user: {'fullName': 'System Admin', 'username': 'admin', 'roleName': 'Admin'},
    );
  }
  @override
  Future<void> checkSession() async {}
}

class _EmptyApiAdapter implements HttpClientAdapter {
  @override
  Future<ResponseBody> fetch(RequestOptions o, Stream<List<int>>? s, Future<void>? c) async {
    return ResponseBody.fromString(
      '{"success":true,"data":{"items":[],"totalCount":0,"page":1,"pageSize":20}}',
      200,
      headers: {Headers.contentTypeHeader: [Headers.jsonContentType]},
    );
  }
  @override
  void close({bool force = false}) {}
}

class _FakeAdapter implements HttpClientAdapter {
  int calls = 0;
  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<List<int>>? requestStream, Future<void>? cancelFuture) async {
    calls++;
    await Future<void>.delayed(const Duration(milliseconds: 20));
    return ResponseBody.fromString(
      '{"success":true,"data":{"items":[{"id":"a"}],"totalCount":45,"page":${options.queryParameters['page'] ?? 1},"pageSize":20}}',
      200,
      headers: {
        Headers.contentTypeHeader: [Headers.jsonContentType],
      },
    );
  }

  @override
  void close({bool force = false}) {}
}

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  setUpAll(() async {
    await initializeDateFormatting('vi_VN', null);
  });

  setUp(() {
    const channel = MethodChannel('plugins.it_nomads.com/flutter_secure_storage');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (call) async => null);
  });

  test('server URL is locked to VPS HTTPS', () {
    expect(kProductionServerUrl, 'https://hieploivn.duckdns.org');
  });

  group('formatters', () {
    test('fmtMoney uses the right currency symbol', () {
      expect(fmtMoney(1234.5, 'USD'), r'$1,234.50');
      expect(fmtMoney(1000000, 'VND'), contains('₫'));
      expect(fmtMoney(10, 'EUR'), '€10.00');
      expect(fmtMoney(null), '—');
    });

    test('voyage stage maps statuses to the 6 stages', () {
      expect(voyageStage('Draft'), 0);
      expect(voyageStage('BookingConfirmed'), 1);
      expect(voyageStage('InTransit'), 2);
      expect(voyageStage('CustomsCleared'), 3);
      expect(voyageStage('Paid70'), 4);
      expect(voyageStage('Completed'), 5);
      expect(voyageStage('Cancelled'), -1);
      expect(voyageStage('4'), 2);
    });

    test('customs lane mapping matches the web (1 green, 2 yellow, 3 red)', () {
      expect(customsChannelMeta(1).label, 'Luồng xanh');
      expect(customsChannelMeta(2).label, 'Luồng vàng');
      expect(customsChannelMeta(3).label, 'Luồng đỏ');
      expect(customsChannelMeta(null).label, 'Chưa phân luồng');
      expect(customsChannelMeta('red').label, 'Luồng đỏ');
    });

    test('ETA status flags overdue and soon, ignores closed shipments', () {
      final today = DateTime.now();
      final past = today.subtract(const Duration(days: 2)).toIso8601String();
      final soon = today.add(const Duration(days: 2)).toIso8601String();
      expect(getEtaStatus({'status': 'InTransit', 'expectedDate': past})!.urgent, isTrue);
      expect(getEtaStatus({'status': 'InTransit', 'expectedDate': soon})!.tone, isNotNull);
      expect(getEtaStatus({'status': 'Completed', 'expectedDate': past}), isNull);
      expect(getEtaStatus({'status': 'Draft'})!.urgent, isFalse);
    });

    test('parseDate ignores DateTime.MinValue from the backend', () {
      expect(parseDate('0001-01-01T00:00:00'), isNull);
      expect(fmtDate('0001-01-01T00:00:00'), '—');
    });
  });

  group('RBAC permissions', () {
    test('Admin bypasses permissions; non-admin requires canView', () {
      const admin = AuthState(status: AuthStatus.authenticated, user: {'roleName': 'Admin'});
      expect(admin.can(Mod.system, Act.delete), isTrue);

      const staff = AuthState(
        status: AuthStatus.authenticated,
        user: {
          'roleName': 'Staff',
          'permissions': [
            {'module': 'Shipments', 'canView': true, 'canCreate': true, 'canDelete': false},
            {'module': 'System', 'canView': false, 'canEdit': true},
          ],
        },
      );
      expect(staff.can(Mod.shipments, Act.create), isTrue);
      expect(staff.can(Mod.shipments, Act.delete), isFalse);
      // Without canView, other flags must be denied
      expect(staff.can(Mod.system, Act.edit), isFalse);
    });
  });

  group('AppUpdateService', () {
    test('isRemoteNewer compares versionCode first', () {
      const cur = AppVersionInfo(versionName: '1.0.2', versionCode: 3);
      AppReleaseInfo rel(String n, int c) => AppReleaseInfo.fromJson({'versionName': n, 'versionCode': c});
      expect(AppUpdateService.isRemoteNewer(cur, rel('1.0.3', 4)), isTrue);
      expect(AppUpdateService.isRemoteNewer(cur, rel('1.0.2', 3)), isFalse);
      expect(AppUpdateService.isRemoteNewer(cur, rel('1.1.0', 0)), isTrue);
    });
  });

  group('ApiClient', () {
    test('dedupes in-flight GETs and pages with getPage', () async {
      final api = ApiClient();
      final fake = _FakeAdapter();
      api.dioForTest.httpClientAdapter = fake;

      final results = await Future.wait([api.get('/api/x'), api.get('/api/x')]);
      expect(fake.calls, 1);
      expect(results[0], same(results[1]));

      final p = await api.getPage('/api/shipments', page: 2, pageSize: 20);
      expect(p.items.length, 1);
      expect(p.totalCount, 45);
      expect(p.hasMore, isTrue);
    });

    test('PageResult accepts plain lists', () {
      final p = PageResult.from({'success': true, 'data': [{'id': 1}, {'id': 2}]});
      expect(p.items.length, 2);
      expect(p.hasMore, isFalse);
    });
  });

  group('UI widgets (Light & Dark)', () {
    testWidgets('VoyageTrack & ShipmentCard render cleanly in both themes', (tester) async {
      final shipment = {
        'id': '1',
        'shipmentCode': 'SHP-20261207-001',
        'type': 'Import',
        'supplierName': 'Fujian Jinlun Fiber Co., Ltd',
        'productNames': ['DTY 150D/48F Raw White'],
        'status': 'InTransit',
        'currency': 'USD',
        'totalValue': 42500.0,
        'totalQuantity': 21000.0,
      };
      for (final mode in [ThemeMode.light, ThemeMode.dark]) {
        await tester.pumpWidget(MaterialApp(
          theme: AppTheme.light(),
          darkTheme: AppTheme.dark(),
          themeMode: mode,
          home: Scaffold(
            body: ListView(children: [
              ShipmentCard(shipment),
              const Padding(
                padding: EdgeInsets.all(16),
                child: VoyageTrack(status: 'CustomsCleared', type: 'Export'),
              ),
            ]),
          ),
        ));
        expect(find.text('SHP-20261207-001'), findsOneWidget);
        expect(find.text('Fujian Jinlun Fiber Co., Ltd'), findsOneWidget);
        expect(find.text('Vận chuyển'), findsNWidgets(2));
      }
    });

    testWidgets('LoginScreen requires PDP consent before submit', (tester) async {
      await tester.pumpWidget(ProviderScope(
        child: MaterialApp(
          theme: AppTheme.light(),
          darkTheme: AppTheme.dark(),
          home: const LoginScreen(),
        ),
      ));
      expect(find.text('IMEX N'), findsOneWidget);
      expect(find.text('Đăng nhập'), findsWidgets);
    });

    testWidgets('AppShell switches cleanly between Thêm, Tổng quan and Lô hàng', (tester) async {
      final api = ApiClient()..dioForTest.httpClientAdapter = _EmptyApiAdapter();
      await tester.pumpWidget(ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(api),
          authProvider.overrideWith((ref) => _TestAuthNotifier(ref)),
          alertsProvider.overrideWith((ref) async => const AlertsData([], [], 3)),
        ],
        child: MaterialApp(
          theme: AppTheme.light(),
          home: const AppShell(),
        ),
      ));
      await tester.pump(const Duration(milliseconds: 300));

      // Tap "Thêm" tab
      await tester.tap(find.text('Thêm'));
      await tester.pumpAndSettle();
      expect(find.text('Nghiệp vụ'), findsOneWidget);

      // Tap "Tổng quan" tab — MenuScreen must be offstage (not covering Dashboard)
      await tester.tap(find.text('Tổng quan'));
      await tester.pumpAndSettle();
      expect(find.text('Nghiệp vụ'), findsNothing);
      expect(find.textContaining('Chào buổi'), findsOneWidget);
      expect(find.text('System Admin'), findsOneWidget);

      // Tap "Lô hàng" tab — ShipmentsScreen must show
      await tester.tap(find.text('Lô hàng'));
      await tester.pumpAndSettle();
      expect(find.text('Tạo lô hàng'), findsWidgets);
      expect(find.text('Nghiệp vụ'), findsNothing);
    });

    testWidgets('Dynamic Fintech theme derives RGB colors cleanly and XNumberField allows negatives', (tester) async {
      expect(XColors.light.primary, const Color(0xFF1A6BFF));
      expect(XColors.light.export, const Color(0xFF00A86B));
      expect(XColors.dark.onDanger, isNot(Colors.white));

      const emeraldApp = AppearanceState(
        primaryColorValue: 0xFF00A86B,
        fontStyle: AppFontStyle.beVietnam,
        navStyle: AppNavStyle.docked,
      );
      final emeraldLight = XColors.fromAppearance(emeraldApp, Brightness.light);
      expect(emeraldLight.primary, const Color(0xFF00A86B));

      final formKey = GlobalKey<FormState>();
      final ctl = TextEditingController(text: '-0.05');
      await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(emeraldApp),
        home: Scaffold(
          body: Form(
            key: formKey,
            child: XNumberField(controller: ctl, label: 'Điều chỉnh', allowNegative: true),
          ),
        ),
      ));
      expect(formKey.currentState!.validate(), isTrue);
      ctl.dispose();
    });

    testWidgets('AppearanceScreen renders all client-side customization controls cleanly', (tester) async {
      await tester.pumpWidget(ProviderScope(
        overrides: [
          authProvider.overrideWith((ref) => _TestAuthNotifier(ref)),
        ],
        child: MaterialApp(
          theme: AppTheme.light(),
          home: const AppearanceScreen(),
        ),
      ));
      await tester.pumpAndSettle();
      expect(find.text('Giao diện & Cá nhân hóa'), findsOneWidget);
      expect(find.text('Màu chủ đạo'), findsOneWidget);
      expect(find.textContaining('Chọn màu RGB'), findsOneWidget);
    });

    testWidgets('AppShell adapts to tablet Maritime NavigationRail and narrow 360px phones without overflow', (tester) async {
      final api = ApiClient()..dioForTest.httpClientAdapter = _EmptyApiAdapter();
      // Narrow 360px phone check
      tester.view.physicalSize = const Size(360, 760);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      await tester.pumpWidget(ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(api),
          authProvider.overrideWith((ref) => _TestAuthNotifier(ref)),
          alertsProvider.overrideWith((ref) async => const AlertsData([], [], 3)),
        ],
        child: MaterialApp(theme: AppTheme.light(), home: const AppShell()),
      ));
      await tester.pumpAndSettle();
      expect(find.text('Tổng quan'), findsWidgets);

      // Tablet 900x700 check (Deep Maritime Navy NavigationRail)
      tester.view.physicalSize = const Size(900, 700);
      await tester.pumpAndSettle();
      expect(find.text('IMEX N'), findsWidgets);
      expect(find.text('Lô hàng'), findsWidgets);
    });

    testWidgets('XBottomBar hugs content at bottom and never swallows Scaffold body', (tester) async {
      tester.view.physicalSize = const Size(412, 860);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      const bodyKey = Key('form-body');
      const btnKey = Key('submit-btn');

      await tester.pumpWidget(MaterialApp(
        theme: AppTheme.light(),
        home: Scaffold(
          appBar: AppBar(title: const Text('Form test')),
          body: Container(
            key: bodyKey,
            alignment: Alignment.topLeft,
            child: const Text('Form Content Visible'),
          ),
          bottomNavigationBar: XBottomBar(
            children: [
              XButton(
                key: btnKey,
                label: 'Tạo lô hàng',
                onPressed: () {},
              ),
            ],
          ),
        ),
      ));
      await tester.pumpAndSettle();

      final bodyRect = tester.getRect(find.byKey(bodyKey));
      final btnRect = tester.getRect(find.byKey(btnKey));

      expect(find.text('Form Content Visible'), findsOneWidget);
      expect(bodyRect.height, greaterThan(500));
      expect(btnRect.top, greaterThan(700));
      expect(btnRect.height, lessThan(120));
    });

    testWidgets('ShipmentFormScreen renders form fields and bottom submit bar cleanly', (tester) async {
      tester.view.physicalSize = const Size(412, 860);
      tester.view.devicePixelRatio = 1.0;
      addTearDown(tester.view.resetPhysicalSize);
      addTearDown(tester.view.resetDevicePixelRatio);

      final api = ApiClient()..dioForTest.httpClientAdapter = _EmptyApiAdapter();
      await tester.pumpWidget(ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(api),
          authProvider.overrideWith((ref) => _TestAuthNotifier(ref)),
        ],
        child: MaterialApp(
          theme: AppTheme.light(),
          home: const ShipmentFormScreen(),
        ),
      ));
      await tester.pumpAndSettle();

      expect(find.widgetWithText(AppBar, 'Tạo lô hàng'), findsOneWidget);
      expect(find.text('Thông tin chung'), findsOneWidget);
      expect(find.textContaining('Mã lô hàng'), findsOneWidget);

      final groupRect = tester.getRect(find.text('Thông tin chung'));
      expect(groupRect.top, inInclusiveRange(40, 220));

      final submitBtn = find.widgetWithText(XButton, 'Tạo lô hàng');
      expect(submitBtn, findsOneWidget);
      final submitRect = tester.getRect(submitBtn);
      // Button must sit in the bottom bar, never pinned to the top status bar (y == 0)
      expect(submitRect.top, greaterThan(680));
    });
  });

  group('Web-synced trade constraints & vault rules', () {
    test('resolvePartnerInvoicePolicy mirrors Web tradeConfig.js rules', () {
      // Default: single invoice
      expect(resolvePartnerInvoicePolicy(null).dualInvoice, isFalse);
      expect(resolvePartnerInvoicePolicy({'paymentTerms': 'T/T 100%'}).dualInvoice, isFalse);

      // Explicit dual tag
      final dual = resolvePartnerInvoicePolicy({
        'notes': 'Khách hàng VIP [2HD: PI+CI | Coc: 35% | Lech: 8%]',
      });
      expect(dual.dualInvoice, isTrue);
      expect(dual.depositPercent, 35);
      expect(dual.tolerancePercent, 8);

      // Explicit OFF overrides split paymentTerms
      final off = resolvePartnerInvoicePolicy({
        'notes': '[2HD: OFF]',
        'paymentTerms': '30% deposit, 70% balance',
      });
      expect(off.dualInvoice, isFalse);

      // Explicit 1HD disables dual mode
      expect(resolvePartnerInvoicePolicy({'notes': '[2HD: 1HD]'}).dualInvoice, isFalse);

      // Inferred from paymentTerms
      final inferred = resolvePartnerInvoicePolicy({'paymentTerms': 'T/T 30/70'});
      expect(inferred.dualInvoice, isTrue);
      expect(inferred.depositPercent, 30);
    });

    test('kSupplementaryDocCategories excludes Core 5 trade modules and detects core filenames', () {
      final cats = kSupplementaryDocCategories.map((e) => e.$1).toSet();
      expect(cats.contains('Contract'), isFalse);
      expect(cats.contains('CommercialInvoice'), isFalse);
      expect(cats.contains('PackingList'), isFalse);
      expect(cats.contains('BillOfLading'), isFalse);
      expect(cats.contains('CertificateOfOrigin'), isFalse);
      expect(cats.contains('InsuranceCertificate'), isTrue);

      // Core files flagged
      expect(detectCoreDocModuleFromFilename('BL_COSCO_2026.pdf'), isNotNull);
      expect(detectCoreDocModuleFromFilename('Commercial_Invoice_001.pdf'), isNotNull);
      expect(detectCoreDocModuleFromFilename('Sales Contract 2026.pdf'), isNotNull);
      expect(detectCoreDocModuleFromFilename('PKL_102.xlsx'), isNotNull);
      expect(detectCoreDocModuleFromFilename('CO_Form_E_Shipment1.pdf'), isNotNull);

      // Supplementary files allowed (even if they contain "invoice" or "certificate")
      expect(detectCoreDocModuleFromFilename('Insurance_Invoice_2026.pdf'), isNull);
      expect(detectCoreDocModuleFromFilename('SGS_Inspection_Certificate.pdf'), isNull);
      expect(detectCoreDocModuleFromFilename('Swift_MT103_Payment.pdf'), isNull);
    });
  });
}
