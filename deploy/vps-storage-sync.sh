#!/usr/bin/env bash
# ==============================================================================
# VPS 4-Tier Multi-Project Backup & Storage Sync
# Targets:
#   - Tier 1 (HOT)          : Cloudflare R2 (r2:) â€” stays clean for live app docs (<9GB)
#   - Tier 2 (LOCAL)        : Oracle VPS SSD (/opt/*)
#   - Tier 3 (WARM DR)      : Oracle Object Storage (oci: / oci-native:) â€” 7d DB + System DR + R2 mirror
#   - Tier 4A (OFF-SITE E2E): MEGA Encrypted (mega-crypt:) â€” 14d ALL DBs + System DR Kit
#   - Tier 4B (COLD ARCHIVE): Google Drive Encrypted (school-crypt:) â€” Heavy daily FULL VPS
#                             (ALL /opt/* projects, ALL DBs 30d + 24m, System DR, R2 mirror,
#                              local overflow uploads)
#
# Usage:
#   vps-backup            # Full daily 4-tier backup & sync
#   vps-backup --db-only  # Fast DB + System DR Kit backup only
#   vps-backup --status   # Show disk & cloud remote usage summary
# ==============================================================================
set -euo pipefail

export PATH="/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin"
export TZ="${TZ:-Asia/Ho_Chi_Minh}"

CONF_FILE="/etc/vps-storage-sync.env"
if [[ -f "${CONF_FILE}" ]]; then
  # shellcheck disable=SC1090
  source "${CONF_FILE}"
fi

# â”€â”€ Defaults (overridable in /etc/vps-storage-sync.env) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
SCHOOL_CRYPT_REMOTE="${SCHOOL_CRYPT_REMOTE:-school-crypt}"
MEGA_CRYPT_REMOTE="${MEGA_CRYPT_REMOTE:-mega-crypt}"
OCI_REMOTE="${OCI_REMOTE:-oci}"
OCI_BUCKET="${OCI_BUCKET:-}"
R2_REMOTE="${R2_REMOTE:-r2}"
R2_BUCKET="${R2_BUCKET:-}"

PROJECTS_ROOT="${PROJECTS_ROOT:-/opt}"
STAGE_ROOT="${STAGE_ROOT:-/tmp/vps-backup-stage}"
LOCK_FILE="/var/lock/vps-storage-sync.lock"
LOG_TAG="[vps-backup]"

# Retention (days)
SCHOOL_DB_DAYS="${SCHOOL_DB_DAYS:-30}"
SCHOOL_PROJECT_DAYS="${SCHOOL_PROJECT_DAYS:-14}"
SCHOOL_SYS_DAYS="${SCHOOL_SYS_DAYS:-30}"
OCI_KEEP_DAYS="${OCI_KEEP_DAYS:-7}"
MEGA_KEEP_DAYS="${MEGA_KEEP_DAYS:-14}"

# Rclone tuning (gentle on 1-4 vCPU VPS so live web/VPN stay smooth)
RCLONE_COMMON_FLAGS=(
  --transfers 2
  --checkers 4
  --fast-list
  --retries 3
  --low-level-retries 5
  --stats 0
)

MODE="full"
for arg in "$@"; do
  case "${arg}" in
    --db-only) MODE="db-only" ;;
    --status)  MODE="status" ;;
    -h|--help)
      echo "Usage: vps-backup [--db-only | --status]"
      exit 0
      ;;
  esac
done

log()  { echo "$(date '+%Y-%m-%d %H:%M:%S') ${LOG_TAG} $*"; }
warn() { echo "$(date '+%Y-%m-%d %H:%M:%S') ${LOG_TAG} [WARN] $*" >&2; }

has_remote() {
  local name="$1"
  [[ -n "${name}" ]] && rclone listremotes 2>/dev/null | grep -qx "${name}:"
}

