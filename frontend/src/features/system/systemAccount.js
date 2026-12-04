/**
 * IMEX N — Hồ Sơ Cá Nhân (/profile) & Đổi Mật Khẩu Bảo Mật (/change-password)
 * Bảo toàn 100% API: GET /api/auth/me, PUT /api/auth/profile, POST /api/auth/change-password,
 * GET /api/system/roles (xem quyền của vai trò), GET /api/system/audit-logs (hoạt động gần đây).
 */
import { api, toast } from '../../core/api.js';
import { auth } from '../../core/auth.js';

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function refreshIcons() {
  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
}

function fmtDateTimeVi(val) {
  if (!val) return '—';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

function getRoleClass(roleName) {
  const r = String(roleName || '').toLowerCase();
  if (r === 'admin') return 'is-admin';
  if (r === 'accountant') return 'is-accountant';
  if (r === 'staff') return 'is-staff';
  return 'is-other';
}

function generateStrongPassword(len = 12) {
  const up = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const low = 'abcdefghijkmnopqrstuvwxyz';
  const num = '23456789';
  const sym = '@#$%&*!';
  const all = up + low + num + sym;
  const arr = [
    up[Math.floor(Math.random() * up.length)],
    low[Math.floor(Math.random() * low.length)],
    num[Math.floor(Math.random() * num.length)],
    sym[Math.floor(Math.random() * sym.length)]
  ];
  for (let i = arr.length; i < len; i++) arr.push(all[Math.floor(Math.random() * all.length)]);
  return arr.sort(() => Math.random() - 0.5).join('');
}

// ============================================================================
// 1. TRANG HỒ SƠ CÁ NHÂN (/profile)
// ============================================================================
export async function renderProfile(container) {
  let user = auth.getUser() || {
    username: 'admin',
    fullName: 'System Admin',
    email: 'admin@xnk.local',
    phone: '',
    department: '',
    position: '',
    roleName: 'Admin'
  };

  let myRolePerms = [];
  let myRecentLogs = [];

  try {
    const meRes = await api.get('/api/auth/me');
    if (meRes?.data) {
      user = { ...user, ...meRes.data, name: meRes.data.fullName || user.fullName };
      localStorage.setItem('xnk_user', JSON.stringify(user));
      if (typeof window.updateUserUI === 'function') window.updateUserUI();
    }
  } catch { /* fallback local cached user */ }

  // Load role permissions & personal recent activities silently in parallel
  const [rolesRes, logsRes] = await Promise.all([
    api.get('/api/system/roles').catch(() => ({ data: [] })),
    api.get(`/api/system/audit-logs?search=${encodeURIComponent(user.username || '')}&pageSize=12`).catch(() => ({ data: { items: [] } }))
  ]);
  const rolesList = rolesRes?.data || [];
  const matchedRole = rolesList.find(r =>
    (user.roleId && r.id === user.roleId) ||
    String(r.name || '').toLowerCase() === String(user.roleName || '').toLowerCase()
  );
  myRolePerms = matchedRole?.permissions || [];
  myRecentLogs = (logsRes?.data?.items || []).filter(l =>
    String(l.userName || '').toLowerCase() === String(user.username || '').toLowerCase()
  );

  let activeTab = 'info'; // 'info' | 'perms' | 'activity'
  const displayName = user.fullName || user.name || user.username || 'Quản trị viên';
  const initial = (displayName || 'A')[0].toUpperCase();

  const draw = () => {
    container.innerHTML = `
      <div class="acc-page">
        <div class="acc-profile-grid">
          <!-- LEFT IDENTITY SIDEBAR -->
          <div class="acc-card">
            <div class="acc-identity-top">
              <div class="acc-big-avatar">${esc(initial)}</div>
              <div class="acc-id-name">${esc(displayName)}</div>
              <div class="acc-id-user">@${esc(user.username || 'admin')}</div>
              <span class="sysx-role-pill ${getRoleClass(user.roleName)}" style="margin-top:4px;">
                ${esc(user.roleName || 'Admin')}
              </span>
            </div>

            <div class="acc-meta-rows">
              <div class="acc-meta-row">
                <span class="acc-meta-k">Trạng thái</span>
                <span class="sysx-st-pill is-active"><span class="sysx-st-dot"></span>Hoạt động</span>
              </div>
              <div class="acc-meta-row">
                <span class="acc-meta-k">Email</span>
                <span class="acc-meta-v" title="${esc(user.email || '')}">${esc(user.email || '—')}</span>
              </div>
              <div class="acc-meta-row">
                <span class="acc-meta-k">Điện thoại</span>
                <span class="acc-meta-v" style="font-family:var(--font-mono);">${esc(user.phone || 'Chưa cập nhật')}</span>
              </div>
              <div class="acc-meta-row">
                <span class="acc-meta-k">Phòng ban</span>
                <span class="acc-meta-v">${esc(user.department || '—')}</span>
              </div>
              <div class="acc-meta-row">
                <span class="acc-meta-k">Chức vụ</span>
                <span class="acc-meta-v">${esc(user.position || '—')}</span>
              </div>
              <div class="acc-meta-row">
                <span class="acc-meta-k">Đăng nhập cuối</span>
                <span class="acc-meta-v" style="font-family:var(--font-mono); font-size:11.5px;">${esc(fmtDateTimeVi(user.lastLoginAt))}</span>
              </div>
            </div>

            <div class="acc-side-actions">
              <button type="button" class="uwx-btn uwx-btn-primary" id="btnGotoChangePwd" style="width:100%; justify-content:center;">
                <i data-lucide="key-round"></i>
                <span>Đổi mật khẩu tài khoản</span>
              </button>
              <button type="button" class="uwx-btn" id="btnProfileLogout" style="width:100%; justify-content:center;">
                <i data-lucide="log-out"></i>
                <span>Đăng xuất phiên hiện tại</span>
              </button>
            </div>
          </div>

          <!-- RIGHT TABBED WORKSPACE -->
          <div class="acc-card">
            <div class="acc-tabs">
              <button type="button" class="acc-tab ${activeTab === 'info' ? 'active' : ''}" data-ptab="info">
                <i data-lucide="user-cog"></i><span>Thông tin cá nhân</span>
              </button>
              <button type="button" class="acc-tab ${activeTab === 'perms' ? 'active' : ''}" data-ptab="perms">
                <i data-lucide="shield-check"></i><span>Quyền hạn tài khoản (${myRolePerms.length})</span>
              </button>
              <button type="button" class="acc-tab ${activeTab === 'activity' ? 'active' : ''}" data-ptab="activity">
                <i data-lucide="history"></i><span>Hoạt động gần đây (${myRecentLogs.length})</span>
              </button>
            </div>

            <div class="acc-card-body">
              ${activeTab === 'info' ? `
                <form id="profileFullForm" autocomplete="off">
                  <div class="acc-form-grid">
                    <div class="acc-field">
                      <label class="acc-label" for="p-fullname">Họ và tên <span class="acc-req">*</span></label>
                      <input type="text" id="p-fullname" class="acc-input" required value="${esc(user.fullName || user.name || '')}" autocomplete="off">
                    </div>
                    <div class="acc-field">
                      <label class="acc-label" for="p-username">Tên đăng nhập</label>
                      <input type="text" id="p-username" class="acc-input" disabled value="${esc(user.username || 'admin')}" style="font-family:var(--font-mono);">
                    </div>
                    <div class="acc-field">
                      <label class="acc-label" for="p-email">Địa chỉ Email <span class="acc-req">*</span></label>
                      <input type="email" id="p-email" class="acc-input" required value="${esc(user.email || '')}" autocomplete="off">
                    </div>
                    <div class="acc-field">
                      <label class="acc-label" for="p-phone">Số điện thoại</label>
                      <input type="tel" id="p-phone" class="acc-input" value="${esc(user.phone || '')}" autocomplete="off">
                    </div>
                    <div class="acc-field">
                      <label class="acc-label" for="p-dept">Phòng ban</label>
                      <input type="text" id="p-dept" class="acc-input" value="${esc(user.department || '')}" autocomplete="off">
                    </div>
                    <div class="acc-field">
                      <label class="acc-label" for="p-pos">Chức vụ</label>
                      <input type="text" id="p-pos" class="acc-input" value="${esc(user.position || '')}" autocomplete="off">
                    </div>
                    <div class="acc-field span-2">
                      <label class="acc-label">Vai trò phân quyền</label>
                      <input type="text" class="acc-input" disabled value="${esc(user.roleName || 'Admin')}${matchedRole?.description ? ` — ${esc(matchedRole.description)}` : ''}">
                    </div>
                  </div>

                  <div class="acc-form-foot">
                    <span class="acc-dirty-badge" id="profileDirtyBadge">● Có thay đổi chưa lưu</span>
                    <div style="display:flex; gap:8px; margin-left:auto;">
                      <button type="button" class="uwx-btn" id="btnResetProfile">Hoàn tác</button>
                      <button type="submit" class="uwx-btn uwx-btn-primary" id="btnSaveProfile">
                        <i data-lucide="check"></i><span>Lưu thay đổi</span>
                      </button>
                    </div>
                  </div>
                </form>
              ` : activeTab === 'perms' ? `
                <div style="margin-bottom:10px; font-size:12.5px; color:var(--text-secondary);">
                  Danh sách quyền áp dụng cho vai trò <strong>${esc(user.roleName || 'Admin')}</strong> (chỉ xem — quản trị viên thay đổi tại mục <strong>Người dùng &amp; Phân quyền</strong>).
                </div>
                <div style="border:1px solid var(--border-color); border-radius:8px; overflow-x:auto;">
                  <table class="sysx-perm-table">
                    <thead>
                      <tr>
                        <th>Phân hệ</th>
                        <th>Xem</th>
                        <th>Tạo</th>
                        <th>Sửa</th>
                        <th>Xóa</th>
                        <th>Upload</th>
                        <th>Tải về</th>
                        <th>Excel</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${myRolePerms.length ? myRolePerms.map(p => {
                        const mark = (v) => v
                          ? '<span style="color:var(--amis-green); font-weight:800;">✓</span>'
                          : '<span style="color:var(--text-muted); opacity:0.5;">—</span>';
                        return `
                          <tr>
                            <td><strong>${esc(p.name)}</strong></td>
                            <td>${mark(p.canView)}</td>
                            <td>${mark(p.canCreate)}</td>
                            <td>${mark(p.canEdit)}</td>
                            <td>${mark(p.canDelete)}</td>
                            <td>${mark(p.canUpload)}</td>
                            <td>${mark(p.canDownload)}</td>
                            <td>${mark(p.canExport)}</td>
                          </tr>
                        `;
                      }).join('') : `<tr><td colspan="8" style="padding:24px; color:var(--text-muted);">Không có dữ liệu ma trận quyền.</td></tr>`}
                    </tbody>
                  </table>
                </div>
              ` : `
                <div style="margin-bottom:10px; font-size:12.5px; color:var(--text-secondary);">
                  Nhật ký các thao tác gần nhất thực hiện bởi tài khoản <strong>@${esc(user.username || 'admin')}</strong>.
                </div>
                <div style="border:1px solid var(--border-color); border-radius:8px; overflow-x:auto;">
                  <table class="uwx-table">
                    <thead>
                      <tr>
                        <th style="width:148px;">Thời gian</th>
                        <th style="width:100px;">Hành động</th>
                        <th style="width:120px;">Phân hệ</th>
                        <th>Mô tả nghiệp vụ</th>
                        <th style="width:110px;">IP</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${myRecentLogs.length ? myRecentLogs.map(l => `
                        <tr>
                          <td><span class="sysx-date-mono">${esc(fmtDateTimeVi(l.timestamp))}</span></td>
                          <td><span class="sysx-role-pill is-staff">${esc(l.action || '—')}</span></td>
                          <td style="font-size:12px; color:var(--text-secondary);">${esc(l.module || '—')}</td>
                          <td style="font-size:12.5px;">${esc(l.description || '—')}</td>
                          <td><span class="sysx-date-mono" style="font-size:11.5px;">${esc(l.ipAddress || '—')}</span></td>
                        </tr>
                      `).join('') : `<tr><td colspan="5" style="text-align:center; padding:26px; color:var(--text-muted);">Chưa có bản ghi hoạt động nào gần đây.</td></tr>`}
                    </tbody>
                  </table>
                </div>
              `}
            </div>
          </div>
        </div>
      </div>
    `;

    refreshIcons();

    document.getElementById('btnGotoChangePwd')?.addEventListener('click', () => window.appNavigateTo?.('change-password'));
    document.getElementById('btnProfileLogout')?.addEventListener('click', async () => {
      try { await api.post('/api/auth/logout', {}); } catch {}
      auth.logout?.();
      window.location.reload();
    });

    container.querySelectorAll('[data-ptab]').forEach(btn => {
      btn.addEventListener('click', () => {
        activeTab = btn.getAttribute('data-ptab');
        draw();
      });
    });

    if (activeTab === 'info') {
      const form = document.getElementById('profileFullForm');
      const dirtyBadge = document.getElementById('profileDirtyBadge');
      const markDirty = () => dirtyBadge?.classList.add('show');
      form?.querySelectorAll('input:not([disabled])').forEach(inp => inp.addEventListener('input', markDirty));

      document.getElementById('btnResetProfile')?.addEventListener('click', () => renderProfile(container));

      form?.addEventListener('submit', async (e) => {
        e.preventDefault();
        const saveBtn = document.getElementById('btnSaveProfile');
        if (saveBtn) { saveBtn.disabled = true; saveBtn.innerHTML = 'Đang lưu...'; }
        try {
          const payload = {
            fullName: document.getElementById('p-fullname')?.value?.trim() || '',
            email: document.getElementById('p-email')?.value?.trim() || '',
            phone: document.getElementById('p-phone')?.value?.trim() || null,
            department: document.getElementById('p-dept')?.value?.trim() || null,
            position: document.getElementById('p-pos')?.value?.trim() || null
          };
          const res = await api.put('/api/auth/profile', payload);
          const updated = { ...user, ...(res?.data || payload), name: res?.data?.fullName || payload.fullName };
          localStorage.setItem('xnk_user', JSON.stringify(updated));
          if (typeof window.updateUserUI === 'function') window.updateUserUI();
          toast('Đã cập nhật hồ sơ cá nhân thành công!', 'success');
          renderProfile(container);
        } catch {
          if (saveBtn) {
            saveBtn.disabled = false;
            saveBtn.innerHTML = '<i data-lucide="check"></i><span>Lưu thay đổi</span>';
            refreshIcons();
          }
        }
      });
    }
  };

  draw();
}

// ============================================================================
// 2. TRANG ĐỔI MẬT KHẨU & BẢO MẬT (/change-password)
// ============================================================================
export function renderChangePassword(container) {
  const user = auth.getUser() || {};

  container.innerHTML = `
    <div class="pwdx-shell">
      <div class="pwdx-grid">
        <!-- LEFT: FORM ĐỔI MẬT KHẨU -->
        <div class="acc-card">
          <div class="acc-card-head">
            <span class="acc-card-title">
              <i data-lucide="shield-check"></i>
              <span>Đổi mật khẩu đăng nhập</span>
            </span>
            <span class="sysx-username">@${esc(user.username || 'admin')}</span>
          </div>
          <div class="acc-card-body">
            <form id="pageChangePwdForm" autocomplete="off">
              <div style="display:flex; flex-direction:column; gap:14px;">
                <div class="acc-field">
                  <label class="acc-label" for="chg-pwd-current">Mật khẩu hiện tại <span class="acc-req">*</span></label>
                  <div class="pwdx-input-wrap">
                    <input type="password" id="chg-pwd-current" class="acc-input" required autocomplete="current-password">
                    <button type="button" class="pwdx-eye-btn" data-eye="chg-pwd-current" title="Hiện / ẩn mật khẩu">
                      <i data-lucide="eye"></i>
                    </button>
                  </div>
                </div>

                <div class="acc-field">
                  <label class="acc-label" for="chg-pwd-new">Mật khẩu mới <span class="acc-req">*</span></label>
                  <div class="pwdx-input-wrap">
                    <input type="password" id="chg-pwd-new" class="acc-input" required minlength="6" autocomplete="new-password">
                    <button type="button" class="pwdx-eye-btn" data-eye="chg-pwd-new" title="Hiện / ẩn mật khẩu">
                      <i data-lucide="eye"></i>
                    </button>
                  </div>
                  <div class="pwdx-strength-bars" id="pwdStrengthBars">
                    <span class="pwdx-bar-seg"></span>
                    <span class="pwdx-bar-seg"></span>
                    <span class="pwdx-bar-seg"></span>
                    <span class="pwdx-bar-seg"></span>
                  </div>
                  <div class="pwdx-strength-meta">
                    <span>Độ mạnh mật khẩu:</span>
                    <strong id="pwdStrengthText">Chưa nhập</strong>
                  </div>
                </div>

                <div class="acc-field">
                  <label class="acc-label" for="chg-pwd-confirm">Xác nhận mật khẩu mới <span class="acc-req">*</span></label>
                  <div class="pwdx-input-wrap">
                    <input type="password" id="chg-pwd-confirm" class="acc-input" required minlength="6" autocomplete="new-password">
                    <button type="button" class="pwdx-eye-btn" data-eye="chg-pwd-confirm" title="Hiện / ẩn mật khẩu">
                      <i data-lucide="eye"></i>
                    </button>
                  </div>
                </div>
              </div>

              <div class="acc-form-foot" style="margin-top:20px;">
                <button type="button" class="uwx-btn" id="btnBackToProfile">
                  <i data-lucide="arrow-left"></i><span>Quay lại hồ sơ</span>
                </button>
                <button type="submit" class="uwx-btn uwx-btn-primary" id="btnSubmitPwd">
                  <i data-lucide="check"></i><span>Cập nhật mật khẩu</span>
                </button>
              </div>
            </form>
          </div>
        </div>

        <!-- RIGHT: TIÊU CHUẨN BẢO MẬT & SINH MẬT KHẨU MẠNH -->
        <div class="acc-card">
          <div class="acc-card-head">
            <span class="acc-card-title">
              <i data-lucide="lock"></i>
              <span>Tiêu chuẩn &amp; Công cụ mật khẩu</span>
            </span>
          </div>
          <div class="acc-card-body">
            <div class="pwdx-rules">
              <div class="pwdx-rule" id="ruleLen">
                <span class="pwdx-rule-icon">✓</span>
                <span>Tối thiểu 6 ký tự (khuyến nghị từ 8 ký tự trở lên)</span>
              </div>
              <div class="pwdx-rule" id="ruleCase">
                <span class="pwdx-rule-icon">✓</span>
                <span>Kết hợp chữ hoa và chữ thường</span>
              </div>
              <div class="pwdx-rule" id="ruleNum">
                <span class="pwdx-rule-icon">✓</span>
                <span>Chứa ít nhất 1 chữ số (0–9)</span>
              </div>
              <div class="pwdx-rule" id="ruleDiff">
                <span class="pwdx-rule-icon">✓</span>
                <span>Khác với mật khẩu hiện tại</span>
              </div>
              <div class="pwdx-rule" id="ruleMatch">
                <span class="pwdx-rule-icon">✓</span>
                <span>Mật khẩu xác nhận trùng khớp</span>
              </div>
            </div>

            <div class="pwdx-gen-box">
              <div style="font-size:12px; font-weight:700; color:var(--text-main);">Tạo mật khẩu mạnh ngẫu nhiên</div>
              <div style="font-size:11.5px; color:var(--text-muted); line-height:1.45;">
                Tự sinh mật khẩu 12 ký tự gồm chữ hoa, chữ thường, số và ký tự đặc biệt rồi điền sẵn vào cả 2 ô.
              </div>
              <div class="pwdx-gen-code" id="pwdGenPreview"></div>
              <div style="display:flex; gap:8px;">
                <button type="button" class="uwx-btn uwx-btn-xs" id="btnGenStrongPwd">
                  <i data-lucide="refresh-cw"></i><span>Sinh &amp; điền nhanh</span>
                </button>
                <button type="button" class="uwx-btn uwx-btn-xs" id="btnCopyStrongPwd" style="display:none;">
                  <i data-lucide="copy"></i><span>Sao chép</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  refreshIcons();

  const curInp = document.getElementById('chg-pwd-current');
  const newInp = document.getElementById('chg-pwd-new');
  const confInp = document.getElementById('chg-pwd-confirm');
  const bars = Array.from(document.querySelectorAll('#pwdStrengthBars .pwdx-bar-seg'));
  const strengthTxt = document.getElementById('pwdStrengthText');

  // Toggle eye visibility
  container.querySelectorAll('[data-eye]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.getAttribute('data-eye'));
      if (!target) return;
      const show = target.type === 'password';
      target.type = show ? 'text' : 'password';
      btn.innerHTML = `<i data-lucide="${show ? 'eye-off' : 'eye'}"></i>`;
      refreshIcons();
    });
  });

  const evaluateStrength = () => {
    const cur = curInp?.value || '';
    const val = newInp?.value || '';
    const conf = confInp?.value || '';

    const okLen = val.length >= 6;
    const okCase = /[a-z]/.test(val) && /[A-Z]/.test(val);
    const okNum = /[0-9]/.test(val);
    const okSym = /[^a-zA-Z0-9]/.test(val);
    const okDiff = val.length > 0 && (!cur || val !== cur);
    const okMatch = val.length > 0 && val === conf;

    document.getElementById('ruleLen')?.classList.toggle('is-ok', okLen);
    document.getElementById('ruleCase')?.classList.toggle('is-ok', okCase);
    document.getElementById('ruleNum')?.classList.toggle('is-ok', okNum);
    document.getElementById('ruleDiff')?.classList.toggle('is-ok', okDiff);
    document.getElementById('ruleMatch')?.classList.toggle('is-ok', okMatch);

    let score = 0;
    if (val.length >= 6) score++;
    if (val.length >= 8 && okCase) score++;
    if (okNum) score++;
    if (okSym && val.length >= 10) score++;

    const palette = ['', '#ef4444', '#f59e0b', '#2563eb', '#16a34a'];
    const labels = ['Chưa nhập', 'Yếu', 'Trung bình', 'Khá mạnh', 'Rất mạnh'];
    const activeColor = val ? palette[Math.max(1, score)] : 'var(--border-color)';

    bars.forEach((seg, idx) => {
      seg.style.backgroundColor = (val && idx < Math.max(1, score)) ? activeColor : 'var(--border-color)';
    });
    if (strengthTxt) {
      strengthTxt.textContent = val ? labels[Math.max(1, score)] : labels[0];
      strengthTxt.style.color = val ? activeColor : 'var(--text-muted)';
    }
  };

  curInp?.addEventListener('input', evaluateStrength);
  newInp?.addEventListener('input', evaluateStrength);
  confInp?.addEventListener('input', evaluateStrength);

  let lastGenerated = '';
  document.getElementById('btnGenStrongPwd')?.addEventListener('click', () => {
    lastGenerated = generateStrongPassword(12);
    if (newInp) { newInp.value = lastGenerated; newInp.type = 'text'; }
    if (confInp) { confInp.value = lastGenerated; confInp.type = 'text'; }
    ['chg-pwd-new', 'chg-pwd-confirm'].forEach(id => {
      const eyeBtn = container.querySelector(`[data-eye="${id}"]`);
      if (eyeBtn) eyeBtn.innerHTML = '<i data-lucide="eye-off"></i>';
    });
    refreshIcons();
    const prev = document.getElementById('pwdGenPreview');
    const copyBtn = document.getElementById('btnCopyStrongPwd');
    if (prev) { prev.textContent = lastGenerated; prev.classList.add('show'); }
    if (copyBtn) copyBtn.style.display = 'inline-flex';
    evaluateStrength();
    toast('Đã điền mật khẩu mạnh vào cả 2 ô — nhớ sao chép để lưu giữ!', 'info');
  });

  document.getElementById('btnCopyStrongPwd')?.addEventListener('click', () => {
    if (!lastGenerated) return;
    navigator.clipboard?.writeText(lastGenerated).then(() => toast('Đã sao chép mật khẩu mới', 'success'));
  });

  document.getElementById('btnBackToProfile')?.addEventListener('click', () => window.appNavigateTo?.('profile'));

  document.getElementById('pageChangePwdForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const cur = curInp?.value || '';
    const pNew = newInp?.value || '';
    const pConf = confInp?.value || '';

    if (!cur) return toast('Vui lòng nhập mật khẩu hiện tại', 'warning');
    if (pNew.length < 6) return toast('Mật khẩu mới phải có ít nhất 6 ký tự', 'warning');
    if (pNew === cur) return toast('Mật khẩu mới không được trùng mật khẩu hiện tại', 'warning');
    if (pNew !== pConf) return toast('Mật khẩu xác nhận không trùng khớp', 'error');

    const btn = document.getElementById('btnSubmitPwd');
    if (btn) { btn.disabled = true; btn.textContent = 'Đang cập nhật...'; }
    try {
      await api.post('/api/auth/change-password', { currentPassword: cur, newPassword: pNew });
      toast('Đổi mật khẩu thành công!', 'success');
      window.appNavigateTo?.('profile');
    } catch {
      if (btn) {
        btn.disabled = false;
        btn.innerHTML = '<i data-lucide="check"></i><span>Cập nhật mật khẩu</span>';
        refreshIcons();
      }
    }
  });
}
