import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// IMEX N — "Hải trình" design tokens.
/// Use through `context.c.<token>` (see [XColorsX]). Never hardcode hex in screens.
@immutable
class XColors extends ThemeExtension<XColors> {
  final Color canvas; // page background
  final Color surface; // cards, sheets, app bar
  final Color subtle; // inputs, zebra, tracks
  final Color border;
  final Color borderStrong;
  final Color text;
  final Color textSub;
  final Color muted;
  final Color primary; // Harbor blue — primary actions & Import
  final Color onPrimary;
  final Color primarySoft;
  final Color export; // Port teal — Export & positive
  final Color exportSoft;
  final Color warn; // Signal ochre — ETA / pending
  final Color warnSoft;
  final Color danger; // Alert red
  final Color dangerSoft;
  final Color neutral; // draft / unknown
  final Color neutralSoft;
  final Color ink; // deep harbor ink used for the login hero only

  const XColors({
    required this.canvas,
    required this.surface,
    required this.subtle,
    required this.border,
    required this.borderStrong,
    required this.text,
    required this.textSub,
    required this.muted,
    required this.primary,
    required this.onPrimary,
    required this.primarySoft,
    required this.export,
    required this.exportSoft,
    required this.warn,
    required this.warnSoft,
    required this.danger,
    required this.dangerSoft,
    required this.neutral,
    required this.neutralSoft,
    required this.ink,
  });

  /// Import shipments share the primary harbor blue.
  Color get import => primary;
  Color get importSoft => primarySoft;
  Color get success => export;
  Color get successSoft => exportSoft;

  static const light = XColors(
    canvas: Color(0xFFF3F5F7),
    surface: Color(0xFFFFFFFF),
    subtle: Color(0xFFF0F3F6),
    border: Color(0xFFDDE3EA),
    borderStrong: Color(0xFFC3CDD8),
    text: Color(0xFF13202E),
    textSub: Color(0xFF3E4E5F),
    muted: Color(0xFF5B6B7C),
    primary: Color(0xFF1D5FA8),
    onPrimary: Color(0xFFFFFFFF),
    primarySoft: Color(0xFFE6EFF9),
    export: Color(0xFF0E7468),
    exportSoft: Color(0xFFE3F3F0),
    warn: Color(0xFF9A5B05),
    warnSoft: Color(0xFFFCF1DE),
    danger: Color(0xFFBF2F2A),
    dangerSoft: Color(0xFFFBE9E8),
    neutral: Color(0xFF5B6B7C),
    neutralSoft: Color(0xFFEDF0F3),
    ink: Color(0xFF0F2233),
  );

  static const dark = XColors(
    canvas: Color(0xFF0D141C),
    surface: Color(0xFF151F2A),
    subtle: Color(0xFF1B2834),
    border: Color(0xFF273645),
    borderStrong: Color(0xFF364A5E),
    text: Color(0xFFE8EEF4),
    textSub: Color(0xFFC0CCD8),
    muted: Color(0xFF9AAABB),
    primary: Color(0xFF6AA8F0),
    onPrimary: Color(0xFF0B1A2B),
    primarySoft: Color(0xFF1A2E45),
    export: Color(0xFF3CC5B3),
    exportSoft: Color(0xFF123331),
    warn: Color(0xFFF0B44C),
    warnSoft: Color(0xFF3A2C12),
    danger: Color(0xFFF27C74),
    dangerSoft: Color(0xFF3D1C1B),
    neutral: Color(0xFF9AAABB),
    neutralSoft: Color(0xFF1F2B37),
    ink: Color(0xFF0A1622),
  );

  @override
  XColors copyWith() => this;

  @override
  XColors lerp(ThemeExtension<XColors>? other, double t) {
    if (other is! XColors) return this;
    Color l(Color a, Color b) => Color.lerp(a, b, t)!;
    return XColors(
      canvas: l(canvas, other.canvas),
      surface: l(surface, other.surface),
      subtle: l(subtle, other.subtle),
      border: l(border, other.border),
      borderStrong: l(borderStrong, other.borderStrong),
      text: l(text, other.text),
      textSub: l(textSub, other.textSub),
      muted: l(muted, other.muted),
      primary: l(primary, other.primary),
      onPrimary: l(onPrimary, other.onPrimary),
      primarySoft: l(primarySoft, other.primarySoft),
      export: l(export, other.export),
      exportSoft: l(exportSoft, other.exportSoft),
      warn: l(warn, other.warn),
      warnSoft: l(warnSoft, other.warnSoft),
      danger: l(danger, other.danger),
      dangerSoft: l(dangerSoft, other.dangerSoft),
      neutral: l(neutral, other.neutral),
      neutralSoft: l(neutralSoft, other.neutralSoft),
      ink: l(ink, other.ink),
    );
  }
}

/// Semantic tones used by chips, badges and alerts.
enum Tone { primary, export, warn, danger, neutral }

extension XColorsX on BuildContext {
  XColors get c => Theme.of(this).extension<XColors>() ?? XColors.light;
  TextTheme get tt => Theme.of(this).textTheme;
  bool get isDark => Theme.of(this).brightness == Brightness.dark;

