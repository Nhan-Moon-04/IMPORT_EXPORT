import 'dart:convert';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';
import '../../core/network/api_client.dart';
import '../../core/utils/formatters.dart';

enum AuthStatus { checking, authenticated, unauthenticated }

class AuthState {
  final AuthStatus status;
  final Map<String, dynamic>? user;
  final String? error;
  final bool loading;

  const AuthState({
    this.status = AuthStatus.checking,
    this.user,
    this.error,
    this.loading = false,
  });

  String get fullName => safeStr(user?['fullName'], 'Người dùng');
  String get username => safeStr(user?['username']);
  String get email => safeStr(user?['email']);
  String get roleName => safeStr(user?['roleName'], 'Staff');
  bool get isAdmin => roleName.toLowerCase() == 'admin';

  String get roleLabel => switch (roleName.toLowerCase()) {
        'admin' => 'Quản trị viên',
        'accountant' => 'Kế toán',
        'importexport' => 'Xuất nhập khẩu',
        'staff' => 'Nhân viên',
        'worker' => 'Người lao động',
        _ => roleName,
      };

  String get initials {
    final parts = fullName.trim().split(RegExp(r'\s+')).where((e) => e.isNotEmpty).toList();
    if (parts.isEmpty) return 'U';
    if (parts.length == 1) return parts.first.substring(0, 1).toUpperCase();
    return (parts[parts.length - 2].substring(0, 1) + parts.last.substring(0, 1)).toUpperCase();
  }

  /// RBAC check mirroring the backend filter: Admin passes everything;
  /// any action other than view also requires canView on the module.
  bool can(String module, [Act action = Act.view]) {
    if (isAdmin) return true;
    final perms = listOf(user?['permissions']);
    final p = perms.firstWhere(
      (e) => safeStr(e['module']).toLowerCase() == module.toLowerCase(),
      orElse: () => const {},
    );
    if (p.isEmpty || p['canView'] != true) return false;
    return switch (action) {
      Act.view => true,
      Act.create => p['canCreate'] == true,
      Act.edit => p['canEdit'] == true,
      Act.delete => p['canDelete'] == true,
      Act.upload => p['canUpload'] == true,
      Act.download => p['canDownload'] == true,
      Act.export => p['canExport'] == true,
    };
  }

  /// True when the user can view at least one of [modules].
  bool canAny(List<String> modules) => modules.any((m) => can(m));

  AuthState copyWith({
    AuthStatus? status,
    Map<String, dynamic>? user,
    String? error,
    bool? loading,
    bool clearError = false,
  }) {
    return AuthState(
      status: status ?? this.status,
      user: user ?? this.user,
      error: clearError ? null : (error ?? this.error),
      loading: loading ?? this.loading,
    );
  }
}

class AuthNotifier extends StateNotifier<AuthState> {
  final Ref _ref;
  static const _kSavedUsername = 'xnk_last_username';
  static const _kCachedUser = 'xnk_cached_user_json';

  AuthNotifier(this._ref) : super(const AuthState()) {
    _ref.read(apiClientProvider).onUnauthorized = () {
      state = const AuthState(status: AuthStatus.unauthenticated);
    };
    checkSession();
  }

  Future<String> getSavedUsername() async {
    final prefs = await SharedPreferences.getInstance();
    return prefs.getString(_kSavedUsername) ?? '';
  }

  /// Validates the stored token. Only a real auth failure (401/403) logs the
  /// user out — network errors keep the session so the app works when offline.
  Future<void> checkSession() async {
    final token = await TokenStore.getAccessToken();
    if (token == null || token.isEmpty) {
      state = const AuthState(status: AuthStatus.unauthenticated);
      return;
    }
    try {
      final res = await _ref.read(apiClientProvider).get('/api/auth/me', forceRefresh: true);
      final user = extractMap(res);
      if (user.isNotEmpty) {
        await _cacheUser(user);
        state = AuthState(status: AuthStatus.authenticated, user: user);
      } else {
        await TokenStore.clear();
        state = const AuthState(status: AuthStatus.unauthenticated);
      }
    } on ApiException catch (e) {
      if (e.statusCode == 401 || e.statusCode == 403) {
        await TokenStore.clear();
        state = const AuthState(status: AuthStatus.unauthenticated);
      } else {
        final prefs = await SharedPreferences.getInstance();
        Map<String, dynamic> cached = {'fullName': 'Người dùng'};
        try {
          final raw = prefs.getString(_kCachedUser);
          if (raw != null) cached = Map<String, dynamic>.from(jsonDecode(raw) as Map);
        } catch (_) {}
        state = AuthState(
          status: AuthStatus.authenticated,
          user: cached,
          error: e.message,
        );
      }
    } catch (_) {
      state = const AuthState(status: AuthStatus.unauthenticated);
    }
  }

  Future<bool> login(String username, String password, {bool remember = false}) async {
    state = state.copyWith(loading: true, clearError: true);
    try {
      final api = _ref.read(apiClientProvider);
      final res = await api.post('/api/auth/login', data: {
        'username': username.trim(),
        'password': password,
        'consentAccepted': true,
        'consentPersistSession': remember,
        'consentPolicyVersion': 'PDP-91/2025-v1.0',
        'consentClientTime': DateTime.now().toUtc().toIso8601String(),
      });
      final data = extractMap(res);
      final access = safeStr(data['accessToken']);
      final refresh = safeStr(data['refreshToken']);
      final user = data['user'] is Map ? Map<String, dynamic>.from(data['user']) : <String, dynamic>{};
      if (access.isEmpty) throw ApiException('Phản hồi đăng nhập không hợp lệ.');

      await TokenStore.saveTokens(access, refresh);
      final prefs = await SharedPreferences.getInstance();
      if (remember) {
        await prefs.setString(_kSavedUsername, username.trim());
      } else {
        await prefs.remove(_kSavedUsername);
      }
      await _cacheUser(user);
      state = AuthState(status: AuthStatus.authenticated, user: user);
      return true;
    } catch (e) {
      state = AuthState(status: AuthStatus.unauthenticated, error: e.toString());
      return false;
    }
  }

  Future<void> refreshProfile() async {
    try {
      final res = await _ref.read(apiClientProvider).get('/api/auth/me', forceRefresh: true);
      final user = extractMap(res);
      if (user.isNotEmpty) {
        await _cacheUser(user);
        state = state.copyWith(user: user, clearError: true);
      }
    } catch (_) {}
  }

  Future<void> _cacheUser(Map<String, dynamic> user) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_kCachedUser, jsonEncode(user));
    } catch (_) {}
  }

  Future<void> logout() async {
    try {
      await _ref.read(apiClientProvider).post('/api/auth/logout');
    } catch (_) {}
    _ref.read(apiClientProvider).invalidateCache();
    await TokenStore.clear();
    final prefs = await SharedPreferences.getInstance();
    await prefs.remove(_kCachedUser);
    state = const AuthState(status: AuthStatus.unauthenticated);
  }
}

final authProvider = StateNotifierProvider<AuthNotifier, AuthState>((ref) {
  return AuthNotifier(ref);
});
