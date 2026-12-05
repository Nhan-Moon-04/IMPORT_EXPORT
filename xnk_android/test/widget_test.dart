import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:xnk_android/app.dart';

void main() {
  testWidgets('IMEX N app mounts cleanly', (WidgetTester tester) async {
    await tester.pumpWidget(const ProviderScope(child: ImexApp()));
    expect(find.text('IMEX N'), findsWidgets);
  });
}
