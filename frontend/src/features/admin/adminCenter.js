/**
 * IMEX N — Super Admin Command Center (FE + BE Strict Validation, PIN / Secret Key Step-Up Gate)
 * Exclusive to verified Admin accounts. Zero secrets hardcoded in frontend.
 */
import { API_BASE, getToken, toast, openModal, closeModal, showConfirm, validateUploadFile } from '../../core/api.js';
import { isAdminUser, applyChromeRbac, renderAccessDenied, getRoleDisplayLabel } from '../../core/rbac.js';
import {
  NAVBAR_THEMES,
  SIDEBAR_GROUP_CATALOG,
  MANAGED_PAGES_CATALOG,
  applyPlatformConfig,
  loadAndApplyPlatformConfig,
  loadAndRenderAnnouncements,
  resolveBrandingAssetUrl
} from '../../core/platformConfig.js';

const ELEV_TOKEN_KEY = 'xnk_admin_elev_token';
const ELEV_EXP_KEY = 'xnk_admin_elev_exp';

const ADMIN_TABS = [
  { id: 'overview',      label: 'Tổng quan & Doanh thu' },
  { id: 'users',         label: 'Quản trị User' },
  { id: 'security',      label: 'Ban IP & Nhật ký' },
  { id: 'branding',      label: 'Logo, Login & Navbar' },
  { id: 'navigation',    label: 'Trang & Thứ tự Menu' },
  { id: 'announcements', label: 'Đẩy Thông báo' },
  { id: 'fcm',           label: 'Thông báo Android (FCM)' },
  { id: 'backup',        label: 'Lịch Backup & Mã PIN' }
];

let _activeTab = 'overview';
let _containerRef = null;
let _securityState = null;
let _countdownTimer = null;
let _revenueChart = null;

function esc(v) {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtUsd(n) {
  return '$' + Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmtVnd(n) {
  return Number(n || 0).toLocaleString('vi-VN', { maximumFractionDigits: 0 }) + ' ₫';
}

function fmtKg(n) {
  return Number(n || 0).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' kg';
}

function fmtBytes(bytes) {
  const b = Number(bytes || 0);
  if (b < 1024) return `${b} B`;
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  if (b < 1024 * 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function fmtDateTime(dt) {
  if (!dt) return '—';
  try {
    return new Date(dt).toLocaleString('vi-VN', { hour12: false });
  } catch {
    return String(dt);
  }
}

function isPublicIpClient(rawIp) {
  const s = String(rawIp || '').trim();
  if (!s) return false;
  // IPv4 strict check
  const m4 = s.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (m4) {
    const oct = m4.slice(1).map(Number);
    if (oct.some(n => Number.isNaN(n) || n < 0 || n > 255)) return false;
    const [a, b, c] = oct;
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0 && c === 0) return false;
    return true;
  }
  // IPv6 basic non-local check
  if (s.includes(':') && /^[0-9a-fA-F:]+$/.test(s)) {
    const low = s.toLowerCase();
    if (low === '::' || low === '::1' || low.startsWith('fe80:') || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('ff')) {
      return false;
    }
    return true;
  }
  return false;
}

export function clearAdminElevationSession() {
  sessionStorage.removeItem(ELEV_TOKEN_KEY);
  sessionStorage.removeItem(ELEV_EXP_KEY);
  _securityState = null;
  if (_countdownTimer) {
    clearInterval(_countdownTimer);
    _countdownTimer = null;
  }
}

if (typeof window !== 'undefined' && !window.__xnkAdminClearListener) {
  window.__xnkAdminClearListener = true;
  window.addEventListener('xnk:clear-admin-elevation', () => clearAdminElevationSession());
}

function getElevationToken() {
  const tok = sessionStorage.getItem(ELEV_TOKEN_KEY);
  const exp = Number(sessionStorage.getItem(ELEV_EXP_KEY) || 0);
  if (!tok || (exp && Date.now() >= exp)) {
    sessionStorage.removeItem(ELEV_TOKEN_KEY);
    sessionStorage.removeItem(ELEV_EXP_KEY);
    return null;
  }
  return tok;
}

function setElevationSession(token, expiresAtIso) {
  if (!token) return;
  const expMs = expiresAtIso ? new Date(expiresAtIso).getTime() : (Date.now() + 15 * 60 * 1000);
  sessionStorage.setItem(ELEV_TOKEN_KEY, token);
  sessionStorage.setItem(ELEV_EXP_KEY, String(expMs));
}

// ── Per-Action PIN / Password Re-Confirmation Dialog ─────────────────────────
function promptCriticalConfirmation(actionDesc) {
  return new Promise((resolve) => {
    const hasPin = Boolean(_securityState?.policy?.pinConfigured);
    const bodyHtml = `
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div style="padding:10px 12px; border-radius:8px; background:rgba(217,119,6,0.1); border:1px solid rgba(217,119,6,0.28); font-size:12.5px; color:var(--text-main);">
          <strong>Thao tác bảo mật cấp cao:</strong> ${esc(actionDesc || 'Thao tác yêu cầu xác thực lại Quản trị viên.')}
        </div>
        <div class="adm-field">
          <label for="admConfirmSecretInput">${hasPin ? 'Nhập Mã PIN Quản trị (hoặc Mật khẩu Admin)' : 'Nhập Mật khẩu tài khoản Admin để xác nhận'}</label>
          <input type="password" id="admConfirmSecretInput" class="adm-input ${hasPin ? 'is-pin' : ''}" placeholder="${hasPin ? '••••••' : 'Nhập mật khẩu Admin'}" autocomplete="off">
          <span class="adm-hint">Hệ thống kiểm tra trực tiếp trên máy chủ (BCrypt) và ghi Audit Log thao tác này.</span>
        </div>
        <div id="admConfirmSecretErr" class="adm-vault-error"></div>
      </div>
    `;
    const footerHtml = `
      <button type="button" class="btn btn-default" id="admConfirmCancelBtn">Hủy bỏ</button>
      <button type="button" class="btn btn-primary" id="admConfirmOkBtn">Xác nhận thực hiện</button>
    `;

    openModal('Xác Thực Bảo Mật Admin', bodyHtml, footerHtml, { width: '440px', staticBackdrop: true });

    const inp = document.getElementById('admConfirmSecretInput');
    const errEl = document.getElementById('admConfirmSecretErr');
    const btnCancel = document.getElementById('admConfirmCancelBtn');
    const btnOk = document.getElementById('admConfirmOkBtn');
    const closeBtn = document.getElementById('modalCloseBtn');

    let settled = false;
    const finish = (val) => {
      if (settled) return;
      settled = true;
      closeModal();
      resolve(val);
    };

    const submit = () => {
      const val = (inp?.value || '').trim();
      if (!val) {
        if (errEl) {
          errEl.textContent = 'Vui lòng nhập mã PIN hoặc mật khẩu Admin để xác nhận.';
          errEl.style.display = 'block';
        }
        inp?.focus();
        return;
      }
      finish(val);
    };

    btnOk?.addEventListener('click', submit);
    btnCancel?.addEventListener('click', () => finish(null));
    closeBtn?.addEventListener('click', () => finish(null), { once: true });
    inp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        submit();
      }
    });
    setTimeout(() => inp?.focus(), 60);
  });
}

// ── Authenticated + Elevated Admin API Wrapper (Zero Secrets in FE) ──────────
async function adminRequest(path, options = {}, { confirmCritical = false, actionDesc = '', silent = false } = {}) {
  if (!isAdminUser()) {
    throw new Error('Chỉ Quản trị viên (Admin) mới được phép thực hiện thao tác này.');
  }

  let confirmSecret = null;
  if (confirmCritical && (_securityState?.policy?.requirePinOnCritical !== false)) {
    confirmSecret = await promptCriticalConfirmation(actionDesc);
    if (!confirmSecret) {
      return { cancelled: true };
    }
  }

  const execute = async (secretHeaderVal) => {
    const token = getToken();
    const elevToken = getElevationToken();
    const isForm = options.body instanceof FormData;
    const headers = {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      ...(options.headers || {})
    };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    if (elevToken) headers['X-Admin-Elevation-Token'] = elevToken;
    if (secretHeaderVal) headers['X-Admin-Confirm-Secret'] = secretHeaderVal;

    const res = await fetch(`${API_BASE}${path}`, {
      ...options,
      headers
    });

    if (res.status === 401) {
      window.dispatchEvent(new CustomEvent('xnk:session-expired'));
      throw new Error('Phiên đăng nhập đã hết hạn.');
    }

    let data = {};
    try { data = await res.json(); } catch {}

    if (res.status === 423 || data?.code === 'ADMIN_ELEVATION_REQUIRED') {
      clearAdminElevationSession();
      if (!silent) toast(data?.message || 'Phiên bảo mật Admin đã hết hạn. Vui lòng mở khóa lại.', 'warning', 'Yêu cầu mở khóa');
      if (_containerRef) renderAdminCenter(_containerRef, _activeTab);
      throw new Error('ADMIN_ELEVATION_REQUIRED');
    }

    if (res.status === 428 || data?.code === 'ADMIN_CONFIRM_REQUIRED') {
      const retrySecret = await promptCriticalConfirmation(actionDesc || 'Máy chủ yêu cầu xác nhận lại Mã PIN / Mật khẩu Admin.');
      if (!retrySecret) return { cancelled: true };
      return execute(retrySecret);
    }

    if (!res.ok || data?.success === false) {
      const msg = data?.message || `Yêu cầu thất bại (HTTP ${res.status}).`;
      if (!silent) toast(msg, 'error', 'Lỗi Quản trị Admin');
      throw new Error(msg);
    }

    return data;
  };

  return execute(confirmSecret);
}

// ── Main Entry Point ─────────────────────────────────────────────────────────
export async function renderAdminCenter(container, subTab = 'overview') {
  _containerRef = container;
  _activeTab = ADMIN_TABS.some(t => t.id === subTab) ? subTab : 'overview';

  if (!isAdminUser()) {
    renderAccessDenied(container, 'admin-center');
    return;
  }

  container.innerHTML = '<div class="xnk-route-loader"><div class="spinner"></div><span>Đang kiểm tra trạng thái bảo mật Quản trị viên...</span></div>';

  try {
    const token = getToken();
    const elevToken = getElevationToken();
    const headers = { Authorization: `Bearer ${token}` };
    if (elevToken) headers['X-Admin-Elevation-Token'] = elevToken;

    const res = await fetch(`${API_BASE}/api/admin/security/status`, { headers, cache: 'no-store' });
    if (res.status === 401) {
      window.dispatchEvent(new CustomEvent('xnk:session-expired'));
      return;
    }
    if (res.status === 403) {
      renderAccessDenied(container, 'admin-center');
      return;
    }
    const json = await res.json();
    _securityState = json?.data || null;

    if (!_securityState || !_securityState.isAdmin) {
      renderAccessDenied(container, 'admin-center');
      return;
    }

    if (!_securityState.unlocked) {
      clearAdminElevationSession();
      _securityState = json.data;
      renderVaultLockScreen(container, _securityState);
      return;
    }

    if (_securityState.expiresAt) {
      sessionStorage.setItem(ELEV_EXP_KEY, String(new Date(_securityState.expiresAt).getTime()));
    }

    renderCommandCenterShell(container);
  } catch (err) {
    container.innerHTML = `
      <div class="adm-maint-screen">
        <div class="adm-maint-card">
          <h2>Không thể kết nối máy chủ bảo mật Admin</h2>
          <p>${esc(err.message || 'Vui lòng kiểm tra kết nối tới backend API.')}</p>
          <button type="button" class="btn btn-primary" id="admRetryBootBtn">Thử lại</button>
        </div>
      </div>
    `;
    document.getElementById('admRetryBootBtn')?.addEventListener('click', () => renderAdminCenter(container, _activeTab));
  }
}

