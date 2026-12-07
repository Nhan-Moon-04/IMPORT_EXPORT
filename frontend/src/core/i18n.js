/**
 * IMEX N — Lossless Full-Application Bilingual Engine (Vietnamese ⇄ English)
 * Covers 100% of screens: Login, Law 91/2025 Policy, Sidebar, Topbar, Command Palette,
 * Dashboard, Products, Pricing, HS Codes, Shipments, Export Pack, Invoices, Contracts,
 * Packing Lists, B/L, C/O, Documents, Shipping, Customs, Partners, Finance, Reports,
 * Search, System, Users/5-Role RBAC, Audit Logs, Backup, Settings, Modals & Toasts.
 */

const STORAGE_KEY = 'lang';

// Exact UI phrase dictionary (normalized single-space Vietnamese -> idiomatic Enterprise Trade English)
const VI_TO_EN = {
  // ── App Shell, Navigation Groups & Sidebar ─────────────────────────────────
  'Quản lý xuất nhập khẩu': 'Import-Export Management',
  'Chuyển nhanh đến nội dung chính': 'Skip to main content',
  'TỔNG QUAN': 'OVERVIEW',
  'HÀNG HÓA': 'GOODS & PRICING',
  'XUẤT NHẬP KHẨU': 'IMPORT / EXPORT',
  'CHỨNG TỪ': 'DOCUMENTS',
  'VẬN CHUYỂN': 'SHIPPING',
  'HẢI QUAN': 'CUSTOMS',
  'ĐỐI TÁC': 'PARTNERS',
  'TÀI CHÍNH': 'FINANCE',
  'TRA CỨU': 'SEARCH',
  'BÁO CÁO': 'REPORTS',
  'HỆ THỐNG': 'SYSTEM',
  'TÀI KHOẢN & CÁ NHÂN': 'ACCOUNT & PROFILE',

  'Sản phẩm sợi': 'Yarn Products',
  'Lịch sử nhập/xuất': 'Import/Export History',
  'HS Code & Biểu thuế': 'HS Codes & Tariffs',
  'Giá Mua Vào': 'Purchase Prices',
  'Giá Bán Ra': 'Sale Prices',
  'Tổng hợp Giá Mua/Bán': 'Pricing Summary',
  'Nhập khẩu': 'Imports',
  'Xuất khẩu': 'Exports',
  'Tất cả lô hàng': 'All Shipments',
  'Bộ CT Xuất khẩu': 'Export Doc Studio',
  'Hợp đồng (SC)': 'Sales Contracts',
  'Vận đơn (B/L)': 'Bill of Lading (B/L)',
  'Chứng nhận C/O': 'Certificate of Origin (C/O)',
  'Kho chứng từ & Upload': 'Document Vault & Upload',
  'Theo dõi tàu / ETD / ETA': 'Vessel Tracking / ETD / ETA',
  'Tài khoản Hải quan': 'Customs Accounts',
  'Tờ khai hải quan': 'Customs Declarations',
  'Thuế hải quan': 'Customs Taxes',
  'Nhà cung cấp': 'Suppliers',
  'Khách hàng': 'Customers',
  'Công ty của tôi (Bên A)': 'My Company (Party A)',
  'Hãng tàu / Forwarder': 'Carriers / Forwarders',
  'Giá trị lô hàng nhập': 'Import Cargo Value',
  'Thanh toán & Dòng tiền': 'Payments & Cashflow',
  'Phân bổ giá vốn': 'Landed Cost Allocation',
  'Tìm kiếm tổng hợp': 'Global Search',
  'Tra cứu sản phẩm': 'Search Products',
  'Tra cứu nhà cung cấp': 'Search Suppliers',
  'Tra cứu khách hàng': 'Search Customers',
  'Tra cứu Invoice & Hợp đồng': 'Search Invoices & Contracts',
  'Tra cứu Tờ khai Hải quan': 'Search Customs Declarations',
  'Tra cứu Container & Seal': 'Search Containers & Seals',
  'Báo cáo nhập khẩu': 'Import Reports',
  'Báo cáo xuất khẩu': 'Export Reports',
  'Tổng hợp lô Nhập/Xuất': 'Trade Summary Report',
  'Xuất Excel / PDF': 'Export Excel / PDF',
  'Thông báo tự động': 'Auto Notifications',
  'Người dùng & Phân quyền': 'Users & RBAC',
  'Nhật ký thao tác': 'Audit Logs',
  'Nhật ký hệ thống (Audit Log)': 'System Audit Logs',
  'Sao lưu PostgreSQL': 'PostgreSQL Backup',
  'Cấu hình hệ thống': 'System Settings',
  'Thu gọn menu': 'Collapse sidebar',
  'Mở rộng menu': 'Expand sidebar',

  // ── Route Titles ───────────────────────────────────────────────────────────
  'Tổng Quan Hệ Thống (Dashboard)': 'Executive Overview (Dashboard)',
  'Danh Mục Sản Phẩm Sợi': 'Yarn Product Catalog',
  'Bảng Giá Mua Vào Sợi Nguyên Liệu': 'Raw Yarn Purchase Prices',
  'Bảng Giá Bán Ra & Ánh Xạ Xuất Khẩu': 'Export Sale Prices & Mapping',
  'Tổng Hợp Giá Mua Vào & Bán Ra (NCC / KH)': 'Purchase & Sale Pricing Matrix',
  'Lịch Sử Nhập / Xuất Hàng Hóa': 'Cargo Movement History',
  'Biểu Thuế & HS Code': 'HS Codes & Duty Tariffs',
  'Lô Hàng Nhập Khẩu Sợi': 'Import Yarn Shipments',
  'Lô Hàng Xuất Khẩu Sợi': 'Export Yarn Shipments',
  'Tất Cả Lô Hàng & Vận Đơn': 'All Shipments & B/L',
  'Chứng Từ Lô Hàng Xuất Nhập Khẩu': 'Shipment Dossier & Documents',
  'Thêm / Sửa Lô Hàng': 'Create / Edit Shipment',
  'Bộ Chứng Từ Xuất Khẩu Liên Kết (Web Studio)': 'Linked Export Document Studio',
  'Đơn Mua / Bán Sợi (PO / SO)': 'Purchase / Sales Orders (PO / SO)',
  'Hóa Đơn Thương Mại (Commercial Invoices)': 'Commercial Invoices',
  'Hợp Đồng Bán Hàng (Sales Contracts)': 'Sales Contracts',
  'Phiếu Đóng Gói (Packing Lists)': 'Packing Lists',
  'Vận Đơn Đường Biển (Bill of Lading - B/L)': 'Ocean Bill of Lading (B/L)',
  'Chứng Nhận Xuất Xứ (C/O)': 'Certificate of Origin (C/O)',
  'Kho Chứng Từ Bổ Trợ (Bảo Hiểm, Tàu & Giám Định)': 'Supporting Documents Vault',
  'Booking Vận Tải Biển': 'Ocean Freight Bookings',
  'Quản Lý Container & Số Chì (Seal)': 'Containers & Seal Management',
  'Theo Dõi Hải Trình Tàu / ETD / ETA': 'Vessel Schedule / ETD / ETA Tracking',
  'Tài Khoản Hải Quan & Token Điện Tử': 'Customs Accounts & Digital Tokens',
  'Tờ Khai Hải Quan Điện Tử (VNACCS/VCIS)': 'Electronic Customs Declarations (VNACCS)',
  'Thuế Hải Quan & C/O Form E': 'Customs Duties & C/O Form E',
  'Danh Bạ Nhà Cung Cấp': 'Supplier Directory',
  'Danh Bạ Khách Hàng': 'Customer Directory',
  'Thông Tin Công Ty Của Tôi (Bên A)': 'My Company Profile (Party A)',
  'Hãng Tàu & Đại Lý Forwarder': 'Carriers & Freight Forwarders',
  'Giá Trị Lô Hàng Nhập Khẩu': 'Import Shipment Valuation',
  'Thanh Toán & Dòng Tiền Nhà Cung Cấp': 'Supplier Payments & Cashflow',
  'Phân Bổ Giá Vốn Thuần Hàng Hóa': 'Net Landed Cost Allocation',
  'Báo Cáo Nhập Khẩu': 'Import Analytics Report',
  'Báo Cáo Xuất Khẩu': 'Export Analytics Report',
  'Tổng Hợp Lô Nhập/Xuất & Giá Trị Theo Đối Tác': 'Trade Summary by Partner',
  'Xuất / Nhập File Excel (SheetJS)': 'Excel Import / Export (SheetJS)',
  'Thông Báo Tự Động': 'Automated Notifications',
  'Người Dùng & Phân Quyền': 'Users & Access Control (RBAC)',
  'Nhật Ký Hệ Thống (Audit Log)': 'System Audit Logs',
  'Sao Lưu Dữ Liệu PostgreSQL': 'PostgreSQL Database Backups',
  'Cấu Hình Hệ Thống': 'System Configuration',
  'Hồ Sơ Cá Nhân & Tài Khoản': 'Personal Profile & Account',
  'Đổi Mật Khẩu & Bảo Mật': 'Change Password & Security',
  'Tra Cứu Tổng Hợp Toàn Hệ Thống': 'Enterprise Global Search',
  'Hệ Thống XNK': 'IMEX N ERP',

  // ── Topbar, Quick Create, User Menu, Command Palette ───────────────────────
  'Tìm nhanh lô hàng, B/L, mã sợi, đối tác...': 'Quick search shipments, B/L, SKU, partners...',
  'Tạo mới': 'New',
  'Tạo lô nhập': 'New Import',
  'Tạo lô xuất': 'New Export',
  'Tạo lô hàng Nhập khẩu mới': 'Create New Import Shipment',
  'Tạo lô hàng Xuất khẩu mới': 'Create New Export Shipment',
  'Thêm sản phẩm sợi mới': 'Add New Yarn Product',
  'Thêm Nhà cung cấp mới': 'Add New Supplier',
  'Thêm Khách hàng mới': 'Add New Customer',
  'Thông tin tài khoản': 'Account Profile',
  'Xem & chỉnh sửa hồ sơ cá nhân': 'View & edit personal profile',
  'Đổi mật khẩu': 'Change Password',
  'Cập nhật mật khẩu đăng nhập': 'Update login password',
  'Tham số, tiền tệ & biểu mẫu': 'Parameters, currencies & forms',
  'Danh sách tài khoản & vai trò': 'Accounts & RBAC role matrix',
  'Tra cứu lịch sử thao tác dữ liệu': 'Inspect data modification logs',
  'Sao lưu cơ sở dữ liệu': 'Database Backups',
  'Backup an toàn PostgreSQL': 'Safe PostgreSQL backup & restore',
  'Quyền riêng tư & DLCN (91/2025)': 'Privacy & Personal Data (Law 91/2025)',
  'Chính sách, biên nhận đồng ý & xuất dữ liệu': 'Policy, consent receipt & data export',
  'Đăng xuất': 'Sign Out',
  'Thoát phiên làm việc': 'End current session',
  'Chuyển nhanh màn hình, tìm mã lô hàng, B/L, sản phẩm sợi...': 'Jump to screen, search shipment, B/L, yarn SKU...',
  'Di chuyển': 'Navigate',
  'Mở': 'Open',
  'Đóng': 'Close',
  'Thao tác nhanh': 'Quick Actions',
  'Điều hướng phân hệ': 'Module Navigation',
  'Kết quả dữ liệu trực tiếp': 'Live Data Results',
  'Chuyển đổi giao diện Sáng / Tối': 'Toggle Light / Dark Theme',
  'Chuyển sang giao diện Tối': 'Switch to Dark Mode',
  'Chuyển sang giao diện Sáng': 'Switch to Light Mode',
  'Sáng': 'Light',
  'Tối': 'Dark',
  'Đổi chế độ hiển thị Light / Dark Mode': 'Switch between Light & Dark Mode',
  'Giao diện': 'Theme',
  'Đang tải dữ liệu phân hệ...': 'Loading module data...',

  // ── Login Screen & Law 91/2025/QH15 Policy ─────────────────────────────────
  'Đăng nhập': 'Sign In',
  'Đăng nhập hệ thống': 'Sign In to System',
  'Đăng nhập vào hệ thống': 'Sign In to IMEX N',
  'Đang xác thực...': 'Authenticating...',
  'Nhập thông tin tài khoản để truy cập trung tâm điều hành xuất nhập khẩu': 'Enter your account credentials to access the IMEX N Trade Operations Portal',
  'Tên đăng nhập': 'Username',
  'Nhập tên đăng nhập': 'Enter username',
  'Mật khẩu': 'Password',
  'Nhập mật khẩu': 'Enter password',
  'Hiện / Ẩn mật khẩu': 'Show / Hide password',
  'Hiện / ẩn mật khẩu': 'Show / Hide password',
  'Thu gọn khung đăng nhập': 'Minimize login card',
  'Nền tảng điều hành xuất nhập khẩu sợi & kế toán hải quan': 'Yarn Import-Export Operations & Customs Accounting Platform',
  'Quản lý xuyên suốt vòng đời lô hàng quốc tế từ Hợp đồng ngoại thương, Invoice, Packing List, Vận đơn đường biển B/L đến Tờ khai VNACCS và phân bổ giá vốn.': 'End-to-end management of international yarn shipments from Sales Contract, Invoice, Packing List, Ocean B/L to VNACCS Customs and Landed Cost Allocation.',
  '5 Bộ CT': '5 Doc Sets',
  'Kiểm soát độ đủ chứng từ & chốt sổ tự động': 'Document completeness control & auto-closing',
  'Theo dõi tờ khai luồng Xanh / Vàng / Đỏ & thuế': 'Track Green / Yellow / Red customs channels & taxes',
  'Đối chiếu giá mua bán & cán cân thương mại': 'Purchase-sale price matrix & trade balance',
  'Thông báo & Chính sách Bảo vệ Dữ liệu Cá nhân': 'Personal Data Protection Notice & Policy',
  'Chính sách Bảo vệ Dữ liệu Cá nhân (Luật 91/2025/QH15)': 'Personal Data Protection Policy (Law 91/2025/QH15)',
  'Bảo mật DLCN (91/2025)': 'Privacy (91/2025)',
  'Điều khoản': 'Terms',
  'Quyền dữ liệu': 'Data Rights',
  'Tuân thủ': 'Compliance',
  'NĐ 356/2025': 'Decree 356/2025',
  'Chính sách Bảo vệ Dữ liệu Cá nhân (11 Điều)': 'Personal Data Protection Policy (11 Articles)',
  'Điều khoản sử dụng': 'Terms of Use',
  'Quyền Chủ thể dữ liệu': 'Data Subject Rights',
  'Tiêu chuẩn tuân thủ': 'Compliance Standard',
  'Luật 91/2025/QH15 · NĐ 356/2025/NĐ-CP': 'Law 91/2025/QH15 · Decree 356/2025/ND-CP',
  'Luật 91/2025/QH15': 'Law 91/2025/QH15',
  'Tôi đã đọc, hiểu rõ và': 'I have read, understood, and',
  'tự nguyện đồng ý': 'voluntarily consent',
  'cho phép xử lý dữ liệu cá nhân thiết yếu (tài khoản, phân quyền, IP & Nhật ký Audit Log) phục vụ xác thực theo': 'to the processing of essential personal data (account, RBAC role, IP & Audit Log) for authentication under the',
  'và': 'and',
  'Đồng ý': 'Consent to',
  'duy trì phiên làm việc': 'keep my session signed in',
  'trên trình duyệt này (lưu token trong': 'on this browser (stores token in',
  '; nếu không chọn, phiên tự xóa khi đóng tab).': '; if unchecked, session ends when tab closes).',
  'Theo Điều 9.4(d) Luật 91/2025/QH15, bạn phải chủ động tích chọn đồng ý xử lý dữ liệu cá nhân thiết yếu để đăng nhập.': 'Per Art. 9.4(d) of Law 91/2025/QH15, you must actively check the required personal data consent box to sign in.',
  'Toàn văn Chính sách (11 Điều)': 'Full Policy (11 Articles)',
  'Đối chiếu vn-law-check': 'vn-law-check Audit',
  'Chuẩn vn-law-check': 'vn-law-check Standard',
  'In bản sao': 'Print Copy',
  'In / Lưu bản sao': 'Print / Save Copy',
  'Xác nhận theo Luật BVDLCN số 91/2025/QH15 (Điều 9)': 'Consent under VN PDP Law 91/2025/QH15 (Art. 9)',
  'Chính sách bảo mật (91/2025)': 'Privacy Policy (91/2025)',
  'Tôi đồng ý với': 'I agree to the',
  'Ghi nhớ đăng nhập': 'Remember me',
  'Quên mật khẩu?': 'Forgot password?',
  'Vui lòng tích đồng ý Chính sách bảo mật (Luật 91/2025/QH15) trước khi đăng nhập.': 'Please accept the Privacy Policy (Law 91/2025/QH15) before signing in.',
  'Phiên đăng nhập & xác nhận được lưu vết qua Audit Log': 'Login session & consent are logged via Audit Log',
  'Hỗ trợ / Quên mật khẩu?': 'Support / Forgot password?',
  'Bắt buộc': 'Required',
  'Tùy chọn': 'Optional',
  'Chính sách BVDLCN (11 Điều)': 'PDP Policy (11 Articles)',
  'Quyền Chủ thể (Đ.4–14)': 'Data Subject Rights (Art. 4–14)',
  'Biên nhận đồng ý & phiên đăng nhập lưu vết Audit Log (Luật 91/2025/QH15)': 'Consent receipt & login session logged to Audit Log (Law 91/2025/QH15)',
  'Chính Sách Bảo Vệ Dữ Liệu Cá Nhân & Thông Báo Xử Lý Dữ Liệu': 'Personal Data Protection Policy & Processing Notice',
  'Bảng đối chiếu Tuân thủ (vn-law-check)': 'Compliance Matrix (vn-law-check)',
  'Quyền Chủ thể & Biên nhận đồng ý': 'Data Subject Rights & Receipts',
  'Mục lục (11 Điều)': 'Contents (11 Articles)',
  'Đã hiểu & Đóng': 'Understood & Close',
  'Tải bản sao JSON (Đ.4)': 'Download JSON Copy (Art. 4)',
  'Chỉnh sửa hồ sơ (Đ.13)': 'Edit Profile (Art. 13)',
  'Gửi yêu cầu điện tử': 'Submit Electronic Request',
  'Đạt chuẩn': 'Compliant',

  // ── Roles (5 Standard RBAC Roles) ──────────────────────────────────────────
  'Quản trị viên': 'Administrator',
  'Quản trị viên (Admin)': 'Administrator (Admin)',
  'Kế toán': 'Accountant',
  'Kế toán (Accountant)': 'Accountant',
  'Xuất nhập khẩu': 'Import / Export',
  'Xuất nhập khẩu (ImportExport)': 'Import / Export',
  'Nhân viên': 'Staff',
  'Nhân viên (Staff)': 'Staff',
  'Người lao động': 'Worker',
  'Người lao động (Worker)': 'Worker',
  'Không có quyền truy cập (HTTP 403)': 'Access Denied (HTTP 403)',
  'Quay về trang được phép truy cập': 'Return to Permitted Workspace',
  'Khôi phục chuẩn vai trò': 'Reset Role Defaults',
  'Khóa bảo vệ Admin': 'Admin Safeguard Lock',
  'Tổng tài khoản': 'Total Accounts',
  'Đang hoạt động': 'Active',
  'Hoạt động': 'Active',
  'Đang bị khóa': 'Locked',
  'Đã khóa': 'Locked',
  'Nhóm vai trò RBAC': 'RBAC Role Groups',
  'Thêm tài khoản': 'Add Account',
  'Chọn vai trò:': 'Select role:',
  'Chỉ xem & tải': 'View & Download Only',
  'Phân hệ nghiệp vụ': 'Business Module',
  'Cả dòng': 'Row',
  'Xem': 'View',
  'Tạo mới': 'Create',
  'Chỉnh sửa': 'Edit',
  'Xóa': 'Delete',
  'Tải lên': 'Upload',
  'Tải xuống': 'Download',
  'Xuất Excel': 'Export Excel',
  'Lưu phân quyền': 'Save Permissions',
  'Lưu phân quyền *': 'Save Permissions *',
  'Tài khoản & Họ tên': 'Account & Full Name',
  'Email & Điện thoại': 'Email & Phone',
  'Phòng ban / Chức vụ': 'Department / Title',
  'Vai trò': 'Role',
  'Đăng nhập cuối': 'Last Login',
  'Chưa đăng nhập': 'Never signed in',
  'Bạn': 'You',
  'Admin ưu tiên': 'Admin first',
  'Họ tên A → Z': 'Full Name A → Z',
  'Đăng nhập gần nhất': 'Most recent login',
  'Tạo gần nhất': 'Newest created',

  // ── Dashboard ──────────────────────────────────────────────────────────────
  'Tổng quan Xuất Nhập Khẩu': 'Import-Export Executive Overview',
  'Kho chứng từ': 'Doc Vault',
  'Tất cả': 'All',
  'Năm nay': 'This Year',
  'Quý này': 'This Quarter',
  'Tháng này': 'This Month',
  'Cả hai': 'Both',
  'Kim ngạch nhập khẩu': 'Import Turnover',
  'Kim ngạch xuất khẩu': 'Export Turnover',
  'Cán cân thương mại': 'Trade Balance',
  'Nhập siêu': 'Trade Deficit',
  'Xuất siêu': 'Trade Surplus',
  'Cân bằng': 'Balanced',
  'Tiến độ & Thuế HQ': 'Progress & Customs Tax',
  'Thuế HQ ghi nhận': 'Recorded Customs Tax',
  'Xu hướng': 'Trend',
  'So sánh cột': 'Bar Compare',
  'Cán cân & Tấn': 'Balance & Tons',
  'Hoàn thiện bộ chứng từ': 'Document Set Completion',
  'Cần bổ sung CT': 'Docs Pending',
  'Tiến độ lô hàng': 'Shipment Pipeline',
  'Tất cả lô': 'All Shipments',
  'Phân luồng tờ khai HQ': 'Customs Channel Split',
  'Mở TKHQ': 'Open Customs',
  'Đối tác & Lịch tàu': 'Partners & Vessel ETA',
  'Nhắc việc nghiệp vụ tự động': 'Automated trade reminders',
  'Lệch gấp': 'Urgent',
  'Bản nháp': 'Draft',
  'CT & Booking': 'Docs & Booking',
  'Vận tải biển': 'Ocean Transit',
  'Cập cảng & HQ': 'Port & Customs',
  'Luồng xanh': 'Green Channel',
  'Luồng vàng': 'Yellow Channel',
  'Luồng đỏ': 'Red Channel',
  'Luồng Xanh': 'Green Channel',
  'Luồng Vàng': 'Yellow Channel',
  'Luồng Đỏ': 'Red Channel',
  'Luồng Xanh (1)': 'Green Channel (1)',
  'Luồng Vàng (2)': 'Yellow Channel (2)',
  'Luồng Đỏ (3)': 'Red Channel (3)',
  'Chờ phân luồng': 'Pending Channel',
  'Chưa phân luồng': 'Unassigned Channel',

  // ── Common Actions, Filters, Toolbar, Pagination ───────────────────────────
  'Thêm mới': 'Add New',
  'Lưu': 'Save',
  'Lưu thay đổi': 'Save Changes',
  'Lưu Cấu Hình': 'Save Settings',
  'Hủy': 'Cancel',
  'Hủy bỏ': 'Cancel',
  'Đặt lại': 'Reset',
  'Áp dụng': 'Apply',
  'Mặc định': 'Default',
  'Xong': 'Done',
  'Chọn tất cả': 'Select All',
  'Hiện tất cả': 'Show All',
  'Bỏ chọn': 'Clear Selection',
  'Xóa từ khóa': 'Clear search',
  'Xóa từ khóa tìm kiếm': 'Clear search keyword',
  'Làm mới': 'Refresh',
  'Làm mới dữ liệu': 'Refresh data',
  'Làm mới danh sách': 'Refresh list',
  'Nạp lại': 'Reload',
  'Nạp lại dữ liệu': 'Reload data',
  'Sửa': 'Edit',
  'Xem chi tiết': 'View Details',
  'Nhân bản': 'Duplicate',
  'Khôi phục': 'Restore',
  'Khóa': 'Lock',
  'Mở khóa': 'Unlock',
  'Cột': 'Columns',
  'Tùy chọn cột hiển thị': 'Customize Columns',
  'Tùy chỉnh cột hiển thị': 'Customize Columns',
  'In': 'Print',
  'Tải về': 'Download',
  'Tải file': 'Download file',
  'Tải file đính kèm': 'Download attachment',
  'Nhấn để tải tệp': 'Click to download',
  'Chọn tất cả trang này': 'Select all on this page',
  'Trang đầu': 'First page',
  'Trang trước': 'Previous page',
  'Trang sau': 'Next page',
  'Trang cuối': 'Last page',
  'Tổng số:': 'Total:',
  'bản ghi': 'records',
  'dòng / trang': 'rows / page',
  'Từ ngày': 'From Date',
  'Đến ngày': 'To Date',
  '7 ngày tới': 'Next 7 Days',
  'Toàn bộ thời gian': 'All Time',
  'Tất cả năm': 'All Years',
  'Tất cả tháng': 'All Months',
  'Mọi trạng thái': 'All Statuses',
  'Mọi loại hình': 'All Types',
  'Tất cả trạng thái': 'All Statuses',
  'Tất cả Đối tác': 'All Partners',
  'Tất cả Nhà cung cấp': 'All Suppliers',
  'Tất cả nhà cung cấp': 'All Suppliers',
  'Tất cả Khách hàng': 'All Customers',
  'Tất cả khách hàng': 'All Customers',
  'Mọi phân loại KH': 'All Customer Types',
  'Mọi luồng tiền': 'All Currency Flows',
  'Giá trị cao → thấp': 'Value High → Low',
  'Mới nhất trước': 'Newest First',
  'ETA gần nhất': 'Nearest ETA',

  // ── Table Headers & Trade Fields ───────────────────────────────────────────
  'STT': 'No.',
  'Thao tác': 'Actions',
  'Trạng thái': 'Status',
  'Loại hình': 'Flow Type',
  'Loại': 'Type',
  'Phân loại': 'Category',
  'Mã lô hàng': 'Shipment Code',
  'Mã lô': 'Shipment No.',
  'Mã lô nhập': 'Import Code',
  'Hồ sơ lô hàng': 'Shipment Dossier',
  'Lô hàng': 'Shipment',
  'Lô hàng liên kết': 'Linked Shipment',
  'Mã SKU': 'SKU Code',
  'Mã sợi (SKU)': 'Yarn SKU',
  'Mã hàng': 'Item Code',
  'Mã hàng (SKU)': 'Product SKU',
  'SKU đầu vào': 'Input SKU',
  'Tên hàng hóa mua': 'Purchased Material Name',
  'Tên hàng hóa mua vào': 'Purchased Material Name',
  'Tên hàng bán ra': 'Export Product Name',
  'Tên mặt hàng sợi': 'Yarn Product Name',
  'Tên hàng hóa': 'Commodity Name',
  'Tên hàng hóa / Quy cách': 'Product Name / Specs',
  'Tên mặt hàng / Quy cách': 'Item Name / Specs',
  'Tên mặt hàng xuất bán': 'Exported Item Name',
  'Tên mặt hàng': 'Item Name',
  'Mô tả hàng hóa': 'Goods Description',
  'Mặt hàng': 'Commodity',
  'Mặt hàng sợi': 'Yarn Item',
  'Hàng hóa': 'Goods',
  'Mã HS': 'HS Code',
  'ĐVT': 'Unit',
  'Số lượng': 'Quantity',
  'Số lượng (kg)': 'Quantity (kg)',
  'Sản lượng (kg)': 'Volume (kg)',
  'Sản lượng': 'Volume',
  'Khối lượng (KG)': 'Weight (KG)',
  'Khối lượng': 'Weight',
  'Số kiện': 'Cartons',
  'Tổng SL (kg)': 'Total Qty (kg)',
  'Tổng số kiện': 'Total Cartons',
  'Quy cách đóng gói': 'Packaging Spec',
  'Xuất xứ': 'Origin',
  'Xuất xứ mua': 'Purchase Origin',
  'Quốc gia': 'Country',
  'Quốc gia xuất xứ': 'Country of Origin',
  'Thị trường': 'Market',
  'Thị trường xuất': 'Export Market',
  'Tiền tệ': 'Currency',
  'Đơn giá': 'Unit Price',
  'Đơn giá / kg': 'Unit Price / kg',
  'Giá mua': 'Buy Price',
  'Giá mua vào': 'Purchase Price',
  'Giá mua gốc': 'Base Buy Price',
  'Giá bán': 'Sale Price',
  'Giá bán ra': 'Export Sale Price',
  'Mã SP mua': 'Input SKU',
  'Mã SP bán': 'Output SKU',
  'Mã bán': 'Sale SKU',
  'Biên độ': 'Margin',
  'Biên gộp': 'Gross Margin',
  'Biên gộp TB': 'Avg Margin',
  'Biên độ / Chênh lệch': 'Margin / Spread',
  'Chênh lệch / Biên gộp': 'Spread / Margin',
  'Phân loại & Luồng tiền': 'Customer Type & FX Flow',
  'Phân loại KH & Luồng tiền': 'Customer Type & FX Flow',
  'Phân loại KH': 'Customer Type',
  'Phân loại / Thị trường': 'Type / Market',
  'Khách hàng (Đầu ra)': 'Customer (Output)',
  'Công ty Mẹ': 'Parent Company',
  'Khách Nước Ngoài': 'Foreign Buyer',
  'Khách ngoại': 'Foreign',
  'Khách Nội Địa': 'Domestic Buyer',
  'Nội địa': 'Domestic',
  'Hiệu lực': 'Effective Date',
  'Ngày hiệu lực': 'Effective Date',
  'Thành tiền': 'Amount',
  'Tổng giá trị': 'Total Value',
  'Trị giá': 'Value',
  'Trị giá USD': 'Value (USD)',
  'Trị giá VNĐ': 'Value (VND)',
  'Kim ngạch': 'Turnover',
  'Kim ngạch USD': 'Turnover (USD)',
  'Kim ngạch VNĐ': 'Turnover (VND)',
  'Giá trị lô hàng': 'Shipment Value',
  'Giá trị nguyên tệ': 'Original Value',
  'Quy đổi VNĐ': 'VND Equivalent',
  'Thuế HQ (₫)': 'Customs Tax (₫)',
  'Trị giá tính thuế': 'Taxable Value',
  'Trị giá tính thuế (₫)': 'Taxable Value (₫)',
  'Tỷ giá NH': 'Bank FX Rate',
  'Tỷ giá QĐ': 'Customs FX Rate',
  'Ghi chú': 'Notes',
  'Ghi chú nội bộ': 'Internal Notes',
  'Người tạo': 'Created By',
  'Người thực hiện': 'Performed By',
  'Ngày tạo': 'Created Date',
  'Ngày lập': 'Issue Date',
  'Ngày ký': 'Signed Date',
  'Ngày ký hợp đồng': 'Contract Date',
  'Ngày phát hành': 'Issue Date',
  'Ngày tải lên': 'Upload Date',
  'Ngày GD': 'Trans. Date',
  'Thời gian': 'Timestamp',
  'Thời Gian': 'Timestamp',
  'Ngày tàu chạy (ETD)': 'ETD (Departure)',
  'Ngày cập cảng (ETA)': 'ETA (Arrival)',
  'Lịch tàu ETA': 'ETA Schedule',
  'Tàu / Chuyến': 'Vessel / Voyage',
  'Hãng tàu': 'Carrier',
  'Tuyến cảng (POL → POD)': 'Port Route (POL → POD)',
  'Hành trình (POL → POD)': 'Route (POL → POD)',
  'Số Invoice': 'Invoice No.',
  'Số hóa đơn (Invoice No.)': 'Invoice No.',
  'Số hợp đồng': 'Contract No.',
  'Số vận đơn (B/L No.)': 'B/L No.',
  'Vận đơn B/L': 'B/L',
  'Loại B/L': 'B/L Type',
  'Số Packing List': 'Packing List No.',
  'Tờ khai HQ': 'Customs Decl.',
  'TKHQ & Phân luồng': 'Declaration & Channel',
  'Bộ 5 chứng từ': '5-Doc Set',
  'Chứng từ': 'Documents',
  'Loại chứng từ': 'Doc Type',
  'Chứng từ C/O': 'C/O Document',
  'Tệp đính kèm': 'Attachments',
  'Dung lượng': 'File Size',
  'Đối tác': 'Partner',
  'Đối tác (NCC / KH)': 'Partner (Supplier / Cust)',
  'Đối tác (NCC / Khách hàng)': 'Partner (Supplier / Customer)',
  'Số điện thoại': 'Phone Number',
  'Phòng ban': 'Department',
  'Chức vụ': 'Position',
  'Địa chỉ trụ sở': 'Headquarters Address',
  'Địa Chỉ IP': 'IP Address',
  'Hành Động': 'Action',
  'Hành động': 'Action',
  'Phân Hệ': 'Module',
  'Phân hệ': 'Module',
  'Chi Tiết Thao Tác': 'Action Details',
  'Chi tiết': 'Details',
  'Thanh toán': 'Payment',
  'Tiến độ TT': 'Payment Progress',
  'Chính sách TT': 'Payment Terms',
  'Còn phải trả': 'Balance Due',
  'Đã thanh toán': 'Paid',
  'Chờ thanh toán': 'Pending Payment',
  'Đã thanh toán 30%': '30% Paid',
  'Đã thanh toán 70%': '70% Paid',
  'Phương thức': 'Method',
  'Số SP mua': 'Buy SKUs',
  'KH liên kết': 'Linked Cust.',
  'Số mã bán': 'Sale SKUs',
  'Nguồn NCC': 'Suppliers',
  'Danh sách mã sợi mua vào': 'Purchased Yarn SKUs',
  'Ma trận Mua → Bán': 'Buy → Sell Matrix',
  'Theo Nhà cung cấp': 'By Supplier',
  'Theo Khách hàng': 'By Customer',
  'Giá mua vào đang áp dụng': 'Active Purchase Prices',
  'Đã ánh xạ giá bán': 'Mapped to Sale Price',
  'Chưa có giá bán': 'Unmapped Sale Price',
  'Chưa ánh xạ đầu ra': 'No Sale Mapping',
  'Áp giá bán': 'Set Sale Price',
  'Biên âm / Mỏng (<3%)': 'Loss / Thin (<3%)',
  'Bảng Giá Mua →': 'Purchase Prices →',
  'Bảng Giá Bán →': 'Sale Prices →',

  // ── Shipment & Order Statuses ──────────────────────────────────────────────
  'Chuẩn bị chứng từ': 'Preparing Docs',
  'Yêu cầu Booking': 'Booking Requested',
  'Đã xác nhận Booking': 'Booking Confirmed',
  'Đang vận chuyển': 'In Transit',
  'Đã đến cảng': 'Arrived at Port',
  'Làm thủ tục HQ': 'Customs Clearance',
  'Đã thông quan': 'Customs Cleared',
  'Đã hoàn thành': 'Completed',
  'Chờ nhập hàng': 'Awaiting Cargo',
  'Đã hủy': 'Cancelled',
  'Đã lập': 'Issued',
  'Chưa có': 'None',
  'Chưa đọc': 'Unread',
  'Khác': 'Other',
  'Thông thường': 'Normal',
  'HĐ Nhập khẩu': 'Import Contract',
  'HĐ Xuất khẩu': 'Export Contract',
  'VNĐ': 'VND',

  // ── Toasts & Common Dialog Titles ──────────────────────────────────────────
  'Thành công': 'Success',
  'Lỗi': 'Error',
  'Thông báo': 'Notice',
  'Cảnh báo': 'Warning',
  'Đăng nhập thành công!': 'Signed in successfully!',
  'Mở hồ sơ lô hàng': 'Open shipment dossier',
  'Mở hồ sơ chi tiết lô hàng': 'Open shipment detail dossier',
  'Quay lại danh sách lô hàng': 'Back to shipments list',
  'Xóa lô hàng': 'Delete shipment',
  'Mở khóa lô hàng đã chốt sổ': 'Unlock closed shipment',
  'Từ ngày không được lớn hơn Đến ngày!': 'From Date cannot be later than To Date!',
};

