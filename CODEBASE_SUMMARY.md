# IMEX N (XNK) — Codebase Summary & Architecture Guide

> Tài liệu tóm tắt kiến trúc, API, phân hệ Frontend, quy ước UI và lưu ý kỹ thuật của dự án **IMEX N - Hệ Thống Quản Lý Xuất Nhập Khẩu** (`d:\CODE\XNK`). Đọc tệp này trước khi sửa code để tránh quét lại toàn bộ mã nguồn.

---

## 1. Tổng Quan Công Nghệ & Khởi Chạy

- **Backend**: ASP.NET Core **(.NET 8)**, Entity Framework Core (Npgsql), JWT Bearer Auth, BCrypt, Swagger — chạy tại `http://localhost:5000`.
- **Database**: **PostgreSQL 16** chạy trong Docker (`docker-compose.yml`, container `xnk_postgres`, DB `xnk_db`, user `xnk_admin`, password `XnkAdmin@2026`, port `5432`).
- **Frontend**: **Vanilla JavaScript (ES Modules)** thuần (không bundler/không `package.json`), CSS chia module theo trang, SheetJS (`frontend/src/vendor/xlsx.full.min.js`) — chạy SPA tại `http://localhost:4200`.
- **Khởi chạy nhanh (`run.bat`)**:
  - Docker DB: `docker compose up -d`
  - Backend: `dotnet run --project backend/XNK.API --urls=http://localhost:5000`
  - Frontend: `cd frontend && npx serve -s -p 4200`
- **Tài khoản mặc định (seeded)**: `admin` / `Admin@123` (Role: `Admin`).

---

## 2. Cấu Trúc Thư Mục Chính

```text
d:\CODE\XNK\
├── docker-compose.yml              # Container PostgreSQL 16 (xnk_postgres)
├── run.bat                         # Kill port 5000/4200 và chạy Backend + Frontend
├── CODEBASE_SUMMARY.md             # Tài liệu tóm tắt này
├── backend\
│   ├── XNK.sln
│   ├── XNK.Core\                   # Entities, Enums, DTOs, Interfaces
│   │   ├── DTOs\DTOs.cs
│   │   ├── Enums\Enums.cs
│   │   ├── Entities\               # BaseEntity, User/Role/Permission, Shipment, Product,
│   │   │                           # Supplier/Customer, Invoice, PackingList, Order,
│   │   │                           # Booking, Container, CustomsDeclaration, Document/AuditLog
│   │   └── Interfaces\             # IRepositories.cs, IServices.cs
│   ├── XNK.Infrastructure\         # EF Core DbContext, Repositories, Services
│   │   ├── Data\                   # AppDbContext.cs (auto audit trail + soft-delete filter), DbInitializer.cs
│   │   ├── Repositories\           # GenericRepository, Repositories, CustomsDeclarationRepository, UnitOfWork
│   │   └── Services\               # AuthService, FileService, SearchService
│   └── XNK.API\                    # Program.cs, appsettings.json, Controllers/, backups/
└── frontend\
    ├── index.html                  # Shell HTML, Login screen, nạp toàn bộ CSS + SheetJS + app.js
    └── src\
        ├── app.js                  # SPA Router, Sidebar/Header, Theme (light/dark), Auth bootstrap
        ├── core\                   # api.js, auth.js, i18n.js, pagination.js
        ├── features\               # Các màn hình nghiệp vụ (chi tiết mục 4)
        ├── styles\                 # CSS modular theo từng phân hệ
        └── vendor\xlsx.full.min.js # SheetJS xuất/nhập Excel
```

---

## 3. Backend API Map (`backend/XNK.API/Controllers`)

Tất cả endpoint (trừ login/register/refresh) dùng `[Authorize]` với JWT Bearer (`Authorization: Bearer <accessToken>`). Envelope trả về chuẩn: `{ success, message, data }`.

