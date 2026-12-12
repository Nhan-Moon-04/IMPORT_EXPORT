import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/material.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import '../../features/shipments/shipment_detail_screen.dart';
import '../network/api_client.dart';
import 'app_update_service.dart';

const _kAlertChannelId = 'imex_alerts';
const _kAlertChannelName = 'Cảnh báo Lô hàng IMEX N';
const _kAlertChannelDesc = 'Thông báo ETA sắp cập cảng, cập cảng, thiếu chứng từ và lô hàng chưa hoàn thành.';

/// Top-level background handler required by firebase_messaging.
@pragma('vm:entry-point')
Future<void> firebaseMessagingBackgroundHandler(RemoteMessage message) async {
  try {
    if (Firebase.apps.isEmpty) {
      await Firebase.initializeApp();
    }
  } catch (_) {}
}

/// Manages Firebase Cloud Messaging (FCM) initialization, Android notification channel,
/// device token registration with IMEX N backend, foreground banners, and tap navigation.
class FcmService {
  FcmService._();
  static final FcmService instance = FcmService._();

  final FlutterLocalNotificationsPlugin _localNotif = FlutterLocalNotificationsPlugin();
  GlobalKey<NavigatorState>? _navigatorKey;
  ApiClient? _activeApi;
  StreamSubscription<String>? _tokenRefreshSub;

  bool _firebaseReady = false;
  bool _initialized = false;
  String? _lastRegisteredToken;
  String? _pendingShipmentId;

  bool get isReady => _firebaseReady;

  Future<void> initialize(GlobalKey<NavigatorState> navigatorKey) async {
    _navigatorKey = navigatorKey;
    if (_initialized) return;
    _initialized = true;

    await _initLocalNotifications();

    try {
      if (Firebase.apps.isEmpty) {
        await Firebase.initializeApp();
      }
      _firebaseReady = true;
    } catch (e) {
      // Safe fallback when google-services.json is not yet placed in android/app/
      debugPrint('[FCM] Firebase.initializeApp skipped: $e');
      _firebaseReady = false;
      return;
    }

    FirebaseMessaging.onBackgroundMessage(firebaseMessagingBackgroundHandler);

    try {
      final messaging = FirebaseMessaging.instance;
      await messaging.requestPermission(alert: true, badge: true, sound: true);
      await messaging.setForegroundNotificationPresentationOptions(
        alert: true,
        badge: true,
        sound: true,
      );

      // Foreground push -> display heads-up Android notification banner
      FirebaseMessaging.onMessage.listen(_handleForegroundMessage);

      // App opened from background via notification tap
      FirebaseMessaging.onMessageOpenedApp.listen((msg) {
        _handleNotificationData(msg.data);
      });

      // App opened from terminated state via notification tap
      final initialMsg = await messaging.getInitialMessage();
      if (initialMsg != null) {
        _handleNotificationData(initialMsg.data);
      }

      _tokenRefreshSub?.cancel();
      _tokenRefreshSub = messaging.onTokenRefresh.listen((newToken) {
        if (_activeApi != null && newToken.isNotEmpty) {
          _registerToken(_activeApi!, newToken);
        }
      });
    } catch (e) {
      debugPrint('[FCM] Listener setup failed: $e');
    }
  }

  Future<void> _initLocalNotifications() async {
    try {
      const androidInit = AndroidInitializationSettings('@mipmap/ic_launcher');
      const initSettings = InitializationSettings(android: androidInit);
      await _localNotif.initialize(
        initSettings,
        onDidReceiveNotificationResponse: (resp) {
          final payload = resp.payload;
          if (payload == null || payload.isEmpty) return;
          try {
            final map = jsonDecode(payload);
            if (map is Map) {
              _handleNotificationData(Map<String, dynamic>.from(map));
            }
          } catch (_) {}
        },
      );

      final androidPlugin = _localNotif
          .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>();
      await androidPlugin?.createNotificationChannel(const AndroidNotificationChannel(
        _kAlertChannelId,
        _kAlertChannelName,
        description: _kAlertChannelDesc,
        importance: Importance.high,
        playSound: true,
        enableVibration: true,
      ));
      await androidPlugin?.requestNotificationsPermission();
    } catch (e) {
      debugPrint('[FCM] Local notification init failed: $e');
    }
  }

  Future<void> syncWithBackend(ApiClient api) async {
    _activeApi = api;
    _consumePendingNavigation();
    if (!_firebaseReady) return;
    try {
      final token = await FirebaseMessaging.instance.getToken();
      if (token != null && token.isNotEmpty) {
        await _registerToken(api, token);
      }
    } catch (e) {
      debugPrint('[FCM] getToken/sync failed: $e');
    }
  }

  Future<void> _registerToken(ApiClient api, String token) async {
    try {
      final ver = await AppUpdateService.getCurrentVersion();
      await api.post('/api/push/register', data: {
        'token': token,
        'platform': Platform.isAndroid ? 'android' : Platform.operatingSystem,
        'deviceName': Platform.isAndroid ? 'Android' : Platform.operatingSystem,
        'appVersion': '${ver.versionName}+${ver.versionCode}',
      });
      _lastRegisteredToken = token;
    } catch (e) {
      debugPrint('[FCM] Backend token register failed: $e');
    }
  }

  Future<void> unregisterFromBackend(ApiClient api) async {
    final token = _lastRegisteredToken;
    _activeApi = null;
    if (token == null || token.isEmpty) return;
    try {
      await api.post('/api/push/unregister', data: {'token': token});
    } catch (_) {}
    _lastRegisteredToken = null;
  }

  Future<void> _handleForegroundMessage(RemoteMessage message) async {
    final title = message.notification?.title ?? message.data['title']?.toString() ?? 'IMEX N';
    final body = message.notification?.body ?? message.data['body']?.toString() ?? '';
    if (body.isEmpty && title.isEmpty) return;

    try {
      await _localNotif.show(
        DateTime.now().millisecondsSinceEpoch.remainder(100000),
        title,
        body,
        const NotificationDetails(
          android: AndroidNotificationDetails(
            _kAlertChannelId,
            _kAlertChannelName,
            channelDescription: _kAlertChannelDesc,
            importance: Importance.high,
            priority: Priority.high,
            icon: '@mipmap/ic_launcher',
          ),
        ),
        payload: jsonEncode(message.data),
      );
    } catch (e) {
      debugPrint('[FCM] Foreground local banner error: $e');
    }
  }

  void _handleNotificationData(Map<String, dynamic> data) {
    final sid = (data['shipmentId'] ?? '').toString().trim();
    if (sid.isEmpty) return;

    final nav = _navigatorKey?.currentState;
    if (nav == null || _activeApi == null) {
      _pendingShipmentId = sid;
      return;
    }
    _pendingShipmentId = null;
    nav.push(MaterialPageRoute(builder: (_) => ShipmentDetailScreen(shipmentId: sid)));
  }

  void _consumePendingNavigation() {
    final sid = _pendingShipmentId;
    if (sid == null || sid.isEmpty) return;
    final nav = _navigatorKey?.currentState;
    if (nav == null) return;
    _pendingShipmentId = null;
    WidgetsBinding.instance.addPostFrameCallback((_) {
      nav.push(MaterialPageRoute(builder: (_) => ShipmentDetailScreen(shipmentId: sid)));
    });
  }
}
