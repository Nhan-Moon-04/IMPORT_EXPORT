import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';

class AppColors {
  // Light — "Harbor Slate & Signal Cobalt"
  static const ink = Color(0xFF0D1B2A);
  static const cobalt = Color(0xFF1B56FD);
  static const cobaltSoft = Color(0xFFEAF0FF);
  static const emerald = Color(0xFF059669);
  static const emeraldSoft = Color(0xFFECFDF5);
  static const amber = Color(0xFFD97706);
  static const amberSoft = Color(0xFFFFFBEB);
  static const amberRow = Color(0xFFFFFBF2);
  static const crimson = Color(0xFFDC2626);
  static const crimsonSoft = Color(0xFFFEF2F2);

  static const lightCanvas = Color(0xFFF2F5FA);
  static const lightSurface = Color(0xFFFFFFFF);
  static const lightSubtle = Color(0xFFF7F9FC);
  static const lightBorder = Color(0xFFE3E9F2);
  static const lightText = Color(0xFF0F172A);
  static const lightTextSub = Color(0xFF475569);
  static const lightMuted = Color(0xFF64748B);

  // Dark — "Deep Hull"
  static const darkCanvas = Color(0xFF0B1220);
  static const darkSurface = Color(0xFF131D31);
  static const darkSubtle = Color(0xFF1A263D);
  static const darkBorder = Color(0xFF23324D);
  static const darkText = Color(0xFFF8FAFC);
  static const darkTextSub = Color(0xFFCBD5E1);
  static const darkMuted = Color(0xFF94A3B8);
  static const darkCobalt = Color(0xFF4F82FF);
  static const darkAmberRow = Color(0xFF221D13);