// ── Step-Up Security Vault Gate (PIN / Password / Server Secret Key) ─────────
function renderVaultLockScreen(container, status) {
  const policy = status?.policy || {};
  const hasPin = Boolean(policy.pinConfigured);
  const needSecretKey = Boolean(policy.requireSecretKey && policy.serverSecretKeyConfigured);
  let mode = hasPin ? 'pin' : 'password';

  container.innerHTML = `
    <div class="adm-vault-wrap">
      <div class="adm-vault-card">
        <div class="adm-vault-head">
          <div class="adm-vault-shield">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
              <rect x="9" y="10" width="6" height="5" rx="1"></rect>
              <path d="M10 10V8a2 2 0 1 1 4 0v2"></path>
            </svg>
          </div>
          <div>
            <h2>Cổng Bảo Mật Super Admin</h2>
            <p>Xác thực lớp 2 bằng Mã PIN Quản trị hoặc Mật khẩu Admin. Mọi phiên quản trị được ký HMAC-SHA256 gắn theo IP &amp; lưu Audit Log.</p>
          </div>
        </div>

        <form id="admVaultForm" class="adm-vault-body">
          <div class="adm-vault-badges">
            <span class="adm-vault-pill ${hasPin ? 'is-ok' : 'is-warn'}">
              ${hasPin ? 'Đã thiết lập Mã PIN (BCrypt)' : 'Chưa đặt Mã PIN — dùng Mật khẩu để vào & tạo PIN'}
            </span>
            <span class="adm-vault-pill ${status?.isPublicIp ? 'is-ok' : ''}" title="${status?.socketIp && status.socketIp !== status.clientIp ? `Kết nối nội bộ: ${esc(status.socketIp)}` : ''}">
              ${status?.isPublicIp ? 'IP Public:' : 'IP:'} <strong class="adm-mono">${esc(status?.clientIp || '127.0.0.1')}</strong>
            </span>
            <span class="adm-vault-pill is-ok">HMAC Secret Key Active</span>
          </div>

          <div class="adm-mode-switch" role="tablist">
            <button type="button" class="adm-mode-btn ${mode === 'pin' ? 'active' : ''}" data-vault-mode="pin" ${hasPin ? '' : 'disabled title="Chưa tạo Mã PIN"'}>Mã PIN Quản trị</button>
            <button type="button" class="adm-mode-btn ${mode === 'password' ? 'active' : ''}" data-vault-mode="password">Mật khẩu Admin</button>
          </div>

          <div class="adm-field">
            <label for="admVaultCred" id="admVaultCredLabel">${mode === 'pin' ? 'Mã PIN Quản trị (6–8 chữ số)' : 'Mật khẩu tài khoản Admin'}</label>
            <input type="password" id="admVaultCred" class="adm-input ${mode === 'pin' ? 'is-pin' : ''}"
              placeholder="${mode === 'pin' ? '••••••' : 'Nhập mật khẩu tài khoản Admin'}"
              autocomplete="off" required>
            <span class="adm-hint">Phiên nâng quyền tự động khóa sau <strong>${Number(policy.elevationTimeoutMinutes || 15)} phút</strong> hoặc khi đăng xuất.</span>
          </div>

          ${needSecretKey ? `
            <div class="adm-field">
              <label for="admVaultSecretKey">Secret Key Máy chủ (Bắt buộc)</label>
              <input type="password" id="admVaultSecretKey" class="adm-input" placeholder="Nhập Master Secret Key cấu hình trên máy chủ" autocomplete="off" required>
            </div>
          ` : ''}

          <div id="admVaultError" class="adm-vault-error" role="alert"></div>

          <button type="submit" id="admVaultSubmitBtn" class="btn btn-primary" style="height:40px; font-weight:700;">
            Mở khóa Trung tâm Quản trị
          </button>
        </form>
      </div>
    </div>
  `;

  const credInput = document.getElementById('admVaultCred');
  const credLabel = document.getElementById('admVaultCredLabel');
  const errBox = document.getElementById('admVaultError');
  const submitBtn = document.getElementById('admVaultSubmitBtn');

  container.querySelectorAll('[data-vault-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      mode = btn.getAttribute('data-vault-mode');
      container.querySelectorAll('[data-vault-mode]').forEach(b => b.classList.toggle('active', b === btn));
      if (credLabel) credLabel.textContent = mode === 'pin' ? 'Mã PIN Quản trị (6–8 chữ số)' : 'Mật khẩu tài khoản Admin';
      if (credInput) {
        credInput.classList.toggle('is-pin', mode === 'pin');
        credInput.placeholder = mode === 'pin' ? '••••••' : 'Nhập mật khẩu tài khoản Admin';
        credInput.value = '';
        credInput.focus();
      }
      if (errBox) errBox.style.display = 'none';
    });
  });

  document.getElementById('admVaultForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const credential = (credInput?.value || '').trim();
    const secretKey = (document.getElementById('admVaultSecretKey')?.value || '').trim();

    if (mode === 'pin' && !/^\d{6,8}$/.test(credential)) {
      errBox.textContent = 'Mã PIN quản trị phải gồm đúng 6 đến 8 chữ số (0-9).';
      errBox.style.display = 'block';
      credInput?.focus();
      return;
    }
    if (!credential) {
      errBox.textContent = 'Vui lòng nhập thông tin xác thực.';
      errBox.style.display = 'block';
      return;
    }

    errBox.style.display = 'none';
    submitBtn.disabled = true;
    submitBtn.textContent = 'Đang xác thực BCrypt & ký khóa HMAC...';

    try {
      const res = await fetch(`${API_BASE}/api/admin/security/unlock`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${getToken()}`
        },
        body: JSON.stringify({ credential, mode, secretKey: secretKey || null })
      });

      const data = await res.json().catch(() => ({}));
      if (res.status === 429) {
        errBox.textContent = data?.message || 'Thử quá nhiều lần. Vui lòng chờ 1 phút rồi thử lại.';
        errBox.style.display = 'block';
        return;
      }
      if (!res.ok || !data?.success) {
        errBox.textContent = data?.message || 'Xác thực không thành công.';
        errBox.style.display = 'block';
        credInput?.select();
        return;
      }

      setElevationSession(data.data.elevatedToken, data.data.expiresAt);
      _securityState = {
        isAdmin: true,
        unlocked: true,
        expiresAt: data.data.expiresAt,
        clientIp: status?.clientIp,
        isPublicIp: status?.isPublicIp,
        socketIp: status?.socketIp,
        policy: data.data.policy || policy
      };
      toast(data.message || 'Đã mở khóa Trung tâm Quản trị Admin!', 'success');
      renderCommandCenterShell(container);
    } catch {
      errBox.textContent = 'Không thể kết nối máy chủ xác thực.';
      errBox.style.display = 'block';
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Mở khóa Trung tâm Quản trị';
    }
  });

  setTimeout(() => credInput?.focus(), 60);
}

// ── Command Center Shell & Countdown Timer ───────────────────────────────────
function startElevationCountdown() {
  if (_countdownTimer) clearInterval(_countdownTimer);
  const tick = () => {
    const el = document.getElementById('admCountdownVal');
    const exp = Number(sessionStorage.getItem(ELEV_EXP_KEY) || 0);
    if (!exp) return;
    const remSec = Math.max(0, Math.floor((exp - Date.now()) / 1000));
    if (el) {
      const m = String(Math.floor(remSec / 60)).padStart(2, '0');
      const s = String(remSec % 60).padStart(2, '0');
      el.textContent = `${m}:${s}`;
    }
    if (remSec <= 0) {
      clearAdminElevationSession();
      toast('Phiên nâng quyền Admin đã hết hạn. Vui lòng mở khóa lại.', 'warning');
      if (_containerRef) renderAdminCenter(_containerRef, _activeTab);
    }
  };
  tick();
  _countdownTimer = setInterval(tick, 1000);
  window.registerRouteCleanup?.(() => {
    if (_countdownTimer) {
      clearInterval(_countdownTimer);
      _countdownTimer = null;
    }
    if (_revenueChart) {
      try { _revenueChart.dispose(); } catch {}
      _revenueChart = null;
    }
  });
}

function renderCommandCenterShell(container) {
  const policy = _securityState?.policy || {};
  container.innerHTML = `
    <div class="adm-shell">
      <div class="adm-sec-bar">
        <div class="adm-sec-left">
          <div class="adm-sec-title">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" style="color:var(--brand-primary);">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>
              <path d="m9 12 2 2 4-4"></path>
            </svg>
            <span>Trung Tâm Quản Trị Toàn Quyền (Super Admin)</span>
          </div>
          <div class="adm-sec-meta">
            <span class="adm-timer-chip" title="Thời gian còn lại của phiên bảo mật Admin">
              <span>Phiên bảo mật:</span>
              <span id="admCountdownVal">--:--</span>
            </span>
            <span class="adm-badge ${policy.pinConfigured ? 'is-ok' : 'is-warn'}">
              ${policy.pinConfigured ? 'PIN: Đang bật' : 'Chưa đặt PIN riêng'}
            </span>
            <span class="adm-badge ${_securityState?.isPublicIp ? 'is-ok' : 'is-muted'}" title="${_securityState?.socketIp && _securityState.socketIp !== _securityState.clientIp ? `Socket nội bộ: ${esc(_securityState.socketIp)}` : ''}">
              ${_securityState?.isPublicIp ? 'IP Public:' : 'IP:'} <span class="adm-mono">${esc(_securityState?.clientIp || '127.0.0.1')}</span>
            </span>
          </div>
        </div>
        <div class="adm-sec-actions">
          ${!policy.pinConfigured ? `<button type="button" class="btn btn-default" id="admQuickPinSetupBtn">Thiết lập Mã PIN ngay</button>` : ''}
          <button type="button" class="btn btn-default" id="admLockVaultBtn">Khóa phiên Admin</button>
        </div>
      </div>

      <div class="adm-tabs" role="tablist">
        ${ADMIN_TABS.map(t => `
          <button type="button" class="adm-tab-btn ${t.id === _activeTab ? 'active' : ''}" data-adm-tab="${t.id}">
            ${esc(t.label)}
          </button>
        `).join('')}
      </div>

      <div id="admTabPanel"></div>
    </div>
  `;

  startElevationCountdown();

  document.getElementById('admQuickPinSetupBtn')?.addEventListener('click', () => {
    window.appNavigateTo?.('admin-center', 'backup');
  });

  document.getElementById('admLockVaultBtn')?.addEventListener('click', async () => {
    try {
      await fetch(`${API_BASE}/api/admin/security/lock`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${getToken()}`,
          'X-Admin-Elevation-Token': getElevationToken() || ''
        }
      });
    } catch {}
    clearAdminElevationSession();
    toast('Đã khóa Trung tâm Quản trị Admin.', 'info');
    renderAdminCenter(container, _activeTab);
  });

  container.querySelectorAll('[data-adm-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      const next = btn.getAttribute('data-adm-tab');
      if (next && next !== _activeTab) {
        window.appNavigateTo?.('admin-center', next);
      }
    });
  });

  loadActiveAdminTab();
}

function loadActiveAdminTab() {
  const panel = document.getElementById('admTabPanel');
  if (!panel) return;
  if (_revenueChart) {
    try { _revenueChart.dispose(); } catch {}
    _revenueChart = null;
  }

  switch (_activeTab) {
    case 'overview':      return renderOverviewTab(panel);
    case 'users':         return renderUsersTab(panel);
    case 'security':      return renderSecurityTab(panel);
    case 'branding':      return renderBrandingTab(panel);
    case 'navigation':    return renderNavigationTab(panel);
    case 'announcements': return renderAnnouncementsTab(panel);
    case 'fcm':           return renderFcmPushTab(panel);
    case 'backup':        return renderBackupAndPolicyTab(panel);
    default:              return renderOverviewTab(panel);
  }
}

// =============================================================================
// TAB 1: REVENUE, TRADE & USER ANALYTICS
// =============================================================================
async function renderOverviewTab(panel, year = new Date().getFullYear()) {
  panel.innerHTML = '<div class="xnk-route-loader"><div class="spinner"></div><span>Đang tổng hợp báo cáo doanh thu, người dùng &amp; hệ thống...</span></div>';
  try {
    const res = await adminRequest(`/api/admin/analytics/overview?year=${year}`);
    const d = res?.data;
    if (!d) return;

    const r = d.revenue || {};
    const u = d.users || {};
    const sys = d.system || {};
    const balance = Number(r.tradeBalanceUsd || 0);
    const curYear = new Date().getFullYear();
    const years = [curYear - 2, curYear - 1, curYear, curYear + 1];

    panel.innerHTML = `
      <div class="adm-kpi-grid">
        <div class="adm-kpi-card">
          <div class="adm-kpi-lbl">Tổng Kim ngạch Nhập khẩu</div>
          <div class="adm-kpi-val is-blue">${fmtUsd(r.totalImportUsd)}</div>
          <div class="adm-kpi-sub">${r.importShipments || 0} lô · ${fmtKg(r.totalImportKg)} ${r.totalImportVnd ? `· ${fmtVnd(r.totalImportVnd)}` : ''}</div>
        </div>
        <div class="adm-kpi-card">
          <div class="adm-kpi-lbl">Tổng Doanh thu Xuất khẩu</div>
          <div class="adm-kpi-val is-green">${fmtUsd(r.totalExportUsd)}</div>
          <div class="adm-kpi-sub">${r.exportShipments || 0} lô · ${fmtKg(r.totalExportKg)} ${r.totalExportVnd ? `· ${fmtVnd(r.totalExportVnd)}` : ''}</div>
        </div>
        <div class="adm-kpi-card">
          <div class="adm-kpi-lbl">Cán cân Thương mại (USD)</div>
          <div class="adm-kpi-val ${balance >= 0 ? 'is-green' : 'is-red'}">${balance >= 0 ? '+' : ''}${fmtUsd(balance)}</div>
          <div class="adm-kpi-sub">Tổng ${r.totalShipments || 0} lô hàng · ${r.totalCustomsDeclarations || 0} tờ khai HQ</div>
        </div>
        <div class="adm-kpi-card">
          <div class="adm-kpi-lbl">Tài khoản &amp; Hoạt động</div>
          <div class="adm-kpi-val">${u.active || 0} / ${u.total || 0}</div>
          <div class="adm-kpi-sub">Khóa: ${u.blocked || 0} · Ẩn: ${u.hidden || 0} · ${u.logins7d || 0} lượt login / 7 ngày</div>
        </div>
        <div class="adm-kpi-card">
          <div class="adm-kpi-lbl">An ninh &amp; Hạ tầng DB</div>
          <div class="adm-kpi-val is-amber">${fmtBytes(sys.dbSizeBytes)}</div>
          <div class="adm-kpi-sub">${u.actions24h || 0} thao tác 24h · ${sys.activeBansCount || 0} IP đang chặn · ${sys.activeAnnouncementsCount || 0} TB</div>
        </div>
      </div>

      <div class="adm-card" style="margin-top:14px;">
        <div class="adm-card-head">
          <h3 class="adm-card-title">Biểu đồ Doanh thu Xuất khẩu &amp; Kim ngạch Nhập khẩu 12 Tháng (USD)</h3>
          <div class="adm-filter-bar">
            <select id="admYearSelect" class="adm-select">
              ${years.map(y => `<option value="${y}" ${y === d.year ? 'selected' : ''}>Năm ${y}</option>`).join('')}
            </select>
            <button type="button" class="btn btn-default" id="admRefreshOverviewBtn">Làm mới</button>
          </div>
        </div>
        <div class="adm-card-body">
          <div id="admRevenueChart" class="adm-chart-box"></div>
        </div>
      </div>

      <div class="adm-grid-3" style="margin-top:14px;">
        <div class="adm-card">
          <div class="adm-card-head"><h3 class="adm-card-title">Top Khách hàng Xuất khẩu</h3></div>
          <div class="adm-table-wrap">
            <table class="adm-table">
              <thead><tr><th>Khách hàng</th><th style="text-align:right;">Lô</th><th style="text-align:right;">Doanh thu USD</th></tr></thead>
              <tbody>
                ${(d.topCustomers || []).length ? d.topCustomers.map(c => `
                  <tr>
                    <td>${esc(c.name)}</td>
                    <td style="text-align:right;" class="adm-mono">${c.count}</td>
                    <td style="text-align:right;" class="adm-mono"><strong>${fmtUsd(c.usd)}</strong></td>
                  </tr>
                `).join('') : '<tr><td colspan="3" class="adm-empty">Chưa có dữ liệu xuất khẩu.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div class="adm-card">
          <div class="adm-card-head"><h3 class="adm-card-title">Top Nhà cung cấp Nhập khẩu</h3></div>
          <div class="adm-table-wrap">
            <table class="adm-table">
              <thead><tr><th>Nhà cung cấp</th><th style="text-align:right;">Lô</th><th style="text-align:right;">Kim ngạch USD</th></tr></thead>
              <tbody>
                ${(d.topSuppliers || []).length ? d.topSuppliers.map(s => `
                  <tr>
                    <td>${esc(s.name)}</td>
                    <td style="text-align:right;" class="adm-mono">${s.count}</td>
                    <td style="text-align:right;" class="adm-mono"><strong>${fmtUsd(s.usd)}</strong></td>
                  </tr>
                `).join('') : '<tr><td colspan="3" class="adm-empty">Chưa có dữ liệu nhập khẩu.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>

        <div class="adm-card">
          <div class="adm-card-head"><h3 class="adm-card-title">Phân bổ Tài khoản theo Vai trò</h3></div>
          <div class="adm-table-wrap">
            <table class="adm-table">
              <thead><tr><th>Vai trò</th><th style="text-align:right;">Tổng</th><th style="text-align:right;">Hoạt động</th><th style="text-align:right;">Ẩn</th></tr></thead>
              <tbody>
                ${(u.roleBreakdown || []).map(rb => `
                  <tr>
                    <td><strong>${esc(getRoleDisplayLabel(rb.role))}</strong></td>
                    <td style="text-align:right;" class="adm-mono">${rb.count}</td>
                    <td style="text-align:right;" class="adm-mono">${rb.active}</td>
                    <td style="text-align:right;" class="adm-mono">${rb.hidden}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    document.getElementById('admYearSelect')?.addEventListener('change', (e) => {
      renderOverviewTab(panel, Number(e.target.value));
    });
    document.getElementById('admRefreshOverviewBtn')?.addEventListener('click', () => {
      renderOverviewTab(panel, d.year);
    });

    // Render ECharts 12-month bar chart
    const chartEl = document.getElementById('admRevenueChart');
    if (chartEl && window.echarts) {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const txtColor = isDark ? '#cbd5e1' : '#475569';
      const gridColor = isDark ? 'rgba(148,163,184,0.14)' : 'rgba(15,23,42,0.08)';
      _revenueChart = window.echarts.init(chartEl);
      const monthly = d.monthly || [];
      _revenueChart.setOption({
        tooltip: { trigger: 'axis' },
        legend: { top: 0, textStyle: { color: txtColor } },
        grid: { left: 56, right: 20, top: 36, bottom: 28 },
        xAxis: {
          type: 'category',
          data: monthly.map(m => `T${m.month}`),
          axisLabel: { color: txtColor }
        },
        yAxis: {
          type: 'value',
          axisLabel: { color: txtColor, formatter: (v) => `$${Number(v).toLocaleString()}` },
          splitLine: { lineStyle: { color: gridColor } }
        },
        series: [
          {
            name: 'Nhập khẩu (USD)',
            type: 'bar',
            barMaxWidth: 22,
            itemStyle: { color: '#2563eb', borderRadius: [4, 4, 0, 0] },
            data: monthly.map(m => m.importUsd)
          },
          {
            name: 'Xuất khẩu (USD)',
            type: 'bar',
            barMaxWidth: 22,
            itemStyle: { color: '#10b981', borderRadius: [4, 4, 0, 0] },
            data: monthly.map(m => m.exportUsd)
          }
        ]
      });
    }
  } catch (err) {
    if (err.message !== 'ADMIN_ELEVATION_REQUIRED') {
      panel.innerHTML = `<div class="adm-empty">Không thể tải báo cáo tổng quan: ${esc(err.message)}</div>`;
    }
  }
}

