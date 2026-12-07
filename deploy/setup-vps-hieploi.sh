#!/usr/bin/env bash
# ==============================================================================
# Hiep Loi HR System — Ubuntu 24.04 VPS Setup (Port 444 HTTPS + Shared PostgreSQL 16)
# Repo:   https://github.com/Nhan-Moon-04/HIEPLOI
# Prereq: Run setup-vps-imexn.sh + certbot --nginx -d hieploivn.duckdns.org FIRST!
# Usage:
#   sudo bash setup-vps-hieploi.sh [domain] [git_repo_url]
# ==============================================================================
set -euo pipefail

DOMAIN="${1:-hieploivn.duckdns.org}"
REPO_URL="${2:-https://github.com/Nhan-Moon-04/HIEPLOI.git}"
APP_DIR="/opt/hieploi"
ENV_FILE="$APP_DIR/.env"

if [[ "$(id -u)" -ne 0 ]]; then
  echo "[ERROR] Vui long chay bang quyen root."
  exit 1
fi

if [[ ! -f "/etc/letsencrypt/live/${DOMAIN}/fullchain.pem" ]]; then
  echo "[ERROR] Chua thay chung chi SSL cho ${DOMAIN}."
  echo "Hay chay: certbot --nginx -d ${DOMAIN} --redirect truoc roi chay lai script nay!"
  exit 1
fi

echo "=== [1/7] Cai Python 3.12 venv & Node.js 20.x ==="
export DEBIAN_FRONTEND=noninteractive
apt-get update -y
apt-get install -y python3 python3-pip python3-venv python3-dev build-essential curl git

if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
  apt-get install -y nodejs
fi
node -v

echo "=== [2/7] Tao user he thong hieploi & Clone/Pull repo HIEPLOI ==="
if ! id -u hieploi >/dev/null 2>&1; then
  useradd --system --no-create-home --shell /usr/sbin/nologin hieploi
fi

if [[ -d "$APP_DIR/.git" ]]; then
  git -C "$APP_DIR" fetch --all --prune
  git -C "$APP_DIR" pull --ff-only
else
  git clone "$REPO_URL" "$APP_DIR"
fi

echo "=== [3/7] Tao DB hieploi_hr & user hieploi tren PostgreSQL 16 chung ==="
if [[ ! -f "$ENV_FILE" ]]; then
  HL_DB_PASS="$(openssl rand -hex 24)"
  HL_SECRET="$(python3 -c 'import secrets; print(secrets.token_hex(32))')"

  sudo -u postgres psql -v ON_ERROR_STOP=1 <<SQL
DO \$\$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_catalog.pg_roles WHERE rolname = 'hieploi') THEN
    CREATE ROLE hieploi LOGIN PASSWORD '${HL_DB_PASS}';
  ELSE
    ALTER ROLE hieploi WITH PASSWORD '${HL_DB_PASS}';
  END IF;
END
\$\$;
SQL
  if ! sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='hieploi_hr'" | grep -q 1; then
    sudo -u postgres createdb -O hieploi hieploi_hr
  fi
  sudo -u postgres psql -c "REVOKE ALL ON DATABASE hieploi_hr FROM PUBLIC; GRANT ALL PRIVILEGES ON DATABASE hieploi_hr TO hieploi;"

  cat > "$ENV_FILE" <<EOF
# Hiep Loi HR Production Secrets (chmod 640 — KHONG commit!)
DATABASE_URL=postgresql+asyncpg://hieploi:${HL_DB_PASS}@127.0.0.1:5432/hieploi_hr
DATABASE_URL_SYNC=postgresql://hieploi:${HL_DB_PASS}@127.0.0.1:5432/hieploi_hr
SECRET_KEY=${HL_SECRET}
DEBUG=false
FRONTEND_URL=https://${DOMAIN}:444

# Dien SMTP Gmail App Password cua ban neu dung tinh nang gui mail:
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=
SMTP_PASSWORD=
EMAIL_FROM_NAME="Hiep Loi HR"
EOF
  chown root:hieploi "$ENV_FILE"
  chmod 640 "$ENV_FILE"
  echo "[OK] Da tao DB hieploi_hr + file $ENV_FILE (nho dien SMTP neu can gui mail)."