  static Color canvas(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark ? darkCanvas : lightCanvas;
  static Color surface(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark ? darkSurface : lightSurface;
  static Color subtle(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark ? darkSubtle : lightSubtle;
  static Color border(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark ? darkBorder : lightBorder;
  static Color text(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark ? darkText : lightText;
  static Color textSub(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark ? darkTextSub : lightTextSub;
  static Color muted(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark ? darkMuted : lightMuted;
  static Color primary(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark ? darkCobalt : cobalt;
  static Color primarySoft(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark
          ? const Color(0xFF1A2D54)
          : cobaltSoft;
  static Color emeraldBg(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark
          ? const Color(0xFF0E2F26)
          : emeraldSoft;
  static Color amberBg(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark
          ? const Color(0xFF33260F)
          : amberSoft;
  static Color crimsonBg(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark
          ? const Color(0xFF3A181A)
          : crimsonSoft;
  static Color pendingRowBg(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark ? darkAmberRow : amberRow;
}

class AppTheme {
  static TextStyle mono({
    double size = 12.5,
    FontWeight weight = FontWeight.w600,
    Color? color,
  }) {
    return GoogleFonts.jetBrainsMono(
      fontSize: size,
      fontWeight: weight,
      color: color,
      fontFeatures: const [FontFeature.tabularFigures()],
    );
  }

  static ThemeData light() {
    final base = ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      colorScheme: ColorScheme.fromSeed(
        seedColor: AppColors.cobalt,
        brightness: Brightness.light,
        primary: AppColors.cobalt,
        secondary: AppColors.emerald,
        error: AppColors.crimson,
        surface: AppColors.lightSurface,
      ),
      scaffoldBackgroundColor: AppColors.lightCanvas,
      dividerColor: AppColors.lightBorder,
    );
    return _customize(base, isDark: false);
  }

  static ThemeData dark() {
    final base = ThemeData(
      useMaterial3: true,
      brightness: Brightness.dark,
      colorScheme: ColorScheme.fromSeed(
        seedColor: AppColors.darkCobalt,
        brightness: Brightness.dark,
        primary: AppColors.darkCobalt,
        secondary: const Color(0xFF10B981),
        error: const Color(0xFFEF4444),
        surface: AppColors.darkSurface,
      ),
      scaffoldBackgroundColor: AppColors.darkCanvas,
      dividerColor: AppColors.darkBorder,
    );
    return _customize(base, isDark: true);
  }

  static ThemeData _customize(ThemeData base, {required bool isDark}) {
    final textColor = isDark ? AppColors.darkText : AppColors.lightText;
    final subColor = isDark ? AppColors.darkTextSub : AppColors.lightTextSub;
    final mutedColor = isDark ? AppColors.darkMuted : AppColors.lightMuted;
    final borderColor = isDark ? AppColors.darkBorder : AppColors.lightBorder;
    final surfaceColor = isDark ? AppColors.darkSurface : AppColors.lightSurface;
    final primaryColor = isDark ? AppColors.darkCobalt : AppColors.cobalt;

    final textTheme = GoogleFonts.beVietnamProTextTheme(base.textTheme).apply(
      bodyColor: textColor,
      displayColor: textColor,
    );

    return base.copyWith(
      textTheme: textTheme,
      appBarTheme: AppBarTheme(
        backgroundColor: surfaceColor,
        foregroundColor: textColor,
        elevation: 0,
        scrolledUnderElevation: 0.5,
        centerTitle: false,
        titleTextStyle: GoogleFonts.beVietnamPro(
          fontSize: 17,
          fontWeight: FontWeight.w700,
          color: textColor,
          letterSpacing: -0.2,
        ),
        shape: Border(bottom: BorderSide(color: borderColor, width: 1)),
      ),
      cardTheme: CardThemeData(
        color: surfaceColor,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: borderColor, width: 1),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: isDark ? AppColors.darkSubtle : AppColors.lightSubtle,
        isDense: true,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        hintStyle: TextStyle(color: mutedColor, fontSize: 13.5),
        labelStyle: TextStyle(color: subColor, fontSize: 13),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: borderColor),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: borderColor),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: primaryColor, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: const BorderSide(color: AppColors.crimson),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: primaryColor,
          foregroundColor: Colors.white,
          minimumSize: const Size(0, 46),
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          textStyle: GoogleFonts.beVietnamPro(
            fontSize: 14,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: textColor,
          minimumSize: const Size(0, 44),
          side: BorderSide(color: borderColor),
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 10),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          textStyle: GoogleFonts.beVietnamPro(
            fontSize: 13.5,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: surfaceColor,
        surfaceTintColor: Colors.transparent,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: surfaceColor,
        surfaceTintColor: Colors.transparent,
        indicatorColor: isDark ? const Color(0xFF1A2D54) : AppColors.cobaltSoft,
        elevation: 0,
        height: 66,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final active = states.contains(WidgetState.selected);
          return GoogleFonts.beVietnamPro(
            fontSize: 11,
            fontWeight: active ? FontWeight.w700 : FontWeight.w500,
            color: active ? primaryColor : mutedColor,
          );
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          final active = states.contains(WidgetState.selected);
          return IconThemeData(
            size: 22,
            color: active ? primaryColor : mutedColor,
          );
        }),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: isDark ? AppColors.darkSubtle : AppColors.lightSubtle,
        selectedColor: isDark ? const Color(0xFF1A2D54) : AppColors.cobaltSoft,
        side: BorderSide(color: borderColor),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        labelStyle: GoogleFonts.beVietnamPro(
          fontSize: 12.5,
          fontWeight: FontWeight.w600,
          color: textColor,
        ),
      ),
    );
  }
}

const _kThemeKey = 'xnk_theme_mode';

class ThemeModeNotifier extends StateNotifier<ThemeMode> {
  ThemeModeNotifier() : super(ThemeMode.light) {
    _load();
  }

  Future<void> _load() async {
    final prefs = await SharedPreferences.getInstance();
    final v = prefs.getString(_kThemeKey);
    if (v == 'dark') state = ThemeMode.dark;
    if (v == 'light') state = ThemeMode.light;
  }

  Future<void> toggle() async {
    await setMode(state == ThemeMode.dark ? ThemeMode.light : ThemeMode.dark);
  }

  Future<void> setMode(ThemeMode mode) async {
    state = mode;
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kThemeKey, mode == ThemeMode.dark ? 'dark' : 'light');
  }
}

final themeModeProvider =
    StateNotifierProvider<ThemeModeNotifier, ThemeMode>((ref) {
  return ThemeModeNotifier();
});
