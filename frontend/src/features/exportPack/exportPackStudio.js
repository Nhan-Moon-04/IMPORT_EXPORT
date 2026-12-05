/**
 * IMEX N — Export Document Studio (/export-docs?id={shipmentId})
 * Full-screen Web Excel & Live-Linked Export Document Workspace:
 * - Single-source-of-truth PostgreSQL persistence synced with Export Shipment & ShipmentItems
 * - Interactive Detail Packing List (multi-row Excel paste, jump to carton, +N cartons at end)
 * - Live linked Packing List, Commercial Invoice, Sales Contract, 首頁 (Taiwan), Delivery Note
 * - Download .xlsm (live formulas + VBA macros) & Upload .xlsm/.xlsx (auto-sync + last 3 versions history)
 */
import { api, showToast, openModal, closeModal, showConfirm, API_BASE, getToken } from '../../core/api.js';
import { recomputePack, fmtNum, fmtDateIsoInput } from './exportPackCalc.js';
import {
  esc,
  renderDetailPackingListTab,
  renderPackingListTab,
  renderInvoiceTab,
  renderSalesContractTab,
  renderTaiwanSheetTab,
  renderDeliveryNoteTab,
  renderInputConfigTab
} from './exportPackDocs.js';

function refreshIcons() {
  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
}

