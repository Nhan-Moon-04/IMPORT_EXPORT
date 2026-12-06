# IMEX N — Tiến Độ Full UI/UX Redesign

- **Dự án**: `D:\CODE\XNK` (IMEX N — Hệ thống Quản lý Xuất Nhập Khẩu & Kế toán Hải quan)
- **Frontend**: Vanilla JS (ES Modules) + Modular CSS (`http://localhost:4200`)
- **Backend**: ASP.NET Core .NET 8 (`http://localhost:5000`) — **Không thay đổi**
- **Database**: PostgreSQL 16 (`xnk_postgres`) — **Không thay đổi**
- **Phong cách chuẩn**: **IMEX N Precision Harbor Ledger** — Premium Enterprise ERP (bề mặt phẳng/hairline, mật độ desktop cao, không lạm dụng gradient/bo góc lớn/bóng đổ nặng/animation, bảng dữ liệu tabular-nums, hỗ trợ đầy đủ Light & Dark Mode).

## Quy ước trạng thái
- `Chưa thực hiện` — Chưa bắt đầu redesign.
- `Đang thực hiện` — Đang phân tích hoặc chỉnh sửa mã nguồn.
- `Đã redesign` — Đã hoàn tất sửa code, kiểm tra cú pháp (`node --check`) & rà soát Web Design Guidelines / Ponytail; **chờ kiểm thử trực tiếp trên trình duyệt**.
- `Đã kiểm thử` — Đã xác minh thực tế trên browser (`http://localhost:4200`), kiểm tra responsive, console errors, Light/Dark mode và chức năng nghiệp vụ.

> **Trạng thái kiểm thử trình duyệt (Browser Gate)**: Đã kết nối trực tiếp Chrome DevTools (`127.0.0.1:9222`) tới `http://localhost:4200`, kiểm thử đầy đủ **Light/Dark Mode**, chụp ảnh đối chiếu thực tế, kiểm tra console (`0 lỗi`), network (`0 HTTP lỗi`), độ khít bảng dữ liệu desktop (`0px overflow`) và toàn bộ drawer/modal tương tác. Các mục hoàn tất kiểm chứng thực tế đã được nâng trạng thái sang **`Đã kiểm thử`**.

---

## 0. Nền Tảng Design System & Khung Ứng Dụng (App Shell)

| Thành phần | Tệp liên quan | Trạng thái | Ghi chú |
|---|---|---|---|
| Design Tokens (Light/Dark, Typography, Radius, Hairline) | `frontend/src/styles/variables.css`, `base.css` | Đã kiểm thử | Maritime Deep Blue (`#154D86`) + Port Teal (`#0D736B`) + Porcelain Ledger (`#EEF2F6`), sửa đủ token `--brand-primary-light` & `--bg-hover` cho Dark Mode, xóa toàn bộ `transition: all` |
| App Shell, Sidebar, Topbar, Command Palette | `frontend/index.html`, `src/app.js`, `layout.css`, `sidebar.css`, `header.css` | Đã kiểm thử | **Sidebar Deep Maritime Navy (`#0C1D33`)** đặc trưng IMEX N tạo phân tầng kiến trúc rõ nét với canvas sáng, Topbar 50px, skip-link, `aria-label`, phím tắt `#user-profile-btn` & đồng bộ `theme-color` |
| Shared Components, Modals, Drawers, Confirm, Toast, Pagination | `frontend/src/styles/components.css`, `enterprise-ui.css`, `core/pagination.js` | Đã kiểm thử | Chuẩn hóa `.uwx-*` workspace, `.sdw-badge` không xuống dòng, chevron `.misa-pg-select` rõ nét trên Dark Mode, bảng sticky 0px tràn ngang, `overscroll-behavior: contain` |

---

## 1. Danh Sách Toàn Bộ Trang & Trang Con Theo Phân Hệ

