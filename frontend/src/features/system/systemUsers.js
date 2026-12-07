/**
 * IMEX N — Quản Lý Người Dùng & Ma Trận Phân Quyền (/users)
 * Chuẩn .uwx-workspace + .sysx-* (Light/Dark parity), bảo toàn 100% API /api/system/users & /api/system/roles.
 */
import { api, toast, openDrawer, closeModal, showConfirm } from '../../core/api.js';
import { auth } from '../../core/auth.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';
import { getRoleDisplayLabel, getRolePillClass, getRoleOrder, syncMyPermissions } from '../../core/rbac.js';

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
  if (!val) return 'Chưa đăng nhập';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('vi-VN', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit'
  });
}

function generateStrongPassword(len = 12) {
  const up = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const low = 'abcdefghijkmnopqrstuvwxyz';
  const num = '23456789';
  const sym = '@#$%&*!';
  const all = up + low + num + sym;
  const chars = [
    up[Math.floor(Math.random() * up.length)],
    low[Math.floor(Math.random() * low.length)],
    num[Math.floor(Math.random() * num.length)],
    sym[Math.floor(Math.random() * sym.length)]
  ];
  for (let i = chars.length; i < len; i++) {
    chars.push(all[Math.floor(Math.random() * all.length)]);
  }
  return chars.sort(() => Math.random() - 0.5).join('');
}

const PERM_COLS = [
  { field: 'canView',     label: 'Xem' },
  { field: 'canCreate',   label: 'Tạo mới' },
  { field: 'canEdit',     label: 'Chỉnh sửa' },
  { field: 'canDelete',   label: 'Xóa' },
  { field: 'canUpload',   label: 'Tải lên' },
  { field: 'canDownload', label: 'Tải xuống' },
  { field: 'canExport',   label: 'Xuất Excel' }
];