| Controller | Base Route | Endpoints chính |
|---|---|---|
| `AuthController` | `/api/auth` | `POST login`, `POST register`, `POST refresh-token`, `POST logout`, `GET me`, `PUT profile`, `POST change-password` |
| `ShipmentsController` | `/api/shipments` | `GET` (paged), `GET {id}`, `POST`, `PUT {id}`, `PATCH {id}/status`, `DELETE {id}`, `GET/POST {id}/items` |
| `ProductsController` | `/api/products` | `GET`, `GET history`, `GET {id}`, `GET {id}/history`, `POST`, `PUT {id}`, `DELETE {id}` |
| `PricingController` | `/api/purchase-prices`, `/api/sale-prices` | `GET`, `GET {id}`, `POST`, `DELETE {id}` cho cả giá mua vào và giá bán ra (có lịch sử biến động giá) |
| `SuppliersController` | `/api/suppliers` | `GET`, `GET {id}`, `GET {id}/history`, `POST`, `PUT {id}`, `DELETE {id}` |
| `CustomersController` *(trong SuppliersController.cs)* | `/api/customers` | `GET`, `GET {id}`, `POST`, `PUT {id}`, `DELETE {id}` |
| `OrdersController` | `/api/orders` | `GET/POST/DELETE purchase/{id?}`, `GET/POST/DELETE sales/{id?}` |
| `InvoicesController` | `/api/invoices` | `GET`, `GET {id}`, `POST`, `DELETE {id}` |
| `PackingListsController` *(trong InvoicesController.cs)* | `/api/packinglists` | `GET`, `GET {id}`, `POST`, `DELETE {id}` |
| `CustomsDeclarationsController` | `/api/customsDeclarations` | `GET`, `GET {id}`, `POST`, `PUT {id}`, `DELETE {id}` |
| `DocumentsController` | `/api/documents` | `GET`, `POST upload`, `GET {id}/download`, `DELETE {id}` |
| `DashboardController` | `/api/dashboard` | `GET` (tổng quan KPI) |
| `SearchController` | `/api/search` | `GET` (tra cứu tổng hợp) |
| `SystemController` | `/api/system` | `GET/PUT settings` (bảng `system_settings`); `GET/POST/PUT/DELETE users`, `PATCH users/{id}/toggle-active`, `POST users/{id}/reset-password`; `GET roles`, `PUT roles/{roleId}/permissions` (8 modules); `GET audit-logs`, `DELETE audit-logs/cleanup`; `GET/POST backups`, `GET backups/{fileName}/download`, `POST backups/{fileName}/restore`, `DELETE backups/{fileName}` |

### Cơ chế quan trọng ở Backend
- **Auto Audit Log (`AppDbContext.cs`)**: `SaveChangesAsync()` tự động ghi `AuditLog` (`Create`/`Update`/`Delete`, Old/New JSON, User, IP qua `IHttpContextAccessor`) cho các entity thay đổi (bỏ qua `AuditLog` và cập nhật refresh token).
- **Soft Delete (`IsDeleted`)**: Các entity kế thừa `BaseEntity` có global query filter `!IsDeleted`. Riêng `SystemController` khi xóa mềm `User` sẽ tự động gắn hậu tố `_del_<guid>` vào `Username`/`Email` (và giải phóng bản ghi soft-deleted trùng khi tạo/sửa) để không bị lỗi unique index `IX_Users_Username` / `IX_Users_Email` của PostgreSQL.
- **Role Permissions**: Khi tạo mới `Permission` cho `Role`, bắt buộc dùng `_db.Permissions.Add(perm)` (không dùng `role.Permissions.Add(...)` với client GUID vì EF Core sẽ đánh dấu `Modified` gây `DbUpdateConcurrencyException`).
- **Backup & Restore PostgreSQL**: `SystemController` chạy `docker exec xnk_postgres pg_dump` (có fallback `pg_dump` native), nén `.sql.gz` lưu vào `backend/XNK.API/backups/`, khôi phục qua `docker exec -i xnk_postgres psql`.

