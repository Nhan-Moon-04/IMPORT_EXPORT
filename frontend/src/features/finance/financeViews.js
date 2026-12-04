/**
 * IMEX N — 3 Trang Tài Chính Thuần Giá Trị Lô Hàng Nhập
 *  1. /costs           — Giá trị lô hàng nhập (USD ngoại tệ & VNĐ nội địa, không phí tàu/thuế)
 *  2. /payments        — Thanh toán & Dòng tiền (Công nợ NCC từng lô, ghi nhận đợt T/T / UNC, biểu đồ dòng tiền)
 *  3. /cost-allocation — Phân bổ giá vốn thuần hàng hóa (Bóc tách đơn giá sợi/kg & tổng hợp theo NCC)
 */
import { api, toast, showConfirm, openDrawer, closeModal } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';
import {
  getGlobalUsdRate,
  setGlobalUsdRate,
  addOrUpdatePaymentRecord,
  deletePaymentRecord,
  loadImportFinanceDataset,
  fmtUsd,
  fmtVnd,
  fmtOrig,
  fmtDateVi,
  STAGE_LABELS
} from './financeStore.js';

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

let activeFinanceChartCleanup = null;
function disposeActiveChart() {
  if (typeof activeFinanceChartCleanup === 'function') {
    activeFinanceChartCleanup();
    activeFinanceChartCleanup = null;
  }
}

function renderTopFinanceNav(activeTab, usdRate) {
  return `
    <div class="finx-nav-strip">
      <div class="finx-nav-tabs" role="tablist" aria-label="Phân hệ Tài chính">
        <button type="button" class="finx-nav-tab ${activeTab === 'costs' ? 'active' : ''}" data-fin-route="costs">
          <i data-lucide="wallet"></i>
          <span>Giá trị lô nhập</span>
        </button>
        <button type="button" class="finx-nav-tab ${activeTab === 'payments' ? 'active' : ''}" data-fin-route="payments">
          <i data-lucide="credit-card"></i>
          <span>Thanh toán &amp; Dòng tiền</span>
        </button>
        <button type="button" class="finx-nav-tab ${activeTab === 'cost-allocation' ? 'active' : ''}" data-fin-route="cost-allocation">
          <i data-lucide="pie-chart"></i>
          <span>Phân bổ giá vốn</span>
        </button>
      </div>

      <div class="finx-rate-box" title="Tỷ giá tham chiếu để quy đổi các lô USD sang VNĐ (không cộng chi phí tàu/thuế)">
        <i data-lucide="coins" style="width:14px;height:14px;color:var(--fn-amber);"></i>
        <span>Tỷ giá QĐ (VNĐ/USD):</span>
        <input type="number" id="finxGlobalUsdRate" class="finx-rate-input" min="10000" max="100000" step="10" value="${esc(usdRate)}">
        <button type="button" class="uwx-btn uwx-btn-xs" id="finxApplyRateBtn">Áp dụng</button>
      </div>
    </div>
  `;
}

function bindTopFinanceNav(container, activeTab, onReload) {
  container.querySelectorAll('[data-fin-route]').forEach(btn => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-fin-route');
      if (target && target !== activeTab) window.appNavigateTo?.(target);
    });
  });

  const applyRate = () => {
    const val = Number(document.getElementById('finxGlobalUsdRate')?.value || 25500);
    if (!Number.isFinite(val) || val < 10000) {
      toast('Tỷ giá quy đổi USD/VNĐ không hợp lệ', 'warning');
      return;
    }
    const saved = setGlobalUsdRate(val);
    toast(`Đã cập nhật tỷ giá quy đổi: ${saved.toLocaleString('vi-VN')} ₫/USD`, 'success');
    onReload();
  };

  document.getElementById('finxApplyRateBtn')?.addEventListener('click', applyRate);
  document.getElementById('finxGlobalUsdRate')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); applyRate(); }
  });
}