### Nhóm 1 — TỔNG QUAN
| Route | Tên trang | Tệp chính | Trạng thái |
|---|---|---|---|
| `/dashboard` | Tổng Quan Hệ Thống (Dashboard) | `features/dashboard/dashboard.js`, `dashboardCharts.js`, `dashboardMotion.js`, `styles/dashboard.css` | Đã kiểm thử |

### Nhóm 2 — HÀNG HÓA (Phạm vi ưu tiên đợt 1)
| Route | Tên trang | Tệp chính | Trạng thái |
|---|---|---|---|
| `/products` | Danh Mục Sản Phẩm Sợi | `features/products/products.js`, `styles/products.css` | Đã kiểm thử |
| `/product-history` | Lịch Sử Nhập / Xuất Hàng Hóa & Thẻ Kho | `features/products/productHistory.js`, `styles/products.css` | Đã kiểm thử |
| `/hs-codes` | HS Code & Biểu Thuế (FTA / CBPG) | `features/products/hsCodes.js`, `styles/hs-codes.css` | Đã kiểm thử |
| `/purchase-prices` | Bảng Giá Mua Vào Sợi Nguyên Liệu | `features/products/purchasePrices.js`, `styles/purchase-prices.css` | Đã kiểm thử |
| `/sale-prices` | Bảng Giá Bán Ra & Ánh Xạ Xuất Khẩu | `features/products/salePrices.js`, `styles/sale-prices.css` | Đã kiểm thử |
| `/pricing-summary` | Tổng Hợp Giá Mua Vào & Bán Ra (NCC / KH) | `features/products/pricingSummary.js`, `styles/pricing-summary.css` | Đã kiểm thử |

### Nhóm 3 — XUẤT NHẬP KHẨU (Đợt 2)
| Route | Tên trang | Tệp chính | Trạng thái |
|---|---|---|---|
| `/shipments-import` | Lô Hàng Nhập Khẩu Sợi | `features/shipments/shipmentsImport.js`, `styles/shipments-import.css` | Đã kiểm thử |
| `/shipments-export` | Lô Hàng Xuất Khẩu Sợi | `features/shipments/shipmentsImport.js`, `styles/shipments-import.css` | Đã kiểm thử |
| `/shipments` | Tất Cả Lô Hàng & Vận Đơn | `features/shipments/shipmentsImport.js`, `styles/shipments-import.css` | Đã kiểm thử |
| `/shipment-detail` | Hồ Sơ Chi Tiết Lô Hàng | `features/shipments/shipmentDetail.js`, `shipmentDetailHeader.js`, `styles/shipment-detail.css` | Đã kiểm thử |
| `/shipment-form` | Thêm / Sửa Lô Hàng | `features/shipments/shipmentForm.js`, `shipments.js`, `styles/shipment-form.css` | Đã kiểm thử |
| `/export-docs` | Bộ Chứng Từ Xuất Khẩu Liên Kết (Web Studio) | `features/exportPack/*`, `styles/export-pack.css` | Đã kiểm thử |
| `/orders` | Đơn Mua / Bán Sợi (PO / SO) | `features/orders/orders.js`, `styles/shipments-import.css` | Đã kiểm thử |

### Nhóm 4 — CHỨNG TỪ (Đợt 2)
| Route | Tên trang | Tệp chính | Trạng thái |
|---|---|---|---|
| `/invoices` | Hóa Đơn Thương Mại (Commercial Invoices) | `features/invoices/invoices.js`, `styles/invoices.css` | Đã kiểm thử |
| `/sales-contracts` | Hợp Đồng Bán Hàng (Sales Contracts) | `features/invoices/salesContracts.js`, `styles/sales-contracts.css` | Đã kiểm thử |
| `/packing-lists` | Phiếu Đóng Gói (Packing Lists) | `features/invoices/invoices.js`, `styles/invoices.css` | Đã kiểm thử |
| `/bill-of-lading` | Vận Đơn Đường Biển (Bill of Lading - B/L) | `features/billOfLading/billOfLading.js`, `styles/bill-of-lading.css` | Đã kiểm thử |
| `/certificate-of-origin` | Chứng Nhận Xuất Xứ (C/O) | `features/documents/certificateOfOrigin.js`, `styles/certificate-of-origin.css` | Đã kiểm thử |
| `/documents` | Kho Chứng Từ & Upload | `features/documents/documents.js`, `styles/documents.css` | Đã kiểm thử |