// Regex patterns for dynamic numeric/composite UI strings
const PATTERN_RULES = [
  [/^Cảnh báo ETA \((\d+)\)$/i, 'ETA Alerts ($1)'],
  [/^Toàn bộ thời gian \((\d+) (.+)\)$/i, (_, n, rest) => `All Time (${n} ${translatePhrase(rest)})`],
  [/^Tháng (\d+)\/(\d{4})\s*·\s*(\d+) lô$/i, 'Month $1/$2 · $3 shipments'],
  [/^Năm (\d{4})\s*·\s*(\d+) lô$/i, 'Year $1 · $2 shipments'],
  [/^(.+) → (.+) · (\d+) lô$/i, '$1 → $2 · $3 shipments'],
  [/^(\d+) lô nhập khẩu$/i, '$1 import shipments'],
  [/^(\d+) lô xuất khẩu$/i, '$1 export shipments'],
  [/^(\d+) lô nhập$/i, '$1 import shipments'],
  [/^(\d+) lô xuất$/i, '$1 export shipments'],
  [/^(\d+) lô hàng$/i, '$1 shipments'],
  [/^(\d+) đã chọn$/i, '$1 selected'],
  [/^Xuất Excel \((\d+)\)$/i, 'Export Excel ($1)'],
  [/^Cột hiển thị \(tối thiểu (\d+)\)$/i, 'Visible columns (min $1)'],
  [/^Tùy chọn hiển thị cột \(tối thiểu (\d+) cột\)$/i, 'Customize columns (min $1)'],
  [/^Tùy chỉnh cột hiển thị \(tối thiểu (\d+) cột\)$/i, 'Customize columns (min $1)'],
  [/^Danh sách tài khoản \((\d+)\)$/i, 'Accounts List ($1)'],
  [/^Ma trận phân quyền \((\d+)\)$/i, 'RBAC Matrix ($1)'],
  [/^Tất cả vai trò \((\d+)\)$/i, 'All Roles ($1)'],
  [/^Tất cả phòng ban \((\d+)\)$/i, 'All Departments ($1)'],
  [/^(\d+) nhóm$/i, '$1 groups'],
  [/^(\d+) tài khoản$/i, '$1 accounts'],
  [/^Tổng hiển thị:\s*(\d+) tài khoản$/i, 'Showing: $1 accounts'],
  [/^Hiển thị (\d+)\s*\/\s*(\d+) tài khoản$/i, 'Showing $1 / $2 accounts'],
  [/^Hiển thị (\d+)\s*[–-]\s*(\d+)\s*\/\s*(\d+)(.*)$/i, (_, a, b, c, rest) => `Showing ${a}–${b} of ${c}${rest ? ' ' + translatePhrase(rest.trim()) : ''}`],
  [/^Trang (\d+)\s*\/\s*(\d+)$/i, 'Page $1 / $2'],
  [/^Nhắc việc \((\d+)\)$/i, 'Reminders ($1)'],
  [/^Tất cả \((\d+)\)$/i, 'All ($1)'],
  [/^Chứng từ \((\d+)\)$/i, 'Documents ($1)'],
  [/^Hải quan \((\d+)\)$/i, 'Customs ($1)'],
  [/^(\d+) chốt sổ\s*·\s*(\d+) đang mở$/i, '$1 closed · $2 open'],
  [/^(\d+) mã chưa có giá bán$/i, '$1 unmapped SKUs'],
  [/^(\d+) bản ghi$/i, '$1 records'],
  [/^(\d+) dòng đối soát$/i, '$1 pricing rows'],
  [/^(\d+) bảng giá mua$/i, '$1 purchase prices'],
  [/^(\d+) bảng giá bán$/i, '$1 sale prices'],
  [/^(\d+) nhà cung cấp$/i, '$1 suppliers'],
  [/^(\d+) khách hàng$/i, '$1 customers'],
  [/^(\d+) sản phẩm$/i, '$1 products'],
  [/^(\d+) lô$/i, '$1 shipments'],
  [/^Biểu đồ kim ngạch Nhập – Xuất năm (\d{4})$/i, 'Import – Export Turnover Chart ($1)'],
  [/^Đối chiếu giá trị Nhập khẩu, Xuất khẩu và sản lượng theo từng tháng$/i, 'Monthly comparison of Import value, Export value, and cargo volume'],
  [/^Tổng bảng giá:\s*(\d+)$/i, 'Total prices: $1'],
  [/^Tổng ánh xạ bán:\s*(\d+)$/i, 'Total sale mappings: $1'],
  [/^Biên dương:\s*(\d+)$/i, 'Positive margin: $1'],
  [/^Biên âm:\s*(\d+)$/i, 'Negative margin: $1'],
  [/^Đã ánh xạ:\s*(\d+)$/i, 'Mapped: $1'],
  [/^Chưa ánh xạ:\s*(\d+)$/i, 'Unmapped: $1'],
  [/^Tìm (.+?)(?:\.{1,3}|…)$/i, (_, rest) => `Search ${translateSubTokens(rest)}...`],
  [/^Đang nạp (.+?)[…\.]+$/i, 'Loading data…'],
  [/^Đang tải (.+?)[…\.]+$/i, 'Loading data…'],
  [/^Đang tổng hợp (.+?)[…\.]+$/i, 'Aggregating data…'],
  [/^Không có (.+) phù hợp$/i, 'No matching records found'],
  [/^Không tìm thấy (.+) phù hợp$/i, 'No matching records found'],
  [/^Chưa có dữ liệu (.+)$/i, 'No data available yet'],
  [/^Đã chuyển đổi sang ngôn ngữ: (.+)$/i, 'Switched display language to: $1'],
  [/^Đã chuyển sang giao diện (Sáng|Tối)$/i, (_, m) => `Switched to ${m === 'Tối' ? 'Dark' : 'Light'} Mode`],
];

