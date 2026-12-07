# Kiến Trúc & Hướng Dẫn Deploy Toàn Diện VPS Ubuntu 24.04 (All-in-One)

Tài liệu thiết kế & triển khai trọn gói **5 thành phần** chạy chung trên 1 VPS Ubuntu 24.04 LTS (`hieploivn.duckdns.org` · `180.93.193.212` · 25 GB LVM + 2 GB swap) — **0 xung đột port, 1 PostgreSQL chung tiết kiệm RAM/ổ đĩa, giữ nguyên IP Public thật & bảo mật chuẩn Production**:

1. **Restore backup cũ** (`vps_backup_2026-04-16_16-09-25.tar.gz`) an toàn.
2. **IMEX N (XNK — .NET 8)** từ `Nhan-Moon-04/IMPORT_EXPORT` → **`https://hieploivn.duckdns.org`** (Port **443**).
3. **Hiệp Lợi HR (FastAPI + React)** từ `Nhan-Moon-04/HIEPLOI` → **`https://hieploivn.duckdns.org:444`** (Port **444**).
4. **3x-ui (Xray VPN vượt tường lửa)** dùng chung chính **Port 443** với XNK.
5. **AdGuard Home (Chặn quảng cáo DNS)** chạy **DoH qua Port 443** + **DoT qua Port 853** (không hở Open DNS Port 53).

---

## 1. Đề Xuất Kiến Trúc Chia Cổng 443 & Dùng Chung PostgreSQL (Giải Quyết Xung Đột)

Trên Linux chỉ có **1 tiến trình duy nhất** được phép lắng nghe trên `0.0.0.0:443`. Nếu cả Nginx và 3x-ui cùng chiếm port 443 sẽ báo lỗi `Address already in use`.

### So sánh 2 phương án dùng chung Port 443 cho Web + 3x-ui + AdGuard

| Tiêu chí | 🏆 Phương án A — Nginx trên 443 + 3x-ui `VLESS+WS` + AdGuard `DoH/DoT` **(KHUYÊN DÙNG)** | Phương án B — Xray `VLESS+REALITY` / Nginx `stream` SNI trên 443 |
|---|---|---|
| **Độ ổn định & dễ cài** | Cực cao, dùng chung **1 chứng chỉ SSL Let's Encrypt** cho XNK + Hiệp Lợi (444) + VPN + AdGuard. | Phức tạp hơn (phải cấu hình `ngx_stream_ssl_preread` + `PROXY protocol`). |
| **Giữ nguyên IP Public thật cho IMEX N** | **100% nguyên bản** (`X-Real-IP` / `X-Forwarded-For` trực tiếp từ Nginx → IP Ban & Audit Log chuẩn xác). | Phải bật `proxy_protocol` trong cả Xray và Nginx, sai 1 dòng là mất IP thật. |
| **Vượt tường lửa / Khả năng ẩn danh** | Lưu lượng VPN đi qua path bí mật WebSocket trong HTTPS TLS 1.3 thật của `hieploivn.duckdns.org` (hỗ trợ luôn Cloudflare CDN nếu sau này gắn domain). | Stealth cao hơn khi không có domain riêng (giả mạo SNI Microsoft/Google). |

### Sơ đồ Kiến trúc Đề xuất (Phương án A — Chuẩn & Sạch nhất)

```text
                           INTERNET
                               │
       ┌───────────────────────┼───────────────────────┐
       ▼                       ▼                       ▼
  Port 443 (HTTPS)        Port 444 (HTTPS)        Port 853 (TLS)
       │                       │                       │
  ┌────┴───────────────────────┴─────┐           ┌─────┴───────────┐
  │   NGINX (TLS 1.3 · Let's Encrypt)│           │  AdGuard Home   │
  │   Chứng chỉ chung: hieploivn...  │           │  DoT (Android   │
  └───┬──────────┬──────────┬────────┘           │  Private DNS)   │
      │          │          │                    └─────────────────┘
      │ / &      │ /vpn-... │ /dns-query         (Web Admin AdGuard:
      │ /api/*   │ (WS)     │ (DoH)               127.0.0.1:3080 —
      ▼          ▼          ▼                     chặn UFW từ ngoài!)
┌───────────┐ ┌────────┐ ┌──────────────┐
│ IMEX N    │ │ 3x-ui  │ │ AdGuard DoH  │       ┌───────────────────┐
│ .NET 8    │ │ Xray   │ │ 127.0.0.1    │       │ Hiệp Lợi HR (:444)│
│ :5100     │ │ :10000 │ │ :3080        │       │ FastAPI :8000     │
└─────┬─────┘ └────────┘ └──────────────┘       └─────────┬─────────┘
      │       (3x-ui Panel: 127.0.0.1:20530)              │
      └───────────────────────┬───────────────────────────┘
                              ▼
             ┌─────────────────────────────────┐
             │  PostgreSQL 16 Native (DUY NHẤT)│
             │  127.0.0.1:5432 (KHÔNG PUBLIC!) │
             │  • DB 1: xnk_db     (xnk_admin) │
             │  • DB 2: hieploi_hr (hieploi)   │
             └─────────────────────────────────┘
```

