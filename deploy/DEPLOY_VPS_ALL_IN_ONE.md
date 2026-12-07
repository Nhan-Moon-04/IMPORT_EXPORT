# Kiến Trúc & Hướng Dẫn Deploy Toàn Diện VPS Ubuntu 24.04 (All-in-One)

Tài liệu thiết kế & triển khai trọn gói **5 thành phần** chạy chung trên 1 VPS Ubuntu 24.04 LTS (`hieploivn.duckdns.org` · `180.93.193.212` · 25 GiB LVM (bao gồm swapfile 2 GiB)) — **một PostgreSQL chung, phân luồng port 443 và kiểm tra bảo mật theo từng bước**:

1. **Restore backup cũ** (`vps_backup_2026-04-16_16-09-25.tar.gz`) an toàn.
2. **IMEX N (XNK — .NET 8)** từ `Nhan-Moon-04/IMPORT_EXPORT` → **`https://hieploivn.duckdns.org`** (Port **443**).
3. **Hiệp Lợi HR (FastAPI + React)** từ `Nhan-Moon-04/HIEPLOI` → **`https://hieploivn.duckdns.org:444`** (Port **444**).
4. **3x-ui (Xray VPN)** dùng chung chính **Port 443** với XNK.
5. **AdGuard Home (Chặn quảng cáo DNS)** chạy **DoH qua Port 443** + **DoT qua Port 853** (không hở Open DNS Port 53).

---

## 1. Kiến trúc thực tế và quy hoạch cổng

**Phương án chính: giữ VLESS + TCP + REALITY đã restore, dùng Nginx Stream/SNI trên 443.** Không chuyển Inbound sang WS. Phương án WS chỉ là lựa chọn thay thế nếu triển khai mới; không áp dụng đồng thời trên cùng Inbound.

```text
Internet :443 → Nginx stream (TLS preread)
  SNI www.google.com → 127.0.0.1:10000 (Xray REALITY)
  SNI website / mặc định → 127.0.0.1:8443 (Nginx HTTPS)
      / → IMEX N frontend
      /api/ → 127.0.0.1:5100
      /dns-query → 127.0.0.1:3080 (AdGuard, nếu đã cài)
Internet :444 → Nginx HTTPS → HR frontend / API :8000
PostgreSQL 16 → 127.0.0.1:5432 (xnk_db + hieploi_hr)
```

| Dịch vụ | Public | Nội bộ / ghi chú |
|---|---|---|
| SSH | 22/tcp | Giữ quyền truy cập quản trị |
| HTTP | 80/tcp | Redirect và ACME HTTP-01 |
| IMEX N | 443/tcp | Nginx HTTPS 127.0.0.1:8443, API :5100 |
| Xray REALITY | 443/tcp | 127.0.0.1:10000, PROXY protocol |
| HR | 444/tcp | API 127.0.0.1:8000 |
| X-UI Panel | 52455/tcp hiện tại | Chưa chuyển sang 443 |
| Subscription | 2096/tcp hiện tại | Chưa chuyển sang 443 |
| PostgreSQL | Không mở | 127.0.0.1:5432 |
| AdGuard | 443 DoH / 853 DoT (dự kiến) | :3080 / :5353; chưa xác nhận cài đặt |

### 1.1. Trạng thái xác nhận ngày 07/12/2026

Ubuntu 24.04, 1 vCPU, RAM 1.9 GiB. X-UI 3.12.0 và Xray 26.11.9 đã chạy. Sau chuyển Nginx Stream, IMEX N web, API branding và HR đều trả HTTP 200; cả bốn service active. VPN cần thử bằng client thực tế, IP thật cần kiểm tra trong audit log. Không coi AdGuard hoặc Panel/Sub qua 443 là đã hoàn thành.

## 2. Restore riêng X-UI từ backup cũ (không restore toàn hệ thống)

### 2.1. Upload và kiểm tra

Trên Windows dùng WinSCP (SFTP, port 22, root) hoặc PowerShell:

```powershell
ssh root@hieploivn.duckdns.org "mkdir -p /backup"
scp "C:\Users\Admin\Downloads\vps_backup_2026-04-16_16-09-25.tar.gz" root@hieploivn.duckdns.org:/backup/
```