else
  # Sua loi neu .env cu co EMAIL_FROM_NAME khong boc ngoac kep
  sed -i 's/^EMAIL_FROM_NAME=Hiep Loi HR$/EMAIL_FROM_NAME="Hiep Loi HR"/' "$ENV_FILE"
  echo "[OK] Giu nguyen file $ENV_FILE hien co."
fi

echo "=== [4/7] Cai Python venv Linux & thu vien FastAPI ==="
cd "$APP_DIR/backend"
# Xoa venv cu neu bi commit tu Windows (khong co venv/bin/pip)
if [[ ! -x "venv/bin/pip" ]]; then
  rm -rf venv
  python3 -m venv venv
fi
./venv/bin/pip install --upgrade pip
./venv/bin/pip install -r requirements.txt
./venv/bin/pip install xlrd

echo "=== [5/7] Build Frontend React/Vite ==="
cd "$APP_DIR/frontend"
npm install
NODE_OPTIONS=--max-old-space-size=1024 npm run build
# Don cache npm de tiet kiem o cung 16GB
npm cache clean --force || true

chown -R hieploi:hieploi "$APP_DIR"
chown -R www-data:www-data "$APP_DIR/frontend/dist"

echo "=== [5b/7] Khoi tao bang du lieu PostgreSQL (Base.metadata.create_all) ==="
sudo -u hieploi bash -c 'cd /opt/hieploi/backend && set -a && source /opt/hieploi/.env && set +a && ./venv/bin/python -c "import asyncio; from app.database import engine, Base; import app.models; async def init():
    async with engine.begin() as c: await c.run_sync(Base.metadata.create_all)
asyncio.run(init())"'

echo "=== [6/7] Cai systemd service hieploi.service (127.0.0.1:8000) ==="
cat > /etc/systemd/system/hieploi.service <<EOF
[Unit]
Description=Hiep Loi HR FastAPI Backend
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
Type=simple
User=hieploi
Group=hieploi
WorkingDirectory=/opt/hieploi/backend
EnvironmentFile=/opt/hieploi/.env
Environment="PATH=/opt/hieploi/backend/venv/bin"
ExecStart=/opt/hieploi/backend/venv/bin/uvicorn app.main:app --host 127.0.0.1 --port 8000 --workers 1
Restart=always
RestartSec=5
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable hieploi.service
systemctl restart hieploi.service

echo "=== [7/7] Bat Nginx HTTPS Port 444 cho Hiep Loi HR ==="
sed "s/hieploivn\.duckdns\.org/${DOMAIN}/g" /opt/imex-n/repo/deploy/nginx-hieploi-444.conf > /etc/nginx/sites-available/hieploi-444
ln -sfn /etc/nginx/sites-available/hieploi-444 /etc/nginx/sites-enabled/hieploi-444
nginx -t
if ! systemctl restart nginx; then
  echo "[WARN] Nginx chua khoi dong duoc (kha nang cao Xray/3x-ui dang giu port 443!)."
  echo "Chay lenh sau de kiem tra ai dang giu port 443:"
  ss -tulpn | grep -E ':80|:443|:444' || true
  echo "Hay doi Inbound port 443 trong 3x-ui sang 127.0.0.1:10000 (WS) roi chay: systemctl restart nginx"
fi

sleep 2
systemctl is-active --quiet hieploi.service && echo "[OK] hieploi.service dang chay!"
echo ""
echo "======================================================================"
echo " HIEP LOI HR DA SAN SANG TAI: https://${DOMAIN}:444"
echo " Neu day la DB moi tinh (khong restore dump cu), chay 1 lan lenh seed:"
echo "   sudo -u hieploi bash -c 'cd /opt/hieploi/backend && set -a && source /opt/hieploi/.env && set +a && ./venv/bin/python -c \"import asyncio; from app.services.seed import seed_database; asyncio.run(seed_database())\"'"
echo "======================================================================"
df -h /
