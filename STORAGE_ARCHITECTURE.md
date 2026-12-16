# Kiến Trúc Lưu Trữ Đa Đám Mây — Hệ Thống IMEX N (XNK) & Oracle VPS

Tài liệu mô tả cấu trúc lưu trữ, phân loại dữ liệu, chính sách sao lưu 3-2-1 và các ràng buộc kiểm soát chi phí (0 đồng / Free Tier) trên **3 kho đám mây** kết hợp **Oracle VPS SSD**.

---

## 1. Tổng Quan 3 Kho Lưu Trữ Đám Mây (+ VPS SSD)

| Kho lưu trữ | Remote Rclone | Free Tier | Khóa an toàn (Soft Cap) | Vai trò chính | Mã hóa / Bảo mật |
|---|---|---:|---:|---|---|
| **1. Cloudflare R2** | `r2:xnk` | 10 GB · 0 phí Egress | **9.0 GB** | Tài liệu/chứng từ XNK truy cập nhanh qua web + 3 bản backup DB XNK gần nhất | Bucket Private, S3 API |
| **2. Oracle Object Storage** | `oci-native:xnk-standard`<br>`oci-native:xnk-archive` | 10 GB Standard<br>10 GB Archive<br>*(Quota cứng: 20 GB)* | **9.0 GB / bucket**<br>**40.000 / 50.000 API req/tháng** | Mirror dự phòng tài liệu XNK từ R2 (`Standard`) + Lưu hồ sơ cũ dài hạn (`Archive`) | Bucket Private, **Instance Principal** (không lưu key tĩnh) |
| **3. MEGA** | `mega-crypt:vps-backups` | 20 GiB | **18.0 GiB** | Backup toàn hệ thống VPS (DB XNK, DB Nerion Mail, cấu hình Nginx/Docker) | **Rclone Crypt** mã hóa toàn bộ nội dung & tên file |
| *(Cục bộ)* **Oracle VPS SSD** | `/` | ~193–200 GB | **85% (~165 GB)** | Chạy ứng dụng, PostgreSQL live, bộ nhớ đệm & 7 bản backup gần nhất | Quyền hệ thống Linux `0600` |

> **Cơ chế chống phát sinh phí:** Đặt cứng OCI Quota **20 GB**, OCI Budget Alert **1.00 SGD**, Soft Cap **9 GB/bucket** và theo dõi số lượng API request hàng tháng qua `/opt/vps-tools/storage-stats.py` + Bot Telegram (`/storage`).

---

## 2. Chi Tiết & Cấu Trúc Thư Mục Từng Kho

### Kho 1: Cloudflare R2 (`r2:xnk`)
- **Mục đích:** Lưu trữ tài liệu hoạt động thường xuyên của web XNK (chứng từ xuất nhập khẩu, hợp đồng, invoice, packing list, tờ khai, ảnh đính kèm) để tải nhanh với **0 phí băng thông tải ra (Zero Egress)**.
- **Hạn mức miễn phí:** 10 GB lưu trữ, 1.000.000 Class A request/tháng, 10.000.000 Class B request/tháng.
- **Tích hợp backend XNK:** `BackupManagerService.cs` giữ tối đa **3 bản backup đám mây gần nhất** (`MaxCloudBackups = 3`, tổng cục bộ + cloud `MaxTotalBackups = 13`).

```text
r2:xnk/
├── documents/                 # Chứng từ XNK đang sử dụng trực tiếp trên web
│   ├── shipments/             # Hồ sơ theo lô hàng (Invoice, Packing List, B/L, C/O)
│   ├── declarations/          # Tờ khai hải quan (.xlsx, .pdf)
│   └── contracts/             # Hợp đồng, phụ lục
├── attachments/               # File đính kèm người dùng upload từ giao diện XNK
└── backups/                   # Tối đa 3 bản dump DB XNK gần nhất từ XNK.API
    └── xnk-backup-*.zip
```

---

### Kho 2: Oracle Object Storage (`oci-native`)
- **Xác thực:** Sử dụng **OCI Instance Principal** trên VPS `oracle-a1-vnic` (region `ap-singapore-1`) — không dùng Access Key/Secret Key tĩnh.
- **Quota tổng tài khoản:** Giới hạn cứng **20 GB** cho cả 2 bucket.
- **Giới hạn API:** 50.000 request/tháng (khóa an toàn ở 40.000 request/tháng; cron thống kê chạy mỗi 30 phút nên chỉ tiêu tốn ~2.800 req/tháng ≈ 5,6%).

#### 2a. Bucket Standard (`oci-native:xnk-standard` — 10 GB Free / khóa 9 GB)
- **Mục đích:** Bản sao dự phòng (mirror) tự động toàn bộ tài liệu đang dùng từ Cloudflare R2, phòng trường hợp sự cố tài khoản hoặc xóa nhầm trên R2.

```text
oci-native:xnk-standard/
├── r2-mirror/                 # Tự động đồng bộ 1 chiều từ r2:xnk mỗi ngày lúc 02:00
│   ├── documents/
│   ├── attachments/
│   └── backups/
└── active-docs/               # (Tùy chọn) Chứng từ nội bộ cần truy cập nhanh qua VPS
```

