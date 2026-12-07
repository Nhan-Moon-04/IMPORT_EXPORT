/**
 * IMEX N — Sao Lưu & Khôi Phục Cơ Sở Dữ Liệu PostgreSQL (/backup)
 * Chuẩn .uwx-workspace + .sysx-* (Light/Dark parity).
 * Bảo toàn 100% API: GET/POST /api/system/backups, download, restore, delete + audit logs.
 */
import { api, toast, openDrawer, closeModal, showConfirm, API_BASE, getToken } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';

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
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  });
}

function fmtRelativeVi(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  const diffMin = Math.floor((Date.now() - d.getTime()) / 60000);
  if (diffMin < 1) return 'Vừa xong';
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr} giờ trước`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay} ngày trước`;
}

function fmtBytes(bytes) {
  const b = Number(bytes || 0);
  if (b >= 1024 * 1024 * 1024) return `${(b / (1024 * 1024 * 1024)).toFixed(2)} GB`;
  if (b >= 1024 * 1024) return `${(b / (1024 * 1024)).toFixed(2)} MB`;
  if (b >= 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${b} B`;
}

export async function renderBackupPage(container) {
  const state = {
    overview: null,
    auditEvents: [],
    selectedFiles: new Set(),
    tierFilter: 'ALL',     // 'ALL' | 'Cloud' | 'Vps'
    typeFilter: 'ALL',     // 'ALL' | 'manual' | 'auto' | 'upload'
    keyword: '',
    sortBy: 'rank:asc',
    page: 1,
    pageSize: getMisaPageSize('xnk_backup_page_size', 20),
    isBackingUp: false
  };

  container.innerHTML = `
    <div class="uwx-workspace">
      <div class="sysx-health-strip" id="bkpHealthStrip"></div>
      <div class="uwx-toolbar" id="bkpToolbar"></div>
      <div class="uwx-table-scroll" id="bkpTableScroll">
        <div class="uwx-empty-box" style="padding:48px;">
          <div class="spinner"></div>
          <span class="uwx-empty-sub">Đang kiểm tra trạng thái PostgreSQL và danh sách bản sao lưu...</span>
        </div>
      </div>
      <div class="sysx-audit-strip" id="bkpAuditStrip" style="display:none;"></div>
      <div class="uwx-ledger-foot" id="bkpLedgerFoot"></div>
      <div id="bkpPaginationBar"></div>
    </div>
  `;

  const loadData = async () => {
    try {
      const [bkpRes, auditRes] = await Promise.all([
        api.get('/api/system/backups'),
        api.get('/api/system/audit-logs?module=Backup&pageSize=8').catch(() => ({ data: { items: [] } }))
      ]);
      state.overview = bkpRes?.data || null;
      state.auditEvents = auditRes?.data?.items || [];
      const validNames = new Set((state.overview?.backups || []).map(b => b.fileName));
      for (const f of Array.from(state.selectedFiles)) {
        if (!validNames.has(f)) state.selectedFiles.delete(f);
      }
      render();
    } catch (err) {
      const sc = document.getElementById('bkpTableScroll');
      if (sc) {
        sc.innerHTML = `<div class="uwx-empty-box" style="padding:48px; color:var(--amis-red);">Không thể kết nối API sao lưu: ${esc(err?.message || '')}</div>`;
      }
    }
  };

  const getFilteredBackups = () => {
    const raw = state.overview?.backups || [];
    const kw = state.keyword.trim().toLowerCase();
    let list = raw.filter(b => {
      const loc = b.storageLocation || 'Vps';
      if (state.tierFilter === 'Cloud' && loc !== 'Cloud') return false;
      if (state.tierFilter === 'Vps' && loc !== 'Vps') return false;

      const tLow = String(b.type || '').toLowerCase();
      const fLow = String(b.fileName || '').toLowerCase();
      const isUpload = tLow.includes('tải lên') || fLow.startsWith('upload_') || fLow.includes('_upload');
      const isAuto = tLow.includes('tự động') || fLow.includes('_auto');
      if (state.typeFilter === 'auto' && !isAuto) return false;
      if (state.typeFilter === 'upload' && !isUpload) return false;
      if (state.typeFilter === 'manual' && (isAuto || isUpload)) return false;
      if (kw && !fLow.includes(kw)) return false;
      return true;
    });

    const [col, dir] = String(state.sortBy || 'rank:asc').split(':');
    const mul = dir === 'desc' ? -1 : 1;
    list.sort((a, b) => {
      if (col === 'rank') return (Number(a.rank || 999) - Number(b.rank || 999)) * mul;
      if (col === 'sizeBytes') return (Number(a.sizeBytes || 0) - Number(b.sizeBytes || 0)) * mul;
      if (col === 'fileName') return String(a.fileName || '').localeCompare(String(b.fileName || ''), 'vi') * mul;
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return (ta - tb) * mul;
    });
    return list;
  };

  const render = () => {
    const o = state.overview || {
      databaseEngine: 'PostgreSQL 16',
      databaseName: 'xnk_db',
      databaseSizeFormatted: '0 MB',
      activeConnections: 0,
      totalRecords: 0,
      connected: false,
      backups: []
    };

    const backups = o.backups || [];
    const latestFile = backups[0] || null;
    const totalBackupBytes = backups.reduce((s, b) => s + Number(b.sizeBytes || 0), 0);
    const cloudCount = Number(o.cloudCount ?? backups.filter(b => b.storageLocation === 'Cloud').length);
    const vpsVisibleCount = Number(o.vpsVisibleCount ?? backups.filter(b => b.storageLocation !== 'Cloud').length);
    const maxCloud = Number(o.maxCloudBackups || 5);
    const maxTotal = Number(o.maxTotalBackups || 15);
    const maxVpsVisible = Math.max(0, maxTotal - maxCloud);
    const r2 = o.cloudStorage || null;
    const r2Pct = Math.min(100, Math.max(0, Number(r2?.usedPercent || 0)));
    const r2Color = r2Pct >= 90 ? 'var(--amis-red, #dc2626)' : (r2Pct >= 75 ? '#d97706' : 'var(--brand-primary, #2563eb)');

    // 1. Health Telemetry Strip
    const healthEl = document.getElementById('bkpHealthStrip');
    if (healthEl) {
      healthEl.innerHTML = `
        <div class="sysx-health-cell">
          <div class="sysx-health-icon ${o.connected ? 'is-green' : 'is-red'}"><i data-lucide="database"></i></div>
          <div class="sysx-health-body">
            <span class="sysx-health-lbl">CSDL PostgreSQL · ${esc(o.databaseName)}</span>
            <span class="sysx-health-val">${esc(o.databaseEngine)} · <span class="${o.connected ? 'is-green' : 'is-red'}" style="font-size:12px;">${o.connected ? 'Hoạt động' : 'Mất kết nối'}</span></span>
            <span style="font-size:11px; color:var(--text-muted);">${esc(o.databaseSizeFormatted)} · ${Number(o.totalRecords || 0).toLocaleString('vi-VN')} dòng · ${o.activeConnections} kết nối</span>
          </div>
        </div>
        <div class="sysx-health-cell">
          <div class="sysx-health-icon"><i data-lucide="cloud"></i></div>
          <div class="sysx-health-body">
            <span class="sysx-health-lbl">Cloudflare R2 (Top ${maxCloud} mới nhất)</span>
            <span class="sysx-health-val is-mono">${cloudCount} / ${maxCloud} <span style="font-weight:500; font-size:11.5px; color:var(--text-muted);">bản trên Cloud</span></span>
            <span style="font-size:11px; color:var(--text-muted);">Bản #1–#${maxCloud} trên VPS tự động ẩn · Mã hóa AES-GCM</span>
          </div>
        </div>
        <div class="sysx-health-cell">
          <div class="sysx-health-icon is-amber"><i data-lucide="hard-drive"></i></div>
          <div class="sysx-health-body">
            <span class="sysx-health-lbl">VPS cục bộ (#${maxCloud + 1}–#${maxTotal}) · Tổng ${backups.length}/${maxTotal}</span>
            <span class="sysx-health-val is-mono">${vpsVisibleCount} / ${maxVpsVisible} <span style="font-weight:500; font-size:11.5px; color:var(--text-muted);">bản hiển thị · ${fmtBytes(totalBackupBytes)}</span></span>
            <span style="font-size:11px; color:var(--text-muted);">${latestFile ? `Mới nhất: ${esc(fmtRelativeVi(latestFile.createdAt) || fmtDateTimeVi(latestFile.createdAt))}` : 'Chưa có bản sao lưu'}</span>
          </div>
        </div>
        <div class="sysx-health-cell" title="${r2?.isConfigured ? `Chứng từ: ${r2.documentUsedFormatted} (${r2.documentObjectCount} tệp) · Sao lưu: ${r2.backupUsedFormatted} (${r2.backupObjectCount} tệp)` : 'Chưa cấu hình Cloudflare R2'}">
          <div class="sysx-health-icon ${r2Pct >= 90 ? 'is-red' : 'is-violet'}"><i data-lucide="gauge"></i></div>
          <div class="sysx-health-body" style="width:100%;">
            <span class="sysx-health-lbl">Hạn mức Cloudflare R2 (Tối đa ${esc(r2?.quotaFormatted || '9.00 GB')})</span>
            ${r2?.isConfigured ? `
              <span class="sysx-health-val is-mono" style="font-size:12.5px;">
                ${esc(r2.usedFormatted)} <span style="font-weight:500; color:var(--text-muted);">/ ${esc(r2.quotaFormatted)}</span>
                <span style="font-size:11px; color:${r2Color}; margin-left:4px;">(${r2Pct.toFixed(1)}%)</span>
              </span>
              <div style="height:5px; border-radius:999px; background:var(--border-color); overflow:hidden; margin:4px 0 3px;">
                <div style="height:100%; width:${Math.max(r2Pct, r2.usedBytes > 0 ? 2 : 0)}%; background:${r2Color}; transition:width .25s ease;"></div>
              </div>
              <span style="font-size:11px; color:var(--text-muted);">Còn trống <strong>${esc(r2.remainingFormatted)}</strong> · CT: ${esc(r2.documentUsedFormatted)} · BKP: ${esc(r2.backupUsedFormatted)}</span>
            ` : `
              <span class="sysx-health-val" style="font-size:12.5px; color:var(--text-muted);">Chưa cấu hình R2 (lưu cục bộ VPS)</span>
            `}
          </div>
        </div>
      `;
    }

    // 2. Toolbar
    const selCount = state.selectedFiles.size;
    const tbEl = document.getElementById('bkpToolbar');
    if (tbEl) {
      tbEl.innerHTML = `
        <div class="uwx-tb-left">
          <button type="button" id="bkpBtnCreate" class="uwx-btn uwx-btn-primary" ${state.isBackingUp ? 'disabled' : ''}>
            <i data-lucide="database-backup"></i>
            <span>${state.isBackingUp ? 'Đang chạy pg_dump…' : 'Tạo bản sao lưu ngay'}</span>
          </button>

          <button type="button" id="bkpBtnUpload" class="uwx-btn" title="Tải tệp sao lưu .sql / .sql.gz / .dump từ máy tính lên kho sao lưu">
            <i data-lucide="upload-cloud"></i>
            <span>Tải tệp sao lưu lên</span>
          </button>

          <span id="bkpSelChip" class="uwx-sel-chip" style="display:${selCount > 0 ? 'inline-flex' : 'none'};">
            <span>${selCount} đã chọn</span>
            <button type="button" id="bkpBtnClearSel" title="Bỏ chọn">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </span>

          <button type="button" id="bkpBtnBulkDel" class="uwx-btn uwx-btn-danger" ${selCount === 0 ? 'disabled' : ''}>
            <i data-lucide="trash-2"></i>
            <span>Xóa</span>
          </button>

          <span class="sysx-tb-sep"></span>

          <div class="uwx-seg" id="bkpTierSeg">
            <button type="button" class="uwx-seg-item ${state.tierFilter === 'ALL' ? 'active' : ''}" data-tier="ALL">Tất cả (${backups.length})</button>
            <button type="button" class="uwx-seg-item ${state.tierFilter === 'Cloud' ? 'active' : ''}" data-tier="Cloud">Cloudflare R2 (${cloudCount}/${maxCloud})</button>
            <button type="button" class="uwx-seg-item ${state.tierFilter === 'Vps' ? 'active' : ''}" data-tier="Vps">VPS #${maxCloud + 1}–#${maxTotal} (${vpsVisibleCount})</button>
          </div>
        </div>

        <div class="uwx-tb-right">
          <select id="bkpTypeSel" class="uwx-select" title="Lọc theo phương thức tạo">
            <option value="ALL" ${state.typeFilter === 'ALL' ? 'selected' : ''}>Mọi phương thức</option>
            <option value="manual" ${state.typeFilter === 'manual' ? 'selected' : ''}>Thủ công (pg_dump)</option>
            <option value="auto" ${state.typeFilter === 'auto' ? 'selected' : ''}>Tự động</option>
            <option value="upload" ${state.typeFilter === 'upload' ? 'selected' : ''}>Tải lên</option>
          </select>

          <select id="bkpSortSel" class="uwx-select" title="Sắp xếp bản sao lưu">
            <option value="rank:asc" ${state.sortBy === 'rank:asc' ? 'selected' : ''}>Thứ tự mới nhất (#1 → #15)</option>
            <option value="createdAt:asc" ${state.sortBy === 'createdAt:asc' ? 'selected' : ''}>Cũ nhất trước</option>
            <option value="sizeBytes:desc" ${state.sortBy === 'sizeBytes:desc' ? 'selected' : ''}>Dung lượng lớn → nhỏ</option>
            <option value="fileName:asc" ${state.sortBy === 'fileName:asc' ? 'selected' : ''}>Tên tệp A → Z</option>
          </select>

          <div class="uwx-search">
            <i data-lucide="search"></i>
            <input type="text" id="bkpSearchInp" placeholder="Tìm tên tệp .sql.gz..." value="${esc(state.keyword)}" autocomplete="off">
            <button type="button" id="bkpClearSearch" class="uwx-search-clear ${state.keyword ? 'visible' : ''}" title="Xóa từ khóa">
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>

          <button type="button" id="bkpBtnRefresh" class="uwx-btn uwx-btn-icon" title="Làm mới danh sách">
            <i data-lucide="refresh-cw"></i>
          </button>
        </div>
      `;
    }

    // 3. Backup Table
    const filtered = getFilteredBackups();
    const sliced = sliceMisaPage(filtered, state.page, state.pageSize);
    state.page = sliced.page;
    const pageItems = sliced.pageItems;
    const latestName = latestFile?.fileName || '';

    const scrollEl = document.getElementById('bkpTableScroll');
    if (scrollEl) {
      scrollEl.innerHTML = `
        <table class="uwx-table" style="min-width:980px;">
          <thead>
            <tr>
              <th class="uwx-col-check"><input type="checkbox" id="bkpCheckAll" title="Chọn tất cả trang này"></th>
              <th style="width:175px;">Vị trí lưu trữ</th>
              <th style="min-width:280px;">Tên tệp sao lưu (.sql.gz)</th>
              <th style="width:120px;" class="uwx-th-right"><span class="uwx-th-content" style="justify-content:flex-end;">Dung lượng</span></th>
              <th style="width:190px;">Thời điểm tạo</th>
              <th style="width:150px;">Phương thức</th>
              <th class="uwx-col-actions" style="width:136px;">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            ${pageItems.length === 0 ? `
              <tr>
                <td colspan="7" class="uwx-empty-cell">
                  <div class="uwx-empty-box">
                    <i data-lucide="database-backup" style="width:28px;height:28px;opacity:0.45;"></i>
                    <span class="uwx-empty-title">${backups.length === 0 ? 'Chưa có tệp sao lưu PostgreSQL nào' : 'Không tìm thấy tệp sao lưu khớp bộ lọc'}</span>
                    <span class="uwx-empty-sub">Nhấn <strong>Tạo bản sao lưu ngay (pg_dump)</strong> — 5 bản mới nhất tự động đẩy lên Cloudflare R2, 10 bản cận kề lưu trên VPS</span>
                  </div>
                </td>
              </tr>
            ` : pageItems.map(b => {
              const fnSafe = esc(b.fileName);
              const isSel = state.selectedFiles.has(b.fileName);
              const isLatest = b.fileName === latestName;
              const isCloud = b.storageLocation === 'Cloud';
              const rankNum = Number(b.rank || 0);
              const rel = fmtRelativeVi(b.createdAt);
              return `
                <tr class="${isSel ? 'is-selected' : ''}">
                  <td class="uwx-col-check">
                    <input type="checkbox" class="bkp-row-chk" value="${fnSafe}" ${isSel ? 'checked' : ''}>
                  </td>
                  <td>
                    <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                      <span style="font-family:var(--font-mono); font-size:11px; font-weight:700; color:var(--text-muted);">#${rankNum || '—'}</span>
                      ${isCloud ? `
                        <span class="sysx-st-pill is-active" title="Bản sao lưu mã hóa trên Cloudflare R2 (bản sao cục bộ trên VPS được tự động ẩn)" style="background:rgba(37,99,235,0.12); color:var(--brand-primary); border-color:rgba(37,99,235,0.28);">
                          <i data-lucide="cloud" style="width:12px;height:12px;"></i>
                          <span>Cloudflare R2</span>
                        </span>
                      ` : `
                        <span class="sysx-role-pill is-staff" title="Lưu cục bộ trên VPS (hạng #6–#15)">
                          <i data-lucide="server" style="width:11px;height:11px;margin-right:3px;vertical-align:-1px;"></i>VPS cục bộ
                        </span>
                      `}
                    </div>
                    ${isCloud && b.mirroredOnVps ? '<div style="font-size:10.5px; color:var(--text-muted); margin-top:2px;">Đồng bộ VPS (ẩn trùng)</div>' : ''}
                  </td>
                  <td>
                    <span style="font-family:var(--font-mono); font-size:12.5px; font-weight:700; color:var(--brand-primary);">${fnSafe}</span>
                    ${isLatest ? '<span class="sysx-latest-tag">Mới nhất</span>' : ''}
                  </td>
                  <td class="uwx-num-cell" style="font-family:var(--font-mono); font-weight:700;">${esc(b.sizeFormatted)}</td>
                  <td>
                    <div class="sysx-date-mono">${esc(fmtDateTimeVi(b.createdAt))}</div>
                    ${rel ? `<div style="font-size:11px; color:var(--text-muted);">${esc(rel)}</div>` : ''}
                  </td>
                  <td><span class="sysx-role-pill is-staff">${esc(b.type)}</span></td>
                  <td class="uwx-col-actions">
                    <div class="uwx-action-group">
                      <button type="button" class="uwx-icon-btn" data-dl="${fnSafe}" title="Tải tệp sao lưu (.sql.gz)">
                        <i data-lucide="download"></i>
                      </button>
                      <button type="button" class="uwx-icon-btn" data-restore="${fnSafe}" title="Khôi phục cơ sở dữ liệu từ bản sao lưu này">
                        <i data-lucide="rotate-ccw"></i>
                      </button>
                      <button type="button" class="uwx-icon-btn is-danger" data-del="${fnSafe}" title="Xóa tệp sao lưu">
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

    // 4. Recent Backup Audit Strip
    const auditEl = document.getElementById('bkpAuditStrip');
    if (auditEl) {
      if (state.auditEvents.length > 0) {
        auditEl.style.display = '';
        auditEl.innerHTML = `
          <div class="sysx-audit-head">
            <span>Lịch sử thao tác Sao lưu &amp; Khôi phục gần đây</span>
            <span class="sysx-meta-txt">${state.auditEvents.length} sự kiện gần nhất</span>
          </div>
          <div class="sysx-audit-list">
            ${state.auditEvents.slice(0, 5).map(ev => `
              <div class="sysx-audit-item">
                <span style="min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">
                  <strong>@${esc(ev.userName || 'admin')}</strong> — ${esc(ev.description || ev.action)}
                </span>
                <span class="sysx-date-mono" style="font-size:11px;">${esc(fmtDateTimeVi(ev.timestamp))}</span>
              </div>
            `).join('')}
          </div>
        `;
      } else {
        auditEl.style.display = 'none';
      }
    }

    // 5. Ledger Footer
    const footEl = document.getElementById('bkpLedgerFoot');
    if (footEl) {
      const filtBytes = filtered.reduce((s, b) => s + Number(b.sizeBytes || 0), 0);
      footEl.innerHTML = `
        <div class="uwx-ledger-metrics">
          <span class="uwx-ledger-metric">Hiển thị: <strong>${filtered.length} / ${maxTotal} bản</strong></span>
          <span class="uwx-ledger-metric">Cloud R2: <strong>${cloudCount}/${maxCloud}</strong> · VPS: <strong>${vpsVisibleCount}/${maxVpsVisible}</strong></span>
          <span class="uwx-ledger-metric is-in">Tổng dung lượng: <strong>${fmtBytes(filtBytes)}</strong></span>
        </div>
        <div style="font-size:11.5px; color:var(--text-muted);">Chính sách tự động: Giữ tối đa 15 bản mới nhất (5 bản đầu lên Cloudflare R2, bản #6–#15 trên VPS, bản #16+ tự xóa)</div>
      `;
    }

    renderMisaPagination('bkpPaginationBar', {
      total: sliced.total,
      page: state.page,
      pageSize: state.pageSize,
      storageKey: 'xnk_backup_page_size',
      label: 'bản sao lưu',
      scrollTarget: '#bkpTableScroll',
      onPageChange: (p) => { state.page = p; render(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; render(); }
    });

    bindEvents(pageItems);
    refreshIcons();
  };

  const openRestoreConfirmDrawer = (fileName) => {
    const titleHtml = `<span class="sdw-badge" style="background:var(--amis-red-light); color:var(--amis-red);">Cảnh báo khôi phục</span><span>Khôi phục PostgreSQL</span>`;
    const bodyHtml = `
      <form id="formConfirmRestore" class="sdw-form" autocomplete="off">
        <div class="sdw-section" style="border-color:rgba(220,38,38,0.35);">
          <div class="sdw-section-head">
            <span class="sdw-section-title" style="color:var(--amis-red);">Xác nhận an toàn trước khi ghi đè dữ liệu</span>
          </div>
          <p style="font-size:13px; color:var(--text-main); line-height:1.55; margin:0 0 10px 0;">
            Toàn bộ dữ liệu hiện tại trong database <strong>${esc(state.overview?.databaseName || 'xnk_db')}</strong> sẽ được khôi phục về đúng trạng thái trong tệp:
          </p>
          <div style="padding:9px 12px; border-radius:7px; background:var(--bg-subtle); border:1px solid var(--border-color); font-family:var(--font-mono); font-size:12.5px; font-weight:700; color:var(--brand-primary); margin-bottom:14px;">
            ${esc(fileName)}
          </div>
          <div class="acc-field" style="margin-bottom:12px;">
            <label class="acc-label">Nhập chính xác <strong>KHOI PHUC</strong> để xác nhận <span class="acc-req">*</span></label>
            <input type="text" id="bkpRestoreCode" class="acc-input" required autocomplete="off">
          </div>
          <label style="display:flex; align-items:flex-start; gap:8px; font-size:12.5px; color:var(--text-secondary); cursor:pointer;">
            <input type="checkbox" id="bkpRestoreAck" style="margin-top:2px; accent-color:#dc2626;" required>
            <span>Tôi hiểu thao tác này sẽ ghi đè dữ liệu hiện tại và đã tải bản sao lưu dự phòng nếu cần.</span>
          </label>
        </div>
      </form>
    `;
    const footerHtml = `
      <div class="sdw-footer-left"></div>
      <div class="sdw-footer-right">
        <button type="button" class="uwx-btn" onclick="window.closeModal()">Hủy bỏ</button>
        <button type="submit" form="formConfirmRestore" class="uwx-btn uwx-btn-danger" id="bkpDoRestoreBtn" disabled>
          <i data-lucide="rotate-ccw"></i><span>Tiến hành khôi phục</span>
        </button>
      </div>
    `;
    openDrawer(titleHtml, bodyHtml, footerHtml, '500px');
    refreshIcons();

    const codeInp = document.getElementById('bkpRestoreCode');
    const ackChk = document.getElementById('bkpRestoreAck');
    const submitBtn = document.getElementById('bkpDoRestoreBtn');
    const syncGate = () => {
      const ok = codeInp?.value.trim().toUpperCase() === 'KHOI PHUC' && Boolean(ackChk?.checked);
      if (submitBtn) submitBtn.disabled = !ok;
    };
    codeInp?.addEventListener('input', syncGate);
    ackChk?.addEventListener('change', syncGate);

    document.getElementById('formConfirmRestore')?.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Đang khôi phục CSDL...'; }
      try {
        const res = await api.post(`/api/system/backups/${encodeURIComponent(fileName)}/restore`, {});
        toast(res?.message || `Khôi phục từ ${fileName} thành công!`, 'success');
        closeModal();
        await loadData();
      } catch {
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Tiến hành khôi phục'; }
      }
    });
  };

  const openUploadBackupDrawer = () => {
    const r2 = state.overview?.cloudStorage || null;
    const r2Pct = Math.min(100, Math.max(0, Number(r2?.usedPercent || 0)));
    const r2Color = r2Pct >= 90 ? 'var(--amis-red, #dc2626)' : (r2Pct >= 75 ? '#d97706' : 'var(--brand-primary, #2563eb)');
    const quotaBoxHtml = r2?.isConfigured ? `
      <div style="padding:10px 12px; border-radius:8px; background:var(--bg-subtle); border:1px solid var(--border-color); margin-bottom:12px;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; font-size:12px;">
          <strong style="color:var(--text-main);">Cloudflare R2 (Giới hạn an toàn ${esc(r2.quotaFormatted)})</strong>
          <span style="font-family:var(--font-mono); font-weight:700; color:${r2Color};">${esc(r2.usedFormatted)} / ${esc(r2.quotaFormatted)}</span>
        </div>
        <div style="height:5px; border-radius:999px; background:var(--border-color); overflow:hidden; margin:6px 0 4px;">
          <div style="height:100%; width:${Math.max(r2Pct, r2.usedBytes > 0 ? 2 : 0)}%; background:${r2Color};"></div>
        </div>
        <div style="font-size:11.5px; color:var(--text-muted);">Còn trống <strong style="color:var(--text-main);">${esc(r2.remainingFormatted)}</strong> · Tệp mới sẽ lưu Cloud (#1) &amp; tự động xoay vòng 5 Cloud + 10 VPS</div>
      </div>
    ` : '';

    const titleHtml = `<span class="sdw-badge" style="background:var(--amis-blue-light); color:var(--brand-primary);">Upload SQL / Dump</span><span>Tải tệp sao lưu PostgreSQL lên</span>`;
    const bodyHtml = `
      <form id="formUploadBackup" class="sdw-form" autocomplete="off">
        <div class="sdw-section">
          <div class="sdw-section-head">
            <span class="sdw-section-title">Chọn tệp sao lưu từ máy tính</span>
          </div>
          ${quotaBoxHtml}
          <label for="bkpUploadInput" id="bkpDropZone" style="display:flex; flex-direction:column; align-items:center; justify-content:center; gap:8px; padding:26px 16px; border:1.5px dashed var(--border-strong, var(--border-color)); border-radius:10px; background:var(--bg-subtle); cursor:pointer; text-align:center; transition:border-color .15s ease, background-color .15s ease;">
            <i data-lucide="upload-cloud" style="width:28px; height:28px; color:var(--brand-primary);"></i>
            <span style="font-size:13.5px; font-weight:600; color:var(--text-main);">Kéo thả tệp vào đây hoặc nhấn để chọn tệp</span>
            <span style="font-size:12px; color:var(--text-muted);">Hỗ trợ: <code>.sql.gz</code>, <code>.sql</code>, <code>.gz</code>, <code>.dump</code> (tối đa 100&nbsp;MB)</span>
            <input type="file" id="bkpUploadInput" accept=".sql,.gz,.dump,application/gzip,application/sql" style="display:none;">
          </label>

          <div id="bkpUploadPreview" style="display:none; margin-top:12px; padding:10px 12px; border-radius:8px; background:var(--bg-surface); border:1px solid var(--border-color); align-items:center; justify-content:space-between; gap:10px;">
            <div style="min-width:0;">
              <div id="bkpUploadFileName" style="font-family:var(--font-mono); font-size:12.5px; font-weight:700; color:var(--brand-primary); overflow:hidden; text-overflow:ellipsis; white-space:nowrap;"></div>
              <div id="bkpUploadFileMeta" style="font-size:11.5px; color:var(--text-muted); margin-top:2px;"></div>
            </div>
            <button type="button" id="bkpClearUploadFile" class="uwx-btn uwx-btn-icon" title="Chọn tệp khác" aria-label="Chọn tệp khác">
              <i data-lucide="x"></i>
            </button>
          </div>

          <div id="bkpUploadProgressWrap" style="display:none; margin-top:12px;">
            <div style="display:flex; justify-content:space-between; font-size:12px; color:var(--text-secondary); margin-bottom:5px;">
              <span>Đang tải tệp sao lưu lên máy chủ…</span>
              <span id="bkpUploadPct" style="font-family:var(--font-mono); font-weight:700;">0%</span>
            </div>
            <div style="height:6px; border-radius:999px; background:var(--bg-subtle); overflow:hidden;">
              <div id="bkpUploadBar" style="height:100%; width:0%; background:var(--brand-primary); transition:width .15s ease;"></div>
            </div>
          </div>

          <label style="display:flex; align-items:flex-start; gap:8px; margin-top:14px; font-size:12.5px; color:var(--text-secondary); cursor:pointer;">
            <input type="checkbox" id="bkpOpenRestoreAfter" style="margin-top:2px;">
            <span>Mở ngay bước xác nhận <strong>Khôi phục CSDL</strong> sau khi tải lên thành công</span>
          </label>
        </div>
      </form>
    `;
    const footerHtml = `
      <div class="sdw-footer-left"></div>
      <div class="sdw-footer-right">
        <button type="button" class="uwx-btn" onclick="window.closeModal()">Hủy bỏ</button>
        <button type="submit" form="formUploadBackup" class="uwx-btn uwx-btn-primary" id="bkpDoUploadBtn" disabled>
          <i data-lucide="upload"></i><span>Tải lên kho sao lưu</span>
        </button>
      </div>
    `;
    openDrawer(titleHtml, bodyHtml, footerHtml, '500px');
    refreshIcons();

    let selectedFile = null;
    const inp = document.getElementById('bkpUploadInput');
    const dz = document.getElementById('bkpDropZone');
    const prev = document.getElementById('bkpUploadPreview');
    const fnEl = document.getElementById('bkpUploadFileName');
    const metaEl = document.getElementById('bkpUploadFileMeta');
    const submitBtn = document.getElementById('bkpDoUploadBtn');
    const progWrap = document.getElementById('bkpUploadProgressWrap');
    const progBar = document.getElementById('bkpUploadBar');
    const progPct = document.getElementById('bkpUploadPct');

    const pickFile = (file) => {
      if (!file) return;
      const lower = String(file.name || '').toLowerCase();
      if (!lower.endsWith('.sql.gz') && !lower.endsWith('.sql') && !lower.endsWith('.gz') && !lower.endsWith('.dump')) {
        toast('Chỉ hỗ trợ tệp sao lưu .sql, .sql.gz, .gz hoặc .dump.', 'warning');
        return;
      }
      if (file.size <= 0 || file.size > 100 * 1024 * 1024) {
        toast('Dung lượng tệp sao lưu phải nằm trong khoảng 1 byte – 100 MB.', 'warning');
        return;
      }
      selectedFile = file;
      if (fnEl) fnEl.textContent = file.name;
      if (metaEl) {
        const rem = Number(r2?.remainingBytes ?? -1);
        if (r2?.isConfigured && rem >= 0) {
          const afterRem = Math.max(0, rem - file.size);
          metaEl.textContent = `Dung lượng: ${fmtBytes(file.size)} · Sau tải lên ước tính còn trống ${fmtBytes(afterRem)} trên R2`;
        } else {
          metaEl.textContent = `Dung lượng: ${fmtBytes(file.size)}`;
        }
      }
      if (prev) prev.style.display = 'flex';
      if (submitBtn) submitBtn.disabled = false;
    };

    inp?.addEventListener('change', () => pickFile(inp.files?.[0]));
    document.getElementById('bkpClearUploadFile')?.addEventListener('click', () => {
      selectedFile = null;
      if (inp) inp.value = '';
      if (prev) prev.style.display = 'none';
      if (submitBtn) submitBtn.disabled = true;
    });

    if (dz) {
      ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, (e) => {
        e.preventDefault();
        dz.style.borderColor = 'var(--brand-primary)';
        dz.style.background = 'var(--amis-blue-light)';
      }));
      ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, (e) => {
        e.preventDefault();
        dz.style.borderColor = '';
        dz.style.background = 'var(--bg-subtle)';
      }));
      dz.addEventListener('drop', (e) => pickFile(e.dataTransfer?.files?.[0]));
    }

    document.getElementById('formUploadBackup')?.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!selectedFile) return;
      const openRestoreAfter = Boolean(document.getElementById('bkpOpenRestoreAfter')?.checked);
      if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Đang tải lên…'; }
      if (progWrap) progWrap.style.display = 'block';

      const formData = new FormData();
      formData.append('file', selectedFile);

      const xhr = new XMLHttpRequest();
      xhr.open('POST', `${API_BASE}/api/system/backups/upload`, true);
      const token = getToken();
      if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

      xhr.upload.onprogress = (ev) => {
        if (!ev.lengthComputable) return;
        const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
        if (progBar) progBar.style.width = `${pct}%`;
        if (progPct) progPct.textContent = `${pct}%`;
      };

      xhr.onload = async () => {
        let json = null;
        try { json = JSON.parse(xhr.responseText || '{}'); } catch {}
        if (xhr.status >= 200 && xhr.status < 300 && json?.success) {
          const uploadedName = json?.data?.fileName;
          toast(json?.message || 'Đã tải tệp sao lưu lên thành công!', 'success');
          api.invalidateCache?.();
          closeModal();
          await loadData();
          if (openRestoreAfter && uploadedName) {
            openRestoreConfirmDrawer(uploadedName);
          }
        } else {
          const msg = json?.message || (xhr.status === 413
            ? 'Tệp vượt quá giới hạn dung lượng máy chủ hoặc hạn mức lưu trữ 9 GB Cloudflare R2.'
            : `Tải tệp sao lưu thất bại (HTTP ${xhr.status}).`);
          toast(msg, 'error');
          if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Tải lên kho sao lưu'; }
        }
      };

      xhr.onerror = () => {
        toast('Không thể kết nối máy chủ khi tải tệp sao lưu.', 'error');
        if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Tải lên kho sao lưu'; }
      };

      xhr.send(formData);
    });
  };

  const bindEvents = (pageItems) => {
    document.getElementById('bkpBtnRefresh')?.addEventListener('click', loadData);
    document.getElementById('bkpBtnUpload')?.addEventListener('click', openUploadBackupDrawer);

    document.getElementById('bkpBtnCreate')?.addEventListener('click', async () => {
      if (state.isBackingUp) return;
      state.isBackingUp = true;
      render();
      try {
        const res = await api.post('/api/system/backups', {});
        toast(res?.message || 'Đã tạo bản sao lưu PostgreSQL thành công!', 'success');
      } catch {}
      state.isBackingUp = false;
      await loadData();
    });

    document.getElementById('bkpBtnClearSel')?.addEventListener('click', () => {
      state.selectedFiles.clear();
      render();
    });

    document.getElementById('bkpBtnBulkDel')?.addEventListener('click', async () => {
      const files = Array.from(state.selectedFiles);
      if (!files.length) return;
      const ok = await showConfirm({
        title: `Xóa ${files.length} tệp sao lưu`,
        message: 'Các tệp sao lưu bị xóa sẽ không thể khôi phục lại từ máy chủ.',
        highlight: files.length === 1 ? files[0] : `${files.length} tệp .sql.gz`,
        type: 'danger',
        confirmText: `Xóa ${files.length} tệp`,
        cancelText: 'Hủy bỏ'
      });
      if (!ok) return;
      try {
        for (const f of files) {
          await api.delete(`/api/system/backups/${encodeURIComponent(f)}`);
        }
        toast(`Đã xóa ${files.length} tệp sao lưu!`, 'success');
        state.selectedFiles.clear();
        await loadData();
      } catch {}
    });

    document.querySelectorAll('#bkpTierSeg .uwx-seg-item').forEach(btn => {
      btn.addEventListener('click', () => {
        state.tierFilter = btn.getAttribute('data-tier') || 'ALL';
        state.page = 1;
        render();
      });
    });

    document.getElementById('bkpTypeSel')?.addEventListener('change', (e) => {
      state.typeFilter = e.target.value || 'ALL';
      state.page = 1;
      render();
    });

    document.getElementById('bkpSortSel')?.addEventListener('change', (e) => {
      state.sortBy = e.target.value;
      state.page = 1;
      render();
    });

    const sInp = document.getElementById('bkpSearchInp');
    const cBtn = document.getElementById('bkpClearSearch');
    let timer;
    sInp?.addEventListener('input', () => {
      cBtn?.classList.toggle('visible', sInp.value.trim().length > 0);
      clearTimeout(timer);
      timer = setTimeout(() => {
        state.keyword = sInp.value;
        state.page = 1;
        const pos = sInp.selectionStart;
        render();
        const next = document.getElementById('bkpSearchInp');
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      }, 150);
    });
    cBtn?.addEventListener('click', () => {
      state.keyword = '';
      state.page = 1;
      render();
      document.getElementById('bkpSearchInp')?.focus();
    });

    const chkAll = document.getElementById('bkpCheckAll');
    if (chkAll) {
      chkAll.checked = pageItems.length > 0 && pageItems.every(b => state.selectedFiles.has(b.fileName));
      chkAll.indeterminate = !chkAll.checked && pageItems.some(b => state.selectedFiles.has(b.fileName));
      chkAll.addEventListener('change', (e) => {
        pageItems.forEach(b => {
          if (e.target.checked) state.selectedFiles.add(b.fileName);
          else state.selectedFiles.delete(b.fileName);
        });
        render();
      });
    }

    document.querySelectorAll('.bkp-row-chk').forEach(cb => {
      cb.addEventListener('change', () => {
        if (cb.checked) state.selectedFiles.add(cb.value);
        else state.selectedFiles.delete(cb.value);
        render();
      });
    });

    document.querySelectorAll('[data-dl]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const name = btn.getAttribute('data-dl');
        try {
          const resp = await fetch(`${API_BASE}/api/system/backups/${encodeURIComponent(name)}/download`, {
            headers: { Authorization: `Bearer ${getToken()}` }
          });
          if (!resp.ok) throw new Error('Không thể tải tệp sao lưu');
          const blob = await resp.blob();
          const url = URL.createObjectURL(blob);
          const a = Object.assign(document.createElement('a'), { href: url, download: name });
          document.body.appendChild(a); a.click(); a.remove();
          URL.revokeObjectURL(url);
          toast(`Đã tải xuống ${name}`, 'success');
        } catch (err) {
          toast(err.message || 'Lỗi tải tệp sao lưu', 'error');
        }
      });
    });

    document.querySelectorAll('[data-restore]').forEach(btn => {
      btn.addEventListener('click', () => openRestoreConfirmDrawer(btn.getAttribute('data-restore')));
    });

    document.querySelectorAll('[data-del]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const name = btn.getAttribute('data-del');
        const ok = await showConfirm({
          title: 'Xóa tệp sao lưu',
          message: 'Bạn có chắc chắn muốn xóa vĩnh viễn bản sao lưu này khỏi máy chủ?',
          highlight: name,
          type: 'danger',
          confirmText: 'Xóa tệp',
          cancelText: 'Hủy bỏ'
        });
        if (!ok) return;
        try {
          await api.delete(`/api/system/backups/${encodeURIComponent(name)}`);
          toast(`Đã xóa bản sao lưu ${name}`, 'success');
          state.selectedFiles.delete(name);
          await loadData();
        } catch {}
      });
    });
  };

  await loadData();
}