// ============================================================================
// SHARED SLIDE-OVER DRAWER: GHI NHẬN / SỬA ĐỢT THANH TOÁN TIỀN HÀNG
// ============================================================================
export function openPaymentDrawer({ shipments, defaultShipmentId = '', editRecord = null, onSaved }) {
  const isEdit = Boolean(editRecord);
  const targetShipId = editRecord?.shipmentId || defaultShipmentId || (shipments[0]?.id || '');

  const shipOptions = shipments.map(s => `
    <option value="${esc(s.id)}" ${String(s.id) === String(targetShipId) ? 'selected' : ''}>
      ${esc(s.shipmentCode)} — ${esc(s.supplierName)} (${fmtOrig(s.goodsValue, s.currency)})
    </option>
  `).join('');

  const bodyHtml = `
    <form id="finxPayForm" class="sdw-form" autocomplete="off">
      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">1. Lô hàng nhập khẩu thanh toán</span>
          <span class="sdw-section-sub">Chỉ tính trên giá trị tiền hàng của lô nhập</span>
        </div>
        <div class="sdw-field" style="margin-bottom:10px;">
          <label class="sdw-label required" for="fpShipId">Chọn lô hàng nhập</label>
          <select id="fpShipId" class="sdw-select" required ${isEdit ? 'disabled' : ''}>
            <option value="">-- Chọn lô hàng nhập --</option>
            ${shipOptions}
          </select>
        </div>
        <div class="finx-summary-box" id="fpShipSummary">
          <div class="finx-summary-cell"><span>Giá trị lô hàng</span><strong id="fpSumTotal">—</strong></div>
          <div class="finx-summary-cell"><span>Đã thanh toán</span><strong id="fpSumPaid" style="color:var(--fn-emerald);">—</strong></div>
          <div class="finx-summary-cell"><span>Còn phải trả</span><strong id="fpSumRemain" style="color:var(--fn-rose);">—</strong></div>
        </div>
        <div class="finx-quick-row" id="fpQuickRow"></div>
      </div>

      <div class="sdw-section">
        <div class="sdw-section-head">
          <span class="sdw-section-title">2. Chi tiết giao dịch thanh toán</span>
          <span class="sdw-section-sub">Nhập đúng nguyên tệ USD hoặc VNĐ của lô hàng</span>
        </div>
        <div class="sdw-grid-2" style="margin-bottom:10px;">
          <div class="sdw-field">
            <label class="sdw-label required" for="fpDate">Ngày chuyển tiền</label>
            <input type="date" id="fpDate" class="sdw-input" required value="${esc(editRecord?.date || new Date().toISOString().slice(0, 10))}">
          </div>
          <div class="sdw-field">
            <label class="sdw-label required" for="fpStage">Đợt thanh toán</label>
            <select id="fpStage" class="sdw-select" required>
              <option value="deposit" ${editRecord?.stage === 'deposit' ? 'selected' : ''}>Đặt cọc (Đợt 1)</option>
              <option value="balance" ${editRecord?.stage === 'balance' ? 'selected' : ''}>Quyết toán còn lại (Đợt 2)</option>
              <option value="full" ${(!editRecord || editRecord.stage === 'full') ? 'selected' : ''}>Thanh toán 100% giá trị lô</option>
              <option value="partial" ${editRecord?.stage === 'partial' ? 'selected' : ''}>Thanh toán từng phần</option>
            </select>
          </div>
        </div>

        <div class="sdw-grid-2" style="margin-bottom:10px;">
          <div class="sdw-field">
            <label class="sdw-label required" for="fpAmount">Số tiền thanh toán (<span id="fpCurLbl">USD</span>)</label>
            <input type="number" id="fpAmount" class="sdw-input" step="any" min="0.01" required value="${editRecord ? esc(editRecord.amount) : ''}" style="font-family:var(--font-mono); font-weight:700;">
          </div>
          <div class="sdw-field" id="fpRateField">
            <label class="sdw-label" for="fpRate">Tỷ giá ngân hàng thực tế (VNĐ/USD)</label>
            <input type="number" id="fpRate" class="sdw-input" step="1" min="10000" value="${esc(editRecord?.exchangeRate || getGlobalUsdRate())}" style="font-family:var(--font-mono);">
          </div>
        </div>

        <div style="padding:8px 12px; border-radius:8px; background:var(--fn-blue-soft); color:var(--fn-blue); font-size:12.5px; font-weight:700; display:flex; justify-content:space-between; margin-bottom:10px;">
          <span>Thành tiền quy đổi VNĐ:</span>
          <span id="fpVndPreview" style="font-family:var(--font-mono);">0 ₫</span>
        </div>

        <div class="sdw-grid-2" style="margin-bottom:10px;">
          <div class="sdw-field">
            <label class="sdw-label" for="fpMethod">Hình thức thanh toán</label>
            <select id="fpMethod" class="sdw-select">
              <option value="T/T Chuyển khoản quốc tế" ${editRecord?.method === 'T/T Chuyển khoản quốc tế' ? 'selected' : ''}>T/T Chuyển khoản quốc tế</option>
              <option value="Chuyển khoản nội địa (VND)" ${editRecord?.method === 'Chuyển khoản nội địa (VND)' ? 'selected' : ''}>Chuyển khoản nội địa (VND)</option>
              <option value="Thư tín dụng L/C" ${editRecord?.method === 'Thư tín dụng L/C' ? 'selected' : ''}>Thư tín dụng L/C</option>
              <option value="Tiền mặt / Khác" ${editRecord?.method === 'Tiền mặt / Khác' ? 'selected' : ''}>Tiền mặt / Khác</option>
            </select>
          </div>
          <div class="sdw-field">
            <label class="sdw-label" for="fpBankRef">Số UNC / Mã điện SWIFT</label>
            <input type="text" id="fpBankRef" class="sdw-input" value="${esc(editRecord?.bankRef || '')}" autocomplete="off">
          </div>
        </div>

        <div class="sdw-field" style="margin-bottom:10px;">
          <label class="sdw-label" for="fpNotes">Ghi chú thanh toán</label>
          <input type="text" id="fpNotes" class="sdw-input" value="${esc(editRecord?.notes || '')}" autocomplete="off">
        </div>

        <label style="display:flex; align-items:center; gap:8px; font-size:12.5px; color:var(--text-secondary); cursor:pointer;">
          <input type="checkbox" id="fpSyncStatus" checked style="width:15px;height:15px;accent-color:var(--brand-primary);">
          <span>Tự động cập nhật trạng thái thanh toán lô hàng (Đã TT 30% / Đã TT 70%) nếu lô chưa chốt sổ</span>
        </label>
      </div>
    </form>
  `;

  const footerHtml = `
    <div class="sdw-footer-left">Số liệu thanh toán được lưu tức thì và đồng bộ cả 3 trang Tài chính</div>
    <div class="sdw-footer-right">
      <button type="button" class="uwx-btn" id="fpCancelBtn">Hủy</button>
      <button type="submit" form="finxPayForm" class="uwx-btn uwx-btn-primary">
        <i data-lucide="check"></i><span>${isEdit ? 'Cập nhật phiếu' : 'Lưu thanh toán'}</span>
      </button>
    </div>
  `;

  openDrawer(
    `<span class="sdw-badge">Tài chính</span><span>${isEdit ? 'Chỉnh sửa đợt thanh toán' : 'Ghi nhận thanh toán tiền hàng'}</span>`,
    bodyHtml,
    footerHtml,
    '640px'
  );
  refreshIcons();

  const shipSel = document.getElementById('fpShipId');
  const amtIn = document.getElementById('fpAmount');
  const rateIn = document.getElementById('fpRate');
  const stageSel = document.getElementById('fpStage');
  const methodSel = document.getElementById('fpMethod');
  const rateField = document.getElementById('fpRateField');

  const getCurShip = () => shipments.find(s => String(s.id) === String(shipSel?.value || targetShipId));

  const updateVndPreview = () => {
    const s = getCurShip();
    const cur = s?.currency || 'USD';
    const amt = Math.max(0, Number(amtIn?.value || 0));
    const rate = cur === 'VND' ? 1 : Math.max(1, Number(rateIn?.value || getGlobalUsdRate()));
    const vndEl = document.getElementById('fpVndPreview');
    if (vndEl) vndEl.textContent = fmtVnd(amt * rate);
  };

  const syncShipUi = (prefillAmt = false) => {
    const s = getCurShip();
    const sumTotal = document.getElementById('fpSumTotal');
    const sumPaid = document.getElementById('fpSumPaid');
    const sumRemain = document.getElementById('fpSumRemain');
    const curLbl = document.getElementById('fpCurLbl');
    const quickRow = document.getElementById('fpQuickRow');
    if (!s) {
      if (sumTotal) sumTotal.textContent = '—';
      if (sumPaid) sumPaid.textContent = '—';
      if (sumRemain) sumRemain.textContent = '—';
      if (quickRow) quickRow.innerHTML = '';
      return;
    }

    const isVnd = s.currency === 'VND';
    if (curLbl) curLbl.textContent = s.currency;
    if (rateField) rateField.style.display = isVnd ? 'none' : 'flex';
    if (!isEdit && rateIn && !isVnd) rateIn.value = String(s.exchangeRate || getGlobalUsdRate());
    if (!isEdit && methodSel) methodSel.value = isVnd ? 'Chuyển khoản nội địa (VND)' : 'T/T Chuyển khoản quốc tế';

    if (sumTotal) sumTotal.textContent = fmtOrig(s.goodsValue, s.currency);
    if (sumPaid) sumPaid.textContent = fmtOrig(s.paidOrig, s.currency);
    if (sumRemain) sumRemain.textContent = fmtOrig(s.remainingOrig, s.currency);

    const depPct = s.policy?.depositPercent || 30;
    const depBase = s.piValue > 0 ? s.piValue : s.goodsValue;
    const depAmt = isVnd ? Math.round((depBase * depPct) / 100) : Number(((depBase * depPct) / 100).toFixed(2));
    const remAmt = isVnd ? Math.round(s.remainingOrig) : Number(s.remainingOrig.toFixed(2));
    const fullAmt = isVnd ? Math.round(s.goodsValue) : Number(s.goodsValue.toFixed(2));

    if (quickRow) {
      quickRow.innerHTML = `
        <span style="font-size:11.5px; color:var(--text-muted);">Điền nhanh:</span>
        <button type="button" class="finx-quick-chip" data-q-stage="deposit" data-q-amt="${depAmt}">Cọc ${depPct}% (${fmtOrig(depAmt, s.currency)})</button>
        ${remAmt > 0 ? `<button type="button" class="finx-quick-chip" data-q-stage="${s.paidOrig > 0 ? 'balance' : 'full'}" data-q-amt="${remAmt}">Phần còn lại (${fmtOrig(remAmt, s.currency)})</button>` : ''}
        <button type="button" class="finx-quick-chip" data-q-stage="full" data-q-amt="${fullAmt}">100% giá trị (${fmtOrig(fullAmt, s.currency)})</button>
      `;
      quickRow.querySelectorAll('[data-q-amt]').forEach(btn => {
        btn.addEventListener('click', () => {
          if (amtIn) amtIn.value = btn.getAttribute('data-q-amt');
          if (stageSel) stageSel.value = btn.getAttribute('data-q-stage');
          updateVndPreview();
        });
      });
    }

    if (prefillAmt && !isEdit && amtIn && !amtIn.value) {
      if (s.policy?.dualInvoice && s.paidOrig === 0) {
        amtIn.value = String(depAmt);
        if (stageSel) stageSel.value = 'deposit';
      } else if (remAmt > 0) {
        amtIn.value = String(remAmt);
        if (stageSel) stageSel.value = s.paidOrig > 0 ? 'balance' : 'full';
      }
    }
    updateVndPreview();
  };

  shipSel?.addEventListener('change', () => syncShipUi(true));
  amtIn?.addEventListener('input', updateVndPreview);
  rateIn?.addEventListener('input', updateVndPreview);
  document.getElementById('fpCancelBtn')?.addEventListener('click', () => closeModal());
  syncShipUi(!isEdit);

  document.getElementById('finxPayForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const s = getCurShip();
    if (!s) { toast('Vui lòng chọn lô hàng nhập', 'warning'); return; }
    const amount = Number(amtIn?.value || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      toast('Số tiền thanh toán phải lớn hơn 0', 'warning');
      return;
    }

    const isVnd = s.currency === 'VND';
    const exRate = isVnd ? 1 : Math.max(1, Number(rateIn?.value || getGlobalUsdRate()));
    const stage = stageSel?.value || 'full';

    addOrUpdatePaymentRecord({
      id: editRecord?.id || null,
      shipmentId: s.id,
      shipmentCode: s.shipmentCode,
      supplierName: s.supplierName,
      currency: s.currency,
      date: document.getElementById('fpDate')?.value || new Date().toISOString().slice(0, 10),
      stage,
      amount,
      exchangeRate: exRate,
      vndAmount: Math.round(amount * exRate),
      method: methodSel?.value || '',
      bankRef: (document.getElementById('fpBankRef')?.value || '').trim(),
      notes: (document.getElementById('fpNotes')?.value || '').trim()
    });

    // Optional real backend shipment status sync (never overrides Completed/Cancelled)
    const shouldSync = Boolean(document.getElementById('fpSyncStatus')?.checked);
    if (shouldSync && s.status !== 'Completed' && s.status !== 'Cancelled') {
      const targetSt = stage === 'deposit' ? 'Paid30' : (stage === 'balance' || stage === 'full') ? 'Paid70' : null;
      if (targetSt && s.status !== targetSt) {
        try {
          await api.patch(`/api/shipments/${s.id}/status`, { status: targetSt });
        } catch { /* ignore if backend rejects status jump */ }
      }
    }

    toast(isEdit ? 'Đã cập nhật đợt thanh toán' : `Đã ghi nhận thanh toán ${fmtOrig(amount, s.currency)} cho lô ${s.shipmentCode}`, 'success');
    closeModal();
    onSaved?.();
  });
}

