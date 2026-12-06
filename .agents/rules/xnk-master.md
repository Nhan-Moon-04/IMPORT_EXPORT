---
trigger: always_on
description: "Mandatory execution workflow, lazy-loaded skill routing (74 installed skills), security gates, Graphify CLI gate, and verification rules for project D:\\CODE\\XNK."
---

# XNK Master Workspace Rule (Always On)

Quy tắc này áp dụng **tự động cho mọi yêu cầu** trong dự án `D:\CODE\XNK` mà không cần người dùng gọi tên từng skill.

## 1. Quy Trình Bắt Buộc Cho Mọi Yêu Cầu

Thực hiện theo đúng thứ tự sau (chỉ nạp chi tiết các skill liên quan để tiết kiệm token):

1. **Ngữ cảnh & Cấu trúc code (`CODEBASE_SUMMARY.md` + `Graphify` có điều kiện)**
   - Đọc `CODEBASE_SUMMARY.md` trước khi tìm kiếm diện rộng trong dự án.
   - **Graphify Gate**: Chỉ dùng `graphify` để phân tích cấu trúc/dependency khi **đồng thời** thỏa:
     1. Đã vượt qua kiểm tra bảo mật (chỉ chạy chế độ **Local AST-only** trên source code cục bộ).
     2. CLI `graphify` đã được cài chính thức và xác minh hoạt động cục bộ (`graphify --version` / `import graphify`).
     3. Không tự ý cài gói hay chạy `graphify install` khi chưa được người dùng duyệt.
   - Nếu Graphify CLI chưa sẵn sàng hoặc chưa có `graphify-out/graph.json`, dùng tìm kiếm cục bộ (đọc file mục tiêu / tìm kiếm text) và ghi chú rõ trạng thái Graphify khi cần phân tích phụ thuộc lớn.

2. **Phân tích, Lập kế hoạch, Triển khai & Kiểm thử (`Superpowers`)**
   - Luôn phân tích yêu cầu, phạm vi tác động và điều kiện biên trước khi sửa code.
   - Tác vụ mới / thiết kế phức tạp: áp dụng quy trình `brainstorming-ideas-into-designs` → `writing-plans` → `executing-plans`.
   - Sửa lỗi: bắt buộc điều tra nguyên nhân gốc (`systematic-debugging`, `root-cause-tracing`) trước khi đề xuất bản vá.
   - Logic quan trọng / sửa bug: ưu tiên kiểm thử tự động hoặc kiểm tra hồi quy (`test-driven-development-tdd`, `defense-in-depth-validation`).

3. **Tối giản code & Tái sử dụng (`Ponytail`)**
   - Mặc định áp dụng `ponytail` (mức `full`): chọn thay đổi nhỏ nhất giải quyết trọn vẹn yêu cầu.
   - Ưu tiên tái sử dụng code/pattern hiện có của XNK (ví dụ: `renderMisaPagination`, `api.js`, `variables.css`, `AppDbContext`, `UnitOfWork`, các widget dùng chung ở `xnk_android`).
   - Không tạo abstraction thừa, wrapper không cần thiết, dependency mới cho logic nhỏ, hay sửa code nghiệp vụ ngoài phạm vi yêu cầu.

4. **Chất lượng giao diện — Tự động áp dụng khi tác vụ liên quan UI/UX**
   - Áp dụng khi sửa hoặc thiết kế màn hình/component thuộc `frontend/`, `xnk_android/`, HTML/CSS/JS UI, layout, form, bảng, biểu đồ, theme:
     - **`ui-ux-pro-max`**: Thiết kế và đánh giá UI/UX; được phép chạy `scripts/search.py` cục bộ (đã xác minh offline, không gọi mạng).
     - **`frontend-design`**: Nâng cao thẩm mỹ, typography, phân cấp thị giác và micro-interaction; giữ nhất quán với thiết kế hiện có và hỗ trợ đầy đủ Light/Dark theme (`[data-theme="dark"]`).
     - **`web-design-guidelines`**: Kiểm tra usability, accessibility (độ tương phản, bàn phím/focus, aria-label) và responsive bằng snapshot cục bộ `references/command.md` (không fetch từ mạng).
   - Bỏ qua bộ ba UI nếu yêu cầu thuần backend, database, CLI hoặc VBA không thay đổi giao diện.

