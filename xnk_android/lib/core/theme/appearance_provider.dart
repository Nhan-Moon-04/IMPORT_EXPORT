import 'dart:io';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// Font family presets available in local Appearance Settings (zero backend impact).
enum AppFontStyle {
  inter('inter', 'Inter', 'Hiện đại, sắc nét'),
  beVietnam('beVietnam', 'Be Vietnam Pro', 'Mềm mại, tối ưu tiếng Việt'),
  jakarta('jakarta', 'Plus Jakarta Sans', 'Hình học, thanh lịch');

  final String key;
  final String label;
  final String subtitle;
  const AppFontStyle(this.key, this.label, this.subtitle);

  static AppFontStyle fromKey(String? k) =>
      values.firstWhere((e) => e.key == k, orElse: () => AppFontStyle.inter);
}

/// Phone bottom navigation bar style.
enum AppNavStyle {
  floating('floating', 'Nổi (Floating Pill)', 'Thanh nổi bo tròn hiện đại'),
  docked('docked', 'Cố định (Classic)', 'Thanh đáy liền mạch gọn gàng');

  final String key;
  final String label;
  final String subtitle;
  const AppNavStyle(this.key, this.label, this.subtitle);

  static AppNavStyle fromKey(String? k) =>
      values.firstWhere((e) => e.key == k, orElse: () => AppNavStyle.floating);
}

/// Home & Login curved header background mode.
enum HeaderBackdropMode {
  sync('sync', 'Đồng bộ màu chủ đạo'),
  color('color', 'Màu gradient riêng'),
  image('image', 'Ảnh nền tuỳ chỉnh');

  final String key;
  final String label;
  const HeaderBackdropMode(this.key, this.label);

  static HeaderBackdropMode fromKey(String? k) =>
      values.firstWhere((e) => e.key == k, orElse: () => HeaderBackdropMode.sync);
}

@immutable
class AppearanceState {
  static const Color defaultPrimary = Color(0xFF1A6BFF);

  final ThemeMode themeMode;
  final int primaryColorValue;
  final HeaderBackdropMode headerMode;
  final int headerColorValue;
  final String? headerImagePath;
  final AppFontStyle fontStyle;
  final AppNavStyle navStyle;
  final bool compactCards;
  final bool hideAmounts;

  const AppearanceState({
    this.themeMode = ThemeMode.light,
    this.primaryColorValue = 0xFF1A6BFF,
    this.headerMode = HeaderBackdropMode.sync,
    this.headerColorValue = 0xFF1A6BFF,
    this.headerImagePath,
    this.fontStyle = AppFontStyle.inter,
    this.navStyle = AppNavStyle.floating,
    this.compactCards = false,
    this.hideAmounts = false,
  });

  Color get primaryColor => Color(primaryColorValue | 0xFF000000);
  Color get headerColor => Color(headerColorValue | 0xFF000000);

  String get primaryHex => formatHex(primaryColor);
  String get headerHex => formatHex(headerColor);

  bool get hasHeaderImage =>
      headerMode == HeaderBackdropMode.image &&
      headerImagePath != null &&
      headerImagePath!.isNotEmpty &&
      File(headerImagePath!).existsSync();

  /// Active 3-stop header gradient [deep, dark, base] for Home, Login & Profile banner.
  List<Color> get headerGradient {
    final base = headerMode == HeaderBackdropMode.color ? headerColor : primaryColor;
    return buildGradient3(base);
  }

  String get headerSummary {
    if (hasHeaderImage) return 'Ảnh nền tuỳ chỉnh';
    if (headerMode == HeaderBackdropMode.color) return 'Màu riêng · $headerHex';
    return 'Đồng bộ màu chủ đạo';
  }

  static String formatHex(Color color) =>
      '#${(color.toARGB32() & 0xFFFFFF).toRadixString(16).padLeft(6, '0').toUpperCase()}';

  /// Derives a rich 3-stop gradient [deep, dark, base] from any accent color.
  static List<Color> buildGradient3(Color base) {
    final hsl = HSLColor.fromColor(base);
    final dark = hsl.withLightness((hsl.lightness - 0.13).clamp(0.08, 0.68)).toColor();
    final deep = hsl.withLightness((hsl.lightness - 0.22).clamp(0.06, 0.56)).toColor();
    return [deep, dark, base];
  }

  /// Derives a sleek 2-stop gradient [dark, base] for CTAs and badges.
  static List<Color> buildGradient2(Color base) {
    final hsl = HSLColor.fromColor(base);
    final dark = hsl.withLightness((hsl.lightness - 0.14).clamp(0.08, 0.65)).toColor();
    return [dark, base];
  }

  AppearanceState copyWith({
    ThemeMode? themeMode,
    int? primaryColorValue,
    HeaderBackdropMode? headerMode,
    int? headerColorValue,
    String? headerImagePath,
    bool clearHeaderImage = false,
    AppFontStyle? fontStyle,
    AppNavStyle? navStyle,
    bool? compactCards,
    bool? hideAmounts,
  }) =>
      AppearanceState(
        themeMode: themeMode ?? this.themeMode,
        primaryColorValue: primaryColorValue ?? this.primaryColorValue,
        headerMode: headerMode ?? this.headerMode,
        headerColorValue: headerColorValue ?? this.headerColorValue,
        headerImagePath: clearHeaderImage ? null : (headerImagePath ?? this.headerImagePath),
        fontStyle: fontStyle ?? this.fontStyle,
        navStyle: navStyle ?? this.navStyle,
        compactCards: compactCards ?? this.compactCards,
        hideAmounts: hideAmounts ?? this.hideAmounts,
      );
}