// Micro-tokens for fallback translation inside placeholders/labels
const SUB_TOKENS = [
  ['mã SKU', 'SKU'],
  ['mã SP', 'product code'],
  ['mã sợi', 'yarn SKU'],
  ['mã lô hàng', 'shipment code'],
  ['mã lô', 'shipment code'],
  ['tên hàng', 'item name'],
  ['tên sợi', 'yarn name'],
  ['nhà cung cấp', 'supplier'],
  ['khách hàng', 'customer'],
  ['thị trường', 'market'],
  ['đối tác', 'partner'],
  ['phòng ban', 'department'],
  ['họ tên', 'full name'],
  ['tờ khai', 'declaration'],
  ['vận đơn', 'B/L'],
  ['hợp đồng', 'contract'],
  ['NCC', 'supplier'],
  ['KH', 'customer'],
];

const VN_CHAR_RE = /[àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđĐ]/;
const ORIGINAL_TEXT = new WeakMap();
const LAST_TRANSLATED_TEXT = new WeakMap();
const ORIGINAL_ATTRS = new WeakMap();
const TRANSLATABLE_ATTRS = ['placeholder', 'title', 'aria-label'];
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'CODE', 'PRE', 'TEXTAREA', 'SVG', 'PATH', 'NOSCRIPT']);

