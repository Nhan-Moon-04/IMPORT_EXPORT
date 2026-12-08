import 'package:flutter/cupertino.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:google_fonts/google_fonts.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// IMEX N — "Precision Harbor Ledger" design tokens (1:1 aligned with Web `variables.css`).
/// Use through `context.c.<token>` (see [XColorsX]). Never hardcode hex in screens.
@immutable
class XColors extends ThemeExtension<XColors> {
  final Color canvas; // Porcelain Ledger / Deep Harbor Slate page background
  final Color surface; // Crisp Paper cards, sheets, inputs on canvas, app bar
  final Color subtle; // Recessed tracks, zebra rows, tinted containers
  final Color border; // Crisp architectural hairline
  final Color borderStrong;
  final Color text;
  final Color textSub;
  final Color muted;
  final Color primary; // Maritime Deep Blue — primary actions & Import
  final Color onPrimary;
  final Color primarySoft;
  final Color export; // Port Teal — Export, Positive & Luồng Xanh
  final Color exportSoft;
  final Color warn; // Signal Ochre — ETA Warning & Luồng Vàng
  final Color warnSoft;
  final Color danger; // Precision Crimson — Critical, Loss & Luồng Đỏ
  final Color onDanger;
  final Color dangerSoft;
  final Color accent; // Executive Indigo — PO/SO, Audit, Announcements
  final Color accentSoft;
  final Color neutral; // Draft / unknown
  final Color neutralSoft;
  final Color ink; // Deep Maritime Navy (Web Sidebar Rail / Login / Command Header)
  final Color heroStart;
  final Color heroEnd;
  final Color cardShadow;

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
    required this.onDanger,
    required this.dangerSoft,
    required this.accent,
    required this.accentSoft,
    required this.neutral,
    required this.neutralSoft,
    required this.ink,
    required this.heroStart,
    required this.heroEnd,
    required this.cardShadow,
  });

  /// Semantic aliases for trade operations.
  Color get import => primary;
  Color get importSoft => primarySoft;
  Color get success => export;
  Color get successSoft => exportSoft;

  static const light = XColors(
    canvas: Color(0xFFEEF2F6),
    surface: Color(0xFFFFFFFF),
    subtle: Color(0xFFF6F8FB),
    border: Color(0xFFDBE2EB),
    borderStrong: Color(0xFFC1CCD9),
    text: Color(0xFF0F172A),
    textSub: Color(0xFF334155),
    muted: Color(0xFF5A6A7E),
    primary: Color(0xFF154D86),
    onPrimary: Color(0xFFFFFFFF),
    primarySoft: Color(0xFFEBF3FB),
    export: Color(0xFF0D736B),
    exportSoft: Color(0xFFE9F6F4),
    warn: Color(0xFFB45309),
    warnSoft: Color(0xFFFEF6E7),
    danger: Color(0xFFBE123C),
    onDanger: Color(0xFFFFFFFF),
    dangerSoft: Color(0xFFFDF0F3),
    accent: Color(0xFF4338CA),
    accentSoft: Color(0xFFEEF2FF),
    neutral: Color(0xFF5A6A7E),
    neutralSoft: Color(0xFFEEF2F7),
    ink: Color(0xFF0C1D33),
    heroStart: Color(0xFF0C1D33),
    heroEnd: Color(0xFF154D86),
    cardShadow: Color(0x0B0C1D33),
  );

  static const dark = XColors(
    canvas: Color(0xFF0B1220),
    surface: Color(0xFF111B2E),
    subtle: Color(0xFF162338),
    border: Color(0xFF22324B),
    borderStrong: Color(0xFF324766),
    text: Color(0xFFF1F5F9),
    textSub: Color(0xFFCBD5E1),
    muted: Color(0xFF93A6BE),
    primary: Color(0xFF58AAF0),
    onPrimary: Color(0xFF071525),
    primarySoft: Color(0xFF162A44),
    export: Color(0xFF2DD4BF),
    exportSoft: Color(0xFF0E2F34),
    warn: Color(0xFFF59E0B),
    warnSoft: Color(0xFF352610),
    danger: Color(0xFFFB7185),
    onDanger: Color(0xFF2A0610),
    dangerSoft: Color(0xFF3A1623),
    accent: Color(0xFF818CF8),
    accentSoft: Color(0xFF1E2248),
    neutral: Color(0xFF93A6BE),
    neutralSoft: Color(0xFF182438),
    ink: Color(0xFF08111F),
    heroStart: Color(0xFF08111F),
    heroEnd: Color(0xFF132C4C),
    cardShadow: Color(0x3D000000),
  );

  @override
  XColors copyWith({
    Color? canvas,
    Color? surface,
    Color? subtle,
    Color? border,
    Color? borderStrong,
    Color? text,
    Color? textSub,
    Color? muted,
    Color? primary,
    Color? onPrimary,
    Color? primarySoft,
    Color? export,
    Color? exportSoft,
    Color? warn,
    Color? warnSoft,
    Color? danger,
    Color? onDanger,
    Color? dangerSoft,
    Color? accent,
    Color? accentSoft,
    Color? neutral,
    Color? neutralSoft,
    Color? ink,
    Color? heroStart,
    Color? heroEnd,
    Color? cardShadow,
  }) =>
      XColors(
        canvas: canvas ?? this.canvas,
        surface: surface ?? this.surface,
        subtle: subtle ?? this.subtle,
        border: border ?? this.border,
        borderStrong: borderStrong ?? this.borderStrong,
        text: text ?? this.text,
        textSub: textSub ?? this.textSub,
        muted: muted ?? this.muted,
        primary: primary ?? this.primary,
        onPrimary: onPrimary ?? this.onPrimary,
        primarySoft: primarySoft ?? this.primarySoft,
        export: export ?? this.export,
        exportSoft: exportSoft ?? this.exportSoft,
        warn: warn ?? this.warn,
        warnSoft: warnSoft ?? this.warnSoft,
        danger: danger ?? this.danger,
        onDanger: onDanger ?? this.onDanger,
        dangerSoft: dangerSoft ?? this.dangerSoft,
        accent: accent ?? this.accent,
        accentSoft: accentSoft ?? this.accentSoft,
        neutral: neutral ?? this.neutral,
        neutralSoft: neutralSoft ?? this.neutralSoft,
        ink: ink ?? this.ink,
        heroStart: heroStart ?? this.heroStart,
        heroEnd: heroEnd ?? this.heroEnd,
        cardShadow: cardShadow ?? this.cardShadow,
      );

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
      onDanger: l(onDanger, other.onDanger),
      dangerSoft: l(dangerSoft, other.dangerSoft),
      accent: l(accent, other.accent),
      accentSoft: l(accentSoft, other.accentSoft),
      neutral: l(neutral, other.neutral),
      neutralSoft: l(neutralSoft, other.neutralSoft),
      ink: l(ink, other.ink),
      heroStart: l(heroStart, other.heroStart),
      heroEnd: l(heroEnd, other.heroEnd),
      cardShadow: l(cardShadow, other.cardShadow),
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