Nếu SSH báo sai tài khoản, ghi rõ `root@`. Chỉ khi host key thay đổi do đổi VPS, xác minh fingerprint mới qua console nhà cung cấp rồi dùng `ssh-keygen -R hieploivn.duckdns.org`. Không xóa SSL web để xử lý SSH.

```bash
cd /backup
ls -lh
df -h /
tar -tzf vps_backup_2026-04-16_16-09-25.tar.gz | head -80
mkdir -p /backup/x-ui-restore
tar -xOzf vps_backup_2026-04-16_16-09-25.tar.gz \
  2026-04-16_16-09-25/system/etc.tar.gz | \
  tar -xzf - -C /backup/x-ui-restore etc/x-ui/x-ui.db
ls -lh /backup/x-ui-restore/etc/x-ui/x-ui.db
```

File database thực tế 64 KB. Backup còn có Docker, SQL, `/etc`, nhưng không cần restore chúng. Không giải nén toàn bộ vào `/`.

### 2.2. Cài 3X-UI và đưa database cũ vào

Kiểm tra nhánh/phiên bản tương thích trước; bản đã dùng thành công là 3.12.0. Tải script chính thức, đọc trước khi chạy root:

```bash
curl -fL https://raw.githubusercontent.com/mhsanaei/3x-ui/master/install.sh -o /root/install-x-ui.sh
less /root/install-x-ui.sh
bash /root/install-x-ui.sh
```

Thiết lập tạm khi cài, cấp SSL cho domain mới nếu cần. Sau khi service hoạt động:

```bash
(
set -e
umask 077
systemctl stop x-ui
cp -a /etc/x-ui /backup/x-ui-fresh-$(date +%s)
rm -f /etc/x-ui/x-ui.db-wal /etc/x-ui/x-ui.db-shm
cp /backup/x-ui-restore/etc/x-ui/x-ui.db /etc/x-ui/x-ui.db
chmod 600 /etc/x-ui/x-ui.db
systemctl start x-ui
)
systemctl status x-ui --no-pager
journalctl -u x-ui -n 30 --no-pager -l
```

### 2.3. Sửa SSL sau restore

Database cũ trỏ đến chứng chỉ `nhanserver.duckdns.org`, khiến panel và subscription rơi về HTTP. Không cấp lại SSL nếu chứng chỉ mới còn dùng được. Chạy `x-ui` → **20 → 5 → 1** → chọn `hieploivn.duckdns.org`. Nếu nhập thủ công, chọn 2 và dùng:

- `/root/cert/hieploivn.duckdns.org/fullchain.pem`
- `/root/cert/hieploivn.duckdns.org/privkey.pem`

```bash
x-ui restart
x-ui settings
journalctl -u x-ui -n 20 --no-pager -l
```

Kỳ vọng HTTPS trên 52455 và 2096. Dùng WebBasePath hiện tại do `x-ui settings` trả về; không đưa đường dẫn bí mật, token hoặc mật khẩu vào tài liệu công khai. Lỗi `install socat failed` khi chọn mục cấp SSL mới không cần xử lý nếu chỉ gán chứng chỉ có sẵn.

### 2.4. Dọn backup

Chỉ xóa archive sau khi xác nhận còn bản gốc ngoài VPS và X-UI hoạt động:

```bash
du -ah /backup | sort -rh | head -20
rm -f /backup/vps_backup_2026-04-16_16-09-25.tar.gz
df -h /
```

Giữ database restore và bản sao trước khi sửa. Không xóa cả `/backup`.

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

*(Nếu repo Private: dùng SSH deploy key chỉ đọc hoặc credential helper; không nhúng token vào URL hoặc lịch sử shell.)*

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

## 5. Bước 4 — Dùng chung 443 với Xray REALITY (quy trình đã áp dụng)

> Chỉ áp dụng sau khi hai web đã chạy và Certbot đã cấp chứng chỉ. Không chạy lại script chuyển đổi nếu hệ thống đã ở trạng thái cuối. Giữ SSH mở, tạo snapshot và backup trước khi sửa. Có gián đoạn ngắn khi restart Nginx/X-UI.

### 5.1. Kiểm tra ban đầu