5. **Tự động chọn Agent Skills bổ sung & Lazy Loading (Tiết kiệm Token)**
   - Dự án đã cài sẵn **74 skills** tại `.agents/skills/` (khóa phiên bản tại `skills-lock.json`). **Không tải lại** hoặc cài đè các skills đã có.
   - Tự động chọn thêm đúng skill phù hợp nhiệm vụ (ví dụ: `xlsx` cho `.xlsx`/`.xlsm`, `docx`/`pdf` cho tài liệu/chứng từ, `ponytail-review` khi review code, `ponytail-audit` khi audit repo).
   - **Lazy Loading bắt buộc**: Chỉ dựa trên metadata (`name`, `description`) để định tuyến; chỉ đọc nội dung chi tiết `SKILL.md` (và `references/` bên trong) của đúng những skill thực sự cần cho bước hiện tại. Không nạp hàng loạt nhiều skill cùng lúc.

6. **Xác minh bắt buộc trước khi hoàn thành (`Verification Before Completion`)**
   - Tuân thủ tuyệt đối `verification-before-completion`: **Không có bằng chứng kiểm tra mới chạy trong lượt hiện tại = Không tuyên bố hoàn thành**.
   - Chạy đầy đủ lệnh xác minh theo đúng phân hệ đã thay đổi, đọc trọn vẹn output và exit code, đối chiếu từng yêu cầu trước khi trả lời.

## 2. Chính Sách Bảo Mật & Kiểm Soát Rủi Ro (Bắt Buộc)

1. **Zero Exfiltration**: Tuyệt đối KHÔNG tự ý upload source code, dữ liệu XNK, file Excel/chứng từ, token, file `.env`, mật khẩu hoặc thông tin kết nối PostgreSQL ra bên ngoài (cloud, API bên thứ ba, webhook, public repo).
2. **Không thực thi script chưa kiểm tra**: Phải đọc và kiểm tra hành vi của mọi script trong `.agents/skills/*/scripts/` trước khi thực thi. (Đã xác minh an toàn offline: `ui-ux-pro-max/scripts/search.py`).
3. **Kiểm soát các skill có cảnh báo Critical / High (đã kiểm toán)**:
   - **CRITICAL — CHẶN TỰ KÍCH HOẠT** (chỉ thực thi khi người dùng yêu cầu trực tiếp và xác nhận rõ ràng):
     - `deploy-to-vercel`: Có cơ chế `vercel deploy --temporary` tải mã nguồn lên máy chủ Vercel không cần auth và `git push`.
     - `vercel-cli-with-tokens`: Đọc `.env` tìm `VERCEL_TOKEN`, đẩy/kéo biến môi trường cloud và thao tác gói cước.
   - **HIGH — HẠN CHẾ & KIỂM TRA TRƯỚC KHI CHẠY**:
     - `graphify`: Chỉ chạy Local AST-only sau khi CLI được duyệt cài đặt; **CẤM** `--postgres`, `--neo4j-push`, `--falkordb-push`, `add <url>`, `GRAPHIFY_GOOGLE_WORKSPACE`, `GRAPHIFY_ALLOW_LOCAL_PROVIDERS`, gửi code/tài liệu lên LLM API ngoài, và **CẤM** tự chạy `pip`/`uv` auto-install hoặc `graphify install`.
     - `design`: Cấm tự chạy `scripts/*/generate.py` (đọc `.env` và gửi dữ liệu ra Gemini/Atlas Cloud/MuAPI/UberLLM) khi chưa có yêu cầu tường minh.
     - `design-system` (`fetch-background.py`), `claude-api` (`latency_probe.py`), `vercel-optimize`, `remembering-conversations` (đọc `~/.claude/projects`, chứa `rm -rf`), `mcp-builder` (`evaluation.py`), `skill-creator` (`run_eval.py`), `web-artifacts-builder` (`npm install -g`, `rm -rf`), `webapp-testing` (`with_server.py` dùng `shell=True`), `ui-styling` (`shadcn_add.py`): Không tự ý thực thi script nếu chưa kiểm tra nguồn và được người dùng đồng ý.

## 3. Bảo Toàn Hệ Thống & Quy Tắc Hiện Có

- **Không ghi đè rules cũ**: Khi bổ sung cấu hình mới, giữ nguyên các file rules hiện có (workspace và global) và chỉ thêm/cập nhật có kiểm soát.
- **Không sửa nghiệp vụ hiện có**: Không thay đổi logic nghiệp vụ, schema DB, API contract, giao diện hay file VBA (`Module5.bas`, `LCW.xlsm`) ngoài phạm vi yêu cầu rõ ràng của người dùng.
- **Không tự cài công cụ toàn cục**: Trước khi đề xuất cài đặt CLI/dependencies mới (như `graphifyy`), phải nêu rõ nguồn chính thức, dependencies, và các quyền cần thiết để người dùng phê duyệt.
