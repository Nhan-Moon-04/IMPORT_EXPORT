/**
 * IMEX N — Màn hình Thêm mới / Chỉnh sửa Lô hàng (shipmentForm.js)
 * Kiến trúc chứng từ MISA AMIS 2 cột (Master Sheet + Khối Tổng hợp Trực tiếp)
 * Bảo toàn 100% API, quy trình Draft/Clone, liên kết Bảng giá NCC/KH và tạo B/L tự động.
 */
import { api, showToast } from '../../core/api.js';
import { invalidateTradeCache } from '../shared/tradeDataStore.js';

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function normalizePartnerNameKey(name) {
  return String(name || '').trim().toLowerCase();
}

function formatMoney(val, currency = 'USD') {
  const num = Number(val || 0);
  const curr = String(currency || 'USD').toUpperCase();
  if (curr === 'VND' || curr === 'VNĐ') {
    return `${Math.round(num).toLocaleString('vi-VN')} ₫`;
  }
  return `$${num.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function refreshLucide() {
  window.lucide?.createIcons({ attrs: { 'stroke-width': 1.85 } });
}

/**
 * Render màn hình Thêm mới / Chỉnh sửa Lô hàng
 */
export async function renderShipmentForm(container, id = null) {
  // Trạng thái nội bộ cô lập cho phiên mở form (tránh rò rỉ biến toàn cục)
  let s = null;
  let currentSavedId = id || null;
  let formItems = [];
  let allProducts = [];
  let purchasePrices = [];
  let salePrices = [];
  let existingShipments = [];
  let selectedPickerCandidate = null;

  if (id) {
    try {
      const res = await api.get(`/api/shipments/${id}`);
      s = res.data;
    } catch {
      showToast('Không thể tải thông tin lô hàng', 'error');
      return;
    }
  }
  let isEdit = !!s;

  // Nạp dữ liệu danh mục song song
  const [supRes, cusRes, prodRes, purRes, saleRes, invRes, shpListRes, compRes] = await Promise.all([
    api.get('/api/suppliers?pageSize=1000').catch(() => ({ data: [] })),
    api.get('/api/customers?pageSize=1000').catch(() => ({ data: [] })),
    api.get('/api/products?pageSize=1000').catch(() => ({ data: [] })),
    api.get('/api/purchase-prices').catch(() => ({ data: [] })),
    api.get('/api/sale-prices').catch(() => ({ data: [] })),
    isEdit ? api.get(`/api/invoices?shipmentId=${id}`).catch(() => ({ data: [] })) : Promise.resolve({ data: [] }),
    api.get('/api/shipments?pageSize=200').catch(() => ({ data: [] })),
    api.get('/api/company-profiles').catch(() => ({ data: [] }))
  ]);

  const suppliers = supRes.data?.items || supRes.data || [];
  const customers = cusRes.data?.items || cusRes.data || [];
  const companyProfiles = compRes.data?.items || compRes.data || [];
  const defaultSellerProfile = companyProfiles.find(c => c.isDefault) || companyProfiles[0] || null;
  const defaultExportPol = defaultSellerProfile?.defaultPortOfLoading || 'HO CHI MINH CITY, VIETNAM';
  allProducts = prodRes.data?.items || prodRes.data || [];
  purchasePrices = purRes.data?.items || purRes.data || [];
  salePrices = saleRes.data?.items || saleRes.data || [];
  existingShipments = shpListRes.data?.items || shpListRes.data || [];

  const generateUniqueShipmentCode = () => {
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const existingCodes = new Set(existingShipments.map(x => String(x.shipmentCode || '').toUpperCase()));
    for (let attempt = 0; attempt < 50; attempt++) {
      const randNum = Math.floor(100 + Math.random() * 900);
      const candidate = `SHP-${todayStr}-${randNum}`;
      if (!existingCodes.has(candidate.toUpperCase())) return candidate;
    }
    return `SHP-${todayStr}-${Date.now().toString().slice(-4)}`;
  };

  const shipmentInvoices = (invRes?.data?.items || invRes?.data || []).filter(
    i => id && String(i.shipmentId || '').toLowerCase() === String(id).toLowerCase()
  );
  let existingBl = shipmentInvoices.find(i => i.type === 'BillOfLading') || null;
  let existingBlMeta = {};
  try {
    if (existingBl?.notes && String(existingBl.notes).trim().startsWith('{')) {
      existingBlMeta = JSON.parse(existingBl.notes);
    }
  } catch { /* ignore */ }

  const mapRawItems = (rawList) => rawList.map(i => {
    const p = allProducts.find(x => x.id === i.productId);
    let pkgs = i.packages || i.numberOfPackages;
    if (!pkgs && i.notes) {
      const m = String(i.notes).match(/(\d+)\s*kiện/i);
      if (m) pkgs = parseInt(m[1], 10);
      else if (!isNaN(parseInt(i.notes, 10))) pkgs = parseInt(i.notes, 10);
    }
    if (!pkgs && rawList.length === 1 && s?.totalPackages) {
      pkgs = s.totalPackages;
    }
    return {
      productId: i.productId,
      productCode: i.sku || i.productCode || p?.sku || '---',
      productName: i.productName || p?.name || '---',
      nameVi: p?.nameVi || '',
      sku: i.sku || p?.sku || '---',
      hsCode: i.hsCode || p?.hsCode || '5402.47.00',
      origin: i.origin || p?.countryOfOrigin || 'Taiwan',
      unit: i.unit || p?.unit || 'kg',
      quantity: Number(i.quantity || 0),
      packages: Number(pkgs || 0),
      unitPrice: Number(i.unitPrice || 0),
      currency: s?.currency || 'USD',
      netWeight: Number(i.netWeight || i.quantity || 0),
      grossWeight: Number(i.grossWeight || 0),
      notes: i.notes || ''
    };
  });

  if (isEdit && Array.isArray(s.items) && s.items.length > 0) {
    formItems = mapRawItems(s.items);
  } else if (isEdit) {
    try {
      const itemsRes = await api.get(`/api/shipments/${id}/items`);
      const fetched = itemsRes.data?.items || itemsRes.data || [];
      formItems = mapRawItems(fetched);
    } catch {
      formItems = [];
    }
  }

  // Khôi phục bản nháp (khi quay lại từ trang Thêm bảng giá) hoặc Nhân bản
  let draft = null;
  let cloneInfo = null;
  try {
    const rawDraft = sessionStorage.getItem('xnk_shipment_draft');
    if (rawDraft) {
      const parsed = JSON.parse(rawDraft);
      if ((parsed?.shipmentId || null) === (id || null)) {
        draft = parsed;
        if (Array.isArray(draft.formItems)) {
          formItems = draft.formItems;
        }
      }
      sessionStorage.removeItem('xnk_shipment_draft');
    }
  } catch { /* ignore */ }

  if (!id && !draft) {
    try {
      const rawClone = sessionStorage.getItem('xnk_shipment_clone');
      if (rawClone) {
        cloneInfo = JSON.parse(rawClone);
        sessionStorage.removeItem('xnk_shipment_clone');
        formItems = [];
        draft = {
          shipmentCode: generateUniqueShipmentCode(),
          type: cloneInfo.type || 'Import',
          currency: cloneInfo.currency || 'USD',
          supplierId: cloneInfo.supplierId || '',
          customerId: cloneInfo.customerId || '',
          contactPerson: cloneInfo.contactPerson || '',
          deliveryTerm: cloneInfo.deliveryTerm || 'CIF',
          portOfLoading: cloneInfo.portOfLoading || '',
          portOfDischarge: cloneInfo.portOfDischarge || '',
          requireCO: Boolean(cloneInfo.requireCO),
          notes: cloneInfo.notes || '',
          createdAt: new Date().toISOString().split('T')[0],
          etd: '',
          expectedDate: '',
          blNumber: '',
          formItems: []
        };
      }
    } catch { /* ignore */ }
  }

  const originTab = sessionStorage.getItem('xnk_shipment_form_origin') || '';
  const autoGenCode = s?.shipmentCode || generateUniqueShipmentCode();
  const inferredOriginType = originTab === 'shipments-export' ? 'Export' : (originTab === 'shipments-import' ? 'Import' : null);
  const lockedType = isEdit
    ? (s?.type || 'Import')
    : (draft?.lockedType || inferredOriginType || null);
  const currentType = lockedType || draft?.type || s?.type || 'Import';
  const currentCurrency = (draft?.currency || s?.currency || 'USD').toUpperCase() === 'VND' ? 'VND' : 'USD';
  const activeSupplierId = draft ? (draft.supplierId || '') : (s?.supplierId || '');
  const activeCustomerId = draft ? (draft.customerId || '') : (s?.customerId || '');
  const activeSupObj = suppliers.find(x => String(x.id).toLowerCase() === String(activeSupplierId).toLowerCase());
  const activeCusObj = customers.find(x => String(x.id).toLowerCase() === String(activeCustomerId).toLowerCase());
  const initialPartnerId = currentType === 'Import' ? activeSupplierId : activeCustomerId;
  const initialPartnerName = currentType === 'Import'
    ? (activeSupObj?.companyName || s?.supplierName || '')
    : (activeCusObj?.companyName || s?.customerName || '');

  const createdAtVal = draft?.createdAt || (s?.createdAt ? String(s.createdAt).split('T')[0] : new Date().toISOString().split('T')[0]);
  const etaVal = draft?.expectedDate || (s?.expectedDate ? String(s.expectedDate).split('T')[0] : '');
  const etdVal = draft?.etd || (s?.etd ? String(s.etd).split('T')[0] : '');
  const initialPartnerCode = (currentType === 'Import'
    ? (activeSupObj?.code || activeSupObj?.tradeName || activeSupObj?.taxCode || s?.supplierCode)
    : (activeCusObj?.code || activeCusObj?.tradeName || activeCusObj?.taxCode || s?.customerCode)) || '---';
  const initialContact = draft?.contactPerson ?? (s?.contactPerson || '');
  const initialNotes = draft?.notes ?? (s?.notes || '');
  const initialBl = draft?.blNumber ?? (existingBl?.invoiceNumber || s?.blNumber || s?.bLNumber || '');

  const getAvailablePartnerProducts = (type, partnerId = '', partnerName = '') => {
    const isImport = type === 'Import';
    const normId = String(partnerId || '').trim().toLowerCase();
    const normName = normalizePartnerNameKey(partnerName);
    const hasPartner = Boolean(normId || (normName && normName !== 'chưa chọn đối tác'));

    if (!hasPartner) {
      return { hasPartner: false, totalForPartner: 0, available: [] };
    }

    const addedProdIds = new Set(formItems.map(i => String(i.productId || '').trim().toLowerCase()).filter(Boolean));
    const addedSkus = new Set(formItems.map(i => String(i.sku || i.productCode || '').trim().toUpperCase()).filter(Boolean));
    const addedSaleIds = new Set(formItems.map(i => String(i.salePriceId || '').trim().toLowerCase()).filter(Boolean));

    if (isImport) {
      const partnerList = purchasePrices.filter(p => {
        if (normId && p.supplierId) return String(p.supplierId).trim().toLowerCase() === normId;
        return normName && normalizePartnerNameKey(p.supplierName) === normName;
      });
      const mapped = partnerList.map(p => {
        const matchedProd = allProducts.find(x => x.id === p.productId || x.sku === p.productSku);
        const priceFormatted = p.currency === 'VND'
          ? `${Number(p.unitPrice).toLocaleString('vi-VN')} ₫/kg`
          : `$${Number(p.unitPrice).toFixed(2)}/kg`;
        return {
          id: p.id,
          dataType: 'purchase',
          purchasePriceId: p.id,
          productId: p.productId,
          sku: p.productSku || '---',
          name: p.productName || '---',
          nameVi: matchedProd?.nameVi || '',
          hsCode: matchedProd?.hsCode || '---',
          origin: p.countryOfOrigin || matchedProd?.countryOfOrigin || '---',
          unit: matchedProd?.unit || 'kg',
          unitPrice: p.unitPrice,
          currency: p.currency || 'USD',
          exchangeRate: 25450,
          notes: p.notes || '',
          priceFormatted,
          subLabel: [
            p.countryOfOrigin ? `Xuất xứ: ${p.countryOfOrigin}` : '',
            matchedProd?.hsCode ? `HS: ${matchedProd.hsCode}` : '',
            p.supplierName || ''
          ].filter(Boolean).join(' · ')
        };
      });
      const available = mapped.filter(it => {
        const pid = String(it.productId || '').trim().toLowerCase();
        const skuKey = String(it.sku || '').trim().toUpperCase();
        return !addedProdIds.has(pid) && !addedSkus.has(skuKey);
      });
      return { hasPartner: true, totalForPartner: mapped.length, available };
    }

    const partnerList = salePrices.filter(sp => {
      if (normId && sp.customerId) return String(sp.customerId).trim().toLowerCase() === normId;
      return normName && normalizePartnerNameKey(sp.customerName) === normName;
    });
    const mapped = partnerList.map(sp => {
      const matchedPur = purchasePrices.find(p => p.id === sp.purchasePriceId);
      const matchedProd = allProducts.find(x => x.id === matchedPur?.productId || x.sku === sp.inputProductSku);
      const priceFormatted = sp.currency === 'VND'
        ? `${Number(sp.unitPrice).toLocaleString('vi-VN')} ₫/kg`
        : `$${Number(sp.unitPrice).toFixed(2)}/kg`;
      return {
        id: sp.id,
        dataType: 'sale',
        salePriceId: sp.id,
        purchasePriceId: sp.purchasePriceId,
        productId: matchedProd?.id || matchedPur?.productId || '',
        sku: sp.outputSku || '---',
        name: sp.outputProductName || sp.outputSku || '---',
        nameVi: matchedProd?.nameVi || '',
        hsCode: matchedProd?.hsCode || '---',
        origin: 'Việt Nam',
        unit: 'kg',
        unitPrice: sp.unitPrice,
        currency: sp.currency || 'USD',
        exchangeRate: sp.exchangeRate || 25450,
        notes: sp.notes || (sp.inputProductSku ? `Gia công từ ${sp.inputProductSku}` : ''),
        priceFormatted,
        subLabel: [
          sp.inputProductSku ? `Đầu vào: ${sp.inputProductSku}` : '',
          sp.destinationCountry ? `Thị trường: ${sp.destinationCountry}` : '',
          sp.customerName || ''
        ].filter(Boolean).join(' · ')
      };
    });
    const available = mapped.filter(it => {
      const sid = String(it.salePriceId || '').trim().toLowerCase();
      const skuKey = String(it.sku || '').trim().toUpperCase();
      return !addedSaleIds.has(sid) && !addedSkus.has(skuKey);
    });
    return { hasPartner: true, totalForPartner: mapped.length, available };
  };

  const buildPickerOptionsListHtml = (available, keyword = '', isImport = true, totalForPartner = 0, partnerName = '') => {
    const q = String(keyword || '').trim().toLowerCase();
    const filtered = q
      ? available.filter(it => [it.sku, it.name, it.nameVi, it.origin, it.subLabel, it.notes].filter(Boolean).join(' ').toLowerCase().includes(q))
      : available;

    if (totalForPartner === 0) {
      return `
        <div class="sfm-picker-empty">
          <div style="font-weight:700; margin-bottom:4px;">${isImport ? 'Nhà cung cấp' : 'Khách hàng'} <strong>${escapeHtml(partnerName || 'này')}</strong> chưa có bảng giá ${isImport ? 'mua vào' : 'bán ra'}.</div>
          <div style="margin-bottom:10px; color:var(--text-muted);">Thêm mặt hàng vào bảng giá trước để chọn nhanh vào lô.</div>
          <button type="button" class="sfm-btn sfm-btn-primary sfm-btn-sm js-jump-add-price">+ Thêm vào bảng giá ngay</button>
        </div>
      `;
    }
    if (available.length === 0) {
      return `
        <div class="sfm-picker-empty">
          <div style="font-weight:700; color:var(--amis-green); margin-bottom:4px;">Đã thêm toàn bộ ${totalForPartner}/${totalForPartner} sản phẩm của đối tác này.</div>
          <button type="button" class="sfm-btn sfm-btn-ghost sfm-btn-sm js-jump-add-price">+ Thêm sản phẩm mới cho đối tác</button>
        </div>
      `;
    }
    if (filtered.length === 0) {
      return `
        <div class="sfm-picker-empty">
          <div style="margin-bottom:8px;">Không tìm thấy mặt hàng khớp "<strong>${escapeHtml(keyword)}</strong>"</div>
          <button type="button" class="sfm-btn sfm-btn-ghost sfm-btn-sm js-jump-add-price">+ Thêm sản phẩm mới</button>
        </div>
      `;
    }

    const visible = filtered.slice(0, 100);
    const selectedId = selectedPickerCandidate?.id || '';
    return visible.map(it => `
      <div class="sfm-picker-option ${selectedId === it.id ? 'selected' : ''}" data-item-id="${escapeHtml(it.id)}" title="Nhấn để chọn hoặc nhấn đúp để thêm ngay">
        <div class="sfm-picker-opt-main">
          <div class="sfm-picker-opt-title">
            <span class="sfm-picker-sku">${escapeHtml(it.sku)}</span>
            <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${escapeHtml(it.name)}</span>
          </div>
          <div class="sfm-picker-opt-sub">${escapeHtml(it.subLabel || it.origin || '—')}</div>
        </div>
        <div class="sfm-picker-opt-price">${escapeHtml(it.priceFormatted)}</div>
      </div>
    `).join('');
  };

  const renderProductPickerHtml = (type, partnerId = '', partnerName = '') => {
    const isImport = type === 'Import';
    const { hasPartner, totalForPartner, available } = getAvailablePartnerProducts(type, partnerId, partnerName);
    const searchCue = !hasPartner
      ? (isImport ? 'Chọn Nhà cung cấp ở trên để mở danh mục sợi...' : 'Chọn Khách hàng ở trên để mở danh mục sợi...')
      : (isImport ? `Tìm nhanh trong ${available.length} mã sợi của NCC...` : `Tìm nhanh trong ${available.length} mã sợi của KH...`);
    const badgeText = !hasPartner ? 'Chưa chọn đối tác' : `Danh mục (${available.length}/${totalForPartner})`;
    const displayVal = selectedPickerCandidate
      ? `[${selectedPickerCandidate.sku}] ${selectedPickerCandidate.name} — ${selectedPickerCandidate.priceFormatted}`
      : '';

    return `
      <div class="sfm-picker-wrap" id="sfPickerRoot" data-type="${escapeHtml(type)}" data-partner-id="${escapeHtml(partnerId || '')}" data-partner-name="${escapeHtml(partnerName || '')}">
        <div class="sfm-picker-box ${!hasPartner ? 'disabled' : ''}">
          <span class="sfm-picker-icon"><i data-lucide="search" style="width:14px;height:14px;"></i></span>
          <input type="text" id="productPickerSearch" class="sfm-picker-input" autocomplete="off"
            placeholder="${escapeHtml(searchCue)}"
            value="${escapeHtml(displayVal)}"
            ${!hasPartner ? 'disabled' : ''}>
          <button type="button" id="btnPickerClear" class="sfm-picker-clear" title="Xóa chọn" style="${displayVal ? '' : 'display:none;'}">
            <i data-lucide="x" style="width:13px;height:13px;"></i>
          </button>
          <button type="button" id="btnTogglePickerDropdown" class="sfm-picker-trigger" ${!hasPartner ? 'disabled' : ''}>
            ${escapeHtml(badgeText)}
          </button>
        </div>
        ${hasPartner ? `
          <div class="sfm-picker-dropdown" id="productPickerDropdown">
            <div class="sfm-picker-head">
              <span>${isImport ? 'Bảng giá mua vào' : 'Bảng giá bán ra'}: <strong>${escapeHtml(partnerName || '---')}</strong></span>
              <span>Còn <strong>${available.length}</strong>/${totalForPartner} mã</span>
            </div>
            <div class="sfm-picker-list" id="productPickerList">
              ${buildPickerOptionsListHtml(available, '', isImport, totalForPartner, partnerName)}
            </div>
            <div class="sfm-picker-foot">
              <span>Nhấn đúp dòng để thêm nhanh vào bảng</span>
              <button type="button" class="sfm-btn sfm-btn-ghost sfm-btn-sm js-jump-add-price">+ Thêm giá mới</button>
            </div>
          </div>
        ` : ''}
      </div>
    `;
  };

  const renderFormItemsTable = () => {
    const activeCurr = document.getElementById('sCurrency')?.value || currentCurrency;
    const isVnd = activeCurr === 'VND';
    const currSymbol = isVnd ? '₫' : '$';

    if (formItems.length === 0) {
      return `
        <div class="sfm-empty-box">
          <div class="sfm-empty-icon"><i data-lucide="package-plus" style="width:18px;height:18px;"></i></div>
          <div style="font-weight:700; color:var(--text-main);">Chưa có mặt hàng nào trong lô</div>
          <div style="font-size:12.5px; color:var(--text-muted);">
            Chọn Đối tác ở phần thông tin chung, sau đó chọn mã sợi từ ô tìm kiếm phía trên và bấm <strong>Thêm vào lô</strong>.
          </div>
        </div>
      `;
    }

    let totalQty = 0;
    let totalPackages = 0;
    let totalGw = 0;
    let totalVal = 0;

    formItems.forEach(i => {
      const q = (i.quantity !== '' && i.quantity !== null && !isNaN(i.quantity)) ? parseFloat(i.quantity) : 0;
      const pk = (i.packages !== '' && i.packages !== null && !isNaN(i.packages)) ? parseInt(i.packages, 10) : 0;
      const gw = (i.grossWeight !== '' && i.grossWeight !== null && !isNaN(i.grossWeight)) ? parseFloat(i.grossWeight) : 0;
      const p = (i.unitPrice !== '' && i.unitPrice !== null && !isNaN(i.unitPrice)) ? parseFloat(i.unitPrice) : 0;
      totalQty += q;
      totalPackages += pk;
      totalGw += gw;
      if (q > 0 && p > 0) totalVal += (q * p);
    });

    return `
      <div class="sfm-table-wrap">
        <table class="sfm-table">
          <thead>
            <tr>
              <th style="width:40px;" class="is-center">#</th>
              <th style="width:145px;">Mã hàng (SKU)</th>
              <th style="min-width:210px;">Tên mặt hàng / Quy cách</th>
              <th style="width:94px;">Mã HS</th>
              <th style="width:86px;">Xuất xứ</th>
              <th style="width:52px;" class="is-center">ĐVT</th>
              <th style="width:112px;" class="is-right">Số lượng (NW)</th>
              <th style="width:86px;" class="is-right">Số kiện</th>
              <th style="width:112px;" class="is-right">Đơn giá (${currSymbol})</th>
              <th style="width:130px;" class="is-right">Thành tiền (${currSymbol})</th>
              <th style="width:112px;" class="is-right">Gross Weight</th>
              <th style="width:48px;" class="is-center">Xóa</th>
            </tr>
          </thead>
          <tbody>
            ${formItems.map((item, idx) => {
              const hasQ = item.quantity !== '' && item.quantity !== null && !isNaN(item.quantity);
              const hasP = item.unitPrice !== '' && item.unitPrice !== null && !isNaN(item.unitPrice);
              const q = hasQ ? parseFloat(item.quantity) : 0;
              const p = hasP ? parseFloat(item.unitPrice) : 0;
              const rowVal = (hasQ && hasP && q * p > 0) ? (q * p) : 0;
              return `
                <tr>
                  <td class="is-center" style="color:var(--text-muted);">${idx + 1}</td>
                  <td><span class="sfm-sku-tag">${escapeHtml(item.productCode || item.sku || '—')}</span></td>
                  <td>
                    <div style="font-weight:600; color:var(--text-main);">${escapeHtml(item.productName || '—')}</div>
                    ${item.nameVi && item.nameVi !== item.productName ? `<div style="font-size:11.5px; color:var(--text-muted); margin-top:1px;">${escapeHtml(item.nameVi)}</div>` : ''}
                  </td>
                  <td style="font-family:var(--font-mono); font-size:12px; color:var(--text-secondary);">${escapeHtml(item.hsCode || '—')}</td>
                  <td style="color:var(--text-secondary);">${escapeHtml(item.origin || '—')}</td>
                  <td class="is-center" style="color:var(--text-muted);">${escapeHtml(item.unit || 'kg')}</td>
                  <td class="is-right">
                    <input type="number" step="0.01" min="0" class="sfm-cell-input item-qty" data-idx="${idx}" data-col="qty" value="${item.quantity !== '' && item.quantity !== null && item.quantity !== undefined ? item.quantity : ''}" autocomplete="off">
                  </td>
                  <td class="is-right">
                    <input type="number" step="1" min="0" class="sfm-cell-input item-packages" data-idx="${idx}" data-col="pkg" value="${item.packages !== '' && item.packages !== null && item.packages !== undefined ? item.packages : ''}" autocomplete="off">
                  </td>
                  <td class="is-right">
                    <input type="number" step="${isVnd ? '100' : '0.0001'}" min="0" class="sfm-cell-input is-readonly item-price" data-idx="${idx}" data-col="price" value="${item.unitPrice !== '' && item.unitPrice !== null && item.unitPrice !== undefined ? item.unitPrice : ''}" readonly tabindex="-1" title="Đơn giá cố định theo Bảng giá đối tác — chỉ thay đổi tại mục Giá Mua Vào / Giá Bán Ra" autocomplete="off">
                  </td>
                  <td class="is-right">
                    <span class="sfm-row-val" id="item-total-${idx}">${rowVal > 0 ? formatMoney(rowVal, activeCurr) : '—'}</span>
                  </td>
                  <td class="is-right">
                    <input type="number" step="0.01" min="0" class="sfm-cell-input item-gw" data-idx="${idx}" data-col="gw" value="${item.grossWeight !== '' && item.grossWeight !== null && item.grossWeight !== undefined ? item.grossWeight : ''}" autocomplete="off">
                  </td>
                  <td class="is-center">
                    <button type="button" class="sfm-del-btn btn-remove-item" data-idx="${idx}" title="Xóa dòng này">
                      <i data-lucide="trash-2" style="width:14px;height:14px;"></i>
                    </button>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
          <tfoot>
            <tr>
              <td colspan="6" class="is-right" style="font-family:var(--font-sans); color:var(--text-secondary);">Tổng cộng (${formItems.length} dòng):</td>
              <td class="is-right" style="color:var(--brand-primary);" id="tblTotalQty">${totalQty > 0 ? `${totalQty.toLocaleString('vi-VN')} kg` : '0 kg'}</td>
              <td class="is-right" style="color:var(--brand-primary);" id="tblTotalPackages">${totalPackages > 0 ? `${totalPackages.toLocaleString('vi-VN')} kiện` : '0 kiện'}</td>
              <td></td>
              <td class="is-right" style="color:var(--amis-green); font-size:13.5px;" id="tblTotalVal">${formatMoney(totalVal, activeCurr)}</td>
              <td class="is-right" id="tblTotalGw">${totalGw > 0 ? `${totalGw.toLocaleString('vi-VN')} kg` : '0 kg'}</td>
              <td></td>
            </tr>
          </tfoot>
        </table>
        <div class="sfm-table-note">
          <span>Chỉ hiển thị mã hàng có trong bảng giá của đối tác đang chọn và tự loại trừ mã đã thêm.</span>
          <span>Mẹo: Nhấn <strong>Enter</strong> trong ô số để nhảy nhanh xuống dòng kế tiếp · <strong>Ctrl + S</strong> để lưu nhanh.</span>
        </div>
      </div>
    `;
  };

  const initQty = formItems.reduce((acc, it) => acc + (Number(it.quantity) || 0), 0) || Number(s?.totalQuantity || 0);
  const initGw = formItems.reduce((acc, it) => acc + (Number(it.grossWeight) || 0), 0) || Number(s?.totalGrossWeight || 0);
  const initPkgs = formItems.reduce((acc, it) => acc + (Number(it.packages) || 0), 0) || Number(s?.totalPackages || 0);
  const initVal = formItems.reduce((acc, it) => acc + ((Number(it.quantity) || 0) * (Number(it.unitPrice) || 0)), 0) || Number(s?.totalValue || 0);

  const pageTitle = isEdit ? `Chỉnh sửa lô hàng ${s?.shipmentCode || ''}` : 'Tạo mới hồ sơ lô hàng';

  container.innerHTML = `
    <div class="sfm-page">
      <!-- 1. STICKY MISA COMMAND BAR -->
      <div class="sfm-topbar">
        <div class="sfm-topbar-left">
          <button type="button" class="sfm-back-btn" id="form-back-link" title="Quay lại danh sách lô hàng">
            <i data-lucide="arrow-left" style="width:15px;height:15px;"></i>
          </button>
          <div class="sfm-title-wrap">
            <div class="sfm-crumb">
              <a href="#" id="sfmCrumbBack">Danh sách lô hàng</a>
              <span>›</span>
              <span>${isEdit ? 'Chỉnh sửa chứng từ' : 'Lập chứng từ mới'}</span>
            </div>
            <h1 class="sfm-title">${escapeHtml(pageTitle)}</h1>
          </div>

          <!-- Flow Switcher synced with hidden #sType (locked when editing or created from Import/Export page) -->
          <div class="sfm-seg" role="group" aria-label="Loại hình XNK">
            ${(!lockedType || lockedType === 'Import') ? `
              <button type="button" class="sfm-seg-btn ${currentType === 'Import' ? 'active' : ''}" data-set-type="Import" ${lockedType ? 'disabled style="cursor:default; opacity:1;" title="Loại hình cố định theo trang Nhập khẩu / lô hàng hiện tại"' : ''}>
                ${lockedType ? '<i data-lucide="lock" style="width:12px;height:12px;margin-right:4px;vertical-align:-1px;"></i>' : ''}Nhập khẩu
              </button>
            ` : ''}
            ${(!lockedType || lockedType === 'Export') ? `
              <button type="button" class="sfm-seg-btn is-export ${currentType === 'Export' ? 'active' : ''}" data-set-type="Export" ${lockedType ? 'disabled style="cursor:default; opacity:1;" title="Loại hình cố định theo trang Xuất khẩu / lô hàng hiện tại"' : ''}>
                ${lockedType ? '<i data-lucide="lock" style="width:12px;height:12px;margin-right:4px;vertical-align:-1px;"></i>' : ''}Xuất khẩu
              </button>
            ` : ''}
          </div>
          <select id="sType" style="display:none;">
            <option value="Import" ${currentType === 'Import' ? 'selected' : ''}>Nhập khẩu</option>
            <option value="Export" ${currentType === 'Export' ? 'selected' : ''}>Xuất khẩu</option>
          </select>

          <!-- Currency Switcher synced with hidden #sCurrency -->
          <div class="sfm-seg" role="group" aria-label="Tiền tệ">
            <button type="button" class="sfm-seg-btn ${currentCurrency === 'USD' ? 'active' : ''}" data-set-curr="USD">USD</button>
            <button type="button" class="sfm-seg-btn ${currentCurrency === 'VND' ? 'active' : ''}" data-set-curr="VND">VNĐ</button>
          </div>
          <select id="sCurrency" style="display:none;">
            <option value="USD" ${currentCurrency === 'USD' ? 'selected' : ''}>USD</option>
            <option value="VND" ${currentCurrency === 'VND' ? 'selected' : ''}>VND</option>
          </select>
        </div>

        <div class="sfm-topbar-right">
          <div class="sfm-live-chip">
            <span id="sfmTopCount">${formItems.length} dòng</span>
            <span>·</span>
            <strong id="sfmTopVal">${formatMoney(initVal, currentCurrency)}</strong>
          </div>
          <button type="button" class="sfm-btn sfm-btn-ghost" id="btnCancelShipment">Hủy bỏ</button>
          <button type="button" class="sfm-btn sfm-btn-primary" id="btnSaveShipment">
            <i data-lucide="check"></i>
            ${isEdit ? 'Lưu thay đổi' : 'Lưu lô hàng'}
          </button>
        </div>
      </div>

      ${cloneInfo ? `
        <div class="sfm-clone-banner">
          <i data-lucide="copy" style="width:15px;height:15px;flex-shrink:0;"></i>
          <span><strong>Nhân bản từ lô ${escapeHtml(cloneInfo.sourceCode)}:</strong> Đã tự động điền Đối tác, Người liên hệ và Tuyến cảng. Kiểm tra lại <strong>Mã lô hàng mới</strong> và thêm sản phẩm sợi bên dưới.</span>
        </div>
      ` : ''}

      <!-- 2. MISA 2-ZONE MASTER FORM SHEET -->
      <div class="sfm-master-card">
        <div class="sfm-master-main">
          <!-- Section A: Đối tác & Điều kiện -->
          <div class="sfm-section">
            <div class="sfm-section-head">
              <span class="sfm-section-title">
                <i data-lucide="building-2"></i>
                <span id="sfmPartnerSecTitle">${currentType === 'Export' ? 'Khách hàng (Consignee) & Điều kiện giao hàng' : 'Nhà cung cấp (Shipper) & Điều kiện mua hàng'}</span>
              </span>
              <span class="sfm-section-hint">Thông tin đối tác thương mại</span>
            </div>

            <div class="sfm-grid-6">
              <div class="sfm-field sfm-col-4" id="supplierField" style="${currentType === 'Export' ? 'display:none;' : ''}">
                <label class="sfm-label" for="sSupplierId">Nhà cung cấp (NCC) <span class="sfm-req">*</span></label>
                <select id="sSupplierId" class="sfm-select">
                  <option value="">-- Chọn nhà cung cấp --</option>
                  ${suppliers.map(sup => {
                    const code = sup.code || sup.tradeName || sup.taxCode || (sup.id ? 'NCC-' + sup.id.substring(0, 5).toUpperCase() : '');
                    const contactParts = [sup.contactPerson || sup.contactName, sup.phone, sup.email].filter(Boolean);
                    return `<option value="${sup.id}" data-code="${escapeHtml(code)}" data-name="${escapeHtml(sup.companyName)}" data-contact="${escapeHtml(contactParts[0] || '')}" ${String(activeSupplierId).toLowerCase() === String(sup.id).toLowerCase() ? 'selected' : ''}>${escapeHtml(sup.companyName)} (${escapeHtml(sup.country || 'VN')})</option>`;
                  }).join('')}
                </select>
              </div>

              <div class="sfm-field sfm-col-4" id="customerField" style="${currentType === 'Import' ? 'display:none;' : ''}">
                <label class="sfm-label" for="sCustomerId">Khách hàng (KH) <span class="sfm-req">*</span></label>
                <select id="sCustomerId" class="sfm-select">
                  <option value="">-- Chọn khách hàng --</option>
                  ${customers.map(c => {
                    const code = c.code || c.tradeName || c.taxCode || (c.id ? 'KH-' + c.id.substring(0, 5).toUpperCase() : '');
                    const contactParts = [c.contactPerson || c.contactName, c.phone, c.email].filter(Boolean);
                    const defPod = c.defaultPortOfDestination || '';
                    const defTerm = c.defaultShippingTerm || c.deliveryTerm || '';
                    return `<option value="${c.id}" data-code="${escapeHtml(code)}" data-name="${escapeHtml(c.companyName)}" data-contact="${escapeHtml(contactParts[0] || '')}" data-pod="${escapeHtml(defPod)}" data-term="${escapeHtml(defTerm)}" ${String(activeCustomerId).toLowerCase() === String(c.id).toLowerCase() ? 'selected' : ''}>${escapeHtml(c.companyName)}</option>`;
                  }).join('')}
                </select>
              </div>

              <div class="sfm-field sfm-col-2">
                <label class="sfm-label" for="dispPartnerCodeInput">Mã đối tác</label>
                <input type="text" id="dispPartnerCodeInput" class="sfm-input" readonly value="${escapeHtml(initialPartnerCode)}">
              </div>

              <div class="sfm-field sfm-col-2">
                <label class="sfm-label" for="sContactPerson">Người liên hệ</label>
                <input type="text" id="sContactPerson" class="sfm-input" value="${escapeHtml(initialContact)}" autocomplete="off">
              </div>

              <div class="sfm-field sfm-col-2">
                <label class="sfm-label" for="sTerm">Điều kiện Incoterm</label>
                <select id="sTerm" class="sfm-select">
                  ${['CIF', 'FOB', 'CFR', 'EXW', 'DDP', 'DAP', 'FCA'].map(term => {
                    const selectedTerm = draft?.deliveryTerm || s?.deliveryTerm || 'CIF';
                    return `<option value="${term}" ${selectedTerm === term ? 'selected' : ''}>${term}</option>`;
                  }).join('')}
                </select>
              </div>

              <div class="sfm-field sfm-col-2" id="requireCoField" style="${currentType === 'Export' ? 'display:none;' : ''}">
                <label class="sfm-label">Chứng nhận xuất xứ (C/O)</label>
                <label class="sfm-co-switch" for="sRequireCO">
                  <span class="sfm-co-switch-left">
                    <input type="checkbox" id="sRequireCO" ${(draft?.requireCO ?? s?.requireCO) ? 'checked' : ''}>
                    <span>Yêu cầu C/O</span>
                  </span>
                  <span class="sfm-co-tag">Form E/D/AK</span>
                </label>
              </div>
            </div>
          </div>

          <!-- Section B: Tuyến vận tải & Lịch trình -->
          <div class="sfm-section">
            <div class="sfm-section-head">
              <span class="sfm-section-title">
                <i data-lucide="ship"></i>
                Tuyến vận tải, Cảng &amp; Lịch trình
              </span>
              <span class="sfm-section-hint">Tự liên kết vận đơn B/L nếu nhập số vận đơn</span>
            </div>

            <div class="sfm-grid-6">
              <div class="sfm-field sfm-col-3">
                <label class="sfm-label" for="sPol">Cảng xếp hàng (POL)</label>
                <input type="text" id="sPol" class="sfm-input" autocomplete="off" value="${escapeHtml(draft?.portOfLoading ?? (s?.portOfLoading || (currentType === 'Export' ? defaultExportPol : 'Shanghai Port, China')))}">
              </div>

              <div class="sfm-field sfm-col-3">
                <label class="sfm-label" for="sPod">Cảng dỡ hàng (POD)${currentType === 'Export' ? ' <span style="font-weight:500;color:#64748b;font-size:11px;">(theo Khách hàng)</span>' : ''}</label>
                <input type="text" id="sPod" class="sfm-input" autocomplete="off" placeholder="${currentType === 'Export' ? 'Tự lấy theo Cảng đích của Khách hàng' : ''}" value="${escapeHtml((() => {
                  if (draft?.portOfDischarge) return draft.portOfDischarge;
                  if (currentType === 'Export') {
                    const savedPod = String(s?.portOfDischarge || '').trim();
                    const cusPod = String(activeCusObj?.defaultPortOfDestination || '').trim();
                    const isLegacyPlaceholder = !savedPod || /^tokyo port(,?\s*japan)?$/i.test(savedPod);
                    return (isLegacyPlaceholder && cusPod) ? cusPod : (savedPod || cusPod);
                  }
                  return s?.portOfDischarge || 'Cat Lai Port, Ho Chi Minh City';
                })())}">
              </div>

              <div class="sfm-field sfm-col-2">
                <label class="sfm-label" for="sEtd">Ngày tàu chạy (ETD)</label>
                <input type="date" id="sEtd" class="sfm-input" value="${etdVal}">
              </div>

              <div class="sfm-field sfm-col-2">
                <label class="sfm-label" for="sExpectedDate">Ngày dự kiến đến (ETA)</label>
                <input type="date" id="sExpectedDate" class="sfm-input" value="${etaVal}">
              </div>

              <div class="sfm-field sfm-col-2">
                <label class="sfm-label" for="sBlNumber">Số vận đơn (B/L No.)</label>
                <input type="text" id="sBlNumber" class="sfm-input is-mono" autocomplete="off" value="${escapeHtml(initialBl)}">
              </div>
            </div>
          </div>
        </div>

        <!-- Right MISA Voucher Identity & Live Financial Totals -->
        <div class="sfm-master-side">
          <div class="sfm-side-fields">
            <div class="sfm-field">
              <label class="sfm-label" for="sCode">Mã chứng từ lô hàng <span class="sfm-req">*</span></label>
              <div class="sfm-code-group">
                <input type="text" id="sCode" required autocomplete="off" value="${escapeHtml(draft?.shipmentCode || s?.shipmentCode || autoGenCode)}">
                <button type="button" id="btnAutoCode" class="sfm-code-gen-btn" title="Tự động sinh mã lô hàng mới">
                  <i data-lucide="refresh-cw"></i> Tạo mã
                </button>
              </div>
            </div>

            <div class="sfm-field">
              <label class="sfm-label" for="sCreatedAt">Ngày lập chứng từ <span class="sfm-req">*</span></label>
              <input type="date" id="sCreatedAt" class="sfm-input" value="${createdAtVal}">
            </div>
          </div>

          <div class="sfm-kpi-panel">
            <div>
              <div class="sfm-kpi-caption" id="sfmKpiCaption">Tổng giá trị lô hàng (${currentCurrency === 'VND' ? 'VNĐ' : 'USD'})</div>
              <div class="sfm-kpi-total" id="sfmLiveTotalVal">${formatMoney(initVal, currentCurrency)}</div>
            </div>
            <div class="sfm-kpi-rows">
              <div class="sfm-kpi-row">
                <span>Số mặt hàng:</span>
                <strong id="sfmLiveItemCount">${formItems.length} dòng</strong>
              </div>
              <div class="sfm-kpi-row">
                <span>Tổng sản lượng (NW):</span>
                <strong id="sfmLiveTotalQty">${initQty > 0 ? `${initQty.toLocaleString('vi-VN')} kg` : '0 kg'}</strong>
              </div>
              <div class="sfm-kpi-row">
                <span>Đóng gói / GW:</span>
                <strong id="sfmLivePkgGw">${initPkgs.toLocaleString('vi-VN')} kiện · ${initGw.toLocaleString('vi-VN')} kg</strong>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 3. WORKSPACE TABS (HÀNG HÓA | VẬN TẢI & CONTAINER) -->
      <div class="sfm-workspace">
        <div class="sfm-tabbar">
          <div class="sfm-tablist">
            <button type="button" class="sfm-tab active" data-pane="items">
              <i data-lucide="package" style="width:14px;height:14px;"></i>
              Chi tiết hàng hóa
              <span class="sfm-tab-badge" id="tabItemsBadge">${formItems.length}</span>
            </button>
            <button type="button" class="sfm-tab" data-pane="logistics">
              <i data-lucide="container" style="width:14px;height:14px;"></i>
              Vận tải, Container &amp; Ghi chú
            </button>
          </div>
          <div class="sfm-tab-meta">
            <span>Tiền tệ hạch toán: <strong id="sfmTabCurrLabel">${currentCurrency === 'VND' ? 'VNĐ' : 'USD'}</strong></span>
          </div>
        </div>

        <div class="sfm-pane-wrap">
          <!-- TAB 1: HÀNG HÓA -->
          <div class="sfm-pane active" id="pane-items">
            <div class="sfm-items-toolbar">
              <div class="sfm-picker-bar">
                <div id="productPickerContainer" style="flex:1; min-width:340px; max-width:560px;">
                  ${renderProductPickerHtml(currentType, initialPartnerId, initialPartnerName)}
                </div>
                <button type="button" id="btnAddProduct" class="sfm-btn sfm-btn-primary sfm-btn-sm">
                  <i data-lucide="plus"></i> Thêm vào lô
                </button>
                <button type="button" id="btnJumpNewProductPrice" class="sfm-btn sfm-btn-ghost sfm-btn-sm" style="${initialPartnerId ? '' : 'display:none;'}" title="Mở trang bảng giá để khai báo thêm mã sợi mới cho đối tác đang chọn">
                  <i data-lucide="tag"></i> Khai báo giá mới
                </button>
              </div>
              <div style="display:flex; align-items:center; gap:6px;">
                <button type="button" id="btnAutoCalcGw" class="sfm-btn sfm-btn-ghost sfm-btn-sm" title="Tự điền Gross Weight = Net Weight × 1.05 cho các dòng chưa nhập GW">
                  <i data-lucide="scale"></i> Tính nhanh GW (+5%)
                </button>
              </div>
            </div>

            <div id="shipmentItemsContainer">
              ${renderFormItemsTable()}
            </div>

            <!-- Hidden summary inputs for compatibility -->
            <input type="hidden" id="sPackages" value="${initPkgs || ''}">
            <input type="hidden" id="sQty" value="${initQty || ''}">
            <input type="hidden" id="sGrossWeight" value="${initGw || ''}">
            <input type="hidden" id="sValue" value="${initVal || 0}">
          </div>

          <!-- TAB 2: VẬN TẢI, CONTAINER & GHI CHÚ -->
          <div class="sfm-pane" id="pane-logistics">
            <div class="sfm-logistics-grid">
              <div class="sfm-subcard">
                <div class="sfm-subcard-head">
                  <i data-lucide="anchor"></i> Hãng tàu &amp; Container
                </div>
                <div class="sfm-subcard-body">
                  <div class="sfm-field">
                    <label class="sfm-label" for="sShippingLine">Hãng tàu / Đơn vị vận tải</label>
                    <input type="text" id="sShippingLine" class="sfm-input" autocomplete="off" value="${escapeHtml(existingBlMeta.shippingLine || '')}">
                  </div>
                  <div class="sfm-field">
                    <label class="sfm-label" for="sVesselVoyage">Tên tàu / Số chuyến</label>
                    <input type="text" id="sVesselVoyage" class="sfm-input" autocomplete="off" value="${escapeHtml(existingBlMeta.vesselVoyage || '')}">
                  </div>
                  <div class="sfm-field">
                    <label class="sfm-label" for="sContainerNo">Số Container</label>
                    <input type="text" id="sContainerNo" class="sfm-input is-mono" autocomplete="off" value="${escapeHtml(existingBlMeta.containerNo || '')}">
                  </div>
                  <div class="sfm-field">
                    <label class="sfm-label" for="sSealNo">Số Chì (Seal No.)</label>
                    <input type="text" id="sSealNo" class="sfm-input is-mono" autocomplete="off" value="${escapeHtml(existingBlMeta.sealNo || '')}">
                  </div>
                </div>
              </div>

              <div class="sfm-subcard">
                <div class="sfm-subcard-head">
                  <i data-lucide="truck"></i> Phương thức &amp; Đóng gói
                </div>
                <div class="sfm-subcard-body">
                  <div class="sfm-field">
                    <label class="sfm-label" for="sTransportMode">Phương thức vận tải</label>
                    <select id="sTransportMode" class="sfm-select">
                      <option value="Sea" selected>Đường biển (FCL / LCL)</option>
                      <option value="Air">Đường hàng không (Air)</option>
                      <option value="Road">Đường bộ (Truck)</option>
                    </select>
                  </div>
                  <div class="sfm-field">
                    <label class="sfm-label" for="sFreightTerm">Điều kiện cước phí</label>
                    <select id="sFreightTerm" class="sfm-select">
                      <option value="Freight Prepaid" ${(!s || s?.deliveryTerm === 'CIF') ? 'selected' : ''}>Freight Prepaid (Trả trước)</option>
                      <option value="Freight Collect" ${s?.deliveryTerm === 'FOB' ? 'selected' : ''}>Freight Collect (Trả sau)</option>
                    </select>
                  </div>
                  <div class="sfm-field">
                    <label class="sfm-label" for="sForwarder">Đại lý giao nhận (Forwarder)</label>
                    <input type="text" id="sForwarder" class="sfm-input" autocomplete="off" value="${escapeHtml(existingBlMeta.forwarder || '')}">
                  </div>
                  <div class="sfm-field">
                    <label class="sfm-label" for="sPackagingType">Quy cách bao bì đóng gói</label>
                    <input type="text" id="sPackagingType" class="sfm-input" autocomplete="off" value="${escapeHtml(existingBlMeta.packagingType || '')}">
                  </div>
                </div>
              </div>
            </div>

            <div class="sfm-notes-wrap">
              <div class="sfm-subcard">
                <div class="sfm-subcard-head">
                  <i data-lucide="file-text"></i> Ghi chú nội bộ chứng từ
                </div>
                <div style="padding:12px 14px;">
                  <textarea id="sNotes" class="sfm-textarea" autocomplete="off">${escapeHtml(initialNotes)}</textarea>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;

  refreshLucide();

  // ── Live Calculations & Table Refresh ─────────────────────────────────────
  const updateCalculations = () => {
    const activeCurr = document.getElementById('sCurrency')?.value || 'USD';
    const isVnd = activeCurr === 'VND';
    let totalQty = 0;
    let totalPackages = 0;
    let totalGw = 0;
    let totalVal = 0;

    formItems.forEach((item, idx) => {
      const hasQ = item.quantity !== '' && item.quantity !== null && !isNaN(item.quantity);
      const hasP = item.unitPrice !== '' && item.unitPrice !== null && !isNaN(item.unitPrice);
      const q = hasQ ? parseFloat(item.quantity) : 0;
      const pk = (item.packages !== '' && item.packages !== null && !isNaN(item.packages)) ? parseInt(item.packages, 10) : 0;
      const p = hasP ? parseFloat(item.unitPrice) : 0;
      const gw = (item.grossWeight !== '' && item.grossWeight !== null && !isNaN(item.grossWeight)) ? parseFloat(item.grossWeight) : 0;
      const rowVal = (hasQ && hasP && q * p > 0) ? (q * p) : 0;

      totalQty += q;
      totalPackages += pk;
      totalGw += gw;
      totalVal += rowVal;

      const rowValEl = document.getElementById(`item-total-${idx}`);
      if (rowValEl) rowValEl.textContent = rowVal > 0 ? formatMoney(rowVal, activeCurr) : '—';
    });

    const moneyTxt = formatMoney(totalVal, activeCurr);
    const qtyTxt = totalQty > 0 ? `${totalQty.toLocaleString('vi-VN')} kg` : '0 kg';
    const pkgTxt = totalPackages > 0 ? `${totalPackages.toLocaleString('vi-VN')} kiện` : '0 kiện';
    const gwTxt = totalGw > 0 ? `${totalGw.toLocaleString('vi-VN')} kg` : '0 kg';

    const setTxt = (idStr, val) => { const el = document.getElementById(idStr); if (el) el.textContent = val; };
    setTxt('tblTotalQty', qtyTxt);
    setTxt('tblTotalPackages', pkgTxt);
    setTxt('tblTotalVal', moneyTxt);
    setTxt('tblTotalGw', gwTxt);
    setTxt('tabItemsBadge', String(formItems.length));
    setTxt('sfmTopCount', `${formItems.length} dòng`);
    setTxt('sfmTopVal', moneyTxt);
    setTxt('sfmLiveTotalVal', moneyTxt);
    setTxt('sfmLiveItemCount', `${formItems.length} dòng`);
    setTxt('sfmLiveTotalQty', qtyTxt);
    setTxt('sfmLivePkgGw', `${totalPackages.toLocaleString('vi-VN')} kiện · ${totalGw.toLocaleString('vi-VN')} kg`);
    setTxt('sfmKpiCaption', `Tổng giá trị lô hàng (${isVnd ? 'VNĐ' : 'USD'})`);
    setTxt('sfmTabCurrLabel', isVnd ? 'VNĐ' : 'USD');

    const sQty = document.getElementById('sQty');
    const sPackages = document.getElementById('sPackages');
    const sGw = document.getElementById('sGrossWeight');
    const sVal = document.getElementById('sValue');
    if (sQty) sQty.value = totalQty > 0 ? totalQty : '';
    if (sPackages) sPackages.value = totalPackages > 0 ? totalPackages : '';
    if (sGw) sGw.value = totalGw > 0 ? totalGw : '';
    if (sVal) sVal.value = totalVal > 0 ? totalVal : '';
  };

  const refreshFormItemsTable = () => {
    const el = document.getElementById('shipmentItemsContainer');
    if (el) {
      el.innerHTML = renderFormItemsTable();
      refreshLucide();
    }
  };

  const getPartnerFromForm = (type) => {
    const sel = document.getElementById(type === 'Import' ? 'sSupplierId' : 'sCustomerId');
    const opt = sel?.options[sel.selectedIndex];
    const partnerId = opt?.value || '';
    const partnerName = opt?.value ? (opt.getAttribute('data-name') || opt.text.trim()) : '';
    return { partnerId, partnerName };
  };

  const jumpToCreatePartnerPrice = (keyword = '') => {
    const sTypeVal = document.getElementById('sType')?.value || 'Import';
    const { partnerId, partnerName } = getPartnerFromForm(sTypeVal);
    if (!partnerId) {
      showToast(sTypeVal === 'Import' ? 'Vui lòng chọn Nhà cung cấp trước' : 'Vui lòng chọn Khách hàng trước', 'warning');
      return;
    }

    const draftPayload = {
      shipmentId: currentSavedId || null,
      shipmentCode: document.getElementById('sCode')?.value.trim() || '',
      type: sTypeVal,
      lockedType: lockedType || null,
      currency: document.getElementById('sCurrency')?.value || 'USD',
      supplierId: document.getElementById('sSupplierId')?.value || '',
      customerId: document.getElementById('sCustomerId')?.value || '',
      contactPerson: document.getElementById('sContactPerson')?.value || '',
      deliveryTerm: document.getElementById('sTerm')?.value || 'CIF',
      createdAt: document.getElementById('sCreatedAt')?.value || '',
      etd: document.getElementById('sEtd')?.value || '',
      expectedDate: document.getElementById('sExpectedDate')?.value || '',
      portOfLoading: document.getElementById('sPol')?.value || '',
      portOfDischarge: document.getElementById('sPod')?.value || '',
      blNumber: document.getElementById('sBlNumber')?.value || '',
      requireCO: Boolean(document.getElementById('sRequireCO')?.checked),
      notes: document.getElementById('sNotes')?.value || '',
      formItems: [...formItems]
    };
    sessionStorage.setItem('xnk_shipment_draft', JSON.stringify(draftPayload));
    sessionStorage.setItem('xnk_pending_price_context', JSON.stringify({
      mode: sTypeVal === 'Import' ? 'purchase' : 'sale',
      partnerId,
      partnerName,
      keyword: String(keyword || '').trim(),
      returnToShipment: true,
      shipmentId: currentSavedId || null
    }));

    window.appNavigateTo?.(sTypeVal === 'Import' ? 'purchase-prices' : 'sale-prices');
  };

  const syncCurrencyUI = (currVal) => {
    const sel = document.getElementById('sCurrency');
    if (sel) sel.value = currVal;
    container.querySelectorAll('[data-set-curr]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-set-curr') === currVal);
    });
    refreshFormItemsTable();
    updateCalculations();
  };

  const addCandidateToFormItems = (candidate) => {
    if (!candidate) {
      showToast('Vui lòng chọn một sản phẩm từ danh sách của đối tác', 'warning');
      return false;
    }

    const sku = candidate.sku || '---';
    const already = formItems.find(i =>
      (candidate.productId && i.productId && String(i.productId).toLowerCase() === String(candidate.productId).toLowerCase()) ||
      String(i.sku || i.productCode || '').trim().toUpperCase() === String(sku).trim().toUpperCase() ||
      (candidate.salePriceId && i.salePriceId === candidate.salePriceId)
    );
    if (already) {
      showToast(`Mã sản phẩm [${sku}] đã có trong danh sách lô hàng`, 'warning');
      return false;
    }

    const curInp = document.getElementById('sCurrency');
    let shipmentCurrency = curInp?.value || 'USD';
    let unitPrice = '';
    const rawPrice = parseFloat(candidate.unitPrice);
    const itemCurrency = candidate.currency || '';
    const exRate = parseFloat(candidate.exchangeRate) || 25450;

    if (!isNaN(rawPrice) && rawPrice > 0) {
      if (formItems.length === 0 && itemCurrency && (itemCurrency === 'USD' || itemCurrency === 'VND')) {
        shipmentCurrency = itemCurrency;
        syncCurrencyUI(itemCurrency);
      }
      if (itemCurrency && shipmentCurrency && itemCurrency !== shipmentCurrency) {
        if (shipmentCurrency === 'VND' && itemCurrency === 'USD') unitPrice = Math.round(rawPrice * exRate);
        else if (shipmentCurrency === 'USD' && itemCurrency === 'VND') unitPrice = +(rawPrice / exRate).toFixed(4);
        else unitPrice = rawPrice;
      } else {
        unitPrice = rawPrice;
      }
    }

    formItems.push({
      productId: candidate.productId || allProducts[0]?.id,
      salePriceId: candidate.salePriceId || null,
      purchasePriceId: candidate.purchasePriceId || null,
      productCode: sku,
      productName: candidate.name || '---',
      nameVi: candidate.nameVi || '',
      sku,
      hsCode: candidate.hsCode || '---',
      origin: candidate.origin || (document.getElementById('sType')?.value === 'Export' ? 'Việt Nam' : '---'),
      unit: candidate.unit || 'kg',
      quantity: '',
      packages: '',
      unitPrice,
      currency: shipmentCurrency,
      netWeight: '',
      grossWeight: '',
      notes: candidate.notes || ''
    });

    selectedPickerCandidate = null;
    refreshFormItemsTable();
    updateCalculations();
    updateProductPickerFromForm();
    // Focus quantity input of newly added row
    const newQty = container.querySelector(`.item-qty[data-idx="${formItems.length - 1}"]`);
    newQty?.focus();
    return true;
  };

  let pickerCleanup = null;
  const bindPickerEvents = () => {
    if (pickerCleanup) { pickerCleanup(); pickerCleanup = null; }
    const root = document.getElementById('sfPickerRoot');
    if (!root) return;
    const type = root.getAttribute('data-type') || 'Import';
    const partnerId = root.getAttribute('data-partner-id') || '';
    const partnerName = root.getAttribute('data-partner-name') || '';
    const isImport = type === 'Import';

    const searchInp = document.getElementById('productPickerSearch');
    const clearBtn = document.getElementById('btnPickerClear');
    const toggleBtn = document.getElementById('btnTogglePickerDropdown');
    const dropdown = document.getElementById('productPickerDropdown');
    const listEl = document.getElementById('productPickerList');

    const positionPickerDropdown = () => {
      if (!dropdown || !dropdown.classList.contains('open')) return;
      const box = root.querySelector('.sfm-picker-box');
      if (!box) return;
      const r = box.getBoundingClientRect();
      const width = Math.max(460, r.width);
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      const dropH = dropdown.offsetHeight || 340;
      const spaceBelow = window.innerHeight - r.bottom - 12;
      const spaceAbove = r.top - 12;
      const placeAbove = spaceBelow < Math.min(dropH, 340) && spaceAbove > spaceBelow;
      dropdown.style.left = `${left}px`;
      dropdown.style.width = `${width}px`;
      if (placeAbove) {
        dropdown.style.top = 'auto';
        dropdown.style.bottom = `${window.innerHeight - r.top + 4}px`;
      } else {
        dropdown.style.bottom = 'auto';
        dropdown.style.top = `${r.bottom + 4}px`;
      }
    };

    const openDropdownWithFilter = (keyword) => {
      if (!dropdown || !listEl) return;
      const { totalForPartner, available } = getAvailablePartnerProducts(type, partnerId, partnerName);
      listEl.innerHTML = buildPickerOptionsListHtml(available, keyword, isImport, totalForPartner, partnerName);
      dropdown.classList.add('open');
      positionPickerDropdown();
    };

    window.addEventListener('resize', positionPickerDropdown);
    document.addEventListener('scroll', positionPickerDropdown, true);
    const onOutsideClick = (e) => {
      if (!e.target.closest('#productPickerContainer')) dropdown?.classList.remove('open');
    };
    document.addEventListener('click', onOutsideClick);
    pickerCleanup = () => {
      window.removeEventListener('resize', positionPickerDropdown);
      document.removeEventListener('scroll', positionPickerDropdown, true);
      document.removeEventListener('click', onOutsideClick);
    };
    window.registerRouteCleanup?.(() => {
      pickerCleanup?.();
      pickerCleanup = null;
    });

    searchInp?.addEventListener('focus', () => {
      if (searchInp.disabled) return;
      openDropdownWithFilter(selectedPickerCandidate ? '' : searchInp.value);
    });
    searchInp?.addEventListener('input', () => {
      selectedPickerCandidate = null;
      if (clearBtn) clearBtn.style.display = searchInp.value ? '' : 'none';
      openDropdownWithFilter(searchInp.value);
    });
    searchInp?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        if (selectedPickerCandidate) { addCandidateToFormItems(selectedPickerCandidate); return; }
        const { available } = getAvailablePartnerProducts(type, partnerId, partnerName);
        const q = searchInp.value.trim().toLowerCase();
        const matches = q ? available.filter(it => [it.sku, it.name, it.nameVi, it.origin].filter(Boolean).join(' ').toLowerCase().includes(q)) : available;
        if (matches.length === 1) addCandidateToFormItems(matches[0]);
        else openDropdownWithFilter(searchInp.value);
      } else if (e.key === 'Escape') {
        dropdown?.classList.remove('open');
      }
    });
    clearBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      selectedPickerCandidate = null;
      if (searchInp) { searchInp.value = ''; searchInp.focus(); }
      clearBtn.style.display = 'none';
      openDropdownWithFilter('');
    });
    toggleBtn?.addEventListener('click', (e) => {
      e.stopPropagation();
      if (!dropdown) return;
      if (dropdown.classList.contains('open')) dropdown.classList.remove('open');
      else { openDropdownWithFilter(selectedPickerCandidate ? '' : (searchInp?.value || '')); searchInp?.focus(); }
    });
    dropdown?.addEventListener('click', (e) => {
      if (e.target.closest('.js-jump-add-price')) {
        e.preventDefault();
        e.stopPropagation();
        jumpToCreatePartnerPrice(selectedPickerCandidate ? '' : (searchInp?.value || ''));
        return;
      }
      const optEl = e.target.closest('.sfm-picker-option');
      if (optEl) {
        const itemId = optEl.getAttribute('data-item-id');
        const { available } = getAvailablePartnerProducts(type, partnerId, partnerName);
        const found = available.find(x => x.id === itemId);
        if (found) {
          selectedPickerCandidate = found;
          if (searchInp) searchInp.value = `[${found.sku}] ${found.name} — ${found.priceFormatted}`;
          if (clearBtn) clearBtn.style.display = '';
          dropdown.classList.remove('open');
        }
      }
    });
    dropdown?.addEventListener('dblclick', (e) => {
      const optEl = e.target.closest('.sfm-picker-option');
      if (optEl) {
        const itemId = optEl.getAttribute('data-item-id');
        const { available } = getAvailablePartnerProducts(type, partnerId, partnerName);
        const found = available.find(x => x.id === itemId);
        if (found) addCandidateToFormItems(found);
      }
    });
  };

  const updateProductPickerFromForm = () => {
    const type = document.getElementById('sType')?.value || 'Import';
    const { partnerId, partnerName } = getPartnerFromForm(type);
    const pickerEl = document.getElementById('productPickerContainer');
    if (pickerEl) {
      pickerEl.innerHTML = renderProductPickerHtml(type, partnerId, partnerName);
      refreshLucide();
      bindPickerEvents();
    }
    const jumpBtn = document.getElementById('btnJumpNewProductPrice');
    if (jumpBtn) jumpBtn.style.display = partnerId ? '' : 'none';
  };

  // ── Event Binding ─────────────────────────────────────────────────────────
  const goBack = () => {
    if (pickerCleanup) pickerCleanup();
    if (isEdit && currentSavedId) window.appNavigateTo?.('shipment-detail', currentSavedId);
    else if (currentType === 'Export') window.appNavigateTo?.('shipments-export');
    else if (currentType === 'Import' && originTab === 'shipments-import') window.appNavigateTo?.('shipments-import');
    else window.appNavigateTo?.('shipments');
  };
  document.getElementById('form-back-link')?.addEventListener('click', (e) => { e.preventDefault(); goBack(); });
  document.getElementById('sfmCrumbBack')?.addEventListener('click', (e) => { e.preventDefault(); if (pickerCleanup) pickerCleanup(); window.appNavigateTo?.('shipments'); });
  document.getElementById('btnCancelShipment')?.addEventListener('click', goBack);

  if (cloneInfo) {
    setTimeout(() => {
      const codeInp = document.getElementById('sCode');
      codeInp?.focus();
      codeInp?.select();
    }, 30);
  }

  // Tabs
  container.querySelectorAll('.sfm-tab').forEach(tab => {
    tab.addEventListener('click', () => {
      container.querySelectorAll('.sfm-tab').forEach(t => t.classList.remove('active'));
      container.querySelectorAll('.sfm-pane').forEach(p => p.classList.remove('active'));
      tab.classList.add('active');
      container.querySelector(`#pane-${tab.dataset.pane}`)?.classList.add('active');
    });
  });

  // Flow Switcher (Import / Export) — locked when editing or scoped by origin page
  const applyFlowType = (type) => {
    if (lockedType && type !== lockedType) return;
    const sel = document.getElementById('sType');
    if (sel) sel.value = type;
    container.querySelectorAll('[data-set-type]').forEach(btn => {
      btn.classList.toggle('active', btn.getAttribute('data-set-type') === type);
    });
    const supField = document.getElementById('supplierField');
    const cusField = document.getElementById('customerField');
    const coField = document.getElementById('requireCoField');
    const coChk = document.getElementById('sRequireCO');
    const secTitle = document.getElementById('sfmPartnerSecTitle');
    selectedPickerCandidate = null;

    if (type === 'Import') {
      if (supField) supField.style.display = '';
      if (cusField) cusField.style.display = 'none';
      if (coField) coField.style.display = '';
      if (secTitle) secTitle.textContent = 'Nhà cung cấp (Shipper) & Điều kiện mua hàng';
      if (!isEdit) {
        const pol = document.getElementById('sPol');
        const pod = document.getElementById('sPod');
        if (pol) pol.value = 'Shanghai Port, China';
        if (pod) pod.value = 'Cat Lai Port, Ho Chi Minh City';
      }
      document.getElementById('sSupplierId')?.dispatchEvent(new Event('change'));
    } else {
      if (supField) supField.style.display = 'none';
      if (cusField) cusField.style.display = '';
      if (coField) coField.style.display = 'none';
      if (coChk) coChk.checked = false;
      if (secTitle) secTitle.textContent = 'Khách hàng (Consignee) & Điều kiện giao hàng';
      if (!isEdit) {
        const pol = document.getElementById('sPol');
        const pod = document.getElementById('sPod');
        if (pol) pol.value = defaultExportPol;
        if (pod) pod.value = '';
      }
      document.getElementById('sCustomerId')?.dispatchEvent(new Event('change'));
    }
    updateProductPickerFromForm();
  };

  container.querySelectorAll('[data-set-type]').forEach(btn => {
    btn.addEventListener('click', () => applyFlowType(btn.getAttribute('data-set-type')));
  });
  container.querySelectorAll('[data-set-curr]').forEach(btn => {
    btn.addEventListener('click', () => syncCurrencyUI(btn.getAttribute('data-set-curr')));
  });

  document.getElementById('btnAutoCode')?.addEventListener('click', () => {
    const newCode = generateUniqueShipmentCode();
    const codeInp = document.getElementById('sCode');
    if (codeInp) codeInp.value = newCode;
    showToast(`Đã sinh mã lô hàng mới: ${newCode}`, 'info');
  });

  const onPartnerSelect = (e) => {
    const sel = e.target;
    const opt = sel.options[sel.selectedIndex];
    selectedPickerCandidate = null;
    const dispCodeInp = document.getElementById('dispPartnerCodeInput');
    if (opt && opt.value) {
      if (dispCodeInp) dispCodeInp.value = opt.getAttribute('data-code') || '---';
      const contactInp = document.getElementById('sContactPerson');
      if (contactInp && !contactInp.value) contactInp.value = opt.getAttribute('data-contact') || '';

      // Automatically populate POD & Incoterm from Customer master profile when selecting Export customer!
      if (sel.id === 'sCustomerId') {
        const cusPod = (opt.getAttribute('data-pod') || '').trim();
        const podInp = document.getElementById('sPod');
        if (podInp && cusPod) {
          podInp.value = cusPod;
        }
        const cusTermRaw = (opt.getAttribute('data-term') || '').trim().toUpperCase();
        const termSel = document.getElementById('sTerm');
        if (termSel && cusTermRaw) {
          const matchedTerm = ['CIF', 'FOB', 'CFR', 'EXW', 'DDP', 'DAP', 'FCA'].find(t => cusTermRaw.startsWith(t));
          if (matchedTerm) termSel.value = matchedTerm;
        }
      }
    } else if (dispCodeInp) {
      dispCodeInp.value = '---';
    }
    updateProductPickerFromForm();
  };
  document.getElementById('sSupplierId')?.addEventListener('change', onPartnerSelect);
  document.getElementById('sCustomerId')?.addEventListener('change', onPartnerSelect);

  document.getElementById('btnJumpNewProductPrice')?.addEventListener('click', () => {
    const searchVal = selectedPickerCandidate ? '' : (document.getElementById('productPickerSearch')?.value || '');
    jumpToCreatePartnerPrice(searchVal);
  });

  document.getElementById('btnAddProduct')?.addEventListener('click', () => {
    const type = document.getElementById('sType')?.value || 'Import';
    const { partnerId, partnerName } = getPartnerFromForm(type);
    if (!partnerId) {
      showToast(type === 'Import' ? 'Vui lòng chọn Nhà cung cấp (NCC) trước' : 'Vui lòng chọn Khách hàng (KH) trước', 'warning');
      return;
    }
    if (!selectedPickerCandidate) {
      const searchVal = (document.getElementById('productPickerSearch')?.value || '').trim().toLowerCase();
      const { available } = getAvailablePartnerProducts(type, partnerId, partnerName);
      if (searchVal) {
        const matches = available.filter(it => [it.sku, it.name, it.nameVi, it.origin].filter(Boolean).join(' ').toLowerCase().includes(searchVal));
        if (matches.length === 1) { addCandidateToFormItems(matches[0]); return; }
      }
      document.getElementById('productPickerDropdown')?.classList.add('open');
      showToast('Vui lòng chọn một sản phẩm từ danh sách đối tác', 'warning');
      return;
    }
    addCandidateToFormItems(selectedPickerCandidate);
  });

  document.getElementById('btnAutoCalcGw')?.addEventListener('click', () => {
    if (!formItems.length) {
      showToast('Chưa có dòng hàng để tính Gross Weight', 'info');
      return;
    }
    let updated = 0;
    formItems.forEach(it => {
      const nw = Number(it.quantity) || 0;
      if (nw > 0 && (!it.grossWeight || Number(it.grossWeight) <= 0)) {
        it.grossWeight = Math.round(nw * 1.05 * 100) / 100;
        updated++;
      }
    });
    if (updated > 0) {
      refreshFormItemsTable();
      updateCalculations();
      showToast(`Đã tự tính Gross Weight (+5%) cho ${updated} dòng hàng`, 'success');
    } else {
      showToast('Tất cả các dòng có số lượng đều đã có Gross Weight', 'info');
    }
  });

  const itemsHost = document.getElementById('shipmentItemsContainer');
  itemsHost?.addEventListener('click', (e) => {
    const btn = e.target.closest('.btn-remove-item');
    if (btn) {
      const idx = parseInt(btn.getAttribute('data-idx'), 10);
      formItems.splice(idx, 1);
      refreshFormItemsTable();
      updateCalculations();
      updateProductPickerFromForm();
    }
  });

  itemsHost?.addEventListener('input', (e) => {
    const inp = e.target;
    const idx = parseInt(inp.getAttribute('data-idx'), 10);
    if (isNaN(idx) || !formItems[idx]) return;

    if (inp.classList.contains('item-qty')) {
      const val = inp.value.trim() === '' ? '' : parseFloat(inp.value);
      formItems[idx].quantity = val;
      formItems[idx].netWeight = val;
    }
    if (inp.classList.contains('item-packages')) {
      formItems[idx].packages = inp.value === '' ? '' : parseInt(inp.value, 10);
    }
    // item-price is locked to partner price list (Giá Mua Vào / Giá Bán Ra)
    if (inp.classList.contains('item-gw')) {
      formItems[idx].grossWeight = inp.value.trim() === '' ? '' : parseFloat(inp.value);
    }
    updateCalculations();
  });

  // Enter jumps down to same column in next row
  itemsHost?.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const inp = e.target.closest('.sfm-cell-input');
    if (!inp) return;
    e.preventDefault();
    const idx = parseInt(inp.getAttribute('data-idx'), 10);
    const col = inp.getAttribute('data-col');
    const next = itemsHost.querySelector(`.sfm-cell-input[data-idx="${idx + 1}"][data-col="${col}"]`);
    if (next) { next.focus(); next.select(); }
  });

  // Lưu lô hàng (bảo toàn 100% API contract)
  let isSavingShipment = false;
  const handleSave = async () => {
    if (isSavingShipment) return;
    const codeInp = document.getElementById('sCode');
    let shipmentCode = codeInp?.value.trim();
    if (!shipmentCode) {
      showToast('Vui lòng nhập Mã chứng từ lô hàng', 'error');
      codeInp?.focus();
      return;
    }

    const sType = document.getElementById('sType')?.value || 'Import';
    const supplierId = document.getElementById('sSupplierId')?.value || null;
    const customerId = document.getElementById('sCustomerId')?.value || null;
    if (sType === 'Import' && !supplierId) {
      showToast('Vui lòng chọn Nhà cung cấp (NCC)', 'error');
      document.getElementById('sSupplierId')?.focus();
      return;
    }
    if (sType === 'Export' && !customerId) {
      showToast('Vui lòng chọn Khách hàng (KH)', 'error');
      document.getElementById('sCustomerId')?.focus();
      return;
    }

    const contactPerson = document.getElementById('sContactPerson')?.value.trim() || 'admin';
    const totalQty = parseFloat(document.getElementById('sQty')?.value) || formItems.reduce((sum, i) => sum + (Number(i.quantity) || 0), 0);
    const totalGw = parseFloat(document.getElementById('sGrossWeight')?.value) || formItems.reduce((sum, i) => sum + (Number(i.grossWeight) || 0), 0);
    const totalVal = parseFloat(document.getElementById('sValue')?.value) || formItems.reduce((sum, i) => sum + ((Number(i.quantity) || 0) * (Number(i.unitPrice) || 0)), 0);
    const notesVal = document.getElementById('sNotes')?.value.trim() || null;

    const buildPayload = (code) => ({
      shipmentCode: code,
      type: sType,
      expectedDate: document.getElementById('sExpectedDate')?.value ? new Date(document.getElementById('sExpectedDate').value).toISOString() : null,
      createdAt: document.getElementById('sCreatedAt')?.value ? new Date(document.getElementById('sCreatedAt').value).toISOString() : null,
      supplierId: sType === 'Import' ? supplierId : null,
      customerId: sType === 'Export' ? customerId : null,
      portOfLoading: document.getElementById('sPol')?.value.trim() || null,
      portOfDischarge: document.getElementById('sPod')?.value.trim() || null,
      deliveryTerm: document.getElementById('sTerm')?.value || 'CIF',
      contactPerson,
      totalQuantity: totalQty,
      totalGrossWeight: totalGw,
      totalValue: totalVal,
      currency: document.getElementById('sCurrency')?.value || 'USD',
      requireCO: sType === 'Import' ? Boolean(document.getElementById('sRequireCO')?.checked) : false,
      notes: notesVal
    });

    const saveBtn = document.getElementById('btnSaveShipment');
    const origBtnHtml = saveBtn?.innerHTML;
    isSavingShipment = true;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.innerHTML = 'Đang lưu...';
    }

    try {
      let savedId = currentSavedId;
      let payload = buildPayload(shipmentCode);

      if (isEdit && savedId) {
        await api.put(`/api/shipments/${savedId}`, payload);
        showToast('Cập nhật lô hàng thành công!', 'success');
      } else {
        try {
          const createRes = await api.post('/api/shipments', payload);
          savedId = createRes.data?.id || createRes.data?.data?.id;
        } catch (createErr) {
          if (String(createErr?.message || '').includes('tồn tại')) {
            shipmentCode = `${shipmentCode}-${Math.floor(10 + Math.random() * 90)}`;
            if (codeInp) codeInp.value = shipmentCode;
            payload = buildPayload(shipmentCode);
            const retryRes = await api.post('/api/shipments', payload);
            savedId = retryRes.data?.id || retryRes.data?.data?.id;
          } else {
            throw createErr;
          }
        }
        currentSavedId = savedId;
        isEdit = true;
        showToast('Tạo mới lô hàng thành công!', 'success');
      }

      // Lưu ETD vào localStorage nếu có (đồng bộ với shipmentDetail.js)
      const etdInput = document.getElementById('sEtd')?.value;
      if (savedId && etdInput) {
        try { localStorage.setItem(`xnk_shipment_etd_${savedId}`, etdInput); } catch { /* ignore */ }
      }

      // Lưu chi tiết hàng hóa
      if (savedId && formItems.length > 0) {
        const itemsPayload = {
          items: formItems.map(i => {
            const pk = Number(i.packages) || 0;
            const pkgsText = pk > 0 ? `${pk} kiện` : '';
            let noteContent = i.notes || '';
            if (pkgsText && !noteContent.includes('kiện')) {
              noteContent = noteContent ? `${pkgsText} - ${noteContent}` : pkgsText;
            }
            const resolvedProdId = (i.productId && !String(i.productId).startsWith('custom-'))
              ? i.productId
              : (allProducts.find(p => p.sku === i.sku || p.sku === i.productCode)?.id || allProducts[0]?.id);
            const qtyNum = Number(i.quantity) || 0;
            const gwNum = Number(i.grossWeight) || qtyNum;
            const priceNum = Number(i.unitPrice) || 0;
            return {
              productId: resolvedProdId,
              quantity: qtyNum,
              netWeight: Number(i.netWeight) || qtyNum,
              grossWeight: gwNum,
              unitPrice: priceNum,
              packages: pk > 0 ? pk : null,
              notes: noteContent || null
            };
          })
        };
        await api.post(`/api/shipments/${savedId}/items`, itemsPayload);
      } else if (savedId && formItems.length === 0 && isEdit) {
        await api.post(`/api/shipments/${savedId}/items`, { items: [] });
      }

      // Liên kết / cập nhật B/L nếu người dùng nhập số vận đơn
      const blNum = document.getElementById('sBlNumber')?.value.trim();
      if (savedId && blNum) {
        const blPayload = {
          invoiceNumber: blNum,
          type: 'BillOfLading',
          shipmentId: savedId,
          supplierId: sType === 'Import' ? supplierId : null,
          customerId: sType === 'Export' ? customerId : null,
          invoiceDate: existingBl?.invoiceDate || new Date().toISOString(),
          totalAmount: 0,
          currency: 'USD',
          paymentTerms: document.getElementById('sFreightTerm')?.value || (payload.deliveryTerm === 'CIF' ? 'Freight Prepaid' : 'Freight Collect'),
          notes: JSON.stringify({
            shippingLine: document.getElementById('sShippingLine')?.value.trim() || '',
            vesselVoyage: document.getElementById('sVesselVoyage')?.value.trim() || '',
            containerNo: document.getElementById('sContainerNo')?.value.trim() || '',
            sealNo: document.getElementById('sSealNo')?.value.trim() || '',
            forwarder: document.getElementById('sForwarder')?.value.trim() || '',
            packagingType: document.getElementById('sPackagingType')?.value.trim() || '',
            packages: parseFloat(document.getElementById('sPackages')?.value) || 0,
            grossWeight: totalGw,
            pol: payload.portOfLoading,
            pod: payload.portOfDischarge,
            status: existingBlMeta.status || 'Original'
          })
        };
        try {
          if (existingBl?.id) {
            await api.put(`/api/invoices/${existingBl.id}`, blPayload);
          } else {
            const blCreated = await api.post('/api/invoices', blPayload);
            if (blCreated?.data) existingBl = blCreated.data;
          }
        } catch { /* ignore */ }
      }

      invalidateTradeCache();
      if (pickerCleanup) pickerCleanup();
      window.appNavigateTo?.('shipment-detail', savedId);
    } catch {
      // api.js đã hiển thị toast lỗi
    } finally {
      isSavingShipment = false;
      if (saveBtn) {
        saveBtn.disabled = false;
        saveBtn.innerHTML = origBtnHtml;
        refreshLucide();
      }
    }
  };

  document.getElementById('btnSaveShipment')?.addEventListener('click', handleSave);

  // Phím tắt Ctrl + S lưu nhanh khi đang mở form
  const onKeySave = (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      if (!document.getElementById('btnSaveShipment')) {
        document.removeEventListener('keydown', onKeySave);
        return;
      }
      e.preventDefault();
      handleSave();
    }
  };
  document.addEventListener('keydown', onKeySave);

  bindPickerEvents();
  updateCalculations();
}
