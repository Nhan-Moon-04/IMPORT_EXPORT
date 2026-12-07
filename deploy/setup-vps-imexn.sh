#!/usr/bin/env bash
# ==============================================================================
# IMEX N Enterprise — Ubuntu 24.04 VPS Setup (Shared Native PostgreSQL 16 Mode)
# - Runs 1 shared PostgreSQL 16 (127.0.0.1:5432, loopback ONLY) for BOTH XNK & HIEPLOI
# - IMEX N API (.NET 8): 127.0.0.1:5100 -> https://hieploivn.duckdns.org (Port 443)
# - Prepares UFW for: 22 (SSH), 80/443 (XNK + 3x-ui WS + AdGuard DoH), 444 (HiepLoi), 853 (AdGuard DoT)
# Usage:
#   sudo bash setup-vps-imexn.sh [domain] [git_repo_url]
# ==============================================================================
set -euo pipefail

DOMAIN="${1:-hieploivn.duckdns.org}"
REPO_URL="${2:-https://github.com/Nhan-Moon-04/IMPORT_EXPORT.git}"
APP_DIR="/opt/imex-n"
REPO_DIR="$APP_DIR/repo"
API_DIR="$APP_DIR/api"
FE_DIR="$APP_DIR/frontend"
ENV_FILE="$APP_DIR/.env"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "[ERROR] Vui long chay bang quyen root."
  exit 1
fi

echo "=== [1/8] Kiem tra o cung & cai dat goi nen Ubuntu 24.04 ==="
df -h /
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y ca-certificates curl gnupg git ufw nginx certbot python3-certbot-nginx postgresql postgresql-contrib openssl

if ! command -v dotnet >/dev/null 2>&1; then
  apt-get install -y dotnet-sdk-8.0
fi
dotnet --info | head -n 5

echo "=== [2/8] Khoa cung PostgreSQL 16 chi lang nghe 127.0.0.1:5432 ==="
systemctl enable --now postgresql
PG_CONF="$(ls /etc/postgresql/*/main/postgresql.conf | head -n 1)"
if [[ -f "$PG_CONF" ]]; then
  sed -i "s/^#\?listen_addresses\s*=.*/listen_addresses = 'localhost'/" "$PG_CONF"
  systemctl restart postgresql
fi

echo "=== [3/8] Cau hinh UFW Firewall (CHI mo 22, 80, 443, 444, 853) ==="
ufw allow 22/tcp comment 'SSH'
ufw allow 80/tcp comment 'HTTP/ACME'
ufw allow 443/tcp comment 'HTTPS XNK + 3x-ui WS + AdGuard DoH'
ufw allow 444/tcp comment 'HTTPS HiepLoi HR'
ufw allow 853/tcp comment 'AdGuard DNS-over-TLS'
ufw --force enable
ufw status numbered

echo "=== [4/8] Tao tai khoan he thong imexn & thu muc $APP_DIR ==="
if ! id -u imexn >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin imexn
fi
mkdir -p "$API_DIR" "$FE_DIR" "$APP_DIR/uploads" "$APP_DIR/backups" "$APP_DIR/apk"

echo "=== [5/8] Clone hoac Pull ma nguon XNK tu GitHub ==="
if [[ -d "$REPO_DIR/.git" ]]; then
  git -C "$REPO_DIR" fetch --all --prune
  git -C "$REPO_DIR" pull --ff-only
else
  git clone "$REPO_URL" "$REPO_DIR"
fi

echo "=== [6/8] Khoi tao DB xnk_db tren PostgreSQL chung & file bi mat $ENV_FILE ==="
if [[ ! -f "$ENV_FILE" ]]; then
  DB_PASS="$(openssl rand -hex 24)"
  JWT_KEY="$(openssl rand -base64 48 | tr -d '\n')"
  ADMIN_SECRET="$(openssl rand -base64 48 | tr -d '\n')"

  sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'xnk_admin') THEN
    CREATE ROLE xnk_admin LOGIN PASSWORD '${DB_PASS}';
  ELSE
    ALTER ROLE xnk_admin WITH PASSWORD '${DB_PASS}';
  END IF;
END
\$\$;
SQL
  if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='xnk_db'" | grep -q 1; then
    sudo -u postgres createdb -O xnk_admin xnk_db
  fi
  sudo -u postgres psql -c "REVOKE ALL ON DATABASE xnk_db FROM PUBLIC; GRANT ALL PRIVILEGES ON DATABASE xnk_db TO xnk_admin;"

  cat > "$ENV_FILE" <<EOF
