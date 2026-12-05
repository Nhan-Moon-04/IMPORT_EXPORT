import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';

class AppColors {
  // Brand & Semantic Palette — "Refined Maritime Minimalism"
  static const ink = Color(0xFF0F172A);
  static const inkDeep = Color(0xFF132238);
  static const cobalt = Color(0xFF2454FF);
  static const cobaltDark = Color(0xFF1A43D8);
  static const cobaltSoft = Color(0xFFEEF3FF);
  static const emerald = Color(0xFF0D9488);
  static const emeraldSoft = Color(0xFFF0FDFA);
  static const amber = Color(0xFFD97706);
  static const amberSoft = Color(0xFFFFFBEB);
  static const amberRow = Color(0xFFFFFCF5);
  static const crimson = Color(0xFFDC2626);
  static const crimsonSoft = Color(0xFFFEF2F2);

  // Light Surfaces
  static const lightCanvas = Color(0xFFF5F7FA);
  static const lightSurface = Color(0xFFFFFFFF);
  static const lightSubtle = Color(0xFFF1F5F9);
  static const lightBorder = Color(0xFFE6ECF4);
  static const lightText = Color(0xFF0F172A);
  static const lightTextSub = Color(0xFF475569);
  static const lightMuted = Color(0xFF64748B);

  // Dark Surfaces — "Obsidian Slate"
  static const darkCanvas = Color(0xFF0A0F1A);
  static const darkSurface = Color(0xFF121A2B);
  static const darkSubtle = Color(0xFF1A2438);
  static const darkBorder = Color(0xFF22304A);
  static const darkText = Color(0xFFF8FAFC);
  static const darkTextSub = Color(0xFFCBD5E1);
  static const darkMuted = Color(0xFF94A3B8);
  static const darkCobalt = Color(0xFF567CFF);
  static const darkAmberRow = Color(0xFF1E1A12);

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
          ? const Color(0xFF1A294D)
          : cobaltSoft;
  static Color emeraldBg(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark
          ? const Color(0xFF0F2D2B)
          : emeraldSoft;
  static Color amberBg(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark
          ? const Color(0xFF2F2410)
          : amberSoft;
  static Color crimsonBg(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark
          ? const Color(0xFF35171A)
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
        secondary: const Color(0xFF14B8A6),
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
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        centerTitle: false,
        titleTextStyle: GoogleFonts.beVietnamPro(
          fontSize: 18,
          fontWeight: FontWeight.w700,
          color: textColor,
          letterSpacing: -0.3,
        ),
        shape: Border(bottom: BorderSide(color: borderColor, width: 0.8)),
      ),
      cardTheme: CardThemeData(
        color: surfaceColor,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(14),
          side: BorderSide(color: borderColor, width: 0.9),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: isDark ? AppColors.darkSubtle : const Color(0xFFF6F8FB),
        isDense: true,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        hintStyle: TextStyle(color: mutedColor, fontSize: 13.5, fontWeight: FontWeight.w400),
        labelStyle: TextStyle(color: subColor, fontSize: 13, fontWeight: FontWeight.w500),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(11),
          borderSide: BorderSide(color: borderColor),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(11),
          borderSide: BorderSide(color: borderColor),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(11),
          borderSide: BorderSide(color: primaryColor, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(11),
          borderSide: const BorderSide(color: AppColors.crimson),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: primaryColor,
          foregroundColor: Colors.white,
          elevation: 0,
          minimumSize: const Size(0, 46),
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
          textStyle: GoogleFonts.beVietnamPro(
            fontSize: 14,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: textColor,
          minimumSize: const Size(0, 42),
          side: BorderSide(color: borderColor),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(11)),
          textStyle: GoogleFonts.beVietnamPro(
            fontSize: 13,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: surfaceColor,
        surfaceTintColor: Colors.transparent,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(22)),
        ),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: isDark ? AppColors.darkSubtle : const Color(0xFFF1F5F9),
        selectedColor: isDark ? const Color(0xFF1A294D) : AppColors.cobaltSoft,
        showCheckmark: false,
        side: BorderSide.none,
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 0),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        labelStyle: GoogleFonts.beVietnamPro(
          fontSize: 12,
          fontWeight: FontWeight.w600,
          color: subColor,
        ),
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: primaryColor,
        unselectedLabelColor: mutedColor,
        indicatorColor: primaryColor,
        indicatorSize: TabBarIndicatorSize.label,
        dividerColor: borderColor,
        labelStyle: GoogleFonts.beVietnamPro(
          fontSize: 13,
          fontWeight: FontWeight.w700,
        ),
        unselectedLabelStyle: GoogleFonts.beVietnamPro(
          fontSize: 13,
          fontWeight: FontWeight.w500,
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