  Color tone(Tone t) => switch (t) {
        Tone.primary => c.primary,
        Tone.export => c.export,
        Tone.warn => c.warn,
        Tone.danger => c.danger,
        Tone.neutral => c.neutral,
      };

  Color toneSoft(Tone t) => switch (t) {
        Tone.primary => c.primarySoft,
        Tone.export => c.exportSoft,
        Tone.warn => c.warnSoft,
        Tone.danger => c.dangerSoft,
        Tone.neutral => c.neutralSoft,
      };
}

/// Spacing (4/8 rhythm) and radius tokens.
class Sp {
  static const double xs = 4, sm = 8, md = 12, lg = 16, xl = 24, xxl = 32;
  static const double rCard = 12, rInput = 10, rChip = 6, rSheet = 20;
  static const page = EdgeInsets.fromLTRB(16, 12, 16, 24);
}

class AppTheme {
  /// Numeric style: tabular figures so columns of amounts line up.
  static TextStyle num({
    double size = 14,
    FontWeight weight = FontWeight.w600,
    Color? color,
  }) =>
      GoogleFonts.beVietnamPro(
        fontSize: size,
        fontWeight: weight,
        color: color,
        fontFeatures: const [FontFeature.tabularFigures()],
      );

  static ThemeData light() => _build(XColors.light, Brightness.light);
  static ThemeData dark() => _build(XColors.dark, Brightness.dark);

