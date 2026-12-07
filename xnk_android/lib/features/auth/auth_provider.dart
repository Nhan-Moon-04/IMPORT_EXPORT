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

  AuthState copyWith({
    AuthStatus? status,
    Map<String, dynamic>? user,
    String? error,
    bool? loading,
    bool clearError = false,
    bool clearUser = false,
  }) {
    return AuthState(
      status: status ?? this.status,
      user: clearUser ? null : (user ?? this.user),
      error: clearError ? null : (error ?? this.error),
      loading: loading ?? this.loading,
    );
  }
}

class AuthNotifier extends StateNotifier<AuthState> {
  final Ref _ref;
  static const _kSavedUsername = 'xnk_last_username';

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

  Future<void> checkSession() async {
    final token = await TokenStore.getAccessToken();
    if (token == null || token.isEmpty) {
      state = const AuthState(status: AuthStatus.unauthenticated);
      return;
    }
    try {
      final res = await _ref.read(apiClientProvider).get('/api/auth/me');
      final user = extractMap(res);
      if (user.isNotEmpty) {
        state = AuthState(status: AuthStatus.authenticated, user: user);
      } else {
        await TokenStore.clear();
        state = const AuthState(status: AuthStatus.unauthenticated);
      }
    } catch (_) {
      await TokenStore.clear();
      state = const AuthState(status: AuthStatus.unauthenticated);
    }
  }

  Future<bool> login(
    String username,
    String password, {
    bool remember = false,
    bool consentAccepted = true,
    String policyVersion = 'PDP-91/2025-v1.0',
  }) async {
    state = state.copyWith(loading: true, clearError: true);
    try {
      final api = _ref.read(apiClientProvider);
      final res = await api.post('/api/auth/login', data: {
        'username': username.trim(),
        'password': password,
        'consentAccepted': consentAccepted,
        'consentPersistSession': remember,
        'consentPolicyVersion': policyVersion,
        'consentClientTime': DateTime.now().toUtc().toIso8601String(),
      });
      final data = extractMap(res);
      final access = safeStr(data['accessToken']);
      final refresh = safeStr(data['refreshToken']);
      final user = data['user'] is Map
          ? Map<String, dynamic>.from(data['user'])
          : <String, dynamic>{};

      if (access.isEmpty) {
        throw ApiException('Phản hồi đăng nhập không hợp lệ.');
      }

      await TokenStore.saveTokens(access, refresh);
      final prefs = await SharedPreferences.getInstance();
      if (remember) {
        await prefs.setString(_kSavedUsername, username.trim());
      } else {
        await prefs.remove(_kSavedUsername);
      }

      state = AuthState(
        status: AuthStatus.authenticated,
        user: user,
        loading: false,
      );
      return true;
    } catch (e) {
      state = state.copyWith(
        loading: false,
        status: AuthStatus.unauthenticated,
        error: e.toString(),
      );
      return false;
    }
  }

  Future<void> refreshProfile() async {
    try {
      final res = await _ref.read(apiClientProvider).get('/api/auth/me');
      final user = extractMap(res);
      if (user.isNotEmpty) {
        state = state.copyWith(user: user);
      }
    } catch (_) {}
  }

  Future<void> logout() async {
    try {
      await _ref.read(apiClientProvider).post('/api/auth/logout');
    } catch (_) {}
    _ref.read(apiClientProvider).invalidateCache();
    await TokenStore.clear();
    state = const AuthState(status: AuthStatus.unauthenticated);
  }
}

final authProvider = StateNotifierProvider<AuthNotifier, AuthState>((ref) {
  return AuthNotifier(ref);
});