```bash
nginx -T 2>&1 | grep -E 'configuration file|listen |server_name |location |proxy_pass '
ss -tulpn
nginx -V 2>&1 | tr ' ' '\n' | grep -E 'stream|realip'
python3 - <<'PY2'
import sqlite3,json
with sqlite3.connect('/etc/x-ui/x-ui.db') as db:
    for i,n,p,proto,raw in db.execute('SELECT id,remark,port,protocol,stream_settings FROM inbounds'):
        s=json.loads(raw); r=s.get('realitySettings') or {}
        print(i,n,p,proto,s.get('network'),s.get('security'),r.get('serverNames'),r.get('target') or r.get('dest'))
PY2
```

Kết quả thực tế: ID 1, `vless-reality`, port 10000, VLESS TCP REALITY, SNI `www.google.com`. Nếu khác thì không chạy nguyên lệnh bên dưới.

### 5.2. Cài module và backup

```bash
apt install -y libnginx-mod-stream
nginx -t
umask 077
B=/backup/before-port443
# Không ghi đè bản backup gốc nếu đã tồn tại.
mkdir -p "$B"
[ -e "$B/nginx" ] || cp -a /etc/nginx "$B/"
python3 - <<'PY2'
import sqlite3, pathlib
p=pathlib.Path('/backup/before-port443/x-ui.db')
if not p.exists():
    with sqlite3.connect('/etc/x-ui/x-ui.db') as src, sqlite3.connect(p) as dst:
        src.backup(dst)
PY2
chmod 700 "$B"
ss -tulpn | grep -E ':8443|:10000'
```

### 5.3. Chuyển HTTPS web sang 8443 và tạo Stream

Cấu hình dưới đây dựa trên file IMEX N ban đầu do Certbot quản lý. Kiểm tra đúng hai dòng listen trước khi sửa. Giữ nguyên SSL, API, static files và HR 444.

```bash
(
set -e
F=/etc/nginx/sites-available/imex-n
grep -F 'listen [::]:443 ssl ipv6only=on;' "$F"
grep -F 'listen 443 ssl;' "$F"
sed -i -e 's/listen \[::\]:443 ssl ipv6only=on;/listen 127.0.0.1:8443 ssl proxy_protocol;/' \
  -e '/listen 443 ssl;/d' "$F"
sed -i '/root \/opt\/imex-n\/frontend;/i\    set_real_ip_from 127.0.0.1;\n    real_ip_header proxy_protocol;' "$F"
mkdir -p /etc/nginx/stream.d
cat > /etc/nginx/stream.d/shared-443.conf <<'EOF'
map $ssl_preread_server_name $tls_backend {
    www.google.com 127.0.0.1:10000;
    default        127.0.0.1:8443;
}
server {
    listen 443;
    listen [::]:443;
    ssl_preread on;
    proxy_pass $tls_backend;
    proxy_protocol on;
    proxy_connect_timeout 10s;
    proxy_timeout 1h;
    tcp_nodelay on;
}
EOF
if ! grep -Fq 'include /etc/nginx/stream.d/' /etc/nginx/nginx.conf; then
cat >> /etc/nginx/nginx.conf <<'EOF'
stream {
    include /etc/nginx/stream.d/*.conf;
}
EOF
fi
nginx -t
)
```

Chưa restart Nginx cho tới khi bước sau hoàn tất. Location WebSocket `/vpn-ray-8f3k2m` cũ không dùng cho REALITY; nên bỏ block này khi rà soát cấu hình. Không đổi port Inbound thành 443.

### 5.4. Bật PROXY protocol và bind Xray vào loopback

```bash
(
set -e
systemctl stop x-ui
python3 - <<'PY2'
import sqlite3,json
with sqlite3.connect('/etc/x-ui/x-ui.db') as db:
    row=db.execute('SELECT id,stream_settings FROM inbounds WHERE id=1 AND port=10000').fetchone()
    if not row: raise RuntimeError('Inbound not found')
    s=json.loads(row[1])
    assert s.get('network')=='tcp' and s.get('security')=='reality'
    s.setdefault('tcpSettings',{})['acceptProxyProtocol']=True
    db.execute('UPDATE inbounds SET stream_settings=?,listen=? WHERE id=?',(json.dumps(s),'127.0.0.1',row[0]))
PY2
systemctl start x-ui
)
ss -tulpn | grep ':10000'
journalctl -u x-ui -n 20 --no-pager -l
```

Kỳ vọng `127.0.0.1:10000` và log `accepting PROXY protocol`. Nếu lỗi, không restart Nginx; khôi phục theo mục 5.7. Giữ UUID, flow và khóa hiện có.

### 5.5. Kích hoạt và kiểm tra

