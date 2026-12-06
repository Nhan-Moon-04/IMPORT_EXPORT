import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// IMEX N — Precision Harbor Ledger Design Tokens (Synced 1:1 with Web ERP)
class AppColors {
  // Signature Maritime Brand Anchors
  static const navy = Color(0xFF0C1D33); // Signature Deep Maritime Navy
  static const navyDeep = Color(0xFF08111F); // Dark-mode shell header
  static const navySurface = Color(0xFF122844);
  static const navyBorder = Color(0xFF213A59);

  // Legacy aliases preserved for zero regressions across screens
  static const ink = navy;
  static const inkDeep = navySurface;

  // Maritime Ocean — Primary & Import
  static const ocean = Color(0xFF154D86);
  static const oceanDark = Color(0xFF0E3A68);
  static const oceanSoft = Color(0xFFEBF3FB);
  static const cobalt = ocean;
  static const cobaltDark = oceanDark;
  static const cobaltSoft = oceanSoft;

  // Dark Mode Primary Accent (text/links/icons) vs Filled CTA Button
  static const darkOcean = Color(0xFF58AAF0);
  static const darkOceanFill = Color(0xFF1D63A8);
  static const darkCobalt = darkOcean;

  // Port Teal — Export, Positive & Luồng Xanh
  static const emerald = Color(0xFF0D736B);
  static const emeraldDark = Color(0xFF095953);
  static const emeraldSoft = Color(0xFFE9F6F4);
  static const darkTeal = Color(0xFF2DD4BF);

  // Signal Ochre — ETA Warning, Open Shipment & Luồng Vàng
  static const amber = Color(0xFFB45309);
  static const amberSoft = Color(0xFFFEF6E7);
  static const amberRow = Color(0xFFFFFDF7);
  static const darkAmber = Color(0xFFF59E0B);
  static const darkAmberRow = Color(0xFF1B1B15);

  // Precision Crimson — Critical, Loss & Luồng Đỏ
  static const crimson = Color(0xFFBE123C);
  static const crimsonSoft = Color(0xFFFDF0F3);
  static const darkCrimson = Color(0xFFFB7185);

  // Light Workspace Surfaces ("Porcelain Ledger & Crisp Paper")
  static const lightCanvas = Color(0xFFEEF2F6);
  static const lightSurface = Color(0xFFFFFFFF);
  static const lightSubtle = Color(0xFFF4F7FA);
  static const lightTray = Color(0xFFE4ECF4);
  static const lightBorder = Color(0xFFDBE2EB);
  static const lightBorderStrong = Color(0xFFC1CCD9);
  static const lightText = Color(0xFF0F172A);
  static const lightTextSub = Color(0xFF334155);
  static const lightMuted = Color(0xFF5A6A7E);

  // Dark Workspace Surfaces ("Deep Harbor Slate")
  static const darkCanvas = Color(0xFF0B1220);
  static const darkSurface = Color(0xFF111B2E);
  static const darkSubtle = Color(0xFF162338);
  static const darkTray = Color(0xFF0E1728);
  static const darkBorder = Color(0xFF22324B);
  static const darkBorderStrong = Color(0xFF324766);
  static const darkText = Color(0xFFF1F5F9);
  static const darkTextSub = Color(0xFFCBD5E1);
  static const darkMuted = Color(0xFF93A6BE);

  static bool isDark(BuildContext ctx) =>
      Theme.of(ctx).brightness == Brightness.dark;

  static Color canvas(BuildContext ctx) =>
      isDark(ctx) ? darkCanvas : lightCanvas;
  static Color surface(BuildContext ctx) =>
      isDark(ctx) ? darkSurface : lightSurface;
  static Color subtle(BuildContext ctx) =>
      isDark(ctx) ? darkSubtle : lightSubtle;
  static Color tray(BuildContext ctx) => isDark(ctx) ? darkTray : lightTray;
  static Color border(BuildContext ctx) =>
      isDark(ctx) ? darkBorder : lightBorder;
  static Color borderStrong(BuildContext ctx) =>
      isDark(ctx) ? darkBorderStrong : lightBorderStrong;
  static Color text(BuildContext ctx) => isDark(ctx) ? darkText : lightText;
  static Color textSub(BuildContext ctx) =>
      isDark(ctx) ? darkTextSub : lightTextSub;
  static Color muted(BuildContext ctx) => isDark(ctx) ? darkMuted : lightMuted;

  /// Primary interactive accent (links, icons, active tabs, highlights)
  static Color primary(BuildContext ctx) => isDark(ctx) ? darkOcean : ocean;

  /// Primary solid button background (high contrast with pure #FFFFFF ink in both modes)
  static Color primaryButton(BuildContext ctx) =>
      isDark(ctx) ? darkOceanFill : ocean;