// =============================================================================
// TAB 2: ADVANCED USER CONTROL (EDIT, BLOCK, HIDE, FORCE LOGOUT, RESET PWD, ACTIVITY)
// =============================================================================
async function renderUsersTab(panel) {
  panel.innerHTML = '<div class="xnk-route-loader"><div class="spinner"></div><span>Đang tải danh sách tài khoản toàn hệ thống...</span></div>';
  try {
    const res = await adminRequest('/api/admin/users');
    const allUsers = res?.data?.users || [];
    const roles = res?.data?.roles || [];
    let filterMode = 'all';
    let searchQ = '';

    const draw = () => {
      const q = searchQ.trim().toLowerCase();
      const filtered = allUsers.filter(u => {
        if (filterMode === 'active' && !u.isActive) return false;
        if (filterMode === 'blocked' && u.isActive) return false;
        if (filterMode === 'hidden' && !u.isHidden) return false;
        if (!q) return true;
        return (u.username || '').toLowerCase().includes(q) ||
          (u.fullName || '').toLowerCase().includes(q) ||
          (u.email || '').toLowerCase().includes(q) ||
          (u.roleName || '').toLowerCase().includes(q);
      });

      panel.innerHTML = `
        <div class="adm-card">
          <div class="adm-card-head">
            <h3 class="adm-card-title">Quản trị Tài khoản Toàn quyền (${filtered.length} / ${allUsers.length})</h3>
            <div class="adm-filter-bar">
              <input type="text" id="admUserSearch" class="adm-input" placeholder="Tìm username, họ tên, email..." value="${esc(searchQ)}">
              <select id="admUserFilter" class="adm-select">
                <option value="all" ${filterMode === 'all' ? 'selected' : ''}>Tất cả trạng thái</option>
                <option value="active" ${filterMode === 'active' ? 'selected' : ''}>Đang hoạt động</option>
                <option value="blocked" ${filterMode === 'blocked' ? 'selected' : ''}>Đang bị khóa (Block)</option>
                <option value="hidden" ${filterMode === 'hidden' ? 'selected' : ''}>Đang ẩn (Hide)</option>
              </select>
              <button type="button" class="btn btn-default" id="admReloadUsersBtn">Làm mới</button>
            </div>
          </div>
          <div class="adm-table-wrap">
            <table class="adm-table">
              <thead>
                <tr>
                  <th>Tài khoản</th>
                  <th>Vai trò</th>
                  <th>Trạng thái</th>
                  <th>Hoạt động &amp; IP cuối</th>
                  <th>Đăng nhập cuối</th>
                  <th style="text-align:right;">Thao tác Admin</th>
                </tr>
              </thead>
              <tbody>
                ${filtered.length ? filtered.map(u => `
                  <tr>
                    <td>
                      <div><strong>@${esc(u.username)}</strong> — ${esc(u.fullName || 'Chưa đặt tên')}</div>
                      <div style="font-size:11.5px; color:var(--text-muted);">${esc(u.email || '—')} ${u.department ? `· ${esc(u.department)}` : ''}</div>
                    </td>
                    <td><span class="adm-badge is-info">${esc(getRoleDisplayLabel(u.roleName))}</span></td>
                    <td>
                      <div style="display:flex; gap:4px; flex-wrap:wrap;">
                        ${u.isActive ? '<span class="adm-badge is-ok">Hoạt động</span>' : '<span class="adm-badge is-danger">Đã khóa</span>'}
                        ${u.isHidden ? '<span class="adm-badge is-purple">Đã ẩn</span>' : ''}
                      </div>
                    </td>
                    <td>
                      <div class="adm-mono" style="font-size:12px;">${u.loginCount || 0} login · ${u.totalActions || 0} thao tác</div>
                      <div style="font-size:11px; color:var(--text-muted);">IP: <span class="adm-mono">${esc(u.lastIp || '—')}</span></div>
                    </td>
                    <td style="font-size:12px; white-space:nowrap;">${fmtDateTime(u.lastLoginAt)}</td>
                    <td style="text-align:right;">
                      <div class="adm-row-actions">
                        <button type="button" class="adm-btn-xs" data-u-edit="${esc(u.id)}">Sửa</button>
                        <button type="button" class="adm-btn-xs ${u.isActive ? 'is-danger' : ''}" data-u-block="${esc(u.id)}" data-u-next="${u.isActive ? '1' : '0'}">${u.isActive ? 'Khóa' : 'Mở khóa'}</button>
                        <button type="button" class="adm-btn-xs is-warn" data-u-hide="${esc(u.id)}" data-u-next="${u.isHidden ? '0' : '1'}">${u.isHidden ? 'Hiện' : 'Ẩn'}</button>
                        <button type="button" class="adm-btn-xs is-warn" data-u-kick="${esc(u.id)}" title="Thu hồi toàn bộ token đăng nhập ngay lập tức">Đá phiên</button>
                        <button type="button" class="adm-btn-xs" data-u-pwd="${esc(u.id)}">Đổi MK</button>
                        <button type="button" class="adm-btn-xs" data-u-log="${esc(u.id)}">Lịch sử</button>
                      </div>
                    </td>
                  </tr>
                `).join('') : '<tr><td colspan="6" class="adm-empty">Không tìm thấy tài khoản phù hợp.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      `;

      document.getElementById('admUserSearch')?.addEventListener('input', (e) => {
        searchQ = e.target.value;
        draw();
        const el = document.getElementById('admUserSearch');
        el?.focus();
        el?.setSelectionRange(searchQ.length, searchQ.length);
      });
      document.getElementById('admUserFilter')?.addEventListener('change', (e) => {
        filterMode = e.target.value;
        draw();
      });
      document.getElementById('admReloadUsersBtn')?.addEventListener('click', () => renderUsersTab(panel));

      const byId = (id) => allUsers.find(x => String(x.id) === String(id));

      // Edit User
      panel.querySelectorAll('[data-u-edit]').forEach(btn => {
        btn.addEventListener('click', () => openEditUserModal(byId(btn.getAttribute('data-u-edit')), roles, () => renderUsersTab(panel)));
      });

      // Block / Unblock
      panel.querySelectorAll('[data-u-block]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const u = byId(btn.getAttribute('data-u-block'));
          const shouldBlock = btn.getAttribute('data-u-next') === '1';
          const out = await adminRequest(`/api/admin/users/${u.id}/block`, {
            method: 'PATCH',
            body: JSON.stringify({ value: shouldBlock })
          }, {
            confirmCritical: true,
            actionDesc: `${shouldBlock ? 'Khóa (Block) & đá phiên' : 'Mở khóa'} tài khoản @${u.username}`
          });
          if (!out?.cancelled) {
            toast(out.message, 'success');
            renderUsersTab(panel);
          }
        });
      });

      // Hide / Unhide
      panel.querySelectorAll('[data-u-hide]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const u = byId(btn.getAttribute('data-u-hide'));
          const nextHide = btn.getAttribute('data-u-next') === '1';
          const out = await adminRequest(`/api/admin/users/${u.id}/visibility`, {
            method: 'PATCH',
            body: JSON.stringify({ value: nextHide })
          });
          if (!out?.cancelled) {
            toast(out.message, 'success');
            renderUsersTab(panel);
          }
        });
      });

      // Force Logout
      panel.querySelectorAll('[data-u-kick]').forEach(btn => {
        btn.addEventListener('click', async () => {
          const u = byId(btn.getAttribute('data-u-kick'));
          const out = await adminRequest(`/api/admin/users/${u.id}/force-logout`, {
            method: 'POST'
          }, {
            confirmCritical: true,
            actionDesc: `Đăng xuất bắt buộc (Force Logout) tài khoản @${u.username} trên mọi thiết bị`
          });
          if (!out?.cancelled) {
            toast(out.message, 'success');
            renderUsersTab(panel);
          }
        });
      });

      // Reset Password
      panel.querySelectorAll('[data-u-pwd]').forEach(btn => {
        btn.addEventListener('click', () => openResetPasswordModal(byId(btn.getAttribute('data-u-pwd')), () => renderUsersTab(panel)));
      });

      // User Activity Report
      panel.querySelectorAll('[data-u-log]').forEach(btn => {
        btn.addEventListener('click', () => openUserActivityModal(byId(btn.getAttribute('data-u-log'))));
      });
    };

    draw();
  } catch (err) {
    if (err.message !== 'ADMIN_ELEVATION_REQUIRED') {
      panel.innerHTML = `<div class="adm-empty">Lỗi tải danh sách tài khoản: ${esc(err.message)}</div>`;
    }
  }
}

function openEditUserModal(user, roles, onSaved) {
  if (!user) return;
  const bodyHtml = `
    <div style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
      <div class="adm-field">
        <label>Họ và tên *</label>
        <input id="admEuFullName" class="adm-input" value="${esc(user.fullName || '')}">
      </div>
      <div class="adm-field">
        <label>Email *</label>
        <input id="admEuEmail" class="adm-input" type="email" value="${esc(user.email || '')}">
      </div>
      <div class="adm-field">
        <label>Số điện thoại</label>
        <input id="admEuPhone" class="adm-input" value="${esc(user.phone || '')}">
      </div>
      <div class="adm-field">
        <label>Vai trò hệ thống *</label>
        <select id="admEuRole" class="adm-select">
          ${roles.map(r => `<option value="${esc(r.id)}" ${String(r.id) === String(user.roleId) ? 'selected' : ''}>${esc(getRoleDisplayLabel(r.name, true))}</option>`).join('')}
        </select>
      </div>
      <div class="adm-field">
        <label>Phòng ban</label>
        <input id="admEuDept" class="adm-input" value="${esc(user.department || '')}">
      </div>
      <div class="adm-field">
        <label>Chức vụ</label>
        <input id="admEuPos" class="adm-input" value="${esc(user.position || '')}">
      </div>
    </div>
    <div style="display:flex; gap:18px; margin-top:14px; padding-top:12px; border-top:1px solid var(--border-color);">
      <label class="adm-toggle-label"><input type="checkbox" id="admEuActive" ${user.isActive ? 'checked' : ''}> Cho phép hoạt động (Bỏ tích = Khóa)</label>
      <label class="adm-toggle-label"><input type="checkbox" id="admEuHidden" ${user.isHidden ? 'checked' : ''}> Ẩn tài khoản khỏi danh sách thường</label>
    </div>
  `;
  const footerHtml = `
    <button type="button" class="btn btn-default" onclick="window.closeGlobalModal()">Đóng</button>
    <button type="button" class="btn btn-primary" id="admEuSaveBtn">Lưu thay đổi</button>
  `;
  openModal(`Chỉnh sửa Tài khoản @${esc(user.username)}`, bodyHtml, footerHtml, { width: '580px', staticBackdrop: true });

  document.getElementById('admEuSaveBtn')?.addEventListener('click', async () => {
    const payload = {
      fullName: (document.getElementById('admEuFullName')?.value || '').trim(),
      email: (document.getElementById('admEuEmail')?.value || '').trim(),
      phone: (document.getElementById('admEuPhone')?.value || '').trim() || null,
      department: (document.getElementById('admEuDept')?.value || '').trim() || null,
      position: (document.getElementById('admEuPos')?.value || '').trim() || null,
      roleId: document.getElementById('admEuRole')?.value,
      isActive: Boolean(document.getElementById('admEuActive')?.checked),
      isHidden: Boolean(document.getElementById('admEuHidden')?.checked)
    };
    if (!payload.fullName || !payload.email) {
      toast('Vui lòng nhập đầy đủ Họ tên và Email.', 'warning');
      return;
    }
    closeModal();
    const out = await adminRequest(`/api/admin/users/${user.id}`, {
      method: 'PUT',
      body: JSON.stringify(payload)
    }, { confirmCritical: true, actionDesc: `Cập nhật thông tin & quyền hạn tài khoản @${user.username}` });
    if (!out?.cancelled) {
      toast(out.message, 'success');
      onSaved?.();
    }
  });
}

function openResetPasswordModal(user, onDone) {
  if (!user) return;
  const bodyHtml = `
    <div class="adm-field">
      <label>Mật khẩu mới cho @${esc(user.username)} (tối thiểu 8 ký tự)</label>
      <input type="password" id="admRpInput" class="adm-input" placeholder="Nhập mật khẩu mới..." autocomplete="new-password">
      <span class="adm-hint">Mật khẩu sẽ được băm bằng BCrypt (cost 12) trên máy chủ và đá toàn bộ phiên cũ của tài khoản này.</span>
    </div>
  `;
  const footerHtml = `
    <button type="button" class="btn btn-default" onclick="window.closeGlobalModal()">Hủy</button>
    <button type="button" class="btn btn-primary" id="admRpSaveBtn">Đặt lại mật khẩu</button>
  `;
  openModal(`Đặt lại Mật khẩu — @${esc(user.username)}`, bodyHtml, footerHtml, { width: '440px', staticBackdrop: true });

  document.getElementById('admRpSaveBtn')?.addEventListener('click', async () => {
    const newPassword = (document.getElementById('admRpInput')?.value || '').trim();
    if (newPassword.length < 8) {
      toast('Mật khẩu mới phải có ít nhất 8 ký tự.', 'warning');
      return;
    }
    closeModal();
    const out = await adminRequest(`/api/admin/users/${user.id}/reset-password`, {
      method: 'POST',
      body: JSON.stringify({ newPassword })
    }, { confirmCritical: true, actionDesc: `Đặt lại mật khẩu & thu hồi phiên của @${user.username}` });
    if (!out?.cancelled) {
      toast(out.message, 'success');
      onDone?.();
    }
  });
}

async function openUserActivityModal(user) {
  if (!user) return;
  openModal(`Báo cáo Hoạt động — @${esc(user.username)}`, '<div class="adm-empty">Đang tải nhật ký thao tác...</div>', '<button type="button" class="btn btn-default" onclick="window.closeGlobalModal()">Đóng</button>', { width: '760px' });
  try {
    const res = await adminRequest(`/api/admin/users/${user.id}/activity?limit=80`);
    const logs = res?.data?.logs || [];
    const bodyEl = document.getElementById('modalBody');
    if (!bodyEl) return;
    bodyEl.innerHTML = `
      <div class="adm-table-wrap" style="max-height:420px; overflow:auto;">
        <table class="adm-table">
          <thead><tr><th>Thời gian</th><th>Hành động</th><th>Phân hệ</th><th>IP</th><th>Chi tiết</th></tr></thead>
          <tbody>
            ${logs.length ? logs.map(l => `
              <tr>
                <td style="white-space:nowrap; font-size:11.5px;">${fmtDateTime(l.timestamp)}</td>
                <td><span class="adm-badge is-info">${esc(l.action)}</span></td>
                <td>${esc(l.module || '—')}</td>
                <td class="adm-mono" style="font-size:11.5px;">${esc(l.ipAddress || '—')}</td>
                <td>${esc(l.description || '—')}</td>
              </tr>
            `).join('') : '<tr><td colspan="5" class="adm-empty">Tài khoản này chưa có lịch sử thao tác nào.</td></tr>'}
          </tbody>
        </table>
      </div>
    `;
  } catch {}
}

