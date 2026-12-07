import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:xnk_android/app.dart';
import 'package:xnk_android/core/config/server_config.dart';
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
}