  /// Header navy bar (consistent brand authority in both Light & Dark)
  static Color shellHeader(BuildContext ctx) => isDark(ctx) ? navyDeep : navy;

  static Color primarySoft(BuildContext ctx) => isDark(ctx)
      ? darkOcean.withValues(alpha: 0.16)
      : oceanSoft;

  static Color teal(BuildContext ctx) => isDark(ctx) ? darkTeal : emerald;
  static Color emeraldBg(BuildContext ctx) => isDark(ctx)
      ? darkTeal.withValues(alpha: 0.15)
      : emeraldSoft;

  static Color ochre(BuildContext ctx) => isDark(ctx) ? darkAmber : amber;
  static Color amberBg(BuildContext ctx) => isDark(ctx)
      ? darkAmber.withValues(alpha: 0.15)
      : amberSoft;

  static Color danger(BuildContext ctx) => isDark(ctx) ? darkCrimson : crimson;
  static Color crimsonBg(BuildContext ctx) => isDark(ctx)
      ? darkCrimson.withValues(alpha: 0.16)
      : crimsonSoft;

  static Color pendingRowBg(BuildContext ctx) =>
      isDark(ctx) ? darkAmberRow : amberRow;

  /// Adapts static semantic colors for crisp contrast on dark surfaces
  static Color adaptive(BuildContext ctx, Color c) {
    if (!isDark(ctx)) return c;
    if (c == ocean || c == cobalt) return darkOcean;
    if (c == emerald) return darkTeal;
    if (c == amber) return darkAmber;
    if (c == crimson) return darkCrimson;
    return c;
  }
}