class AppearanceNotifier extends StateNotifier<AppearanceState> {
  static const _kThemeMode = 'xnk_theme_mode';
  static const _kPrimaryColor = 'xnk_primary_color';
  static const _kHeaderMode = 'xnk_header_mode';
  static const _kHeaderColor = 'xnk_header_color';
  static const _kHeaderImagePath = 'xnk_header_image_path';
  static const _kFontStyle = 'xnk_font_style';
  static const _kNavStyle = 'xnk_nav_style';
  static const _kCompactCards = 'xnk_compact_cards';
  static const _kHideAmounts = 'xnk_hide_amounts';

  AppearanceNotifier() : super(const AppearanceState()) {
    _load();
  }

  Future<void> _load() async {
    final prefs = await SharedPreferences.getInstance();
    final modeStr = prefs.getString(_kThemeMode);
    final mode = switch (modeStr) {
      'dark' => ThemeMode.dark,
      'system' => ThemeMode.system,
      _ => ThemeMode.light,
    };
    final primary = prefs.getInt(_kPrimaryColor) ?? AppearanceState.defaultPrimary.toARGB32();
    var headerMode = HeaderBackdropMode.fromKey(prefs.getString(_kHeaderMode));
    final headerColor = prefs.getInt(_kHeaderColor) ?? primary;
    final headerImg = prefs.getString(_kHeaderImagePath);
    if (headerMode == HeaderBackdropMode.image &&
        (headerImg == null || headerImg.isEmpty || !File(headerImg).existsSync())) {
      headerMode = HeaderBackdropMode.sync;
    }

    state = AppearanceState(
      themeMode: mode,
      primaryColorValue: primary | 0xFF000000,
      headerMode: headerMode,
      headerColorValue: headerColor | 0xFF000000,
      headerImagePath: headerImg,
      fontStyle: AppFontStyle.fromKey(prefs.getString(_kFontStyle)),
      navStyle: AppNavStyle.fromKey(prefs.getString(_kNavStyle)),
      compactCards: prefs.getBool(_kCompactCards) ?? false,
      hideAmounts: prefs.getBool(_kHideAmounts) ?? false,
    );
  }

  Future<void> setThemeMode(ThemeMode mode) async {
    HapticFeedback.selectionClick();
    state = state.copyWith(themeMode: mode);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kThemeMode, mode.name);
  }

  Future<void> setPrimaryColor(Color color) async {
    HapticFeedback.selectionClick();
    final argb = color.toARGB32() | 0xFF000000;
    state = state.copyWith(primaryColorValue: argb);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setInt(_kPrimaryColor, argb);
  }

  Future<void> setHeaderSync() async {
    HapticFeedback.selectionClick();
    state = state.copyWith(headerMode: HeaderBackdropMode.sync);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kHeaderMode, HeaderBackdropMode.sync.key);
  }

  Future<void> setHeaderColor(Color color) async {
    HapticFeedback.selectionClick();
    final argb = color.toARGB32() | 0xFF000000;
    state = state.copyWith(
      headerMode: HeaderBackdropMode.color,
      headerColorValue: argb,
    );
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kHeaderMode, HeaderBackdropMode.color.key);
    await prefs.setInt(_kHeaderColor, argb);
  }

  Future<void> setHeaderImage(String path) async {
    HapticFeedback.selectionClick();
    final oldPath = state.headerImagePath;
    state = state.copyWith(
      headerMode: HeaderBackdropMode.image,
      headerImagePath: path,
    );
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kHeaderMode, HeaderBackdropMode.image.key);
    await prefs.setString(_kHeaderImagePath, path);
    if (oldPath != null && oldPath != path) {
      try {
        final f = File(oldPath);
        if (await f.exists()) await f.delete();
      } catch (_) {}
    }
  }

  Future<void> clearHeaderImage() async {
    final oldPath = state.headerImagePath;
    state = state.copyWith(
      headerMode: HeaderBackdropMode.sync,
      clearHeaderImage: true,
    );
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kHeaderMode, HeaderBackdropMode.sync.key);
    await prefs.remove(_kHeaderImagePath);
    if (oldPath != null) {
      try {
        final f = File(oldPath);
        if (await f.exists()) await f.delete();
      } catch (_) {}
    }
  }

  Future<void> setFontStyle(AppFontStyle style) async {
    HapticFeedback.selectionClick();
    state = state.copyWith(fontStyle: style);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kFontStyle, style.key);
  }

  Future<void> setNavStyle(AppNavStyle style) async {
    HapticFeedback.selectionClick();
    state = state.copyWith(navStyle: style);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setString(_kNavStyle, style.key);
  }

  Future<void> setCompactCards(bool compact) async {
    HapticFeedback.selectionClick();
    state = state.copyWith(compactCards: compact);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kCompactCards, compact);
  }

  Future<void> toggleHideAmounts() async {
    HapticFeedback.selectionClick();
    final next = !state.hideAmounts;
    state = state.copyWith(hideAmounts: next);
    final prefs = await SharedPreferences.getInstance();
    await prefs.setBool(_kHideAmounts, next);
  }

  Future<void> resetDefaults() async {
    HapticFeedback.mediumImpact();
    final oldPath = state.headerImagePath;
    state = const AppearanceState();
    final prefs = await SharedPreferences.getInstance();
    for (final k in [
      _kThemeMode,
      _kPrimaryColor,
      _kHeaderMode,
      _kHeaderColor,
      _kHeaderImagePath,
      _kFontStyle,
      _kNavStyle,
      _kCompactCards,
      _kHideAmounts,
    ]) {
      await prefs.remove(k);
    }
    if (oldPath != null) {
      try {
        final f = File(oldPath);
        if (await f.exists()) await f.delete();
      } catch (_) {}
    }
  }
}

final appearanceProvider = StateNotifierProvider<AppearanceNotifier, AppearanceState>((ref) {
  return AppearanceNotifier();
});