# â”€â”€ Status mode (read-only) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
if [[ "${MODE}" == "status" ]]; then
  echo "=== VPS Disk Usage ==="
  df -h / /opt 2>/dev/null || df -h /
  echo ""
  echo "=== Projects under ${PROJECTS_ROOT} ==="
  du -sh "${PROJECTS_ROOT}"/* 2>/dev/null | sort -hr || true
  echo ""
  echo "=== Configured rclone remotes ==="
  rclone listremotes 2>/dev/null || true
  echo ""
  for rem in "${SCHOOL_CRYPT_REMOTE}" "school" "${MEGA_CRYPT_REMOTE}" "mega"; do
    if has_remote "${rem}"; then
      echo "--- rclone about ${rem}: ---"
      rclone about "${rem}:" 2>/dev/null || echo "(about not supported for ${rem}:)"
    fi
  done
  if [[ -n "${R2_BUCKET}" ]] && has_remote "${R2_REMOTE}"; then
    echo "--- Cloudflare R2 (${R2_REMOTE}:${R2_BUCKET}) ---"
    rclone size "${R2_REMOTE}:${R2_BUCKET}" 2>/dev/null || true
  fi
  if [[ -n "${OCI_BUCKET}" ]] && has_remote "${OCI_REMOTE}"; then
    echo "--- Oracle Object Storage (${OCI_REMOTE}:${OCI_BUCKET}) ---"
    rclone size "${OCI_REMOTE}:${OCI_BUCKET}" 2>/dev/null || true
  fi
  exit 0
fi

# â”€â”€ Exclusive lock so overlapping runs never collide â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
mkdir -p "$(dirname "${LOCK_FILE}")"
exec 9>"${LOCK_FILE}"
if ! flock -n 9; then
  warn "Another vps-backup process is already running. Exiting."
  exit 0
fi

# Lower CPU & disk I/O priority to protect live apps (IMEX N, HR, Nerion, X-UI)
renice -n 15 $$ >/dev/null 2>&1 || true
ionice -c2 -n7 -p $$ >/dev/null 2>&1 || true

TODAY="$(date '+%Y-%m-%d')"
MONTH="$(date '+%Y-%m')"
DAY_OF_MONTH="$(date '+%d')"
STAGE_DIR="${STAGE_ROOT}/${TODAY}_$$"

cleanup() {
  rm -rf "${STAGE_DIR}" 2>/dev/null || true
}
trap cleanup EXIT

mkdir -p "${STAGE_DIR}/db" "${STAGE_DIR}/sys" "${STAGE_DIR}/projects"

if command -v zstd >/dev/null 2>&1; then
  COMP_EXT="tar.zst"
  tar_compress() { tar --zstd -cf "$1" "${@:2}"; }
else
  COMP_EXT="tar.gz"
  tar_compress() { tar -czf "$1" "${@:2}"; }
fi

log "=== Start VPS 4-Tier Backup (mode=${MODE}, date=${TODAY}, comp=${COMP_EXT}) ==="

# â”€â”€ 1. Dump ALL PostgreSQL databases + globals + X-UI SQLite â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
if command -v pg_dump >/dev/null 2>&1 && id -u postgres >/dev/null 2>&1; then
  log "[1/4] Dumping ALL PostgreSQL databases..."
  su - postgres -c "pg_dumpall --globals-only" 2>/dev/null | gzip -6 > "${STAGE_DIR}/db/pg_globals_${TODAY}.sql.gz" || warn "pg_dumpall globals failed"

  DB_LIST="$(su - postgres -c "psql -At -c \"SELECT datname FROM pg_database WHERE datistemplate = false AND datname <> 'postgres';\"" 2>/dev/null || true)"
  for db in ${DB_LIST}; do
    log "  -> pg_dump: ${db}"
    if su - postgres -c "pg_dump --no-owner --no-acl '${db}'" 2>/dev/null | gzip -6 > "${STAGE_DIR}/db/pg_${db}_${TODAY}.sql.gz"; then
      :
    else
      warn "pg_dump failed for database: ${db}"
      rm -f "${STAGE_DIR}/db/pg_${db}_${TODAY}.sql.gz"
    fi
  done
else
  warn "PostgreSQL CLI not found â€” skipping PostgreSQL dump."
fi

# Safe SQLite snapshot for X-UI (if installed)
if [[ -f "/etc/x-ui/x-ui.db" ]]; then
  if command -v sqlite3 >/dev/null 2>&1; then
    sqlite3 /etc/x-ui/x-ui.db ".backup '${STAGE_DIR}/db/x-ui_${TODAY}.db'" 2>/dev/null \
      && gzip -6 "${STAGE_DIR}/db/x-ui_${TODAY}.db" || true
  else
    cp -a /etc/x-ui/x-ui.db "${STAGE_DIR}/db/x-ui_${TODAY}.db" && gzip -6 "${STAGE_DIR}/db/x-ui_${TODAY}.db" || true
  fi
fi

# â”€â”€ 2. System DR Kit (Nginx, SSL, systemd, X-UI config, CLI scripts, .env) â”€â”€â”€â”€
log "[2/4] Packaging System DR Kit (Nginx, systemd, SSL, X-UI, .env, rclone)..."
DR_PATHS=()
for p in /etc/nginx /etc/letsencrypt /etc/x-ui /etc/vps-storage-sync.env /root/.config/rclone /usr/local/bin; do
  [[ -e "${p}" ]] && DR_PATHS+=("${p}")
done

# Collect systemd custom units + all project .env / appsettings.Production.json
mkdir -p "${STAGE_DIR}/sys_collect/systemd" "${STAGE_DIR}/sys_collect/secrets"
find /etc/systemd/system -maxdepth 1 \( -name '*.service' -o -name '*.timer' \) -type f -exec cp -a {} "${STAGE_DIR}/sys_collect/systemd/" \; 2>/dev/null || true
find "${PROJECTS_ROOT}" -maxdepth 4 \( -name '.env' -o -name '.env.*' -o -name 'appsettings.Production.json' -o -name 'appsettings.Local.json' -o -name 'firebase-service-account.json' \) -type f 2>/dev/null | while read -r sf; do
  rel="${sf#/}"
  mkdir -p "${STAGE_DIR}/sys_collect/secrets/$(dirname "${rel}")"
  cp -a "${sf}" "${STAGE_DIR}/sys_collect/secrets/${rel}" 2>/dev/null || true
done

tar_compress "${STAGE_DIR}/sys/vps_system_dr_${TODAY}.${COMP_EXT}" \
  --ignore-failed-read \
  --exclude='*.log' \
  "${DR_PATHS[@]}" \
  "${STAGE_DIR}/sys_collect" 2>/dev/null || warn "Some optional DR files were skipped"
rm -rf "${STAGE_DIR}/sys_collect"

# â”€â”€ 3. Full Multi-Project Snapshot (/opt/* â€” ALL current & future projects) â”€â”€â”€
if [[ "${MODE}" == "full" ]]; then
  log "[3/4] Packaging ALL projects under ${PROJECTS_ROOT}/* (excluding build caches)..."
  for proj_dir in "${PROJECTS_ROOT}"/*; do
    [[ -d "${proj_dir}" ]] || continue
    proj_name="$(basename "${proj_dir}")"
    log "  -> Archiving project: ${proj_name}"
    tar_compress "${STAGE_DIR}/projects/${proj_name}_${TODAY}.${COMP_EXT}" \
      -C "${PROJECTS_ROOT}" \
      --exclude='*/node_modules' \
      --exclude='*/bin' \
      --exclude='*/obj' \
      --exclude='*/api.staging' \
      --exclude='*/.git/objects' \
      --exclude='*/__pycache__' \
      --exclude='*/.venv' \
      --exclude='*/venv' \
      --exclude='*/.cache' \
      --exclude='*/dist/.cache' \
      --exclude='*.part' \
      --exclude='*.tmp' \
      "${proj_name}" 2>/dev/null || warn "Partial archive warning for ${proj_name}"
  done
