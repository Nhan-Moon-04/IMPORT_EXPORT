import 'package:intl/intl.dart';
import '../theme/app_theme.dart';

// ───────────────────────── Safe JSON helpers ─────────────────────────
// Backend omits null fields (WhenWritingNull) → always read defensively.

double safeNum(dynamic v, [double fallback = 0]) {
  if (v == null) return fallback;
  if (v is num) return v.toDouble();
  return double.tryParse(v.toString().replaceAll(',', '')) ?? fallback;
}

/// Like [safeNum] but returns null when the value is missing / unparsable.
double? numOrNull(dynamic v) {
  if (v == null) return null;
  if (v is num) return v.toDouble();
  return double.tryParse(v.toString().replaceAll(',', ''));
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

/// Returns null for empty strings — handy when building request bodies.
String? strOrNull(String? v) {
  final s = v?.trim() ?? '';
  return s.isEmpty ? null : s;
}

List<Map<String, dynamic>> extractList(dynamic resp) {
  if (resp == null) return [];
  dynamic raw = resp;
  if (raw is Map && raw.containsKey('data')) raw = raw['data'];
  if (raw is Map && raw.containsKey('items')) raw = raw['items'];
  if (raw is List) {
    return raw.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList();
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

/// Reads a nested list field (e.g. `shipment['items']`) as maps.
List<Map<String, dynamic>> listOf(dynamic v) => v is List
    ? v.whereType<Map>().map((e) => Map<String, dynamic>.from(e)).toList()
    : <Map<String, dynamic>>[];

/// Reads a list of strings (e.g. `shipment['invoiceNumbers']`).
List<String> stringsOf(dynamic v) => v is List
    ? v.map((e) => e?.toString() ?? '').where((e) => e.trim().isNotEmpty).toList()
    : <String>[];

// ───────────────────────── Number / date formatting ─────────────────────────

const _currencySymbols = {'USD': r'$', 'EUR': '€', 'CNY': '¥', 'RMB': '¥', 'JPY': '¥', 'TWD': r'NT$'};

String fmtMoney(dynamic val, [String? currency = 'USD', int maxDec = 2]) {
  if (val == null) return '—';
  final n = safeNum(val);
  final curr = (currency ?? 'USD').toUpperCase().trim();
  if (curr == 'VND' || curr == 'VNĐ') {
    return '${NumberFormat('#,##0', 'vi_VN').format(n.round())} ₫';
  }
  final sym = _currencySymbols[curr];
  final body = NumberFormat.currency(locale: 'en_US', symbol: '', decimalDigits: maxDec).format(n);
  if (sym != null) return n < 0 ? '-$sym${body.replaceFirst('-', '')}' : '$sym$body';
  return '$body ${curr.isEmpty ? '' : curr}'.trim();
}

String fmtCompactMoney(dynamic val, [String? currency = 'USD']) {
  final n = safeNum(val);
  final curr = (currency ?? 'USD').toUpperCase().trim();
  if (curr == 'VND' || curr == 'VNĐ') {
    if (n.abs() >= 1e9) return '${(n / 1e9).toStringAsFixed(2)} tỷ ₫';
    if (n.abs() >= 1e6) return '${(n / 1e6).toStringAsFixed(1)} tr ₫';
    return fmtMoney(n, 'VND');
  }
  final sym = _currencySymbols[curr] ?? '';
  final suffix = sym.isEmpty ? ' $curr' : '';
  if (n.abs() >= 1e6) return '$sym${(n / 1e6).toStringAsFixed(2)}M$suffix';
  if (n.abs() >= 1e4) return '$sym${(n / 1e3).toStringAsFixed(1)}K$suffix';
  return fmtMoney(n, curr, 2);
}

String fmtNum(dynamic val, {int maxDec = 2}) {
  if (val == null) return '—';
  final pattern = maxDec <= 0 ? '#,##0' : '#,##0.${'#' * maxDec}';
  return NumberFormat(pattern, 'en_US').format(safeNum(val));
}

String fmtQty(dynamic val, {String unit = 'kg'}) {
  if (val == null) return '—';
  final f = NumberFormat('#,##0.##', 'en_US').format(safeNum(val));
  return unit.isEmpty ? f : '$f $unit';
}

DateTime? parseDate(dynamic val) {
  if (val == null) return null;
  final s = val.toString().trim();
  if (s.isEmpty || s.startsWith('0001-')) return null;
  return DateTime.tryParse(s)?.toLocal();
}

String fmtDate(dynamic val) {
  final dt = parseDate(val);
  if (dt == null) return (val == null || val.toString().trim().isEmpty || val.toString().startsWith('0001-')) ? '—' : val.toString();
  return DateFormat('dd/MM/yyyy').format(dt);
}

String fmtDateTime(dynamic val) {
  final dt = parseDate(val);
  if (dt == null) return '—';
  return DateFormat('dd/MM/yyyy HH:mm').format(dt);
}

String toIsoDate(DateTime dt) => DateFormat('yyyy-MM-dd').format(dt);

/// ISO string in UTC for request bodies (null-safe).
String? toApiDate(DateTime? dt) => dt == null
    ? null
    : DateTime.utc(dt.year, dt.month, dt.day, 12).toIso8601String();

String fmtRelative(dynamic val) {
  final dt = parseDate(val);
  if (dt == null) return '—';
  final d = DateTime.now().difference(dt);
  if (d.inMinutes < 1) return 'vừa xong';
  if (d.inMinutes < 60) return '${d.inMinutes} phút trước';
  if (d.inHours < 24) return '${d.inHours} giờ trước';
  if (d.inDays < 7) return '${d.inDays} ngày trước';
  return fmtDate(val);
}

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

// ───────────────────────── Domain vocab (enum names = API strings) ─────────────────────────

class StatusMeta {
  final String key;
  final String label;
  final Tone tone;
  const StatusMeta(this.key, this.label, this.tone);
}

/// Shipment statuses in workflow order. `key` is the API enum name.
const kShipmentStatuses = <StatusMeta>[
  StatusMeta('Draft', 'Bản nháp', Tone.neutral),
  StatusMeta('PreparingDocuments', 'Chuẩn bị chứng từ', Tone.warn),
  StatusMeta('PendingImport', 'Chờ nhập hàng', Tone.warn),
  StatusMeta('BookingRequested', 'Yêu cầu booking', Tone.primary),
  StatusMeta('BookingConfirmed', 'Đã xác nhận booking', Tone.primary),
  StatusMeta('InTransit', 'Đang vận chuyển', Tone.primary),
  StatusMeta('Arrived', 'Đã đến cảng', Tone.export),
  StatusMeta('CustomsProcessing', 'Đang làm thủ tục HQ', Tone.warn),
  StatusMeta('CustomsCleared', 'Đã thông quan', Tone.export),
  StatusMeta('PendingPayment', 'Chờ thanh toán', Tone.warn),
  StatusMeta('Paid30', 'Đã thanh toán 30%', Tone.warn),
  StatusMeta('Paid70', 'Đã thanh toán 70%', Tone.warn),
  StatusMeta('Completed', 'Đã chốt sổ', Tone.export),
  StatusMeta('Cancelled', 'Đã huỷ', Tone.danger),
];

const _shipmentStatusNum = {
  '0': 'Draft', '1': 'PreparingDocuments', '2': 'BookingRequested', '3': 'BookingConfirmed',
  '4': 'InTransit', '5': 'Arrived', '6': 'CustomsProcessing', '7': 'CustomsCleared',
  '8': 'Completed', '9': 'Cancelled', '10': 'PendingPayment', '11': 'Paid30', '12': 'Paid70',
  '13': 'PendingImport',
};

StatusMeta shipmentStatusMeta(dynamic raw) {
  final s = safeStr(raw, 'Draft');
  final normalized = _shipmentStatusNum[s] ?? s;
  for (final m in kShipmentStatuses) {
    if (m.key.toLowerCase() == normalized.toLowerCase()) return m;
  }
  return StatusMeta(s, s, Tone.neutral);
}

bool isShipmentCompleted(dynamic status) {
  final s = safeStr(status).toLowerCase();
  return s == 'completed' || s == '8';
}

bool isShipmentCancelled(dynamic status) {
  final s = safeStr(status).toLowerCase();
  return s == 'cancelled' || s == '9';
}

bool isImport(dynamic type) {
  final s = safeStr(type).toLowerCase();
  return s == 'import' || s == '0';
}

String shipmentTypeLabel(dynamic type) => isImport(type) ? 'Nhập khẩu' : 'Xuất khẩu';

/// The 6 voyage stages of a shipment ("hải trình").
const kVoyageStages = ['Chuẩn bị', 'Booking', 'Vận chuyển', 'Hải quan', 'Thanh toán', 'Chốt sổ'];

/// Stage index 0..5 for a status; -1 when cancelled.
int voyageStage(dynamic status) {
  final key = shipmentStatusMeta(status).key;
  switch (key) {
    case 'Draft':
    case 'PreparingDocuments':
    case 'PendingImport':
      return 0;
    case 'BookingRequested':
    case 'BookingConfirmed':
      return 1;
    case 'InTransit':
    case 'Arrived':
      return 2;
    case 'CustomsProcessing':
    case 'CustomsCleared':
      return 3;
    case 'PendingPayment':
    case 'Paid30':
    case 'Paid70':
      return 4;
    case 'Completed':
      return 5;
    case 'Cancelled':
      return -1;
  }
  return 0;
}

class EtaStatus {
  final String label;
  final Tone tone;
  final bool urgent;
  final int? daysLeft;
  const EtaStatus(this.label, this.tone, this.urgent, [this.daysLeft]);
}

/// ETA alert for open shipments (uses expectedDate, falls back to first booking ETA).
EtaStatus? getEtaStatus(Map<String, dynamic> shipment, {int warnDays = 3}) {
  if (isShipmentCompleted(shipment['status']) || isShipmentCancelled(shipment['status'])) {
    return null;
  }
  final bookings = listOf(shipment['bookings']);
  final raw = shipment['expectedDate'] ?? (bookings.isNotEmpty ? bookings.first['eta'] : null);
  final dt = parseDate(raw);
  if (dt == null) return const EtaStatus('Chưa có ETA', Tone.neutral, false);
  final now = DateTime.now();
  final diff = DateTime(dt.year, dt.month, dt.day).difference(DateTime(now.year, now.month, now.day)).inDays;
  if (diff < 0) return EtaStatus('Quá ETA ${-diff} ngày', Tone.danger, true, diff);
  if (diff == 0) return const EtaStatus('ETA hôm nay', Tone.danger, true, 0);
  if (diff <= warnDays) return EtaStatus('Còn $diff ngày tới ETA', Tone.warn, true, diff);
  return EtaStatus('ETA ${fmtDate(raw)}', Tone.neutral, false, diff);
}

/// Customs lane stored as int `status` on declarations — same mapping as the web:
/// 0 = chưa phân luồng, 1 = xanh, 2 = vàng, 3 = đỏ (legacy strings green/yellow/red accepted).
StatusMeta customsChannelMeta(dynamic rawStatus) {
  final s = safeStr(rawStatus).toLowerCase();
  final n = s == 'green' ? 1 : s == 'yellow' ? 2 : s == 'red' ? 3 : safeInt(rawStatus, 0);
  switch (n) {
    case 1:
      return const StatusMeta('1', 'Luồng xanh', Tone.export);
    case 2:
      return const StatusMeta('2', 'Luồng vàng', Tone.warn);
    case 3:
      return const StatusMeta('3', 'Luồng đỏ', Tone.danger);
    default:
      return const StatusMeta('0', 'Chưa phân luồng', Tone.neutral);
  }
}

const kCustomsChannels = <(int, String)>[
  (0, 'Chưa phân luồng'),
  (1, 'Luồng xanh'),
  (2, 'Luồng vàng'),
  (3, 'Luồng đỏ'),
];

const kCustomsTypesImport = ['A11', 'A12', 'A41', 'E21', 'E31', 'G11', 'H11'];
const kCustomsTypesExport = ['B11', 'B13', 'E52', 'E62', 'H21'];
const kCustomsBranches = <(String, String)>[
  ('02IK', 'Chi cục HQ CK Cảng Cát Lái'),
  ('02CI', 'Chi cục HQ CK Cảng Sài Gòn KV1'),
  ('HQTDMOT', 'Chi cục Hải quan Thủ Dầu Một'),
  ('43K1', 'Chi cục HQ KCN Việt Nam - Singapore'),
  ('43IH', 'Chi cục HQ Quản lý hàng ĐT-GC Bình Dương'),
  ('18A1', 'Chi cục HQ CK Cảng Cái Mép'),
  ('03EE', 'Chi cục HQ CK Cảng Hải Phòng KV1'),
  ('02B1', 'Chi cục HQ CK Sân bay QT Tân Sơn Nhất'),
];

/// InvoiceType enum names → labels.
const kInvoiceTypes = <(String, String)>[
  ('CommercialInvoice', 'Commercial Invoice'),
  ('ProformaInvoice', 'Proforma Invoice'),
  ('SalesContract', 'Hợp đồng'),
  ('BillOfLading', 'Vận đơn B/L'),
  ('DebitNote', 'Debit Note'),
  ('CreditNote', 'Credit Note'),
  ('PackingList', 'Packing List'),
];

String invoiceTypeLabel(dynamic type) {
  final s = safeStr(type);
  for (final t in kInvoiceTypes) {
    if (t.$1.toLowerCase() == s.toLowerCase()) return t.$2;
  }
  return s.isEmpty ? 'Invoice' : s;
}

/// DocumentCategory enum names → labels (upload accepts these names).
const kDocumentCategories = <(String, String)>[
  ('Contract', 'Hợp đồng'),
  ('CommercialInvoice', 'Commercial Invoice'),
  ('PackingList', 'Packing List'),
  ('BillOfLading', 'Vận đơn B/L'),
  ('CustomsDeclaration', 'Tờ khai hải quan'),
  ('CertificateOfOrigin', 'C/O xuất xứ'),
  ('BookingConfirmation', 'Xác nhận booking'),
  ('PurchaseOrder', 'Đơn mua (PO)'),
  ('SalesOrder', 'Đơn bán (SO)'),
  ('TaxPayment', 'Nộp thuế'),
  ('InspectionCertificate', 'Giám định'),
  ('TestReport', 'Test report'),
  ('GRS_TC', 'GRS / TC'),
  ('OekoTex', 'Oeko-Tex'),
  ('FumigationCertificate', 'Hun trùng'),
  ('InsuranceCertificate', 'Bảo hiểm'),
  ('Email', 'Email'),
  ('Correspondence', 'Thư từ'),
  ('Other', 'Khác'),
];

String documentCategoryLabel(dynamic cat) {
  final s = safeStr(cat);
  for (final t in kDocumentCategories) {
    if (t.$1.toLowerCase() == s.toLowerCase()) return t.$2;
  }
  return s.isEmpty ? 'Khác' : s;
}

const kOrderStatuses = <StatusMeta>[
  StatusMeta('Draft', 'Nháp', Tone.neutral),
  StatusMeta('Confirmed', 'Đã xác nhận', Tone.primary),
  StatusMeta('PartiallyShipped', 'Giao một phần', Tone.warn),
  StatusMeta('Shipped', 'Đã giao', Tone.export),
  StatusMeta('Completed', 'Hoàn tất', Tone.export),
  StatusMeta('Cancelled', 'Đã huỷ', Tone.danger),
];

StatusMeta orderStatusMeta(dynamic raw) {
  final s = safeStr(raw, 'Draft');
  for (final m in kOrderStatuses) {
    if (m.key.toLowerCase() == s.toLowerCase()) return m;
  }
  return StatusMeta(s, s, Tone.neutral);
}

const kDeliveryTerms = ['FOB', 'CIF', 'EXW', 'CFR', 'CIP', 'DAP', 'DDP', 'FCA'];
const kCurrencies = ['USD', 'VND', 'CNY', 'EUR', 'TWD'];

/// RBAC modules (see backend RolePermissionItem.module).
class Mod {
  static const shipments = 'Shipments', documents = 'Documents', customs = 'Customs',
      products = 'Products', pricing = 'Pricing', partners = 'Partners',
      reports = 'Reports', system = 'System';
}

/// RBAC actions.
enum Act { view, create, edit, delete, upload, download, export }

// ───────────────────────── Web-synced Trade Policies & Vault Rules ─────────────────────────

/// Partner Dual-Invoice policy (1:1 with Web `tradeConfig.js`).
/// Default: 1 Commercial Invoice per shipment; when [dualInvoice] is true: max 2 (1 PI + 1 CI).
class PartnerInvoicePolicy {
  final bool dualInvoice;
  final double depositPercent;
  final double tolerancePercent;

  const PartnerInvoicePolicy({
    this.dualInvoice = false,
    this.depositPercent = 30,
    this.tolerancePercent = 10,
  });
}

final _dualTagRegex = RegExp(r'\[2HD:\s*([^\]]+)\]', caseSensitive: false);
final _dualOffRegex = RegExp(r'\b(OFF|1HD|FALSE)\b', caseSensitive: false);
final _cocRegex = RegExp(r'Coc:\s*(\d+(?:\.\d+)?)\s*%?', caseSensitive: false);
final _lechRegex = RegExp(r'Lech:\s*(\d+(?:\.\d+)?)\s*%?', caseSensitive: false);
final _splitTermsA = RegExp(r'(\d{1,2})\s*%\s*(?:deposit|đặt cọc|dat coc|cọc|trước|truoc|advance|pi|proforma)', caseSensitive: false);
final _splitTermsB = RegExp(r'(?:deposit|đặt cọc|dat coc|cọc|t/t|tt)\s*(\d{1,2})\s*(?:%|/)', caseSensitive: false);
final _splitTermsC = RegExp(r'\b(\d{1,2})\s*/\s*(\d{1,2})\b');
final _dualKeywordRegex = RegExp(r'proforma|2\s*đợt|2\s*phan|hai\s*đợt|deposit|đặt cọc', caseSensitive: false);

PartnerInvoicePolicy resolvePartnerInvoicePolicy(Map<String, dynamic>? partner) {
  if (partner == null || partner.isEmpty) return const PartnerInvoicePolicy();
  final notes = safeStr(partner['notes']);
  final tag = _dualTagRegex.firstMatch(notes);
  if (tag != null) {
    final inside = tag.group(1) ?? '';
    final isOff = _dualOffRegex.hasMatch(inside);
    final coc = double.tryParse(_cocRegex.firstMatch(inside)?.group(1) ?? '') ?? 30;
    final lech = double.tryParse(_lechRegex.firstMatch(inside)?.group(1) ?? '') ?? 10;
    return PartnerInvoicePolicy(
      dualInvoice: !isOff,
      depositPercent: (coc > 0 && coc < 100) ? coc : 30,
      tolerancePercent: lech >= 0 ? lech : 10,
    );
  }
  final terms = safeStr(partner['paymentTerms']).toLowerCase();
  if (terms.isNotEmpty) {
    final m = _splitTermsA.firstMatch(terms) ?? _splitTermsB.firstMatch(terms) ?? _splitTermsC.firstMatch(terms);
    if (m != null) {
      final pct = double.tryParse(m.group(1) ?? '') ?? 0;
      if (pct > 0 && pct < 100) {
        return PartnerInvoicePolicy(dualInvoice: true, depositPercent: pct);
      }
    }
    if (_dualKeywordRegex.hasMatch(terms)) {
      return const PartnerInvoicePolicy(dualInvoice: true);
    }
  }
  return const PartnerInvoicePolicy();
}

/// Supplementary categories allowed in Kho tệp (strictly excludes Core 5 trade modules — mirrors Web `documents.js`).
const kSupplementaryDocCategories = <(String, String)>[
  ('InsuranceCertificate', 'Bảo hiểm hàng hải'),
  ('BookingConfirmation', 'Booking / Lịch tàu / D-O / VGM'),
  ('InspectionCertificate', 'Giám định SGS / COA'),
  ('TestReport', 'Test kỹ thuật sợi (Lab)'),
  ('GRS_TC', 'Chứng chỉ GRS / TC'),
  ('OekoTex', 'Chứng nhận Oeko-Tex 100'),
  ('FumigationCertificate', 'Khử trùng / Kiểm dịch'),
  ('TaxPayment', 'Nộp thuế / Điện Swift'),
  ('CustomsDeclaration', 'Hồ sơ HQ bổ trợ / CBPG'),
  ('Correspondence', 'Công văn / Chứng từ bổ trợ khác'),
];

/// Returns the core module name if [fileName] looks like one of the 5 core modules
/// (Contract, Invoice, Packing List, B/L, C/O) and NOT a supplementary file (mirrors Web `documents.js`).
String? detectCoreDocModuleFromFilename(String fileName) {
  final fn = fileName.toLowerCase();
  final hasSuppHint = RegExp(
    r'(insurance|bao[\s_-]?hiem|cargo[\s_-]?policy|survey|booking|arrival|a[/_-]?n|d[/_-]?o|delivery[\s_-]?order|vgm|vessel|telex|sgs|coa|vinacontrol|inspection|kiem[\s_-]?dinh|test[\s_-]?report|mill[\s_-]?test|grs|oeko|fumig|khu[\s_-]?trung|phyto|swift|mt103|nop[\s_-]?thue|tax[\s_-]?receipt)',
  ).hasMatch(fn);
  if (hasSuppHint) return null;

  if (fn.contains('sales contract') || fn.contains('hop dong') || fn.contains('contract') || RegExp(r'(^|[^a-z])sc[/_-]?\d').hasMatch(fn)) {
    return 'Hợp đồng ngoại thương (Sales Contract)';
  }
  if (fn.contains('commercial invoice') || fn.contains('invoice') || RegExp(r'(^|[^a-z])inv[/_-]?\d').hasMatch(fn)) {
    return 'Hóa đơn thương mại (Invoice)';
  }
  if (fn.contains('packing list') || fn.contains('packing') || RegExp(r'(^|[^a-z])pkl[/_-]?\d').hasMatch(fn)) {
    return 'Phiếu đóng gói (Packing List)';
  }
  if (fn.contains('bill of lading') || RegExp(r'(^|[^a-z])b[/_-]?l([^a-z]|$)').hasMatch(fn)) {
    return 'Vận đơn đường biển (B/L)';
  }
  if (fn.contains('certificate of origin') ||
      RegExp(r'(^|[^a-z])c[/_-]?o([^a-z]|$)').hasMatch(fn) ||
      RegExp(r'form[\s_-]?(e|d|ak|vk|aj|vj|rcep|cptpp|eur)').hasMatch(fn)) {
    return 'Chứng nhận xuất xứ (C/O)';
  }
  return null;
}