  static ThemeData _build(XColors x, Brightness b) {
    final isDark = b == Brightness.dark;
    final scheme = ColorScheme(
      brightness: b,
      primary: x.primary,
      onPrimary: x.onPrimary,
      primaryContainer: x.primarySoft,
      onPrimaryContainer: x.primary,
      secondary: x.export,
      onSecondary: isDark ? x.canvas : Colors.white,
      secondaryContainer: x.exportSoft,
      onSecondaryContainer: x.export,
      error: x.danger,
      onError: isDark ? x.canvas : Colors.white,
      surface: x.surface,
      onSurface: x.text,
      onSurfaceVariant: x.textSub,
      surfaceContainerLowest: x.surface,
      surfaceContainerLow: x.surface,
      surfaceContainer: x.surface,
      surfaceContainerHigh: x.subtle,
      surfaceContainerHighest: x.subtle,
      outline: x.borderStrong,
      outlineVariant: x.border,
    );

    final base = ThemeData(
      useMaterial3: true,
      brightness: b,
      colorScheme: scheme,
      scaffoldBackgroundColor: x.canvas,
      dividerColor: x.border,
      extensions: [x],
    );

    final text = GoogleFonts.beVietnamProTextTheme(base.textTheme)
        .copyWith(
          headlineSmall: GoogleFonts.beVietnamPro(
              fontSize: 24, fontWeight: FontWeight.w700, height: 1.25),
          titleLarge: GoogleFonts.beVietnamPro(
              fontSize: 20, fontWeight: FontWeight.w700, height: 1.3),
          titleMedium: GoogleFonts.beVietnamPro(
              fontSize: 16, fontWeight: FontWeight.w600, height: 1.35),
          titleSmall: GoogleFonts.beVietnamPro(
              fontSize: 14, fontWeight: FontWeight.w600, height: 1.4),
          bodyLarge: GoogleFonts.beVietnamPro(fontSize: 16, height: 1.5),
          bodyMedium: GoogleFonts.beVietnamPro(fontSize: 14, height: 1.45),
          bodySmall: GoogleFonts.beVietnamPro(fontSize: 12.5, height: 1.4),
          labelLarge: GoogleFonts.beVietnamPro(
              fontSize: 14, fontWeight: FontWeight.w600),
          labelMedium: GoogleFonts.beVietnamPro(
              fontSize: 12.5, fontWeight: FontWeight.w600),
          labelSmall: GoogleFonts.beVietnamPro(
              fontSize: 12, fontWeight: FontWeight.w500),
        )
        .apply(bodyColor: x.text, displayColor: x.text);

    OutlineInputBorder ob(Color c, [double w = 1]) => OutlineInputBorder(
          borderRadius: BorderRadius.circular(Sp.rInput),
          borderSide: BorderSide(color: c, width: w),
        );

    return base.copyWith(
      textTheme: text,
      appBarTheme: AppBarTheme(
        backgroundColor: x.surface,
        foregroundColor: x.text,
        elevation: 0,
        scrolledUnderElevation: 0.5,
        surfaceTintColor: Colors.transparent,
        shadowColor: x.border,
        centerTitle: false,
        titleSpacing: 16,
        systemOverlayStyle: isDark
            ? SystemUiOverlayStyle.light.copyWith(
                statusBarColor: Colors.transparent)
            : SystemUiOverlayStyle.dark.copyWith(
                statusBarColor: Colors.transparent),
        titleTextStyle: text.titleLarge?.copyWith(color: x.text),
        iconTheme: IconThemeData(color: x.text, size: 22),
      ),
      cardTheme: CardThemeData(
        color: x.surface,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(Sp.rCard),
          side: BorderSide(color: x.border),
        ),
      ),
      dividerTheme: DividerThemeData(color: x.border, thickness: 1, space: 1),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: x.subtle,
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        labelStyle: TextStyle(color: x.textSub, fontSize: 14),
        floatingLabelStyle: TextStyle(
            color: x.primary, fontSize: 14, fontWeight: FontWeight.w600),
        hintStyle: TextStyle(color: x.muted, fontSize: 14),
        helperStyle: TextStyle(color: x.muted, fontSize: 12),
        errorStyle: TextStyle(color: x.danger, fontSize: 12),
        prefixIconColor: x.muted,
        suffixIconColor: x.muted,
        border: ob(x.border),
        enabledBorder: ob(x.border),
        focusedBorder: ob(x.primary, 1.6),
        errorBorder: ob(x.danger),
        focusedErrorBorder: ob(x.danger, 1.6),
        disabledBorder: ob(x.border.withValues(alpha: 0.6)),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: x.primary,
          foregroundColor: x.onPrimary,
          minimumSize: const Size(64, 48),
          padding: const EdgeInsets.symmetric(horizontal: 20),
          shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(Sp.rInput)),
          textStyle: text.labelLarge,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: x.text,
          minimumSize: const Size(64, 48),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          side: BorderSide(color: x.borderStrong),
          shape: RoundedRectangleBorder(
              borderRadius: BorderRadius.circular(Sp.rInput)),
          textStyle: text.labelLarge,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: x.primary,
          minimumSize: const Size(48, 44),
          textStyle: text.labelLarge,
        ),
      ),
      iconButtonTheme: IconButtonThemeData(
        style: IconButton.styleFrom(minimumSize: const Size(48, 48)),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: x.primary,
        foregroundColor: x.onPrimary,
        elevation: 2,
        extendedTextStyle: text.labelLarge,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: x.surface,
        surfaceTintColor: Colors.transparent,
        indicatorColor: x.primarySoft,
        height: 68,
        elevation: 0,
        labelTextStyle: WidgetStateProperty.resolveWith((s) => TextStyle(
              fontSize: 12,
              fontWeight:
                  s.contains(WidgetState.selected) ? FontWeight.w700 : FontWeight.w500,
              color: s.contains(WidgetState.selected) ? x.primary : x.muted,
            )),
        iconTheme: WidgetStateProperty.resolveWith((s) => IconThemeData(
              size: 22,
              color: s.contains(WidgetState.selected) ? x.primary : x.muted,
            )),
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: x.primary,
        unselectedLabelColor: x.muted,
        indicatorColor: x.primary,
        indicatorSize: TabBarIndicatorSize.label,
        dividerColor: x.border,
        tabAlignment: TabAlignment.start,
        labelStyle: text.labelLarge,
        unselectedLabelStyle: text.labelLarge?.copyWith(fontWeight: FontWeight.w500),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: x.surface,
        selectedColor: x.primarySoft,
        side: BorderSide(color: x.border),
        showCheckmark: false,
        labelStyle: text.labelMedium?.copyWith(color: x.textSub),
        secondaryLabelStyle: text.labelMedium?.copyWith(color: x.primary),
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
        shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(Sp.rChip + 2)),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: x.surface,
        surfaceTintColor: Colors.transparent,
        showDragHandle: true,
        dragHandleColor: x.borderStrong,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(Sp.rSheet)),
        ),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: x.surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(16)),
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: x.surface,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(Sp.rCard),
          side: BorderSide(color: x.border),
        ),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: isDark ? x.subtle : x.ink,
        contentTextStyle: text.bodyMedium?.copyWith(color: isDark ? x.text : Colors.white),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Sp.rInput)),
      ),
      listTileTheme: ListTileThemeData(
        iconColor: x.textSub,
        textColor: x.text,
        minVerticalPadding: 10,
        contentPadding: const EdgeInsets.symmetric(horizontal: 16),
      ),
      switchTheme: SwitchThemeData(
        trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
      ),
      progressIndicatorTheme: ProgressIndicatorThemeData(color: x.primary),
    );
  }
}

const _kThemeKey = 'xnk_theme_mode';

class ThemeModeNotifier extends StateNotifier<ThemeMode> {
  ThemeModeNotifier() : super(ThemeMode.system) {
    _load();
  }

  Future<void> _load() async {
    final prefs = await SharedPreferences.getInstance();
    final v = prefs.getString(_kThemeKey);
    if (v == 'dark') state = ThemeMode.dark;
    if (v == 'light') state = ThemeMode.light;
    if (v == 'system') state = ThemeMode.system;
  }

  Future<void> setMode(ThemeMode mode) async {
    HapticFeedback.selectionClick();
    state = mode;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kThemeKey, mode.name);
  }
}

final themeModeProvider =
    StateNotifierProvider<ThemeModeNotifier, ThemeMode>((ref) {
  return ThemeModeNotifier();
});