```bash
nginx -t && systemctl restart nginx
systemctl is-active nginx x-ui imex-n hieploi
ss -tulpn | grep -E ':443|:444|:8443|:10000'
for u in https://hieploivn.duckdns.org/ https://hieploivn.duckdns.org/api/admin/public/branding https://hieploivn.duckdns.org:444/login; do
  curl -sS --max-time 15 -o /dev/null -w '%{http_code} %{url_effective}\n' "$u"
done
```

Đã quan sát: cả 4 service active; cả 3 URL trả 200; Nginx nghe 443/444 và loopback 8443; Xray loopback 10000. Kiểm tra client từ mạng ngoài và IP thật trong log/audit; HTTP 200 không chứng minh VPN đã hoạt động.

### 5.6. Client và quản trị

Client giữ cấu hình REALITY cũ, đổi địa chỉ thành `hieploivn.duckdns.org`, port ngoài 443. Transport TCP, SNI `www.google.com`, giữ UUID/public key/short ID/flow. Link subscription tự sinh có thể vẫn quảng cáo port 10000: cần chỉnh cấu hình xuất link theo phiên bản panel trước khi phân phối. Chưa xác nhận bước này.

Panel và Subscription hiện vẫn ở 52455/2096. Có thể quản trị qua SSH tunnel; không đóng cổng public đang dùng trước khi xác nhận đường truy cập thay thế. Đưa Panel/Sub vào 443 qua HTTP reverse proxy là bước tùy chọn chưa thực hiện; cần kiểm tra base path và subscription path không trùng SPA/API, SSL upstream và redirect trước khi áp dụng.

### 5.7. Rollback khi lỗi

Khôi phục cả hai nhánh, không chỉ Nginx. Bản database backup sẽ đưa cấu hình X-UI về thời điểm chụp (có thể mất các thay đổi mới hơn), nên sao lưu hiện tại trước.

```bash
(
set -e
B=/backup/before-port443
test -s "$B/nginx/nginx.conf"
test -s "$B/nginx/sites-available/imex-n"
test -s "$B/x-ui.db"
cp -a "$B/nginx/nginx.conf" /etc/nginx/nginx.conf
cp -a "$B/nginx/sites-available/imex-n" /etc/nginx/sites-available/imex-n
nginx -t
systemctl restart nginx
systemctl stop x-ui
cp -a /etc/x-ui /backup/x-ui-before-rollback-$(date +%s)
rm -f /etc/x-ui/x-ui.db-wal /etc/x-ui/x-ui.db-shm
cp "$B/x-ui.db" /etc/x-ui/x-ui.db
chmod 600 /etc/x-ui/x-ui.db
systemctl start x-ui
)
```

Sau rollback kiểm tra web và VPN cổng cũ. Không xóa snapshot trước khi test xong.

---

## 5B. (Tùy Chọn) Chuyển Dữ Liệu PostgreSQL Từ Máy Windows Lên VPS

Trên máy Windows (khi Docker Desktop đang chạy):
```powershell
docker exec xnk_postgres pg_dump -U xnk_admin -d xnk_db --clean --if-exists --no-owner -f /tmp/xnk_local_dump.sql
docker cp xnk_postgres:/tmp/xnk_local_dump.sql D:\CODE\XNK\xnk_local_dump.sql
docker exec xnk_postgres rm -f /tmp/xnk_local_dump.sql
scp D:\CODE\XNK\xnk_local_dump.sql root@hieploivn.duckdns.org:/root/
```

Trên SSH VPS (restore vào PostgreSQL 16 native `127.0.0.1:5432`):
```bash
systemctl stop imex-n.service
sudo -u postgres pg_dump -Fc -d xnk_db > /root/xnk_before_import.dump
# Restore sẽ ghi đè dữ liệu: kiểm tra dump và backup trước.
sudo -u postgres psql -v ON_ERROR_STOP=1 --single-transaction -d xnk_db < /root/xnk_local_dump.sql
sudo -u postgres psql -d xnk_db -c "GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO xnk_admin; GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO xnk_admin;"
# Giữ dump đến khi xác nhận restore thành công.
systemctl start imex-n.service
```

---