export async function downloadExportPackXlsm(shipmentId, suggestedCode = 'ExportPack') {
  try {
    const token = getToken();
    const res = await fetch(`${API_BASE}/api/export-packs/${shipmentId}/download-xlsm`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    if (!res.ok) {
      let msg = 'Không thể tải tệp Excel (.xlsm)';
      try { const j = await res.json(); if (j?.message) msg = j.message; } catch {}
      throw new Error(msg);
    }
    const blob = await res.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const safe = String(suggestedCode || 'ExportPack').replace(/[^A-Za-z0-9_\-]/g, '_');
    a.download = `${safe}_ExportPack.xlsm`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.URL.revokeObjectURL(url);
    showToast('Đã xuất tệp Excel (.xlsm) đầy đủ công thức & sheet thành công!', 'success');
  } catch (err) {
    showToast(`Lỗi tải Excel: ${err.message}`, 'error');
  }
}

export async function uploadExportPackExcelFile(shipmentId, file) {
  const fd = new FormData();
  fd.append('file', file);
  const res = await api.upload(`/api/export-packs/${shipmentId}/upload-excel`, fd);
  showToast(res?.message || 'Đã nạp tệp Excel và đồng bộ về lô hàng xuất khẩu!', 'success');
  return res?.data;
}

export async function renderExportPackStudio(container, shipmentId) {
  if (!shipmentId) {
    container.innerHTML = `
      <div class="expk-page">
        <div class="cmp-card" style="padding:36px; text-align:center;">
          <h3 style="margin:0 0 8px;">Chưa chọn lô hàng Xuất khẩu</h3>
          <p style="color:var(--text-muted); margin:0 0 16px;">Mở một lô hàng Xuất khẩu rồi bấm <strong>Bộ Chứng Từ Xuất Khẩu (Web Studio)</strong> để thao tác.</p>
          <button type="button" class="expk-btn is-primary" id="expkGoExportList">Đi tới Danh sách Lô Xuất Khẩu</button>
        </div>
      </div>
    `;
    document.getElementById('expkGoExportList')?.addEventListener('click', () => window.appNavigateTo?.('shipments-export'));
    return;
  }

  container.innerHTML = `
    <div class="expk-page" style="padding:40px 0; align-items:center; justify-content:center;">
      <div class="spinner"></div>
      <div style="color:var(--text-muted); font-size:13px;">Đang tải Bộ Chứng Từ Xuất Khẩu liên kết...</div>
    </div>
  `;

  let pack = null;
  let companyProfiles = [];
  let catalogProducts = [];
  let salePrices = [];

  const state = {
    activeTab: 'detail', // 'detail' | 'packing' | 'invoice' | 'contract' | 'taiwan' | 'delivery' | 'input'
    dirty: false,
    isCompleted: false,
    collapsedLots: new Set()
  };

  const loadAll = async () => {
    const [packRes, compRes, prodRes, saleRes] = await Promise.all([
      api.get(`/api/export-packs/${shipmentId}`),
      api.get('/api/company-profiles').catch(() => ({ data: [] })),
      api.get('/api/products?pageSize=1000').catch(() => ({ data: { items: [] } })),
      api.get('/api/sale-prices').catch(() => ({ data: [] }))
    ]);
    pack = recomputePack(packRes?.data);
    companyProfiles = compRes?.data || [];
    catalogProducts = prodRes?.data?.items || prodRes?.data || [];
    salePrices = saleRes?.data?.items || saleRes?.data || [];
    state.isCompleted = String(pack?.shipmentStatus || '') === 'Completed';
    state.dirty = false;
  };

  const getSeller = () => {
    const matched = companyProfiles.find(c => c.id === pack.companyProfileId);
    return matched || pack.companyProfile || companyProfiles[0] || { companyName: 'HIEP LOI CO., LTD' };
  };

  const markDirty = () => {
    state.dirty = true;
    const badge = document.getElementById('expkDirtyBadge');
    if (badge) {
      badge.className = 'expk-dirty-badge';
      badge.textContent = '● Có thay đổi chưa lưu';
    }
  };

  // Fast surgical DOM update when editing numeric cells inside Detail Packing List or Invoice/SC
  const updateLiveTotalsDom = (affectedLotIdx = null) => {
    recomputePack(pack);

    const setEl = (id, text) => {
      const el = document.getElementById(id);
      if (el) el.textContent = text;
    };
    setEl('expkKpiCartons', `${Number(pack.totalCartons || 0).toLocaleString('en-US')} thùng`);
    setEl('expkKpiNw', `${fmtNum(pack.totalNetWeight, 2)} kg`);
    setEl('expkKpiGw', `${fmtNum(pack.totalGrossWeight, 2)} kg`);
    setEl('expkKpiAmt', `$${fmtNum(pack.totalAmount, 2)}`);

    if (affectedLotIdx !== null && pack.lots[affectedLotIdx]) {
      const lot = pack.lots[affectedLotIdx];
      const q = (sel) => container.querySelector(sel);
      const tEl = q(`[data-lot-title-display="${affectedLotIdx}"]`);
      if (tEl) tEl.textContent = lot.goodsName || `Mặt hàng ${affectedLotIdx + 1}`;
      const rEl = q(`[data-lot-range="${affectedLotIdx}"]`);
      if (rEl) rEl.textContent = lot.cartonRangeText || '—';
      const cEl = q(`[data-lot-cnt="${affectedLotIdx}"]`);
      if (cEl) cEl.textContent = String(lot.cartonCount || 0);
      const nwEl = q(`[data-lot-nw="${affectedLotIdx}"]`);
      if (nwEl) nwEl.textContent = `${fmtNum(lot.totalNetWeight, 2)} kg`;
      const gwEl = q(`[data-lot-gw="${affectedLotIdx}"]`);
      if (gwEl) gwEl.textContent = `${fmtNum(lot.totalGrossWeight, 2)} kg`;
      const aEl = q(`[data-lot-amt="${affectedLotIdx}"]`);
      if (aEl) aEl.textContent = `$${fmtNum(lot.totalAmount, 2)}`;

      const fcEl = q(`[data-lot-foot-cnt="${affectedLotIdx}"]`);
      if (fcEl) fcEl.textContent = `${lot.cartonCount || 0} thùng`;
      const fnwEl = q(`[data-lot-foot-nw="${affectedLotIdx}"]`);
      if (fnwEl) fnwEl.textContent = fmtNum(lot.totalNetWeight, 2);
      const fgwEl = q(`[data-lot-foot-gw="${affectedLotIdx}"]`);
      if (fgwEl) fgwEl.textContent = fmtNum(lot.totalGrossWeight, 2);
      const famtEl = q(`[data-lot-foot-amt="${affectedLotIdx}"]`);
      if (famtEl) famtEl.textContent = `$${fmtNum(lot.totalAmount, 2)}`;

      const docAmt = q(`[data-doc-lot-amt="${affectedLotIdx}"]`);
      if (docAmt) docAmt.textContent = fmtNum(lot.totalAmount, state.activeTab === 'invoice' ? 3 : 2);
    }

    const docGrand = container.querySelector('[data-doc-grand-amt]');
    if (docGrand) docGrand.textContent = fmtNum(pack.totalAmount, 2);
    const docSay = container.querySelector('[data-doc-say-text]');
    if (docSay) docSay.textContent = pack.sayAmountText || '';
  };

  const buildSavePayload = (saveTermsToCustomer = false) => {
    recomputePack(pack);
    return {
      companyProfileId: pack.companyProfileId || null,
      contractNo: (pack.contractNo || pack.shipmentCode || '').trim(),
      documentDate: pack.documentDate || new Date().toISOString(),
      packingDate: pack.packingDate || null,
      sailingDate: pack.sailingDate || null,
      portOfLoading: pack.portOfLoading || null,
      portOfDestination: pack.portOfDestination || null,
      shippingTerm: pack.shippingTerm || null,
      containerNo: pack.containerNo || null,
      sealNo: pack.sealNo || null,
      nmPkgNo: pack.nmPkgNo || null,
      hideCno: Boolean(pack.hideCno),
      commodityHeader: pack.commodityHeader || '100% POLYESTER YARN',
      marksPrefix: pack.marksPrefix || 'H.L',
      deliveryNoteNo: pack.deliveryNoteNo || null,
      deliveryDate: pack.deliveryDate || null,
      poNo: pack.poNo || null,
      licensePlate: pack.licensePlate || null,
      deliveryCustomerName: pack.deliveryCustomerName || null,
      deliveryTaxCode: pack.deliveryTaxCode || null,
      deliveryAddress: pack.deliveryAddress || null,
      deliveryTel: pack.deliveryTel || null,
      deliveryFax: pack.deliveryFax || null,
      buyerCompanyName: pack.buyerCompanyName || null,
      buyerAddress: pack.buyerAddress || null,
      buyerTel: pack.buyerTel || null,
      buyerFax: pack.buyerFax || null,
      buyerBankAccount: pack.buyerBankAccount || null,
      buyerBankName: pack.buyerBankName || null,
      buyerBankAddress: pack.buyerBankAddress || null,
      buyerRepresentative: pack.buyerRepresentative || null,
      art2Title: pack.art2Title || null,
      art2Body: pack.art2Body || null,
      art3Title: pack.art3Title || null,
      art3Body: pack.art3Body || null,
      art4Title: pack.art4Title || null,
      art4Body: pack.art4Body || null,
      notes: pack.notes || null,
      saveTermsToCustomer,
      lots: (pack.lots || []).map((l, idx) => ({
        id: l.id || undefined,
        shipmentItemId: l.shipmentItemId || null,
        productId: l.productId || null,
        lotOrder: idx + 1,
        goodsName: (l.goodsName || `Mặt hàng ${idx + 1}`).trim(),
        itemCode: l.itemCode || null,
        chineseName: l.chineseName || null,
        unitPrice: Number(l.unitPrice || 0),
        colorBelt: l.colorBelt || null,
        colorCone: l.colorCone || null,
        weightPerCone: Number(l.weightPerCone || 0),
        cartonRangeText: l.cartonRangeText || '',
        cartons: (l.cartons || []).map((c, cIdx) => ({
          cartonNo: Number(c.cartonNo || cIdx + 1),
          sortOrder: cIdx + 1,
          netWeight: Number(c.netWeight || 0),
          grossWeight: Number(c.grossWeight || 0),
          colorBelt: c.colorBelt ?? l.colorBelt ?? null,
          colorCone: c.colorCone ?? l.colorCone ?? null,
          weightPerCone: Number(c.weightPerCone ?? l.weightPerCone ?? 0)
        }))
      }))
    };
  };

  const savePackToDb = async (saveTermsToCustomer = false) => {
    if (state.isCompleted) {
      showToast('Lô hàng đã chốt sổ, không thể chỉnh sửa.', 'warning');
      return false;
    }
    const saveBtn = document.getElementById('expkBtnSave');
    if (saveBtn) saveBtn.disabled = true;
    try {
      const payload = buildSavePayload(saveTermsToCustomer);
      if (!payload.contractNo) {
        showToast('Vui lòng nhập Mã hợp đồng / Invoice No.', 'warning');
        return false;
      }
      const res = await api.put(`/api/export-packs/${shipmentId}`, payload);
      pack = recomputePack(res?.data || pack);
      state.dirty = false;
      showToast(
        saveTermsToCustomer
          ? 'Đã lưu bộ chứng từ, đồng bộ lô hàng và cập nhật điều khoản mặc định cho khách hàng!'
          : (res?.message || 'Đã lưu bộ chứng từ và đồng bộ số lượng / số kiện về lô hàng!'),
        'success'
      );
      render();
      return true;
    } catch (err) {
      showToast(`Lỗi lưu dữ liệu: ${err?.message || ''}`, 'error');
      return false;
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  };

  const openAddLotModal = () => {
    // Prefer Customer's Sale Prices + full Products catalog
    const customerSales = salePrices.filter(sp =>
      pack.customerId && String(sp.customerId || '').toLowerCase() === String(pack.customerId).toLowerCase()
    );
    const bodyHtml = `
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div class="cmp-field">
          <label class="cmp-label">Chọn nhanh từ Danh mục sản phẩm / Bảng giá bán (tùy chọn)</label>
          <select id="expkPickProdSel" class="cmp-input">
            <option value="">-- Nhập thủ công mặt hàng mới --</option>
            ${customerSales.length ? `<optgroup label="Bảng giá bán riêng của khách hàng này">
              ${customerSales.map((sp, i) => `<option value="sale:${i}">${esc(sp.outputSku)} — ${esc(sp.outputProductName || sp.outputSku)} ($${Number(sp.unitPrice || 0).toFixed(2)})</option>`).join('')}
            </optgroup>` : ''}
            <optgroup label="Danh mục sản phẩm hệ thống">
              ${catalogProducts.map((p, i) => `<option value="prod:${i}">${esc(p.sku)} — ${esc(p.nameEn || p.name)}</option>`).join('')}
            </optgroup>
          </select>
        </div>

        <div class="cmp-grid-2">
          <div class="cmp-field">
            <label class="cmp-label is-req">Tên hàng hóa (Name of Goods)</label>
            <input type="text" id="expkNewLotName" class="cmp-input" required>
          </div>
          <div class="cmp-field">
            <label class="cmp-label">Mã hàng (Item Code / SKU)</label>
            <input type="text" id="expkNewLotCode" class="cmp-input is-mono">
          </div>
        </div>

        <div class="cmp-grid-3">
          <div class="cmp-field">
            <label class="cmp-label">Tên tiếng Hoa (品名)</label>
            <input type="text" id="expkNewLotCn" class="cmp-input">
          </div>
          <div class="cmp-field">
            <label class="cmp-label">Đơn giá (USD/kg) — Khóa theo Giá Bán Ra</label>
            <input type="number" step="0.01" id="expkNewLotPrice" class="cmp-input is-mono" value="0" readonly tabindex="-1" style="background:#f1f5f9; color:#475569; cursor:not-allowed;" title="Đơn giá cố định theo Bảng Giá Bán Ra — không thể sửa tay">
          </div>
          <div class="cmp-field">
            <label class="cmp-label is-req">Số lượng thùng khởi tạo</label>
            <input type="number" min="1" max="1000" id="expkNewLotCtns" class="cmp-input is-mono" value="5">
          </div>
        </div>

        <div class="cmp-grid-3">
          <div class="cmp-field">
            <label class="cmp-label">Color Belt (打包帶)</label>
            <input type="text" id="expkNewLotBelt" class="cmp-input">
          </div>
          <div class="cmp-field">
            <label class="cmp-label">Color Cone (管色)</label>
            <input type="text" id="expkNewLotCone" class="cmp-input">
          </div>
          <div class="cmp-field">
            <label class="cmp-label">Weight/Cone (kg)</label>
            <input type="number" step="0.01" id="expkNewLotWCone" class="cmp-input is-mono" value="0">
          </div>
        </div>
      </div>
    `;
    const footerHtml = `
      <div style="display:flex; justify-content:flex-end; gap:8px; width:100%;">
        <button type="button" class="expk-btn" id="expkAddLotCancel">Hủy</button>
        <button type="button" class="expk-btn is-primary" id="expkAddLotConfirm">Thêm dòng hàng &amp; tạo thùng</button>
      </div>
    `;
    openModal('Thêm dòng hàng (Lot) vào Detail Packing List', bodyHtml, footerHtml, { width: '680px', staticBackdrop: true });

    let chosenProdId = null;
    document.getElementById('expkPickProdSel')?.addEventListener('change', (e) => {
      const val = e.target.value;
      chosenProdId = null;
      if (!val) return;
      const [kind, idxStr] = val.split(':');
      const idx = Number(idxStr);
      if (kind === 'sale' && customerSales[idx]) {
        const sp = customerSales[idx];
        const matchedProd = catalogProducts.find(p => p.sku === sp.outputSku || p.sku === sp.inputProductSku);
        chosenProdId = matchedProd?.id || null;
        document.getElementById('expkNewLotName').value = sp.outputProductName || sp.outputSku || '';
        document.getElementById('expkNewLotCode').value = sp.outputSku || '';
        document.getElementById('expkNewLotPrice').value = Number(sp.unitPrice || 0);
        document.getElementById('expkNewLotCn').value = matchedProd?.nameVi || '';
      } else if (kind === 'prod' && catalogProducts[idx]) {
        const p = catalogProducts[idx];
        chosenProdId = p.id;
        document.getElementById('expkNewLotName').value = p.nameEn || p.name || '';
        document.getElementById('expkNewLotCode').value = p.sku || '';
        document.getElementById('expkNewLotCn').value = p.nameVi || '';
        document.getElementById('expkNewLotCone').value = p.specification?.color || '';
        document.getElementById('expkNewLotWCone').value = p.specification?.weightPerUnit || 0;
        const matchedSp = customerSales.find(sp =>
          (sp.outputSku && p.sku && sp.outputSku.toUpperCase() === p.sku.toUpperCase()) ||
          (sp.inputProductSku && p.sku && sp.inputProductSku.toUpperCase() === p.sku.toUpperCase())
        ) || salePrices.find(sp =>
          (sp.outputSku && p.sku && sp.outputSku.toUpperCase() === p.sku.toUpperCase()) ||
          (sp.inputProductSku && p.sku && sp.inputProductSku.toUpperCase() === p.sku.toUpperCase())
        );
        document.getElementById('expkNewLotPrice').value = matchedSp ? Number(matchedSp.unitPrice || 0) : 0;
      }
    });

    document.getElementById('expkAddLotCancel')?.addEventListener('click', () => closeModal());
    document.getElementById('expkAddLotConfirm')?.addEventListener('click', () => {
      const goodsName = (document.getElementById('expkNewLotName')?.value || '').trim();
      const ctnCount = Math.max(1, Math.min(1000, parseInt(document.getElementById('expkNewLotCtns')?.value || '1', 10)));
      if (!goodsName) {
        showToast('Vui lòng nhập Tên hàng hóa (Name of Goods)', 'warning');
        return;
      }
      recomputePack(pack);
      let nextNo = pack.maxCartonNo || 0;
      const belt = (document.getElementById('expkNewLotBelt')?.value || '').trim();
      const cone = (document.getElementById('expkNewLotCone')?.value || '').trim();
      const wCone = Number(document.getElementById('expkNewLotWCone')?.value || 0);

      const cartons = [];
      for (let i = 1; i <= ctnCount; i++) {
        nextNo++;
        cartons.push({
          cartonNo: nextNo,
          sortOrder: i,
          netWeight: 0,
          grossWeight: 0,
          colorBelt: belt,
          colorCone: cone,
          weightPerCone: wCone
        });
      }
      pack.lots.push({
        productId: chosenProdId,
        lotOrder: pack.lots.length + 1,
        goodsName,
        itemCode: (document.getElementById('expkNewLotCode')?.value || '').trim(),
        chineseName: (document.getElementById('expkNewLotCn')?.value || '').trim(),
        unitPrice: Number(document.getElementById('expkNewLotPrice')?.value || 0),
        colorBelt: belt,
        colorCone: cone,
        weightPerCone: wCone,
        cartons
      });
      recomputePack(pack);
      state.dirty = true;
      closeModal();
      render();
      showToast(`Đã thêm dòng hàng '${goodsName}' (${ctnCount} thùng). Nhấn "Lưu & Đồng bộ Lô hàng" để ghi vào CSDL!`, 'info');
    });
  };

  const openHistoryModal = () => {
    const histories = pack.uploadHistories || [];
    const bodyHtml = histories.length === 0 ? `
      <div style="padding:28px; text-align:center; color:var(--text-muted); font-size:13px;">
        Chưa có tệp Excel nào được tải lên cho lô hàng này.<br>
        Hệ thống sẽ tự động lưu giữ <strong>3 lần tải lên gần nhất</strong> để bạn đối chiếu hoặc khôi phục bất kỳ lúc nào.
      </div>
    ` : `
      <div class="expk-hist-list">
        ${histories.map(h => {
          const dt = h.uploadedAt ? new Date(h.uploadedAt).toLocaleString('vi-VN') : '—';
          const kb = Math.max(1, Math.round((h.fileSize || 0) / 1024));
          return `
            <div class="expk-hist-item">
              <div style="display:flex; flex-direction:column; gap:4px; min-width:0;">
                <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
                  <span class="expk-hist-ver">Lần #${h.versionNumber}</span>
                  <strong style="font-size:13px; overflow:hidden; text-overflow:ellipsis;">${esc(h.originalFileName)}</strong>
                  <span style="font-size:11.5px; color:var(--text-muted);">${kb} KB</span>
                </div>
                <div style="font-size:12px; color:var(--text-secondary);">
                  ${h.lotCount} dòng hàng · <strong>${h.totalCartons} thùng</strong> · NW: <strong>${fmtNum(h.totalNetWeight, 2)} kg</strong> · GW: ${fmtNum(h.totalGrossWeight, 2)} kg · Trị giá: <strong style="color:#1d4ed8;">$${fmtNum(h.totalValue, 2)}</strong>
                </div>
                <div style="font-size:11.5px; color:var(--text-muted);">
                  Tải lên lúc ${esc(dt)} bởi <strong>${esc(h.uploadedBy || 'admin')}</strong>
                </div>
              </div>
              <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
                <button type="button" class="expk-btn is-sm js-hist-dl" data-hist-id="${esc(h.id)}" data-hist-fn="${esc(h.originalFileName)}">
                  <i data-lucide="download"></i>
                  <span>Tải file gốc</span>
                </button>
                <button type="button" class="expk-btn is-sm is-primary js-hist-restore" data-hist-id="${esc(h.id)}" data-hist-ver="${h.versionNumber}" ${state.isCompleted ? 'disabled' : ''}>
                  <i data-lucide="rotate-ccw"></i>
                  <span>Khôi phục</span>
                </button>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    `;
    const footerHtml = `<div style="display:flex; justify-content:flex-end; width:100%;"><button type="button" class="expk-btn" id="expkHistClose">Đóng</button></div>`;
    openModal(`Lịch sử Upload Excel (Tối đa 3 lần gần nhất — ${histories.length}/3)`, bodyHtml, footerHtml, { width: '740px' });
    refreshIcons();

    document.getElementById('expkHistClose')?.addEventListener('click', () => closeModal());
    document.querySelectorAll('.js-hist-dl').forEach(btn => {
      btn.addEventListener('click', async () => {
        const hid = btn.getAttribute('data-hist-id');
        const fn = btn.getAttribute('data-hist-fn') || 'ExportPack.xlsm';
        try {
          const res = await fetch(`${API_BASE}/api/export-packs/${shipmentId}/history/${hid}/download`, {
            headers: { Authorization: `Bearer ${getToken()}` }
          });
          if (!res.ok) throw new Error('Tải tệp thất bại');
          const blob = await res.blob();
          const url = window.URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = fn;
          document.body.appendChild(a);
          a.click();
          a.remove();
          window.URL.revokeObjectURL(url);
        } catch (err) {
          showToast(`Lỗi tải bản lưu: ${err.message}`, 'error');
        }
      });
    });

    document.querySelectorAll('.js-hist-restore').forEach(btn => {
      btn.addEventListener('click', async () => {
        const hid = btn.getAttribute('data-hist-id');
        const ver = btn.getAttribute('data-hist-ver');
        const ok = await showConfirm({
          title: `Khôi phục bản upload #${ver}`,
          message: 'Dữ liệu hiện tại trong bộ chứng từ và số lượng lô hàng xuất khẩu sẽ được khôi phục về đúng phiên bản này. Bạn có muốn tiếp tục?',
          type: 'warning',
          confirmText: 'Khôi phục ngay'
        });
        if (!ok) return;
        try {
          const res = await api.post(`/api/export-packs/${shipmentId}/history/${hid}/restore`, {});
          pack = recomputePack(res?.data || pack);
          state.dirty = false;
          closeModal();
          showToast(res?.message || 'Đã khôi phục thành công!', 'success');
          render();
        } catch (err) {
          showToast(`Lỗi khôi phục: ${err?.message || ''}`, 'error');
        }
      });
    });
  };

  const renderActiveSheetContent = (seller) => {
    switch (state.activeTab) {
      case 'detail':   return renderDetailPackingListTab(pack, state);
      case 'packing':  return renderPackingListTab(pack, seller, state);
      case 'invoice':  return renderInvoiceTab(pack, seller, state);
      case 'contract': return renderSalesContractTab(pack, seller, state);
      case 'taiwan':   return renderTaiwanSheetTab(pack, seller);
      case 'delivery': return renderDeliveryNoteTab(pack, seller, state);
      case 'input':    return renderInputConfigTab(pack, companyProfiles, state);
      default:         return renderDetailPackingListTab(pack, state);
    }
  };

  const render = () => {
    recomputePack(pack);
    const seller = getSeller();
    const histCount = (pack.uploadHistories || []).length;
    const dis = state.isCompleted ? 'disabled' : '';

    container.innerHTML = `
      <div class="expk-page">
        <!-- UNIFIED LIGHT ENTERPRISE HEADER + INTEGRATED SHEET TABS -->
        <section class="expk-shell-header">
          <header class="expk-topbar">
            <div class="expk-tb-row1">
              <div class="expk-title-group">
                <button type="button" class="expk-btn is-ghost is-sm" id="expkBtnBack">
                  <i data-lucide="arrow-left"></i>
                  <span>Lô ${esc(pack.shipmentCode)}</span>
                </button>
                <h1 class="expk-title">Bộ Chứng Từ Xuất Khẩu</h1>
                <span class="expk-sub-badge">${esc(pack.buyerCompanyName || 'Chưa gắn khách hàng')}</span>
                <span id="expkDirtyBadge" class="expk-dirty-badge ${state.dirty ? '' : 'is-clean'}">
                  ${state.dirty ? '● Chưa lưu thay đổi' : '✓ Đã đồng bộ'}
                </span>
              </div>

              <div class="expk-actions">
                <input type="file" id="expkHiddenFileInput" accept=".xlsm,.xlsx" style="display:none;">
                <button type="button" class="expk-btn" id="expkBtnUploadExcel" ${dis}>
                  <i data-lucide="upload"></i>
                  <span>Upload Excel</span>
                </button>
                <button type="button" class="expk-btn" id="expkBtnDownloadXlsm">
                  <i data-lucide="file-spreadsheet"></i>
                  <span>Tải .xlsm</span>
                </button>
                <button type="button" class="expk-btn" id="expkBtnHistory">
                  <i data-lucide="history"></i>
                  <span>Lịch sử (${histCount}/3)</span>
                </button>
                <button type="button" class="expk-btn" id="expkBtnPrint" title="In trang chứng từ đang xem để ký & đóng mộc">
                  <i data-lucide="printer"></i>
                  <span>In</span>
                </button>
                <button type="button" class="expk-btn is-primary" id="expkBtnSave" ${dis}>
                  <i data-lucide="save"></i>
                  <span>Lưu &amp; Đồng bộ</span>
                </button>
              </div>
            </div>

            <div class="expk-tb-row2">
              <div class="expk-shared-fields">
                <div class="expk-mini-fld" title="Mã dùng chung cho Sales Contract, Invoice, Packing List & Detail PL">
                  <label>Mã HĐ / INV / PL</label>
                  <input type="text" id="expkTopContractNo" class="js-pack-field" data-field="contractNo" value="${esc(pack.contractNo || '')}" style="width:158px;" ${dis}>
                </div>
                <div class="expk-mini-fld">
                  <label>Ngày CT</label>
                  <input type="date" id="expkTopDocDate" class="js-pack-date" data-field="documentDate" value="${esc(fmtDateIsoInput(pack.documentDate))}" ${dis}>
                </div>
                <div class="expk-mini-fld">
                  <label>Cont</label>
                  <input type="text" class="js-pack-field" data-field="containerNo" value="${esc(pack.containerNo || '')}" style="width:112px;" ${dis}>
                </div>
                <div class="expk-mini-fld">
                  <label>Seal</label>
                  <input type="text" class="js-pack-field" data-field="sealNo" value="${esc(pack.sealNo || '')}" style="width:104px;" ${dis}>
                </div>
              </div>

              <div class="expk-kpi-strip">
                <span class="expk-kpi-pill">Lô: <strong>${(pack.lots || []).length}</strong></span>
                <span class="expk-kpi-pill">Số kiện: <strong id="expkKpiCartons">${Number(pack.totalCartons || 0).toLocaleString('en-US')} thùng</strong></span>
                <span class="expk-kpi-pill">NW: <strong id="expkKpiNw">${fmtNum(pack.totalNetWeight, 2)} kg</strong></span>
                <span class="expk-kpi-pill">GW: <strong id="expkKpiGw">${fmtNum(pack.totalGrossWeight, 2)} kg</strong></span>
                <span class="expk-kpi-pill is-amt">Trị giá: <strong id="expkKpiAmt">$${fmtNum(pack.totalAmount, 2)}</strong></span>
              </div>
            </div>
          </header>

          <!-- INTEGRATED UNDERLINE DOCUMENT TABS -->
          <div class="expk-tabs-bar">
            <div class="expk-tabs" role="tablist">
              ${[
                ['detail',   'table-2',            'Detail Packing List'],
                ['packing',  'package-check',      'Packing List'],
                ['invoice',  'receipt',            'Commercial Invoice'],
                ['contract', 'file-signature',     'Sales Contract'],
                ['taiwan',   'languages',          '首頁 (Đài Loan)'],
                ['delivery', 'truck',              'Phiếu Xuất Kho'],
                ['input',    'sliders-horizontal', 'Thông số & Bên A/B']
              ].map(([key, ic, lbl]) => `
                <button type="button" class="expk-tab ${state.activeTab === key ? 'active' : ''}" data-expk-tab="${key}">
                  <i data-lucide="${ic}"></i>
                  <span>${lbl}</span>
                </button>
              `).join('')}
            </div>
            <span class="expk-tab-hint">
              <i data-lucide="link-2" style="width:13px;height:13px;color:#2563eb;"></i>
              <span>Liên kết trực tiếp 6 chứng từ</span>
            </span>
          </div>
        </section>

        <!-- ACTIVE SHEET WORKSPACE -->
        <div id="expkSheetBody" style="display:flex; flex-direction:column; gap:14px;">
          ${renderActiveSheetContent(seller)}
        </div>
      </div>
    `;

    refreshIcons();
    bindAllEvents();
  };

  const bindAllEvents = () => {
    // Topbar navigation & actions
    document.getElementById('expkBtnBack')?.addEventListener('click', () => {
      window.appNavigateTo?.('shipment-detail', shipmentId);
    });

    document.getElementById('expkBtnSave')?.addEventListener('click', () => savePackToDb(false));
    document.getElementById('expkBtnDownloadXlsm')?.addEventListener('click', async () => {
      if (state.dirty && !state.isCompleted) {
        const savedOk = await savePackToDb(false);
        if (!savedOk) return;
      }
      await downloadExportPackXlsm(shipmentId, pack.contractNo || pack.shipmentCode);
    });

    const fileInput = document.getElementById('expkHiddenFileInput');
    document.getElementById('expkBtnUploadExcel')?.addEventListener('click', () => fileInput?.click());
    fileInput?.addEventListener('change', async (e) => {
      const f = e.target.files?.[0];
      if (!f) return;
      e.target.value = '';
      try {
        const updated = await uploadExportPackExcelFile(shipmentId, f);
        if (updated) {
          pack = recomputePack(updated);
          state.dirty = false;
          render();
        }
      } catch (err) {
        showToast(`Lỗi nạp tệp Excel: ${err?.message || ''}`, 'error');
      }
    });

    document.getElementById('expkBtnHistory')?.addEventListener('click', () => openHistoryModal());
    document.getElementById('expkBtnPrint')?.addEventListener('click', () => {
      if (state.activeTab === 'detail' || state.activeTab === 'input') {
        showToast('Hãy chuyển sang tab Packing List, Commercial Invoice, Sales Contract, 首頁 hoặc Phiếu Xuất Kho để in chuẩn A4!', 'info');
        return;
      }
      window.print();
    });

    // Switch Sheet Tabs
    container.querySelectorAll('[data-expk-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        state.activeTab = btn.getAttribute('data-expk-tab');
        render();
      });
    });

    // Shared pack text fields (ContractNo, Ports, Term, Articles, Party B...) — synced across header & active doc!
    container.querySelectorAll('.js-pack-field').forEach(el => {
      el.addEventListener('input', (e) => {
        const field = el.getAttribute('data-field');
        pack[field] = e.target.value;
        markDirty();
        // Keep duplicate ContractNo inputs in topbar and paper doc visually in sync
        if (field === 'contractNo') {
          container.querySelectorAll('.js-pack-field[data-field="contractNo"]').forEach(other => {
            if (other !== el) other.value = e.target.value;
          });
        }
      });
    });

    container.querySelectorAll('.js-pack-date').forEach(el => {
      el.addEventListener('change', (e) => {
        const field = el.getAttribute('data-field');
        pack[field] = e.target.value ? `${e.target.value}T00:00:00Z` : null;
        markDirty();
        if (state.activeTab !== 'detail' && state.activeTab !== 'input') render();
      });
    });

    container.querySelectorAll('.js-pack-bool').forEach(el => {
      el.addEventListener('change', (e) => {
        const field = el.getAttribute('data-field');
        pack[field] = Boolean(e.target.checked);
        markDirty();
      });
    });

    // Company Profile (Party A) selector
    document.getElementById('expkSelectCompanyProfile')?.addEventListener('change', (e) => {
      pack.companyProfileId = e.target.value || null;
      const found = companyProfiles.find(c => c.id === pack.companyProfileId);
      if (found) {
        pack.companyProfile = found;
        if (!pack.marksPrefix) pack.marksPrefix = found.defaultMarksPrefix || 'H.L';
      }
      markDirty();
    });

    document.getElementById('expkBtnManageCompany')?.addEventListener('click', () => {
      window.appNavigateTo?.('company-profile');
    });

    document.getElementById('expkBtnSyncBuyer')?.addEventListener('click', async () => {
      try {
        const res = await api.post(`/api/export-packs/${shipmentId}/sync-buyer`, {});
        pack = recomputePack(res?.data || pack);
        showToast(res?.message || 'Đã đồng bộ thông tin Bên B từ Khách hàng!', 'success');
        render();
      } catch (err) {
        showToast(`Lỗi đồng bộ Bên B: ${err?.message || ''}`, 'error');
      }
    });

    document.getElementById('expkBtnSaveTermsToCustomer')?.addEventListener('click', () => {
      savePackToDb(true);
    });

    // Lot-level fields (GoodsName, ItemCode, ChineseName, UnitPrice, ColorBelt, ColorCone, WeightPerCone)
    container.querySelectorAll('.js-lot-field').forEach(el => {
      el.addEventListener('input', (e) => {
        const lIdx = Number(el.getAttribute('data-lot-idx'));
        const field = el.getAttribute('data-field');
        const lot = pack.lots[lIdx];
        if (!lot) return;
        if (field === 'unitPrice') return; // Locked to official Sale Price (Giá Bán Ra)
        if (field === 'weightPerCone') {
          lot[field] = Number(e.target.value || 0);
        } else {
          lot[field] = e.target.value;
        }
        markDirty();
        updateLiveTotalsDom(lIdx);
      });
    });

    // Detail Packing List Toolbar actions
    document.getElementById('expkBtnAddLot')?.addEventListener('click', openAddLotModal);
    document.getElementById('expkBtnSyncItems')?.addEventListener('click', async () => {
      try {
        const res = await api.post(`/api/export-packs/${shipmentId}/sync-items-from-shipment`, {});
        pack = recomputePack(res?.data || pack);
        showToast(res?.message || 'Đã đồng bộ sản phẩm từ lô hàng!', 'success');
        render();
      } catch (err) {
        showToast(`Lỗi kéo hàng: ${err?.message || ''}`, 'error');
      }
    });

    document.getElementById('expkBtnToggleAll')?.addEventListener('click', () => {
      const lots = pack.lots || [];
      if (state.collapsedLots.size >= lots.length) {
        state.collapsedLots.clear();
      } else {
        lots.forEach((_, i) => state.collapsedLots.add(i));
      }
      render();
    });

    document.getElementById('expkBtnAutoGross')?.addEventListener('click', () => {
      const tare = Number(document.getElementById('expkTareDiff')?.value || 0);
      let filled = 0;
      (pack.lots || []).forEach(lot => {
        (lot.cartons || []).forEach(c => {
          if (Number(c.netWeight || 0) > 0 && !Number(c.grossWeight || 0)) {
            c.grossWeight = Number((Number(c.netWeight) + tare).toFixed(2));
            filled++;
          }
        });
      });
      if (filled > 0) {
        recomputePack(pack);
        state.dirty = true;
        render();
        showToast(`Đã tự tính Gross Weight (+${tare} kg vỏ) cho ${filled} thùng!`, 'success');
      } else {
        showToast('Không có thùng nào có Net Weight mà đang trống Gross Weight.', 'info');
      }
    });

    // Jump directly to a specific Carton No. (e.g. #275)
    const doJumpCarton = () => {
      const targetNo = parseInt(document.getElementById('expkJumpCartonInput')?.value || '', 10);
      if (!targetNo || targetNo <= 0) return;
      const foundLotIdx = (pack.lots || []).findIndex(l => (l.cartons || []).some(c => Number(c.cartonNo) === targetNo));
      if (foundLotIdx < 0) {
        showToast(`Không tìm thấy thùng số #${targetNo} trong bộ chứng từ.`, 'warning');
        return;
      }
      if (state.collapsedLots.has(foundLotIdx)) {
        state.collapsedLots.delete(foundLotIdx);
        render();
      }
      requestAnimationFrame(() => {
        const row = container.querySelector(`tr[data-carton-no="${targetNo}"]`);
        if (row) {
          row.scrollIntoView({ behavior: 'smooth', block: 'center' });
          row.classList.add('is-highlight');
          const nwIn = row.querySelector('input[data-field="netWeight"]');
          nwIn?.focus();
          nwIn?.select?.();
          setTimeout(() => row.classList.remove('is-highlight'), 2600);
        }
      });
    };
    document.getElementById('expkBtnJumpCarton')?.addEventListener('click', doJumpCarton);
    document.getElementById('expkJumpCartonInput')?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); doJumpCarton(); }
    });

    // Lot collapse toggle
    container.querySelectorAll('.js-toggle-lot').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-lot-idx'));
        if (state.collapsedLots.has(idx)) state.collapsedLots.delete(idx);
        else state.collapsedLots.add(idx);
        render();
      });
    });

    // Append +N cartons at the very end of the entire shipment (e.g., 425 -> add 10 -> 426..435)
    container.querySelectorAll('.js-append-ctns-end').forEach(btn => {
      btn.addEventListener('click', () => {
        const lIdx = Number(btn.getAttribute('data-lot-idx'));
        const cntInput = container.querySelector(`.js-add-ctns-count[data-lot-idx="${lIdx}"]`);
        const addCount = Math.max(1, Math.min(500, parseInt(cntInput?.value || '10', 10)));
        const lot = pack.lots[lIdx];
        if (!lot) return;

        recomputePack(pack);
        let nextNo = pack.maxCartonNo || 0;
        const firstAdded = nextNo + 1;
        for (let i = 0; i < addCount; i++) {
          nextNo++;
          lot.cartons.push({
            cartonNo: nextNo,
            sortOrder: lot.cartons.length + 1,
            netWeight: 0,
            grossWeight: 0,
            colorBelt: lot.colorBelt || '',
            colorCone: lot.colorCone || '',
            weightPerCone: Number(lot.weightPerCone || 0)
          });
        }
        state.collapsedLots.delete(lIdx);
        recomputePack(pack);
        state.dirty = true;
        render();
        showToast(`Đã bổ sung +${addCount} thùng (#${firstAdded}–#${nextNo}) vào Lô ${lIdx + 1} (tổng ${lot.cartonCount} thùng). Bấm "Lưu & Đồng bộ Lô hàng" để cập nhật số kiện vào mục Hàng hóa!`, 'success');
        requestAnimationFrame(() => {
          const row = container.querySelector(`tr[data-carton-no="${firstAdded}"]`);
          row?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          row?.querySelector('input[data-field="netWeight"]')?.focus();
        });
      });
    });

    // Append +N cartons & renumber sequentially across all lots (1..Total)
    container.querySelectorAll('.js-append-ctns-renum').forEach(btn => {
      btn.addEventListener('click', () => {
        const lIdx = Number(btn.getAttribute('data-lot-idx'));
        const cntInput = container.querySelector(`.js-add-ctns-count[data-lot-idx="${lIdx}"]`);
        const addCount = Math.max(1, Math.min(500, parseInt(cntInput?.value || '10', 10)));
        const lot = pack.lots[lIdx];
        if (!lot) return;

        for (let i = 0; i < addCount; i++) {
          lot.cartons.push({
            cartonNo: 0,
            sortOrder: lot.cartons.length + 1,
            netWeight: 0,
            grossWeight: 0,
            colorBelt: lot.colorBelt || '',
            colorCone: lot.colorCone || '',
            weightPerCone: Number(lot.weightPerCone || 0)
          });
        }
        let seq = 0;
        (pack.lots || []).forEach(l => {
          (l.cartons || []).forEach(c => {
            c.cartonNo = ++seq;
          });
        });
        state.collapsedLots.delete(lIdx);
        recomputePack(pack);
        state.dirty = true;
        render();
        showToast(`Đã thêm +${addCount} thùng vào Lô ${lIdx + 1} và đánh lại số thứ tự thùng liên tục 1–${seq}!`, 'success');
      });
    });

    // Apply lot Color Belt / Color Cone / Weight per Cone down to all cartons in lot
    container.querySelectorAll('.js-apply-lot-attrs').forEach(btn => {
      btn.addEventListener('click', () => {
        const lIdx = Number(btn.getAttribute('data-lot-idx'));
        const lot = pack.lots[lIdx];
        if (!lot) return;
        (lot.cartons || []).forEach(c => {
          c.colorBelt = lot.colorBelt || '';
          c.colorCone = lot.colorCone || '';
          c.weightPerCone = Number(lot.weightPerCone || 0);
        });
        state.dirty = true;
        render();
        showToast(`Đã áp dụng màu đai / màu ống / trọng lượng ống cho toàn bộ ${lot.cartons.length} thùng của Lô ${lIdx + 1}!`, 'info');
      });
    });

    // Delete lot
    container.querySelectorAll('.js-delete-lot').forEach(btn => {
      btn.addEventListener('click', async () => {
        const lIdx = Number(btn.getAttribute('data-lot-idx'));
        const lot = pack.lots[lIdx];
        if (!lot) return;
        const ok = await showConfirm({
          title: `Xóa Lô ${lIdx + 1}`,
          message: `Xóa mặt hàng "${lot.goodsName}" cùng ${lot.cartonCount} thùng khỏi bộ chứng từ?`,
          type: 'danger',
          confirmText: 'Xóa lô'
        });
        if (!ok) return;
        pack.lots.splice(lIdx, 1);
        state.collapsedLots.clear();
        recomputePack(pack);
        state.dirty = true;
        render();
      });
    });

    // Delete single carton row
    container.querySelectorAll('.js-del-ctn').forEach(btn => {
      btn.addEventListener('click', () => {
        const lIdx = Number(btn.getAttribute('data-lot-idx'));
        const cIdx = Number(btn.getAttribute('data-ctn-idx'));
        const lot = pack.lots[lIdx];
        if (!lot || !lot.cartons[cIdx]) return;
        lot.cartons.splice(cIdx, 1);
        recomputePack(pack);
        state.dirty = true;
        render();
      });
    });

    // Per-carton cell edits + Excel Keyboard Navigation (Enter / Up / Down) + Multi-row Clipboard Paste (Ctrl+V)!
    container.querySelectorAll('.js-ctn-in').forEach(input => {
      input.addEventListener('input', (e) => {
        const lIdx = Number(input.getAttribute('data-lot-idx'));
        const cIdx = Number(input.getAttribute('data-ctn-idx'));
        const field = input.getAttribute('data-field');
        const ct = pack.lots[lIdx]?.cartons?.[cIdx];
        if (!ct) return;

        if (field === 'cartonNo') {
          ct.cartonNo = Math.max(1, parseInt(e.target.value || '1', 10));
        } else if (field === 'netWeight' || field === 'grossWeight' || field === 'weightPerCone') {
          const val = Number(e.target.value || 0);
          ct[field] = Number.isFinite(val) ? val : 0;
          if (field === 'netWeight' || field === 'grossWeight') {
            input.classList.toggle('is-empty-weight', !ct[field]);
          }
        } else {
          ct[field] = e.target.value;
        }
        markDirty();
        updateLiveTotalsDom(lIdx);
      });

      // Excel-like Enter / ArrowUp / ArrowDown row jumping
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          const lIdx = Number(input.getAttribute('data-lot-idx'));
          const cIdx = Number(input.getAttribute('data-ctn-idx'));
          const field = input.getAttribute('data-field');
          const nextIdx = e.key === 'ArrowUp' ? cIdx - 1 : cIdx + 1;
          const nextEl = container.querySelector(`.js-ctn-in[data-lot-idx="${lIdx}"][data-ctn-idx="${nextIdx}"][data-field="${field}"]`);
          if (nextEl) {
            e.preventDefault();
            nextEl.focus();
            nextEl.select?.();
          }
        }
      });

      // Multi-row / Multi-column Paste directly from Excel into Net Weight / Gross Weight!
      input.addEventListener('paste', (e) => {
        const field = input.getAttribute('data-field');
        if (field !== 'netWeight' && field !== 'grossWeight') return;
        const text = (e.clipboardData || window.clipboardData)?.getData('text') || '';
        const lines = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter(l => l.trim() !== '');
        if (lines.length <= 1 && !lines[0]?.includes('\t')) return; // normal single cell paste

        e.preventDefault();
        const lIdx = Number(input.getAttribute('data-lot-idx'));
        const startCIdx = Number(input.getAttribute('data-ctn-idx'));
        const lot = pack.lots[lIdx];
        if (!lot) return;

        const parseFlexNum = (s) => {
          const cleaned = String(s || '').trim().replace(/,/g, '.');
          const n = Number(cleaned);
          return Number.isFinite(n) ? n : 0;
        };

        let pastedCount = 0;
        lines.forEach((line, offset) => {
          const targetIdx = startCIdx + offset;
          if (targetIdx >= lot.cartons.length) return;
          const cols = line.split('\t');
          if (field === 'netWeight') {
            lot.cartons[targetIdx].netWeight = parseFlexNum(cols[0]);
            if (cols.length >= 2 && cols[1].trim() !== '') {
              lot.cartons[targetIdx].grossWeight = parseFlexNum(cols[1]);
            }
          } else {
            lot.cartons[targetIdx].grossWeight = parseFlexNum(cols[0]);
          }
          pastedCount++;
        });

        if (pastedCount > 0) {
          recomputePack(pack);
          state.dirty = true;
          render();
          showToast(`Đã dán nhanh dữ liệu cân cho ${pastedCount} thùng từ Excel!`, 'success');
        }
      });
    });
  };

  try {
    await loadAll();
    render();
  } catch (err) {
    container.innerHTML = `
      <div class="expk-page">
        <div class="cmp-card" style="padding:36px; text-align:center;">
          <h3 style="margin:0 0 8px;">Không thể tải Bộ Chứng Từ Xuất Khẩu</h3>
          <p style="color:var(--text-muted); margin:0 0 16px;">${esc(err?.message || 'Lỗi kết nối máy chủ')}</p>
          <button type="button" class="expk-btn is-primary" id="expkErrBack">Quay lại hồ sơ lô hàng</button>
        </div>
      </div>
    `;
    document.getElementById('expkErrBack')?.addEventListener('click', () => window.appNavigateTo?.('shipment-detail', shipmentId));
  }
}