---

## 4. Frontend Map (`frontend/src`)

### 4.1 Core Utilities (`frontend/src/core/`)
- **`api.js`**: `API_BASE = "http://localhost:5000"`, wrapper `api.get/post/put/patch/delete`, `getToken()`, `toast()`/`showToast()`, `openModal()`, `closeModal()`, `openDrawer()`, `showConfirm()`.
- **`auth.js`**: Quản lý token/user session (`localStorage`).
- **`i18n.js`**: Chuỗi nhãn tiếng Việt/Anh.
- **`pagination.js`**: Thành phần phân trang **MISA AMIS dùng chung** (`getMisaPageSize`, `sliceMisaPage`, `renderMisaPagination`) — layout trái `Tổng số: X`, phải `Số dòng/trang [10/20/50/100]` + cụm nút không viền `|< < 1 2 3 ... N > >|` (trang hiện tại màu xanh lá `#059669` gạch chân). Style toàn cục nằm tại cuối `frontend/src/styles/components.css` (`.misa-pg-*` + dark theme).

### 4.2 Feature Modules & Routes (`frontend/src/app.js`)

| Route(s) | Module (`frontend/src/features/...`) | Chức năng chính |
|---|---|---|
| `/dashboard` | `dashboard/dashboard.js` | Trung tâm điều hành XNK (KPI, biểu đồ kim ngạch tháng, pipeline, cảnh báo ETA/chứng từ) |
| `/shipments`, `/shipments-import`, `/shipments-export` | `shipments/shipments.js` | Danh sách lô hàng XNK; cột freeze; dòng chưa hoàn tất tô màu phân biệt; menu thao tác dạng MISA; **bộ lọc Năm / Tháng / Range Date (ETA/ETD/Tạo lô)**; phân trang MISA; xuất Excel |
| `/shipment-detail`, `/shipment-form` | `shipments/shipmentDetail.js`, `shipments/shipments.js` | Hồ sơ chi tiết lô hàng (hàng hóa, invoice, B/L, tờ khai, chứng từ upload, timeline, chốt sổ) & form tạo/sửa lô |
| `/products` | `products/products.js` | Danh mục sản phẩm sợi (CRUD, sort, tùy chỉnh cột, phân trang MISA) |
| `/hs-codes` | `products/hsCodes.js` | Danh mục HS Code & Biểu thuế NK/Ưu đãi/VAT/CO (phân trang MISA) |
| `/product-history` | `products/productHistory.js` | Lịch sử nhập/xuất & tồn kho theo sản phẩm (phân trang MISA) |
| `/purchase-prices`, `/sale-prices` | `products/pricing.js` | Bảng giá mua vào & giá bán ra (4 luồng tiền tệ USD/VND, ánh xạ mã SP, lịch sử giá, phân trang MISA) |
| `/pricing-summary` | `products/pricingSummary.js` | Tổng hợp giá mua vào / bán ra theo Ma trận, NCC, Khách hàng (tính biên LN, xuất Excel, phân trang MISA) |
| `/orders` | `orders/orders.js` | Đơn mua hàng PO / SO (tìm kiếm, CRUD, phân trang MISA) |
| `/invoices`, `/sales-contracts`, `/packing-lists` | `invoices/invoices.js` | Hóa đơn thương mại, Hợp đồng, Packing List (lọc ngày/loại, tùy chỉnh cột, phân trang MISA) |
| `/bill-of-lading` | `billOfLading/billOfLading.js` | Vận đơn đường biển B/L (expand chi tiết, đính kèm file, in/xuất Excel, phân trang MISA) |
| `/documents` | `documents/documents.js` | Kho chứng từ & upload/download file có JWT (lọc theo phân loại, phân trang MISA) |
| `/booking`, `/containers`, `/tracking` | `shipping/shipping.js` | Vận chuyển / Booking / Container (tìm kiếm, phân trang MISA) |
| `/customs-accounts`, `/customs-declarations`, `/customs-taxes` | `customs/customs.js` | Tờ khai & Thuế Hải quan (phân luồng xanh/vàng/đỏ, nội địa/nước ngoài, file đính kèm, phân trang MISA) |
| `/partners-suppliers`, `/partners-customers`, `/forwarders` | `partners/partners.js` | Nhà cung cấp, Khách hàng, Hãng tàu/Forwarder (CRUD, tùy chỉnh cột, phân trang MISA) |
| `/costs`, `/payments`, `/cost-allocation` | `finance/finance.js` | Chi phí, thanh toán & phân bổ giá vốn (lọc mốc thanh toán, phân trang MISA) |
| `/search`, `/search-products`, `/search-suppliers`, `/search-customers`, `/search-invoices` | `search/search.js` | Tra cứu kế toán đa chiều (Invoice, Tờ khai, KG, trị giá, range date, multi-select NCC/SP, click mở lô hàng, 3 tab, phân trang MISA) |
| `/reports-import`, `/reports-export`, `/reports-summary` | `reports/reports.js` | Báo cáo chi tiết & tổng hợp XNK theo đối tác/mặt hàng/lô (xuất Excel/PDF, phân trang MISA) |
| `/excel` | `excel/excel.js` | Công cụ xử lý / nhập xuất Excel |
| `/settings`, `/system-settings`, `/users`, `/audit-logs`, `/backup`, `/system-notifications`, `/profile`, `/change-password` | `system/system.js` | Quản trị hệ thống toàn diện kết nối PostgreSQL: Cấu hình, Người dùng & Ma trận phân quyền, Nhật ký Audit (Diff JSON + Excel + phân trang server-side MISA), Sao lưu/Khôi phục DB, Thông báo, Hồ sơ & Đổi mật khẩu |