let currentLang = (typeof localStorage !== 'undefined' && typeof localStorage?.getItem === 'function' && localStorage.getItem(STORAGE_KEY) === 'EN') ? 'EN' : 'VN';
let observer = null;
let pendingFrame = false;
let isApplying = false;

function translateSubTokens(str) {
  let out = String(str || '').trim();
  for (const [vi, en] of SUB_TOKENS) {
    out = out.replace(new RegExp(vi.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), en);
  }
  return out;
}

export function translatePhrase(raw) {
  if (!raw || typeof raw !== 'string') return raw;
  const trimmed = raw.trim();
  if (!trimmed) return raw;

  // Quick bypass for non-Vietnamese strings unless explicitly in dictionary
  if (!VN_CHAR_RE.test(trimmed) && !(trimmed in VI_TO_EN)) return raw;

  const normalized = trimmed.replace(/\s+/g, ' ');
  if (normalized in VI_TO_EN) {
    return preserveEdgeSpaces(raw, VI_TO_EN[normalized]);
  }

  // Case-insensitive exact check for uppercase headings like "NHÀ CUNG CẤP"
  for (const key in VI_TO_EN) {
    if (key.toLowerCase() === normalized.toLowerCase()) {
      const val = VI_TO_EN[key];
      const isAllUpper = normalized === normalized.toUpperCase() && normalized !== normalized.toLowerCase();
      return preserveEdgeSpaces(raw, isAllUpper ? val.toUpperCase() : val);
    }
  }

  // Trailing colon handling (e.g. "Khách hàng:" -> "Customer:")
  if (normalized.endsWith(':')) {
    const base = normalized.slice(0, -1).trim();
    if (base in VI_TO_EN) {
      return preserveEdgeSpaces(raw, `${VI_TO_EN[base]}:`);
    }
  }

  // Pattern rules
  for (const [re, repl] of PATTERN_RULES) {
    if (re.test(normalized)) {
      return preserveEdgeSpaces(raw, normalized.replace(re, repl));
    }
  }

  // Compound separator fallback ("A — B", "A · B")
  for (const sep of [' — ', ' · ', ' / ']) {
    if (normalized.includes(sep)) {
      const parts = normalized.split(sep);
      let anyChanged = false;
      const mapped = parts.map(p => {
        const t = translatePhrase(p);
        if (t !== p) anyChanged = true;
        return t;
      });
      if (anyChanged) return preserveEdgeSpaces(raw, mapped.join(sep));
    }
  }

  return raw;
}