else
  log "[3/4] Skipping full project archives (--db-only mode)."
fi

# â”€â”€ 4. Upload & Sync across the 4 Cloud Tiers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
log "[4/4] Syncing across 4-Tier Cloud Storage..."

# 4A. Google Drive Encrypted (school-crypt:) â€” HEAVY DAILY FULL VPS + R2 MIRROR
if has_remote "${SCHOOL_CRYPT_REMOTE}"; then
  log "  [Tier 4B: ${SCHOOL_CRYPT_REMOTE}:] Uploading DB, System DR, Projects & R2 Mirror..."
  rclone copy "${STAGE_DIR}/db" "${SCHOOL_CRYPT_REMOTE}:vps-backup/db/daily/${TODAY}" "${RCLONE_COMMON_FLAGS[@]}"
  rclone copy "${STAGE_DIR}/sys" "${SCHOOL_CRYPT_REMOTE}:vps-backup/system-dr/${TODAY}" "${RCLONE_COMMON_FLAGS[@]}"

  if [[ "${MODE}" == "full" ]]; then
    rclone copy "${STAGE_DIR}/projects" "${SCHOOL_CRYPT_REMOTE}:vps-backup/projects/daily/${TODAY}" "${RCLONE_COMMON_FLAGS[@]}"

    # Monthly long-term milestone on day 01
    if [[ "${DAY_OF_MONTH}" == "01" ]]; then
      rclone copy "${STAGE_DIR}/db" "${SCHOOL_CRYPT_REMOTE}:vps-backup/db/monthly/${MONTH}" "${RCLONE_COMMON_FLAGS[@]}" || true
      rclone copy "${STAGE_DIR}/projects" "${SCHOOL_CRYPT_REMOTE}:vps-backup/projects/monthly/${MONTH}" "${RCLONE_COMMON_FLAGS[@]}" || true
    fi

    # Mirror Cloudflare R2 live documents -> Google Drive Encrypted (unlimited safety copy)
    if [[ -n "${R2_BUCKET}" ]] && has_remote "${R2_REMOTE}"; then
      log "  [Tier 4B] Mirroring Cloudflare R2 (${R2_REMOTE}:${R2_BUCKET}) -> ${SCHOOL_CRYPT_REMOTE}:vps-backup/r2-mirror ..."
      rclone sync "${R2_REMOTE}:${R2_BUCKET}" "${SCHOOL_CRYPT_REMOTE}:vps-backup/r2-mirror" "${RCLONE_COMMON_FLAGS[@]}" || warn "R2 -> school-crypt mirror had errors"
    fi

    # Mirror any local overflow uploads directories (/opt/*/uploads or /opt/*/api/uploads)
    for udir in "${PROJECTS_ROOT}"/*/uploads "${PROJECTS_ROOT}"/*/api/uploads; do
      if [[ -d "${udir}" ]]; then
        rel_u="${udir#${PROJECTS_ROOT}/}"
        rclone copy "${udir}" "${SCHOOL_CRYPT_REMOTE}:vps-backup/uploads-overflow/${rel_u}" "${RCLONE_COMMON_FLAGS[@]}" || true
      fi
    done
  fi

  # Prune old daily folders on school-crypt
  rclone delete --min-age "${SCHOOL_DB_DAYS}d" "${SCHOOL_CRYPT_REMOTE}:vps-backup/db/daily" "${RCLONE_COMMON_FLAGS[@]}" 2>/dev/null || true
  rclone rmdirs "${SCHOOL_CRYPT_REMOTE}:vps-backup/db/daily" --leave-root 2>/dev/null || true
  rclone delete --min-age "${SCHOOL_SYS_DAYS}d" "${SCHOOL_CRYPT_REMOTE}:vps-backup/system-dr" "${RCLONE_COMMON_FLAGS[@]}" 2>/dev/null || true
  rclone rmdirs "${SCHOOL_CRYPT_REMOTE}:vps-backup/system-dr" --leave-root 2>/dev/null || true
  rclone delete --min-age "${SCHOOL_PROJECT_DAYS}d" "${SCHOOL_CRYPT_REMOTE}:vps-backup/projects/daily" "${RCLONE_COMMON_FLAGS[@]}" 2>/dev/null || true
  rclone rmdirs "${SCHOOL_CRYPT_REMOTE}:vps-backup/projects/daily" --leave-root 2>/dev/null || true
  log "  [OK] ${SCHOOL_CRYPT_REMOTE}: synced."