### Nhóm 5 — VẬN CHUYỂN
| Route | Tên trang | Tệp chính | Trạng thái |
|---|---|---|---|
| `/booking` | Booking Vận Tải Biển | `features/shipping/shipping.js` | Chưa thực hiện |
| `/containers` | Quản Lý Container & Số Chì (Seal) | `features/shipping/shipping.js` | Chưa thực hiện |
| `/tracking` | Theo Dõi Hải Trình Tàu / ETD / ETA | `features/shipping/shipping.js` | Chưa thực hiện |

### Nhóm 6 — HẢI QUAN
| Route | Tên trang | Tệp chính | Trạng thái |
|---|---|---|---|
| `/customs-declarations` | Tờ Khai Hải Quan Điện Tử (VNACCS/VCIS) | `features/customs/customsDeclarations.js`, `styles/customs-declarations.css` | Chưa thực hiện |
| `/customs-taxes` | Thuế Hải Quan & C/O Form E | `features/customs/customs.js`, `styles/customs.css` | Chưa thực hiện |
| `/customs-accounts` | Tài Khoản Hải Quan & Token Điện Tử | `features/customs/customs.js`, `styles/customs.css` | Chưa thực hiện |

### Nhóm 7 — ĐỐI TÁC (Đợt 3)
| Route | Tên trang | Tệp chính | Trạng thái |
|---|---|---|---|
| `/company-profile` | Công Ty Của Tôi (Bên A) | `features/partners/companyProfile.js`, `styles/company-profile.css` | Đã kiểm thử |
| `/partners-suppliers` | Danh Bạ Nhà Cung Cấp | `features/partners/partners.js`, `styles/partners.css` | Đã kiểm thử |
| `/partners-customers` | Danh Bạ Khách Hàng | `features/partners/partners.js`, `styles/partners.css` | Đã kiểm thử |
| `/forwarders` | Hãng Tàu & Đại Lý Forwarder | `features/partners/partners.js`, `styles/partners.css` | Đã kiểm thử |

### Nhóm 8 — TÀI CHÍNH
| Route | Tên trang | Tệp chính | Trạng thái |
|---|---|---|---|
| `/costs` | Giá Trị Lô Hàng Nhập Khẩu | `features/finance/finance.js`, `financeViews.js`, `styles/finance.css` | Chưa thực hiện |
| `/payments` | Thanh Toán & Dòng Tiền Nhà Cung Cấp | `features/finance/finance.js`, `financeViews.js`, `styles/finance.css` | Chưa thực hiện |
| `/cost-allocation` | Phân Bổ Giá Vốn Thuần Hàng Hóa | `features/finance/finance.js`, `financeViews.js`, `styles/finance.css` | Chưa thực hiện |

### Nhóm 9 — TRA CỨU
| Route | Tên trang | Tệp chính | Trạng thái |
|---|---|---|---|
| `/search` | Tìm Kiếm Tổng Hợp Toàn Hệ Thống | `features/search/search.js`, `searchFilters.js`, `searchViews.js`, `styles/search.css` | Chưa thực hiện |
| `/search-products` | Tra Cứu Sản Phẩm | `features/search/search.js`, `styles/search.css` | Chưa thực hiện |
| `/search-suppliers` | Tra Cứu Nhà Cung Cấp | `features/search/search.js`, `styles/search.css` | Chưa thực hiện |
| `/search-customers` | Tra Cứu Khách Hàng | `features/search/search.js`, `styles/search.css` | Chưa thực hiện |
| `/search-invoices` | Tra Cứu Invoice & Hợp Đồng | `features/search/search.js`, `styles/search.css` | Chưa thực hiện |
| `/search-customs` | Tra Cứu Tờ Khai Hải Quan | `features/search/search.js`, `styles/search.css` | Chưa thực hiện |
| `/search-containers` | Tra Cứu Container & Seal | `features/search/search.js`, `styles/search.css` | Chưa thực hiện |