function preserveEdgeSpaces(original, translated) {
  const lead = original.match(/^\s*/)?.[0] || '';
  const trail = original.match(/\s*$/)?.[0] || '';
  return `${lead}${translated}${trail}`;
}

export function getLang() {
  return currentLang;
}

export function isEnglish() {
  return currentLang === 'EN';
}

export function t(viText, enText) {
  if (currentLang === 'EN') {
    return enText !== undefined ? enText : translatePhrase(viText);
  }
  return viText;
}

function shouldSkipElement(el) {
  if (!el || el.nodeType !== 1) return true;
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (el.hasAttribute('data-no-i18n') || el.classList?.contains('notranslate')) return true;
  return false;
}

function processTextNode(node, lang) {
  const parent = node.parentElement;
  if (!parent || shouldSkipElement(parent) || parent.closest('[data-no-i18n], .notranslate, code, pre, script, style')) {
    return;
  }

  const cur = node.nodeValue || '';
  if (!cur.trim()) return;

  if (!ORIGINAL_TEXT.has(node)) {
    ORIGINAL_TEXT.set(node, cur);
  } else {
    const lastOut = LAST_TRANSLATED_TEXT.get(node);
    // If JS updated this node dynamically to a brand-new Vietnamese string, capture new original!
    if (lastOut !== undefined && cur !== lastOut && cur !== ORIGINAL_TEXT.get(node)) {
      ORIGINAL_TEXT.set(node, cur);
    }
  }

  const origVi = ORIGINAL_TEXT.get(node);
  const nextVal = lang === 'EN' ? translatePhrase(origVi) : origVi;
  if (cur !== nextVal) {
    node.nodeValue = nextVal;
  }
  LAST_TRANSLATED_TEXT.set(node, nextVal);
}

