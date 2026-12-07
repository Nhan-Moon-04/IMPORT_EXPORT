#!/usr/bin/env bash
# ==============================================================================
# install-vps-cli.sh — Cai dat moi truong lenh toan cuc xnk.ps & hieploi.ps
# Sau khi chay 1 lan, ban co the go `xnk.ps` hoac `hieploi.ps` o BAT CU DAU tren VPS!
# Usage:
#   sudo bash /opt/imex-n/repo/deploy/install-vps-cli.sh
# ==============================================================================
set -euo pipefail

if [[ "$(id -u)" -ne 0 ]]; then
  echo "[ERROR] Vui long chay bang quyen root (sudo bash ...)."
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=== [1/3] Cau hinh Git safe.directory ==="
for repo in /opt/imex-n/repo /opt/hieploi; do
  if [[ -d "$repo/.git" ]]; then
    if ! git config --global --get-all safe.directory 2>/dev/null | grep -Fxq "$repo"; then
      git config --global --add safe.directory "$repo"
      echo "[OK] Added safe.directory: $repo"
    fi
  fi
done

echo "=== [2/3] Cai dat lenh toan cuc vao /usr/local/bin ==="
for cmd in xnk.ps hieploi.ps; do
  SRC="$SCRIPT_DIR/$cmd"
  DST="/usr/local/bin/$cmd"
  if [[ ! -f "$SRC" ]]; then
    echo "[ERROR] Khong tim thay file nguon: $SRC"
    exit 1
  fi
  tr -d '\r' < "$SRC" > "${DST}.tmp"
  chmod 755 "${DST}.tmp"
  chown root:root "${DST}.tmp"
  mv -f "${DST}.tmp" "$DST"
  echo "[OK] Installed: $DST"
done

echo "=== [3/3] Kiem tra PATH & moi truong Python venv Hiep Loi ==="
command -v xnk.ps
command -v hieploi.ps

if [[ -d "/opt/hieploi/.git" && ! -x "/opt/hieploi-venv/bin/uvicorn" ]]; then
  echo "[INFO] Dang tach rieng Python venv Hiep Loi sang /opt/hieploi-venv de tranh xung dot git pull..."
  python3 -m venv /opt/hieploi-venv
  /opt/hieploi-venv/bin/pip install --no-cache-dir --upgrade pip
  /opt/hieploi-venv/bin/pip install --no-cache-dir -r /opt/hieploi/backend/requirements.txt xlrd
  chown -R hieploi:hieploi /opt/hieploi-venv
  if [[ -f /etc/systemd/system/hieploi.service ]] && grep -Fq "/opt/hieploi/backend/venv" /etc/systemd/system/hieploi.service; then
    sed -i 's|/opt/hieploi/backend/venv|/opt/hieploi-venv|g' /etc/systemd/system/hieploi.service
    systemctl daemon-reload
    systemctl restart hieploi.service
    sleep 2
    systemctl is-active --quiet hieploi.service && echo "[OK] hieploi.service da chuyen sang /opt/hieploi-venv va dang chay!"
  fi
fi

echo ""
echo "======================================================================"
echo " HOAN TAT! Tu gio o bat cu thu muc nao tren VPS, ban chi can go:"
echo "   xnk.ps              (tu pull + cap nhat IMEX N)"
echo "   xnk.ps --force      (ep build & restart lai toan bo IMEX N)"
echo "   hieploi.ps          (tu pull + cap nhat Hiep Loi HR)"
echo "   hieploi.ps --force  (ep build & restart lai toan bo Hiep Loi HR)"
echo "======================================================================"
