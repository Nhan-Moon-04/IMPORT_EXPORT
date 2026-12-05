import 'package:flutter/material.dart';
import 'package:intl/intl.dart';
import '../theme/app_theme.dart';

double safeNum(dynamic v, [double fallback = 0]) {
  if (v == null) return fallback;
  if (v is num) return v.toDouble();
  return double.tryParse(v.toString().replaceAll(',', '')) ?? fallback;
}

int safeInt(dynamic v, [int fallback = 0]) {
  if (v == null) return fallback;
  if (v is int) return v;
  if (v is num) return v.round();
  return int.tryParse(v.toString()) ?? fallback;
}

String safeStr(dynamic v, [String fallback = '']) {
  if (v == null) return fallback;
  final s = v.toString().trim();
  return s.isEmpty ? fallback : s;
}

List<Map<String, dynamic>> extractList(dynamic resp) {
  if (resp == null) return [];
  dynamic raw = resp;
  if (raw is Map && raw.containsKey('data')) {
    raw = raw['data'];
  }
  if (raw is Map && raw.containsKey('items')) {
    raw = raw['items'];
  }
  if (raw is List) {
    return raw
        .whereType<Map>()
        .map((e) => Map<String, dynamic>.from(e))
        .toList();
  }
  return [];
}

Map<String, dynamic> extractMap(dynamic resp) {
  if (resp is Map) {
    final inner = resp.containsKey('data') ? resp['data'] : resp;
    if (inner is Map) return Map<String, dynamic>.from(inner);
  }
  return {};
}

String fmtMoney(dynamic val, [String? currency = 'USD', int maxDec = 2]) {
  if (val == null) return '—';
  final n = safeNum(val);
  final curr = (currency ?? 'USD').toUpperCase().trim();
  if (curr == 'VND' || curr == 'VNĐ') {
    final f = NumberFormat('#,##0', 'vi_VN');
    return '${f.format(n.round())} ₫';
  }
  final f = NumberFormat.currency(
    locale: 'en_US',
    symbol: '\$',
    decimalDigits: maxDec,
  );
  return f.format(n);
}

String fmtCompactMoney(dynamic val, [String? currency = 'USD']) {
  final n = safeNum(val);
  final curr = (currency ?? 'USD').toUpperCase().trim();
  if (curr == 'VND' || curr == 'VNĐ') {
    if (n.abs() >= 1e9) return '${(n / 1e9).toStringAsFixed(2)} tỷ ₫';
    if (n.abs() >= 1e6) return '${(n / 1e6).toStringAsFixed(1)} tr ₫';
    return fmtMoney(n, 'VND');
  }
  if (n.abs() >= 1e6) return '\$${(n / 1e6).toStringAsFixed(2)}M';
  if (n.abs() >= 1e4) return '\$${(n / 1e3).toStringAsFixed(1)}K';
  return fmtMoney(n, 'USD', 2);
}

String fmtQty(dynamic val, {String unit = 'kg'}) {
  final n = safeNum(val);
  final f = NumberFormat('#,##0.##', 'vi_VN');
  return unit.isEmpty ? f.format(n) : '${f.format(n)} $unit';
}

String fmtDate(dynamic val) {
  if (val == null || val.toString().trim().isEmpty) return '—';
  final dt = DateTime.tryParse(val.toString());
  if (dt == null) return val.toString();
  final local = dt.toLocal();
  return DateFormat('dd/MM/yyyy').format(local);
}

String fmtDateTime(dynamic val) {
  if (val == null || val.toString().trim().isEmpty) return '—';
  final dt = DateTime.tryParse(val.toString());
  if (dt == null) return val.toString();
  return DateFormat('dd/MM/yyyy HH:mm').format(dt.toLocal());
}

String toIsoDate(DateTime dt) => DateFormat('yyyy-MM-dd').format(dt);

String fmtCountry(String? raw) {
  if (raw == null || raw.trim().isEmpty || raw == '---') return '—';
  final c = raw.trim().toLowerCase();
  if (c.contains('taiwan') || c.contains('đài loan') || c == 'tw') return 'Đài Loan';
  if (c.contains('china') || c.contains('trung quốc') || c == 'cn') return 'Trung Quốc';
  if (c.contains('vietnam') || c.contains('việt nam') || c == 'vn') return 'Việt Nam';
  if (c.contains('korea') || c.contains('hàn quốc') || c == 'kr') return 'Hàn Quốc';
  if (c.contains('japan') || c.contains('nhật bản') || c == 'jp') return 'Nhật Bản';
  if (c.contains('thailand') || c.contains('thái lan') || c == 'th') return 'Thái Lan';
  if (c.contains('india') || c.contains('ấn độ') || c == 'in') return 'Ấn Độ';
  if (c.contains('indonesia') || c == 'id') return 'Indonesia';
  if (c.contains('malaysia') || c == 'my') return 'Malaysia';
  if (c.contains('usa') || c.contains('united states') || c == 'us') return 'Hoa Kỳ';
  return raw.trim();
}

