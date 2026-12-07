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
import { attachExcelGridEngine } from './exportPackExcelGrid.js';
import {
  esc,
  renderSingleCartonRowHtml,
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
  let customerSpecs = []; // Remembered { itemCode, productId, goodsName, chineseName, colorBelt, colorCone, weightPerCone, sourceContractNo }
  let excelGridCleanup = null;
  const undoStack = [];
  const redoStack = [];

  const SPEC_CACHE_KEY = 'xnk_expk_customer_specs_v1';
  const getCustomerKey = () => {
    const cid = String(pack?.customerId || '').trim().toLowerCase();
    const bname = String(pack?.buyerCompanyName || '').trim().toLowerCase();
    return cid || bname || 'default';
  };
  const readLocalSpecs = () => {
    try {
      const raw = localStorage.getItem(SPEC_CACHE_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return (parsed && typeof parsed === 'object') ? parsed : {};
    } catch { return {}; }
  };
  const rememberLocalSpec = ({ itemCode, productId, goodsName, chineseName, colorBelt, colorCone, weightPerCone }) => {
    const cn = String(chineseName || '').trim();
    const belt = String(colorBelt || '').trim();
    const cone = String(colorCone || '').trim();
    const wCone = Number(weightPerCone || 0);
    if (!cn && !belt && !cone && wCone <= 0) return;
    const cKey = getCustomerKey();
    const skuKey = String(itemCode || '').trim().toUpperCase();
    const nameKey = String(goodsName || '').trim().toUpperCase();
    const pKey = skuKey || nameKey || String(productId || '').trim().toLowerCase();
    if (!pKey) return;
    try {
      const all = readLocalSpecs();
      if (!all[cKey]) all[cKey] = {};
      const prev = all[cKey][pKey] || {};
      all[cKey][pKey] = {
        itemCode: itemCode || prev.itemCode || '',
        productId: productId || prev.productId || null,
        goodsName: goodsName || prev.goodsName || '',
        chineseName: cn || prev.chineseName || '',
        colorBelt: belt || prev.colorBelt || '',
        colorCone: cone || prev.colorCone || '',
        weightPerCone: wCone > 0 ? wCone : (prev.weightPerCone || 0),
        sourceContractNo: pack?.contractNo || pack?.shipmentCode || prev.sourceContractNo || 'Lô trước',
        updatedAt: new Date().toISOString()
      };
      localStorage.setItem(SPEC_CACHE_KEY, JSON.stringify(all));
    } catch { /* ignore quota */ }
  };
  const findSpecSuggestion = (target) => {
    if (!target) return null;
    const sku = String(target.itemCode || target.outputSku || '').trim().toLowerCase();
    const pid = String(target.productId || '').trim().toLowerCase();
    const gname = String(target.goodsName || target.outputProductName || '').trim().toLowerCase();

    // 1. Check PostgreSQL history for this customer first
    const dbMatch = (customerSpecs || []).find(s =>
      (sku && s.itemCode && s.itemCode.trim().toLowerCase() === sku) ||
      (pid && s.productId && String(s.productId).toLowerCase() === pid) ||
      (gname && s.goodsName && s.goodsName.trim().toLowerCase() === gname)
    );
    if (dbMatch) return dbMatch;

    // 2. Fallback to browser draft memory for this customer
    const allLocal = readLocalSpecs();
    const bucket = allLocal[getCustomerKey()] || {};
    const entries = Object.values(bucket);
    const localMatch = entries.find(s =>
      (sku && s.itemCode && s.itemCode.trim().toLowerCase() === sku) ||
      (pid && s.productId && String(s.productId).toLowerCase() === pid) ||
      (gname && s.goodsName && s.goodsName.trim().toLowerCase() === gname)
    );
    return localMatch || null;
  };

  const pushUndo = () => {
    try {
      const snap = JSON.stringify(pack.lots || []);
      if (undoStack.length > 0 && undoStack[undoStack.length - 1] === snap) return;
      undoStack.push(snap);
      if (undoStack.length > 40) undoStack.shift();
      redoStack.length = 0; // New edit clears redo history (standard Excel Undo/Redo)
    } catch { /* ignore */ }
  };
  const performUndo = () => {
    if (state.isCompleted || undoStack.length === 0) return false;
    try {
      const currentSnap = JSON.stringify(pack.lots || []);
      redoStack.push(currentSnap);
      if (redoStack.length > 40) redoStack.shift();
      const prev = JSON.parse(undoStack.pop());
      pack.lots = prev;
      recomputePack(pack);
      state.dirty = true;
      renderSheetOnly();
      showToast('Đã hoàn tác (Ctrl+Z)', 'info');
      return true;
    } catch { return false; }
  };
  const performRedo = () => {
    if (state.isCompleted || redoStack.length === 0) return false;
    try {
      const currentSnap = JSON.stringify(pack.lots || []);
      undoStack.push(currentSnap);
      if (undoStack.length > 40) undoStack.shift();
      const next = JSON.parse(redoStack.pop());
      pack.lots = next;
      recomputePack(pack);
      state.dirty = true;
      renderSheetOnly();
      showToast('Đã làm lại (Ctrl+Y)', 'info');
      return true;
    } catch { return false; }
  };

  const state = {
    activeTab: 'detail', // 'detail' | 'packing' | 'invoice' | 'contract' | 'taiwan' | 'delivery' | 'input'
    dirty: false,
    isCompleted: false,
    collapsedLots: new Set(),
    dismissedLotSug: new Set()
  };

  const loadCustomerSpecs = async () => {
    if (!pack?.customerId && !pack?.buyerCompanyName) {
      customerSpecs = [];
      return;
    }
    const qs = new URLSearchParams();
    if (pack.customerId) qs.set('customerId', pack.customerId);
    if (pack.buyerCompanyName) qs.set('buyerName', pack.buyerCompanyName);
    if (shipmentId) qs.set('excludeShipmentId', shipmentId);
    const res = await api.get(`/api/export-packs/customer-specs?${qs.toString()}`).catch(() => ({ data: [] }));
    customerSpecs = res?.data || [];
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
    await loadCustomerSpecs();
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

    // Keep all "+ Thêm thùng (#N+)" labels live
    const nextNo = (pack.maxCartonNo || 0) + 1;
    container.querySelectorAll('[data-lot-next-lbl]').forEach(lbl => {
      lbl.textContent = `Thêm thùng (#${nextNo}+)`;
    });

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
    const origSaveHtml = saveBtn?.innerHTML;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.innerHTML = `<i data-lucide="loader-2" class="spin"></i><span>Đang lưu...</span>`;
    }
    try {
      const payload = buildSavePayload(saveTermsToCustomer);
      if (!payload.contractNo) {
        showToast('Vui lòng nhập Mã hợp đồng / Invoice No.', 'warning');
        return false;
      }
      const res = await api.put(`/api/export-packs/${shipmentId}`, payload);
      // Merge server response quietly in memory WITHOUT rebuilding DOM (zero scroll jump / zero flicker!)
      if (res?.data) {
        const srv = recomputePack(res.data);
        pack.id = srv.id;
        pack.updatedAt = srv.updatedAt;
        pack.uploadHistories = srv.uploadHistories || pack.uploadHistories;
        pack.portOfDestination = srv.portOfDestination ?? pack.portOfDestination;
        pack.portOfLoading = srv.portOfLoading ?? pack.portOfLoading;
        if (Array.isArray(srv.lots) && srv.lots.length === (pack.lots || []).length) {
          srv.lots.forEach((sLot, idx) => {
            pack.lots[idx].id = sLot.id;
            pack.lots[idx].shipmentItemId = sLot.shipmentItemId;
            pack.lots[idx].productId = sLot.productId;
            pack.lots[idx].unitPrice = sLot.unitPrice;
          });
        }
      }
      (pack.lots || []).forEach(l => rememberLocalSpec(l));
      state.dirty = false;

      // Update status badge & totals cleanly in-place!
      const badge = document.getElementById('expkDirtyBadge');
      if (badge) {
        badge.className = 'expk-dirty-badge is-clean';
        badge.textContent = '✓ Đã đồng bộ';
      }
      updateLiveTotalsDom();
      loadCustomerSpecs().catch(() => {});

      showToast(
        saveTermsToCustomer
          ? 'Đã lưu bộ chứng từ, đồng bộ lô hàng và cập nhật điều khoản mặc định cho khách hàng!'
          : (res?.message || 'Đã lưu bộ chứng từ và đồng bộ số lượng / số kiện về lô hàng!'),
        'success'
      );

      if (saveBtn) {
        saveBtn.innerHTML = `<i data-lucide="check"></i><span>Đã lưu</span>`;
        refreshIcons();
        setTimeout(() => {
          const curBtn = document.getElementById('expkBtnSave');
          if (curBtn && origSaveHtml) {
            curBtn.innerHTML = origSaveHtml;
            refreshIcons();
          }
        }, 1400);
      }
      return true;
    } catch (err) {
      showToast(`Lỗi lưu dữ liệu: ${err?.message || ''}`, 'error');
      if (saveBtn && origSaveHtml) {
        saveBtn.innerHTML = origSaveHtml;
        refreshIcons();
      }
      return false;
    } finally {
      if (saveBtn) saveBtn.disabled = false;
    }
  };

  const openAddLotModal = () => {
    // STRICTLY filter Sale Prices belonging ONLY to the current Export Customer!
    const normBuyer = String(pack.buyerCompanyName || '').trim().toLowerCase();
    const customerSales = salePrices.filter(sp => {
      if (sp.isActive === false) return false;
      if (pack.customerId && sp.customerId && String(sp.customerId).toLowerCase() === String(pack.customerId).toLowerCase()) return true;
      if (normBuyer && sp.customerName && String(sp.customerName).trim().toLowerCase() === normBuyer) return true;
      return false;
    });

    const buyerDisplay = pack.buyerCompanyName || 'Khách hàng đang xuất';

    const buildPickerRows = (keyword = '') => {
      const q = String(keyword || '').trim().toLowerCase();
      if (customerSales.length === 0) {
        return `
          <div class="expk-picker-empty">
            Chưa có sản phẩm nào trong <strong>Bảng Giá Bán Ra</strong> cho khách hàng <strong>${esc(buyerDisplay)}</strong>.<br>
            Vui lòng khai báo tại <strong>Hàng hóa → Giá Bán Ra</strong> trước khi thêm dòng hàng.
          </div>
        `;
      }
      const list = customerSales
        .map((sp, origIdx) => ({ sp, origIdx }))
        .filter(({ sp }) => {
          if (!q) return true;
          const hay = [sp.outputSku, sp.outputProductName, sp.inputProductSku, sp.destinationCountry, sp.notes].filter(Boolean).join(' ').toLowerCase();
          return hay.includes(q);
        });

      if (list.length === 0) {
        return `<div class="expk-picker-empty">Không tìm thấy sản phẩm khớp với "<strong>${esc(keyword)}</strong>" trong Giá Bán Ra của ${esc(buyerDisplay)}.</div>`;
      }

      return list.map(({ sp, origIdx }) => {
        const matchedProd = catalogProducts.find(p =>
          (sp.outputSku && p.sku && p.sku.toUpperCase() === sp.outputSku.toUpperCase()) ||
          (sp.inputProductSku && p.sku && p.sku.toUpperCase() === sp.inputProductSku.toUpperCase())
        );
        const sug = findSpecSuggestion({
          itemCode: sp.outputSku,
          productId: matchedProd?.id,
          goodsName: sp.outputProductName || sp.outputSku
        });
        const currLbl = String(sp.currency || 'USD').toUpperCase() === 'VND'
          ? `${Number(sp.unitPrice || 0).toLocaleString('vi-VN')} ₫`
          : `$${Number(sp.unitPrice || 0).toFixed(2)}`;
        return `
          <div class="expk-picker-opt" data-sale-idx="${origIdx}">
            <div class="expk-picker-opt-main">
              <div class="expk-picker-opt-top">
                <span class="expk-picker-sku">${esc(sp.outputSku || '—')}</span>
                <span class="expk-picker-name">${esc(sp.outputProductName || sp.outputSku || '—')}</span>
              </div>
              <div class="expk-picker-opt-sub">
                ${sp.inputProductSku ? `Đầu vào: ${esc(sp.inputProductSku)}` : ''}
                ${sug ? `<span class="expk-picker-sug-pill">★ Đã lưu sẵn 品名 / Belt / Cone</span>` : ''}
              </div>
            </div>
            <div class="expk-picker-price">${currLbl}/kg</div>
          </div>
        `;
      }).join('');
    };

    const bodyHtml = `
      <div style="display:flex; flex-direction:column; gap:12px;">
        <div class="cmp-field">
          <label class="cmp-label is-req">Chọn sản phẩm trong Bảng Giá Bán Ra của: <strong>${esc(buyerDisplay)}</strong></label>
          <div class="expk-picker-wrap">
            <div class="expk-picker-search-box">
              <i data-lucide="search" style="width:14px;height:14px;color:#64748b;flex-shrink:0;"></i>
              <input type="text" id="expkLotPickerSearch" placeholder="Tìm theo Mã hàng (SKU) hoặc Tên hàng hóa..." autocomplete="off">
              <span class="expk-picker-count" id="expkLotPickerCount">${customerSales.length} SP</span>
            </div>
            <div class="expk-picker-list" id="expkLotPickerList">
              ${buildPickerRows('')}
            </div>
          </div>
        </div>

        <!-- Inline Smart Suggestion Banner (appears if this Customer + Product was exported before) -->
        <div id="expkSpecSuggestBox" style="display:none;"></div>

        <div class="cmp-grid-2">
          <div class="cmp-field">
            <label class="cmp-label is-req" style="display:inline-flex;align-items:center;gap:4px;">
              <span>Tên hàng hóa (Name of Goods)</span>
              <i data-lucide="lock" style="width:11px;height:11px;color:#94a3b8;"></i>
            </label>
            <input type="text" id="expkNewLotName" class="cmp-input" readonly tabindex="-1" placeholder="Tự động điền khi chọn sản phẩm ở trên" style="background:#f1f5f9; color:#475569; cursor:not-allowed;" title="Tham chiếu cố định từ Bảng Giá Bán Ra — không thể sửa tay">
          </div>
          <div class="cmp-field">
            <label class="cmp-label" style="display:inline-flex;align-items:center;gap:4px;">
              <span>Mã hàng (Item Code / SKU)</span>
              <i data-lucide="lock" style="width:11px;height:11px;color:#94a3b8;"></i>
            </label>
            <input type="text" id="expkNewLotCode" class="cmp-input is-mono" readonly tabindex="-1" placeholder="Tự động điền" style="background:#f1f5f9; color:#475569; cursor:not-allowed;" title="Tham chiếu cố định từ Bảng Giá Bán Ra — không thể sửa tay">
          </div>
        </div>

        <div class="cmp-grid-3">
          <div class="cmp-field">
            <label class="cmp-label">Tên tiếng Hoa (品名)</label>
            <input type="text" id="expkNewLotCn" class="cmp-input">
          </div>
          <div class="cmp-field">
            <label class="cmp-label" style="display:inline-flex;align-items:center;gap:4px;">
              <span>Đơn giá (USD/kg)</span>
              <i data-lucide="lock" style="width:11px;height:11px;color:#94a3b8;"></i>
            </label>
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
        <button type="button" class="expk-btn is-primary" id="expkAddLotConfirm" disabled>Thêm dòng hàng &amp; tạo thùng</button>
      </div>
    `;
    openModal('Thêm dòng hàng (Lot) vào Detail Packing List', bodyHtml, footerHtml, { width: '720px', staticBackdrop: true });
    refreshIcons();

    let chosenProdId = null;
    let chosenSale = null;

    const showSpecSuggestionBanner = (sug) => {
      const box = document.getElementById('expkSpecSuggestBox');
      if (!box) return;
      if (!sug) {
        box.style.display = 'none';
        box.innerHTML = '';
        return;
      }
      const tags = [
        sug.chineseName ? `品名: <strong>${esc(sug.chineseName)}</strong>` : '',
        sug.colorBelt ? `Belt: <strong>${esc(sug.colorBelt)}</strong>` : '',
        sug.colorCone ? `Cone: <strong>${esc(sug.colorCone)}</strong>` : '',
        Number(sug.weightPerCone || 0) > 0 ? `W/Cone: <strong>${sug.weightPerCone} kg</strong>` : ''
      ].filter(Boolean);
      if (tags.length === 0) {
        box.style.display = 'none';
        box.innerHTML = '';
        return;
      }
      box.style.display = 'block';
      box.innerHTML = `
        <div class="expk-spec-suggest">
          <div class="expk-spec-suggest-info">
            <div class="expk-spec-suggest-title">
              <i data-lucide="sparkles" style="width:14px;height:14px;color:#2563eb;"></i>
              <span>Đã có thông tin từng xuất cho <strong>${esc(buyerDisplay)}</strong>${sug.sourceContractNo ? ` (${esc(sug.sourceContractNo)})` : ''}</span>
            </div>
            <div class="expk-spec-suggest-vals">${tags.join(' &nbsp;·&nbsp; ')}</div>
          </div>
          <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
            <button type="button" class="expk-btn is-sm is-primary" id="expkApplySugBtn">Điền sẵn thông tin</button>
            <button type="button" class="expk-btn is-sm is-ghost" id="expkIgnoreSugBtn">Bỏ qua</button>
          </div>
        </div>
      `;
      refreshIcons();
      document.getElementById('expkApplySugBtn')?.addEventListener('click', () => {
        if (sug.chineseName) document.getElementById('expkNewLotCn').value = sug.chineseName;
        if (sug.colorBelt) document.getElementById('expkNewLotBelt').value = sug.colorBelt;
        if (sug.colorCone) document.getElementById('expkNewLotCone').value = sug.colorCone;
        if (Number(sug.weightPerCone || 0) > 0) document.getElementById('expkNewLotWCone').value = sug.weightPerCone;
        box.style.display = 'none';
        showToast('Đã tự điền sẵn Tên tiếng Hoa, Color Belt, Color Cone!', 'success');
      });
      document.getElementById('expkIgnoreSugBtn')?.addEventListener('click', () => {
        box.style.display = 'none';
      });
    };

    const selectSaleOption = (origIdx) => {
      const sp = customerSales[origIdx];
      if (!sp) return;
      chosenSale = sp;
      const matchedProd = catalogProducts.find(p =>
        (sp.outputSku && p.sku && p.sku.toUpperCase() === sp.outputSku.toUpperCase()) ||
        (sp.inputProductSku && p.sku && p.sku.toUpperCase() === sp.inputProductSku.toUpperCase())
      );
      chosenProdId = matchedProd?.id || null;
      document.getElementById('expkNewLotName').value = sp.outputProductName || sp.outputSku || '';
      document.getElementById('expkNewLotCode').value = sp.outputSku || '';
      document.getElementById('expkNewLotPrice').value = Number(sp.unitPrice || 0);
      document.getElementById('expkNewLotCn').value = '';
      document.getElementById('expkNewLotBelt').value = '';
      document.getElementById('expkNewLotCone').value = '';
      document.getElementById('expkNewLotWCone').value = 0;

      // Highlight active option
      document.querySelectorAll('#expkLotPickerList .expk-picker-opt').forEach(el => {
        el.classList.toggle('is-selected', Number(el.getAttribute('data-sale-idx')) === origIdx);
      });
      const confirmBtn = document.getElementById('expkAddLotConfirm');
      if (confirmBtn) confirmBtn.disabled = false;

      // Check remembered packing spec for (Customer + Product)!
      const sug = findSpecSuggestion({
        itemCode: sp.outputSku,
        productId: chosenProdId,
        goodsName: sp.outputProductName || sp.outputSku
      });
      showSpecSuggestionBanner(sug);
    };

    const bindPickerRows = () => {
      document.querySelectorAll('#expkLotPickerList .expk-picker-opt').forEach(el => {
        el.addEventListener('click', () => {
          selectSaleOption(Number(el.getAttribute('data-sale-idx')));
        });
      });
    };
    bindPickerRows();

    const searchInp = document.getElementById('expkLotPickerSearch');
    searchInp?.addEventListener('input', () => {
      const listEl = document.getElementById('expkLotPickerList');
      if (listEl) {
        listEl.innerHTML = buildPickerRows(searchInp.value);
        bindPickerRows();
        if (chosenSale) {
          const curIdx = customerSales.indexOf(chosenSale);
          if (curIdx >= 0) {
            listEl.querySelector(`.expk-picker-opt[data-sale-idx="${curIdx}"]`)?.classList.add('is-selected');
          }
        }
      }
    });
    setTimeout(() => searchInp?.focus(), 60);

    document.getElementById('expkAddLotCancel')?.addEventListener('click', () => closeModal());
    document.getElementById('expkAddLotConfirm')?.addEventListener('click', () => {
      if (!chosenSale) {
        showToast('Vui lòng chọn sản phẩm từ Bảng Giá Bán Ra của khách hàng này', 'warning');
        return;
      }
      const goodsName = (document.getElementById('expkNewLotName')?.value || '').trim();
      const itemCode = (document.getElementById('expkNewLotCode')?.value || '').trim();
      const ctnCount = Math.max(1, Math.min(1000, parseInt(document.getElementById('expkNewLotCtns')?.value || '1', 10)));
      if (!goodsName) {
        showToast('Vui lòng chọn sản phẩm hợp lệ', 'warning');
        return;
      }
      pushUndo();
      recomputePack(pack);
      let nextNo = pack.maxCartonNo || 0;
      const cnName = (document.getElementById('expkNewLotCn')?.value || '').trim();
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
      const newLot = {
        productId: chosenProdId,
        lotOrder: pack.lots.length + 1,
        goodsName,
        itemCode,
        chineseName: cnName,
        unitPrice: Number(document.getElementById('expkNewLotPrice')?.value || 0),
        colorBelt: belt,
        colorCone: cone,
        weightPerCone: wCone,
        cartons
      };
      pack.lots.push(newLot);
      rememberLocalSpec(newLot);
      recomputePack(pack);
      markDirty();
      closeModal();
      renderSheetOnly();
      showToast(`Đã thêm dòng hàng '${goodsName}' (${ctnCount} thùng). Nhấn "Lưu & Đồng bộ" để ghi vào CSDL!`, 'info');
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
      case 'detail':   return renderDetailPackingListTab(pack, state, findSpecSuggestion);
      case 'packing':  return renderPackingListTab(pack, seller, state);
      case 'invoice':  return renderInvoiceTab(pack, seller, state);
      case 'contract': return renderSalesContractTab(pack, seller, state);
      case 'taiwan':   return renderTaiwanSheetTab(pack, seller);
      case 'delivery': return renderDeliveryNoteTab(pack, seller, state);
      case 'input':    return renderInputConfigTab(pack, companyProfiles, state);
      default:         return renderDetailPackingListTab(pack, state, findSpecSuggestion);
    }
  };

  const render = () => {
    // Capture scroll positions so structural updates never jump the page!
    const prevWinY = window.scrollY;
    const mainEl = document.getElementById('main-content');
    const prevMainScroll = mainEl ? mainEl.scrollTop : 0;
    const prevLotScrolls = new Map();
    container.querySelectorAll('.expk-lot-block[data-lot-idx], .expk-lot-card[data-lot-idx]').forEach(sec => {
      const idx = sec.getAttribute('data-lot-idx');
      const sc = sec.querySelector('.expk-grid-scroll');
      if (idx !== null && sc) prevLotScrolls.set(idx, sc.scrollTop);
    });

    recomputePack(pack);
    const seller = getSeller();
    const histCount = (pack.uploadHistories || []).length;
    const dis = state.isCompleted ? 'disabled' : '';

    container.innerHTML = `
      <div class="expk-page">
        <!-- SLIM UNIFIED STUDIO BAR (Single Calm Header + Sheet Tabs) -->
        <section class="expk-shell-header">
          <div class="expk-tb-compact">
            <div class="expk-tb-left">
              <button type="button" class="expk-btn is-ghost is-sm" id="expkBtnBack" title="Quay lại Chi tiết lô hàng">
                <i data-lucide="arrow-left"></i>
                <span>${esc(pack.shipmentCode)}</span>
              </button>
              <span class="expk-buyer-name" title="${esc(pack.buyerCompanyName || '')}">${esc(pack.buyerCompanyName || 'Chưa gắn khách hàng')}</span>
              <span class="expk-v-sep"></span>
              <div class="expk-shared-fields">
                <div class="expk-mini-fld" title="Mã dùng chung cho Sales Contract, Invoice, Packing List & Detail PL">
                  <label>HĐ/INV</label>
                  <input type="text" id="expkTopContractNo" class="js-pack-field" data-field="contractNo" value="${esc(pack.contractNo || '')}" style="width:132px;" ${dis}>
                </div>
                <div class="expk-mini-fld">
                  <label>Ngày</label>
                  <input type="date" id="expkTopDocDate" class="js-pack-date" data-field="documentDate" value="${esc(fmtDateIsoInput(pack.documentDate))}" ${dis}>
                </div>
                <div class="expk-mini-fld">
                  <label>Cont</label>
                  <input type="text" class="js-pack-field" data-field="containerNo" value="${esc(pack.containerNo || '')}" style="width:94px;" ${dis}>
                </div>
                <div class="expk-mini-fld">
                  <label>Seal</label>
                  <input type="text" class="js-pack-field" data-field="sealNo" value="${esc(pack.sealNo || '')}" style="width:86px;" ${dis}>
                </div>
              </div>
              <span id="expkDirtyBadge" class="expk-dirty-badge ${state.dirty ? '' : 'is-clean'}">
                ${state.dirty ? '● Chưa lưu' : '✓ Đã đồng bộ'}
              </span>
            </div>

            <div class="expk-actions">
              <input type="file" id="expkHiddenFileInput" accept=".xlsm,.xlsx" style="display:none;">
              <button type="button" class="expk-btn is-sm" id="expkBtnUploadExcel" title="Upload tệp Excel (.xlsm/.xlsx)" ${dis}>
                <i data-lucide="upload"></i>
                <span>Upload</span>
              </button>
              <button type="button" class="expk-btn is-sm" id="expkBtnDownloadXlsm" title="Tải tệp Excel (.xlsm) đầy đủ công thức & 7 sheet">
                <i data-lucide="file-spreadsheet"></i>
                <span>.xlsm</span>
              </button>
              <button type="button" class="expk-btn is-sm" id="expkBtnHistory" title="Lịch sử 3 lần upload gần nhất">
                <i data-lucide="history"></i>
                <span>(${histCount}/3)</span>
              </button>
              <button type="button" class="expk-btn is-sm" id="expkBtnPrint" title="In trang chứng từ đang xem">
                <i data-lucide="printer"></i>
              </button>
              <button type="button" class="expk-btn is-sm is-primary" id="expkBtnSave" title="Lưu & Đồng bộ về Lô hàng (Ctrl+S)" ${dis}>
                <i data-lucide="save"></i>
                <span>Lưu &amp; Đồng bộ</span>
              </button>
            </div>
          </div>

          <!-- INTEGRATED SHEET TABS + COMPACT INLINE TOTALS -->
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

            <div class="expk-inline-totals">
              <strong id="expkKpiCartons">${Number(pack.totalCartons || 0).toLocaleString('en-US')} thùng</strong>
              <span>·</span>
              <span>NW <strong id="expkKpiNw">${fmtNum(pack.totalNetWeight, 2)} kg</strong></span>
              <span>·</span>
              <span>GW <strong id="expkKpiGw">${fmtNum(pack.totalGrossWeight, 2)} kg</strong></span>
              <span>·</span>
              <strong class="is-money" id="expkKpiAmt">$${fmtNum(pack.totalAmount, 2)}</strong>
            </div>
          </div>
        </section>

        <!-- ACTIVE SHEET WORKSPACE -->
        <div id="expkSheetBody">
          ${renderActiveSheetContent(seller)}
        </div>
      </div>
    `;

    refreshIcons();
    bindHeaderEvents();
    bindSheetEvents();

    // Restore scroll positions cleanly
    if (prevLotScrolls.size > 0) {
      container.querySelectorAll('.expk-lot-block[data-lot-idx]').forEach(sec => {
        const idx = sec.getAttribute('data-lot-idx');
        const sc = sec.querySelector('.expk-grid-scroll');
        if (sc && prevLotScrolls.has(idx)) sc.scrollTop = prevLotScrolls.get(idx);
      });
    }
    if (mainEl && prevMainScroll > 0) mainEl.scrollTop = prevMainScroll;
    if (prevWinY > 0) window.scrollTo(0, prevWinY);
  };

  // Smooth flicker-free sheet swap: ONLY updates #expkSheetBody (keeps header/topbar 100% untouched!)
  const renderSheetOnly = () => {
    const sheetBody = document.getElementById('expkSheetBody');
    if (!sheetBody) {
      render();
      return;
    }
    const prevLotScrolls = new Map();
    sheetBody.querySelectorAll('.expk-lot-block[data-lot-idx]').forEach(sec => {
      const idx = sec.getAttribute('data-lot-idx');
      const sc = sec.querySelector('.expk-grid-scroll');
      if (idx !== null && sc) prevLotScrolls.set(idx, sc.scrollTop);
    });

    recomputePack(pack);
    const seller = getSeller();
    sheetBody.innerHTML = renderActiveSheetContent(seller);

    // Update active tab pill & live header KPIs in-place
    container.querySelectorAll('[data-expk-tab]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-expk-tab') === state.activeTab);
    });
    const badge = document.getElementById('expkDirtyBadge');
    if (badge) {
      badge.className = `expk-dirty-badge ${state.dirty ? '' : 'is-clean'}`;
      badge.textContent = state.dirty ? '● Chưa lưu' : '✓ Đã đồng bộ';
    }
    updateLiveTotalsDom();
    if (window.lucide) {
      window.lucide.createIcons({ attrs: { 'stroke-width': 1.85 } });
    }
    bindSheetEvents();

    if (prevLotScrolls.size > 0) {
      sheetBody.querySelectorAll('.expk-lot-block[data-lot-idx]').forEach(sec => {
        const idx = sec.getAttribute('data-lot-idx');
        const sc = sec.querySelector('.expk-grid-scroll');
        if (sc && prevLotScrolls.has(idx)) sc.scrollTop = prevLotScrolls.get(idx);
      });
    }
  };

  const bindHeaderEvents = () => {
    // Topbar navigation & actions (bound ONCE per full mount -> never flashes!)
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

    // Switch Sheet Tabs (smooth in-place swap — header never flickers!)
    container.querySelectorAll('[data-expk-tab]').forEach(btn => {
      btn.addEventListener('click', () => {
        const targetTab = btn.getAttribute('data-expk-tab');
        if (targetTab === state.activeTab) return;
        state.activeTab = targetTab;
        renderSheetOnly();
      });
    });

    // Header shared fields
    const headerEl = container.querySelector('.expk-shell-header');
    headerEl?.querySelectorAll('.js-pack-field').forEach(el => {
      el.addEventListener('input', (e) => {
        const field = el.getAttribute('data-field');
        pack[field] = e.target.value;
        markDirty();
        if (field === 'contractNo') {
          container.querySelectorAll('.js-pack-field[data-field="contractNo"]').forEach(other => {
            if (other !== el) other.value = e.target.value;
          });
        }
      });
    });
    headerEl?.querySelectorAll('.js-pack-date').forEach(el => {
      el.addEventListener('change', (e) => {
        const field = el.getAttribute('data-field');
        pack[field] = e.target.value ? `${e.target.value}T00:00:00Z` : null;
        markDirty();
        if (state.activeTab !== 'detail' && state.activeTab !== 'input') renderSheetOnly();
      });
    });

    // Ctrl+S silent save + global Ctrl+Z / Ctrl+Y fallback (works even right after clicking Add/Delete row buttons!)
    if (window._expkCtrlSHandler) {
      document.removeEventListener('keydown', window._expkCtrlSHandler);
    }
    window._expkCtrlSHandler = (ev) => {
      if (!document.getElementById('expkBtnSave')) {
        document.removeEventListener('keydown', window._expkCtrlSHandler);
        return;
      }
      const ctrl = ev.ctrlKey || ev.metaKey;
      if (!ctrl) return;
      if (ev.key === 's' || ev.key === 'S') {
        ev.preventDefault();
        savePackToDb(false);
        return;
      }
      const active = document.activeElement;
      // Don't hijack Ctrl+Z/Y inside non-grid inputs (e.g. header ContractNo, modal inputs, or textareas)
      if (active && ['INPUT', 'TEXTAREA', 'SELECT'].includes(active.tagName) && !active.classList?.contains('js-ctn-in')) {
        return;
      }
      // If active is inside grid cell, exportPackExcelGrid's keydown already handles it (prevent double-fire)
      if (active && active.classList?.contains('js-ctn-in')) return;

      if (!ev.shiftKey && (ev.key === 'z' || ev.key === 'Z')) {
        if (performUndo()) ev.preventDefault();
      } else if ((ev.key === 'y' || ev.key === 'Y') || (ev.shiftKey && (ev.key === 'z' || ev.key === 'Z'))) {
        if (performRedo()) ev.preventDefault();
      }
    };
    document.addEventListener('keydown', window._expkCtrlSHandler);
    window.registerRouteCleanup?.(() => {
      if (window._expkCtrlSHandler) {
        document.removeEventListener('keydown', window._expkCtrlSHandler);
        window._expkCtrlSHandler = null;
      }
      if (typeof excelGridCleanup === 'function') {
        try { excelGridCleanup(); } catch {}
        excelGridCleanup = null;
      }
    });
  };

  const bindSheetEvents = () => {
    const sheetBody = document.getElementById('expkSheetBody');
    if (!sheetBody) return;

    // Shared pack text fields inside active sheet (Ports, Term, Articles, Party B...)
    sheetBody.querySelectorAll('.js-pack-field').forEach(el => {
      el.addEventListener('input', (e) => {
        const field = el.getAttribute('data-field');
        pack[field] = e.target.value;
        markDirty();
        if (field === 'contractNo') {
          container.querySelectorAll('.js-pack-field[data-field="contractNo"]').forEach(other => {
            if (other !== el) other.value = e.target.value;
          });
        }
      });
    });

    sheetBody.querySelectorAll('.js-pack-date').forEach(el => {
      el.addEventListener('change', (e) => {
        const field = el.getAttribute('data-field');
        pack[field] = e.target.value ? `${e.target.value}T00:00:00Z` : null;
        markDirty();
        if (state.activeTab !== 'detail' && state.activeTab !== 'input') renderSheetOnly();
      });
    });

    sheetBody.querySelectorAll('.js-pack-bool').forEach(el => {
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

    // Lot-level fields (ChineseName, ColorBelt, ColorCone, WeightPerCone — GoodsName/ItemCode/UnitPrice are locked!)
    sheetBody.querySelectorAll('.js-lot-field').forEach(el => {
      el.addEventListener('input', (e) => {
        const lIdx = Number(el.getAttribute('data-lot-idx'));
        const field = el.getAttribute('data-field');
        const lot = pack.lots[lIdx];
        if (!lot) return;
        if (field === 'unitPrice' || field === 'itemCode' || field === 'goodsName') return; // Locked to official Sale Price & Product reference
        if (field === 'weightPerCone') {
          lot[field] = Number(e.target.value || 0);
        } else {
          lot[field] = e.target.value;
        }
        // LIVE SYNC: typing Color Belt, Color Cone, or Weight/Cone on the Lot bar immediately updates ALL cartons in that lot!
        if (field === 'colorBelt' || field === 'colorCone' || field === 'weightPerCone') {
          const syncedVal = field === 'weightPerCone' ? Number(e.target.value || 0) : e.target.value;
          (lot.cartons || []).forEach((ct, cIdx) => {
            ct[field] = syncedVal;
            const cellInp = container.querySelector(`.js-ctn-in[data-lot-idx="${lIdx}"][data-ctn-idx="${cIdx}"][data-field="${field}"]`);
            if (cellInp) cellInp.value = field === 'weightPerCone' ? String(syncedVal) : String(syncedVal ?? '');
          });
        }
        if (field === 'chineseName' || field === 'colorBelt' || field === 'colorCone' || field === 'weightPerCone') {
          rememberLocalSpec(lot);
        }
        markDirty();
        updateLiveTotalsDom(lIdx);
      });
    });

    // Apply / Dismiss per-(Customer + Product) Spec Suggestion inside Lot Card
    container.querySelectorAll('.js-apply-lot-spec-suggest').forEach(btn => {
      btn.addEventListener('click', () => {
        const lIdx = Number(btn.getAttribute('data-lot-idx'));
        const lot = pack.lots[lIdx];
        if (!lot) return;
        const sug = findSpecSuggestion(lot);
        if (!sug) return;
        pushUndo();
        if (!String(lot.chineseName || '').trim() && sug.chineseName) lot.chineseName = sug.chineseName;
        if (!String(lot.colorBelt || '').trim() && sug.colorBelt) lot.colorBelt = sug.colorBelt;
        if (!String(lot.colorCone || '').trim() && sug.colorCone) lot.colorCone = sug.colorCone;
        if (!Number(lot.weightPerCone || 0) && Number(sug.weightPerCone || 0) > 0) lot.weightPerCone = Number(sug.weightPerCone);
        (lot.cartons || []).forEach(c => {
          if (!String(c.colorBelt || '').trim() && lot.colorBelt) c.colorBelt = lot.colorBelt;
          if (!String(c.colorCone || '').trim() && lot.colorCone) c.colorCone = lot.colorCone;
          if (!Number(c.weightPerCone || 0) && Number(lot.weightPerCone || 0) > 0) c.weightPerCone = Number(lot.weightPerCone);
        });
        rememberLocalSpec(lot);
        state.dismissedLotSug.add(lIdx);
        markDirty();
        renderSheetOnly();
        showToast(`Đã điền sẵn Tên tiếng Hoa, Color Belt, Color Cone vào Lô ${lIdx + 1}!`, 'success');
      });
    });
    sheetBody.querySelectorAll('.js-dismiss-lot-spec-suggest').forEach(btn => {
      btn.addEventListener('click', () => {
        const lIdx = Number(btn.getAttribute('data-lot-idx'));
        state.dismissedLotSug.add(lIdx);
        btn.closest('.expk-spec-hint-bar')?.remove();
      });
    });

    // Detail Packing List Toolbar actions
    document.getElementById('expkBtnAddLot')?.addEventListener('click', openAddLotModal);
    document.getElementById('expkBtnSyncItems')?.addEventListener('click', async () => {
      try {
        const res = await api.post(`/api/export-packs/${shipmentId}/sync-items-from-shipment`, {});
        pack = recomputePack(res?.data || pack);
        showToast(res?.message || 'Đã đồng bộ sản phẩm từ lô hàng!', 'success');
        renderSheetOnly();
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
      renderSheetOnly();
    });

    // Vỏ (kg) / Tự tính GW is temporarily locked per business rule (weights vary per carton)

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
        renderSheetOnly();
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

    // Lot collapse toggle (smooth sheet-only update)
    sheetBody.querySelectorAll('.js-toggle-lot').forEach(btn => {
      btn.addEventListener('click', () => {
        const idx = Number(btn.getAttribute('data-lot-idx'));
        if (state.collapsedLots.has(idx)) state.collapsedLots.delete(idx);
        else state.collapsedLots.add(idx);
        renderSheetOnly();
      });
    });

    // Helper: re-attach Excel grid engine cleanly without rebuilding DOM
    const reattachExcelGrid = () => {
      if (excelGridCleanup) {
        excelGridCleanup();
        excelGridCleanup = null;
      }
      if (state.activeTab === 'detail') {
        excelGridCleanup = attachExcelGridEngine(sheetBody, {
          pack,
          isReadOnly: state.isCompleted,
          pushUndo,
          performUndo,
          performRedo,
          recomputePack,
          markDirty,
          updateLiveTotalsDom,
          onFullRerender: () => renderSheetOnly(),
          showToast
        });
      }
    };

    // Append +N cartons IN-PLACE (zero page flash, zero header redraw!)
    sheetBody.querySelectorAll('.js-append-ctns-end').forEach(btn => {
      btn.addEventListener('click', () => {
        const lIdx = Number(btn.getAttribute('data-lot-idx'));
        const cntInput = sheetBody.querySelector(`.js-add-ctns-count[data-lot-idx="${lIdx}"]`);
        const addCount = Math.max(1, Math.min(500, parseInt(cntInput?.value || '10', 10)));
        const lot = pack.lots[lIdx];
        if (!lot) return;

        pushUndo();
        recomputePack(pack);
        let nextNo = pack.maxCartonNo || 0;
        const firstAdded = nextNo + 1;
        const startIdx = lot.cartons.length;
        const addedItems = [];
        for (let i = 0; i < addCount; i++) {
          nextNo++;
          const newCt = {
            cartonNo: nextNo,
            sortOrder: lot.cartons.length + 1,
            netWeight: 0,
            grossWeight: 0,
            colorBelt: lot.colorBelt || '',
            colorCone: lot.colorCone || '',
            weightPerCone: Number(lot.weightPerCone || 0)
          };
          lot.cartons.push(newCt);
          addedItems.push(newCt);
        }

        const wasCollapsed = state.collapsedLots.has(lIdx);
        state.collapsedLots.delete(lIdx);
        recomputePack(pack);
        markDirty();

        const tbody = sheetBody.querySelector(`tbody[data-lot-tbody="${lIdx}"]`);
        if (!wasCollapsed && tbody) {
          tbody.querySelector('.expk-empty-ctn-row')?.remove();
          const disAttr = state.isCompleted ? 'disabled' : '';
          const rowsHtml = addedItems.map((ct, i) => renderSingleCartonRowHtml(lot, lIdx, ct, startIdx + i, disAttr)).join('');
          tbody.insertAdjacentHTML('beforeend', rowsHtml);
          updateLiveTotalsDom(lIdx);
          reattachExcelGrid();
        } else {
          renderSheetOnly();
        }

        showToast(`Đã bổ sung +${addCount} thùng (#${firstAdded}–#${nextNo}) vào Lô ${lIdx + 1} (tổng ${lot.cartonCount} thùng).`, 'success');
        requestAnimationFrame(() => {
          const row = sheetBody.querySelector(`tr[data-carton-no="${firstAdded}"]`);
          row?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          row?.querySelector('input[data-field="netWeight"]')?.focus();
        });
      });
    });

    // Append +N cartons & renumber sequentially across all lots (1..Total)
    sheetBody.querySelectorAll('.js-append-ctns-renum').forEach(btn => {
      btn.addEventListener('click', () => {
        const lIdx = Number(btn.getAttribute('data-lot-idx'));
        const cntInput = sheetBody.querySelector(`.js-add-ctns-count[data-lot-idx="${lIdx}"]`);
        const addCount = Math.max(1, Math.min(500, parseInt(cntInput?.value || '10', 10)));
        const lot = pack.lots[lIdx];
        if (!lot) return;

        pushUndo();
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
        markDirty();
        renderSheetOnly();
        showToast(`Đã thêm +${addCount} thùng vào Lô ${lIdx + 1} và đánh lại số thứ tự thùng liên tục 1–${seq}!`, 'success');
      });
    });

    // Delete lot (sheet-only refresh)
    sheetBody.querySelectorAll('.js-delete-lot').forEach(btn => {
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
        pushUndo();
        pack.lots.splice(lIdx, 1);
        state.collapsedLots.clear();
        recomputePack(pack);
        markDirty();
        renderSheetOnly();
      });
    });

    // ZERO-FLICKER IN-PLACE Delete single carton row (assigned via onclick so tab switches never stack duplicate listeners!)
    sheetBody.onclick = (e) => {
      const delBtn = e.target.closest('.js-del-ctn');
      if (!delBtn || state.isCompleted) return;
      const tr = delBtn.closest('tr');
      const lIdx = Number(delBtn.getAttribute('data-lot-idx'));
      const cIdx = Number(delBtn.getAttribute('data-ctn-idx'));
      const lot = pack.lots[lIdx];
      if (!lot || !lot.cartons[cIdx]) return;

      pushUndo();
      lot.cartons.splice(cIdx, 1);

      const tbody = tr?.parentElement;
      tr?.remove();

      // Re-index remaining DOM rows in-place (instantaneous — ZERO redraw / ZERO flash!)
      if (tbody) {
        const remainingRows = tbody.querySelectorAll('tr[data-ctn-idx]');
        if (remainingRows.length === 0) {
          tbody.innerHTML = `<tr class="expk-empty-ctn-row"><td colspan="8" style="padding:18px; color:var(--text-muted);">Chưa có thùng hàng nào — bấm <strong>Thêm thùng</strong> ở góc trên bên phải.</td></tr>`;
        } else {
          remainingRows.forEach((rowEl, newIdx) => {
            rowEl.setAttribute('data-ctn-idx', String(newIdx));
            const numCell = rowEl.querySelector('.expk-row-idx');
            if (numCell) numCell.textContent = String(newIdx + 1);
            rowEl.querySelectorAll('td.expk-cell-td').forEach(td => td.setAttribute('data-row', String(newIdx)));
            rowEl.querySelectorAll('.js-ctn-in').forEach(inp => inp.setAttribute('data-ctn-idx', String(newIdx)));
            const rowDel = rowEl.querySelector('.js-del-ctn');
            if (rowDel) rowDel.setAttribute('data-ctn-idx', String(newIdx));
          });
        }
      }

      recomputePack(pack);
      markDirty();
      updateLiveTotalsDom(lIdx);
    };

    reattachExcelGrid();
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
