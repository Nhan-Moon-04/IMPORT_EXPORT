import 'package:flutter_riverpod/flutter_riverpod.dart';
import '../../core/network/api_client.dart';
import '../../core/theme/app_theme.dart';
import '../../core/utils/formatters.dart';
import '../auth/auth_provider.dart';

/// One actionable alert about an open shipment.
class ShipmentAlert {
  final Map<String, dynamic> shipment;
  final String kind; // 'eta' | 'docs' | 'ready'
  final String title;
  final String detail;
  final Tone tone;
  final int severity; // 2 = danger, 1 = warning, 0 = info
  final int targetTab; // ShipmentDetailScreen tab to open

  const ShipmentAlert({
    required this.shipment,
    required this.kind,
    required this.title,
    required this.detail,
    required this.tone,
    required this.severity,
    required this.targetTab,
  });

  String get shipmentId => safeStr(shipment['id']);
  String get code => safeStr(shipment['shipmentCode']);
}

class AlertsData {
  final List<Map<String, dynamic>> openShipments;
  final List<ShipmentAlert> alerts;
  final int warnDays;
  final double exchangeRate;

  const AlertsData(
    this.openShipments,
    this.alerts,
    this.warnDays, {
    this.exchangeRate = 25450,
  });

  int get urgentCount => alerts.where((a) => a.severity >= 2).length;
  int get actionCount => alerts.where((a) => a.severity >= 1).length;
}

/// Shared system settings (exchange rate & ETA warning window) with safe fallbacks.
final systemSettingsSnapshotProvider = FutureProvider<Map<String, dynamic>>((ref) async {
  final auth = ref.watch(authProvider);
  if (auth.status != AuthStatus.authenticated) return const {};
  try {
    return extractMap(await ref.read(apiClientProvider).get('/api/system/settings'));
  } catch (_) {
    return const {};
  }
});

/// Open (not completed / cancelled) shipments + derived alerts.
/// Safely skips fetching when user lacks Shipments:CanView (prevents 403 noise).
final alertsProvider = FutureProvider<AlertsData>((ref) async {
  final auth = ref.watch(authProvider);
  if (auth.status != AuthStatus.authenticated) {
    return const AlertsData([], [], 3);
  }

  var warnDays = 3;
  var exchangeRate = 25450.0;
  try {
    final s = await ref.watch(systemSettingsSnapshotProvider.future);
    warnDays = safeInt(s['notifyEtaDays'], 3).clamp(1, 30);
    final fx = safeNum(s['exchangeRate']);
    if (fx > 1000) exchangeRate = fx;
  } catch (_) {}

  if (!auth.can(Mod.shipments)) {
    return AlertsData(const [], const [], warnDays, exchangeRate: exchangeRate);
  }

  final api = ref.read(apiClientProvider);
  final all = await api.getAll('/api/shipments', pageSize: 200, maxItems: 2000);
  final open = all
      .where((s) => !isShipmentCompleted(s['status']) && !isShipmentCancelled(s['status']))
      .toList();

  final alerts = <ShipmentAlert>[];
  for (final s in open) {
    final eta = getEtaStatus(s, warnDays: warnDays);
    if (eta != null && eta.urgent) {
      alerts.add(ShipmentAlert(
        shipment: s,
        kind: 'eta',
        title: eta.label,
        detail: '${shipmentTypeLabel(s['type'])} · ${shipmentStatusMeta(s['status']).label}',
        tone: eta.tone,
        severity: eta.tone == Tone.danger ? 2 : 1,
        targetTab: 0,
      ));
    }

    final missing = <String>[];
    if (safeInt(s['itemCount']) == 0) missing.add('hàng hoá');
    if (parseDate(s['expectedDate']) == null) missing.add('ETA');
    if (safeInt(s['invoiceCount']) == 0) missing.add('Invoice');
    if (safeStr(s['blNumber']).isEmpty) missing.add('B/L');
    if (stringsOf(s['declarationNumbers']).isEmpty) missing.add('tờ khai');

    if (missing.isNotEmpty) {
      alerts.add(ShipmentAlert(
        shipment: s,
        kind: 'docs',
        title: 'Thiếu ${missing.length} mục',
        detail: 'Chưa có ${missing.join(', ')}',
        tone: missing.length >= 3 ? Tone.danger : Tone.warn,
        severity: missing.length >= 3 ? 2 : 1,
        targetTab: missing.first == 'hàng hoá' ? 1 : 2,
      ));
    } else if (voyageStage(s['status']) >= 3) {
      alerts.add(ShipmentAlert(
        shipment: s,
        kind: 'ready',
        title: 'Có thể chốt sổ',
        detail: 'Đủ hàng hoá, ETA, invoice, B/L, tờ khai — kiểm tra tệp đính kèm rồi chốt',
        tone: Tone.export,
        severity: 0,
        targetTab: 4,
      ));
    }
  }
  alerts.sort((a, b) => b.severity.compareTo(a.severity));
  return AlertsData(open, alerts, warnDays, exchangeRate: exchangeRate);
});