# IMEX N Production Secrets (chmod 640 — KHONG commit len Git!)
POSTGRES_DB=xnk_db
POSTGRES_USER=xnk_admin
POSTGRES_PASSWORD=${DB_PASS}

ASPNETCORE_ENVIRONMENT=Production
ASPNETCORE_URLS=http://127.0.0.1:5100
ConnectionStrings__DefaultConnection=Host=127.0.0.1;Port=5432;Database=xnk_db;Username=xnk_admin;Password=${DB_PASS}

Jwt__Key=${JWT_KEY}
Jwt__Issuer=XNK_API
Jwt__Audience=XNK_Frontend
Jwt__ExpireHours=168

AdminSecurity__SecretKey=${ADMIN_SECRET}
AdminSecurity__MasterPassphrase=

Cors__AllowedOrigins__0=https://${DOMAIN}
Cors__AllowedOrigins__1=http://${DOMAIN}
AllowedHosts=${DOMAIN}
EOF
  chown root:imexn "$ENV_FILE"
  chmod 640 "$ENV_FILE"
  echo "[OK] Da tao DB xnk_db + user xnk_admin + file bi mat $ENV_FILE"
else
  echo "[OK] Giu nguyen $ENV_FILE va DB xnk_db hien co."
fi

echo "=== [7/8] Build Release .NET 8 (khong debug symbols, xoa appsettings.Development.json) ==="
dotnet publish "$REPO_DIR/backend/XNK.API/XNK.API.csproj" \
  -c Release \
  -o "$API_DIR" \
  /p:DebugType=None /p:DebugSymbols=false

rm -f "$API_DIR/appsettings.Development.json" "$API_DIR"/*.pdb
rm -rf "$API_DIR/uploads" "$API_DIR/backups" "$API_DIR/apk"
ln -sfn "$APP_DIR/uploads" "$API_DIR/uploads"
ln -sfn "$APP_DIR/backups" "$API_DIR/backups"
ln -sfn "$APP_DIR/apk" "$API_DIR/apk"

rm -rf "$FE_DIR"/*
cp -a "$REPO_DIR/frontend/." "$FE_DIR/"

chown -R imexn:imexn "$API_DIR" "$APP_DIR/uploads" "$APP_DIR/backups" "$APP_DIR/apk"
chown -R www-data:www-data "$FE_DIR"
chmod 750 "$APP_DIR/uploads" "$APP_DIR/backups" "$APP_DIR/apk"

# Don file build tam de tiet kiem o cung 16GB
rm -rf "$REPO_DIR/backend/XNK.API/bin" "$REPO_DIR/backend/XNK.API/obj" \
       "$REPO_DIR/backend/XNK.Core/bin" "$REPO_DIR/backend/XNK.Core/obj" \
       "$REPO_DIR/backend/XNK.Infrastructure/bin" "$REPO_DIR/backend/XNK.Infrastructure/obj"

echo "=== [8/8] Cai systemd service & Nginx Gateway (Port 80/443) ==="
cp "$REPO_DIR/deploy/imex-n.service" /etc/systemd/system/imex-n.service
sed -i 's/docker\.service/postgresql.service/g' /etc/systemd/system/imex-n.service
systemctl daemon-reload
systemctl enable imex-n.service
systemctl restart imex-n.service

sed "s/hieploivn\.duckdns\.org/${DOMAIN}/g" "$REPO_DIR/deploy/nginx-imexn.conf" > /etc/nginx/sites-available/imex-n
ln -sfn /etc/nginx/sites-available/imex-n /etc/nginx/sites-enabled/imex-n
rm -f /etc/nginx/sites-enabled/default
nginx -t
systemctl enable --now nginx
systemctl reload nginx

sleep 2
systemctl is-active --quiet imex-n.service && echo "[OK] imex-n.service dang chay!"

echo ""
echo "======================================================================"
echo " IMEX N DA SAN SANG!"
echo " Buoc tiep theo (BAT BUOC truoc khi bat Hiep Loi port 444):"
echo "   certbot --nginx -d ${DOMAIN} --redirect"
echo " Sau do chay tiep script cai Hiep Loi HR (port 444):"
echo "   bash /opt/imex-n/repo/deploy/setup-vps-hieploi.sh ${DOMAIN}"
echo "======================================================================"
df -h /