## 6. Bước 5 (tùy chọn, chưa xác nhận) — Cài AdGuard Home (Chặn Quảng Cáo DoH Port 443 + DoT Port 853)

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
   - **HTTPS port**: `0` (kiểm tra phiên bản hỗ trợ DoH không mã hóa phía upstream; có thể cần bật `allow_unencrypted_doh`) *(vì Nginx đã nhận DoH qua `https://hieploivn.duckdns.org/dns-query` → `127.0.0.1:3080/dns-query`!)*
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

### Cài lệnh cập nhật toàn cục (`xnk` / `xnk.ps` & `hieploi` / `hieploi.ps`) — chạy 1 lần trên VPS

Cài đặt môi trường CLI vào `/usr/local/bin/` (tự cấu hình Git `safe.directory`, tạo thư mục theo dõi commit đã deploy `/var/lib/imex-deploy/` và tách riêng `/opt/hieploi-venv` tránh xung đột `backend/venv` của Windows):

```bash
git -C /opt/imex-n/repo pull --ff-only
bash /opt/imex-n/repo/deploy/install-vps-cli.sh
```

### Cập nhật code về sau (gõ ở bất cứ thư mục nào trên VPS)

Cả hai lệnh so sánh với **commit đã deploy thành công gần nhất** (`/var/lib/imex-deploy/{xnk,hieploi}.rev`, tránh bỏ sót build khi đã `git pull` thủ công hoặc lần build trước lỗi), kiểm tra Health Check kèm header `Host: hieploivn.duckdns.org` (giữ nguyên `AllowedHosts` của ASP.NET Core), và **tuyệt đối không chạm vào Nginx Stream/SNI (`:443 → :8443 / :10000`), X-UI, PostgreSQL, SSL hay `.env`**:

```bash
# Cập nhật IMEX N (XNK) — gõ ngắn `xnk` hoặc `xnk.ps`:
xnk

# Cập nhật Hiệp Lợi HR — gõ ngắn `hieploi` hoặc `hieploi.ps`:
hieploi

# Ép build & restart lại toàn bộ kể cả khi đã ở commit mới nhất:
xnk --force
hieploi --force
```

### Phát hành bản cập nhật APK Android lên VPS (OTA — tự giới hạn tối đa 3 file APK)

- Thư mục lưu trên VPS: **`/opt/imex-n/apk`** (tự gắn symlink vào `/opt/imex-n/api/apk`, tự động xóa bản cũ nếu vượt quá **3 file `.apk`**).
- Từ máy Windows (`D:\CODE\XNK`), chạy 1 lệnh duy nhất để tự tăng version, build Release APK và đẩy lên VPS:
  ```powershell
  .\deploy\publish-apk.ps1 -Notes "Mô tả thay đổi bản mới"
  ```
- Mở ứng dụng **IMEX N** trên điện thoại → app tự kiểm tra `/api/app/android/latest` → hiển thị thông báo bản mới → nhấn **Tải & Cập nhật ngay** để cài trực tiếp trên điện thoại.
- Cài lần đầu cho máy mới từ trình duyệt điện thoại: `https://hieploivn.duckdns.org/api/app/android/download/latest`

### Checklist xác minh sau deploy
```bash
# 1. Xác nhận DB (5432), XNK (5100), HiepLoi (8000), Xray (10000), AdGuard (3080) CHỈ nghe 127.0.0.1:
ss -tulpn | grep -E '5432|5100|8000|10000|3080|52455|2096|8443|443|444|853'

# 2. Kiểm tra tường lửa UFW (chỉ 22, 80, 443, 444, 853):
ufw status

# 3. Kiểm tra cả 2 Web + Swagger bị tắt + DoH:
curl -I https://hieploivn.duckdns.org
curl -I https://hieploivn.duckdns.org:444
curl -o /dev/null -s -w "XNK Swagger (kiem tra status va content): %{http_code}\n" https://hieploivn.duckdns.org/swagger/index.html

# 4. Kiểm tra 2 Database tách biệt trên cùng PostgreSQL 16:
sudo -u postgres psql -c "\l"

# 5. Kiểm tra dung lượng ổ đĩa 25 GiB & RAM:
df -h / && free -h
```

> **Đừng quên sau khi vào lần đầu**:
> - Vào `https://hieploivn.duckdns.org` → đổi mật khẩu `admin` → mở **QUẢN TRỊ ADMIN → Lịch Backup & Mã PIN** đặt Mã PIN 6–8 số & bật lịch backup tự động (sẽ tự dùng `pg_dump` native trên `127.0.0.1:5432`!).
> - Kiểm tra mục **IP Public Admin** trong Trung tâm Quản trị đã hiển thị đúng IP Public thật của bạn khi truy cập từ bên ngoài.