### Bảng quy hoạch Port toàn VPS (0 trùng lặp)

| Dịch vụ | Port ngoài (UFW mở) | Port nội bộ (`127.0.0.1`) | Ghi chú |
|---|---|---|---|
| **SSH** | `22/tcp` | — | Quản trị máy chủ |
| **Nginx HTTP → HTTPS** | `80/tcp` | — | Tự chuyển hướng 301 sang `443` + gia hạn SSL Certbot |
| **IMEX N (XNK)** | **`443/tcp`** | `127.0.0.1:5100` | `https://hieploivn.duckdns.org` |
| **Hiệp Lợi HR** | **`444/tcp`** | `127.0.0.1:8000` | `https://hieploivn.duckdns.org:444` *(mẹo: có thể tạo thêm domain DuckDNS miễn phí thứ 2 như `hieploihr.duckdns.org` để chạy luôn port 443 khỏi gõ `:444`)* |
| **3x-ui Xray (VLESS+WS)** | **Chung `443/tcp`** | `127.0.0.1:10000` | Đi qua path bí mật Nginx `/vpn-ray-8f3k2m` (đổi chuỗi riêng của bạn). **Lưu ý**: nếu 3x-ui đang có Inbound chiếm trực tiếp port `443`, phải đổi sang `127.0.0.1:10000` thì Nginx mới chạy được trên `443`! |
| **3x-ui Web Panel & Sub** | Tùy chọn `52455` / `2096` (hoặc SSH Tunnel) | Panel hiện tại của bạn đang dùng HTTPS SSL trên `:52455` & Sub `:2096` | Nếu vào trực tiếp bằng trình duyệt cần mở `ufw allow 52455/tcp` & `ufw allow 2096/tcp`; bảo mật hơn thì khóa UFW và dùng `ssh -L 52455:127.0.0.1:52455 root@hieploivn.duckdns.org` |
| **AdGuard Home (DoH + DoT)** | **Chung `443`** + **`853/tcp`** | `127.0.0.1:3080` | DoH: `https://hieploivn.duckdns.org/dns-query` · DoT: `hieploivn.duckdns.org` (Android Private DNS). **Không mở port 53 công khai** để tránh bị tấn công DNS Amplification! |
| **PostgreSQL 16 chung** | **Đóng ở UFW** | `127.0.0.1:5432` | Chứa riêng 2 DB `xnk_db` + `hieploi_hr` với 2 user tách quyền |
| **App cũ `attendance_web`** *(nếu restore)* | Đóng mặc định | `5000` (web), `127.0.0.1:5435` (db) | Script restore đã tự đổi host port DB `5432 → 5435` để không đụng PostgreSQL chung |

---

## 2. Bước 1 — Push & Restore File Backup Cũ An Toàn

Từ **PowerShell trên Windows**:
```powershell
scp "C:\Users\Admin\Downloads\vps_backup_2026-04-16_16-09-25.tar.gz" root@hieploivn.duckdns.org:/root/
scp "D:\CODE\XNK\deploy\restore-old-backup.sh" root@hieploivn.duckdns.org:/root/
```

Trên **SSH VPS**:
```bash
bash /root/restore-old-backup.sh /root/vps_backup_2026-04-16_16-09-25.tar.gz

# Kiểm tra container cũ & xem lại crontab/nginx cũ (KHÔNG tự ghi đè /etc):
docker ps
cat /root/restored_sys_review/old_crontab_root.txt

# Xóa file backup tạm ngay sau khi xác nhận OK để giải phóng ~2.5 GB trên ổ 16.6 GB:
rm -rf /root/restore_staging /root/vps_backup_2026-04-16_16-09-25.tar.gz
df -h /
```