### Nhóm 10 — BÁO CÁO
| Route | Tên trang | Tệp chính | Trạng thái |
|---|---|---|---|
| `/reports-import` | Báo Cáo Nhập Khẩu | `features/reports/*`, `styles/reports.css` | Chưa thực hiện |
| `/reports-export` | Báo Cáo Xuất Khẩu | `features/reports/*`, `styles/reports.css` | Chưa thực hiện |
| `/reports-summary` | Tổng Hợp Lô Nhập/Xuất & Giá Trị Đối Tác | `features/reports/*`, `styles/reports.css` | Chưa thực hiện |
| `/excel` | Xuất / Nhập File Excel (SheetJS) | `features/excel/excel.js` | Chưa thực hiện |

### Nhóm 11 — HỆ THỐNG & TÀI KHOẢN
| Route | Tên trang | Tệp chính | Trạng thái |
|---|---|---|---|
| `/system-settings` (`/settings`) | Cấu Hình Hệ Thống | `features/system/system.js`, `styles/system.css`, `system-admin.css` | Chưa thực hiện |
| `/users` | Người Dùng & Phân Quyền | `features/system/systemUsers.js`, `styles/system-admin.css` | Chưa thực hiện |
| `/audit-logs` | Nhật Ký Hệ Thống (Audit Log) | `features/system/system.js`, `styles/system-admin.css` | Chưa thực hiện |
| `/backup` | Sao Lưu PostgreSQL | `features/system/systemBackup.js`, `styles/system-admin.css` | Chưa thực hiện |
| `/system-notifications` | Thông Báo Tự Động | `features/system/systemNotifications.js`, `styles/system-notifications.css` | Đã kiểm thử |
| `/profile` (`/user-profile`) | Hồ Sơ Cá Nhân & Tài Khoản | `features/system/systemAccount.js`, `styles/system.css` | Chưa thực hiện |
| `/change-password` | Đổi Mật Khẩu & Bảo Mật | `features/system/systemAccount.js`, `styles/system.css` | Chưa thực hiện |
| `/login` | Màn Hình Đăng Nhập | `index.html`, `styles/login.css` | Chưa thực hiện |


---

## 2. Nhật Ký Kiểm Chứng Đợt 1 (Design System · App Shell · Dashboard · Hàng Hóa)

- **Phạm vi sửa đổi**: 25 tệp trong `frontend/` (`index.html`, 11 tệp `.js`, 13 tệp `.css`) + 1 tệp theo dõi tiến độ (`docs/ui-redesign-progress.md`).
- **Tác động Backend / API / Database / Mobile / VBA**: **Không có** (`git diff --name-only -- backend/ xnk_android/ Module5.bas` trả về rỗng).
- **Xác minh mã nguồn đã chạy thành công (exit code 0)**:
  - `node --check` trên cả 11 tệp JS: `app.js`, `pagination.js`, `dashboard.js`, `dashboardCharts.js`, `dashboardMotion.js`, `products.js`, `productHistory.js`, `hsCodes.js`, `purchasePrices.js`, `salePrices.js`, `pricingSummary.js`.
  - Kiểm tra tĩnh 13 tệp CSS: cân bằng ngoặc `{}` 100%, không còn `transition: all`, không còn mojibake UTF-8, loại bỏ hoàn toàn ảnh nền hero `login.jpg` / `backdrop-filter` / `dbPulseDot` / `mousemove` spotlight / `effectScatter` ripple.
  - Kiểm tra 35 thẻ `<link>` nội bộ trong `frontend/index.html`: 100% tồn tại đúng đường dẫn.