---

## 8. Tối ưu ổ đĩa VPS 25 GiB: thu hồi 6 GiB từ SWAP

**Đã thực hiện thành công trên VPS này. Không chạy lại các lệnh chuyển đổi.** Trước: sda2 swap 8 GiB, sda3 LVM 17 GiB. Sau: sda2 + sda3 cùng vg0, LV 24.99 GiB, swapfile 2 GiB, `df` còn 18 GiB tại thời điểm chuyển đổi. Đây không phải tăng dung lượng vật lý.

Trên VPS khác phải kiểm tra lại tên phân vùng, snapshot và backup ngoài VPS trước. Tuyệt đối không chạy pvcreate lên phân vùng chứa dữ liệu.

```bash
lsblk; pvs; vgs; lvs; free -h; swapon --show
cat /etc/fstab
fdisk -l /dev/sda
```

Chỉ với đúng sơ đồ cũ và RAM khả dụng đủ để swapoff:

```bash
(
set -e
test ! -e /swapfile
fallocate -l 2G /swapfile
chmod 600 /swapfile
mkswap /swapfile
swapon /swapfile
swapoff /dev/sda2
swapon --show
cp -a /etc/fstab /etc/fstab.bak
sed -i '\|c674e71b-ec09-4f1c-a8e9-c0420d6798e7|d' /etc/fstab
printf '/swapfile none swap sw 0 0\n' >> /etc/fstab
systemctl daemon-reload
findmnt --verify
)
```

Xác nhận chỉ còn swapfile. Sau snapshot và xác nhận sda2 đúng là swap cũ:

```bash
(
set -e
if swapon --noheadings --show=NAME | grep -Fxq /dev/sda2; then exit 1; fi
vgcfgbackup vg0
pvcreate /dev/sda2
vgextend vg0 /dev/sda2
lvextend -r -l +100%FREE /dev/vg0/lv-0
)
df -h /; swapon --show; pvs; lvs; findmnt --verify
```

Không thể hoàn tác đơn giản bằng cách xóa sda2 sau khi LV đã mở rộng. Cần snapshot để phục hồi nếu lỗi. Chưa kiểm chứng reboot trong log đã gửi.

## 9. Xử lý CPU 100% trên VPS 1 core

```bash
ps -eo pid,comm,%cpu,%mem --sort=-%cpu | head -15
top -b -n 2 -d 2 | tail -25
free -h
```

Trường hợp đã gặp: `unattended-upgr` 94.2%, X-UI 2.4%, Xray 1%. Không phải lỗi VPN. Xem `tail -30 /var/log/unattended-upgrades/unattended-upgrades.log`. Có thể giảm ưu tiên bằng `renice -n 19 -p PID` (thay PID thực tế), hoặc đặt quota tạm cho `apt-daily-upgrade.service` nếu đúng service đang chạy. Không kill apt/dpkg, không tắt cập nhật bảo mật.

## 10. Khắc phục 401 Unauthorized / reset admin hai hệ thống

API trả 401 không có nghĩa domain hỏng. Kiểm tra Response trong DevTools và log backend. VPS này không dùng Docker: `imex-n.service`, `hieploi.service` và PostgreSQL native.

```bash
systemctl is-active imex-n hieploi postgresql@16-main
sudo -u postgres psql -P pager=off -c '\l'
sudo -u postgres psql -d xnk_db -P pager=off -c 'SELECT "Username","IsActive","IsDeleted",LEFT("PasswordHash",7) FROM "Users";'
sudo -u postgres psql -d hieploi_hr -P pager=off -c "SELECT id,username,is_active,login_attempts,locked_until,LEFT(password_hash,7) FROM app_users WHERE username='admin';"
```

IMEX N dùng BCrypt; tài khoản admin có hash `$2a$11$`, code dùng cost 12. HR dùng `$2b$12$`. Không đọc được mật khẩu gốc từ hash. Dùng mật khẩu mới mạnh và riêng biệt cho từng hệ thống; không lưu mật khẩu mặc định trong tài liệu. Trước khi reset, sao lưu bảng vào root (file chứa hash nhạy cảm).

### 10.1. IMEX N — PostgreSQL pgcrypto