export async function renderUsersPage(container) {
  const me = auth.getUser() || {};
  const myId = String(me.id || me.userId || '').toLowerCase();
  const myUsername = String(me.username || '').toLowerCase();

  const state = {
    viewTab: 'users',       // 'users' | 'roles'
    users: [],
    roles: [],
    selectedIds: new Set(),
    selectedRoleId: '',
    permDirty: false,
    search: '',
    roleFilter: '',
    statusFilter: '',
    deptFilter: '',
    sortBy: 'role:asc',
    page: 1,
    pageSize: getMisaPageSize('xnk_users_page_size', 20)
  };

  const isCurrentUser = (u) => {
    if (!u) return false;
    if (myId && String(u.id || '').toLowerCase() === myId) return true;
    return myUsername && String(u.username || '').toLowerCase() === myUsername;
  };

  const loadAll = async () => {
    try {
      const [uRes, rRes] = await Promise.all([
        api.get('/api/system/users'),
        api.get('/api/system/roles')
      ]);
      state.users = uRes?.data || [];
      state.roles = rRes?.data || [];
      for (const id of Array.from(state.selectedIds)) {
        if (!state.users.some(u => u.id === id)) state.selectedIds.delete(id);
      }
      if (!state.selectedRoleId && state.roles.length > 0) {
        state.selectedRoleId = state.roles[0].id;
      }
      state.permDirty = false;
      renderBody();
    } catch (err) {
      toast(`Không thể tải dữ liệu người dùng: ${err?.message || ''}`, 'error');
    }
  };

  const getFilteredUsers = () => {
    const kw = state.search.trim().toLowerCase();
    let list = state.users.filter(u => {
      if (state.roleFilter && u.roleId !== state.roleFilter) return false;
      if (state.statusFilter === 'active' && !u.isActive) return false;
      if (state.statusFilter === 'inactive' && u.isActive) return false;
      if (state.deptFilter && (u.department || '').trim() !== state.deptFilter) return false;
      if (kw) {
        const hay = [u.username, u.fullName, u.email, u.phone, u.department, u.position, u.roleName]
          .filter(Boolean).join(' ').toLowerCase();
        if (!hay.includes(kw)) return false;
      }
      return true;
    });

    const [col, dir] = String(state.sortBy || 'role:asc').split(':');
    const mul = dir === 'desc' ? -1 : 1;
    list.sort((a, b) => {
      if (col === 'role') {
        const ra = getRoleOrder(a.roleName);
        const rb = getRoleOrder(b.roleName);
        if (ra !== rb) return (ra - rb) * mul;
        return String(a.username || '').localeCompare(String(b.username || ''), 'vi');
      }
      if (col === 'lastLogin') {
        const ta = a.lastLoginAt ? new Date(a.lastLoginAt).getTime() : 0;
        const tb = b.lastLoginAt ? new Date(b.lastLoginAt).getTime() : 0;
        return (ta - tb) * mul;
      }
      if (col === 'created') {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return (ta - tb) * mul;
      }
      return String(a[col] || '').localeCompare(String(b[col] || ''), 'vi') * mul;
    });
    return list;
  };

  const exportUsersExcel = () => {
    const filtered = getFilteredUsers();
    const list = state.selectedIds.size > 0 ? filtered.filter(u => state.selectedIds.has(u.id)) : filtered;
    if (!list.length) { toast('Không có dữ liệu tài khoản để xuất', 'warning'); return; }
    const headers = ['STT', 'Tên đăng nhập', 'Họ và tên', 'Email', 'Điện thoại', 'Phòng ban', 'Chức vụ', 'Vai trò', 'Trạng thái', 'Đăng nhập cuối'];
    const rows = list.map((u, i) => [
      i + 1, u.username, u.fullName, u.email, u.phone || '', u.department || '', u.position || '',
      u.roleName, u.isActive ? 'Hoạt động' : 'Đã khóa', fmtDateTimeVi(u.lastLoginAt)
    ]);
    const stamp = new Date().toISOString().slice(0, 10);
    if (typeof window.XLSX !== 'undefined') {
      const wb = window.XLSX.utils.book_new();
      const ws = window.XLSX.utils.aoa_to_sheet([headers, ...rows]);
      ws['!cols'] = [{ wch: 6 }, { wch: 16 }, { wch: 24 }, { wch: 26 }, { wch: 15 }, { wch: 20 }, { wch: 18 }, { wch: 14 }, { wch: 14 }, { wch: 20 }];
      window.XLSX.utils.book_append_sheet(wb, ws, 'Nguoi_Dung');
      window.XLSX.writeFile(wb, `Danh_Sach_Nguoi_Dung_${stamp}.xlsx`);
      toast(`Đã xuất ${list.length} tài khoản ra Excel!`, 'success');
    }
  };

  // Initial static shell
  container.innerHTML = `
    <div class="uwx-workspace">
      <div class="sysx-health-strip" id="usrHealthStrip"></div>
      <div class="uwx-toolbar" id="usrToolbar"></div>
      <div class="uwx-subbar" id="usrSubbar"></div>
      <div class="uwx-table-scroll" id="usrTableScroll"></div>
      <div class="uwx-ledger-foot" id="usrLedgerFoot"></div>
      <div id="usrPaginationBar"></div>
    </div>
  `;

  const renderBody = () => {
    const activeCnt = state.users.filter(u => u.isActive).length;
    const lockedCnt = state.users.length - activeCnt;
    const adminCnt = state.users.filter(u => u.roleName === 'Admin').length;

    // 1. Health Strip
    const healthEl = document.getElementById('usrHealthStrip');
    if (healthEl) {
      healthEl.innerHTML = `
        <div class="sysx-health-cell">
          <div class="sysx-health-icon"><i data-lucide="users"></i></div>
          <div class="sysx-health-body">
            <span class="sysx-health-lbl">Tổng tài khoản</span>
            <span class="sysx-health-val is-mono">${state.users.length} <span style="font-weight:500; font-size:11.5px; color:var(--text-muted);">(${adminCnt} Admin)</span></span>
          </div>
        </div>
        <div class="sysx-health-cell">
          <div class="sysx-health-icon is-green"><i data-lucide="user-check"></i></div>
          <div class="sysx-health-body">
            <span class="sysx-health-lbl">Đang hoạt động</span>
            <span class="sysx-health-val is-mono is-green">${activeCnt}</span>
          </div>
        </div>
        <div class="sysx-health-cell">
          <div class="sysx-health-icon is-amber"><i data-lucide="lock"></i></div>
          <div class="sysx-health-body">
            <span class="sysx-health-lbl">Đang bị khóa</span>
            <span class="sysx-health-val is-mono">${lockedCnt}</span>
          </div>
        </div>
        <div class="sysx-health-cell">
          <div class="sysx-health-icon is-violet"><i data-lucide="shield-check"></i></div>
          <div class="sysx-health-body">
            <span class="sysx-health-lbl">Nhóm vai trò RBAC</span>
            <span class="sysx-health-val is-mono">${state.roles.length} nhóm</span>
          </div>
        </div>
      `;
    }

    // 2. Primary Toolbar
    const tbEl = document.getElementById('usrToolbar');
    const isUsersTab = state.viewTab === 'users';
    const selCount = state.selectedIds.size;

    if (tbEl) {
      tbEl.innerHTML = `
        <div class="uwx-tb-left">
          <button type="button" id="usrBtnAdd" class="uwx-btn uwx-btn-primary">
            <i data-lucide="user-plus"></i>
            <span>Thêm tài khoản</span>
          </button>

          ${isUsersTab ? `
            <span id="usrSelChip" class="uwx-sel-chip" style="display:${selCount > 0 ? 'inline-flex' : 'none'};">
              <span>${selCount} đã chọn</span>
              <button type="button" id="usrBtnClearSel" title="Bỏ chọn">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </span>

            <button type="button" id="usrBtnBulkDel" class="uwx-btn uwx-btn-danger" ${selCount === 0 ? 'disabled' : ''}>
              <i data-lucide="trash-2"></i>
              <span>Xóa</span>
            </button>
          ` : ''}

          <span class="sysx-tb-sep"></span>

          <div class="uwx-seg" id="usrViewSeg">
            <button type="button" class="uwx-seg-item ${isUsersTab ? 'active' : ''}" data-utab="users">Danh sách tài khoản (${state.users.length})</button>
            <button type="button" class="uwx-seg-item ${!isUsersTab ? 'active' : ''}" data-utab="roles">Ma trận phân quyền (${state.roles.length})</button>
          </div>
        </div>

        <div class="uwx-tb-right">
          ${isUsersTab ? `
            <select id="usrQuickSort" class="uwx-select" title="Sắp xếp danh sách">
              <option value="role:asc" ${state.sortBy === 'role:asc' ? 'selected' : ''}>Admin ưu tiên</option>
              <option value="username:asc" ${state.sortBy === 'username:asc' ? 'selected' : ''}>Username A → Z</option>
              <option value="fullName:asc" ${state.sortBy === 'fullName:asc' ? 'selected' : ''}>Họ tên A → Z</option>
              <option value="lastLogin:desc" ${state.sortBy === 'lastLogin:desc' ? 'selected' : ''}>Đăng nhập gần nhất</option>
              <option value="created:desc" ${state.sortBy === 'created:desc' ? 'selected' : ''}>Tạo gần nhất</option>
            </select>

            <div class="uwx-search">
              <i data-lucide="search"></i>
              <input type="text" id="usrSearchInp" placeholder="Tìm username, họ tên, email, phòng ban..." value="${esc(state.search)}" autocomplete="off">
              <button type="button" id="usrClearSearch" class="uwx-search-clear ${state.search ? 'visible' : ''}" title="Xóa từ khóa">
                <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
              </button>
            </div>

            <button type="button" id="usrBtnExport" class="uwx-btn">
              <i data-lucide="file-spreadsheet"></i>
              <span>${selCount > 0 ? `Xuất Excel (${selCount})` : 'Xuất Excel'}</span>
            </button>
          ` : `
            <button type="button" id="usrBtnSavePerms" class="uwx-btn uwx-btn-primary">
              <i data-lucide="save"></i>
              <span>Lưu phân quyền${state.permDirty ? ' *' : ''}</span>
            </button>
          `}

          <button type="button" id="usrBtnRefresh" class="uwx-btn uwx-btn-icon" title="Làm mới dữ liệu">
            <i data-lucide="refresh-cw"></i>
          </button>
        </div>
      `;
    }

    if (isUsersTab) renderUsersTabView();
    else renderRolesTabView();

    bindToolbarEvents();
    refreshIcons();
  };

  const renderUsersTabView = () => {
    const filtered = getFilteredUsers();
    const depts = Array.from(new Set(state.users.map(u => (u.department || '').trim()).filter(Boolean)))
      .sort((a, b) => a.localeCompare(b, 'vi'));

    const hasAnyFilter = Boolean(state.search || state.roleFilter || state.statusFilter || state.deptFilter);

    const subEl = document.getElementById('usrSubbar');
    if (subEl) {
      subEl.style.display = '';
      subEl.innerHTML = `
        <div class="uwx-subbar-left">
          <select id="usrRoleFilter" class="uwx-select sysx-sub-select">
            <option value="">Tất cả vai trò (${state.roles.length})</option>
            ${state.roles.map(r => `<option value="${r.id}" ${state.roleFilter === r.id ? 'selected' : ''}>${esc(getRoleDisplayLabel(r.name))} (${r.userCount})</option>`).join('')}
          </select>

          <select id="usrStatusFilter" class="uwx-select sysx-sub-select">
            <option value="">Mọi trạng thái</option>
            <option value="active" ${state.statusFilter === 'active' ? 'selected' : ''}>Đang hoạt động</option>
            <option value="inactive" ${state.statusFilter === 'inactive' ? 'selected' : ''}>Đã khóa</option>
          </select>

          ${depts.length > 0 ? `
            <select id="usrDeptFilter" class="uwx-select sysx-sub-select">
              <option value="">Tất cả phòng ban (${depts.length})</option>
              ${depts.map(d => `<option value="${esc(d)}" ${state.deptFilter === d ? 'selected' : ''}>${esc(d)}</option>`).join('')}
            </select>
          ` : ''}
        </div>
        <div class="uwx-subbar-right">
          <span class="sysx-meta-txt">Hiển thị <strong>${filtered.length}</strong> / ${state.users.length} tài khoản</span>
          ${hasAnyFilter ? `
            <button type="button" id="usrBtnResetFilter" class="uwx-btn uwx-btn-xs">
              <i data-lucide="rotate-ccw"></i><span>Đặt lại</span>
            </button>
          ` : ''}
        </div>
      `;
    }

    const scrollEl = document.getElementById('usrTableScroll');
    const sliced = sliceMisaPage(filtered, state.page, state.pageSize);
    state.page = sliced.page;
    const pageItems = sliced.pageItems;

    if (scrollEl) {
      scrollEl.innerHTML = `
        <table class="uwx-table" style="min-width:980px;">
          <thead>
            <tr>
              <th class="uwx-col-check"><input type="checkbox" id="usrCheckAll" title="Chọn tất cả trang này"></th>
              <th style="min-width:220px;">Tài khoản &amp; Họ tên</th>
              <th style="min-width:200px;">Email &amp; Điện thoại</th>
              <th style="min-width:170px;">Phòng ban / Chức vụ</th>
              <th style="width:125px;">Vai trò</th>
              <th style="width:125px;">Trạng thái</th>
              <th style="width:148px;">Đăng nhập cuối</th>
              <th class="uwx-col-actions" style="width:146px;">Thao tác</th>
            </tr>
          </thead>
          <tbody id="usrTbody">
            ${pageItems.length === 0 ? `
              <tr>
                <td colspan="8" class="uwx-empty-cell">
                  <div class="uwx-empty-box">
                    <i data-lucide="users" style="width:28px;height:28px;opacity:0.45;"></i>
                    <span class="uwx-empty-title">Không tìm thấy tài khoản phù hợp</span>
                    <span class="uwx-empty-sub">Thử thay đổi bộ lọc hoặc nhấn "Thêm tài khoản" để tạo mới</span>
                  </div>
                </td>
              </tr>
            ` : pageItems.map(u => {
              const idSafe = esc(u.id);
              const self = isCurrentUser(u);
              const isSel = state.selectedIds.has(u.id);
              const initial = (u.fullName || u.username || 'U')[0].toUpperCase();
              const isAdmin = u.roleName === 'Admin';
              return `
                <tr data-id="${idSafe}" class="usr-row ${isSel ? 'is-selected' : ''}">
                  <td class="uwx-col-check">
                    <input type="checkbox" class="usr-row-chk" value="${idSafe}" ${isSel ? 'checked' : ''}>
                  </td>
                  <td>
                    <div class="sysx-user-cell">
                      <span class="sysx-avatar ${isAdmin ? 'is-admin' : ''}">${esc(initial)}</span>
                      <div class="sysx-user-info">
                        <span class="sysx-user-name">${esc(u.fullName || '—')}${self ? '<span class="sysx-you-tag">Bạn</span>' : ''}</span>
                        <span class="sysx-username">@${esc(u.username)}</span>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div style="font-size:12.5px; color:var(--text-main);">${esc(u.email || '—')}</div>
                    <div class="sysx-sub-txt">${esc(u.phone || 'Chưa cập nhật SĐT')}</div>
                  </td>
                  <td>
                    <div style="font-size:12.5px; font-weight:500;">${esc(u.department || '—')}</div>
                    <div class="sysx-sub-txt">${esc(u.position || '—')}</div>
                  </td>
                  <td>
                    <span class="sysx-role-pill ${getRolePillClass(u.roleName)}" title="${esc(u.roleDescription || u.roleName)}">${esc(getRoleDisplayLabel(u.roleName))}</span>
                  </td>
                  <td>
                    <span class="sysx-st-pill ${u.isActive ? 'is-active' : 'is-locked'}">
                      <span class="sysx-st-dot"></span>
                      ${u.isActive ? 'Hoạt động' : 'Đã khóa'}
                    </span>
                  </td>
                  <td><span class="sysx-date-mono">${esc(fmtDateTimeVi(u.lastLoginAt))}</span></td>
                  <td class="uwx-col-actions">
                    <div class="uwx-action-group">
                      <button type="button" class="uwx-icon-btn" data-edit="${idSafe}" title="Chỉnh sửa thông tin &amp; vai trò">
                        <i data-lucide="square-pen"></i>
                      </button>
                      <button type="button" class="uwx-icon-btn" data-pwd="${idSafe}" title="Đặt lại mật khẩu">
                        <i data-lucide="key-round"></i>
                      </button>
                      <button type="button" class="uwx-icon-btn" data-toggle="${idSafe}" ${self ? 'disabled' : ''} title="${self ? 'Không thể tự khóa tài khoản của bạn' : (u.isActive ? 'Khóa tài khoản' : 'Mở khóa tài khoản')}">
                        <i data-lucide="${u.isActive ? 'lock' : 'lock-open'}"></i>
                      </button>
                      <button type="button" class="uwx-icon-btn is-danger" data-del="${idSafe}" ${self ? 'disabled' : ''} title="${self ? 'Không thể tự xóa tài khoản của bạn' : 'Xóa tài khoản'}">
                        <i data-lucide="trash-2"></i>
                      </button>
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
    }

    const footEl = document.getElementById('usrLedgerFoot');
    if (footEl) {
      footEl.innerHTML = `
        <div class="uwx-ledger-metrics">
          <span class="uwx-ledger-metric">Tổng hiển thị: <strong>${filtered.length} tài khoản</strong></span>
          <span class="uwx-ledger-metric is-in">Hoạt động: <strong>${filtered.filter(u => u.isActive).length}</strong></span>
          <span class="uwx-ledger-metric">Đã khóa: <strong>${filtered.filter(u => !u.isActive).length}</strong></span>
        </div>
        <div style="font-size:11.5px; color:var(--text-muted);">Nhấp đúp dòng để chỉnh sửa nhanh thông tin &amp; vai trò</div>
      `;
    }

    renderMisaPagination('usrPaginationBar', {
      total: sliced.total,
      page: state.page,
      pageSize: state.pageSize,
      storageKey: 'xnk_users_page_size',
      label: 'tài khoản',
      scrollTarget: '#usrTableScroll',
      onPageChange: (p) => { state.page = p; renderBody(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; renderBody(); }
    });

    // Bind table & subbar events
    document.getElementById('usrRoleFilter')?.addEventListener('change', (e) => { state.roleFilter = e.target.value; state.page = 1; renderBody(); });
    document.getElementById('usrStatusFilter')?.addEventListener('change', (e) => { state.statusFilter = e.target.value; state.page = 1; renderBody(); });
    document.getElementById('usrDeptFilter')?.addEventListener('change', (e) => { state.deptFilter = e.target.value; state.page = 1; renderBody(); });
    document.getElementById('usrBtnResetFilter')?.addEventListener('click', () => {
      Object.assign(state, { search: '', roleFilter: '', statusFilter: '', deptFilter: '', page: 1 });
      renderBody();
    });

    const chkAll = document.getElementById('usrCheckAll');
    if (chkAll) {
      chkAll.checked = pageItems.length > 0 && pageItems.every(u => state.selectedIds.has(u.id));
      chkAll.indeterminate = !chkAll.checked && pageItems.some(u => state.selectedIds.has(u.id));
      chkAll.addEventListener('change', (e) => {
        pageItems.forEach(u => {
          if (isCurrentUser(u)) return;
          if (e.target.checked) state.selectedIds.add(u.id);
          else state.selectedIds.delete(u.id);
        });
        renderBody();
      });
    }

    document.querySelectorAll('.usr-row-chk').forEach(cb => {
      cb.addEventListener('click', e => e.stopPropagation());
      cb.addEventListener('change', () => {
        if (cb.checked) state.selectedIds.add(cb.value);
        else state.selectedIds.delete(cb.value);
        renderBody();
      });
    });

    document.querySelectorAll('tr.usr-row').forEach(tr => {
      tr.addEventListener('dblclick', (e) => {
        if (e.target.closest('button') || e.target.closest('input')) return;
        const u = state.users.find(x => x.id === tr.getAttribute('data-id'));
        if (u) openUserDrawer(u);
      });
    });

    document.querySelectorAll('[data-edit]').forEach(b => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const u = state.users.find(x => x.id === b.getAttribute('data-edit'));
      if (u) openUserDrawer(u);
    }));
    document.querySelectorAll('[data-pwd]').forEach(b => b.addEventListener('click', (e) => {
      e.stopPropagation();
      const u = state.users.find(x => x.id === b.getAttribute('data-pwd'));
      if (u) openResetPasswordDrawer(u);
    }));
    document.querySelectorAll('[data-toggle]').forEach(b => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const u = state.users.find(x => x.id === b.getAttribute('data-toggle'));
      if (!u || isCurrentUser(u)) return;
      try {
        const res = await api.patch(`/api/system/users/${u.id}/toggle-active`, {});
        toast(res?.message || 'Đã cập nhật trạng thái tài khoản', 'success');
        await loadAll();
      } catch {}
    }));
    document.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async (e) => {
      e.stopPropagation();
      const u = state.users.find(x => x.id === b.getAttribute('data-del'));
      if (!u || isCurrentUser(u)) return;
      await deleteSingleUser(u);
    }));
  };

  const renderRolesTabView = () => {
    const selectedRole = state.roles.find(r => r.id === state.selectedRoleId) || state.roles[0];
    const subEl = document.getElementById('usrSubbar');
    if (subEl) {
      subEl.style.display = '';
      subEl.innerHTML = `
        <div class="sysx-role-tabs">
          <span style="font-size:12px; font-weight:600; color:var(--text-muted); margin-right:4px;">Chọn vai trò:</span>
          ${state.roles.map(r => `
            <button type="button" class="sysx-role-tab ${r.id === selectedRole?.id ? 'active' : ''}" data-role-id="${esc(r.id)}">
              <span>${esc(getRoleDisplayLabel(r.name))}</span>
              <span class="sysx-role-cnt">${r.userCount}</span>
            </button>
          `).join('')}
        </div>
        <div class="uwx-subbar-right">
          <button type="button" class="uwx-btn uwx-btn-xs" id="usrPermResetDefaults" title="Khôi phục ma trận phân quyền tối ưu mặc định theo vai trò này">Khôi phục chuẩn vai trò</button>
          <button type="button" class="uwx-btn uwx-btn-xs" id="usrPermGrantAll">Chọn tất cả</button>
          <button type="button" class="uwx-btn uwx-btn-xs" id="usrPermViewOnly">Chỉ xem &amp; tải</button>
        </div>
      `;
    }

    const scrollEl = document.getElementById('usrTableScroll');
    if (scrollEl && selectedRole) {
      const totalChecked = selectedRole.permissions.reduce((sum, p) =>
        sum + PERM_COLS.filter(c => Boolean(p[c.field])).length, 0);
      const totalSlots = selectedRole.permissions.length * PERM_COLS.length;

      scrollEl.innerHTML = `
        <div style="padding:10px 16px; border-bottom:1px solid var(--border-color); background:var(--bg-surface); display:flex; align-items:center; justify-content:space-between; gap:10px; flex-wrap:wrap;">
          <div style="font-size:12.5px; color:var(--text-secondary);">
            Vai trò <span class="sysx-role-pill ${getRolePillClass(selectedRole.name)}" style="margin:0 4px;">${esc(getRoleDisplayLabel(selectedRole.name, true))}</span>
            — ${esc(selectedRole.description || 'Cấu hình quyền truy cập theo từng phân hệ nghiệp vụ')}
          </div>
          <span class="sysx-meta-txt" id="usrPermSummary">Đang bật <strong>${totalChecked}/${totalSlots}</strong> quyền · Bấm tiêu đề cột để chọn cả cột</span>
        </div>
        <table class="sysx-perm-table" id="rolePermMatrixTable">
          <thead>
            <tr>
              <th style="min-width:260px;">Phân hệ nghiệp vụ</th>
              ${PERM_COLS.map(c => `
                <th style="width:105px;">
                  <button type="button" class="sysx-perm-col-btn" data-toggle-col="${c.field}" title="Bật / tắt toàn bộ cột ${c.label}">
                    ${c.label}
                  </button>
                </th>
              `).join('')}
            </tr>
          </thead>
          <tbody>
            ${selectedRole.permissions.map((p, idx) => {
              const lockAdminSys = selectedRole.name === 'Admin' && p.module === 'System';
              return `
              <tr data-mod-idx="${idx}" data-locked="${lockAdminSys ? '1' : '0'}">
                <td>
                  <strong>${esc(p.name)}</strong>
                  <span style="font-size:11px; color:var(--text-muted); font-family:var(--font-mono); margin-left:5px;">(${esc(p.module)})</span>
                  ${lockAdminSys
                    ? `<span style="font-size:10.5px; color:var(--brand-primary); font-weight:600; margin-left:6px;">Khóa bảo vệ Admin</span>`
                    : `<button type="button" class="sysx-row-toggle" data-toggle-row="${idx}" title="Chọn / bỏ chọn toàn bộ dòng">Cả dòng</button>`}
                </td>
                ${PERM_COLS.map(c => `
                  <td>
                    <input type="checkbox" class="sysx-perm-chk" data-field="${c.field}" ${p[c.field] ? 'checked' : ''} ${lockAdminSys ? 'disabled title="Không thể tắt quyền Hệ thống của Admin"' : ''}>
                  </td>
                `).join('')}
              </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
    }

    const footEl = document.getElementById('usrLedgerFoot');
    if (footEl) {
      footEl.innerHTML = `
        <div class="uwx-ledger-metrics">
          <span class="uwx-ledger-metric">Ma trận RBAC: <strong>${selectedRole?.permissions?.length || 0} phân hệ × ${PERM_COLS.length} hành động</strong></span>
        </div>
        <div style="font-size:11.5px; color:var(--text-muted);">Thay đổi sẽ được ghi nhận tự động vào Nhật ký Hệ thống (Audit Log)</div>
      `;
    }
    const pagEl = document.getElementById('usrPaginationBar');
    if (pagEl) pagEl.innerHTML = '';

    // Bind role tab & matrix events
    const syncDirtyCounter = () => {
      state.permDirty = true;
      const saveBtn = document.getElementById('usrBtnSavePerms');
      if (saveBtn) saveBtn.querySelector('span').textContent = 'Lưu phân quyền *';
      const checks = document.querySelectorAll('#rolePermMatrixTable .sysx-perm-chk');
      const on = Array.from(checks).filter(c => c.checked).length;
      const sumEl = document.getElementById('usrPermSummary');
      if (sumEl) sumEl.innerHTML = `Đang bật <strong>${on}/${checks.length}</strong> quyền · Có thay đổi chưa lưu`;
    };

    document.querySelectorAll('[data-role-id]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.selectedRoleId = btn.getAttribute('data-role-id');
        state.permDirty = false;
        renderBody();
      });
    });

    document.querySelectorAll('#rolePermMatrixTable .sysx-perm-chk').forEach(cb => {
      cb.addEventListener('change', () => {
        const tr = cb.closest('tr');
        const field = cb.getAttribute('data-field');
        if (field === 'canView' && !cb.checked) {
          tr?.querySelectorAll('.sysx-perm-chk:not(:disabled)').forEach(other => {
            other.checked = false;
          });
        } else if (field !== 'canView' && cb.checked) {
          const viewCb = tr?.querySelector('input[data-field="canView"]');
          if (viewCb && !viewCb.disabled) viewCb.checked = true;
        }
        syncDirtyCounter();
      });
    });

    document.querySelectorAll('[data-toggle-col]').forEach(btn => {
      btn.addEventListener('click', () => {
        const field = btn.getAttribute('data-toggle-col');
        const cbs = Array.from(document.querySelectorAll(`#rolePermMatrixTable input[data-field="${field}"]:not(:disabled)`));
        const allOn = cbs.every(c => c.checked);
        cbs.forEach(c => {
          c.checked = !allOn;
          const tr = c.closest('tr');
          if (field === 'canView' && !c.checked) {
            tr?.querySelectorAll('.sysx-perm-chk:not(:disabled)').forEach(o => { o.checked = false; });
          } else if (field !== 'canView' && c.checked) {
            const v = tr?.querySelector('input[data-field="canView"]:not(:disabled)');
            if (v) v.checked = true;
          }
        });
        syncDirtyCounter();
      });
    });

    document.querySelectorAll('[data-toggle-row]').forEach(btn => {
      btn.addEventListener('click', () => {
        const tr = btn.closest('tr');
        const cbs = Array.from(tr.querySelectorAll('.sysx-perm-chk:not(:disabled)'));
        const allOn = cbs.every(c => c.checked);
        cbs.forEach(c => { c.checked = !allOn; });
        syncDirtyCounter();
      });
    });

    document.getElementById('usrPermGrantAll')?.addEventListener('click', () => {
      document.querySelectorAll('#rolePermMatrixTable .sysx-perm-chk:not(:disabled)').forEach(c => { c.checked = true; });
      syncDirtyCounter();
    });

    document.getElementById('usrPermViewOnly')?.addEventListener('click', () => {
      document.querySelectorAll('#rolePermMatrixTable .sysx-perm-chk:not(:disabled)').forEach(c => {
        const f = c.getAttribute('data-field');
        c.checked = f === 'canView' || f === 'canDownload';
      });
      syncDirtyCounter();
    });

    document.getElementById('usrPermResetDefaults')?.addEventListener('click', async () => {
      if (!selectedRole) return;
      const ok = await showConfirm({
        title: `Khôi phục quyền chuẩn cho ${getRoleDisplayLabel(selectedRole.name)}`,
        message: 'Ma trận phân quyền của vai trò này sẽ được đặt lại theo tiêu chuẩn bảo mật tối thiểu (Least Privilege) của IMEX N.',
        type: 'warning',
        confirmText: 'Khôi phục chuẩn',
        cancelText: 'Hủy bỏ'
      });
      if (!ok) return;
      try {
        await api.post(`/api/system/roles/${selectedRole.id}/reset-defaults`, {});
        toast(`Đã khôi phục quyền chuẩn cho vai trò ${getRoleDisplayLabel(selectedRole.name)}!`, 'success');
        await loadAll();
        await syncMyPermissions();
      } catch {}
    });
  };

  const bindToolbarEvents = () => {
    document.getElementById('usrBtnAdd')?.addEventListener('click', () => openUserDrawer(null));
    document.getElementById('usrBtnRefresh')?.addEventListener('click', loadAll);
    document.getElementById('usrBtnExport')?.addEventListener('click', exportUsersExcel);

    document.getElementById('usrBtnClearSel')?.addEventListener('click', () => {
      state.selectedIds.clear();
      renderBody();
    });

    document.getElementById('usrBtnBulkDel')?.addEventListener('click', async () => {
      const ids = Array.from(state.selectedIds).filter(id => {
        const u = state.users.find(x => x.id === id);
        return u && !isCurrentUser(u);
      });
      if (!ids.length) return;
      if (ids.length === 1) {
        await deleteSingleUser(state.users.find(x => x.id === ids[0]));
        return;
      }
      const ok = await showConfirm({
        title: `Xóa ${ids.length} tài khoản người dùng`,
        message: 'Các tài khoản bị xóa sẽ không thể đăng nhập lại vào hệ thống.',
        type: 'danger',
        confirmText: `Xóa ${ids.length} tài khoản`,
        cancelText: 'Hủy bỏ'
      });
      if (!ok) return;
      try {
        for (const id of ids) await api.delete(`/api/system/users/${id}`);
        toast(`Đã xóa ${ids.length} tài khoản!`, 'success');
        state.selectedIds.clear();
        await loadAll();
      } catch {}
    });

    document.querySelectorAll('#usrViewSeg .uwx-seg-item').forEach(btn => {
      btn.addEventListener('click', () => {
        state.viewTab = btn.getAttribute('data-utab');
        state.permDirty = false;
        renderBody();
      });
    });

    document.getElementById('usrQuickSort')?.addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      state.page = 1;
      renderBody();
    });

    const sInp = document.getElementById('usrSearchInp');
    const cBtn = document.getElementById('usrClearSearch');
    let t;
    sInp?.addEventListener('input', () => {
      cBtn?.classList.toggle('visible', sInp.value.trim().length > 0);
      clearTimeout(t);
      t = setTimeout(() => {
        state.search = sInp.value;
        state.page = 1;
        const pos = sInp.selectionStart;
        renderBody();
        const next = document.getElementById('usrSearchInp');
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      }, 150);
    });
    cBtn?.addEventListener('click', () => {
      state.search = '';
      state.page = 1;
      renderBody();
      document.getElementById('usrSearchInp')?.focus();
    });

    document.getElementById('usrBtnSavePerms')?.addEventListener('click', async () => {
      const selectedRole = state.roles.find(r => r.id === state.selectedRoleId) || state.roles[0];
      if (!selectedRole) return;
      const rows = document.querySelectorAll('#rolePermMatrixTable tbody tr');
      const perms = Array.from(rows).map(tr => {
        const idx = Number(tr.getAttribute('data-mod-idx'));
        const orig = selectedRole.permissions[idx];
        const rowObj = { module: orig.module, name: orig.name };
        PERM_COLS.forEach(c => {
          rowObj[c.field] = tr.querySelector(`[data-field="${c.field}"]`)?.checked ?? false;
        });
        return rowObj;
      });
      try {
        await api.put(`/api/system/roles/${selectedRole.id}/permissions`, { permissions: perms });
        toast(`Đã lưu ma trận phân quyền cho vai trò ${getRoleDisplayLabel(selectedRole.name)}!`, 'success');
        await loadAll();
        await syncMyPermissions();
      } catch {}
    });
  };

  const deleteSingleUser = async (u) => {
    if (!u) return;
    const ok = await showConfirm({
      title: 'Xóa tài khoản người dùng',
      message: 'Tài khoản bị xóa sẽ không thể đăng nhập lại vào hệ thống.',
      highlight: `@${u.username} (${u.fullName})`,
      type: 'danger',
      confirmText: 'Xóa tài khoản',
      cancelText: 'Hủy bỏ'
    });
    if (!ok) return;
    try {
      await api.delete(`/api/system/users/${u.id}`);
      toast(`Đã xóa tài khoản @${u.username}`, 'success');
      state.selectedIds.delete(u.id);
      await loadAll();
    } catch {}
  };

  const openUserDrawer = (user) => {
    const isEdit = Boolean(user);
    const self = isEdit && isCurrentUser(user);
    const titleHtml = `<span class="sdw-badge">${isEdit ? 'Chỉnh sửa' : 'Tạo mới'}</span><span>${isEdit ? `Tài khoản @${esc(user.username)}` : 'Thêm tài khoản người dùng mới'}</span>`;
    const bodyHtml = `
      <form id="formAdminUser" class="sdw-form" autocomplete="off">
        <div class="sdw-section">
          <div class="sdw-section-head">
            <span class="sdw-section-title">1. Thông tin đăng nhập &amp; Vai trò</span>
            <span class="sdw-section-sub">Quản trị truy cập hệ thống</span>
          </div>
          <div class="acc-form-grid">
            <div class="acc-field">
              <label class="acc-label">Tên đăng nhập <span class="acc-req">*</span></label>
              <input type="text" id="au-username" class="acc-input" required ${isEdit ? 'disabled' : ''} value="${esc(user?.username || '')}" autocomplete="off">
            </div>
            ${!isEdit ? `
              <div class="acc-field">
                <label class="acc-label">Mật khẩu khởi tạo <span class="acc-req">*</span></label>
                <div style="display:flex; gap:6px;">
                  <div class="pwdx-input-wrap" style="flex:1;">
                    <input type="password" id="au-password" class="acc-input" required minlength="8" value="" placeholder="Nhập mật khẩu mạnh (tối thiểu 8 ký tự)" autocomplete="new-password">
                    <button type="button" class="pwdx-eye-btn" id="auEyeBtn" title="Hiện / ẩn mật khẩu"><i data-lucide="eye"></i></button>
                  </div>
                  <button type="button" class="uwx-btn uwx-btn-xs" id="auGenPwd" title="Sinh mật khẩu mạnh">Tạo MK</button>
                </div>
              </div>
            ` : `
              <div class="acc-field">
                <label class="acc-label">Trạng thái tài khoản</label>
                <select id="au-active" class="acc-select" ${self ? 'disabled' : ''}>
                  <option value="true" ${user.isActive ? 'selected' : ''}>Đang hoạt động</option>
                  <option value="false" ${!user.isActive ? 'selected' : ''}>Đã khóa</option>
                </select>
              </div>
            `}
            <div class="acc-field span-2">
              <label class="acc-label">Vai trò hệ thống <span class="acc-req">*</span></label>
              <select id="au-role" class="acc-select" required>
                ${state.roles.map(r => `<option value="${r.id}" ${user?.roleId === r.id ? 'selected' : ''}>${esc(getRoleDisplayLabel(r.name, true))} — ${esc(r.description || '')}</option>`).join('')}
              </select>
            </div>
          </div>
        </div>

        <div class="sdw-section">
          <div class="sdw-section-head">
            <span class="sdw-section-title">2. Hồ sơ nhân sự</span>
            <span class="sdw-section-sub">Thông tin hiển thị trên chứng từ &amp; nhật ký</span>
          </div>
          <div class="acc-form-grid">
            <div class="acc-field span-2">
              <label class="acc-label">Họ và tên <span class="acc-req">*</span></label>
              <input type="text" id="au-fullname" class="acc-input" required value="${esc(user?.fullName || '')}" autocomplete="off">
            </div>
            <div class="acc-field">
              <label class="acc-label">Email <span class="acc-req">*</span></label>
              <input type="email" id="au-email" class="acc-input" required value="${esc(user?.email || '')}" autocomplete="off">
            </div>
            <div class="acc-field">
              <label class="acc-label">Số điện thoại</label>
              <input type="tel" id="au-phone" class="acc-input" value="${esc(user?.phone || '')}" autocomplete="off">
            </div>
            <div class="acc-field">
              <label class="acc-label">Phòng ban</label>
              <input type="text" id="au-dept" class="acc-input" value="${esc(user?.department || '')}" autocomplete="off">
            </div>
            <div class="acc-field">
              <label class="acc-label">Chức vụ</label>
              <input type="text" id="au-pos" class="acc-input" value="${esc(user?.position || '')}" autocomplete="off">
            </div>
          </div>
        </div>
      </form>
    `;
    const footerHtml = `
      <div class="sdw-footer-left">Bôi đen văn bản thoải mái — nhấn Hủy hoặc ✕ để đóng</div>
      <div class="sdw-footer-right">
        <button type="button" class="uwx-btn" onclick="window.closeModal()">Hủy bỏ</button>
        <button type="submit" form="formAdminUser" class="uwx-btn uwx-btn-primary">
          <i data-lucide="check"></i><span>${isEdit ? 'Lưu cập nhật' : 'Tạo tài khoản'}</span>
        </button>
      </div>
    `;

    openDrawer(titleHtml, bodyHtml, footerHtml, '580px');
    refreshIcons();

    document.getElementById('auEyeBtn')?.addEventListener('click', () => {
      const inp = document.getElementById('au-password');
      if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
    });
    document.getElementById('auGenPwd')?.addEventListener('click', () => {
      const inp = document.getElementById('au-password');
      if (inp) {
        inp.value = generateStrongPassword(12);
        inp.type = 'text';
        toast('Đã sinh mật khẩu mạnh ngẫu nhiên', 'info');
      }
    });

    document.getElementById('formAdminUser')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        if (isEdit) {
          await api.put(`/api/system/users/${user.id}`, {
            fullName: document.getElementById('au-fullname').value.trim(),
            email: document.getElementById('au-email').value.trim(),
            phone: document.getElementById('au-phone').value.trim() || null,
            department: document.getElementById('au-dept').value.trim() || null,
            position: document.getElementById('au-pos').value.trim() || null,
            roleId: document.getElementById('au-role').value,
            isActive: document.getElementById('au-active')?.value !== 'false'
          });
          toast(`Đã cập nhật tài khoản @${user.username}`, 'success');
        } else {
          await api.post('/api/system/users', {
            username: document.getElementById('au-username').value.trim(),
            password: document.getElementById('au-password').value,
            fullName: document.getElementById('au-fullname').value.trim(),
            email: document.getElementById('au-email').value.trim(),
            phone: document.getElementById('au-phone').value.trim() || null,
            department: document.getElementById('au-dept').value.trim() || null,
            position: document.getElementById('au-pos').value.trim() || null,
            roleId: document.getElementById('au-role').value,
            isActive: true
          });
          toast('Đã tạo tài khoản mới thành công!', 'success');
        }
        closeModal();
        await loadAll();
      } catch {}
    });
  };

  const openResetPasswordDrawer = (user) => {
    const titleHtml = `<span class="sdw-badge">Bảo mật</span><span>Đặt lại mật khẩu @${esc(user.username)}</span>`;
    const bodyHtml = `
      <form id="formResetPwd" class="sdw-form" autocomplete="off">
        <div class="sdw-section">
          <div class="sdw-section-head">
            <span class="sdw-section-title">Cấp mật khẩu mới cho ${esc(user.fullName)}</span>
          </div>
          <div class="acc-field">
            <label class="acc-label">Mật khẩu mới (tối thiểu 6 ký tự) <span class="acc-req">*</span></label>
            <div style="display:flex; gap:6px;">
              <div class="pwdx-input-wrap" style="flex:1;">
                <input type="password" id="rp-new-pwd" class="acc-input" required minlength="6" autocomplete="new-password">
                <button type="button" class="pwdx-eye-btn" id="rpEyeBtn" title="Hiện / ẩn"><i data-lucide="eye"></i></button>
              </div>
              <button type="button" class="uwx-btn uwx-btn-xs" id="rpGenBtn">Sinh MK</button>
              <button type="button" class="uwx-btn uwx-btn-xs" id="rpCopyBtn" title="Sao chép"><i data-lucide="copy"></i></button>
            </div>
          </div>
          <p style="font-size:12px; color:var(--text-muted); margin-top:10px; line-height:1.5;">
            Mật khẩu mới sẽ được mã hóa BCrypt trực tiếp vào cơ sở dữ liệu và ghi nhận trong Nhật ký Hệ thống.
          </p>
        </div>
      </form>
    `;
    const footerHtml = `
      <div class="sdw-footer-left"></div>
      <div class="sdw-footer-right">
        <button type="button" class="uwx-btn" onclick="window.closeModal()">Hủy bỏ</button>
        <button type="submit" form="formResetPwd" class="uwx-btn uwx-btn-primary">
          <i data-lucide="key-round"></i><span>Xác nhận đặt lại</span>
        </button>
      </div>
    `;
    openDrawer(titleHtml, bodyHtml, footerHtml, '480px');
    refreshIcons();

    document.getElementById('rpEyeBtn')?.addEventListener('click', () => {
      const inp = document.getElementById('rp-new-pwd');
      if (inp) inp.type = inp.type === 'password' ? 'text' : 'password';
    });
    document.getElementById('rpGenBtn')?.addEventListener('click', () => {
      const inp = document.getElementById('rp-new-pwd');
      if (inp) { inp.value = generateStrongPassword(12); inp.type = 'text'; }
    });
    document.getElementById('rpCopyBtn')?.addEventListener('click', () => {
      const val = document.getElementById('rp-new-pwd')?.value;
      if (!val) { toast('Chưa có mật khẩu để sao chép', 'warning'); return; }
      navigator.clipboard?.writeText(val).then(() => toast('Đã sao chép mật khẩu vào bộ nhớ tạm', 'success'));
    });

    document.getElementById('formResetPwd')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await api.post(`/api/system/users/${user.id}/reset-password`, {
          newPassword: document.getElementById('rp-new-pwd').value
        });
        toast(`Đã đặt lại mật khẩu cho @${user.username}`, 'success');
        closeModal();
      } catch {}
    });
  };

  await loadAll();
}