#### 2b. Bucket Archive (`oci-native:xnk-archive` — 10 GB Free / khóa 9 GB)
- **Mục đích:** Lưu trữ lạnh dài hạn các bộ hồ sơ XNK đã quyết toán, chứng từ các năm cũ ít khi mở lại.
- **Ràng buộc bắt buộc:** Dữ liệu đưa vào Archive phải giữ **tối thiểu 90 ngày** (xóa sớm trước 90 ngày bị Oracle tính phí). Script `/opt/vps-tools/safe-upload.sh` khóa chặt ngưỡng 9 GB và cảnh báo chống xóa sớm.

```text
oci-native:xnk-archive/
├── 2024/                      # Hồ sơ XNK đã chốt năm 2024 (nén .tar.gz hoặc .zip)
├── 2025/                      # Hồ sơ XNK đã chốt năm 2025
└── 2026/                      # Hồ sơ quyết toán theo quý/năm 2026
    ├── Q1/
    ├── Q2/
    ├── Q3/
    └── Q4/
```

---

### Kho 3: MEGA (`mega-crypt:vps-backups` — 20 GiB Free)
- **Mục đích:** Kho sao lưu thảm họa (Disaster Recovery — bản sao ngoại vi trong mô hình **3-2-1**) chứa database và cấu hình nhạy cảm của toàn bộ VPS.
- **Mã hóa đầu cuối:** Mọi tệp đẩy lên đều đi qua remote `mega-crypt` (trỏ tới `mega:VPS-Encrypted` với `filename_encryption = standard`). Ngay cả khi xem trực tiếp trên web MEGA cũng chỉ thấy chuỗi tên file và dữ liệu đã mã hóa.
- **Chính sách xoay vòng (Retention):**
  - **Daily (Hằng ngày lúc 02:00):** Giữ **7 bản gần nhất** (tự động xóa bản cũ hơn).
  - **Weekly (Chủ nhật hằng tuần):** Giữ **4 bản gần nhất** (~1 tháng).

```text
mega-crypt:vps-backups/        # (Ánh xạ mã hóa tới mega:VPS-Encrypted/vps-backups)
├── daily/                     # 7 bản backup gần nhất (chạy tự động 02:00 hằng ngày)
│   └── vps-full-YYYYMMDD-HHMMSS.tar.gz
│       ├── xnk-db.dump        # Dump PostgreSQL của hệ thống XNK
│       ├── nerion-db.dump     # Dump PostgreSQL của hệ thống Nerion Mail + Rules
│       ├── nginx/             # Cấu hình reverse proxy (/etc/nginx/conf.d, sites-enabled)
│       └── compose/           # docker-compose.yml (Nerion, Stirling-PDF, ...)
├── weekly/                    # 4 bản backup Chủ nhật gần nhất
│   └── vps-full-YYYYMMDD-HHMMSS.tar.gz
└── nerion/                    # Bản backup nhanh riêng của Nerion (từ /opt/nerion-backups)
    └── nerion-backup-YYYYMMDD-HHMMSS.tar.gz
```

---

## 3. Tự Động Hóa & Giám Sát Trên VPS

Các script vận hành nằm tại `/opt/vps-tools/` trên VPS `oracle-a1-vnic`:

| Script / Dịch vụ | Lịch chạy | Chức năng |
|---|---|---|
| `/opt/vps-tools/backup-all-vps.sh` | Hằng ngày `02:00` (cron) | Dump DB XNK + Nerion + Nginx → nén vào `/opt/vps-backups/daily/` (giữ 7 bản) → đẩy mã hóa lên `mega-crypt:vps-backups/` → mirror `r2:xnk` sang `oci-native:xnk-standard/r2-mirror/` → ghi trạng thái vào `/var/lib/vps-tools/last-backup-status.json`. |
| `/opt/vps-tools/storage-stats.py` | Mỗi 30 phút (cron) & theo lệnh | Đo dung lượng 5 kho (VPS SSD, MEGA, OCI Standard, OCI Archive, R2) + đếm API request tháng, lưu cache tại `/var/cache/vps-tools/storage-stats.json`. |
| `/opt/vps-tools/safe-upload.sh` | Gọi thủ công / từ app | Kiểm tra dung lượng trước khi upload, chặn ngay nếu vượt ngưỡng Soft Cap 9 GB hoặc vượt hạn mức API OCI. |
| **Telegram Bot (`oracle-telegram.service`)** | Real-time 24/7 | Lệnh `/storage` xem bảng dung lượng 5 kho, API tháng & trạng thái backup 3-2-1; lệnh `/backup` chạy sao lưu ngay (có mã xác nhận 60s). |

---

## 4. Quy Tắc An Toàn & Khôi Phục (Disaster Recovery)

1. **Sao lưu khóa giải mã `rclone.conf`:** File `/root/.config/rclone/rclone.conf` chứa mật khẩu giải mã `mega-crypt`. Bắt buộc lưu 1 bản sao ngoại tuyến an toàn (ví dụ: Vaultwarden hoặc USB cá nhân) — **tuyệt đối không commit lên GitHub**.
2. **Không xóa sớm file trong `oci-native:xnk-archive`:** Chỉ chuyển hồ sơ đã hoàn tất vào Archive và giữ tối thiểu 90 ngày.
3. **Kiểm tra định kỳ:** Mở Bot Telegram gõ `/storage` để theo dõi mức sử dụng của cả 3 kho đám mây và đảm bảo cột API OCI luôn dưới 40.000 req/tháng.
