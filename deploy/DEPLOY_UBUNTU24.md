# Hướng Dẫn Restore Backup Cũ & Deploy IMEX N Lên VPS Ubuntu 24.04

- **VPS**: `root@hieploivn.duckdns.org` (`180.93.193.212` · Ubuntu 24.04.1 LTS · Ổ cứng ~16.6 GB)
- **GitHub Repo**: `https://github.com/Nhan-Moon-04/IMPORT_EXPORT`
- **Kiến trúc tách port an toàn (không xung đột với app cũ trong backup)**:
  - **App cũ `attendance_web` (Chấm công)** từ backup: giữ nguyên port `:5000` / DB `attendance_db`.
  - **IMEX N PostgreSQL 16 (`xnk_postgres`)**: `127.0.0.1:5433` (chỉ loopback nội bộ, **không mở ra Internet**).
  - **IMEX N Backend (.NET 8 `imex-n.service`)**: `127.0.0.1:5100` (chạy user non-root `imexn`, `ASPNETCORE_ENVIRONMENT=Production`, tắt Swagger & Debug log).
  - **Nginx + HTTPS SSL (Let's Encrypt)**: `https://hieploivn.duckdns.org` (phục vụ Frontend SPA + proxy `/api/` vào `127.0.0.1:5100` kèm `X-Real-IP` / `X-Forwarded-For` để lấy đúng IP Public thật).

---

## PHẦN 1: Push & Restore File Backup Cũ Lên VPS

> [!WARNING]
> Trong file `vps_backup_2026-04-16_16-09-25.tar.gz` (~1.3 GB) có chứa `system/etc.tar.gz` và `frooodle_s-pdf_latest.tar.gz` (~1 GB nén).
> - **Tuyệt đối KHÔNG giải nén đè `etc.tar.gz` vào `/`** (sẽ hỏng cấu hình mạng/SSH của Ubuntu 24).
> - Script `restore-old-backup.sh` đã tự động bỏ qua `frooodle/s-pdf` để tránh đầy ổ cứng 16 GB (chỉ nạp khi bạn truyền thêm `--with-pdf`), chỉ khôi phục `/opt/CHAMCONG`, volume `attendance_web_postgres_data`, và tách riêng `crontab` + `nginx` cũ ra `/root/restored_sys_review/` để bạn xem lại.

### Bước 1.1 — Từ PowerShell trên Windows, upload file backup & script restore lên VPS

```powershell
# 1. Push file backup cũ lên /root/ của VPS (~1.3 GB)
scp "C:\Users\Admin\Downloads\vps_backup_2026-04-16_16-09-25.tar.gz" root@hieploivn.duckdns.org:/root/

# 2. Push script restore an toàn lên VPS
scp "D:\CODE\XNK\deploy\restore-old-backup.sh" root@hieploivn.duckdns.org:/root/
```

### Bước 1.2 — Trên SSH VPS (`root@linux32846`), chạy script khôi phục

```bash
chmod +x /root/restore-old-backup.sh
bash /root/restore-old-backup.sh /root/vps_backup_2026-04-16_16-09-25.tar.gz
```

*(Nếu thực sự cần nạp lại Stirling-PDF ~2.5 GB sau giải nén thì thêm `--with-pdf` ở cuối lệnh.)*

### Bước 1.3 — Kiểm tra & dọn rác giải phóng ổ cứng (rất quan trọng với VPS 16 GB)

```bash
# Kiểm tra container cũ đã chạy
docker ps

# Xem lại crontab & nginx cũ nếu cần khôi phục DuckDNS cron / site tcgrs
cat /root/restored_sys_review/old_crontab_root.txt

# Sau khi xác nhận ứng dụng cũ đã lên OK, xóa file backup tạm để lấy lại ~2.5 GB trống:
rm -rf /root/restore_staging /root/vps_backup_2026-04-16_16-09-25.tar.gz
df -h /
```

---

## PHẦN 2: Deploy IMEX N Từ GitHub Lên `https://hieploivn.duckdns.org`

### Bước 2.1 — Push bộ file `deploy/` mới từ Windows lên GitHub

```powershell
cd D:\CODE\XNK
git status
git add deploy/
git commit -m "Add Ubuntu 24.04 VPS production deploy & backup restore scripts"
git push origin main
```

*(Đảm bảo KHÔNG commit `.env`, `backups/`, `uploads/` — đã có trong `.gitignore`.)*

### Bước 2.2 — Trên SSH VPS, kéo repo từ GitHub và chạy 1 lệnh setup

- **Nếu repo đang Public**:
```bash
mkdir -p /opt/imex-n
git clone https://github.com/Nhan-Moon-04/IMPORT_EXPORT.git /opt/imex-n/repo
bash /opt/imex-n/repo/deploy/setup-vps-imexn.sh hieploivn.duckdns.org
```

- **Nếu repo đang Private**: tạo **GitHub Fine-grained Personal Access Token** (chỉ cấp quyền `Contents: Read-only` cho repo `IMPORT_EXPORT`), rồi clone:
```bash
mkdir -p /opt/imex-n
git clone https://<GITHUB_TOKEN>@github.com/Nhan-Moon-04/IMPORT_EXPORT.git /opt/imex-n/repo
bash /opt/imex-n/repo/deploy/setup-vps-imexn.sh hieploivn.duckdns.org
```

Script `setup-vps-imexn.sh` sẽ tự động làm trọn gói:
1. Cài `.NET 8`, `nginx`, `certbot`, `postgresql-client`, `ufw`, `docker` (nếu chưa có).
2. Bật tường lửa **UFW** chỉ mở `22 / 80 / 443` (chặn cứng `5100`, `5432`, `5433` từ Internet).
3. Tự sinh file bí mật `/opt/imex-n/.env` (`chmod 640`, quyền `root:imexn`) với mật khẩu DB 48 ký tự, `Jwt__Key` 48 bytes và `AdminSecurity__SecretKey` 48 bytes ngẫu nhiên.
4. Khởi động `xnk_postgres` trên `127.0.0.1:5433` (không đụng DB cũ).
5. Build `Release` sạch (`DebugType=None`, xóa `.pdb` & `appsettings.Development.json`), chạy dịch vụ `imex-n.service` trên `127.0.0.1:5100`.
6. Cấu hình Nginx tại `/etc/nginx/sites-available/imex-n` (giới hạn upload 16MB, forward IP Public thật, SPA fallback).

### Bước 2.3 — Bật HTTPS miễn phí (Let's Encrypt SSL)

```bash
certbot --nginx -d hieploivn.duckdns.org --redirect
```

Nhập email nhận thông báo gia hạn và đồng ý điều khoản — Certbot sẽ tự cài chứng chỉ SSL, tự chuyển `http://` sang `https://` và tự gia hạn định kỳ.

---

## PHẦN 3: (Tùy Chọn) Chuyển Dữ Liệu PostgreSQL `xnk_db` Từ Máy Windows Lên VPS

Nếu muốn mang toàn bộ lô hàng, đối tác, bảng giá, người dùng, mã PIN & giao diện hiện tại trên máy Windows lên VPS:

```powershell
# Trên Windows (khi Docker Desktop đang chạy): xuất dump sạch
docker exec xnk_postgres pg_dump -U xnk_admin -d xnk_db --clean --if-exists --no-owner | gzip > D:\CODE\XNK\xnk_local_dump.sql.gz

# Upload lên VPS
scp D:\CODE\XNK\xnk_local_dump.sql.gz root@hieploivn.duckdns.org:/root/
```

Sau đó trên SSH VPS:
```bash
systemctl stop imex-n.service
gunzip -c /root/xnk_local_dump.sql.gz | docker exec -i xnk_postgres psql -U xnk_admin -d xnk_db
rm -f /root/xnk_local_dump.sql.gz
systemctl start imex-n.service
```

---

## PHẦN 4: Cập Nhật Code Về Sau (Chỉ 1 Lệnh)

Mỗi khi bạn push code mới lên GitHub từ máy cá nhân, trên SSH VPS chỉ cần chạy:

```bash
bash /opt/imex-n/repo/deploy/update-imexn.sh
```

---

## PHẦN 5: Checklist Kiểm Tra Bảo Mật Sau Deploy

Chạy trên SSH VPS để xác minh 100%:

```bash
# 1. Xác nhận API (5100) và DB (5433) CHỈ lắng nghe trên 127.0.0.1 (KHÔNG 0.0.0.0)
ss -tulpn | grep -E '5100|5433'

# 2. Xác nhận HTTPS + Security Headers hoạt động
curl -I https://hieploivn.duckdns.org

# 3. Xác nhận Swagger ĐÃ TẮT ở Production (phải trả 404)
curl -o /dev/null -s -w "Swagger HTTP: %{http_code}\n" https://hieploivn.duckdns.org/swagger/index.html

# 4. Xác nhận API public branding trả 200
curl -s https://hieploivn.duckdns.org/api/admin/public/branding

# 5. Xem log dịch vụ nếu cần kiểm tra (chỉ ghi Warning/Error, không debug log)
journalctl -u imex-n.service -n 30 --no-pager
```

> **Lưu ý bảo mật đầu tiên sau khi mở `https://hieploivn.duckdns.org`**:
> 1. Đăng nhập tài khoản `admin` và **đổi mật khẩu ngay** tại mục Đổi mật khẩu.
> 2. Vào **QUẢN TRỊ ADMIN → Lịch Backup & Mã PIN**: đặt **Mã PIN 6–8 số** riêng và bật **Lịch sao lưu PostgreSQL tự động**.
> 3. Nếu muốn bật thêm **Master Secret Key** lớp 3: chỉnh dòng `AdminSecurity__MasterPassphrase=...` trong `/opt/imex-n/.env` rồi chạy `systemctl restart imex-n.service`.
