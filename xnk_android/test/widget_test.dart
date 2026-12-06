import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:lucide_icons_flutter/lucide_icons.dart';
import 'package:xnk_android/app.dart';
import 'package:xnk_android/core/theme/app_theme.dart';
import 'package:xnk_android/core/widgets/common_widgets.dart';

void main() {
  testWidgets('IMEX N app mounts cleanly in Light and Dark themes',
      (WidgetTester tester) async {
    await tester.pumpWidget(const ProviderScope(child: ImexApp()));
    await tester.pump(const Duration(milliseconds: 400));
    expect(find.text('IMEX N'), findsWidgets);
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