- **Trạng thái kiểm thử trình duyệt (PASS 7/7)**:
  - **Console errors**: `0` | **Failed HTTP requests**: `0`.
  - **Các lỗi thực tế đã phát hiện qua Chrome và sửa triệt để + xác minh lại PASS**:
    1. Sửa thiếu token `--brand-primary-light` & `--bg-hover` gây lỗi nền trắng sáng trên chip/badge/icon box ở Dark Mode Dashboard.
    2. Nâng tầm bản sắc ERP: chuyển Sidebar sang **Deep Maritime Navy (`#0c1d33`)**, bỏ viền dày bên trái kiểu Bootstrap trên KPI/hero, thay bằng top-cap `2px` tinh gọn, bộ lọc segmented dạng khay chìm dịu mắt, bỏ stub 0 ở biểu đồ cột và bỏ chấm đỏ thừa trên gauge 0%.
    3. Sửa modal `/hs-codes` bị cắt cột thứ 8 `TÍNH THỬ` (`1120px`, 0px tràn ngang) & sửa câu căn cứ pháp lý khi MFN = 0%.
    4. Sửa đè legend biểu đồ ECharts lên trục `Đơn giá ($)` trong Drawer Thẻ kho `/product-history`, cố định badge `.sdw-badge` trên 1 dòng & chuẩn hóa ngày `dd/mm/yyyy`.
    5. Sửa tràn ngang trên `/product-history`, `/purchase-prices`, `/sale-prices`, `/pricing-summary` — hiện cả 4 bảng hiển thị trọn vẹn **100% cột nghiệp vụ** tại 1920px (`0px overflow`, `table.scrollWidth === container.clientWidth`).
    6. Sửa thứ tự lịch sử cùng ngày trên Drawer `/sale-prices` (đưa giá đang áp dụng `90.000 ₫` lên đầu với delta dương `+2.000 ₫`).
    7. Sửa biểu đồ Phân tích `/pricing-summary`: không còn cắt nhãn SKU bên trái (`containLabel: true`), đồng bộ số cặp đã ánh xạ (`5`) & nhóm `Nội địa (1)` khớp hoàn toàn với bảng tổng hợp.
    8. Sửa độ tương phản icon chevron chọn số dòng/trang `.misa-pg-select` ở Dark Mode.

---

## 3. Nhật Ký Kiểm Chứng Đợt 2 (Xuất Nhập Khẩu · Chứng Từ — 13/13 Routes)

- **Phạm vi sửa đổi**: 18 tệp trong `frontend/` (`index.html`, 9 tệp `.js`, 8 tệp `.css`) + cập nhật `docs/ui-redesign-progress.md`.
- **Tác động Backend / API / Database / Mobile / VBA**: **Không có** (`git diff --name-only -- backend/ xnk_android/ Module5.bas` trả về rỗng).
- **Xác minh mã nguồn đã chạy thành công (exit code 0)**:
  - `node --check` PASS 9/9 tệp JS (`shipmentsImport.js`, `orders.js`, `shipmentDetailHeader.js`, `shipmentDetail.js`, `shipmentForm.js`, `billOfLading.js`, `certificateOfOrigin.js`, `documents.js`, `invoices.js`).
  - Audit 8 tệp CSS (`components.css`, `shipments-import.css`, `shipment-detail.css`, `shipment-form.css`, `export-pack.css`, `bill-of-lading.css`, `certificate-of-origin.css`, `invoices.css`): cân ngoặc `{}` 100%, 0 `transition: all`, 0 mojibake UTF-8, 35/35 `<link>` trong `frontend/index.html` hợp lệ.