```bash
umask 077
sudo -u postgres pg_dump -d xnk_db -t 'public."Users"' > /root/xnk_users_backup_$(date +%s).sql
sudo -u postgres psql -d xnk_db -v ON_ERROR_STOP=1
```

Trong psql (thay mật khẩu mẫu bằng mật khẩu mới mạnh; chú ý lịch sử psql và log SQL có thể ghi lại mật khẩu):

```sql
BEGIN;
CREATE EXTENSION IF NOT EXISTS pgcrypto;
UPDATE "Users" SET "PasswordHash"=crypt('REPLACE_WITH_NEW_PASSWORD',gen_salt('bf',12)),
 "UpdatedAt"=NOW(), "RefreshToken"=NULL, "RefreshTokenExpiryTime"=NULL,
 "TokenVersion"="TokenVersion"+1 WHERE "Username"='admin';
COMMIT;
```

Kỳ vọng UPDATE 1. Thoát `\q`, test login. Cách pgcrypto đã giúp người dùng đăng nhập IMEX N; restart `systemctl restart imex-n` nếu cần. Không sửa các bảng nghiệp vụ.

### 10.2. HR — giữ đúng BCrypt Python

```bash
umask 077
sudo -u postgres pg_dump -d hieploi_hr -t public.app_users > /root/hr_users_backup_$(date +%s).sql
/opt/hieploi/backend/venv/bin/python -c 'import bcrypt; print(bcrypt.__version__)'
```

Nếu import thành công, tạo hash bằng venv của HR, nhập mật khẩu ẩn, rồi cập nhật đúng ID 1. Không truyền mật khẩu thô qua tham số shell.

```bash
HASH=$(/opt/hieploi/backend/venv/bin/python -c 'import bcrypt,getpass; print(bcrypt.hashpw(getpass.getpass("New HR password: ").encode(),bcrypt.gensalt(rounds=12)).decode())')
if [ ${#HASH} -eq 60 ]; then
sudo -u postgres psql -d hieploi_hr -v ON_ERROR_STOP=1 -v hash="$HASH" <<'SQL'
BEGIN;
UPDATE public.app_users SET password_hash=:'hash', login_attempts=0,
 locked_until=NULL,updated_at=NOW() WHERE id=1 AND username='admin';
COMMIT;
SQL
fi
unset HASH
```

Test đăng nhập `https://hieploivn.duckdns.org:444/login`. Kiểm tra session cũ và thu hồi qua chức năng quản trị nếu cần. Kết quả reset HR chưa được xác nhận bằng log đăng nhập. Không tự ý xóa toàn bộ session của người dùng.

## 11. Vận hành sau khi chuyển port 443

- Không chạy lại `certbot --nginx` hay script deploy ghi đè Nginx một cách mù quáng: có thể đưa HTTPS HTTP server về port 443, gây xung đột Stream. Kiểm tra diff trước và sau update.
- Kiểm tra `certbot renew --dry-run`; ưu tiên duy trì HTTP-01 webroot port 80 phù hợp cấu hình thực tế hoặc DNS-01. Certbot và chứng chỉ X-UI trong `/root/cert` là hai bộ riêng nếu chưa đồng bộ.
- Giữ IP thật: Nginx HTTP chỉ tin PROXY header từ 127.0.0.1; backend chỉ tin forwarded headers từ proxy đáng tin. Kiểm tra IP trong audit log từ mạng ngoài.
- Swagger HTTP 200 có thể là SPA fallback. Kiểm tra Content-Type/body và thử trực tiếp backend với Host đúng; không suy ra Swagger đang bật/tắt chỉ từ status.
- Firewall: kiểm tra `ufw status verbose`; giữ SSH trước khi thay đổi. Không mở 5432, 5100, 8000, 8443, 10000. Panel/Sub cần chính sách riêng theo nhu cầu. Không mở DNS 53 ra Internet.
- AdGuard chưa xác nhận đã cài; DoH/DoT công khai vẫn có thể bị lạm dụng dù không mở port 53. Dùng access control/client ID hoặc giới hạn phù hợp; kiểm thử DNS thực tế trước khi công bố.
- Định kỳ backup database, cấu hình Nginx, X-UI, chứng chỉ và dữ liệu app ra ngoài VPS; không lưu bí mật trong Git. Giữ quyền đọc hạn chế và kiểm tra restore thử.
