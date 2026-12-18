#!/usr/bin/env bash
# ==============================================================================
# Installer for VPS 4-Tier Multi-Project Backup & Storage Sync
# Installs:
#   - /usr/local/bin/vps-backup
#   - /etc/vps-storage-sync.env (only if not already present)
#   - /etc/systemd/system/vps-backup.service & vps-backup.timer (02:30 daily)
# Does NOT modify Nginx, SSL, X-UI, PostgreSQL, or application .env files.
# ==============================================================================
set -euo pipefail

if [[ "${EUID}" -ne 0 ]]; then
  echo "[ERROR] Hay chay script nay bang quyen root (sudo bash deploy/install-vps-storage.sh)" >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SRC_SCRIPT="${SCRIPT_DIR}/vps-storage-sync.sh"

if [[ ! -f "${SRC_SCRIPT}" ]]; then
  echo "[ERROR] Khong tim thay ${SRC_SCRIPT}" >&2
  exit 1
fi

# 1. Install global command /usr/local/bin/vps-backup
install -m 0755 "${SRC_SCRIPT}" /usr/local/bin/vps-backup
sed -i 's/\r$//' /usr/local/bin/vps-backup
bash -n /usr/local/bin/vps-backup
echo "[OK] Da cai lenh toan cuc: /usr/local/bin/vps-backup"

# 2. Create /etc/vps-storage-sync.env if missing (auto-detect first R2/OCI bucket if possible)
CONF_FILE="/etc/vps-storage-sync.env"
if [[ ! -f "${CONF_FILE}" ]]; then
  AUTO_R2_BUCKET="$(rclone lsd r2: 2>/dev/null | awk '{print $NF}' | head -n 1 || true)"
  AUTO_OCI_BUCKET="$(rclone lsd oci: 2>/dev/null | awk '{print $NF}' | head -n 1 || true)"

  cat > "${CONF_FILE}" <<EOF
# Cau hinh 4-Tier VPS Storage & Backup (/usr/local/bin/vps-backup)
# Chinh sua ten bucket neu ban co nhieu bucket tren R2 hoac OCI.

SCHOOL_CRYPT_REMOTE="school-crypt"
MEGA_CRYPT_REMOTE="mega-crypt"
OCI_REMOTE="oci"
OCI_BUCKET="${AUTO_OCI_BUCKET}"
R2_REMOTE="r2"
R2_BUCKET="${AUTO_R2_BUCKET}"

PROJECTS_ROOT="/opt"

# So ngay giu ban sao luu (tu dong don ban cu)
SCHOOL_DB_DAYS=30
SCHOOL_PROJECT_DAYS=14
SCHOOL_SYS_DAYS=30
OCI_KEEP_DAYS=7
MEGA_KEEP_DAYS=14
EOF
  chmod 0600 "${CONF_FILE}"
  echo "[OK] Da tao ${CONF_FILE} (R2_BUCKET='${AUTO_R2_BUCKET}', OCI_BUCKET='${AUTO_OCI_BUCKET}')"
else
  echo "[INFO] Giu nguyen cau hinh san co: ${CONF_FILE}"
fi

# 3. Install systemd service + daily timer (02:30 Asia/Ho_Chi_Minh)
cat > /etc/systemd/system/vps-backup.service <<'EOF'
[Unit]
Description=VPS 4-Tier Multi-Project Backup & Cloud Sync (Google Drive Crypt + MEGA Crypt + OCI + R2 Mirror)
After=network-online.target postgresql.service
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/usr/local/bin/vps-backup
Nice=15
IOSchedulingClass=best-effort
IOSchedulingPriority=7
StandardOutput=journal
StandardError=journal
EOF

cat > /etc/systemd/system/vps-backup.timer <<'EOF'
[Unit]
Description=Run VPS 4-Tier Backup daily at 02:30

[Timer]
OnCalendar=*-*-* 02:30:00
RandomizedDelaySec=5m
Persistent=true

[Install]
WantedBy=timers.target
EOF

systemctl daemon-reload
systemctl enable --now vps-backup.timer
echo "[OK] Da bat lich sao luu tu dong hang ngay luc 02:30 (vps-backup.timer)"
echo ""
echo "=== Buoc tiep theo ==="
echo "  1. Kiem tra remote:  vps-backup --status"
echo "  2. Chay thu nhanh:   vps-backup --db-only"
echo "  3. Xem lich chay:    systemctl list-timers vps-backup.timer"
echo "  4. Xem log gan nhat: journalctl -u vps-backup -n 60 --no-pager"