/// Spacing (4/8 rhythm) and disciplined ERP radius tokens.
class Sp {
  static const double xs = 4, sm = 8, md = 12, lg = 16, xl = 24, xxl = 32;
  static const double rCard = 12, rInput = 10, rChip = 6, rSheet = 20;
  static const page = EdgeInsets.fromLTRB(16, 12, 16, 28);

  /// Responsive breakpoint helpers.
  static bool isTablet(BuildContext context) => MediaQuery.sizeOf(context).width >= 720;
  static double contentMaxWidth(BuildContext context) => isTablet(context) ? 1040 : double.infinity;
}

class AppTheme {
  /// Tabular numeric style so columns of currency & weights align cleanly.
  static TextStyle num({
    double size = 14,
    FontWeight weight = FontWeight.w600,
    Color? color,
    double? letterSpacing,
  }) =>
      GoogleFonts.plusJakartaSans(
        fontSize: size,
        fontWeight: weight,
        color: color,
        letterSpacing: letterSpacing ?? -0.15,
        fontFeatures: const [FontFeature.tabularFigures()],
      );

  /// Crisp monospace token style for shipment codes, SKUs, HS codes, B/L, Containers.
  static TextStyle mono({
    double size = 13,
    FontWeight weight = FontWeight.w600,
    Color? color,
  }) =>
      GoogleFonts.jetBrainsMono(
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
      onError: x.onDanger,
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
          headlineSmall: GoogleFonts.plusJakartaSans(
            fontSize: 22,
            fontWeight: FontWeight.w700,
            height: 1.25,
            letterSpacing: -0.3,
          ),
          titleLarge: GoogleFonts.plusJakartaSans(
            fontSize: 18.5,
            fontWeight: FontWeight.w700,
            height: 1.3,
            letterSpacing: -0.2,
          ),
          titleMedium: GoogleFonts.plusJakartaSans(
            fontSize: 15.5,
            fontWeight: FontWeight.w700,
            height: 1.35,
            letterSpacing: -0.1,
          ),
          titleSmall: GoogleFonts.plusJakartaSans(
            fontSize: 13.5,
            fontWeight: FontWeight.w700,
            height: 1.35,
          ),
          bodyLarge: GoogleFonts.beVietnamPro(fontSize: 15.5, height: 1.5),
          bodyMedium: GoogleFonts.beVietnamPro(fontSize: 14, height: 1.45),
          bodySmall: GoogleFonts.beVietnamPro(fontSize: 12.5, height: 1.4),
          labelLarge: GoogleFonts.beVietnamPro(fontSize: 13.5, fontWeight: FontWeight.w600),
          labelMedium: GoogleFonts.beVietnamPro(fontSize: 12, fontWeight: FontWeight.w600),
          labelSmall: GoogleFonts.beVietnamPro(fontSize: 11.5, fontWeight: FontWeight.w500),
        )
        .apply(bodyColor: x.text, displayColor: x.text);

