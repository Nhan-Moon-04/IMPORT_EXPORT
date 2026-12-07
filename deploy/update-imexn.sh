#!/usr/bin/env bash
# ==============================================================================
# IMEX N Enterprise — 1-Command Update From GitHub on Ubuntu 24.04 VPS
# Usage: sudo bash /opt/imex-n/repo/deploy/update-imexn.sh
# ==============================================================================
set -euo pipefail

APP_DIR="/opt/imex-n"
REPO_DIR="$APP_DIR/repo"
API_DIR="$APP_DIR/api"
FE_DIR="$APP_DIR/frontend"
if [[ -z "${XNK_DOMAIN:-}" && -r "$APP_DIR/.env" ]]; then
  ENV_HOST="$(awk -F= '/^AllowedHosts=/ {gsub(/["'\'' \r]/, "", $2); split($2, a, /[,;]/); print a[1]; exit}' "$APP_DIR/.env" || true)"
  if [[ -n "$ENV_HOST" && "$ENV_HOST" != "*" ]]; then
    XNK_DOMAIN="$ENV_HOST"
  fi
fi
DOMAIN="${XNK_DOMAIN:-hieploivn.duckdns.org}"

echo "=== [1/4] Pull code moi nhat tu GitHub ==="
git -C "$REPO_DIR" fetch --all --prune
git -C "$REPO_DIR" pull --ff-only

echo "=== [2/4] Build Release .NET 8 (zero debug symbols) ==="
dotnet publish "$REPO_DIR/backend/XNK.API/XNK.API.csproj" \
  -c Release \
  -o "$API_DIR" \
  /p:DebugType=None /p:DebugSymbols=false

rm -f "$API_DIR/appsettings.Development.json" "$API_DIR"/*.pdb
rm -rf "$API_DIR/uploads" "$API_DIR/backups" "$API_DIR/apk"
mkdir -p "$APP_DIR/apk"
chown imexn:imexn "$APP_DIR/apk"
chmod 750 "$APP_DIR/apk"
ln -sfn "$APP_DIR/uploads" "$API_DIR/uploads"
ln -sfn "$APP_DIR/backups" "$API_DIR/backups"
ln -sfn "$APP_DIR/apk" "$API_DIR/apk"

echo "=== [3/4] Dong bo Frontend & don build tam ==="
rm -rf "$FE_DIR"/*
cp -a "$REPO_DIR/frontend/." "$FE_DIR/"
chown -R imexn:imexn "$API_DIR"
chown -R www-data:www-data "$FE_DIR"

rm -rf "$REPO_DIR/backend/XNK.API/bin" "$REPO_DIR/backend/XNK.API/obj" \
       "$REPO_DIR/backend/XNK.Core/bin" "$REPO_DIR/backend/XNK.Core/obj" \
       "$REPO_DIR/backend/XNK.Infrastructure/bin" "$REPO_DIR/backend/XNK.Infrastructure/obj"

echo "=== [4/4] Khoi dong lai imex-n.service & kiem tra ==="
systemctl restart imex-n.service
sleep 2
systemctl is-active --quiet imex-n.service && echo "[OK] imex-n.service dang chay on dinh!"
curl -fsS --max-time 5 -H "Host: ${DOMAIN}" http://127.0.0.1:5100/api/admin/public/branding >/dev/null && echo "[OK] Backend API phan hoi 200 OK (Host: ${DOMAIN})!"
df -h /
