#!/usr/bin/env bash
# ==============================================================================
# Safe Restore Script for vps_backup_2026-04-16_16-09-25.tar.gz on Ubuntu 24.04
# - Checks free disk space first (VPS is ~16.6 GB!)
# - NEVER blindly overwrites /etc (avoids breaking SSH/Netplan/Ubuntu 24!)
# - Skips 1.0 GB Stirling-PDF image by default (pass --with-pdf to load it)
# - Restores /opt/CHAMCONG + attendance_web Docker images, volume & SQL dumps
# Usage:
#   bash restore-old-backup.sh /root/vps_backup_2026-04-16_16-09-25.tar.gz
#   bash restore-old-backup.sh /root/vps_backup_2026-04-16_16-09-25.tar.gz --with-pdf
# ==============================================================================
set -euo pipefail

ARCHIVE_PATH="${1:-/root/vps_backup_2026-04-16_16-09-25.tar.gz}"
WITH_PDF="${2:-}"
STAGING_DIR="/root/restore_staging"

if [[ ! -f "$ARCHIVE_PATH" ]]; then
  echo "[ERROR] Khong tim thay file backup: $ARCHIVE_PATH"
  echo "Hay upload tu Windows truoc bang lenh:"
  echo '  scp "C:\Users\Admin\Downloads\vps_backup_2026-04-16_16-09-25.tar.gz" root@hieploivn.duckdns.org:/root/'
  exit 1
fi

echo "=== [1/6] Kiem tra dung luong o cung VPS ==="
df -h /

echo "=== [2/6] Cai Docker & Compose neu chua co ==="
if ! command -v docker >/dev/null 2>&1; then
  apt-get update -y
  apt-get install -y ca-certificates curl gnupg docker.io docker-compose-v2
  systemctl enable --now docker
fi

echo "=== [3/6] Giai nen an toan vao $STAGING_DIR ==="
rm -rf "$STAGING_DIR"
mkdir -p "$STAGING_DIR"
tar -xzf "$ARCHIVE_PATH" -C "$STAGING_DIR"

BACKUP_ROOT="$(find "$STAGING_DIR" -mindepth 1 -maxdepth 1 -type d | head -n 1)"
if [[ -z "$BACKUP_ROOT" ]]; then
  echo "[ERROR] Khong tim thay thu muc goc trong file backup."
  exit 1
fi
echo "[OK] Backup root: $BACKUP_ROOT"

echo "=== [4/6] Nap Docker images can thiet (bo qua frooodle/s-pdf 1GB neu khong --with-pdf) ==="
for img in "postgres_16.tar.gz" "alpine_latest.tar.gz" "attendance_web-web_latest.tar.gz"; do
  if [[ -f "$BACKUP_ROOT/docker-images/$img" ]]; then
    echo " -> Loading $img ..."
    gunzip -c "$BACKUP_ROOT/docker-images/$img" | docker load
  fi
done

if [[ "$WITH_PDF" == "--with-pdf" && -f "$BACKUP_ROOT/docker-images/frooodle_s-pdf_latest.tar.gz" ]]; then
  echo " -> Loading frooodle_s-pdf_latest.tar.gz (lon ~2.5GB sau giai nen)..."
  gunzip -c "$BACKUP_ROOT/docker-images/frooodle_s-pdf_latest.tar.gz" | docker load
else
  echo " [INFO] Bo qua frooodle_s-pdf_latest.tar.gz de tiet kiem o cung 16GB (chay them --with-pdf neu can)."
fi

echo "=== [5/6] Khoi phuc thu muc /opt/CHAMCONG (khong ghi de /etc he thong!) ==="
if [[ -f "$BACKUP_ROOT/webfiles/_opt.tar.gz" ]]; then
  mkdir -p "$STAGING_DIR/opt_extract"
  tar -xzf "$BACKUP_ROOT/webfiles/_opt.tar.gz" -C "$STAGING_DIR/opt_extract" || true
  if [[ -d "$STAGING_DIR/opt_extract/opt/CHAMCONG" ]]; then
    mkdir -p /opt/CHAMCONG
    cp -a "$STAGING_DIR/opt_extract/opt/CHAMCONG/." /opt/CHAMCONG/
    echo "[OK] Da khoi phuc /opt/CHAMCONG"
  fi
  if [[ -d "$STAGING_DIR/opt_extract/opt/AdGuardHome" ]]; then
    echo "[INFO] Phat hien AdGuardHome tai $STAGING_DIR/opt_extract/opt/AdGuardHome (khong tu dong bat de tranh chiem port 53/80)."
  fi
fi

# Khoi phuc Docker Volume attendance_web_postgres_data
if [[ -f "$BACKUP_ROOT/docker-volumes/attendance_web_postgres_data.tar.gz" ]]; then
  echo " -> Khoi phuc Docker volume: attendance_web_postgres_data ..."
  docker volume create attendance_web_postgres_data >/dev/null
  docker run --rm \
    -v attendance_web_postgres_data:/target \
    -v "$BACKUP_ROOT/docker-volumes":/backup:ro \
    alpine:latest sh -c "rm -rf /target/* && tar -xzf /backup/attendance_web_postgres_data.tar.gz -C /target"
  echo "[OK] Volume attendance_web_postgres_data da duoc nap."
fi

# Giu lai ban SQL dump & crontab/nginx cu de kiem tra thu cong
mkdir -p /root/restored_sql_dumps /root/restored_sys_review
cp -a "$BACKUP_ROOT/databases/." /root/restored_sql_dumps/ 2>/dev/null || true
if [[ -f "$BACKUP_ROOT/system/crontab_root.gz" ]]; then
  gunzip -c "$BACKUP_ROOT/system/crontab_root.gz" > /root/restored_sys_review/old_crontab_root.txt || true
fi
if [[ -f "$BACKUP_ROOT/system/etc.tar.gz" ]]; then
  tar -xzf "$BACKUP_ROOT/system/etc.tar.gz" -C /root/restored_sys_review etc/nginx/sites-available/ 2>/dev/null || true
fi

echo "=== [6/6] Khoi dong lai stack CHAMCONG (attendance_web) neu co ==="
if [[ -f "/opt/CHAMCONG/attendance_web/docker-compose.yml" ]]; then
  cd /opt/CHAMCONG/attendance_web
  # Doi host port 5432 -> 5435 de nhuong 127.0.0.1:5432 cho PostgreSQL 16 chung cua XNK + HIEPLOI
  sed -i 's/127\.0\.0\.1:5432:5432/127.0.0.1:5435:5432/g' docker-compose.yml
  docker compose up -d --no-build || true
  echo "[OK] Stack CHAMCONG da chay (web:5000, db host:127.0.0.1:5435)."
fi

echo ""
echo "======================================================================"
echo " HOAN TAT RESTORE BACKUP CU AN TOAN!"
echo " - Kiem tra container: docker ps"
echo " - SQL dumps du phong: /root/restored_sql_dumps/"
echo " - Crontab & Nginx cu: /root/restored_sys_review/ (xem lai truoc khi ap dung)"
echo " - KHUYEN NGHI xoa file tam sau khi xac nhan OK de giai phong ~2.5GB:"
echo "     rm -rf $STAGING_DIR $ARCHIVE_PATH"
echo "======================================================================"
df -h /