---

## 3. Bước 2 — Deploy Hệ Thống 1: IMEX N (XNK) Trên Port 443 + PostgreSQL Chung

Từ **PowerShell Windows** (**BẮT BUỘC push `deploy/` lên GitHub trước**):
```powershell
cd D:\CODE\XNK
git add deploy/ .gitignore
git commit -m "Update Ubuntu 24.04 VPS deploy scripts"
git push origin main
```

Trên **SSH VPS**:
```bash
# Nếu chưa clone:
mkdir -p /opt/imex-n
git clone https://github.com/Nhan-Moon-04/IMPORT_EXPORT.git /opt/imex-n/repo

# Nếu đã clone rồi thì chỉ cần pull bản mới:
git -C /opt/imex-n/repo pull

# Chạy cài đặt XNK + PostgreSQL 16 chung:
bash /opt/imex-n/repo/deploy/setup-vps-imexn.sh hieploivn.duckdns.org

# Cấp chứng chỉ HTTPS Let's Encrypt cho port 443 (BẮT BUỘC làm xong trước Bước 3!):
certbot --nginx -d hieploivn.duckdns.org --redirect
```

*(Nếu repo là Private: thay URL clone bằng `https://<GITHUB_READONLY_TOKEN>@github.com/Nhan-Moon-04/IMPORT_EXPORT.git`.)*

---

## 4. Bước 3 — Deploy Hệ Thống 2: Hiệp Lợi HR Trên Port 444 (Dùng Chung PostgreSQL 16 & SSL)

Trên **SSH VPS** (chạy sau khi đã xong `certbot` ở Bước 2):
```bash
bash /opt/imex-n/repo/deploy/setup-vps-hieploi.sh hieploivn.duckdns.org https://github.com/Nhan-Moon-04/HIEPLOI.git
```

Script tự động:
- Tạo DB `hieploi_hr` + user `hieploi` mật khẩu ngẫu nhiên 48 ký tự trên **cùng PostgreSQL 16 `127.0.0.1:5432`**.
- Tạo `/opt/hieploi/.env` (`chmod 640`, `DEBUG=false`, `FRONTEND_URL=https://hieploivn.duckdns.org:444`).
- Tạo Python 3.12 `venv`, build React/Vite frontend, chạy `hieploi.service` (`127.0.0.1:8000`, user non-root `hieploi`).
- Bật Nginx HTTPS **Port `444`** tái sử dụng chứng chỉ SSL của `hieploivn.duckdns.org`.

Nếu là database mới tinh (chưa restore dump HR cũ), chạy lệnh seed 1 lần duy nhất:
```bash
sudo -u hieploi bash -c 'cd /opt/hieploi/backend && set -a && source /opt/hieploi/.env && set +a && ./venv/bin/python -c "import asyncio; from app.services.seed import seed_database; asyncio.run(seed_database())"'
```

*(Nếu cần gửi email SMTP của Hiệp Lợi HR: sửa `SMTP_USER` và `SMTP_PASSWORD` trong `/opt/hieploi/.env` rồi `systemctl restart hieploi.service`.)*

---

## 5. Bước 4 — Đồng Bộ 3x-ui Hiện Có (Vượt VPN Chung Port 443) Không Đụng Nginx

> [!WARNING]
> **Xử lý lỗi `nginx.service failed` do 3x-ui đang chiếm Port `443`**:
> Nếu `ss -tulpn | grep :443` báo `xray-linux-amd64` đang giữ port `443`, Nginx sẽ không bind được `443`. Hãy mở 3x-ui Panel để chuyển Inbound đó sang `127.0.0.1:10000` (WS) rồi khởi động lại Nginx!

### 5.1 — Mở 3x-ui Panel hiện tại của bạn (`52455` / Sub `2096`)
- **Cách 1 (An toàn nhất — không mở port Panel ra ngoài)**: chạy từ PowerShell Windows:
  ```powershell
  ssh -L 52455:127.0.0.1:52455 root@hieploivn.duckdns.org
  ```
  Sau đó mở: `https://127.0.0.1:52455/<webBasePath>/` (bỏ qua cảnh báo tự ký do truy cập qua IP `127.0.0.1`).