else
  warn "[SKIP] Remote '${SCHOOL_CRYPT_REMOTE}:' not configured yet! Run 'rclone config' to create ${SCHOOL_CRYPT_REMOTE} wrapping school:VPS/vault-enc."
fi

# 4B. MEGA Encrypted (mega-crypt:) â€” LEAN CRITICAL OFF-SITE VAULT (DB + System DR only)
if has_remote "${MEGA_CRYPT_REMOTE}"; then
  log "  [Tier 4A: ${MEGA_CRYPT_REMOTE}:] Uploading lean DB + System DR Kit (${MEGA_KEEP_DAYS}d retention)..."
  rclone copy "${STAGE_DIR}/db" "${MEGA_CRYPT_REMOTE}:vps-dr/db/${TODAY}" "${RCLONE_COMMON_FLAGS[@]}" || warn "MEGA DB upload failed"
  rclone copy "${STAGE_DIR}/sys" "${MEGA_CRYPT_REMOTE}:vps-dr/system-dr/${TODAY}" "${RCLONE_COMMON_FLAGS[@]}" || warn "MEGA DR Kit upload failed"

  rclone delete --min-age "${MEGA_KEEP_DAYS}d" "${MEGA_CRYPT_REMOTE}:vps-dr/db" "${RCLONE_COMMON_FLAGS[@]}" 2>/dev/null || true
  rclone rmdirs "${MEGA_CRYPT_REMOTE}:vps-dr/db" --leave-root 2>/dev/null || true
  rclone delete --min-age "${MEGA_KEEP_DAYS}d" "${MEGA_CRYPT_REMOTE}:vps-dr/system-dr" "${RCLONE_COMMON_FLAGS[@]}" 2>/dev/null || true
  rclone rmdirs "${MEGA_CRYPT_REMOTE}:vps-dr/system-dr" --leave-root 2>/dev/null || true
  log "  [OK] ${MEGA_CRYPT_REMOTE}: synced."