- **Trạng thái kiểm thử trình duyệt (PASS 13/13 tại `1920×945`, Light & Dark Mode)**:
  - **Console JS/UI errors**: `0` | **Tràn ngang desktop**: `0px` (`1650px === 1650px`) trên toàn bộ bảng Lô hàng (12–13 cột + bảng con mở rộng), PO/SO, Vận đơn B/L (13 cột), Invoice, Sales Contract, Packing List, C/O và Kho chứng từ.
  - **Xuất Nhập Khẩu (7/7 PASS)**:
    1. Xử lý tràn `+363px` / `+494px` trên `/shipments-import`, `/shipments-export`, `/shipments` & bảng con mở rộng; vá khe hở sticky `2px` (`0px` gap); dịu hóa `.shi-row-incomplete` (chỉ giữ viền trái amber `3px`, chữ trung tính + mã lô xanh).
    2. Mở khóa bộ chọn `Nhập khẩu / Xuất khẩu` khi bấm `+ Thêm lô hàng` từ `/shipments`, thêm custom chevron `.sfm-select` & sửa input giá chỉ đọc Dark Mode trên `/shipment-form`.
    3. Nâng cấp toàn diện `/orders` lên chuẩn `.uwx-*` với đủ 2 luồng API thật **PO Mua vào** & **SO Bán ra**, modal thêm nhiều dòng sợi + tự động cộng tổng, chuẩn hóa `DD/MM/YYYY` & tiền tệ `USD`/`VNĐ`, Xuất Excel và `.form-select` chevron chung toàn app.
    4. Sửa Dark Mode & dữ liệu trên `/shipment-detail`: nút `Đã chốt sổ` `.sdx-btn-locked`, nút `Xóa hết dòng` `#fda4af`, chuẩn hóa `DD/MM/YYYY`, cố định `2` số lẻ USD thẳng cột, `SHANGHAI-50D-WHITE-YARN` & `Đóng gói / GW` trên 1 dòng, đổi nhãn `Đã khóa` → `Khóa thứ tự`.
    5. Sửa **Modal Cross-Check** ở Dark Mode (0 khối chói trắng, 2 tiêu đề `<h4>` rõ nét), sửa badge `GW < NW` hiển thị đỏ `.val-mismatch`, sửa ghi chú C/O theo loại hình Xuất/Nhập và so sánh `totalRequiredDocs`.
    6. Đồng bộ **Export Studio (`/export-docs`)** và dải `Bộ Chứng Từ Xuất Khẩu` sang token IMEX N Maritime Ocean (`#154d86` Light / `#1d63a8` Dark), bỏ viền trái xanh `#2563eb` và làm dịu toàn bộ lưới bảng carton ở Dark Mode.
  - **Chứng Từ (6/6 PASS)**:
    7. `/bill-of-lading`: Gộp nút mở rộng `>` vào cột `Số vận đơn (B/L)`, cân lại 13 cột khớp exact `1650px === 1650px` (`0px overflow`), hiển thị đủ `TRẠNG THÁI` & `FILE SCAN`.
    8. `/invoices`: Đổi badge `Commercial` sang slate trung tính để tách tầng thị giác với `Nhập khẩu` / mã lô; ưu tiên mô tả quy cách sợi đầy đủ trong Drawer chi tiết hóa đơn.
    9. `/certificate-of-origin` & `/documents`: Mở rộng `.coo-partner-name { max-width: 100% }` hiển thị trọn tên đối tác; hiển thị cảnh báo trực quan khi tệp vật lý không tồn tại trên máy chủ (thay vì gợi ý tải xuống gây lỗi).
    10. `/sales-contracts` & `/packing-lists`: Xác minh live `0px overflow`, `0` lỗi console.

---

## 4. Nhật Ký Kiểm Chứng Đợt 3 (Đối Tác · Thông Báo Tự Động — 5/5 Routes)