- **Cách 2 (Mở trực tiếp trên UFW vì Panel của bạn đã có SSL & đã đổi mật khẩu)**: chạy trên SSH VPS:
  ```bash
  ufw allow 52455/tcp comment '3x-ui Panel SSL'
  ufw allow 2096/tcp comment '3x-ui Sub Server SSL'
  ```

### 5.2 — Tạo / Chuyển Inbound VPN sang VLESS + WebSocket (`127.0.0.1:10000`)
Trong 3x-ui Panel → **Inbounds**:
- Tắt (hoặc đổi port) mọi Inbound cũ đang chiếm trực tiếp `0.0.0.0:443` / `[::]:443`.
- Tạo/sửa Inbound:
  - **Protocol**: `VLESS`
  - **Listen IP**: `127.0.0.1`
  - **Port**: `10000`
  - **Transmission**: `WS` (WebSocket)
  - **Path**: `/vpn-ray-8f3k2m` *(đổi sang chuỗi bí mật riêng của bạn và sửa giống hệt trong `/etc/nginx/sites-available/imex-n`)*
  - **Security (TLS)**: `None` *(vì Nginx đã bọc TLS 1.3 trên Port `443`!)*
- Lưu Inbound → trên SSH VPS chạy:
  ```bash
  nginx -t && systemctl restart nginx
  ss -tulpn | grep -E ':443|:444|:10000'
  ```

### 5.3 — Cấu hình trên app VPN (v2rayNG / Shadowrocket / Streisand / Hiddify)
- **Address**: `hieploivn.duckdns.org` · **Port**: `443`
- **Network**: `ws` · **Path**: `/vpn-ray-8f3k2m` · **Host / SNI**: `hieploivn.duckdns.org`
- **TLS**: `tls` (ALPN: `http/1.1`)

> **Phương án B (Nếu bạn bắt buộc muốn giữ `VLESS + REALITY` thuần trên `443`)**:
> 1. Trong `/etc/nginx/sites-available/imex-n`, đổi `listen 443 ssl;` → `listen 127.0.0.1:8443 ssl proxy_protocol;`, thêm `set_real_ip_from 127.0.0.1; real_ip_header proxy_protocol;`.
> 2. Trong 3x-ui Inbound Reality port `443`, cấu hình **Fallback / Dest**: chuyển SNI `hieploivn.duckdns.org` về `127.0.0.1:8443` với `xver: 1` (PROXY protocol v1) để giữ nguyên IP Public thật cho IMEX N!

---

## 5B. (Tùy Chọn) Chuyển Dữ Liệu PostgreSQL Từ Máy Windows Lên VPS

Trên máy Windows (khi Docker Desktop đang chạy):
```powershell
docker exec xnk_postgres pg_dump -U xnk_admin -d xnk_db --clean --if-exists --no-owner | gzip > D:\CODE\XNK\xnk_local_dump.sql.gz
scp D:\CODE\XNK\xnk_local_dump.sql.gz root@hieploivn.duckdns.org:/root/
```

Trên SSH VPS (restore vào PostgreSQL 16 native `127.0.0.1:5432`):
```bash
systemctl stop imex-n.service
gunzip -c /root/xnk_local_dump.sql.gz | sudo -u postgres psql -d xnk_db
sudo -u postgres psql -d xnk_db -c "GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO xnk_admin; GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO xnk_admin;"
rm -f /root/xnk_local_dump.sql.gz
systemctl start imex-n.service
```

---

## 6. Bước 5 — Cài AdGuard Home (Chặn Quảng Cáo DoH Port 443 + DoT Port 853)

> [!IMPORTANT]
> Vì hệ thống cũ của bạn trong backup từng có `/opt/AdGuardHome`, bạn có thể cài mới bản sạch trên Ubuntu 24 hoặc chép lại filter list cũ. **KHÔNG mở port 53 UDP/TCP trên UFW** để tránh biến VPS thành Open DNS Resolver bị tấn công DDoS!

```bash
# Cài AdGuard Home vào /opt/AdGuardHome
curl -s -S -L https://raw.githubusercontent.com/AdguardTeam/AdGuardHome/master/scripts/install.sh | sh -s -- -v
```