function processElementAttrs(el, lang) {
  if (shouldSkipElement(el)) return;
  let map = ORIGINAL_ATTRS.get(el);

  for (const attr of TRANSLATABLE_ATTRS) {
    if (!el.hasAttribute(attr)) continue;
    const cur = el.getAttribute(attr) || '';
    if (!cur.trim()) continue;

    if (!map) {
      map = {};
      ORIGINAL_ATTRS.set(el, map);
    }
    if (!(attr in map)) {
      map[attr] = { orig: cur, last: cur };
    } else if (cur !== map[attr].last && cur !== map[attr].orig) {
      map[attr].orig = cur;
    }

    const nextVal = lang === 'EN' ? translatePhrase(map[attr].orig) : map[attr].orig;
    if (cur !== nextVal) {
      el.setAttribute(attr, nextVal);
    }
    map[attr].last = nextVal;
  }
}

export function applyI18nToTree(root = document.body) {
  if (!root || isApplying) return;
  isApplying = true;
  try {
    const lang = currentLang;
    document.documentElement.setAttribute('lang', lang === 'EN' ? 'en' : 'vi');

    if (root.nodeType === 1) {
      processElementAttrs(root, lang);
    }

    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, null);
    let node = walker.nextNode();
    while (node) {
      if (node.nodeType === 3) {
        processTextNode(node, lang);
      } else if (node.nodeType === 1) {
        processElementAttrs(node, lang);
      }
      node = walker.nextNode();
    }

    // Sync document title
    if (document.title) {
      if (!document.documentElement.dataset.origTitle || (document.title !== document.documentElement.dataset.lastTitle && document.title !== document.documentElement.dataset.origTitle)) {
        document.documentElement.dataset.origTitle = document.title;
      }
      const origTitle = document.documentElement.dataset.origTitle;
      const nextTitle = lang === 'EN' ? translatePhrase(origTitle) : origTitle;
      if (document.title !== nextTitle) document.title = nextTitle;
      document.documentElement.dataset.lastTitle = nextTitle;
    }

    syncLangButtons();
  } finally {
    isApplying = false;
  }
}

