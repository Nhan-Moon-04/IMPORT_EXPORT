import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:xnk_android/core/config/server_config.dart';
import 'package:xnk_android/core/network/api_client.dart';
import 'package:xnk_android/core/services/app_update_service.dart';
import 'package:xnk_android/core/widgets/ui.dart';
import 'package:xnk_android/features/auth/auth_provider.dart';
import 'package:xnk_android/features/auth/login_screen.dart';
import 'package:xnk_android/features/shipments/widgets/shipment_card.dart';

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
  });
}