String fmtFileSize(int? bytes) {
  if (bytes == null || bytes <= 0) return '0 B';
  if (bytes < 1024) return '$bytes B';
  if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(1)} KB';
  return '${(bytes / (1024 * 1024)).toStringAsFixed(2)} MB';
}

class StatusMeta {
  final String key;
  final String label;
  final Color color;

  const StatusMeta(this.key, this.label, this.color);
}

const kShipmentStatuses = <StatusMeta>[
  StatusMeta('Draft', 'Bản nháp', Color(0xFF64748B)),
  StatusMeta('PreparingDocuments', 'Chuẩn bị chứng từ', Color(0xFFD97706)),
  StatusMeta('PendingImport', 'Chờ nhập hàng', Color(0xFFD97706)),
  StatusMeta('BookingRequested', 'Yêu cầu Booking', Color(0xFF0284C7)),
  StatusMeta('BookingConfirmed', 'Xác nhận Booking', Color(0xFF0284C7)),
  StatusMeta('InTransit', 'Đang vận chuyển', Color(0xFF4F46E5)),
  StatusMeta('Arrived', 'Đã đến cảng', Color(0xFF0D9488)),
  StatusMeta('CustomsProcessing', 'Làm thủ tục HQ', Color(0xFFCA8A04)),
  StatusMeta('CustomsCleared', 'Đã thông quan', Color(0xFF059669)),
  StatusMeta('PendingPayment', 'Chờ thanh toán', Color(0xFFEA580C)),
  StatusMeta('Paid30', 'Đã thanh toán 30%', Color(0xFFEA580C)),
  StatusMeta('Paid70', 'Đã thanh toán 70%', Color(0xFFEA580C)),
  StatusMeta('Completed', 'Đã chốt sổ', Color(0xFF059669)),
  StatusMeta('Cancelled', 'Đã hủy', Color(0xFFDC2626)),
];

StatusMeta shipmentStatusMeta(dynamic raw) {
  final s = safeStr(raw, 'Draft');
  const numMap = {
    '0': 'Draft',
    '1': 'PreparingDocuments',
    '2': 'BookingRequested',
    '3': 'BookingConfirmed',
    '4': 'InTransit',
    '5': 'Arrived',
    '6': 'CustomsProcessing',
    '7': 'CustomsCleared',
    '8': 'Completed',
    '9': 'Cancelled',
    '10': 'PendingPayment',
    '11': 'Paid30',
    '12': 'Paid70',
    '13': 'PendingImport',
  };
  final normalized = numMap[s] ?? s;
  for (final m in kShipmentStatuses) {
    if (m.key.toLowerCase() == normalized.toLowerCase()) return m;
  }
  return StatusMeta(s, s, const Color(0xFF64748B));
}

bool isShipmentCompleted(dynamic status) {
  final s = safeStr(status).toLowerCase();
  return s == 'completed' || s == '8';
}

bool isShipmentCancelled(dynamic status) {
  final s = safeStr(status).toLowerCase();
  return s == 'cancelled' || s == '9';
}

class EtaStatus {
  final String label;
  final Color color;
  final bool urgent;

  const EtaStatus(this.label, this.color, this.urgent);
}

EtaStatus? getEtaStatus(Map<String, dynamic> shipment) {
  if (isShipmentCompleted(shipment['status']) ||
      isShipmentCancelled(shipment['status'])) {
    return null;
  }
  final raw = shipment['expectedDate'] ??
      ((shipment['bookings'] is List && (shipment['bookings'] as List).isNotEmpty)
          ? (shipment['bookings'] as List).first['eta']
          : null);
  if (raw == null) {
    return const EtaStatus('Chưa có ETA', Color(0xFF64748B), false);
  }
  final dt = DateTime.tryParse(raw.toString())?.toLocal();
  if (dt == null) return null;
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final target = DateTime(dt.year, dt.month, dt.day);
  final diff = target.difference(today).inDays;
  if (diff < 0) return EtaStatus('Quá hạn ${-diff}N', AppColors.crimson, true);
  if (diff == 0) return const EtaStatus('ETA hôm nay', AppColors.crimson, true);
  if (diff <= 3) return EtaStatus('Còn ${diff}N', AppColors.amber, true);
  return null;
}

StatusMeta customsChannelMeta(dynamic rawStatus) {
  final n = safeInt(rawStatus, -1);
  switch (n) {
    case 0:
      return const StatusMeta('0', 'Luồng Xanh', AppColors.emerald);
    case 1:
      return const StatusMeta('1', 'Luồng Vàng', AppColors.amber);
    case 2:
      return const StatusMeta('2', 'Luồng Đỏ', AppColors.crimson);
    case 3:
      return const StatusMeta('3', 'Đã thông quan', AppColors.cobalt);
    default:
      return const StatusMeta('-1', 'Chờ phân luồng', Color(0xFF64748B));
  }
}