function syncLangButtons() {
  const label = currentLang === 'EN' ? 'EN' : 'VN';
  ['btn-lang-toggle', 'btn-login-lang-toggle'].forEach(id => {
    const btn = document.getElementById(id);
    if (btn) {
      const span = btn.querySelector('[data-lang-label]');
      if (span) span.textContent = label;
      else btn.textContent = label;
      btn.setAttribute('title', currentLang === 'EN' ? 'Switch to Vietnamese (VN)' : 'Đổi sang Tiếng Anh (EN)');
      btn.classList.toggle('is-en', currentLang === 'EN');
    }
  });
}

function scheduleTranslate() {
  if (currentLang !== 'EN' || pendingFrame) return;
  pendingFrame = true;
  requestAnimationFrame(() => {
    pendingFrame = false;
    applyI18nToTree(document.body);
  });
}

export function setLang(nextLang) {
  const normalized = String(nextLang || 'VN').toUpperCase() === 'EN' ? 'EN' : 'VN';
  currentLang = normalized;
  try {
    localStorage.setItem(STORAGE_KEY, normalized);
  } catch {}
  applyI18nToTree(document.body);
  window.dispatchEvent(new CustomEvent('xnk:lang-changed', { detail: { lang: normalized } }));
  return normalized;
}

export function toggleLang() {
  return setLang(currentLang === 'VN' ? 'EN' : 'VN');
}

export function initI18n() {
  syncLangButtons();
  if (currentLang === 'EN') {
    applyI18nToTree(document.body);
  }

  if (observer) observer.disconnect();
  observer = new MutationObserver((mutations) => {
    if (isApplying || currentLang !== 'EN') return;
    for (const m of mutations) {
      if (m.type === 'childList' && m.addedNodes.length > 0) {
        scheduleTranslate();
        return;
      }
      if (m.type === 'characterData') {
        scheduleTranslate();
        return;
      }
    }
  });

  observer.observe(document.body, {
    childList: true,
    subtree: true,
    characterData: true
  });
}

if (typeof window !== 'undefined') {
  window.xnkI18n = { getLang, setLang, toggleLang, t, translatePhrase, applyI18nToTree };
}