// =============================================================================
// TAB 3: IP BAN FIREWALL & GLOBAL AUDIT LOGS
// =============================================================================
async function renderSecurityTab(panel) {
  panel.innerHTML = '<div class="xnk-route-loader"><div class="spinner"></div><span>Đang tải tường lửa IP &amp; nhật ký hệ thống...</span></div>';

  try {
    const [bansRes, logsRes] = await Promise.all([
      adminRequest('/api/admin/ip-bans'),
      adminRequest('/api/admin/audit-logs?page=1&pageSize=25')
    ]);
    const bansData = bansRes?.data || { currentAdminIp: '127.0.0.1', items: [] };
    let logPage = 1;
    let logSearch = '';
    let logAction = 'ALL';

    panel.innerHTML = `
      <div class="adm-grid-2">
        <div class="adm-card">
          <div class="adm-card-head">
            <h3 class="adm-card-title">Chặn Địa chỉ IP Public (IP Ban Firewall)</h3>
            <span class="adm-badge is-ok" title="${bansData.socketIp && bansData.socketIp !== bansData.currentAdminIp ? `Socket nội bộ: ${esc(bansData.socketIp)}` : ''}">
              ${bansData.isPublicIp ? 'IP Public Admin:' : 'IP Admin:'} <span class="adm-mono">${esc(bansData.currentAdminIp)}</span>
            </span>
          </div>
          <form id="admBanIpForm" class="adm-card-body">
            <div class="adm-grid-2">
              <div class="adm-field">
                <label for="admBanIpAddr">Địa chỉ IP Public (IPv4 / IPv6) cần chặn *</label>
                <input id="admBanIpAddr" class="adm-input adm-mono" placeholder="VD: 113.161.72.18 hoặc 203.113.152.45" required>
              </div>
              <div class="adm-field">
                <label for="admBanIpDur">Thời hạn chặn</label>
                <select id="admBanIpDur" class="adm-select">
                  <option value="1">1 giờ</option>
                  <option value="24" selected>24 giờ</option>
                  <option value="168">7 ngày</option>
                  <option value="720">30 ngày</option>
                  <option value="0">Vĩnh viễn</option>
                </select>
              </div>
            </div>
            <div class="adm-field">
              <label for="admBanIpReason">Lý do chặn</label>
              <input id="admBanIpReason" class="adm-input" placeholder="VD: Dò mật khẩu bất thường / Truy cập trái phép">
            </div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap;">
              <span class="adm-hint">Chỉ cho phép chặn <strong>IP Public</strong> (tự động từ chối IP nội bộ 127.0.0.1, 10.x, 172.16-31.x, 192.168.x và IP Public của chính Admin).</span>
              <button type="submit" class="btn btn-primary">Chặn IP Public</button>
            </div>
          </form>
        </div>

        <div class="adm-card">
          <div class="adm-card-head">
            <h3 class="adm-card-title">Danh sách IP đang bị chặn (${(bansData.items || []).filter(x => x.isActive).length})</h3>
          </div>
          <div class="adm-table-wrap" style="max-height:260px; overflow:auto;">
            <table class="adm-table">
              <thead><tr><th>IP</th><th>Lý do / Người chặn</th><th>Hết hạn</th><th>Hits</th><th></th></tr></thead>
              <tbody>
                ${(bansData.items || []).length ? bansData.items.map(b => `
                  <tr>
                    <td>
                      <strong class="adm-mono">${esc(b.ipAddress)}</strong>
                      <div>${b.isActive ? '<span class="adm-badge is-danger">Đang chặn</span>' : '<span class="adm-badge is-muted">Hết hạn</span>'}</div>
                    </td>
                    <td>
                      <div>${esc(b.reason || '—')}</div>
                      <div style="font-size:11px; color:var(--text-muted);">Bởi @${esc(b.bannedBy)} · ${fmtDateTime(b.bannedAt)}</div>
                    </td>
                    <td style="font-size:11.5px; white-space:nowrap;">${b.expiresAt ? fmtDateTime(b.expiresAt) : '<strong>Vĩnh viễn</strong>'}</td>
                    <td class="adm-mono">${b.hitCount || 0}</td>
                    <td style="text-align:right;">
                      <button type="button" class="adm-btn-xs" data-unban-id="${esc(b.id)}" data-unban-ip="${esc(b.ipAddress)}">Gỡ chặn</button>
                    </td>
                  </tr>
                `).join('') : '<tr><td colspan="5" class="adm-empty">Chưa có địa chỉ IP nào bị chặn.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <div class="adm-card" style="margin-top:14px;">
        <div class="adm-card-head">
          <h3 class="adm-card-title">Nhật ký Toàn Hệ thống &amp; Hành động Người dùng (Audit Log)</h3>
          <div class="adm-filter-bar">
            <input type="text" id="admLogSearch" class="adm-input" placeholder="Tìm user, IP, mô tả, module...">
            <select id="admLogAction" class="adm-select">
              <option value="ALL">Mọi hành động</option>
              <option value="Login">Login</option>
              <option value="Logout">Logout</option>
              <option value="Create">Create</option>
              <option value="Update">Update</option>
              <option value="Delete">Delete</option>
              <option value="Export">Export</option>
            </select>
            <button type="button" class="btn btn-primary" id="admLogSearchBtn">Lọc</button>
          </div>
        </div>
        <div id="admAuditLogHost"></div>
      </div>
    `;

    document.getElementById('admBanIpForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const ipAddress = (document.getElementById('admBanIpAddr')?.value || '').trim();
      const durationHours = Number(document.getElementById('admBanIpDur')?.value || 0);
      const reason = (document.getElementById('admBanIpReason')?.value || '').trim();

      if (!isPublicIpClient(ipAddress)) {
        toast('Chỉ cho phép chặn địa chỉ IP Public hợp lệ (không chấp nhận IP nội bộ 127.0.0.1, 10.x.x.x, 172.16-31.x.x, 192.168.x.x).', 'warning');
        return;
      }
      if (ipAddress.toLowerCase() === String(bansData.currentAdminIp || '').toLowerCase()) {
        toast(`Không thể tự chặn IP Public hiện tại của chính Admin (${bansData.currentAdminIp}).`, 'error');
        return;
      }

      const out = await adminRequest('/api/admin/ip-bans', {
        method: 'POST',
        body: JSON.stringify({ ipAddress, durationHours: durationHours > 0 ? durationHours : null, reason })
      }, { confirmCritical: true, actionDesc: `Ban IP ${ipAddress} trên Tường lửa hệ thống` });
      if (!out?.cancelled) {
        toast(out.message, 'success');
        renderSecurityTab(panel);
      }
    });

    panel.querySelectorAll('[data-unban-id]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-unban-id');
        const ip = btn.getAttribute('data-unban-ip');
        const out = await adminRequest(`/api/admin/ip-bans/${id}`, { method: 'DELETE' }, {
          confirmCritical: true,
          actionDesc: `Gỡ chặn (Unban) địa chỉ IP ${ip}`
        });
        if (!out?.cancelled) {
          toast(out.message, 'success');
          renderSecurityTab(panel);
        }
      });
    });

    const renderAuditRows = (payload) => {
      const host = document.getElementById('admAuditLogHost');
      if (!host) return;
      const items = payload?.items || [];
      const total = payload?.total || 0;
      const maxPage = Math.max(1, Math.ceil(total / 25));

      host.innerHTML = `
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead>
              <tr><th>Thời gian</th><th>Người dùng</th><th>Hành động</th><th>Phân hệ</th><th>IP</th><th>Mô tả chi tiết</th><th>Diff</th></tr>
            </thead>
            <tbody>
              ${items.length ? items.map((l, idx) => `
                <tr>
                  <td style="white-space:nowrap; font-size:11.5px;">${fmtDateTime(l.timestamp)}</td>
                  <td><strong>@${esc(l.userName || 'system')}</strong></td>
                  <td><span class="adm-badge ${l.action === 'Delete' ? 'is-danger' : l.action === 'Login' ? 'is-ok' : 'is-info'}">${esc(l.action)}</span></td>
                  <td>${esc(l.module || '—')}</td>
                  <td class="adm-mono" style="font-size:11.5px;">${esc(l.ipAddress || '—')}</td>
                  <td>${esc(l.description || '—')}</td>
                  <td>${(l.oldValues || l.newValues) ? `<button type="button" class="adm-btn-xs" data-diff-idx="${idx}">JSON</button>` : '—'}</td>
                </tr>
              `).join('') : '<tr><td colspan="7" class="adm-empty">Không có bản ghi nhật ký nào.</td></tr>'}
            </tbody>
          </table>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 14px; font-size:12px; color:var(--text-muted);">
          <span>Tổng cộng <strong>${total}</strong> bản ghi · Trang ${logPage} / ${maxPage}</span>
          <div style="display:flex; gap:6px;">
            <button type="button" class="adm-btn-xs" id="admLogPrev" ${logPage <= 1 ? 'disabled' : ''}>← Trước</button>
            <button type="button" class="adm-btn-xs" id="admLogNext" ${logPage >= maxPage ? 'disabled' : ''}>Tiếp →</button>
          </div>
        </div>
      `;

      host.querySelectorAll('[data-diff-idx]').forEach(btn => {
        btn.addEventListener('click', () => {
          const item = items[Number(btn.getAttribute('data-diff-idx'))];
          openModal('Chi tiết JSON Diff — Audit Log', `
            <div class="adm-grid-2">
              <div><strong>Giá trị cũ:</strong><pre style="max-height:300px; overflow:auto; font-size:11.5px; background:var(--bg-subtle); padding:10px; border-radius:6px;">${esc(item.oldValues || 'null')}</pre></div>
              <div><strong>Giá trị mới:</strong><pre style="max-height:300px; overflow:auto; font-size:11.5px; background:var(--bg-subtle); padding:10px; border-radius:6px;">${esc(item.newValues || 'null')}</pre></div>
            </div>
          `, '<button type="button" class="btn btn-default" onclick="window.closeGlobalModal()">Đóng</button>', { width: '780px' });
        });
      });

      document.getElementById('admLogPrev')?.addEventListener('click', () => loadLogsPage(logPage - 1));
      document.getElementById('admLogNext')?.addEventListener('click', () => loadLogsPage(logPage + 1));
    };

    const loadLogsPage = async (page) => {
      logPage = Math.max(1, page);
      const q = new URLSearchParams({ page: String(logPage), pageSize: '25' });
      if (logSearch) q.set('search', logSearch);
      if (logAction !== 'ALL') q.set('action', logAction);
      const r = await adminRequest(`/api/admin/audit-logs?${q.toString()}`);
      renderAuditRows(r?.data);
    };

    renderAuditRows(logsRes?.data);

    const triggerFilter = () => {
      logSearch = (document.getElementById('admLogSearch')?.value || '').trim();
      logAction = document.getElementById('admLogAction')?.value || 'ALL';
      loadLogsPage(1);
    };
    document.getElementById('admLogSearchBtn')?.addEventListener('click', triggerFilter);
    document.getElementById('admLogAction')?.addEventListener('change', triggerFilter);
    document.getElementById('admLogSearch')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') triggerFilter(); });
  } catch (err) {
    if (err.message !== 'ADMIN_ELEVATION_REQUIRED') {
      panel.innerHTML = `<div class="adm-empty">Lỗi tải phân hệ bảo mật: ${esc(err.message)}</div>`;
    }
  }
}