else
  warn "[SKIP] Remote '${MEGA_CRYPT_REMOTE}:' not found."
fi

# 4C. Oracle Object Storage (oci:) â€” FAST SAME-REGION WARM DR (7d DB + System DR + R2 mirror)
if [[ -n "${OCI_BUCKET}" ]] && has_remote "${OCI_REMOTE}"; then
  log "  [Tier 3: ${OCI_REMOTE}:${OCI_BUCKET}] Uploading fast Warm DR (${OCI_KEEP_DAYS}d retention)..."
  rclone copy "${STAGE_DIR}/db" "${OCI_REMOTE}:${OCI_BUCKET}/vps-dr/db/${TODAY}" "${RCLONE_COMMON_FLAGS[@]}" || warn "OCI DB upload failed"
  rclone copy "${STAGE_DIR}/sys" "${OCI_REMOTE}:${OCI_BUCKET}/vps-dr/system-dr/${TODAY}" "${RCLONE_COMMON_FLAGS[@]}" || warn "OCI DR Kit upload failed"

  if [[ "${MODE}" == "full" && -n "${R2_BUCKET}" ]] && has_remote "${R2_REMOTE}"; then
    rclone sync "${R2_REMOTE}:${R2_BUCKET}" "${OCI_REMOTE}:${OCI_BUCKET}/vps-dr/r2-mirror" "${RCLONE_COMMON_FLAGS[@]}" || warn "R2 -> OCI mirror had errors"
  fi

  rclone delete --min-age "${OCI_KEEP_DAYS}d" "${OCI_REMOTE}:${OCI_BUCKET}/vps-dr/db" "${RCLONE_COMMON_FLAGS[@]}" 2>/dev/null || true
  rclone delete --min-age "${OCI_KEEP_DAYS}d" "${OCI_REMOTE}:${OCI_BUCKET}/vps-dr/system-dr" "${RCLONE_COMMON_FLAGS[@]}" 2>/dev/null || true
  log "  [OK] ${OCI_REMOTE}:${OCI_BUCKET} synced."
else
  log "  [INFO] OCI_BUCKET not set in ${CONF_FILE} â€” skipping Tier 3 OCI sync (set OCI_BUCKET to enable)."
fi

log "=== VPS 4-Tier Backup COMPLETED (${TODAY}) ==="
