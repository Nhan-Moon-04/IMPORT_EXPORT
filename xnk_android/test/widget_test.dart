import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:xnk_android/app.dart';
import 'package:xnk_android/core/config/server_config.dart';
import 'package:xnk_android/core/network/api_client.dart';
import 'package:xnk_android/core/services/app_update_service.dart';
import 'package:xnk_android/core/theme/app_theme.dart';
import 'package:xnk_android/core/widgets/common_widgets.dart';

void main() {
  testWidgets('IMEX N app mounts cleanly and locks to VPS HTTPS without localhost UI',
      (WidgetTester tester) async {
    expect(kProductionServerUrl, 'https://hieploivn.duckdns.org');
    await tester.pumpWidget(const ProviderScope(child: ImexApp()));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('IMEX N'), findsWidgets);
    expect(find.text('Local Server'), findsNothing);
    expect(find.text('VPS Cloud'), findsNothing);
    expect(find.text('Máy chủ API'), findsNothing);
  });

  testWidgets('XnkSegmentedControl switches value cleanly',
      (WidgetTester tester) async {
    String selected = 'Import';
    await tester.pumpWidget(
      MaterialApp(
        theme: AppTheme.light(),
        darkTheme: AppTheme.dark(),
        themeMode: ThemeMode.dark,
        home: Scaffold(
          body: StatefulBuilder(
            builder: (ctx, setState) => XnkSegmentedControl<String>(
              selected: selected,
              onChanged: (v) => setState(() => selected = v),
              items: const [
                (
                  value: 'Import',
                  label: 'Nhập khẩu',
                  icon: LucideIcons.arrowDownLeft
                ),
                (
                  value: 'Export',
                  label: 'Xuất khẩu',
                  icon: LucideIcons.arrowUpRight
                ),
              ],
            ),
          ),
        ),
      ),
    );
    await tester.tap(find.text('Xuất khẩu'));
    await tester.pumpAndSettle();
    expect(selected, 'Export');
  });

  test('AppUpdateService.isRemoteNewer compares build code and semver accurately', () {
    const cur = AppVersionInfo(versionName: '1.0.0', versionCode: 1);
    AppReleaseInfo rel(String ver, int build) => AppReleaseInfo(
          versionName: ver,
          versionCode: build,
          fileName: 'imexn-v$ver-b$build.apk',
          fileSizeBytes: 50000000,
          sha256: 'abc',
          releaseNotes: '',
          publishedAtUtc: null,
          downloadUrl: '/api/app/android/download/imexn-v$ver-b$build.apk',
        );

    expect(AppUpdateService.isRemoteNewer(cur, rel('1.0.0', 2)), isTrue);
    expect(AppUpdateService.isRemoteNewer(cur, rel('1.0.1', 1)), isTrue);
    expect(AppUpdateService.isRemoteNewer(cur, rel('1.0.0', 1)), isFalse);
    expect(AppUpdateService.isRemoteNewer(const AppVersionInfo(versionName: '1.2.0', versionCode: 5), rel('1.1.9', 4)), isFalse);
  });

  test('AppUpdateService validates SHA-256 checksums and HTTP Range resume offsets', () {
    const validHash = '6b2f844907dbb40d1234567890abcdef6b2f844907dbb40d1234567890abcdef';
    expect(AppUpdateService.isSha256Match(validHash, validHash.toUpperCase()), isTrue);
    expect(AppUpdateService.isSha256Match(validHash, '0' * 64), isFalse);
    expect(AppUpdateService.isSha256Match(validHash, 'short'), isFalse);
    expect(AppUpdateService.isSha256Match('', null), isTrue);

    expect(AppUpdateService.resolveResumeOffset(0, 10000000), 0);
    expect(AppUpdateService.resolveResumeOffset(3500000, 10000000), 3500000);
    expect(AppUpdateService.resolveResumeOffset(10000000, 10000000), 0);
    expect(AppUpdateService.resolveResumeOffset(12000000, 10000000), 0);
  });

  test('ApiClient.get completes cacheable requests without deadlock and deduplicates in-flight calls', () async {
    const ch = MethodChannel('plugins.it_nomads.com/flutter_secure_storage');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(ch, (call) async => null);
    addTearDown(() {
      TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
          .setMockMethodCallHandler(ch, null);
    });

    int networkHits = 0;
    final api = ApiClient();
    api.dioForTest.httpClientAdapter = _FakeAdapter((opts) async {
      networkHits++;
      await Future<void>.delayed(const Duration(milliseconds: 20));
      return ResponseBody.fromString(
        '{"success":true,"data":{"hits":$networkHits}}',
        200,
        headers: {
          Headers.contentTypeHeader: ['application/json; charset=utf-8'],
        },
      );
    });

    // Two concurrent cacheable GETs must both resolve cleanly (no whenComplete deadlock) with 1 network hit
    final both = await Future.wait([
      api.get('/api/dashboard'),
      api.get('/api/dashboard'),
    ]).timeout(const Duration(seconds: 2));
    expect(networkHits, 1);
    expect((both[0] as Map)['data']['hits'], 1);
    expect((both[1] as Map)['data']['hits'], 1);

    // Subsequent GET within TTL hits RAM cache (still 1 network hit)
    final cached = await api.get('/api/dashboard').timeout(const Duration(seconds: 2));
    expect(networkHits, 1);
    expect((cached as Map)['data']['hits'], 1);

    // forceRefresh bypasses cache
    final fresh = await api.get('/api/dashboard', forceRefresh: true).timeout(const Duration(seconds: 2));
    expect(networkHits, 2);
    expect((fresh as Map)['data']['hits'], 2);
  });
}

class _FakeAdapter implements HttpClientAdapter {
  final Future<ResponseBody> Function(RequestOptions) _handler;
  _FakeAdapter(this._handler);

  @override
  Future<ResponseBody> fetch(
    RequestOptions options,
    Stream<Uint8List>? requestStream,
    Future<void>? cancelFuture,
  ) =>
      _handler(options);

  @override
  void close({bool force = false}) {}
}