- **Phạm vi sửa đổi**: 6 tệp trong `frontend/` (`index.html`, `partners.js`, `systemNotifications.js`, `company-profile.css`, `partners.css`, `system-notifications.css`) + cập nhật `docs/ui-redesign-progress.md`.
- **Tác động Backend / API / Database / Mobile / VBA**: **Không có** (`git diff --name-only -- backend/ xnk_android/ Module5.bas` trả về rỗng).
- **Xác minh mã nguồn & build (exit code 0)**:
  - `node --check` PASS **21/21** tệp JS đã chỉnh sửa toàn dự án.
  - Audit CSS (`company-profile.css`, `partners.css`, `system-notifications.css`): cân bằng ngoặc `{}` 100%, `0` `transition: all`, `0` mã màu `#2563eb` cứng, `0` lỗi mojibake UTF-8, `35/35` `<link>` trong `frontend/index.html` hợp lệ.
  - `dotnet build backend/XNK.API/XNK.API.csproj --no-restore`: **Build succeeded (`0 Warning(s), 0 Error(s)`)**.
- **Trạng thái kiểm thử trình duyệt (PASS 5/5 tại `1920×945`, Light & Dark Mode)**:
  - **Console errors**: `0` | **Failed HTTP (`>=400`)**: `0` | **Tràn ngang desktop**: `0px` (`1650px === 1650px`) | **Vùng trắng chói ở Dark Mode**: `0` (trừ tờ in mẫu `.cmp-preview-paper`).
  - **Đối Tác (4/4 PASS)**:
    1. `/company-profile`: Viết lại 100% dùng Design Token, sửa lỗi tương phản nút chính `Lưu thay đổi` ở Dark Mode (`#1d63a8` nền xanh navy + chữ `#ffffff`), tag `Mặc định` sang translucent sky (`#93cdf7`) hết chói, nút xóa `.is-danger` sang `#fda4af`.
    2. `/partners-suppliers`: Cố định `0px overflow`; sửa bảng lịch sử lô hàng trong Partner Detail Drawer định dạng đồng nhất `2` số lẻ (`\$26,122.88` khớp thẻ KPI, bỏ `26,122.883 USD`).
    3. `/partners-customers` & `/forwarders`: Mở rộng `.ptn-name-btn` & `.ptn-subline` lên `380px` (hiển thị trọn ghi chú tuyến vận chuyển của COSCO/EMC/ONE/SITC/WHL và địa chỉ LCW rộng hơn hẳn), giữ nguyên `0px overflow` và đồng bộ màu brand cho `.ptn-dual-box`.
  - **Thông Báo Tự Động (`/system-notifications` — Code lại toàn bộ giao diện — PASS)**:
    4. Thiết kế mới hoàn toàn theo kiến trúc **Operations Triage Inbox (Split-Pane Command Center)**: thanh điều khiển 1 hàng (chấm quét trực tiếp + 4 chip chỉ số + chuyển đổi `Danh sách | Theo lô` + tìm kiếm + `Quy tắc quét` + `Đọc tất cả` + `Xuất Excel`), dải tab ngang tinh gọn (loại bỏ cột Gmail `230px` và 4 thẻ KPI cũ), bố cục 2 cột `55% / 45%` (luồng cảnh báo có phím tắt `↑↓/E/P/S/Enter` + bảng **Live Operations Inspector** bên phải tích hợp mã lô, đếm ngược ETA, **Checklist 5 chứng từ tương tác** dẫn thẳng vào tab chi tiết lô hàng và cảnh báo liên quan cùng lô).
    5. Nâng cấp **Drawer Quy tắc quét** dùng pill toggle switch `.ntx-switch` thật cho cả 5 nhóm quy tắc; bảo toàn 100% export và khóa `localStorage` hiện có; xác minh chuyển dòng Inspector, chế độ `Theo lô`, Drawer Quy tắc và Light/Dark Mode đạt `0` lỗi console.
