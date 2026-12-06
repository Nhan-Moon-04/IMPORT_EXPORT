# AGENTS.md — Dự Án IMEX N (`D:\CODE\XNK`)

Tệp hướng dẫn cấp gốc cho mọi agent làm việc trong workspace `D:\CODE\XNK`. Quy trình chi tiết ở chế độ **Always On** được quy định tại `@.agents/rules/xnk-master.md`.

## 1. Tổng Quan Kiến Trúc Dự Án

Đọc `@CODEBASE_SUMMARY.md` trước khi quét sâu mã nguồn để nắm API, entity và quy ước hiện hành.

- **Backend (`backend/`)**: ASP.NET Core (.NET 8), EF Core + Npgsql, JWT Bearer Auth, Swagger (`http://localhost:5000`).
- **Database (`docker-compose.yml`)**: PostgreSQL 16 (container `xnk_postgres`, port `5432`).
- **Frontend (`frontend/`)**: Vanilla JavaScript (ES Modules, không bundler), CSS modular theo phân hệ (`variables.css` + `[data-theme="dark"]`), SheetJS (`http://localhost:4200`).
- **Mobile (`xnk_android/`)**: Flutter / Dart Android client.
- **Excel / VBA**: `Module5.bas`, `LCW.xlsm`, biểu mẫu tờ khai `.xlsx` tại thư mục gốc.

## 2. Hệ Thống Skills & Quy Trình Bắt Buộc

Dự án đã cài sẵn **74 skills** tại `.agents/skills/` (quản lý phiên bản tại `skills-lock.json`). Không tải lại các skills đã cài.

Mọi yêu cầu phải tự động áp dụng đầy đủ quy trình trong `@.agents/rules/xnk-master.md`:

| Giai đoạn | Skill / Chuẩn áp dụng | Phạm vi & Nguyên tắc |
|---|---|---|
| 1. Phân tích cấu trúc | `CODEBASE_SUMMARY.md`, `graphify` | Chỉ dùng Graphify (Local AST-only) sau khi kiểm tra bảo mật & xác minh CLI hoạt động; nếu chưa có CLI thì tra cứu cục bộ. |
| 2. Phân tích & Kế hoạch | Nhóm **Superpowers** (`brainstorming-ideas-into-designs`, `writing-plans`, `executing-plans`, `systematic-debugging`, `test-driven-development-tdd`, ...) | Phân tích, lập kế hoạch, điều tra root-cause, triển khai và kiểm thử có kỷ luật. |
| 3. Tối giản hóa | `ponytail` (mặc định `full`) | Thay đổi tối thiểu, tái sử dụng code XNK sẵn có, tránh over-engineering. |
| 4. Thiết kế & Kiểm tra UI | `ui-ux-pro-max` + `frontend-design` + `web-design-guidelines` | Tự động áp dụng khi tác vụ liên quan giao diện (`frontend/`, `xnk_android/`, UI/CSS/HTML). |
| 5. Kỹ năng bổ sung | **Agent Skills** trong `.agents/skills/` | Tự động chọn đúng skill phù hợp nhiệm vụ; **chỉ đọc chi tiết khi cần** để tiết kiệm token. |
| 6. Xác minh đầu ra | `verification-before-completion` | Bắt buộc chạy lệnh kiểm chứng và đọc output thực tế trước khi báo hoàn thành. |

## 3. An Toàn, Bảo Mật & Phạm Vi Tác Động

- **Kiểm tra bảo mật trước khi kích hoạt**: Không bật tự động các skill có cảnh báo Critical (`deploy-to-vercel`, `vercel-cli-with-tokens`); chỉ chạy script thuộc nhóm High (`graphify`, `design`, `claude-api`, `remembering-conversations`, `webapp-testing`, v.v.) sau khi đã đọc mã nguồn và được người dùng chấp thuận.
- **Không rò rỉ dữ liệu**: Không tự ý upload source code, dữ liệu XNK, token, `.env` hay thông tin PostgreSQL ra bên ngoài.
- **Không phá vỡ hệ thống hiện có**: Không ghi đè các rules cũ; không sửa nghiệp vụ hiện có ngoài phạm vi yêu cầu; không tự cài package/CLI khi chưa trình bày rõ phương thức chính thức, dependencies và quyền cần thiết.

## 4. Lệnh Xác Minh Nhanh Theo Phân Hệ

- **Frontend JS**: `node --check <file.js>`
- **Backend .NET 8**: `dotnet build backend/XNK.API/XNK.API.csproj --no-restore` (dừng `XNK.API.exe` nếu đang khóa file bin) và `dotnet test` nếu có test.
- **Flutter (`xnk_android`)**: `flutter analyze` / `flutter test` trong thư mục `xnk_android/`.
- **Môi trường Windows PowerShell 5.1**: Dùng `;` thay cho `&&`; khi gọi API có tiếng Việt, mã hóa UTF-8 tường minh (`[System.Text.Encoding]::UTF8.GetBytes(...)`).
