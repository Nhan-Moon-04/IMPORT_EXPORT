# Kiến Trúc Lưu Trữ 4 Tầng & Backup Toàn VPS (IMEX N + Hiệp Lợi HR + Nerion + Dự án tương lai)

Tài liệu triển khai nhanh cho VPS Oracle ARM (`oracle-a1-vnic`) kết hợp **4 đám mây**: Cloudflare R2 (`r2`), Oracle Object Storage (`oci`), MEGA Encrypted (`mega-crypt`), và Google Drive Encrypted (`school-crypt`).

---

## 1. Phân Bố Vai Trò Từng Kho Lưu Trữ

| Tầng | Kho lưu trữ | Vai trò chính | Lưu giữ |
|---|---|---|---|
| **Tầng 1 (HOT)** | **Cloudflare R2** (`r2:`) | Chứng từ IMEX N đang dùng (xem trước tức thì PDF/Excel/Word/Ảnh), 3 backup DB gần nhất. Khi chạm trần 9 GB, IMEX N **tự động overflow** sang ổ SSD VPS không bị lỗi upload. | < 9 GB |
| **Tầng 2 (LOCAL)** | **Oracle VPS SSD** (`/opt/*`) | PostgreSQL 16 live, 3 bản APK, 10 backup DB gần nhất, vùng đệm overflow uploads. | ~132 GB trống |
| **Tầng 3 (WARM DR)** | **Oracle Object Storage** (`oci:`) | Snapshot nhanh cùng mạng nội bộ Oracle: ALL DB + System DR Kit + mirror R2. | 7 ngày |
| **Tầng 4A (OFF-SITE E2E)** | **MEGA Encrypted** (`mega-crypt:`) | Kho cứu hộ độc lập hoàn toàn khỏi Oracle & Google: ALL DB + System DR Kit (`.env`, Nginx, SSL, X-UI, `rclone.conf`). | 14 ngày |
| **Tầng 4B (COLD ARCHIVE)** | **Google Drive Encrypted** (`school-crypt:`) | **Gánh toàn bộ backup nặng mỗi ngày:** Full toàn bộ dự án trong `/opt/*` (IMEX N, HR, Nerion, dự án mới), ALL DB, System DR, mirror toàn bộ `r2:` và `uploads-overflow`. | Daily 14–30 ngày + Monthly ngày mùng 1 |

---

## 2. Bước 1 — Tạo Remote Mã Hóa `school-crypt:` trên VPS (BẮT BUỘC)

Để Admin trường học **không bao giờ đọc được tên tệp hay nội dung** backup doanh nghiệp trên `school:`, chạy đúng 1 lệnh sau trên VPS (thay `MAT_KHAU_MANH_CUA_BAN` và `SALT_CUA_BAN` bằng mật khẩu riêng và **lưu kỹ vào trình quản lý mật khẩu**):

```bash
rclone config create school-crypt crypt \
  remote="school:VPS/vault-enc" \
  filename_encryption=standard \
  directory_name_encryption=true \
  password="$(rclone obscure 'MAT_KHAU_MANH_CUA_BAN')" \
  password2="$(rclone obscure 'SALT_CUA_BAN')"
```

Kiểm tra hoạt động ngay:
```bash
echo "School Crypt OK" | rclone rcat school-crypt:test-enc.txt
rclone cat school-crypt:test-enc.txt
# Xem trên school:VPS/vault-enc sẽ thấy tên tệp bị mã hóa hoàn toàn:
rclone ls school:VPS/vault-enc
```

---

## 3. Bước 2 — Cài Lệnh Toàn Cục `vps-backup` & Lịch Chạy Tự Động 02:30 Sáng

Sau khi đã `git push` code mới và chạy `xnk` trên VPS:

```bash
sudo bash /opt/imex-n/repo/deploy/install-vps-storage.sh
```

Kiểm tra lại file cấu hình `/etc/vps-storage-sync.env` (điền đúng `R2_BUCKET` và `OCI_BUCKET` nếu tự nhận chưa đủ):
```bash
cat /etc/vps-storage-sync.env
```

Chạy kiểm tra trạng thái và test backup nhanh:
```bash
vps-backup --status
vps-backup --db-only
```

Chạy test full 1 lần (gồm toàn bộ `/opt/*` + mirror R2 lên `school-crypt:`):
```bash
vps-backup
```

Xem log các lần chạy tự động hàng đêm:
```bash
journalctl -u vps-backup -n 60 --no-pager
```

---

## 4. Kịch Bản Khôi Phục Thảm Họa (Khi Oracle Thu Hồi / Sập VPS)

Trên một VPS Ubuntu mới hoàn toàn:
1. Cài `rclone` và chép lại `rclone.conf` (hoặc tạo lại `school-crypt:` / `mega-crypt:` với đúng mật khẩu đã lưu).
2. Kéo bộ **System DR Kit** + **PostgreSQL Dump** mới nhất về:
   ```bash
   # Liệt kê ngày backup mới nhất trên Google Drive Encrypted (hoặc mega-crypt:vps-dr/db)
   rclone lsd school-crypt:vps-backup/db/daily
   # Tải DB và System DR về /restore
   rclone copy school-crypt:vps-backup/db/daily/YYYY-MM-DD /restore/db
   rclone copy school-crypt:vps-backup/system-dr/YYYY-MM-DD /restore/sys
   # Tải toàn bộ dự án /opt/* về
   rclone copy school-crypt:vps-backup/projects/daily/YYYY-MM-DD /restore/projects
   ```
3. Nạp lại PostgreSQL (`pg_globals_*.sql.gz` trước, rồi từng `pg_<dbname>_*.sql.gz`), giải nén `/opt/*` và `/etc/nginx`, `/etc/systemd/system`, `/etc/x-ui`, khởi động lại dịch vụ — **khôi phục trọn bộ hệ thống trong ~15 phút**.