// =============================================================================
// TAB 4: BRANDING, HOME LOGO, LOGIN BACKGROUND & NAVBAR THEME STUDIO
// =============================================================================
async function renderBrandingTab(panel) {
  panel.innerHTML = '<div class="xnk-route-loader"><div class="spinner"></div><span>Đang tải cấu hình giao diện, logo &amp; theme Navbar...</span></div>';
  try {
    const pub = await loadAndApplyPlatformConfig();
    const b = { ...(pub?.branding || {}) };
    let selectedTheme = b.navbarThemeId || 'navy-default';

    const syncLivePreview = () => {
      const draft = {
        ...b,
        navbarThemeId: selectedTheme,
        customSidebarBg: document.getElementById('admColBg')?.value || b.customSidebarBg,
        customSidebarText: document.getElementById('admColText')?.value || b.customSidebarText,
        customSidebarMuted: document.getElementById('admColMuted')?.value || b.customSidebarMuted,
        customSidebarAccent: document.getElementById('admColAccent')?.value || b.customSidebarAccent,
        customSidebarBorder: document.getElementById('admColBorder')?.value || b.customSidebarBorder,
        customBrandPrimary: document.getElementById('admColBrand')?.value || ''
      };
      applyPlatformConfig({ branding: draft, navigation: pub?.navigation || {} });
    };

    panel.innerHTML = `
      <div class="adm-card">
        <div class="adm-card-head">
          <h3 class="adm-card-title">1. Chọn Theme Màu Thanh Điều Hướng (Navbar / Sidebar)</h3>
          <span class="adm-badge is-info">Xem trước trực tiếp ngay trên Sidebar bên trái</span>
        </div>
        <div class="adm-card-body">
          <div class="adm-theme-grid" id="admNavbarThemeGrid">
            ${NAVBAR_THEMES.map(t => `
              <button type="button" class="adm-theme-card ${selectedTheme === t.id ? 'active' : ''}" data-theme-id="${t.id}">
                <div class="adm-theme-swatches">
                  <span style="background:${t.preview[0]};"></span>
                  <span style="background:${t.preview[1]};"></span>
                  <span style="background:${t.preview[2]};"></span>
                </div>
                <div class="adm-theme-name">${esc(t.name)}</div>
              </button>
            `).join('')}
          </div>

          <div id="admCustomColorPanel" class="adm-color-grid" style="${selectedTheme === 'custom' ? '' : 'display:none;'}">
            ${[
              { id: 'admColBg',     label: 'Nền Sidebar',    val: b.customSidebarBg || '#ffffff' },
              { id: 'admColText',   label: 'Chữ Menu',       val: b.customSidebarText || '#334155' },
              { id: 'admColMuted',  label: 'Chữ Phụ / Icon', val: b.customSidebarMuted || '#64748b' },
              { id: 'admColAccent', label: 'Màu Điểm nhấn',  val: b.customSidebarAccent || '#1565c0' },
              { id: 'admColBorder', label: 'Đường viền',     val: b.customSidebarBorder || '#e2e8f0' }
            ].map(c => `
              <div class="adm-color-item">
                <label>${c.label}</label>
                <div class="adm-color-row">
                  <input type="color" data-pick-for="${c.id}" value="${esc(c.val)}">
                  <input type="text" id="${c.id}" value="${esc(c.val)}" maxlength="7">
                </div>
              </div>
            `).join('')}
          </div>
        </div>
      </div>

      <div class="adm-grid-2" style="margin-top:14px;">
        <div class="adm-card">
          <div class="adm-card-head"><h3 class="adm-card-title">2. Thông tin Thương hiệu, Công ty &amp; Tiêu đề</h3></div>
          <form id="admBrandingForm" class="adm-card-body">
            <div class="adm-grid-2">
              <div class="adm-field">
                <label for="admBrAppName">Tên Hệ thống (Logo Home)</label>
                <input id="admBrAppName" class="adm-input" maxlength="40" value="${esc(b.appName || 'IMEX N')}" required>
              </div>
              <div class="adm-field">
                <label for="admBrAppSub">Dòng phụ dưới Logo</label>
                <input id="admBrAppSub" class="adm-input" maxlength="60" value="${esc(b.appSubtitle || 'Quản lý xuất nhập khẩu')}">
              </div>
            </div>
            <div class="adm-field">
              <label for="admBrCompany">Tên Công ty hiển thị pháp lý &amp; Login</label>
              <input id="admBrCompany" class="adm-input" maxlength="160" value="${esc(b.companyName || 'CÔNG TY TNHH HIỆP LỢI')}" required>
            </div>
            <div class="adm-field">
              <label for="admBrTitle">Tiêu đề Tab Trình duyệt (Browser Title)</label>
              <input id="admBrTitle" class="adm-input" maxlength="120" value="${esc(b.browserTitle || 'IMEX N — Hệ Thống Quản Lý Xuất Nhập Khẩu')}" required>
            </div>
            <div class="adm-field">
              <label for="admBrHeadline">Tiêu đề lớn trang Đăng nhập</label>
              <input id="admBrHeadline" class="adm-input" maxlength="180" value="${esc(b.loginHeadline || '')}">
            </div>
            <div class="adm-field">
              <label for="admBrDesc">Mô tả ngắn trang Đăng nhập</label>
              <textarea id="admBrDesc" class="adm-textarea" maxlength="420">${esc(b.loginDescription || '')}</textarea>
            </div>
            <div class="adm-grid-2">
              <div class="adm-field">
                <label for="admColBrand">Màu chủ đạo toàn App (tùy chọn #RRGGBB)</label>
                <div class="adm-color-row">
                  <input type="color" id="admColBrandPicker" value="${esc(b.customBrandPrimary || '#17508a')}">
                  <input type="text" id="admColBrand" value="${esc(b.customBrandPrimary || '')}" placeholder="Để trống = mặc định" maxlength="7">
                </div>
              </div>
              <div class="adm-field">
                <label for="admBrOverlay">Độ phủ tối nền Login: <strong id="admOverlayVal">${Number(b.loginBgOverlay ?? 32)}%</strong></label>
                <input type="range" id="admBrOverlay" min="0" max="85" value="${Number(b.loginBgOverlay ?? 32)}" style="margin-top:8px;">
              </div>
            </div>
            <div style="display:flex; justify-content:flex-end; gap:8px; margin-top:4px;">
              <button type="submit" class="btn btn-primary">Lưu Thương hiệu &amp; Theme Navbar</button>
            </div>
          </form>
        </div>

        <div class="adm-card">
          <div class="adm-card-head"><h3 class="adm-card-title">3. Đổi Logo Home &amp; Hình nền Trang Đăng nhập</h3></div>
          <div class="adm-card-body">
            <div>
              <label style="font-size:12.5px; font-weight:700; display:block; margin-bottom:6px;">Logo Trang chủ (Sidebar &amp; Login — tối đa 5MB · PNG/JPG/WEBP)</label>
              <div class="adm-asset-box">
                <div class="adm-asset-thumb" id="admLogoPreview">
                  ${b.logoUrl ? `<img src="${esc(resolveBrandingAssetUrl(b.logoUrl))}" alt="Logo">` : 'Mặc định'}
                </div>
                <div style="display:flex; flex-direction:column; gap:7px; flex:1;">
                  <input type="file" id="admLogoFile" accept=".png,.jpg,.jpeg,.webp" style="font-size:12px;">
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary" id="admUploadLogoBtn">Tải Logo lên</button>
                    ${b.logoUrl ? '<button type="button" class="btn btn-default" id="admResetLogoBtn">Khôi phục mặc định</button>' : ''}
                  </div>
                </div>
              </div>
            </div>

            <div style="margin-top:6px;">
              <label style="font-size:12.5px; font-weight:700; display:block; margin-bottom:6px;">Hình nền Trang Đăng nhập (tối đa 15MB · PNG/JPG/WEBP)</label>
              <div class="adm-asset-box">
                <div class="adm-asset-thumb is-wide" id="admBgPreview">
                  ${b.loginBgUrl ? `<img src="${esc(resolveBrandingAssetUrl(b.loginBgUrl))}" alt="Login Background">` : 'Nền mặc định'}
                </div>
                <div style="display:flex; flex-direction:column; gap:7px; flex:1;">
                  <input type="file" id="admBgFile" accept=".png,.jpg,.jpeg,.webp" style="font-size:12px;">
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-primary" id="admUploadBgBtn">Tải Hình nền lên</button>
                    ${b.loginBgUrl ? '<button type="button" class="btn btn-default" id="admResetBgBtn">Khôi phục mặc định</button>' : ''}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    // Swatch clicks -> live sidebar preview
    panel.querySelectorAll('[data-theme-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        selectedTheme = btn.getAttribute('data-theme-id');
        panel.querySelectorAll('[data-theme-id]').forEach(el => el.classList.toggle('active', el === btn));
        const customBox = document.getElementById('admCustomColorPanel');
        if (customBox) customBox.style.display = selectedTheme === 'custom' ? '' : 'none';
        syncLivePreview();
      });
    });

    // Color picker <-> Hex sync
    panel.querySelectorAll('[data-pick-for]').forEach(picker => {
      const targetId = picker.getAttribute('data-pick-for');
      const txt = document.getElementById(targetId);
      picker.addEventListener('input', () => {
        if (txt) txt.value = picker.value;
        syncLivePreview();
      });
      txt?.addEventListener('input', () => {
        if (/^#[0-9a-fA-F]{6}$/.test(txt.value)) {
          picker.value = txt.value;
          syncLivePreview();
        }
      });
    });

    const brandPicker = document.getElementById('admColBrandPicker');
    const brandInput = document.getElementById('admColBrand');
    brandPicker?.addEventListener('input', () => {
      if (brandInput) brandInput.value = brandPicker.value;
      syncLivePreview();
    });
    brandInput?.addEventListener('input', () => syncLivePreview());

    const overlaySlider = document.getElementById('admBrOverlay');
    const overlayLbl = document.getElementById('admOverlayVal');
    overlaySlider?.addEventListener('input', () => {
      if (overlayLbl) overlayLbl.textContent = `${overlaySlider.value}%`;
    });

    // Save branding form
    document.getElementById('admBrandingForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = {
        appName: (document.getElementById('admBrAppName')?.value || '').trim(),
        appSubtitle: (document.getElementById('admBrAppSub')?.value || '').trim(),
        companyName: (document.getElementById('admBrCompany')?.value || '').trim(),
        browserTitle: (document.getElementById('admBrTitle')?.value || '').trim(),
        loginHeadline: (document.getElementById('admBrHeadline')?.value || '').trim(),
        loginDescription: (document.getElementById('admBrDesc')?.value || '').trim(),
        loginBgOverlay: Number(overlaySlider?.value ?? 32),
        navbarThemeId: selectedTheme,
        customSidebarBg: selectedTheme === 'custom' ? (document.getElementById('admColBg')?.value || '').trim() : null,
        customSidebarText: selectedTheme === 'custom' ? (document.getElementById('admColText')?.value || '').trim() : null,
        customSidebarMuted: selectedTheme === 'custom' ? (document.getElementById('admColMuted')?.value || '').trim() : null,
        customSidebarAccent: selectedTheme === 'custom' ? (document.getElementById('admColAccent')?.value || '').trim() : null,
        customSidebarBorder: selectedTheme === 'custom' ? (document.getElementById('admColBorder')?.value || '').trim() : null,
        customBrandPrimary: (brandInput?.value || '').trim() || null
      };

      const out = await adminRequest('/api/admin/branding', {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      if (!out?.cancelled) {
        toast(out.message, 'success');
        await loadAndApplyPlatformConfig();
      }
    });

    // Upload Logo / Login BG (validated strictly FE + BE)
    const uploadAsset = async (target, inputId, maxMb) => {
      const file = document.getElementById(inputId)?.files?.[0];
      const check = validateUploadFile(file, ['.png', '.jpg', '.jpeg', '.webp']);
      if (!check.ok) {
        toast(check.message, 'warning');
        return;
      }
      if (file.size > maxMb * 1024 * 1024) {
        toast(`Ảnh vượt quá dung lượng tối đa ${maxMb}MB.`, 'warning');
        return;
      }
      const fd = new FormData();
      fd.append('target', target);
      fd.append('file', file);
      const out = await adminRequest('/api/admin/branding/upload', { method: 'POST', body: fd });
      if (!out?.cancelled) {
        toast(out.message, 'success');
        await loadAndApplyPlatformConfig();
        renderBrandingTab(panel);
      }
    };

    document.getElementById('admUploadLogoBtn')?.addEventListener('click', () => uploadAsset('logo', 'admLogoFile', 5));
    document.getElementById('admUploadBgBtn')?.addEventListener('click', () => uploadAsset('loginBg', 'admBgFile', 15));

    const resetAsset = async (target) => {
      const out = await adminRequest(`/api/admin/branding/asset/${target}`, { method: 'DELETE' });
      if (!out?.cancelled) {
        toast(out.message, 'success');
        await loadAndApplyPlatformConfig();
        renderBrandingTab(panel);
      }
    };
    document.getElementById('admResetLogoBtn')?.addEventListener('click', () => resetAsset('logo'));
    document.getElementById('admResetBgBtn')?.addEventListener('click', () => resetAsset('loginBg'));
  } catch (err) {
    if (err.message !== 'ADMIN_ELEVATION_REQUIRED') {
      panel.innerHTML = `<div class="adm-empty">Lỗi tải cấu hình thương hiệu: ${esc(err.message)}</div>`;
    }
  }
}

// =============================================================================
// TAB 5: PAGES VISIBILITY, MAINTENANCE MODE & SIDEBAR MENU ORDER (LIVE API)
// =============================================================================
async function renderNavigationTab(panel) {
  panel.innerHTML = '<div class="xnk-route-loader"><div class="spinner"></div><span>Đang tải cấu hình danh mục &amp; thứ tự menu từ máy chủ...</span></div>';
  try {
    const res = await adminRequest('/api/admin/navigation');
    const data = res?.data || {};
    let nav = data.navigation || {};
    const defaultGroups = Array.isArray(data.defaultGroups) && data.defaultGroups.length ? data.defaultGroups : SIDEBAR_GROUP_CATALOG;
    const defaultPages = Array.isArray(data.defaultPages) && data.defaultPages.length
      ? data.defaultPages
      : MANAGED_PAGES_CATALOG.map(p => ({ tab: p.tab, label: p.label, groupId: SIDEBAR_GROUP_CATALOG.find(g => g.label === p.group)?.id || 'overview', groupLabel: p.group }));

    let selectedGroupFilter = 'ALL';
    let pageSearchQ = '';
    let updatedMeta = data.updatedAt ? `${fmtDateTime(data.updatedAt)} · @${data.updatedBy || 'admin'}` : 'Mặc định hệ thống';

    const syncLocalAndSidebar = async (savedNav, msg) => {
      nav = savedNav || nav;
      updatedMeta = `${fmtDateTime(new Date().toISOString())} · vừa lưu`;
      const freshPub = await loadAndApplyPlatformConfig();
      if (freshPub) {
        applyPlatformConfig({ ...freshPub, navigation: nav });
      }
      applyChromeRbac();
      if (msg) toast(msg, 'success');
    };

    const getOrderedGroupIds = () => {
      const defIds = defaultGroups.map(g => g.id);
      const raw = Array.isArray(nav.groupOrder) && nav.groupOrder.length ? nav.groupOrder : defIds;
      return [...new Set([...raw.filter(id => defIds.includes(id)), ...defIds])];
    };

    const getOrderedPagesForGroup = (gid) => {
      const groupPages = defaultPages.filter(p => p.groupId === gid);
      const customOrder = nav.itemOrder?.[gid];
      if (!Array.isArray(customOrder) || !customOrder.length) return groupPages;
      const byTab = new Map(groupPages.map(p => [p.tab, p]));
      const out = [];
      customOrder.forEach(t => { if (byTab.has(t)) { out.push(byTab.get(t)); byTab.delete(t); } });
      byTab.forEach(p => out.push(p));
      return out;
    };

    const draw = () => {
      const groupOrder = getOrderedGroupIds();
      const hiddenGroups = new Set((nav.hiddenGroups || []).map(x => String(x).toLowerCase()));
      const hiddenTabs = new Set((nav.hiddenTabs || []).map(x => String(x).toLowerCase()));
      const maintTabs = new Set((nav.maintenanceTabs || []).map(x => String(x).toLowerCase()));
      const groupLabels = nav.groupLabels || {};
      const pageLabels = nav.pageLabels || {};
      const maintMsg = nav.maintenanceMessage || 'Phân hệ này đang được Quản trị viên bảo trì định kỳ. Vui lòng quay lại sau.';

      const defaultGroupLabel = (gid) => defaultGroups.find(g => g.id === gid)?.label || gid;

      // Build ordered page list respecting BOTH group order & item order inside each group
      const q = pageSearchQ.trim().toLowerCase();
      const visibleGroupsForPages = selectedGroupFilter === 'ALL' ? groupOrder : [selectedGroupFilter];
      const pageRows = [];
      visibleGroupsForPages.forEach(gid => {
        const gPages = getOrderedPagesForGroup(gid);
        gPages.forEach((p, pIdx) => {
          const curLabel = pageLabels[p.tab] || p.label;
          if (q && !curLabel.toLowerCase().includes(q) && !p.tab.toLowerCase().includes(q) && !defaultGroupLabel(gid).toLowerCase().includes(q)) {
            return;
          }
          pageRows.push({ ...p, gid, gLabel: groupLabels[gid] || defaultGroupLabel(gid), curLabel, pIdx, groupLen: gPages.length });
        });
      });

      panel.innerHTML = `
        <div class="adm-grid-2">
          <!-- LEFT: SIDEBAR GROUP ORDER, RENAME & HIDE -->
          <div class="adm-card">
            <div class="adm-card-head">
              <div>
                <h3 class="adm-card-title">1. Thứ tự &amp; Nhóm Danh mục Sidebar</h3>
                <div style="font-size:11.5px; color:var(--text-muted); margin-top:2px;">Lưu tức thì qua API · Cập nhật: ${esc(updatedMeta)}</div>
              </div>
              <button type="button" class="adm-btn-xs is-danger" id="admResetNavApiBtn">Khôi phục mặc định</button>
            </div>
            <div class="adm-card-body">
              <div class="adm-hint">Kéo-thả hoặc bấm <strong>↑ / ↓</strong> để đổi thứ tự nhóm trên thanh menu trái (tự động gọi API lưu vào PostgreSQL &amp; cập nhật Sidebar ngay). Nhóm <strong>QUẢN TRỊ ADMIN</strong> luôn cố định ở cuối.</div>

              <div class="adm-order-list" id="admGroupOrderList">
                ${groupOrder.map((gid, idx) => {
                  const isHid = hiddenGroups.has(gid);
                  const curName = groupLabels[gid] || defaultGroupLabel(gid);
                  return `
                    <div class="adm-order-row" draggable="true" data-drag-group="${esc(gid)}" data-drag-idx="${idx}">
                      <div style="display:flex; align-items:center; gap:7px; min-width:0; flex:1;">
                        <span class="adm-drag-handle" title="Kéo thả để đổi vị trí">⋮⋮</span>
                        <span class="adm-order-idx">${idx + 1}</span>
                        <input type="text" class="adm-inline-label-input" data-group-label="${esc(gid)}" value="${esc(curName)}" maxlength="40" title="Sửa tên nhóm menu (Enter hoặc rời ô để lưu)">
                        ${isHid ? '<span class="adm-badge is-muted">Đang ẩn</span>' : ''}
                      </div>
                      <div style="display:flex; align-items:center; gap:5px; flex-shrink:0;">
                        <label class="adm-toggle-label" style="font-size:11px;" title="Ẩn toàn bộ nhóm này với người dùng thường">
                          <input type="checkbox" data-hide-group="${esc(gid)}" ${isHid ? 'checked' : ''}> Ẩn
                        </label>
                        <button type="button" class="adm-btn-xs" data-mv-up="${idx}" ${idx === 0 ? 'disabled' : ''} title="Đưa lên">↑</button>
                        <button type="button" class="adm-btn-xs" data-mv-dn="${idx}" ${idx === groupOrder.length - 1 ? 'disabled' : ''} title="Đưa xuống">↓</button>
                      </div>
                    </div>
                  `;
                }).join('')}
              </div>

              <div class="adm-field" style="margin-top:8px; padding-top:10px; border-top:1px solid var(--border-color);">
                <label for="admMaintMsgInput">Thông báo hiển thị khi người dùng vào trang đang Bảo trì (FE + API 503)</label>
                <textarea id="admMaintMsgInput" class="adm-textarea" maxlength="300">${esc(maintMsg)}</textarea>
                <div style="display:flex; justify-content:flex-end; margin-top:4px;">
                  <button type="button" class="btn btn-primary" id="admSaveNavFullBtn">Lưu Thông báo Bảo trì &amp; Đồng bộ Toàn bộ</button>
                </div>
              </div>
            </div>
          </div>

          <!-- RIGHT: PER-PAGE ORDERING, RENAME, HIDE & MAINTENANCE (503) -->
          <div class="adm-card">
            <div class="adm-card-head">
              <h3 class="adm-card-title">2. Quản lý Trang con &amp; Thứ tự trong Nhóm (${pageRows.length})</h3>
              <div class="adm-filter-bar">
                <select id="admNavGroupFilter" class="adm-select" style="min-width:140px;">
                  <option value="ALL" ${selectedGroupFilter === 'ALL' ? 'selected' : ''}>Tất cả nhóm (${defaultPages.length})</option>
                  ${groupOrder.map(gid => `<option value="${esc(gid)}" ${selectedGroupFilter === gid ? 'selected' : ''}>${esc(groupLabels[gid] || defaultGroupLabel(gid))}</option>`).join('')}
                </select>
                <input type="text" id="admNavPageSearch" class="adm-input" style="min-width:140px;" placeholder="Tìm tên trang, /route..." value="${esc(pageSearchQ)}">
              </div>
            </div>
            <div style="padding:8px 14px; font-size:11.5px; color:var(--text-muted); border-bottom:1px solid var(--border-color); background:var(--bg-subtle);">
              Bật <strong>Ẩn</strong> sẽ ẩn trang khỏi menu user thường; bật <strong>Bảo trì</strong> sẽ chặn cả giao diện lẫn API Backend (<code>HTTP 503</code>). Admin luôn thấy huy hiệu <code>Ẩn</code> / <code>BT</code> trên Sidebar để theo dõi.
            </div>
            <div class="adm-table-wrap" style="max-height:610px; overflow:auto;">
              <table class="adm-table">
                <thead>
                  <tr>
                    <th>Trang &amp; Nhãn hiển thị</th>
                    <th style="text-align:center;">Thứ tự</th>
                    <th style="text-align:center;">Ẩn</th>
                    <th style="text-align:center;">Bảo trì</th>
                  </tr>
                </thead>
                <tbody>
                  ${pageRows.length ? pageRows.map(p => `
                    <tr>
                      <td>
                        <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                          <input type="text" class="adm-inline-label-input" style="max-width:210px;" data-page-label="${esc(p.tab)}" value="${esc(p.curLabel)}" maxlength="50" title="Nhấn Enter hoặc rời ô để lưu tên mới">
                          <span class="adm-badge is-muted" style="font-size:10px;">${esc(p.gLabel)}</span>
                        </div>
                        <div class="adm-mono" style="font-size:11px; color:var(--text-muted); margin-top:2px;">/${esc(p.tab)}</div>
                      </td>
                      <td style="text-align:center; white-space:nowrap;">
                        <button type="button" class="adm-btn-xs" data-pmv-up="${esc(p.gid)}:${p.pIdx}" ${p.pIdx === 0 ? 'disabled' : ''} title="Đưa trang lên trong nhóm">↑</button>
                        <button type="button" class="adm-btn-xs" data-pmv-dn="${esc(p.gid)}:${p.pIdx}" ${p.pIdx >= p.groupLen - 1 ? 'disabled' : ''} title="Đưa trang xuống trong nhóm">↓</button>
                      </td>
                      <td style="text-align:center;">
                        <input type="checkbox" data-hide-tab="${esc(p.tab)}" ${hiddenTabs.has(p.tab) ? 'checked' : ''} style="width:15px; height:15px; accent-color:var(--brand-primary); cursor:pointer;">
                      </td>
                      <td style="text-align:center;">
                        <input type="checkbox" data-maint-tab="${esc(p.tab)}" ${maintTabs.has(p.tab) ? 'checked' : ''} style="width:15px; height:15px; accent-color:#6d28d9; cursor:pointer;">
                      </td>
                    </tr>
                  `).join('') : '<tr><td colspan="4" class="adm-empty">Không có trang nào khớp từ khóa lọc.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      `;

      // Helper to save group order immediately via PATCH /api/admin/navigation/order
      const saveGroupOrderNow = async (nextOrder) => {
        const out = await adminRequest('/api/admin/navigation/order', {
          method: 'PATCH',
          body: JSON.stringify({ groupOrder: nextOrder })
        });
        if (!out?.cancelled && out?.data) {
          await syncLocalAndSidebar(out.data, 'Đã lưu thứ tự nhóm menu!');
          draw();
        }
      };

      // Up / Down buttons for groups -> live API call
      panel.querySelectorAll('[data-mv-up]').forEach(btn => {
        btn.addEventListener('click', () => {
          const i = Number(btn.getAttribute('data-mv-up'));
          const next = [...groupOrder];
          if (i > 0) {
            [next[i - 1], next[i]] = [next[i], next[i - 1]];
            saveGroupOrderNow(next);
          }
        });
      });

      panel.querySelectorAll('[data-mv-dn]').forEach(btn => {
        btn.addEventListener('click', () => {
          const i = Number(btn.getAttribute('data-mv-dn'));
          const next = [...groupOrder];
          if (i < next.length - 1) {
            [next[i + 1], next[i]] = [next[i], next[i + 1]];
            saveGroupOrderNow(next);
          }
        });
      });

      // HTML5 Drag & Drop reordering for groups -> live API call
      let dragFromIdx = -1;
      panel.querySelectorAll('[data-drag-group]').forEach(row => {
        row.addEventListener('dragstart', (e) => {
          if (e.target && e.target.tagName === 'INPUT') { e.preventDefault(); return; }
          dragFromIdx = Number(row.getAttribute('data-drag-idx'));
          row.classList.add('is-dragging');
          e.dataTransfer.effectAllowed = 'move';
        });
        row.addEventListener('dragend', () => {
          row.classList.remove('is-dragging');
          panel.querySelectorAll('.is-drop-over').forEach(el => el.classList.remove('is-drop-over'));
        });
        row.addEventListener('dragover', (e) => {
          e.preventDefault();
          row.classList.add('is-drop-over');
        });
        row.addEventListener('dragleave', () => row.classList.remove('is-drop-over'));
        row.addEventListener('drop', (e) => {
          e.preventDefault();
          row.classList.remove('is-drop-over');
          const toIdx = Number(row.getAttribute('data-drag-idx'));
          if (dragFromIdx >= 0 && toIdx >= 0 && dragFromIdx !== toIdx) {
            const next = [...groupOrder];
            const [moved] = next.splice(dragFromIdx, 1);
            next.splice(toIdx, 0, moved);
            saveGroupOrderNow(next);
          }
          dragFromIdx = -1;
        });
      });

      // Rename group -> PATCH /api/admin/navigation/group
      panel.querySelectorAll('[data-group-label]').forEach(inp => {
        const gid = inp.getAttribute('data-group-label');
        const initialVal = inp.value;
        const commitLabel = async () => {
          const nextVal = inp.value.trim();
          if (nextVal === initialVal) return;
          const out = await adminRequest('/api/admin/navigation/group', {
            method: 'PATCH',
            body: JSON.stringify({ groupId: gid, label: nextVal === defaultGroupLabel(gid) ? '' : nextVal })
          });
          if (!out?.cancelled && out?.data) {
            await syncLocalAndSidebar(out.data, `Đã đổi tên nhóm "${nextVal || defaultGroupLabel(gid)}"!`);
            draw();
          }
        };
        inp.addEventListener('blur', commitLabel);
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
      });

      // Hide/show group -> PATCH /api/admin/navigation/group
      panel.querySelectorAll('[data-hide-group]').forEach(cb => {
        cb.addEventListener('change', async () => {
          const gid = cb.getAttribute('data-hide-group');
          const out = await adminRequest('/api/admin/navigation/group', {
            method: 'PATCH',
            body: JSON.stringify({ groupId: gid, hidden: cb.checked })
          });
          if (!out?.cancelled && out?.data) {
            await syncLocalAndSidebar(out.data, cb.checked ? `Đã ẩn nhóm "${defaultGroupLabel(gid)}" với user thường.` : `Đã hiển thị lại nhóm "${defaultGroupLabel(gid)}".`);
            draw();
          }
        });
      });

      // Reorder individual pages inside their group -> PATCH /api/admin/navigation/order
      const movePageInGroup = async (gid, fromIdx, delta) => {
        const pagesInGrp = getOrderedPagesForGroup(gid).map(p => p.tab);
        const toIdx = fromIdx + delta;
        if (toIdx < 0 || toIdx >= pagesInGrp.length) return;
        [pagesInGrp[fromIdx], pagesInGrp[toIdx]] = [pagesInGrp[toIdx], pagesInGrp[fromIdx]];
        const out = await adminRequest('/api/admin/navigation/order', {
          method: 'PATCH',
          body: JSON.stringify({ itemOrder: { [gid]: pagesInGrp } })
        });
        if (!out?.cancelled && out?.data) {
          await syncLocalAndSidebar(out.data, 'Đã cập nhật thứ tự trang con!');
          draw();
        }
      };

      panel.querySelectorAll('[data-pmv-up]').forEach(btn => {
        btn.addEventListener('click', () => {
          const [gid, idxStr] = btn.getAttribute('data-pmv-up').split(':');
          movePageInGroup(gid, Number(idxStr), -1);
        });
      });
      panel.querySelectorAll('[data-pmv-dn]').forEach(btn => {
        btn.addEventListener('click', () => {
          const [gid, idxStr] = btn.getAttribute('data-pmv-dn').split(':');
          movePageInGroup(gid, Number(idxStr), 1);
        });
      });

      // Rename page -> PATCH /api/admin/navigation/page
      panel.querySelectorAll('[data-page-label]').forEach(inp => {
        const tab = inp.getAttribute('data-page-label');
        const initialVal = inp.value;
        const defPageLbl = defaultPages.find(p => p.tab === tab)?.label || tab;
        const commitPageLabel = async () => {
          const nextVal = inp.value.trim();
          if (nextVal === initialVal) return;
          const out = await adminRequest('/api/admin/navigation/page', {
            method: 'PATCH',
            body: JSON.stringify({ tab, label: nextVal === defPageLbl ? '' : nextVal })
          });
          if (!out?.cancelled && out?.data) {
            await syncLocalAndSidebar(out.data, `Đã đổi tên trang "/${tab}"!`);
            draw();
          }
        };
        inp.addEventListener('blur', commitPageLabel);
        inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); inp.blur(); } });
      });

      // Instant Toggle Hide Page -> PATCH /api/admin/navigation/page
      panel.querySelectorAll('[data-hide-tab]').forEach(cb => {
        cb.addEventListener('change', async () => {
          const tab = cb.getAttribute('data-hide-tab');
          const out = await adminRequest('/api/admin/navigation/page', {
            method: 'PATCH',
            body: JSON.stringify({ tab, hidden: cb.checked })
          });
          if (!out?.cancelled && out?.data) {
            await syncLocalAndSidebar(out.data, cb.checked ? `Đã ẩn trang "/${tab}" khỏi menu user thường.` : `Đã hiển thị lại trang "/${tab}".`);
            draw();
          }
        });
      });

      // Instant Toggle Maintenance Page (FE + BE 503) -> PATCH /api/admin/navigation/page
      panel.querySelectorAll('[data-maint-tab]').forEach(cb => {
        cb.addEventListener('change', async () => {
          const tab = cb.getAttribute('data-maint-tab');
          const out = await adminRequest('/api/admin/navigation/page', {
            method: 'PATCH',
            body: JSON.stringify({ tab, maintenance: cb.checked })
          });
          if (!out?.cancelled && out?.data) {
            await syncLocalAndSidebar(out.data, cb.checked ? `Đã bật Bảo trì (chặn API 503) cho "/${tab}".` : `Đã mở lại hoạt động cho "/${tab}".`);
            draw();
          }
        });
      });

      // Filters
      document.getElementById('admNavGroupFilter')?.addEventListener('change', (e) => {
        selectedGroupFilter = e.target.value;
        draw();
      });
      document.getElementById('admNavPageSearch')?.addEventListener('input', (e) => {
        pageSearchQ = e.target.value;
        draw();
        const el = document.getElementById('admNavPageSearch');
        el?.focus();
        el?.setSelectionRange(pageSearchQ.length, pageSearchQ.length);
      });

      // Full Save (Maintenance message + full sync) -> PUT /api/admin/navigation
      document.getElementById('admSaveNavFullBtn')?.addEventListener('click', async () => {
        const nextMsg = (document.getElementById('admMaintMsgInput')?.value || '').trim();
        const out = await adminRequest('/api/admin/navigation', {
          method: 'PUT',
          body: JSON.stringify({
            ...nav,
            groupOrder,
            maintenanceMessage: nextMsg
          })
        });
        if (!out?.cancelled && out?.data) {
          await syncLocalAndSidebar(out.data, out.message || 'Đã lưu toàn bộ cấu hình menu & trang!');
          draw();
        }
      });

      // Reset to Factory Defaults -> POST /api/admin/navigation/reset
      document.getElementById('admResetNavApiBtn')?.addEventListener('click', async () => {
        const ok = await showConfirm({
          title: 'Khôi phục Menu Mặc định',
          message: 'Đặt lại toàn bộ thứ tự nhóm, thứ tự trang con, nhãn tùy chỉnh, trạng thái ẩn và chế độ bảo trì về mặc định?',
          type: 'warning',
          confirmText: 'Khôi phục ngay',
          cancelText: 'Hủy'
        });
        if (!ok) return;
        const out = await adminRequest('/api/admin/navigation/reset', { method: 'POST' });
        if (!out?.cancelled && out?.data) {
          await syncLocalAndSidebar(out.data, out.message);
          draw();
        }
      });
    };

    draw();
  } catch (err) {
    if (err.message !== 'ADMIN_ELEVATION_REQUIRED') {
      panel.innerHTML = `<div class="adm-empty">Lỗi tải cấu hình menu: ${esc(err.message)}</div>`;
    }
  }
}