1. Tạo SSH Tunnel từ PowerShell Windows để cấu hình lần đầu:
   ```powershell
   ssh -L 3000:127.0.0.1:3000 -L 3080:127.0.0.1:3080 root@hieploivn.duckdns.org
   ```
2. Mở trình duyệt `http://127.0.0.1:3000`:
   - **Admin Web Interface**: chọn **`127.0.0.1`**, Port **`3080`** (chỉ nội bộ, tuyệt đối không để port 80!).
   - **DNS Server**: chọn **`127.0.0.1`**, Port **`5353`** (tránh xung đột `systemd-resolved` của Ubuntu 24!).
3. Vào **Settings → Encryption Settings** trên AdGuard Home (`http://127.0.0.1:3080`):
   - Bật **Enable Encryption**.
   - **Server name**: `hieploivn.duckdns.org`
   - **HTTPS port**: `0` *(vì Nginx đã nhận DoH qua `https://hieploivn.duckdns.org/dns-query` → `127.0.0.1:3080/dns-query`!)*
   - **DNS-over-TLS (DoT) port**: **`853`**
   - **Certificates path**:
     - Certificate: `/etc/letsencrypt/live/hieploivn.duckdns.org/fullchain.pem`
     - Private key: `/etc/letsencrypt/live/hieploivn.duckdns.org/privkey.pem`
4. Cấp quyền đọc chứng chỉ SSL cho AdGuard Home và tự reload khi Certbot gia hạn:
   ```bash
   mkdir -p /etc/letsencrypt/renewal-hooks/deploy
   cat > /etc/letsencrypt/renewal-hooks/deploy/reload-services.sh << 'EOF'
   #!/usr/bin/env bash
   systemctl reload nginx || true
   systemctl restart AdGuardHome || true
   EOF
   chmod +x /etc/letsencrypt/renewal-hooks/deploy/reload-services.sh
   ```
5. **Cách dùng AdGuard Home chặn quảng cáo trên mọi thiết bị**:
   - **Android** (*Cài đặt → Mạng → Private DNS*): điền `hieploivn.duckdns.org` (dùng DoT port `853`).
   - **Chrome / Edge / Firefox / iOS DNS**: dùng DoH `https://hieploivn.duckdns.org/dns-query` (đi chung Port `443`!).

---

## 7. Bước 6 — Lệnh Cập Nhật & Kiểm Tra Sau Deploy

### Cập nhật code về sau
```bash
# Cập nhật IMEX N (XNK):
bash /opt/imex-n/repo/deploy/update-imexn.sh

# Cập nhật Hiệp Lợi HR:
bash /opt/imex-n/repo/deploy/setup-vps-hieploi.sh hieploivn.duckdns.org
```

### Checklist xác minh an toàn 100% trên VPS
```bash
# 1. Xác nhận DB (5432), XNK (5100), HiepLoi (8000), Xray (10000), AdGuard (3080) CHỈ nghe 127.0.0.1:
ss -tulpn | grep -E '5432|5100|8000|10000|3080|20530|443|444|853'

# 2. Kiểm tra tường lửa UFW (chỉ 22, 80, 443, 444, 853):
ufw status

# 3. Kiểm tra cả 2 Web + Swagger bị tắt + DoH:
curl -I https://hieploivn.duckdns.org
curl -I https://hieploivn.duckdns.org:444
curl -o /dev/null -s -w "XNK Swagger (phai la 404): %{http_code}\n" https://hieploivn.duckdns.org/swagger/index.html

# 4. Kiểm tra 2 Database tách biệt trên cùng PostgreSQL 16:
sudo -u postgres psql -c "\l"

# 5. Kiểm tra dung lượng ổ đĩa 16.6 GB & RAM:
df -h / && free -h
```

> **Đừng quên sau khi vào lần đầu**:
> - Vào `https://hieploivn.duckdns.org` → đổi mật khẩu `admin` → mở **QUẢN TRỊ ADMIN → Lịch Backup & Mã PIN** đặt Mã PIN 6–8 số & bật lịch backup tự động (sẽ tự dùng `pg_dump` native trên `127.0.0.1:5432`!).
> - Kiểm tra mục **IP Public Admin** trong Trung tâm Quản trị đã hiển thị đúng IP Public thật của bạn khi truy cập từ bên ngoài.