// ============================================================================
// PAGE 1: /costs — GIÁ TRỊ LÔ HÀNG NHẬP (THUẦN TIỀN HÀNG USD & VNĐ)
// ============================================================================
export async function renderImportValuesPage(container) {
  disposeActiveChart();
  container.innerHTML = `<div class="finx-page"><div class="finx-card" style="padding:40px; text-align:center; color:var(--text-muted);">Đang tải sổ giá trị các lô hàng nhập khẩu...</div></div>`;

  let dataset = await loadImportFinanceDataset();

  const state = {
    currency: 'ALL',  // 'ALL' | 'USD' | 'VND'
    supplier: '',
    month: '',
    search: '',
    page: 1,
    pageSize: getMisaPageSize('xnk_fin_costs_page_size', 20)
  };

  const reloadAll = async () => {
    dataset = await loadImportFinanceDataset();
    draw();
  };

  const draw = () => {
    const { shipments, defaultUsdRate } = dataset;
    const uniqueSuppliers = Array.from(new Set(shipments.map(s => s.supplierName).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'vi'));
    const uniqueMonths = Array.from(new Set(shipments.map(s => s.monthKey).filter(Boolean))).sort().reverse();

    const q = state.search.trim().toLowerCase();
    const filtered = shipments.filter(s => {
      if (state.currency !== 'ALL' && s.currency !== state.currency) return false;
      if (state.supplier && s.supplierName !== state.supplier) return false;
      if (state.month && s.monthKey !== state.month) return false;
      if (q) {
        const hay = `${s.shipmentCode} ${s.supplierName} ${s.pi?.invoiceNumber || ''} ${s.ci?.invoiceNumber || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const usdLots = filtered.filter(s => s.currency === 'USD');
    const vndLots = filtered.filter(s => s.currency === 'VND');
    const totalUsd = usdLots.reduce((sum, s) => sum + s.goodsValue, 0);
    const totalVndDirect = vndLots.reduce((sum, s) => sum + s.goodsValue, 0);
    const totalGrandVnd = filtered.reduce((sum, s) => sum + s.goodsValueVnd, 0);
    const totalKg = filtered.reduce((sum, s) => sum + s.totalQtyKg, 0);
    const avgVndPerKg = totalKg > 0 ? totalGrandVnd / totalKg : 0;
    const avgUsdPerKg = usdLots.reduce((sum, s) => sum + s.totalQtyKg, 0) > 0
      ? totalUsd / usdLots.reduce((sum, s) => sum + s.totalQtyKg, 0)
      : 0;

    const sliced = sliceMisaPage(filtered, state.page, state.pageSize);
    state.page = sliced.page;

    container.innerHTML = `
      <div class="finx-page">
        ${renderTopFinanceNav('costs', defaultUsdRate)}

        <!-- 4 KPI CARDS (THUẦN GIÁ TRỊ TIỀN HÀNG LÔ NHẬP — KHÔNG PHÍ TÀU / THUẾ) -->
        <section class="finx-kpi-grid">
          <div class="finx-kpi-card" style="--fn-accent:var(--fn-blue); --fn-accent-soft:var(--fn-blue-soft);">
            <div class="finx-kpi-head">
              <span class="finx-kpi-lbl">Tiền hàng nhập ngoại tệ (USD)</span>
              <span class="finx-kpi-ic"><i data-lucide="dollar-sign"></i></span>
            </div>
            <div class="finx-kpi-val">${fmtUsd(totalUsd)}</div>
            <span class="finx-kpi-sub">${usdLots.length} lô nhập khẩu thanh toán USD</span>
          </div>

          <div class="finx-kpi-card" style="--fn-accent:var(--fn-emerald); --fn-accent-soft:var(--fn-emerald-soft);">
            <div class="finx-kpi-head">
              <span class="finx-kpi-lbl">Tiền hàng nhập nội địa (VNĐ)</span>
              <span class="finx-kpi-ic"><i data-lucide="banknote"></i></span>
            </div>
            <div class="finx-kpi-val">${fmtVnd(totalVndDirect)}</div>
            <span class="finx-kpi-sub">${vndLots.length} lô nhập thanh toán VNĐ</span>
          </div>

          <div class="finx-kpi-card" style="--fn-accent:var(--fn-indigo); --fn-accent-soft:var(--fn-indigo-soft);">
            <div class="finx-kpi-head">
              <span class="finx-kpi-lbl">Tổng giá trị hàng quy đổi VNĐ</span>
              <span class="finx-kpi-ic"><i data-lucide="wallet"></i></span>
            </div>
            <div class="finx-kpi-val">${fmtVnd(totalGrandVnd)}</div>
            <span class="finx-kpi-sub">Thuần tiền hàng (${filtered.length} lô · ${(totalKg / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tấn)</span>
          </div>

          <div class="finx-kpi-card" style="--fn-accent:var(--fn-amber); --fn-accent-soft:var(--fn-amber-soft);">
            <div class="finx-kpi-head">
              <span class="finx-kpi-lbl">Đơn giá nhập bình quân / kg</span>
              <span class="finx-kpi-ic"><i data-lucide="scale"></i></span>
            </div>
            <div class="finx-kpi-val">${fmtVnd(avgVndPerKg)}</div>
            <span class="finx-kpi-sub">${avgUsdPerKg > 0 ? `Bình quân lô USD: ${fmtUsd(avgUsdPerKg, 3)} / kg` : 'Thuần giá mua hàng hóa'}</span>
          </div>
        </section>

        <!-- MAIN LEDGER CARD -->
        <section class="finx-card">
          <div class="finx-toolbar">
            <div class="finx-tb-left">
              <div class="uwx-seg" role="group" aria-label="Lọc tiền tệ">
                <button type="button" class="uwx-seg-item ${state.currency === 'ALL' ? 'active' : ''}" data-cur="ALL">Tất cả (${shipments.length})</button>
                <button type="button" class="uwx-seg-item ${state.currency === 'USD' ? 'active' : ''}" data-cur="USD">Ngoại tệ USD</button>
                <button type="button" class="uwx-seg-item ${state.currency === 'VND' ? 'active' : ''}" data-cur="VND">Nội địa VNĐ</button>
              </div>

              <select id="finCostSupSel" class="uwx-select">
                <option value="">Tất cả nhà cung cấp</option>
                ${uniqueSuppliers.map(n => `<option value="${esc(n)}" ${state.supplier === n ? 'selected' : ''}>${esc(n)}</option>`).join('')}
              </select>

              <select id="finCostMonthSel" class="uwx-select">
                <option value="">Tất cả các tháng</option>
                ${uniqueMonths.map(m => `<option value="${esc(m)}" ${state.month === m ? 'selected' : ''}>Tháng ${esc(m.slice(5))}/${esc(m.slice(0, 4))}</option>`).join('')}
              </select>
            </div>

            <div class="finx-tb-right">
              <div class="uwx-search">
                <i data-lucide="search"></i>
                <input type="text" id="finCostSearch" value="${esc(state.search)}" placeholder="Tìm mã lô, NCC, số Invoice..." autocomplete="off">
              </div>
              <button type="button" class="uwx-btn" id="finCostExportBtn">
                <i data-lucide="file-spreadsheet"></i><span>Xuất Excel</span>
              </button>
              <button type="button" class="uwx-btn uwx-btn-icon" id="finCostRefreshBtn" title="Làm mới dữ liệu">
                <i data-lucide="refresh-cw"></i>
              </button>
            </div>
          </div>

          <div class="finx-table-wrap">
            <table class="finx-table">
              <thead>
                <tr>
                  <th style="width:140px;">Mã lô nhập</th>
                  <th style="width:98px;">Ngày lập</th>
                  <th>Nhà cung cấp</th>
                  <th style="width:145px;">Số Invoice (PI / CI)</th>
                  <th style="text-align:right; width:105px;">Sản lượng (kg)</th>
                  <th style="text-align:center; width:72px;">Tiền tệ</th>
                  <th style="text-align:right; width:136px;">Giá trị nguyên tệ</th>
                  <th style="text-align:right; width:86px;">Tỷ giá QĐ</th>
                  <th style="text-align:right; width:142px;">Quy đổi VNĐ</th>
                  <th style="text-align:right; width:112px;">Đơn giá / kg</th>
                  <th style="width:118px;">Thanh toán</th>
                  <th style="text-align:center; width:126px;">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                ${sliced.pageItems.length === 0 ? `
                  <tr><td colspan="12" class="finx-empty">Chưa có lô hàng nhập khẩu nào khớp với bộ lọc hiện tại.</td></tr>
                ` : sliced.pageItems.map(s => {
                  const invTxt = [s.pi ? `PI: ${s.pi.invoiceNumber}` : '', s.ci ? `CI: ${s.ci.invoiceNumber}` : ''].filter(Boolean).join(' · ') || '—';
                  const stLabel = s.paymentStatus === 'paid' ? 'Đã tất toán' : s.paymentStatus === 'partial' ? `Đã trả ${s.paidPct}%` : 'Chưa TT';
                  const stCls = s.paymentStatus === 'paid' ? 'is-paid' : s.paymentStatus === 'partial' ? 'is-partial' : 'is-unpaid';
                  return `
                    <tr>
                      <td><button type="button" class="finx-code-btn" data-open-shp="${esc(s.id)}">${esc(s.shipmentCode)}</button></td>
                      <td style="font-family:var(--font-mono); font-size:12px; color:var(--text-muted);">${esc(fmtDateVi(s.createdAt))}</td>
                      <td style="max-width:210px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-weight:600;" title="${esc(s.supplierName)}">${esc(s.supplierName)}</td>
                      <td style="font-family:var(--font-mono); font-size:11.5px; color:var(--text-secondary);">${esc(invTxt)}</td>
                      <td class="finx-num">${s.totalQtyKg > 0 ? s.totalQtyKg.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) : '—'}</td>
                      <td style="text-align:center;"><span class="finx-cur-pill ${s.currency === 'VND' ? 'is-vnd' : 'is-usd'}">${esc(s.currency)}</span></td>
                      <td class="finx-num" style="font-weight:700;">${esc(fmtOrig(s.goodsValue, s.currency))}</td>
                      <td class="finx-num" style="font-size:12px; color:var(--text-muted);">${s.currency === 'VND' ? '1' : s.exchangeRate.toLocaleString('vi-VN')}</td>
                      <td class="finx-num" style="font-weight:700; color:var(--fn-blue);">${esc(fmtVnd(s.goodsValueVnd))}</td>
                      <td class="finx-num" style="font-size:12px;">${s.unitPriceVnd > 0 ? fmtVnd(s.unitPriceVnd) : '—'}</td>
                      <td><span class="finx-st-pill ${stCls}">${stLabel}</span></td>
                      <td style="text-align:center; white-space:nowrap;">
                        <button type="button" class="uwx-btn uwx-btn-xs" data-pay-shp="${esc(s.id)}" title="Ghi nhận thanh toán tiền hàng">Thanh toán</button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
            </table>
          </div>

          <div class="finx-foot">
            <div class="finx-foot-metrics">
              <span>Tổng hiển thị: <strong>${filtered.length} lô nhập</strong></span>
              <span>Sản lượng: <strong>${totalKg.toLocaleString('vi-VN', { maximumFractionDigits: 2 })} kg</strong></span>
              <span>USD: <strong>${fmtUsd(totalUsd)}</strong></span>
              <span>VNĐ nội địa: <strong>${fmtVnd(totalVndDirect)}</strong></span>
              <span>Tổng quy đổi VNĐ: <strong style="color:var(--fn-blue);">${fmtVnd(totalGrandVnd)}</strong></span>
            </div>
          </div>

          <div id="finCostsPagination"></div>
        </section>
      </div>
    `;

    refreshIcons();
    bindTopFinanceNav(container, 'costs', reloadAll);

    renderMisaPagination('finCostsPagination', {
      total: sliced.total,
      page: state.page,
      pageSize: state.pageSize,
      storageKey: 'xnk_fin_costs_page_size',
      label: 'lô nhập',
      onPageChange: (p) => { state.page = p; draw(); },
      onPageSizeChange: (sz) => { state.pageSize = sz; state.page = 1; draw(); }
    });

    container.querySelectorAll('[data-cur]').forEach(btn => {
      btn.addEventListener('click', () => { state.currency = btn.getAttribute('data-cur') || 'ALL'; state.page = 1; draw(); });
    });
    document.getElementById('finCostSupSel')?.addEventListener('change', (e) => { state.supplier = e.target.value; state.page = 1; draw(); });
    document.getElementById('finCostMonthSel')?.addEventListener('change', (e) => { state.month = e.target.value; state.page = 1; draw(); });
    document.getElementById('finCostSearch')?.addEventListener('input', (e) => {
      state.search = e.target.value;
      const pos = e.target.selectionStart;
      state.page = 1;
      draw();
      const inp = document.getElementById('finCostSearch');
      if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
    });
    document.getElementById('finCostRefreshBtn')?.addEventListener('click', async () => { await reloadAll(); toast('Đã cập nhật dữ liệu tài chính mới nhất', 'info'); });

    document.getElementById('finCostExportBtn')?.addEventListener('click', () => {
      if (!filtered.length) { toast('Không có dữ liệu để xuất Excel', 'warning'); return; }
      if (!window.XLSX) { toast('Thiếu thư viện SheetJS', 'error'); return; }
      const rows = filtered.map((s, idx) => ({
        'STT': idx + 1,
        'Mã lô nhập': s.shipmentCode,
        'Ngày lập': fmtDateVi(s.createdAt),
        'Nhà cung cấp': s.supplierName,
        'Tiền tệ': s.currency,
        'Sản lượng (kg)': s.totalQtyKg,
        'Giá trị nguyên tệ': s.goodsValue,
        'Tỷ giá quy đổi': s.exchangeRate,
        'Quy đổi VNĐ': s.goodsValueVnd,
        'Đơn giá thuần (VNĐ/kg)': Math.round(s.unitPriceVnd),
        'Đã thanh toán (%)': s.paidPct
      }));
      const wb = window.XLSX.utils.book_new();
      const ws = window.XLSX.utils.json_to_sheet(rows);
      window.XLSX.utils.book_append_sheet(wb, ws, 'GiaTriLoNhap');
      window.XLSX.writeFile(wb, `IMEX_GiaTriLoNhap_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast(`Đã xuất ${rows.length} lô nhập khẩu ra Excel!`, 'success');
    });

    container.querySelectorAll('[data-open-shp]').forEach(btn => {
      btn.addEventListener('click', () => {
        sessionStorage.setItem('xnk_shipment_return_tab', 'costs');
        window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-open-shp'));
      });
    });

    container.querySelectorAll('[data-pay-shp]').forEach(btn => {
      btn.addEventListener('click', () => {
        openPaymentDrawer({
          shipments: dataset.shipments,
          defaultShipmentId: btn.getAttribute('data-pay-shp'),
          onSaved: reloadAll
        });
      });
    });
  };

  draw();
}

// ============================================================================
// PAGE 2: /payments — THANH TOÁN & DÒNG TIỀN NHÀ CUNG CẤP
// ============================================================================
export async function renderPaymentsPage(container) {
  disposeActiveChart();
  container.innerHTML = `<div class="finx-page"><div class="finx-card" style="padding:40px; text-align:center; color:var(--text-muted);">Đang tải sổ công nợ &amp; lịch sử thanh toán nhà cung cấp...</div></div>`;

  let dataset = await loadImportFinanceDataset();

  const state = {
    subTab: 'by-shipment', // 'by-shipment' | 'ledger'
    payStatus: 'ALL',      // 'ALL' | 'unpaid' | 'partial' | 'paid'
    currency: 'ALL',
    search: ''
  };

  const reloadAll = async () => {
    dataset = await loadImportFinanceDataset();
    draw();
  };

  const mountCashflowChart = (shipments) => {
    disposeActiveChart();
    const el = document.getElementById('finxCashflowChart');
    if (!el || !window.echarts) return;
    const chart = window.echarts.init(el, null, { renderer: 'canvas' });

    const months = ['T1', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'T8', 'T9', 'T10', 'T11', 'T12'];
    const totalByM = Array(12).fill(0);
    const paidByM = Array(12).fill(0);

    shipments.forEach(s => {
      const dt = new Date(s.createdAt || s.expectedDate);
      if (Number.isNaN(dt.getTime())) return;
      const m = dt.getMonth();
      totalByM[m] += s.goodsValueVnd;
      paidByM[m] += s.paidVnd;
    });

    const apply = () => {
      const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const lbl = isDark ? '#94a3b8' : '#64748b';
      const gridLine = isDark ? 'rgba(148,163,184,0.12)' : 'rgba(15,23,42,0.06)';
      chart.setOption({
        grid: { left: 68, right: 16, top: 20, bottom: 26 },
        tooltip: {
          trigger: 'axis',
          backgroundColor: 'rgba(15,23,42,0.95)',
          borderColor: 'rgba(148,163,184,0.25)',
          textStyle: { color: '#f8fafc', fontSize: 12 },
          formatter: (ps) => {
            const mName = ps?.[0]?.name || '';
            const tot = ps?.[0]?.value || 0;
            const paid = ps?.[1]?.value || 0;
            return `<strong>${mName}</strong><br/>Tổng tiền hàng: <strong>${fmtVnd(tot)}</strong><br/>Đã thanh toán: <strong style="color:#34d399;">${fmtVnd(paid)}</strong><br/>Còn lại: <strong style="color:#fbbf24;">${fmtVnd(Math.max(0, tot - paid))}</strong>`;
          }
        },
        xAxis: { type: 'category', data: months, axisTick: { show: false }, axisLabel: { color: lbl, fontSize: 11.5 } },
        yAxis: {
          type: 'value',
          splitNumber: 3,
          splitLine: { lineStyle: { color: gridLine, type: 'dashed' } },
          axisLabel: {
            color: lbl,
            fontSize: 11,
            formatter: v => v >= 1e9 ? `${(v / 1e9).toFixed(1)} tỷ` : v >= 1e6 ? `${Math.round(v / 1e6)} tr` : `${v}`
          }
        },
        series: [
          {
            name: 'Tổng tiền hàng',
            type: 'bar',
            barMaxWidth: 20,
            itemStyle: { borderRadius: [5, 5, 0, 0], color: '#2563eb' },
            data: totalByM
          },
          {
            name: 'Đã thanh toán',
            type: 'bar',
            barMaxWidth: 20,
            itemStyle: { borderRadius: [5, 5, 0, 0], color: '#10b981' },
            data: paidByM
          }
        ]
      });
    };

    apply();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => chart.resize()) : null;
    ro?.observe(el);
    const mo = new MutationObserver(() => apply());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

    activeFinanceChartCleanup = () => {
      ro?.disconnect();
      mo.disconnect();
      chart.dispose();
    };
  };

  const draw = () => {
    const { shipments, payments, defaultUsdRate } = dataset;

    const totalValVnd = shipments.reduce((s, x) => s + x.goodsValueVnd, 0);
    const totalPaidVnd = shipments.reduce((s, x) => s + x.paidVnd, 0);
    const totalRemainVnd = shipments.reduce((s, x) => s + x.remainingVnd, 0);
    const totalRemainUsd = shipments.filter(x => x.currency === 'USD').reduce((s, x) => s + x.remainingOrig, 0);
    const overallPct = totalValVnd > 0 ? Math.round((totalPaidVnd / totalValVnd) * 100) : 0;

    const q = state.search.trim().toLowerCase();
    const filteredShp = shipments.filter(s => {
      if (state.payStatus !== 'ALL' && s.paymentStatus !== state.payStatus) return false;
      if (state.currency !== 'ALL' && s.currency !== state.currency) return false;
      if (q) {
        const hay = `${s.shipmentCode} ${s.supplierName}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    const filteredPays = payments.filter(p => {
      if (state.currency !== 'ALL' && (p.currency || 'USD') !== state.currency) return false;
      if (q) {
        const hay = `${p.shipmentCode || ''} ${p.supplierName || ''} ${p.bankRef || ''} ${p.notes || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    container.innerHTML = `
      <div class="finx-page">
        ${renderTopFinanceNav('payments', defaultUsdRate)}

        <!-- 4 KPI CARDS -->
        <section class="finx-kpi-grid">
          <div class="finx-kpi-card" style="--fn-accent:var(--fn-blue); --fn-accent-soft:var(--fn-blue-soft);">
            <div class="finx-kpi-head">
              <span class="finx-kpi-lbl">Tổng giá trị phải trả NCC</span>
              <span class="finx-kpi-ic"><i data-lucide="wallet"></i></span>
            </div>
            <div class="finx-kpi-val">${fmtVnd(totalValVnd)}</div>
            <span class="finx-kpi-sub">Thuần tiền hàng của ${shipments.length} lô nhập</span>
          </div>

          <div class="finx-kpi-card" style="--fn-accent:var(--fn-emerald); --fn-accent-soft:var(--fn-emerald-soft);">
            <div class="finx-kpi-head">
              <span class="finx-kpi-lbl">Đã thanh toán</span>
              <span class="finx-kpi-ic"><i data-lucide="check-circle-2"></i></span>
            </div>
            <div class="finx-kpi-val" style="color:var(--fn-emerald);">${fmtVnd(totalPaidVnd)}</div>
            <span class="finx-kpi-sub">Hoàn tất ${overallPct}% tổng giá trị nhập</span>
          </div>

          <div class="finx-kpi-card" style="--fn-accent:var(--fn-rose); --fn-accent-soft:var(--fn-rose-soft);">
            <div class="finx-kpi-head">
              <span class="finx-kpi-lbl">Còn phải thanh toán (Công nợ)</span>
              <span class="finx-kpi-ic"><i data-lucide="alert-circle"></i></span>
            </div>
            <div class="finx-kpi-val" style="color:${totalRemainVnd > 0 ? 'var(--fn-rose)' : 'var(--text-main)'};">${fmtVnd(totalRemainVnd)}</div>
            <span class="finx-kpi-sub">${totalRemainUsd > 0 ? `Trong đó nợ ngoại tệ: ${fmtUsd(totalRemainUsd)}` : 'Không có công nợ ngoại tệ tồn đọng'}</span>
          </div>

          <div class="finx-kpi-card" style="--fn-accent:var(--fn-amber); --fn-accent-soft:var(--fn-amber-soft);">
            <div class="finx-kpi-head">
              <span class="finx-kpi-lbl">Phiếu thanh toán đã ghi nhận</span>
              <span class="finx-kpi-ic"><i data-lucide="receipt"></i></span>
            </div>
            <div class="finx-kpi-val">${payments.length}</div>
            <span class="finx-kpi-sub">Đợt đặt cọc T/T, quyết toán &amp; chuyển khoản</span>
          </div>
        </section>

        <!-- COMPACT CASHFLOW BAR CHART -->
        <section class="finx-chart-card">
          <div class="finx-chart-head">
            <div style="display:flex; flex-direction:column; gap:2px;">
              <strong style="font-size:14px; color:var(--text-main);">Dòng tiền hàng nhập khẩu theo tháng (Quy đổi VNĐ)</strong>
              <span style="font-size:12px; color:var(--text-muted);">So sánh Tổng giá trị tiền hàng nhập và Số tiền đã thanh toán cho nhà cung cấp</span>
            </div>
            <div style="display:flex; align-items:center; gap:14px; font-size:12px; color:var(--text-secondary);">
              <span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:9px;height:9px;border-radius:3px;background:#2563eb;"></span>Tổng tiền hàng</span>
              <span style="display:inline-flex;align-items:center;gap:5px;"><span style="width:9px;height:9px;border-radius:3px;background:#10b981;"></span>Đã thanh toán</span>
            </div>
          </div>
          <div class="finx-chart-canvas" id="finxCashflowChart"></div>
        </section>

        <!-- WORKSPACE CARD -->
        <section class="finx-card">
          <div class="finx-toolbar">
            <div class="finx-tb-left">
              <button type="button" class="uwx-btn uwx-btn-primary" id="finPayAddBtn">
                <i data-lucide="plus"></i><span>Ghi nhận thanh toán</span>
              </button>

              <div class="uwx-seg" role="group">
                <button type="button" class="uwx-seg-item ${state.subTab === 'by-shipment' ? 'active' : ''}" data-psub="by-shipment">Công nợ từng lô (${shipments.length})</button>
                <button type="button" class="uwx-seg-item ${state.subTab === 'ledger' ? 'active' : ''}" data-psub="ledger">Nhật ký đã chi (${payments.length})</button>
              </div>
            </div>

            <div class="finx-tb-right">
              ${state.subTab === 'by-shipment' ? `
                <select id="finPayStatusSel" class="uwx-select">
                  <option value="ALL" ${state.payStatus === 'ALL' ? 'selected' : ''}>Mọi trạng thái TT</option>
                  <option value="unpaid" ${state.payStatus === 'unpaid' ? 'selected' : ''}>Chưa thanh toán</option>
                  <option value="partial" ${state.payStatus === 'partial' ? 'selected' : ''}>Đang trả dở</option>
                  <option value="paid" ${state.payStatus === 'paid' ? 'selected' : ''}>Đã tất toán</option>
                </select>
              ` : ''}

              <select id="finPayCurSel" class="uwx-select">
                <option value="ALL" ${state.currency === 'ALL' ? 'selected' : ''}>Tất cả tiền tệ</option>
                <option value="USD" ${state.currency === 'USD' ? 'selected' : ''}>USD</option>
                <option value="VND" ${state.currency === 'VND' ? 'selected' : ''}>VNĐ</option>
              </select>

              <div class="uwx-search">
                <i data-lucide="search"></i>
                <input type="text" id="finPaySearch" value="${esc(state.search)}" placeholder="Tìm mã lô, NCC, số UNC..." autocomplete="off">
              </div>

              <button type="button" class="uwx-btn" id="finPayExportBtn">
                <i data-lucide="file-spreadsheet"></i><span>Xuất Excel</span>
              </button>
              <button type="button" class="uwx-btn uwx-btn-icon" id="finPayRefreshBtn" title="Làm mới">
                <i data-lucide="refresh-cw"></i>
              </button>
            </div>
          </div>

          <div class="finx-table-wrap">
            ${state.subTab === 'by-shipment' ? `
              <table class="finx-table">
                <thead>
                  <tr>
                    <th style="width:140px;">Mã lô nhập</th>
                    <th>Nhà cung cấp</th>
                    <th style="width:128px;">Chính sách TT</th>
                    <th style="text-align:right; width:132px;">Giá trị lô hàng</th>
                    <th style="text-align:right; width:132px;">Đã thanh toán</th>
                    <th style="text-align:right; width:132px;">Còn phải trả</th>
                    <th style="width:145px;">Tiến độ TT</th>
                    <th style="width:110px;">Trạng thái</th>
                    <th style="text-align:center; width:126px;">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${filteredShp.length === 0 ? `
                    <tr><td colspan="9" class="finx-empty">Không có lô hàng nào phù hợp điều kiện lọc.</td></tr>
                  ` : filteredShp.map(s => {
                    const stCls = s.paymentStatus === 'paid' ? 'is-paid' : s.paymentStatus === 'partial' ? 'is-partial' : 'is-unpaid';
                    const stTxt = s.paymentStatus === 'paid' ? 'Đã tất toán' : s.paymentStatus === 'partial' ? 'Đang trả dở' : 'Chưa thanh toán';
                    const fillCol = s.paymentStatus === 'paid' ? '#10b981' : s.paymentStatus === 'partial' ? '#f59e0b' : '#ef4444';
                    return `
                      <tr>
                        <td><button type="button" class="finx-code-btn" data-open-shp="${esc(s.id)}">${esc(s.shipmentCode)}</button></td>
                        <td style="font-weight:600; max-width:210px; overflow:hidden; text-overflow:ellipsis; white-space:nowrap;" title="${esc(s.supplierName)}">${esc(s.supplierName)}</td>
                        <td>
                          ${s.policy.dualInvoice
                            ? `<span class="finx-policy-tag">2 đợt · Cọc ${s.policy.depositPercent}%</span>`
                            : `<span style="font-size:12px; color:var(--text-muted);">1 đợt (100%)</span>`}
                        </td>
                        <td class="finx-num" style="font-weight:700;">${esc(fmtOrig(s.goodsValue, s.currency))}</td>
                        <td class="finx-num" style="color:var(--fn-emerald); font-weight:700;">${esc(fmtOrig(s.paidOrig, s.currency))}</td>
                        <td class="finx-num" style="color:${s.remainingOrig > 0 ? 'var(--fn-rose)' : 'var(--text-muted)'}; font-weight:700;">${esc(fmtOrig(s.remainingOrig, s.currency))}</td>
                        <td>
                          <div class="finx-prog-wrap">
                            <div class="finx-prog-track"><div class="finx-prog-fill" style="width:${s.paidPct}%; background:${fillCol};"></div></div>
                            <span class="finx-prog-pct">${s.paidPct}%</span>
                          </div>
                        </td>
                        <td><span class="finx-st-pill ${stCls}">${stTxt}</span></td>
                        <td style="text-align:center; white-space:nowrap;">
                          <button type="button" class="uwx-btn uwx-btn-xs ${s.remainingOrig > 0 ? 'uwx-btn-primary' : ''}" data-pay-shp="${esc(s.id)}">+ Ghi nhận TT</button>
                        </td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            ` : `
              <table class="finx-table">
                <thead>
                  <tr>
                    <th style="width:100px;">Ngày chi</th>
                    <th style="width:136px;">Mã lô nhập</th>
                    <th>Nhà cung cấp</th>
                    <th style="width:142px;">Đợt thanh toán</th>
                    <th style="width:140px;">Số UNC / Phương thức</th>
                    <th style="text-align:right; width:132px;">Số tiền nguyên tệ</th>
                    <th style="text-align:right; width:88px;">Tỷ giá NH</th>
                    <th style="text-align:right; width:140px;">Thành tiền VNĐ</th>
                    <th style="text-align:center; width:92px;">Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  ${filteredPays.length === 0 ? `
                    <tr><td colspan="9" class="finx-empty">Chưa có phiếu thanh toán nào được ghi nhận. Nhấn <strong>+ Ghi nhận thanh toán</strong> để thêm đợt chi đầu tiên.</td></tr>
                  ` : filteredPays.map(p => `
                    <tr>
                      <td style="font-family:var(--font-mono); font-size:12px;">${esc(fmtDateVi(p.date))}</td>
                      <td><button type="button" class="finx-code-btn" data-open-shp="${esc(p.shipmentId)}">${esc(p.shipmentCode)}</button></td>
                      <td style="font-weight:600;">${esc(p.supplierName || '—')}</td>
                      <td><span class="finx-policy-tag">${esc(STAGE_LABELS[p.stage] || p.stage)}</span></td>
                      <td>
                        <div style="font-size:12px; font-weight:600;">${esc(p.bankRef || '—')}</div>
                        <div style="font-size:11px; color:var(--text-muted);">${esc(p.method || '')}</div>
                      </td>
                      <td class="finx-num" style="font-weight:700;">${esc(fmtOrig(p.amount, p.currency || 'USD'))}</td>
                      <td class="finx-num" style="font-size:12px; color:var(--text-muted);">${p.currency === 'VND' ? '1' : Number(p.exchangeRate || 0).toLocaleString('vi-VN')}</td>
                      <td class="finx-num" style="font-weight:700; color:var(--fn-emerald);">${esc(fmtVnd(p.vndAmount))}</td>
                      <td style="text-align:center; white-space:nowrap;">
                        <button type="button" class="uwx-icon-btn" data-edit-pay="${esc(p.id)}" title="Sửa phiếu"><i data-lucide="square-pen"></i></button>
                        <button type="button" class="uwx-icon-btn" data-del-pay="${esc(p.id)}" title="Xóa phiếu"><i data-lucide="trash-2"></i></button>
                      </td>
                    </tr>
                  `).join('')}
                </tbody>
              </table>
            `}
          </div>
        </section>
      </div>
    `;

    refreshIcons();
    bindTopFinanceNav(container, 'payments', reloadAll);
    mountCashflowChart(shipments);

    container.querySelectorAll('[data-psub]').forEach(btn => {
      btn.addEventListener('click', () => { state.subTab = btn.getAttribute('data-psub'); draw(); });
    });
    document.getElementById('finPayStatusSel')?.addEventListener('change', (e) => { state.payStatus = e.target.value; draw(); });
    document.getElementById('finPayCurSel')?.addEventListener('change', (e) => { state.currency = e.target.value; draw(); });
    document.getElementById('finPaySearch')?.addEventListener('input', (e) => {
      state.search = e.target.value;
      const pos = e.target.selectionStart;
      draw();
      const inp = document.getElementById('finPaySearch');
      if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
    });

    document.getElementById('finPayAddBtn')?.addEventListener('click', () => {
      openPaymentDrawer({ shipments: dataset.shipments, onSaved: reloadAll });
    });
    document.getElementById('finPayRefreshBtn')?.addEventListener('click', async () => { await reloadAll(); toast('Đã làm mới dữ liệu thanh toán', 'info'); });

    document.getElementById('finPayExportBtn')?.addEventListener('click', () => {
      if (!window.XLSX) { toast('Thiếu thư viện SheetJS', 'error'); return; }
      const wb = window.XLSX.utils.book_new();
      const sRows = filteredShp.map((s, idx) => ({
        'STT': idx + 1,
        'Mã lô nhập': s.shipmentCode,
        'Nhà cung cấp': s.supplierName,
        'Tiền tệ': s.currency,
        'Giá trị lô': s.goodsValue,
        'Đã thanh toán': s.paidOrig,
        'Còn phải trả': s.remainingOrig,
        'Tiến độ (%)': s.paidPct,
        'Còn phải trả (VNĐ)': s.remainingVnd
      }));
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(sRows), 'CongNoTheoLo');

      const pRows = filteredPays.map((p, idx) => ({
        'STT': idx + 1,
        'Ngày chi': fmtDateVi(p.date),
        'Mã lô': p.shipmentCode,
        'Nhà cung cấp': p.supplierName,
        'Đợt': STAGE_LABELS[p.stage] || p.stage,
        'Tiền tệ': p.currency,
        'Số tiền': p.amount,
        'Tỷ giá NH': p.exchangeRate,
        'Thành tiền VNĐ': p.vndAmount,
        'Số UNC': p.bankRef || '',
        'Ghi chú': p.notes || ''
      }));
      window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(pRows), 'NhatKyThanhToan');
      window.XLSX.writeFile(wb, `IMEX_ThanhToan_CongNo_${new Date().toISOString().slice(0, 10)}.xlsx`);
      toast('Đã xuất sổ công nợ & thanh toán ra Excel!', 'success');
    });

    container.querySelectorAll('[data-open-shp]').forEach(btn => {
      btn.addEventListener('click', () => {
        sessionStorage.setItem('xnk_shipment_return_tab', 'payments');
        window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-open-shp'));
      });
    });

    container.querySelectorAll('[data-pay-shp]').forEach(btn => {
      btn.addEventListener('click', () => {
        openPaymentDrawer({
          shipments: dataset.shipments,
          defaultShipmentId: btn.getAttribute('data-pay-shp'),
          onSaved: reloadAll
        });
      });
    });

    container.querySelectorAll('[data-edit-pay]').forEach(btn => {
      btn.addEventListener('click', () => {
        const rec = dataset.payments.find(p => p.id === btn.getAttribute('data-edit-pay'));
        if (rec) openPaymentDrawer({ shipments: dataset.shipments, editRecord: rec, onSaved: reloadAll });
      });
    });

    container.querySelectorAll('[data-del-pay]').forEach(btn => {
      btn.addEventListener('click', async () => {
        const id = btn.getAttribute('data-del-pay');
        const rec = dataset.payments.find(p => p.id === id);
        if (!rec) return;
        const ok = await showConfirm({
          title: 'Xóa phiếu thanh toán',
          message: `Bạn có chắc muốn xóa phiếu thanh toán ${fmtOrig(rec.amount, rec.currency)} của lô ${rec.shipmentCode}?`,
          type: 'danger',
          confirmText: 'Xóa phiếu'
        });
        if (!ok) return;
        deletePaymentRecord(id);
        toast('Đã xóa phiếu thanh toán', 'success');
        await reloadAll();
      });
    });
  };

  draw();
}

// ============================================================================
// PAGE 3: /cost-allocation — PHÂN BỔ GIÁ VỐN THUẦN HÀNG HÓA (THEO MÃ SỢI & NCC)
// ============================================================================
export async function renderCostAllocationPage(container) {
  disposeActiveChart();
  container.innerHTML = `<div class="finx-page"><div class="finx-card" style="padding:40px; text-align:center; color:var(--text-muted);">Đang tải dữ liệu phân bổ giá vốn thuần hàng hóa...</div></div>`;

  let dataset = await loadImportFinanceDataset();
  const detailCache = new Map();

  const state = {
    viewMode: 'by-sku', // 'by-sku' | 'by-supplier'
    selectedShipmentId: dataset.shipments[0]?.id || '',
    search: ''
  };

  const loadShipmentItems = async (shipmentId) => {
    if (!shipmentId) return [];
    if (detailCache.has(shipmentId)) return detailCache.get(shipmentId);
    try {
      const res = await api.get(`/api/shipments/${shipmentId}`);
      const items = res?.data?.items || [];
      detailCache.set(shipmentId, items);
      return items;
    } catch {
      return [];
    }
  };

  const reloadAll = async () => {
    detailCache.clear();
    dataset = await loadImportFinanceDataset();
    if (!dataset.shipments.some(s => s.id === state.selectedShipmentId)) {
      state.selectedShipmentId = dataset.shipments[0]?.id || '';
    }
    await draw();
  };

  const draw = async () => {
    const { shipments, defaultUsdRate } = dataset;
    const curShip = shipments.find(s => s.id === state.selectedShipmentId) || shipments[0] || null;
    if (curShip && !state.selectedShipmentId) state.selectedShipmentId = curShip.id;

    let rawItems = [];
    if (state.viewMode === 'by-sku' && curShip) {
      rawItems = await loadShipmentItems(curShip.id);
    }

    // Pure goods unit cost per SKU (NO sea freight, NO port fees, NO taxes!)
    const skuRows = rawItems.map((it, idx) => {
      const qty = Number(it.quantity || 0);
      const unitOrig = Number(it.unitPrice || 0);
      const amtOrig = Number(it.totalPrice || (qty * unitOrig) || 0);
      const rate = curShip?.currency === 'VND' ? 1 : (curShip?.exchangeRate || defaultUsdRate);
      const amtVnd = Math.round(amtOrig * rate);
      const unitVnd = qty > 0 ? amtVnd / qty : 0;
      return {
        idx: idx + 1,
        sku: it.productCode || it.sku || '—',
        name: it.productName || '—',
        unit: it.unit || 'kg',
        qty,
        unitOrig,
        amtOrig,
        unitVnd,
        amtVnd
      };
    });

    const sumSkuQty = skuRows.reduce((s, r) => s + r.qty, 0);
    const sumSkuOrig = skuRows.reduce((s, r) => s + r.amtOrig, 0);
    const sumSkuVnd = skuRows.reduce((s, r) => s + r.amtVnd, 0);

    // Supplier pure import value summary
    const supAgg = new Map();
    shipments.forEach(s => {
      const key = s.supplierName;
      const prev = supAgg.get(key) || {
        supplierName: key, lots: 0, totalKg: 0, usdTotal: 0, vndDirect: 0, grandVnd: 0
      };
      prev.lots += 1;
      prev.totalKg += s.totalQtyKg;
      if (s.currency === 'USD') prev.usdTotal += s.goodsValue;
      else prev.vndDirect += s.goodsValue;
      prev.grandVnd += s.goodsValueVnd;
      supAgg.set(key, prev);
    });
    const supplierRows = Array.from(supAgg.values()).sort((a, b) => b.grandVnd - a.grandVnd);
    const totalAllVnd = shipments.reduce((s, x) => s + x.goodsValueVnd, 0);
    const totalAllKg = shipments.reduce((s, x) => s + x.totalQtyKg, 0);

    const q = state.search.trim().toLowerCase();
    const filteredSku = q ? skuRows.filter(r => `${r.sku} ${r.name}`.toLowerCase().includes(q)) : skuRows;
    const filteredSup = q ? supplierRows.filter(r => r.supplierName.toLowerCase().includes(q)) : supplierRows;

    container.innerHTML = `
      <div class="finx-page">
        ${renderTopFinanceNav('cost-allocation', defaultUsdRate)}

        <!-- 4 KPI STRIP -->
        <section class="finx-kpi-grid">
          <div class="finx-kpi-card" style="--fn-accent:var(--fn-blue); --fn-accent-soft:var(--fn-blue-soft);">
            <div class="finx-kpi-head">
              <span class="finx-kpi-lbl">Tổng giá vốn thuần toàn kỳ</span>
              <span class="finx-kpi-ic"><i data-lucide="wallet"></i></span>
            </div>
            <div class="finx-kpi-val">${fmtVnd(totalAllVnd)}</div>
            <span class="finx-kpi-sub">100% thuần tiền hàng nhập (${shipments.length} lô)</span>
          </div>

          <div class="finx-kpi-card" style="--fn-accent:var(--fn-emerald); --fn-accent-soft:var(--fn-emerald-soft);">
            <div class="finx-kpi-head">
              <span class="finx-kpi-lbl">Giá vốn bình quân / kg</span>
              <span class="finx-kpi-ic"><i data-lucide="scale"></i></span>
            </div>
            <div class="finx-kpi-val" style="color:var(--fn-emerald);">${totalAllKg > 0 ? fmtVnd(totalAllVnd / totalAllKg) : '0 ₫'}</div>
            <span class="finx-kpi-sub">Tổng sản lượng: ${(totalAllKg / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} tấn</span>
          </div>

          <div class="finx-kpi-card" style="--fn-accent:var(--fn-indigo); --fn-accent-soft:var(--fn-indigo-soft);">
            <div class="finx-kpi-head">
              <span class="finx-kpi-lbl">Số Nhà cung cấp phát sinh</span>
              <span class="finx-kpi-ic"><i data-lucide="building-2"></i></span>
            </div>
            <div class="finx-kpi-val">${supplierRows.length}</div>
            <span class="finx-kpi-sub">Đối tác cung cấp hàng nhập khẩu</span>
          </div>

          <div class="finx-kpi-card" style="--fn-accent:var(--fn-amber); --fn-accent-soft:var(--fn-amber-soft);">
            <div class="finx-kpi-head">
              <span class="finx-kpi-lbl">Phạm vi tính giá vốn</span>
              <span class="finx-kpi-ic"><i data-lucide="layers"></i></span>
            </div>
            <div class="finx-kpi-val" style="font-size:18px; padding-top:4px;">Thuần tiền hàng</div>
            <span class="finx-kpi-sub">Không cộng cước tàu, phí cảng hay thuế HQ</span>
          </div>
        </section>

        <!-- MAIN ALLOCATION CARD -->
        <section class="finx-card">
          <div class="finx-toolbar">
            <div class="finx-tb-left">
              <div class="uwx-seg" role="group">
                <button type="button" class="uwx-seg-item ${state.viewMode === 'by-sku' ? 'active' : ''}" data-amode="by-sku">Chi tiết theo Mã sợi</button>
                <button type="button" class="uwx-seg-item ${state.viewMode === 'by-supplier' ? 'active' : ''}" data-amode="by-supplier">Tổng hợp theo NCC (${supplierRows.length})</button>
              </div>

              ${state.viewMode === 'by-sku' ? `
                <select id="finAllocShipSel" class="uwx-select" style="min-width:290px;">
                  ${shipments.length === 0 ? `<option value="">Chưa có lô nhập khẩu</option>` : shipments.map(s => `
                    <option value="${esc(s.id)}" ${s.id === state.selectedShipmentId ? 'selected' : ''}>
                      ${esc(s.shipmentCode)} — ${esc(s.supplierName)} (${fmtOrig(s.goodsValue, s.currency)})
                    </option>
                  `).join('')}
                </select>
              ` : ''}
            </div>

            <div class="finx-tb-right">
              <div class="uwx-search">
                <i data-lucide="search"></i>
                <input type="text" id="finAllocSearch" value="${esc(state.search)}" placeholder="${state.viewMode === 'by-sku' ? 'Tìm mã sợi SKU, tên hàng...' : 'Tìm tên nhà cung cấp...'}" autocomplete="off">
              </div>
              <button type="button" class="uwx-btn" id="finAllocExportBtn">
                <i data-lucide="file-spreadsheet"></i><span>Xuất Excel</span>
              </button>
              <button type="button" class="uwx-btn uwx-btn-icon" id="finAllocRefreshBtn" title="Làm mới">
                <i data-lucide="refresh-cw"></i>
              </button>
            </div>
          </div>

          ${state.viewMode === 'by-sku' && curShip ? `
            <div class="finx-alloc-banner">
              <div class="finx-alloc-kv">
                <span>Mã lô hàng</span>
                <strong><button type="button" class="finx-code-btn" data-open-shp="${esc(curShip.id)}">${esc(curShip.shipmentCode)}</button></strong>
              </div>
              <div class="finx-alloc-kv">
                <span>Giá trị nguyên tệ (${esc(curShip.currency)})</span>
                <strong>${esc(fmtOrig(curShip.goodsValue, curShip.currency))}</strong>
              </div>
              <div class="finx-alloc-kv">
                <span>Tỷ giá quy đổi</span>
                <strong>${curShip.currency === 'VND' ? '1 (VNĐ)' : `${curShip.exchangeRate.toLocaleString('vi-VN')} ₫/USD`}</strong>
              </div>
              <div class="finx-alloc-kv">
                <span>Tổng giá vốn VNĐ</span>
                <strong style="color:var(--fn-blue);">${esc(fmtVnd(sumSkuVnd || curShip.goodsValueVnd))}</strong>
              </div>
              <div class="finx-alloc-kv">
                <span>Đơn giá thuần TB / kg</span>
                <strong style="color:var(--fn-emerald);">${sumSkuQty > 0 ? fmtVnd(sumSkuVnd / sumSkuQty) : fmtVnd(curShip.unitPriceVnd)}</strong>
              </div>
            </div>
          ` : ''}

          <div class="finx-table-wrap">
            ${state.viewMode === 'by-sku' ? `
              <table class="finx-table">
                <thead>
                  <tr>
                    <th style="width:42px; text-align:center;">#</th>
                    <th style="width:165px;">Mã sợi (SKU)</th>
                    <th>Tên hàng hóa &amp; Quy cách</th>
                    <th style="text-align:right; width:112px;">Số lượng (kg)</th>
                    <th style="text-align:right; width:96px;">Tỷ trọng SL</th>
                    <th style="text-align:right; width:124px;">Đơn giá (${esc(curShip?.currency || 'USD')})</th>
                    <th style="text-align:right; width:136px;">Thành tiền (${esc(curShip?.currency || 'USD')})</th>
                    <th style="text-align:right; width:100px;">Tỷ trọng GT</th>
                    <th style="text-align:right; width:126px;">Giá vốn (VNĐ/kg)</th>
                    <th style="text-align:right; width:142px;">Thành tiền (VNĐ)</th>
                  </tr>
                </thead>
                <tbody>
                  ${filteredSku.length === 0 ? `
                    <tr><td colspan="10" class="finx-empty">Lô hàng chưa có dòng hàng hóa hoặc không tìm thấy mã sợi phù hợp.</td></tr>
                  ` : filteredSku.map(r => {
                    const qtyPct = sumSkuQty > 0 ? ((r.qty / sumSkuQty) * 100).toFixed(1) : '0.0';
                    const valPct = sumSkuOrig > 0 ? ((r.amtOrig / sumSkuOrig) * 100).toFixed(1) : '0.0';
                    return `
                      <tr>
                        <td style="text-align:center; color:var(--text-muted);">${r.idx}</td>
                        <td style="font-family:var(--font-mono); font-weight:700; color:var(--fn-blue);">${esc(r.sku)}</td>
                        <td style="font-size:12.5px;">${esc(r.name)}</td>
                        <td class="finx-num">${r.qty.toLocaleString('vi-VN', { maximumFractionDigits: 3 })}</td>
                        <td class="finx-num" style="color:var(--text-muted);">${qtyPct}%</td>
                        <td class="finx-num">${esc(fmtOrig(r.unitOrig, curShip?.currency || 'USD', curShip?.currency === 'VND' ? 0 : 4))}</td>
                        <td class="finx-num" style="font-weight:700;">${esc(fmtOrig(r.amtOrig, curShip?.currency || 'USD'))}</td>
                        <td class="finx-num" style="color:var(--text-muted);">${valPct}%</td>
                        <td class="finx-num" style="font-weight:700; color:var(--fn-emerald);">${esc(fmtVnd(r.unitVnd))}</td>
                        <td class="finx-num" style="font-weight:700; color:var(--fn-blue);">${esc(fmtVnd(r.amtVnd))}</td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
                ${filteredSku.length > 0 ? `
                  <tfoot>
                    <tr>
                      <td colspan="3">Tổng cộng (${filteredSku.length} mặt hàng)</td>
                      <td class="finx-num">${sumSkuQty.toLocaleString('vi-VN', { maximumFractionDigits: 3 })} kg</td>
                      <td class="finx-num">100%</td>
                      <td></td>
                      <td class="finx-num">${esc(fmtOrig(sumSkuOrig, curShip?.currency || 'USD'))}</td>
                      <td class="finx-num">100%</td>
                      <td class="finx-num" style="color:var(--fn-emerald);">${sumSkuQty > 0 ? fmtVnd(sumSkuVnd / sumSkuQty) : '—'}</td>
                      <td class="finx-num" style="color:var(--fn-blue);">${esc(fmtVnd(sumSkuVnd))}</td>
                    </tr>
                  </tfoot>
                ` : ''}
              </table>
            ` : `
              <table class="finx-table">
                <thead>
                  <tr>
                    <th style="width:42px; text-align:center;">#</th>
                    <th>Nhà cung cấp</th>
                    <th style="text-align:center; width:90px;">Số lô nhập</th>
                    <th style="text-align:right; width:120px;">Tổng SL (kg)</th>
                    <th style="text-align:right; width:142px;">Giá trị USD</th>
                    <th style="text-align:right; width:146px;">Giá trị VNĐ nội địa</th>
                    <th style="text-align:right; width:154px;">Tổng quy đổi VNĐ</th>
                    <th style="text-align:right; width:96px;">Tỷ trọng</th>
                    <th style="text-align:right; width:130px;">TB VNĐ / kg</th>
                  </tr>
                </thead>
                <tbody>
                  ${filteredSup.length === 0 ? `
                    <tr><td colspan="9" class="finx-empty">Chưa có dữ liệu nhà cung cấp.</td></tr>
                  ` : filteredSup.map((r, i) => {
                    const pct = totalAllVnd > 0 ? ((r.grandVnd / totalAllVnd) * 100).toFixed(1) : '0.0';
                    const avgKg = r.totalKg > 0 ? r.grandVnd / r.totalKg : 0;
                    return `
                      <tr>
                        <td style="text-align:center; color:var(--text-muted);">${i + 1}</td>
                        <td style="font-weight:700;">${esc(r.supplierName)}</td>
                        <td style="text-align:center; font-family:var(--font-mono); font-weight:700;">${r.lots}</td>
                        <td class="finx-num">${r.totalKg.toLocaleString('vi-VN', { maximumFractionDigits: 2 })}</td>
                        <td class="finx-num">${r.usdTotal > 0 ? fmtUsd(r.usdTotal) : '—'}</td>
                        <td class="finx-num">${r.vndDirect > 0 ? fmtVnd(r.vndDirect) : '—'}</td>
                        <td class="finx-num" style="font-weight:700; color:var(--fn-blue);">${esc(fmtVnd(r.grandVnd))}</td>
                        <td class="finx-num" style="color:var(--text-muted);">${pct}%</td>
                        <td class="finx-num" style="font-weight:700; color:var(--fn-emerald);">${avgKg > 0 ? fmtVnd(avgKg) : '—'}</td>
                      </tr>
                    `;
                  }).join('')}
                </tbody>
              </table>
            `}
          </div>
        </section>
      </div>
    `;

    refreshIcons();
    bindTopFinanceNav(container, 'cost-allocation', reloadAll);

    container.querySelectorAll('[data-amode]').forEach(btn => {
      btn.addEventListener('click', () => { state.viewMode = btn.getAttribute('data-amode'); state.search = ''; draw(); });
    });
    document.getElementById('finAllocShipSel')?.addEventListener('change', (e) => {
      state.selectedShipmentId = e.target.value;
      draw();
    });
    document.getElementById('finAllocSearch')?.addEventListener('input', (e) => {
      state.search = e.target.value;
      const pos = e.target.selectionStart;
      draw().then(() => {
        const inp = document.getElementById('finAllocSearch');
        if (inp) { inp.focus(); inp.setSelectionRange(pos, pos); }
      });
    });
    document.getElementById('finAllocRefreshBtn')?.addEventListener('click', async () => { await reloadAll(); toast('Đã cập nhật bảng phân bổ giá vốn', 'info'); });

    document.getElementById('finAllocExportBtn')?.addEventListener('click', () => {
      if (!window.XLSX) { toast('Thiếu thư viện SheetJS', 'error'); return; }
      const wb = window.XLSX.utils.book_new();
      if (state.viewMode === 'by-sku' && filteredSku.length) {
        const rows = filteredSku.map(r => ({
          'STT': r.idx,
          'Mã lô': curShip?.shipmentCode || '',
          'Mã sợi (SKU)': r.sku,
          'Tên hàng hóa': r.name,
          'Số lượng (kg)': r.qty,
          [`Đơn giá (${curShip?.currency || 'USD'})`]: r.unitOrig,
          [`Thành tiền (${curShip?.currency || 'USD'})`]: r.amtOrig,
          'Giá vốn thuần (VNĐ/kg)': Math.round(r.unitVnd),
          'Thành tiền quy đổi (VNĐ)': r.amtVnd
        }));
        window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(rows), 'GiaVonTheoSoi');
        window.XLSX.writeFile(wb, `IMEX_GiaVon_${curShip?.shipmentCode || 'LoNhap'}.xlsx`);
        toast('Đã xuất bảng giá vốn theo mã sợi ra Excel!', 'success');
      } else if (filteredSup.length) {
        const rows = filteredSup.map((r, i) => ({
          'STT': i + 1,
          'Nhà cung cấp': r.supplierName,
          'Số lô nhập': r.lots,
          'Tổng sản lượng (kg)': r.totalKg,
          'Tổng USD': r.usdTotal,
          'Tổng VNĐ nội địa': r.vndDirect,
          'Tổng quy đổi VNĐ': r.grandVnd,
          'Đơn giá TB (VNĐ/kg)': r.totalKg > 0 ? Math.round(r.grandVnd / r.totalKg) : 0
        }));
        window.XLSX.utils.book_append_sheet(wb, window.XLSX.utils.json_to_sheet(rows), 'TongHopTheoNCC');
        window.XLSX.writeFile(wb, `IMEX_GiaVon_NCC_${new Date().toISOString().slice(0, 10)}.xlsx`);
        toast('Đã xuất bảng tổng hợp theo Nhà cung cấp ra Excel!', 'success');
      } else {
        toast('Không có dữ liệu để xuất Excel', 'warning');
      }
    });

    container.querySelectorAll('[data-open-shp]').forEach(btn => {
      btn.addEventListener('click', () => {
        sessionStorage.setItem('xnk_shipment_return_tab', 'cost-allocation');
        window.appNavigateTo?.('shipment-detail', btn.getAttribute('data-open-shp'));
      });
    });
  };

  await draw();
}