    OutlineInputBorder ob(Color c, [double w = 1]) => OutlineInputBorder(
          borderRadius: BorderRadius.circular(Sp.rInput),
          borderSide: BorderSide(color: c, width: w),
        );

    return base.copyWith(
      textTheme: text,
      splashFactory: InkSparkle.splashFactory,
      pageTransitionsTheme: const PageTransitionsTheme(
        builders: {
          TargetPlatform.android: CupertinoPageTransitionsBuilder(),
          TargetPlatform.iOS: CupertinoPageTransitionsBuilder(),
          TargetPlatform.windows: FadeUpwardsPageTransitionsBuilder(),
        },
      ),
      appBarTheme: AppBarTheme(
        backgroundColor: x.surface,
        foregroundColor: x.text,
        elevation: 0,
        scrolledUnderElevation: 0.5,
        surfaceTintColor: Colors.transparent,
        shadowColor: x.border,
        centerTitle: false,
        titleSpacing: 16,
        toolbarHeight: 54,
        shape: Border(bottom: BorderSide(color: x.border.withValues(alpha: 0.75), width: 0.8)),
        systemOverlayStyle: isDark
            ? SystemUiOverlayStyle.light.copyWith(statusBarColor: Colors.transparent)
            : SystemUiOverlayStyle.dark.copyWith(statusBarColor: Colors.transparent),
        titleTextStyle: text.titleLarge?.copyWith(color: x.text),
        iconTheme: IconThemeData(color: x.text, size: 21),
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
        fillColor: x.surface,
        isDense: true,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 13),
        labelStyle: TextStyle(color: x.textSub, fontSize: 13.5),
        floatingLabelStyle: TextStyle(color: x.primary, fontSize: 13.5, fontWeight: FontWeight.w600),
        hintStyle: TextStyle(color: x.muted, fontSize: 13.5),
        helperStyle: TextStyle(color: x.muted, fontSize: 12),
        errorStyle: TextStyle(color: x.danger, fontSize: 12),
        prefixIconColor: x.muted,
        suffixIconColor: x.muted,
        border: ob(x.border),
        enabledBorder: ob(x.border),
        focusedBorder: ob(x.primary, 1.5),
        errorBorder: ob(x.danger),
        focusedErrorBorder: ob(x.danger, 1.5),
        disabledBorder: ob(x.border.withValues(alpha: 0.55)),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: x.primary,
          foregroundColor: x.onPrimary,
          minimumSize: const Size(64, 46),
          padding: const EdgeInsets.symmetric(horizontal: 18),
          elevation: 0,
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Sp.rInput)),
          textStyle: text.labelLarge,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          foregroundColor: x.text,
          backgroundColor: x.surface,
          minimumSize: const Size(64, 46),
          padding: const EdgeInsets.symmetric(horizontal: 16),
          side: BorderSide(color: x.borderStrong),
          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Sp.rInput)),
          textStyle: text.labelLarge,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: x.primary,
          minimumSize: const Size(44, 40),
          textStyle: text.labelLarge,
        ),
      ),
      iconButtonTheme: IconButtonThemeData(
        style: IconButton.styleFrom(
          minimumSize: const Size(44, 44),
          tapTargetSize: MaterialTapTargetSize.padded,
        ),
      ),
      floatingActionButtonTheme: FloatingActionButtonThemeData(
        backgroundColor: x.primary,
        foregroundColor: x.onPrimary,
        elevation: 2,
        extendedTextStyle: text.labelLarge,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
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
        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Sp.rChip + 2)),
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
        elevation: 6,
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

final themeModeProvider = StateNotifierProvider<ThemeModeNotifier, ThemeMode>((ref) {
  return ThemeModeNotifier();
});