### 4.3 Quy Ước CSS & Theme
- Biến màu tại `frontend/src/styles/variables.css`; chế độ tối dùng `[data-theme="dark"]` trên `<html>`.
- Toàn bộ CSS được nạp trực tiếp trong `frontend/index.html` (`components.css` chứa style dùng chung như `.btn`, `.misa-pg-bar`, toast, modal).
- Các file CSS riêng theo trang: `shipments.css`, `shipment-detail.css`, `products.css`, `pricing.css`, `reports.css`, `customs.css`, `invoices.css`, `bill-of-lading.css`, `dashboard.css`, `system.css`, `sidebar.css`, `header.css`.

---

## 5. Lưu Ý Nhanh Cho Các Phiên Làm Việc Sau

1. **Không có bước build Frontend**: Sửa file `.js`/`.css` xong chỉ cần kiểm tra cú pháp bằng `node --check <file>` và người dùng bấm `Ctrl + Shift + R` trên trình duyệt.
2. **Build Backend**: Nếu `XNK.API.exe` đang chạy trên cổng `5000`, cần dừng tiến trình trước khi chạy `dotnet build backend/XNK.API/XNK.API.csproj --no-restore`.
3. **PowerShell 5.1 & tiếng Việt khi test API**: Luôn mã hóa JSON body bằng `[System.Text.Encoding]::UTF8.GetBytes($json)` kèm `application/json; charset=utf-8` để tránh lỗi 400 do chuỗi tiếng Việt bị lỗi encoding.
4. **Tải file bảo mật (Documents / Backups)**: Không dùng `<a href>` trực tiếp vì thiếu JWT header — luôn dùng `fetch(url, { headers: { Authorization: 'Bearer ' + getToken() } })` rồi tạo `Blob` để tải xuống.
5. **Phân trang mới**: Mọi bảng danh sách mới nên dùng trực tiếp `renderMisaPagination` + `sliceMisaPage` từ `frontend/src/core/pagination.js` thay vì viết lại HTML phân trang riêng.