// =============================================================================
// TAB 6: PUSH BROADCAST ANNOUNCEMENTS
// =============================================================================
async function renderAnnouncementsTab(panel) {
  panel.innerHTML = '<div class="xnk-route-loader"><div class="spinner"></div><span>Đang tải danh sách thông báo đẩy...</span></div>';
  try {
    const res = await adminRequest('/api/admin/announcements');
    const items = res?.data || [];

    panel.innerHTML = `
      <div class="adm-grid-2">
        <div class="adm-card">
          <div class="adm-card-head"><h3 class="adm-card-title">Đẩy Thông báo Mới tới Người dùng (Push Broadcast)</h3></div>
          <form id="admAnnForm" class="adm-card-body">
            <div class="adm-field">
              <label for="admAnnTitle">Tiêu đề thông báo *</label>
              <input id="admAnnTitle" class="adm-input" maxlength="200" placeholder="VD: Thông báo nâng cấp hệ thống lúc 22:00 tối nay" required>
            </div>
            <div class="adm-grid-2">
              <div class="adm-field">
                <label for="admAnnSev">Mức độ hiển thị</label>
                <select id="admAnnSev" class="adm-select">
                  <option value="info">Thông báo (Xanh)</option>
                  <option value="warning">Lưu ý (Vàng cam)</option>
                  <option value="urgent">Khẩn cấp (Đỏ)</option>
                  <option value="maintenance">Bảo trì (Tím)</option>
                </select>
              </div>
              <div class="adm-field">
                <label for="admAnnRole">Đối tượng nhận</label>
                <select id="admAnnRole" class="adm-select">
                  <option value="ALL">Toàn bộ người dùng</option>
                  <option value="Accountant">Kế toán</option>
                  <option value="ImportExport">Xuất nhập khẩu</option>
                  <option value="Staff">Nhân viên</option>
                  <option value="Worker">Người lao động</option>
                  <option value="Admin">Chỉ Admin</option>
                </select>
              </div>
            </div>
            <div class="adm-field">
              <label for="admAnnMsg">Nội dung chi tiết *</label>
              <textarea id="admAnnMsg" class="adm-textarea" maxlength="2000" placeholder="Nhập nội dung thông báo sẽ hiển thị trên thanh đầu trang làm việc..." required></textarea>
            </div>
            <div class="adm-grid-2">
              <div class="adm-field">
                <label for="admAnnExp">Tự động ẩn sau (tùy chọn)</label>
                <input type="datetime-local" id="admAnnExp" class="adm-input">
              </div>
              <div class="adm-field" style="justify-content:flex-end;">
                <label class="adm-toggle-label" style="height:36px;">
                  <input type="checkbox" id="admAnnPin"> Ghim cố định (không cho người dùng tắt)
                </label>
              </div>
            </div>
            <div style="display:flex; justify-content:flex-end;">
              <button type="submit" class="btn btn-primary">Đẩy Thông báo ngay</button>
            </div>
          </form>
        </div>

        <div class="adm-card">
          <div class="adm-card-head"><h3 class="adm-card-title">Lịch sử Thông báo Hệ thống (${items.length})</h3></div>
          <div class="adm-table-wrap" style="max-height:460px; overflow:auto;">
            <table class="adm-table">
              <thead><tr><th>Tiêu đề &amp; Nội dung</th><th>Đối tượng</th><th>Trạng thái</th><th style="text-align:right;">Thao tác</th></tr></thead>
              <tbody>
                ${items.length ? items.map(a => `
                  <tr>
                    <td>
                      <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                        <span class="adm-badge ${a.severity === 'urgent' ? 'is-danger' : a.severity === 'warning' ? 'is-warn' : a.severity === 'maintenance' ? 'is-purple' : 'is-info'}">${esc(a.severity)}</span>
                        <strong>${esc(a.title)}</strong>
                        ${a.isPinned ? '<span class="adm-badge is-muted">Ghim</span>' : ''}
                      </div>
                      <div style="font-size:12px; color:var(--text-muted); margin-top:3px;">${esc(a.message)}</div>
                    </td>
                    <td style="white-space:nowrap;">${esc(a.targetRole === 'ALL' ? 'Tất cả' : getRoleDisplayLabel(a.targetRole))}</td>
                    <td>${a.isActive ? '<span class="adm-badge is-ok">Đang phát</span>' : '<span class="adm-badge is-muted">Đã tắt</span>'}</td>
                    <td style="text-align:right;">
                      <div class="adm-row-actions">
                        <button type="button" class="adm-btn-xs" data-ann-toggle="${esc(a.id)}">${a.isActive ? 'Tắt' : 'Bật'}</button>
                        <button type="button" class="adm-btn-xs is-danger" data-ann-del="${esc(a.id)}">Xóa</button>
                      </div>
                    </td>
                  </tr>
                `).join('') : '<tr><td colspan="4" class="adm-empty">Chưa có thông báo đẩy nào.</td></tr>'}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    document.getElementById('admAnnForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = (document.getElementById('admAnnTitle')?.value || '').trim();
      const message = (document.getElementById('admAnnMsg')?.value || '').trim();
      const expRaw = document.getElementById('admAnnExp')?.value;
      if (title.length < 3 || message.length < 5) {
        toast('Tiêu đề (≥ 3 ký tự) và nội dung (≥ 5 ký tự) không được để trống.', 'warning');
        return;
      }
      const out = await adminRequest('/api/admin/announcements', {
        method: 'POST',
        body: JSON.stringify({
          title,
          message,
          severity: document.getElementById('admAnnSev')?.value || 'info',
          targetRole: document.getElementById('admAnnRole')?.value || 'ALL',
          isPinned: Boolean(document.getElementById('admAnnPin')?.checked),
          isActive: true,
          expiresAt: expRaw ? new Date(expRaw).toISOString() : null
        })
      });
      if (!out?.cancelled) {
        toast(out.message, 'success');
        await loadAndRenderAnnouncements();
        renderAnnouncementsTab(panel);
      }
    });

    panel.querySelectorAll('[data-ann-toggle]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const out = await adminRequest(`/api/admin/announcements/${btn.getAttribute('data-ann-toggle')}/toggle`, { method: 'PATCH' });
        if (!out?.cancelled) {
          toast(out.message, 'success');
          await loadAndRenderAnnouncements();
          renderAnnouncementsTab(panel);
        }
      });
    });

    panel.querySelectorAll('[data-ann-del]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const ok = await showConfirm({
          title: 'Xóa thông báo hệ thống',
          message: 'Bạn có chắc muốn xóa vĩnh viễn thông báo này?',
          type: 'danger',
          confirmText: 'Xóa',
          cancelText: 'Hủy'
        });
        if (!ok) return;
        const out = await adminRequest(`/api/admin/announcements/${btn.getAttribute('data-ann-del')}`, { method: 'DELETE' });
        if (!out?.cancelled) {
          toast(out.message, 'success');
          await loadAndRenderAnnouncements();
          renderAnnouncementsTab(panel);
        }
      });
    });
  } catch (err) {
    if (err.message !== 'ADMIN_ELEVATION_REQUIRED') {
      panel.innerHTML = `<div class="adm-empty">Lỗi tải thông báo: ${esc(err.message)}</div>`;
    }
  }
}

// =============================================================================
// TAB 6B: ANDROID FCM PUSH NOTIFICATIONS (SCHEDULE, RULES & FIREBASE SETUP)
// =============================================================================
async function renderFcmPushTab(panel) {
  panel.innerHTML = '<div class="xnk-route-loader"><div class="spinner"></div><span>Đang tải cấu hình thông báo đẩy Android (FCM)...</span></div>';
  try {
    const res = await adminRequest('/api/admin/fcm/status');
    const d = res?.data || {};
    const cred = d.credentials || {};
    const cfg = d.config || {};
    const devices = d.devices || [];
    const logs = d.logs || [];

    const scheduleTimes = Array.isArray(cfg.scheduleTimes) && cfg.scheduleTimes.length
      ? [...cfg.scheduleTimes]
      : ['08:00', '13:00'];
    const etaDays = new Set(Array.isArray(cfg.etaDaysBefore) ? cfg.etaDaysBefore.map(Number) : [3, 2, 1]);
    const roles = new Set(Array.isArray(cfg.targetRoles) && cfg.targetRoles.length ? cfg.targetRoles : ['ALL']);
    const isAllRoles = roles.has('ALL');
    const etaPresets = [7, 5, 3, 2, 1];
    const roleOptions = [
      { id: 'ALL', label: 'Tất cả người dùng' },
      { id: 'Admin', label: 'Admin' },
      { id: 'ImportExport', label: 'Xuất nhập khẩu' },
      { id: 'Accountant', label: 'Kế toán' },
      { id: 'Staff', label: 'Nhân viên' },
      { id: 'Worker', label: 'Người lao động' }
    ];

    const ruleLabel = (rt) => {
      if (!rt) return 'Khác';
      if (rt.startsWith('eta_') && rt.endsWith('d')) return `Sắp cập (${rt.slice(4, -1)} ngày)`;
      switch (rt) {
        case 'eta_upcoming': return 'Sắp cập cảng';
        case 'eta_arrived': return 'Đã cập cảng';
        case 'eta_overdue': return 'Quá hạn ETA';
        case 'missing_docs': return 'Thiếu chứng từ';
        case 'incomplete_shipment': return 'Chưa hoàn thành';
        case 'manual_test': return 'Push Test';
        case 'scheduled_noop': return 'Quét định kỳ (0)';
        default: return rt;
      }
    };

    panel.innerHTML = `
      <div class="adm-grid-2">
        <div class="adm-card">
          <div class="adm-card-head">
            <h3 class="adm-card-title">1. Lịch gửi &amp; Quy tắc Cảnh báo Android (FCM)</h3>
            <span class="adm-badge ${cfg.enabled ? 'is-ok' : 'is-muted'}">${cfg.enabled ? 'Đang bật tự động' : 'Đang tắt'}</span>
          </div>
          <form id="admFcmConfigForm" class="adm-card-body">
            <label class="adm-toggle-label">
              <input type="checkbox" id="fcmEnabled" ${cfg.enabled ? 'checked' : ''}>
              <strong>Bật tự động gửi Push Notification về app Android (giờ Việt Nam)</strong>
            </label>

            <div class="adm-field">
              <label>Khung giờ gửi tự động mỗi ngày (VD: 08:00 và 13:00)</label>
              <div id="fcmTimeChips" style="display:flex; flex-wrap:wrap; gap:6px; margin-bottom:6px;"></div>
              <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                <input type="time" id="fcmNewTime" class="adm-input" style="width:140px;" value="08:00">
                <button type="button" id="btnFcmAddTime" class="btn btn-secondary">+ Thêm giờ gửi</button>
                <span style="font-size:12px; color:var(--text-muted);">Mỗi khung giờ chỉ gửi 1 lần/ngày (tối đa 8 khung giờ).</span>
              </div>
            </div>

            <div class="adm-field">
              <label>Báo trước ngày dự kiến cập cảng (ETA)</label>
              <div style="display:flex; flex-wrap:wrap; gap:10px;">
                ${etaPresets.map(day => `
                  <label class="adm-toggle-label" style="padding:4px 10px; border:1px solid var(--border-color); border-radius:6px; background:var(--bg-subtle);">
                    <input type="checkbox" name="fcmEtaDay" value="${day}" ${etaDays.has(day) ? 'checked' : ''}>
                    <span>Còn ${day} ngày</span>
                  </label>
                `).join('')}
              </div>
            </div>

            <div class="adm-field">
              <label>Các loại cảnh báo lô hàng cần đẩy về điện thoại</label>
              <div style="display:flex; flex-direction:column; gap:7px;">
                <label class="adm-toggle-label">
                  <input type="checkbox" id="fcmNotifyArrived" ${cfg.notifyOnArrivalDay !== false ? 'checked' : ''}>
                  <span><strong>Lô hàng đã cập cảng</strong> (đúng ngày ETA hoặc trạng thái Đã cập cảng)</span>
                </label>
                <label class="adm-toggle-label">
                  <input type="checkbox" id="fcmNotifyOverdue" ${cfg.notifyOverdueEta !== false ? 'checked' : ''}>
                  <span><strong>Lô hàng quá hạn ETA</strong> nhưng chưa hoàn thành / chốt sổ</span>
                </label>
                <label class="adm-toggle-label">
                  <input type="checkbox" id="fcmNotifyMissingDocs" ${cfg.notifyMissingDocs !== false ? 'checked' : ''}>
                  <span><strong>Lô hàng còn thiếu chứng từ</strong> (Hàng hóa, ETA, Invoice, B/L, Tờ khai HQ, C/O)</span>
                </label>
                <label class="adm-toggle-label">
                  <input type="checkbox" id="fcmNotifyIncomplete" ${cfg.notifyIncompleteShipment !== false ? 'checked' : ''}>
                  <span><strong>Nhắc lô hàng chưa hoàn thành</strong> (tổng hợp các lô đang mở chưa chốt sổ)</span>
                </label>
              </div>
            </div>

            <div class="adm-grid-2">
              <label class="adm-toggle-label">
                <input type="checkbox" id="fcmGroupDigest" ${cfg.groupDigestMode ? 'checked' : ''}>
                <span>Gộp tin theo nhóm (tránh gửi nhiều thông báo rời)</span>
              </label>
              <label class="adm-toggle-label">
                <input type="checkbox" id="fcmQuietWeekends" ${cfg.quietWeekends ? 'checked' : ''}>
                <span>Tạm ngưng gửi Thứ 7 &amp; Chủ nhật</span>
              </label>
            </div>

            <div class="adm-field">
              <label>Đối tượng nhận thông báo Android</label>
              <div style="display:flex; flex-wrap:wrap; gap:8px;">
                ${roleOptions.map(r => `
                  <label class="adm-toggle-label" style="padding:4px 9px; border:1px solid var(--border-color); border-radius:6px;">
                    <input type="checkbox" name="fcmTargetRole" value="${r.id}" ${r.id === 'ALL' ? (isAllRoles ? 'checked' : '') : (!isAllRoles && roles.has(r.id) ? 'checked' : '')}>
                    <span>${esc(r.label)}</span>
                  </label>
                `).join('')}
              </div>
            </div>

            ${cfg.lastRunSummary ? `
              <div style="font-size:12px; color:var(--text-muted); padding:8px 10px; border-radius:6px; background:var(--bg-subtle); border:1px solid var(--border-color);">
                Lần chạy gần nhất (${fmtDateTime(cfg.lastRunAt)}): <strong>${esc(cfg.lastRunSummary)}</strong>
              </div>
            ` : ''}

            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap; margin-top:4px;">
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="button" id="btnFcmPreview" class="btn btn-secondary">Xem trước lô sẽ báo</button>
                <button type="button" id="btnFcmRunNow" class="btn btn-secondary">Chạy gửi ngay</button>
              </div>
              <button type="submit" class="btn btn-primary">Lưu cấu hình FCM</button>
            </div>
            <div id="fcmPreviewBox" style="display:none; margin-top:8px;"></div>
          </form>
        </div>

        <div style="display:flex; flex-direction:column; gap:14px;">
          <div class="adm-card">
            <div class="adm-card-head">
              <h3 class="adm-card-title">2. Kết nối Firebase Service Account &amp; Push Test</h3>
              <span class="adm-badge ${cred.configured ? 'is-ok' : 'is-warn'}">${cred.configured ? 'Đã kết nối' : 'Chưa cấu hình'}</span>
            </div>
            <div class="adm-card-body">
              ${cred.configured ? `
                <div style="font-size:12.5px; line-height:1.6; padding:9px 11px; border-radius:7px; background:var(--bg-subtle); border:1px solid var(--border-color);">
                  <div><strong>Firebase Project ID:</strong> <code>${esc(cred.projectId)}</code></div>
                  <div><strong>Service Account:</strong> <code style="word-break:break-all;">${esc(cred.clientEmail)}</code></div>
                  <div><strong>Thiết bị Android đang hoạt động:</strong> <span class="adm-badge is-info">${devices.length} thiết bị</span></div>
                </div>
              ` : `
                <div style="font-size:12.5px; color:var(--text-muted); padding:9px 11px; border-radius:7px; background:var(--bg-subtle); border:1px dashed var(--border-color);">
                  Chưa nạp khóa Firebase. Vào <strong>Firebase Console → Project Settings → Service accounts → Generate new private key</strong> để tải file <code>.json</code> rồi nạp vào đây.
                  ${cred.error ? `<div style="color:var(--amis-red); margin-top:4px;">${esc(cred.error)}</div>` : ''}
                </div>
              `}

              <div class="adm-field">
                <label for="fcmCredFile">Nạp file Firebase Service Account (.json) — yêu cầu xác nhận PIN Admin</label>
                <div style="display:flex; gap:8px; align-items:center; flex-wrap:wrap;">
                  <input type="file" id="fcmCredFile" accept=".json,application/json" class="adm-input" style="flex:1; min-width:180px;">
                  <button type="button" id="btnFcmUploadCred" class="btn btn-primary">Lưu khóa Firebase</button>
                </div>
                <span style="font-size:11.5px; color:var(--text-muted);">Khóa chỉ lưu cục bộ trong thư mục <code>secrets/</code> trên server (chmod 600), không bao giờ gửi lại ra trình duyệt.</span>
              </div>

              <div style="border-top:1px solid var(--border-color); padding-top:10px; display:flex; flex-direction:column; gap:8px;">
                <div style="font-size:12.5px; font-weight:600;">Gửi thử thông báo Push Test ngay tới Android</div>
                <div class="adm-grid-2">
                  <input id="fcmTestTitle" class="adm-input" maxlength="140" placeholder="Tiêu đề (mặc định: Kiểm tra IMEX N)">
                  <input id="fcmTestBody" class="adm-input" maxlength="300" placeholder="Nội dung test (tùy chọn)">
                </div>
                <div style="display:flex; justify-content:flex-end;">
                  <button type="button" id="btnFcmSendTest" class="btn btn-secondary" ${!cred.configured ? 'disabled' : ''}>Gửi Push Test (${devices.length} máy)</button>
                </div>
              </div>
            </div>
          </div>

          <div class="adm-card">
            <div class="adm-card-head">
              <h3 class="adm-card-title">3. Thiết bị Android đang đăng ký (${devices.length})</h3>
            </div>
            <div class="adm-table-wrap" style="max-height:220px; overflow:auto;">
              <table class="adm-table">
                <thead><tr><th>Tài khoản</th><th>Vai trò</th><th>Thiết bị / App</th><th>Hoạt động cuối</th></tr></thead>
                <tbody>
                  ${devices.length ? devices.map(dev => `
                    <tr>
                      <td><strong>${esc(dev.fullName || dev.username)}</strong><div style="font-size:11px; color:var(--text-muted);">${esc(dev.username)}</div></td>
                      <td>${esc(getRoleDisplayLabel(dev.roleName))}</td>
                      <td>${esc(dev.deviceName || dev.platform)} ${dev.appVersion ? `<span class="adm-badge is-muted">v${esc(dev.appVersion)}</span>` : ''}</td>
                      <td style="white-space:nowrap; font-size:12px;">${fmtDateTime(dev.lastSeenAt)}</td>
                    </tr>
                  `).join('') : '<tr><td colspan="4" class="adm-empty">Chưa có thiết bị Android nào đăng nhập và đăng ký FCM.</td></tr>'}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>

      <div class="adm-card" style="margin-top:14px;">
        <div class="adm-card-head">
          <h3 class="adm-card-title">4. Lịch sử gửi FCM Push gần đây (${logs.length})</h3>
        </div>
        <div class="adm-table-wrap" style="max-height:320px; overflow:auto;">
          <table class="adm-table">
            <thead><tr><th>Thời gian</th><th>Loại</th><th>Tiêu đề &amp; Nội dung</th><th>Kết quả</th><th>Nguồn</th></tr></thead>
            <tbody>
              ${logs.length ? logs.map(l => `
                <tr>
                  <td style="white-space:nowrap; font-size:12px;">${fmtDateTime(l.createdAt)}</td>
                  <td style="white-space:nowrap;"><span class="adm-badge ${l.ruleType === 'eta_overdue' || l.ruleType === 'missing_docs' ? 'is-warn' : l.ruleType === 'manual_test' ? 'is-purple' : 'is-info'}">${esc(ruleLabel(l.ruleType))}</span></td>
                  <td>
                    <strong>${esc(l.title)}</strong>
                    <div style="font-size:12px; color:var(--text-muted); margin-top:2px;">${esc(l.body)}</div>
                    ${l.errorSummary ? `<div style="font-size:11.5px; color:var(--amis-red); margin-top:2px;">${esc(l.errorSummary)}</div>` : ''}
                  </td>
                  <td style="white-space:nowrap;">
                    <span class="adm-badge ${l.failCount > 0 ? 'is-warn' : 'is-ok'}">${l.successCount}/${l.targetCount} OK</span>
                  </td>
                  <td style="white-space:nowrap; font-size:12px;">${esc(l.triggeredBy || '—')}</td>
                </tr>
              `).join('') : '<tr><td colspan="5" class="adm-empty">Chưa có lịch sử gửi FCM Push.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Render time slot chips interactively
    const renderTimeChips = () => {
      const box = document.getElementById('fcmTimeChips');
      if (!box) return;
      scheduleTimes.sort();
      box.innerHTML = scheduleTimes.length
        ? scheduleTimes.map(t => `
            <span class="adm-badge is-info" style="display:inline-flex; align-items:center; gap:6px; padding:5px 9px; font-size:12.5px;">
              <span>${esc(t)}</span>
              <button type="button" data-rm-time="${esc(t)}" aria-label="Xóa khung giờ ${esc(t)}" style="border:none; background:transparent; color:inherit; cursor:pointer; font-weight:700; padding:0 2px;">&times;</button>
            </span>
          `).join('')
        : '<span style="font-size:12px; color:var(--amis-red);">Chưa có khung giờ gửi nào.</span>';

      box.querySelectorAll('[data-rm-time]').forEach(btn => {
        btn.addEventListener('click', () => {
          const val = btn.getAttribute('data-rm-time');
          const idx = scheduleTimes.indexOf(val);
          if (idx >= 0) scheduleTimes.splice(idx, 1);
          renderTimeChips();
        });
      });
    };
    renderTimeChips();

    document.getElementById('btnFcmAddTime')?.addEventListener('click', () => {
      const val = (document.getElementById('fcmNewTime')?.value || '').trim();
      if (!/^\d{2}:\d{2}$/.test(val)) return toast('Vui lòng chọn giờ hợp lệ (HH:mm).', 'warning');
      if (scheduleTimes.includes(val)) return toast(`Khung giờ ${val} đã tồn tại.`, 'info');
      if (scheduleTimes.length >= 8) return toast('Tối đa 8 khung giờ mỗi ngày.', 'warning');
      scheduleTimes.push(val);
      renderTimeChips();
    });

    // Mutually exclusive ALL vs specific roles
    const roleInputs = Array.from(panel.querySelectorAll('input[name="fcmTargetRole"]'));
    roleInputs.forEach(cb => {
      cb.addEventListener('change', () => {
        if (cb.value === 'ALL' && cb.checked) {
          roleInputs.filter(x => x.value !== 'ALL').forEach(x => { x.checked = false; });
        } else if (cb.value !== 'ALL' && cb.checked) {
          const allCb = roleInputs.find(x => x.value === 'ALL');
          if (allCb) allCb.checked = false;
        }
      });
    });

    const collectConfigPayload = () => {
      const checkedDays = Array.from(panel.querySelectorAll('input[name="fcmEtaDay"]:checked')).map(x => Number(x.value));
      const checkedRoles = roleInputs.filter(x => x.checked).map(x => x.value);
      return {
        enabled: Boolean(document.getElementById('fcmEnabled')?.checked),
        scheduleTimes: [...scheduleTimes],
        etaDaysBefore: checkedDays,
        targetRoles: checkedRoles.length ? checkedRoles : ['ALL'],
        notifyOnArrivalDay: Boolean(document.getElementById('fcmNotifyArrived')?.checked),
        notifyOverdueEta: Boolean(document.getElementById('fcmNotifyOverdue')?.checked),
        notifyMissingDocs: Boolean(document.getElementById('fcmNotifyMissingDocs')?.checked),
        notifyIncompleteShipment: Boolean(document.getElementById('fcmNotifyIncomplete')?.checked),
        groupDigestMode: Boolean(document.getElementById('fcmGroupDigest')?.checked),
        quietWeekends: Boolean(document.getElementById('fcmQuietWeekends')?.checked)
      };
    };

    document.getElementById('admFcmConfigForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const payload = collectConfigPayload();
      if (payload.enabled && payload.scheduleTimes.length === 0) {
        return toast('Cần ít nhất 1 khung giờ gửi (VD: 08:00, 13:00).', 'warning');
      }
      const out = await adminRequest('/api/admin/fcm/config', {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      if (!out?.cancelled) {
        toast(out.message || 'Đã lưu cấu hình FCM.', 'success');
        renderFcmPushTab(panel);
      }
    });

    document.getElementById('btnFcmPreview')?.addEventListener('click', async () => {
      const box = document.getElementById('fcmPreviewBox');
      if (!box) return;
      // Save current form first? No, just preview saved config (or tell user)
      const out = await adminRequest('/api/admin/fcm/run-now', {
        method: 'POST',
        body: JSON.stringify({ dryRun: true })
      });
      const s = out?.data;
      if (!s) return;
      box.style.display = 'block';
      const list = s.alerts || [];
      box.innerHTML = `
        <div style="padding:10px 12px; border-radius:8px; border:1px solid var(--border-color); background:var(--bg-subtle);">
          <div style="font-weight:600; font-size:12.5px; margin-bottom:6px;">${esc(s.note || '')}</div>
          ${list.length ? list.map(a => `
            <div style="padding:6px 0; border-top:1px solid var(--border-color); font-size:12px;">
              <strong>${esc(a.title)}</strong>
              <div style="color:var(--text-muted);">${esc(a.body)}</div>
            </div>
          `).join('') : '<div style="font-size:12px; color:var(--text-muted);">Không có lô hàng nào khớp quy tắc hiện tại.</div>'}
        </div>
      `;
    });

    document.getElementById('btnFcmRunNow')?.addEventListener('click', async () => {
      const ok = await showConfirm({
        title: 'Chạy quét & gửi thông báo FCM ngay',
        message: 'Hệ thống sẽ quét các lô hàng hiện tại theo cấu hình đã lưu và gửi Push Notification ngay lập tức tới các máy Android.',
        type: 'warning',
        confirmText: 'Gửi ngay',
        cancelText: 'Hủy'
      });
      if (!ok) return;
      const out = await adminRequest('/api/admin/fcm/run-now', {
        method: 'POST',
        body: JSON.stringify({ dryRun: false })
      });
      if (!out?.cancelled) {
        toast(out.message || 'Đã hoàn tất gửi thông báo.', 'success');
        renderFcmPushTab(panel);
      }
    });

    document.getElementById('btnFcmUploadCred')?.addEventListener('click', async () => {
      const fileInput = document.getElementById('fcmCredFile');
      const file = fileInput?.files?.[0];
      if (!file) return toast('Vui lòng chọn file Firebase Service Account (.json).', 'warning');
      if (file.size > 32768) return toast('File JSON quá lớn (> 32 KB). Hãy chọn đúng file Service Account JSON từ Firebase.', 'warning');
      const rawJson = await file.text();
      const out = await adminRequest('/api/admin/fcm/credentials', {
        method: 'POST',
        actionDesc: 'Xác nhận nạp khóa Firebase Service Account JSON để gửi FCM Push Android.',
        body: JSON.stringify({ serviceAccountJson: rawJson })
      });
      if (!out?.cancelled) {
        toast(out.message || 'Đã kết nối Firebase thành công.', 'success');
        renderFcmPushTab(panel);
      }
    });

    document.getElementById('btnFcmSendTest')?.addEventListener('click', async () => {
      const title = (document.getElementById('fcmTestTitle')?.value || '').trim();
      const body = (document.getElementById('fcmTestBody')?.value || '').trim();
      const out = await adminRequest('/api/admin/fcm/test', {
        method: 'POST',
        body: JSON.stringify({ title: title || null, body: body || null })
      });
      if (!out?.cancelled) {
        toast(out.message || 'Đã gửi Push Test.', 'success');
        renderFcmPushTab(panel);
      }
    });
  } catch (err) {
    if (err.message !== 'ADMIN_ELEVATION_REQUIRED') {
      panel.innerHTML = `<div class="adm-empty">Lỗi tải cấu hình FCM: ${esc(err.message)}</div>`;
    }
  }
}

// =============================================================================
// TAB 7: AUTOMATED BACKUP SCHEDULER & ADMIN PIN / SECURITY POLICY
// =============================================================================
async function renderBackupAndPolicyTab(panel) {
  panel.innerHTML = '<div class="xnk-route-loader"><div class="spinner"></div><span>Đang tải lịch sao lưu &amp; chính sách bảo mật Admin...</span></div>';
  try {
    const res = await adminRequest('/api/admin/backup-schedule');
    const sch = res?.data?.schedule || {};
    const files = res?.data?.recentBackups || [];
    const policy = _securityState?.policy || {};

    panel.innerHTML = `
      <div class="adm-grid-2">
        <div class="adm-card">
          <div class="adm-card-head">
            <h3 class="adm-card-title">1. Tùy chỉnh Lịch Sao lưu PostgreSQL Tự động</h3>
            <span class="adm-badge ${sch.enabled ? 'is-ok' : 'is-muted'}">${sch.enabled ? 'Đang bật tự động' : 'Đang tắt'}</span>
          </div>
          <form id="admBackupForm" class="adm-card-body">
            <label class="adm-toggle-label">
              <input type="checkbox" id="admBkEnabled" ${sch.enabled ? 'checked' : ''}>
              <strong>Kích hoạt dịch vụ sao lưu tự động nền (ScheduledBackupService)</strong>
            </label>

            <div class="adm-grid-2">
              <div class="adm-field">
                <label for="admBkFreq">Tần suất chạy</label>
                <select id="admBkFreq" class="adm-select">
                  <option value="daily" ${sch.frequency === 'daily' ? 'selected' : ''}>Hàng ngày (Daily)</option>
                  <option value="every_6h" ${sch.frequency === 'every_6h' ? 'selected' : ''}>Mỗi 6 giờ</option>
                  <option value="every_12h" ${sch.frequency === 'every_12h' ? 'selected' : ''}>Mỗi 12 giờ</option>
                  <option value="weekly" ${sch.frequency === 'weekly' ? 'selected' : ''}>Hàng tuần (Weekly)</option>
                </select>
              </div>
              <div class="adm-field">
                <label for="admBkTime">Giờ chạy (Giờ Việt Nam UTC+7)</label>
                <input type="time" id="admBkTime" class="adm-input adm-mono" value="${esc(sch.timeOfDay || '02:00')}" required>
              </div>
            </div>

            <div class="adm-grid-3">
              <div class="adm-field">
                <label for="admBkDow">Ngày chạy (nếu Hàng tuần)</label>
                <select id="admBkDow" class="adm-select">
                  <option value="0" ${Number(sch.dayOfWeek) === 0 ? 'selected' : ''}>Chủ nhật</option>
                  <option value="1" ${Number(sch.dayOfWeek) === 1 ? 'selected' : ''}>Thứ 2</option>
                  <option value="2" ${Number(sch.dayOfWeek) === 2 ? 'selected' : ''}>Thứ 3</option>
                  <option value="3" ${Number(sch.dayOfWeek) === 3 ? 'selected' : ''}>Thứ 4</option>
                  <option value="4" ${Number(sch.dayOfWeek) === 4 ? 'selected' : ''}>Thứ 5</option>
                  <option value="5" ${Number(sch.dayOfWeek) === 5 ? 'selected' : ''}>Thứ 6</option>
                  <option value="6" ${Number(sch.dayOfWeek) === 6 ? 'selected' : ''}>Thứ 7</option>
                </select>
              </div>
              <div class="adm-field">
                <label for="admBkRet">Lưu giữ (Ngày)</label>
                <input type="number" id="admBkRet" class="adm-input adm-mono" min="1" max="365" value="${Number(sch.retentionDays || 30)}">
              </div>
              <div class="adm-field">
                <label for="admBkMax">Tối đa (File)</label>
                <input type="number" id="admBkMax" class="adm-input adm-mono" min="3" max="200" value="${Number(sch.maxFiles || 20)}">
              </div>
            </div>

            <div style="font-size:12px; color:var(--text-muted); padding:8px 10px; border-radius:6px; background:var(--bg-subtle);">
              Lần chạy tự động gần nhất: <strong>${fmtDateTime(sch.lastAutoRunAt)}</strong> · Trạng thái: <strong>${esc(sch.lastAutoStatus || 'Chưa chạy')}</strong>${sch.lastAutoFile ? ` · File: <span class="adm-mono">${esc(sch.lastAutoFile)}</span>` : ''}
            </div>

            <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap;">
              <button type="button" class="btn btn-default" id="admRunBackupNowBtn">Chạy Backup Ngay</button>
              <button type="submit" class="btn btn-primary">Lưu Lịch Sao lưu</button>
            </div>
          </form>
        </div>

        <div class="adm-card">
          <div class="adm-card-head">
            <h3 class="adm-card-title">2. Thiết lập Mã PIN &amp; Chính sách Bảo mật Admin</h3>
            <span class="adm-badge ${policy.pinConfigured ? 'is-ok' : 'is-warn'}">${policy.pinConfigured ? 'Đã cài PIN' : 'Chưa cài PIN'}</span>
          </div>
          <form id="admPolicyForm" class="adm-card-body">
            <div class="adm-grid-2">
              <div class="adm-field">
                <label for="admNewPin">Mã PIN Quản trị mới (6–8 chữ số)</label>
                <input type="password" id="admNewPin" class="adm-input is-pin" maxlength="8" placeholder="Để trống nếu giữ PIN cũ" autocomplete="new-password">
              </div>
              <div class="adm-field">
                <label for="admConfirmPin">Nhập lại Mã PIN mới</label>
                <input type="password" id="admConfirmPin" class="adm-input is-pin" maxlength="8" placeholder="Xác nhận 6–8 số" autocomplete="new-password">
              </div>
            </div>

            <div class="adm-field">
              <label for="admTimeoutMin">Thời gian tự khóa phiên Admin (5–120 phút)</label>
              <input type="number" id="admTimeoutMin" class="adm-input adm-mono" min="5" max="120" value="${Number(policy.elevationTimeoutMinutes || 15)}">
            </div>

            <label class="adm-toggle-label">
              <input type="checkbox" id="admReqCritical" ${policy.requirePinOnCritical !== false ? 'checked' : ''}>
              Bắt buộc xác nhận lại PIN / Mật khẩu cho thao tác nhạy cảm (Khóa User, Ban IP, Đổi MK, Đổi PIN)
            </label>

            <label class="adm-toggle-label">
              <input type="checkbox" id="admReqSecretKey" ${policy.requireSecretKey ? 'checked' : ''} ${policy.serverSecretKeyConfigured ? '' : 'disabled'}>
              Yêu cầu thêm Master Secret Key máy chủ khi mở khóa
              ${policy.serverSecretKeyConfigured ? '<span class="adm-badge is-ok">Đã cấu hình env</span>' : '<span class="adm-badge is-muted">Đặt AdminSecurity__MasterPassphrase ở server</span>'}
            </label>

            <div style="display:flex; justify-content:space-between; gap:8px; flex-wrap:wrap; margin-top:4px;">
              ${policy.pinConfigured ? '<button type="button" class="btn btn-default" id="admClearPinBtn">Gỡ Mã PIN riêng</button>' : '<span></span>'}
              <button type="submit" class="btn btn-primary">Lưu Chính sách Bảo mật</button>
            </div>
          </form>
        </div>
      </div>

      <div class="adm-card" style="margin-top:14px;">
        <div class="adm-card-head"><h3 class="adm-card-title">Bản sao lưu PostgreSQL gần đây (${files.length})</h3></div>
        <div class="adm-table-wrap">
          <table class="adm-table">
            <thead><tr><th>Tên tệp sao lưu</th><th>Loại</th><th>Dung lượng</th><th>Thời gian tạo</th></tr></thead>
            <tbody>
              ${files.length ? files.map(f => `
                <tr>
                  <td class="adm-mono"><strong>${esc(f.fileName)}</strong></td>
                  <td>${f.isAuto ? '<span class="adm-badge is-info">Tự động</span>' : '<span class="adm-badge is-muted">Thủ công</span>'}</td>
                  <td class="adm-mono">${fmtBytes(f.sizeBytes)}</td>
                  <td>${fmtDateTime(f.createdAt)}</td>
                </tr>
              `).join('') : '<tr><td colspan="4" class="adm-empty">Chưa có tệp sao lưu nào trong thư mục backups/.</td></tr>'}
            </tbody>
          </table>
        </div>
      </div>
    `;

    // Save backup schedule
    document.getElementById('admBackupForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const out = await adminRequest('/api/admin/backup-schedule', {
        method: 'PUT',
        body: JSON.stringify({
          enabled: Boolean(document.getElementById('admBkEnabled')?.checked),
          frequency: document.getElementById('admBkFreq')?.value || 'daily',
          timeOfDay: document.getElementById('admBkTime')?.value || '02:00',
          dayOfWeek: Number(document.getElementById('admBkDow')?.value || 0),
          retentionDays: Number(document.getElementById('admBkRet')?.value || 30),
          maxFiles: Number(document.getElementById('admBkMax')?.value || 20)
        })
      });
      if (!out?.cancelled) {
        toast(out.message, 'success');
        renderBackupAndPolicyTab(panel);
      }
    });

    // Trigger manual backup now
    document.getElementById('admRunBackupNowBtn')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      btn.textContent = 'Đang chạy pg_dump...';
      try {
        const out = await adminRequest('/api/admin/backup-schedule/run-now', { method: 'POST' });
        if (!out?.cancelled) {
          toast(out.message, 'success');
          renderBackupAndPolicyTab(panel);
        }
      } finally {
        btn.disabled = false;
        btn.textContent = 'Chạy Backup Ngay';
      }
    });

    // Save security policy & PIN
    document.getElementById('admPolicyForm')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const newPin = (document.getElementById('admNewPin')?.value || '').trim();
      const confirmPin = (document.getElementById('admConfirmPin')?.value || '').trim();
      if (newPin) {
        if (!/^\d{6,8}$/.test(newPin)) {
          toast('Mã PIN quản trị phải gồm đúng 6 đến 8 chữ số (0-9).', 'warning');
          return;
        }
        if (newPin !== confirmPin) {
          toast('Mã PIN xác nhận không khớp.', 'warning');
          return;
        }
      }
      const timeoutMin = Number(document.getElementById('admTimeoutMin')?.value || 15);
      if (timeoutMin < 5 || timeoutMin > 120) {
        toast('Thời gian tự khóa phải từ 5 đến 120 phút.', 'warning');
        return;
      }

      const out = await adminRequest('/api/admin/security/policy', {
        method: 'PUT',
        body: JSON.stringify({
          newPin: newPin || null,
          clearPin: false,
          requirePinOnEnter: true,
          requirePinOnCritical: Boolean(document.getElementById('admReqCritical')?.checked),
          requireSecretKey: Boolean(document.getElementById('admReqSecretKey')?.checked),
          elevationTimeoutMinutes: timeoutMin
        })
      }, { confirmCritical: true, actionDesc: 'Cập nhật Mã PIN & Chính sách Bảo mật Super Admin' });

      if (!out?.cancelled) {
        if (_securityState) _securityState.policy = out.data;
        toast(out.message, 'success');
        renderCommandCenterShell(_containerRef);
      }
    });

    document.getElementById('admClearPinBtn')?.addEventListener('click', async () => {
      const out = await adminRequest('/api/admin/security/policy', {
        method: 'PUT',
        body: JSON.stringify({
          newPin: null,
          clearPin: true,
          requirePinOnEnter: true,
          requirePinOnCritical: Boolean(document.getElementById('admReqCritical')?.checked),
          requireSecretKey: Boolean(document.getElementById('admReqSecretKey')?.checked),
          elevationTimeoutMinutes: Number(document.getElementById('admTimeoutMin')?.value || 15)
        })
      }, { confirmCritical: true, actionDesc: 'Gỡ bỏ Mã PIN Quản trị (chuyển về mở khóa bằng Mật khẩu Admin)' });

      if (!out?.cancelled) {
        if (_securityState) _securityState.policy = out.data;
        toast(out.message, 'success');
        renderCommandCenterShell(_containerRef);
      }
    });
  } catch (err) {
    if (err.message !== 'ADMIN_ELEVATION_REQUIRED') {
      panel.innerHTML = `<div class="adm-empty">Lỗi tải lịch sao lưu &amp; chính sách bảo mật: ${esc(err.message)}</div>`;
    }
  }
}