class AppTheme {
  static TextStyle display({
    double size = 20,
    FontWeight weight = FontWeight.w800,
    Color? color,
    double letterSpacing = -0.35,
  }) {
    return GoogleFonts.plusJakartaSans(
      fontSize: size,
      fontWeight: weight,
      color: color,
      letterSpacing: letterSpacing,
    );
  }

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
      colorScheme: const ColorScheme.light(
        primary: AppColors.ocean,
        onPrimary: Colors.white,
        primaryContainer: AppColors.oceanSoft,
        onPrimaryContainer: AppColors.ocean,
        secondary: AppColors.emerald,
        onSecondary: Colors.white,
        secondaryContainer: AppColors.emeraldSoft,
        onSecondaryContainer: AppColors.emerald,
        error: AppColors.crimson,
        onError: Colors.white,
        surface: AppColors.lightSurface,
        onSurface: AppColors.lightText,
        surfaceContainerHighest: AppColors.lightSubtle,
        outline: AppColors.lightBorder,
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
      colorScheme: const ColorScheme.dark(
        primary: AppColors.darkOcean,
        onPrimary: Colors.white,
        primaryContainer: Color(0xFF172C47),
        onPrimaryContainer: AppColors.darkOcean,
        secondary: AppColors.darkTeal,
        onSecondary: AppColors.navyDeep,
        secondaryContainer: Color(0xFF0E2C2C),
        onSecondaryContainer: AppColors.darkTeal,
        error: AppColors.darkCrimson,
        onError: Colors.white,
        surface: AppColors.darkSurface,
        onSurface: AppColors.darkText,
        surfaceContainerHighest: AppColors.darkSubtle,
        outline: AppColors.darkBorder,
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
    final surfaceColor =
        isDark ? AppColors.darkSurface : AppColors.lightSurface;
    final subtleColor = isDark ? AppColors.darkSubtle : AppColors.lightSubtle;
    final primaryAccent = isDark ? AppColors.darkOcean : AppColors.ocean;
    final primaryBtn = isDark ? AppColors.darkOceanFill : AppColors.ocean;

    final textTheme = GoogleFonts.beVietnamProTextTheme(base.textTheme).apply(
      bodyColor: textColor,
      displayColor: textColor,
    );

    return base.copyWith(
      textTheme: textTheme,
      splashFactory: InkSparkle.splashFactory,
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: FadeForwardsPageTransitionsBuilder(),
          TargetPlatform.iOS: FadeForwardsPageTransitionsBuilder(),
          TargetPlatform.windows: FadeUpwardsPageTransitionsBuilder(),
        },
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: isDark ? AppColors.navyDeep : AppColors.navy,
        foregroundColor: Colors.white,
        iconTheme: const IconThemeData(color: Colors.white, size: 21),
        actionsIconTheme: const IconThemeData(color: Colors.white, size: 20),
        elevation: 0,
        scrolledUnderElevation: 0,
        surfaceTintColor: Colors.transparent,
        centerTitle: false,
        systemOverlayStyle: const SystemUiOverlayStyle(
          statusBarColor: Colors.transparent,
          statusBarIconBrightness: Brightness.light,
          statusBarBrightness: Brightness.dark,
        ),
        titleTextStyle: GoogleFonts.plusJakartaSans(
          fontSize: 17,
          fontWeight: FontWeight.w700,
          color: Colors.white,
          letterSpacing: -0.25,
        ),
      ),
      cardTheme: CardThemeData(
        color: surfaceColor,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: borderColor, width: 0.9),
        ),
      ),
      dividerTheme: DividerThemeData(
        color: borderColor,
        thickness: 0.8,
        space: 1,
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: isDark ? AppColors.darkSubtle : const Color(0xFFF7F9FC),
        isDense: true,
        contentPadding:
            const EdgeInsets.symmetric(horizontal: 13, vertical: 12.5),
        hintStyle: TextStyle(
          color: mutedColor.withValues(alpha: 0.85),
          fontSize: 13.2,
          fontWeight: FontWeight.w400,
        ),
        labelStyle: TextStyle(
          color: subColor,
          fontSize: 12.8,
          fontWeight: FontWeight.w600,
        ),
        floatingLabelStyle: TextStyle(
          color: primaryAccent,
          fontSize: 12.5,
          fontWeight: FontWeight.w700,
        ),
        prefixIconColor: mutedColor,
        suffixIconColor: mutedColor,
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: borderColor, width: 1),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: borderColor, width: 1),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: primaryAccent, width: 1.5),
        ),
        disabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(color: borderColor.withValues(alpha: 0.65)),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(
            color: isDark ? AppColors.darkCrimson : AppColors.crimson,
          ),
        ),
        focusedErrorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(10),
          borderSide: BorderSide(
            color: isDark ? AppColors.darkCrimson : AppColors.crimson,
            width: 1.5,
          ),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: primaryBtn,
          foregroundColor: Colors.white,
          disabledBackgroundColor:
              isDark ? const Color(0xFF1F3047) : const Color(0xFFC7D3E2),
          disabledForegroundColor:
              isDark ? const Color(0xFF6B809B) : Colors.white,
          elevation: 0,
          minimumSize: const Size(0, 46),
          padding: const EdgeInsets.symmetric(horizontal: 18, vertical: 12),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          textStyle: GoogleFonts.beVietnamPro(
            fontSize: 13.8,
            fontWeight: FontWeight.w700,
          ),
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: textColor,
          backgroundColor: surfaceColor,
          minimumSize: const Size(0, 44),
          side: BorderSide(color: borderColor, width: 1),
          padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(10)),
          textStyle: GoogleFonts.beVietnamPro(
            fontSize: 13.2,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: primaryAccent,
          textStyle: GoogleFonts.beVietnamPro(
            fontSize: 13,
            fontWeight: FontWeight.w600,
          ),
        ),
      ),
      switchTheme: SwitchThemeData(
        thumbColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return Colors.white;
          return isDark ? const Color(0xFFCBD5E1) : Colors.white;
        }),
        trackColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return primaryBtn;
          return isDark ? const Color(0xFF283A56) : const Color(0xFFCBD5E1);
        }),
        trackOutlineColor: WidgetStateProperty.all(Colors.transparent),
      ),
      checkboxTheme: CheckboxThemeData(
        fillColor: WidgetStateProperty.resolveWith((states) {
          if (states.contains(WidgetState.selected)) return primaryBtn;
          return Colors.transparent;
        }),
        side: BorderSide(color: mutedColor, width: 1.4),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(4)),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: surfaceColor,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: borderColor, width: 0.9),
        ),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: surfaceColor,
        surfaceTintColor: Colors.transparent,
        dragHandleColor: isDark ? const Color(0xFF3A4E6E) : const Color(0xFFCBD5E1),
        dragHandleSize: const Size(38, 4),
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(20)),
        ),
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: surfaceColor,
        surfaceTintColor: Colors.transparent,
        elevation: 6,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(12),
          side: BorderSide(color: borderColor, width: 0.9),
        ),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: subtleColor,
        selectedColor: isDark
            ? AppColors.darkOcean.withValues(alpha: 0.2)
            : AppColors.oceanSoft,
        showCheckmark: false,
        side: BorderSide(color: borderColor, width: 0.8),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 2),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
        labelStyle: GoogleFonts.beVietnamPro(
          fontSize: 12.2,
          fontWeight: FontWeight.w600,
          color: subColor,
        ),
      ),
      tabBarTheme: TabBarThemeData(
        labelColor: Colors.white,
        unselectedLabelColor: Colors.white.withValues(alpha: 0.65),
        indicatorColor: const Color(0xFF5CB5F7),
        indicatorSize: TabBarIndicatorSize.label,
        indicator: const UnderlineTabIndicator(
          borderSide: BorderSide(color: Color(0xFF5CB5F7), width: 2.5),
        ),
        dividerColor: Colors.white.withValues(alpha: 0.12),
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
    HapticFeedback.selectionClick();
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
