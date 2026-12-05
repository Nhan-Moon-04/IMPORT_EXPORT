/**
 * IMEX N — Export Document Studio: All 7 Live-Linked Document Renderers
 * 1. DETAIL PACKING LIST (Interactive Spreadsheet — Paste from Excel, Jump to Carton, +N Cartons)
 * 2. PACKING LIST (A4 Paper — inline editable GoodsName / ContractNo / ShippingTerm)
 * 3. COMMERCIAL INVOICE (A4 Paper — inline editable GoodsName / UnitPrice -> live Amount)
 * 4. SALES CONTRACT (A4 Paper — live SAY dollars + inline editable Articles 2, 3, 4)
 * 5. 首頁 (Taiwan Traditional Chinese Summary)
 * 6. PHIEU XUAT KHO (Delivery Note)
 * 7. INPUT (Unified Settings, Party A selector, Party B bank & Delivery Note parameters)
 */
import {
  computeMarks,
  fmtDateEnLong,
  fmtDateVi,
  fmtDateIsoInput,
  fmtDateTwMain,
  fmtDateTwSpaced,
  fmtNum,
  DEFAULT_ARTICLES,
  resolveArticleText
} from './exportPackCalc.js';

export function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// =============================================================================
// 1. DETAIL PACKING LIST (INTERACTIVE WEB EXCEL)
// =============================================================================
export function renderDetailPackingListTab(pack, state, findSpecSuggestion = null) {
  const lots = pack.lots || [];
  const collapsed = state.collapsedLots;
  const dismissedSug = state.dismissedLotSug || new Set();
  const readonlyAttr = state.isCompleted ? 'disabled' : '';

  const lotCardsHtml = lots.length === 0 ? `
    <div class="expk-lot-card" style="padding:36px 20px; text-align:center; color:var(--text-muted);">
      <div style="font-size:14px; font-weight:700; color:var(--text-main); margin-bottom:6px;">Chưa có mặt hàng / lô hàng nào trong Detail Packing List</div>
      <div style="font-size:12.5px; margin-bottom:14px;">Bạn có thể bấm <strong>"+ Thêm dòng hàng"</strong> để chọn sản phẩm trong Giá Bán Ra của khách hàng, <strong>"Đồng bộ từ Lô XK"</strong>, hoặc <strong>"Upload Excel"</strong>.</div>
    </div>
  ` : lots.map((lot, lIdx) => {
    const isCollapsed = collapsed.has(lIdx);
    const cartons = lot.cartons || [];
    const rangeTxt = lot.cartonRangeText || '—';
    const nextEndStart = (pack.maxCartonNo || 0) + 1;

    const rawSug = (!state.isCompleted && typeof findSpecSuggestion === 'function' && !dismissedSug.has(lIdx))
      ? findSpecSuggestion(lot)
      : null;
    const hasMissingSpec = rawSug && (
      (!String(lot.chineseName || '').trim() && String(rawSug.chineseName || '').trim()) ||
      (!String(lot.colorBelt || '').trim() && String(rawSug.colorBelt || '').trim()) ||
      (!String(lot.colorCone || '').trim() && String(rawSug.colorCone || '').trim()) ||
      (!Number(lot.weightPerCone || 0) && Number(rawSug.weightPerCone || 0) > 0)
    );
    const sugParts = hasMissingSpec ? [
      rawSug.chineseName ? `品名: <strong>${esc(rawSug.chineseName)}</strong>` : '',
      rawSug.colorBelt ? `Belt: <strong>${esc(rawSug.colorBelt)}</strong>` : '',
      rawSug.colorCone ? `Cone: <strong>${esc(rawSug.colorCone)}</strong>` : '',
      Number(rawSug.weightPerCone || 0) > 0 ? `W/Cone: <strong>${rawSug.weightPerCone} kg</strong>` : ''
    ].filter(Boolean) : [];

    return `
      <section class="expk-lot-card" data-lot-idx="${lIdx}">
        <div class="expk-lot-head">
          <div class="expk-lot-title-wrap">
            <button type="button" class="expk-btn is-ghost is-sm js-toggle-lot" data-lot-idx="${lIdx}" title="Thu gọn / Mở rộng danh sách thùng" style="padding:0 7px;">
              <i data-lucide="${isCollapsed ? 'chevron-right' : 'chevron-down'}"></i>
            </button>
            <span class="expk-lot-num">Lô ${lIdx + 1}</span>
            <span class="expk-lot-title-text" data-lot-title-display="${lIdx}">${esc(lot.goodsName || `Mặt hàng ${lIdx + 1}`)}</span>
          </div>

          <div class="expk-lot-summary-pills">
            <span class="expk-formula-pill">CTNS: <strong data-lot-range="${lIdx}">${esc(rangeTxt)}</strong></span>
            <span class="expk-formula-pill">Số kiện: <strong data-lot-cnt="${lIdx}">${lot.cartonCount || 0}</strong></span>
            <span class="expk-formula-pill">NW: <strong data-lot-nw="${lIdx}">${fmtNum(lot.totalNetWeight, 2)} kg</strong></span>
            <span class="expk-formula-pill">GW: <strong data-lot-gw="${lIdx}">${fmtNum(lot.totalGrossWeight, 2)} kg</strong></span>
            <span class="expk-formula-pill is-blue">Thành tiền: <strong data-lot-amt="${lIdx}">$${fmtNum(lot.totalAmount, 2)}</strong></span>
          </div>
        </div>

        <!-- Inline Editable Lot Metadata — Spacious 2-Row Grid (syncs live to all 6 sheets) -->
        <div class="expk-lot-meta-grid">
          <div class="expk-meta-fld is-span-2">
            <label>Name of Goods (Liên kết tất cả chứng từ)</label>
            <input type="text" class="js-lot-field" data-lot-idx="${lIdx}" data-field="goodsName" value="${esc(lot.goodsName || '')}" ${readonlyAttr}>
          </div>
          <div class="expk-meta-fld">
            <label style="display:inline-flex; align-items:center; gap:4px;">
              <span>Item Code (SKU)</span>
              <i data-lucide="lock" style="width:11px; height:11px; color:#94a3b8;"></i>
            </label>
            <input type="text" class="is-mono is-locked" value="${esc(lot.itemCode || '')}" readonly tabindex="-1" title="Mã hàng tham chiếu cố định theo Giá Bán Ra — không thể sửa tay">
          </div>
          <div class="expk-meta-fld">
            <label>品名 (Tên tiếng Hoa)</label>
            <input type="text" class="js-lot-field" data-lot-idx="${lIdx}" data-field="chineseName" value="${esc(lot.chineseName || '')}" ${readonlyAttr}>
          </div>
          <div class="expk-meta-fld">
            <label style="display:inline-flex; align-items:center; gap:4px;">
              <span>Đơn giá (USD/kg)</span>
              <i data-lucide="lock" style="width:11px; height:11px; color:#94a3b8;"></i>
            </label>
            <input type="number" step="0.01" class="is-mono is-locked" value="${esc(lot.unitPrice ?? 0)}" readonly tabindex="-1" title="Đơn giá cố định theo Bảng Giá Bán Ra — chỉ thay đổi tại mục Hàng hóa → Giá Bán Ra">
          </div>
          <div class="expk-meta-fld">
            <label>Color Belt (打包帶)</label>
            <input type="text" class="js-lot-field" data-lot-idx="${lIdx}" data-field="colorBelt" value="${esc(lot.colorBelt || '')}" ${readonlyAttr}>
          </div>
          <div class="expk-meta-fld">
            <label>Color Cone (管色)</label>
            <input type="text" class="js-lot-field" data-lot-idx="${lIdx}" data-field="colorCone" value="${esc(lot.colorCone || '')}" ${readonlyAttr}>
          </div>
          <div class="expk-meta-fld">
            <label>Weight/Cone (kg)</label>
            <input type="number" step="0.01" class="js-lot-field is-mono" data-lot-idx="${lIdx}" data-field="weightPerCone" value="${esc(lot.weightPerCone ?? 0)}" ${readonlyAttr}>
          </div>
        </div>

        ${hasMissingSpec ? `
          <div class="expk-spec-hint-bar">
            <div class="expk-spec-hint-left">
              <i data-lucide="sparkles"></i>
              <span>Đã từng xuất mã này cho <strong>${esc(pack.buyerCompanyName || 'khách hàng này')}</strong>${rawSug.sourceContractNo ? ` (${esc(rawSug.sourceContractNo)})` : ''}: ${sugParts.join(' · ')}</span>
            </div>
            <div style="display:flex; align-items:center; gap:6px; flex-shrink:0;">
              <button type="button" class="expk-btn is-sm is-soft js-apply-lot-spec-suggest" data-lot-idx="${lIdx}">
                <i data-lucide="check"></i>
                <span>Điền sẵn thông tin này</span>
              </button>
              <button type="button" class="expk-btn is-sm is-ghost js-dismiss-lot-spec-suggest" data-lot-idx="${lIdx}">Bỏ qua</button>
            </div>
          </div>
        ` : ''}

        <div class="expk-lot-subbar">
          <div class="expk-add-ctns-grp">
            <span style="font-weight:600; color:#475569;">Bổ sung thùng:</span>
            <input type="number" min="1" max="500" value="10" class="expk-inline-input is-mono js-add-ctns-count" data-lot-idx="${lIdx}" style="width:64px; height:29px; text-align:center;" ${readonlyAttr}>
            <button type="button" class="expk-btn is-sm is-soft js-append-ctns-end" data-lot-idx="${lIdx}" title="Thêm thùng đánh số nối tiếp từ #${nextEndStart} trở đi và tự cộng số kiện về lô hàng" ${readonlyAttr}>
              <i data-lucide="plus"></i>
              <span>Nối cuối lô (từ #${nextEndStart})</span>
            </button>
            <button type="button" class="expk-btn is-sm js-append-ctns-renum" data-lot-idx="${lIdx}" title="Thêm thùng vào lô này và tự đánh lại số thứ tự thùng liên tục từ 1 đến hết" ${readonlyAttr}>
              <span>Thêm &amp; đánh lại số</span>
            </button>
            <button type="button" class="expk-btn is-sm js-apply-lot-attrs" data-lot-idx="${lIdx}" title="Áp dụng Color Belt, Color Cone, Weight/Cone ở trên xuống toàn bộ các thùng trong lô này" ${readonlyAttr}>
              <span>Áp màu/ống cho cả lô</span>
            </button>
          </div>
          <div style="display:flex; align-items:center; gap:10px;">
            <span class="expk-paste-inline-hint" title="Hỗ trợ dán 100+ dòng đa cột từ Excel, Ctrl+Shift+↓ chọn hết, Ctrl+D điền xuống, kéo ô vuông xanh góc dưới phải để fill">
              Excel Mode: Ctrl+V · Ctrl+Shift+↓ · Ctrl+D · Kéo ■ góc ô
            </span>
            <button type="button" class="expk-btn is-sm is-danger js-delete-lot" data-lot-idx="${lIdx}" ${readonlyAttr}>
              <i data-lucide="trash-2"></i>
              <span>Xóa lô</span>
            </button>
          </div>
        </div>

        ${isCollapsed ? '' : `
          <div class="expk-grid-scroll">
            <table class="expk-grid-tbl">
              <thead>
                <tr>
                  <th style="width:48px;">#</th>
                  <th style="width:105px;">CARTON NO.</th>
                  <th style="width:130px;">NET WEIGHT (kg)</th>
                  <th style="width:130px;">GROSS WEIGHT (kg)</th>
                  <th style="width:125px;">COLOR BELT</th>
                  <th style="width:125px;">COLOR CONE</th>
                  <th style="width:115px;">WEIGHT/CONE</th>
                  <th style="width:44px;">Xóa</th>
                </tr>
              </thead>
              <tbody>
                ${cartons.length === 0 ? `
                  <tr><td colspan="8" style="padding:18px; color:var(--text-muted);">Chưa có thùng hàng nào — nhập số thùng ở thanh trên rồi bấm <strong>Nối cuối lô</strong>.</td></tr>
                ` : cartons.map((ct, cIdx) => {
                  const nwEmpty = !Number(ct.netWeight);
                  const gwEmpty = !Number(ct.grossWeight);
                  return `
                    <tr data-lot-idx="${lIdx}" data-ctn-idx="${cIdx}" data-carton-no="${ct.cartonNo}">
                      <td style="color:var(--text-muted); font-family:var(--font-mono); font-size:11.5px;">${cIdx + 1}</td>
                      <td class="expk-cell-td" data-lot-idx="${lIdx}" data-row="${cIdx}" data-col="0">
                        <input type="number" min="1" class="expk-cell-in js-ctn-in" data-lot-idx="${lIdx}" data-ctn-idx="${cIdx}" data-col="0" data-field="cartonNo" value="${esc(ct.cartonNo)}" ${readonlyAttr}>
                      </td>
                      <td class="expk-cell-td" data-lot-idx="${lIdx}" data-row="${cIdx}" data-col="1">
                        <input type="number" step="0.01" class="expk-cell-in js-ctn-in ${nwEmpty ? 'is-empty-weight' : ''}" data-lot-idx="${lIdx}" data-ctn-idx="${cIdx}" data-col="1" data-field="netWeight" value="${ct.netWeight ? esc(ct.netWeight) : ''}" placeholder="0.00" ${readonlyAttr}>
                      </td>
                      <td class="expk-cell-td" data-lot-idx="${lIdx}" data-row="${cIdx}" data-col="2">
                        <input type="number" step="0.01" class="expk-cell-in js-ctn-in ${gwEmpty ? 'is-empty-weight' : ''}" data-lot-idx="${lIdx}" data-ctn-idx="${cIdx}" data-col="2" data-field="grossWeight" value="${ct.grossWeight ? esc(ct.grossWeight) : ''}" placeholder="0.00" ${readonlyAttr}>
                      </td>
                      <td class="expk-cell-td" data-lot-idx="${lIdx}" data-row="${cIdx}" data-col="3">
                        <input type="text" class="expk-cell-in is-text js-ctn-in" data-lot-idx="${lIdx}" data-ctn-idx="${cIdx}" data-col="3" data-field="colorBelt" value="${esc(ct.colorBelt ?? lot.colorBelt ?? '')}" ${readonlyAttr}>
                      </td>
                      <td class="expk-cell-td" data-lot-idx="${lIdx}" data-row="${cIdx}" data-col="4">
                        <input type="text" class="expk-cell-in is-text js-ctn-in" data-lot-idx="${lIdx}" data-ctn-idx="${cIdx}" data-col="4" data-field="colorCone" value="${esc(ct.colorCone ?? lot.colorCone ?? '')}" ${readonlyAttr}>
                      </td>
                      <td class="expk-cell-td" data-lot-idx="${lIdx}" data-row="${cIdx}" data-col="5">
                        <input type="number" step="0.01" class="expk-cell-in js-ctn-in" data-lot-idx="${lIdx}" data-ctn-idx="${cIdx}" data-col="5" data-field="weightPerCone" value="${esc(ct.weightPerCone ?? lot.weightPerCone ?? 0)}" ${readonlyAttr}>
                      </td>
                      <td>
                        <button type="button" class="expk-row-del js-del-ctn" data-lot-idx="${lIdx}" data-ctn-idx="${cIdx}" title="Xóa thùng #${ct.cartonNo}" ${readonlyAttr}>×</button>
                      </td>
                    </tr>
                  `;
                }).join('')}
              </tbody>
              <tfoot>
                <tr>
                  <td>TỔNG</td>
                  <td data-lot-foot-cnt="${lIdx}">${lot.cartonCount || 0} thùng</td>
                  <td data-lot-foot-nw="${lIdx}">${fmtNum(lot.totalNetWeight, 2)}</td>
                  <td data-lot-foot-gw="${lIdx}">${fmtNum(lot.totalGrossWeight, 2)}</td>
                  <td colspan="2">Đơn giá: $${fmtNum(lot.unitPrice, 2)} / kg</td>
                  <td colspan="2" class="is-foot-amt" data-lot-foot-amt="${lIdx}">$${fmtNum(lot.totalAmount, 2)}</td>
                </tr>
              </tfoot>
            </table>
          </div>
          <div class="expk-excel-statusbar" data-lot-sel-status="${lIdx}"></div>
        `}
      </section>
    `;
  }).join('');

  return `
    <div class="expk-dpl-toolbar">
      <div class="expk-dpl-tools-left">
        <button type="button" class="expk-btn is-primary is-sm" id="expkBtnAddLot" ${readonlyAttr}>
          <i data-lucide="plus"></i>
          <span>Thêm dòng hàng</span>
        </button>
        <button type="button" class="expk-btn is-sm" id="expkBtnSyncItems" ${readonlyAttr} title="Đồng bộ danh sách sản phẩm & số kiện từ mục Hàng hóa của Lô xuất khẩu">
          <i data-lucide="refresh-cw"></i>
          <span>Đồng bộ từ Lô XK</span>
        </button>
        <button type="button" class="expk-btn is-sm" id="expkBtnToggleAll">
          <i data-lucide="chevrons-up-down"></i>
          <span>${collapsed.size >= lots.length && lots.length > 0 ? 'Mở rộng tất cả' : 'Thu gọn tất cả'}</span>
        </button>
        <span class="expk-toolbar-sep"></span>
        <div class="expk-tare-locked" title="Chức năng tạm khóa — vui lòng nhập hoặc dán Gross Weight thực tế theo từng thùng">
          <i data-lucide="lock" style="width:12px; height:12px; color:#94a3b8;"></i>
          <span style="font-size:12px; color:#94a3b8; font-weight:500;">Vỏ (kg):</span>
          <input type="number" step="0.1" min="0" value="1.2" id="expkTareDiff" class="expk-inline-input is-mono" style="width:58px; height:29px; text-align:center; background:#f1f5f9; color:#94a3b8; cursor:not-allowed;" disabled tabindex="-1">
          <button type="button" class="expk-btn is-sm" id="expkBtnAutoGross" disabled title="Chức năng tạm khóa">
            <span>Tự tính GW</span>
          </button>
        </div>
      </div>

      <div class="expk-dpl-tools-right">
        <input type="number" min="1" id="expkJumpCartonInput" class="expk-inline-input is-mono" style="width:128px; height:29px;" placeholder="Tìm thùng số...">
        <button type="button" class="expk-btn is-sm" id="expkBtnJumpCarton">
          <i data-lucide="search"></i>
          <span>Đi tới</span>
        </button>
      </div>
    </div>

    ${lotCardsHtml}
  `;
}

// =============================================================================
// 2. PACKING LIST (A4 LIVE LINKED DOCUMENT)
// =============================================================================
export function renderPackingListTab(pack, seller, state) {
  const marks = computeMarks(pack, seller);
  const lots = pack.lots || [];
  const dis = state.isCompleted ? 'disabled' : '';
  return `
    <div class="expk-paper-stage">
      <div class="expk-paper">
        <div class="expk-doc-company">
          <h2>${esc(seller.companyName || 'HIEP LOI CO., LTD')}</h2>
          <p>${esc(seller.addressLine1 || '')}</p>
          <p>${esc(seller.addressLine2 || '')}</p>
        </div>
        <div class="expk-doc-telfax">
          TEL: ${esc(seller.tel || '')}<br>
          FAX: ${esc(seller.fax || '')}
        </div>

        <div class="expk-doc-title">PACKING LIST</div>

        <div class="expk-doc-meta-row">
          <div>
            <strong>PACKING LIST NO.:</strong>
            <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="contractNo" value="${esc(pack.contractNo || '')}" style="font-weight:700; width:210px;" ${dis}>
          </div>
          <div>
            <strong>DATE:</strong> <strong>${esc(fmtDateEnLong(pack.documentDate))}</strong>
          </div>
        </div>

        <div style="margin:10px 0;">
          <div><strong>Shipped by: ${esc(seller.companyName || '')}</strong></div>
          <div>${esc(seller.addressLine1 || '')}</div>
          <div>${esc(seller.addressLine2 || '')}</div>
        </div>

        <div style="margin:12px 0;">
          <div><strong>Messrs: ${esc(pack.buyerCompanyName || '—')}</strong></div>
          <div>${esc(pack.buyerAddress || '')}</div>
          <div>TEL: ${esc(pack.buyerTel || '')} &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; FAX: ${esc(pack.buyerFax || '')}</div>
        </div>

        <div class="expk-doc-meta-row" style="margin:12px 0;">
          <div><strong>From:</strong> <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="portOfLoading" value="${esc(pack.portOfLoading || '')}" style="font-weight:700; width:240px;" ${dis}></div>
          <div><strong>To:</strong> <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="portOfDestination" value="${esc(pack.portOfDestination || '')}" style="font-weight:700; width:240px;" ${dis}></div>
        </div>

        <table class="expk-doc-table">
          <thead>
            <tr>
              <th style="width:18%;">Marks &amp; Numbers</th>
              <th style="width:42%;">Description of Goods</th>
              <th style="width:13%;">No of Pkg<br>(CARTONS)</th>
              <th style="width:13.5%;">Net.W<br>(KGS)</th>
              <th style="width:13.5%;">Gross.W<br>(KGS)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="is-center" style="font-weight:700;">${esc(marks.line1)}</td>
              <td rowspan="2" class="is-center" style="font-weight:700;">
                <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="commodityHeader" value="${esc(pack.commodityHeader || '100% POLYESTER YARN')}" style="text-align:center; font-weight:700; width:95%;" ${dis}>
              </td>
              <td rowspan="2" colspan="3" class="is-center" style="font-weight:700;">
                <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="shippingTerm" value="${esc(pack.shippingTerm || '')}" style="text-align:center; font-weight:700; width:95%;" ${dis}>
              </td>
            </tr>
            <tr>
              <td class="is-center" style="font-weight:700;">${esc(marks.line2)}</td>
            </tr>
            ${lots.map((lot, i) => `
              <tr>
                <td></td>
                <td>
                  <input type="text" class="expk-doc-inline-edit js-lot-field" data-lot-idx="${i}" data-field="goodsName" value="${esc(lot.goodsName || '')}" style="width:100%;" ${dis}>
                </td>
                <td class="is-center" style="font-family:var(--font-mono);">${Number(lot.cartonCount || 0).toLocaleString('en-US')}</td>
                <td class="is-num">${fmtNum(lot.totalNetWeight, 2)}</td>
                <td class="is-num">${fmtNum(lot.totalGrossWeight, 2)}</td>
              </tr>
            `).join('')}
            <tr class="is-total">
              <td></td>
              <td class="is-center">TOTAL:</td>
              <td class="is-center" style="font-family:var(--font-mono);">${Number(pack.totalCartons || 0).toLocaleString('en-US')}</td>
              <td class="is-num">${fmtNum(pack.totalNetWeight, 2)}</td>
              <td class="is-num">${fmtNum(pack.totalGrossWeight, 2)}</td>
            </tr>
            <tr>
              <td colspan="5" style="border-left:none; border-right:none; padding:12px 18px;">
                <div style="display:grid; grid-template-columns:160px 140px; gap:4px 12px; justify-content:center; font-weight:700;">
                  <div style="text-align:right;">Package:</div><div style="font-family:var(--font-mono);">${Number(pack.totalCartons || 0).toLocaleString('en-US')} CARTONS</div>
                  <div style="text-align:right;">Net Weight:</div><div style="font-family:var(--font-mono);">${fmtNum(pack.totalNetWeight, 2)} KGS</div>
                  <div style="text-align:right;">Gross Weight:</div><div style="font-family:var(--font-mono);">${fmtNum(pack.totalGrossWeight, 2)} KGS</div>
                </div>
              </td>
            </tr>
          </tbody>
        </table>

        <div class="expk-sign-row" style="justify-content:flex-end; padding-right:48px;">
          <div>${esc(seller.companyName || 'HIEP LOI CO., LTD')}</div>
        </div>
      </div>
    </div>
  `;
}

// =============================================================================
// 3. COMMERCIAL INVOICE (A4 LIVE LINKED DOCUMENT)
// =============================================================================
export function renderInvoiceTab(pack, seller, state) {
  const marks = computeMarks(pack, seller);
  const lots = pack.lots || [];
  const dis = state.isCompleted ? 'disabled' : '';
  return `
    <div class="expk-paper-stage">
      <div class="expk-paper">
        <div class="expk-doc-company">
          <h2>${esc(seller.companyName || 'HIEP LOI CO., LTD')}</h2>
          <p>${esc(seller.addressLine1 || '')}</p>
          <p>${esc(seller.addressLine2 || '')}</p>
        </div>
        <div class="expk-doc-telfax">
          TEL: ${esc(seller.tel || '')}<br>
          FAX: ${esc(seller.fax || '')}
        </div>

        <div class="expk-doc-title">COMMERCIAL INVOICE</div>

        <div class="expk-doc-meta-row">
          <div>
            <strong>INVOICE NO.:</strong>
            <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="contractNo" value="${esc(pack.contractNo || '')}" style="font-weight:700; width:210px;" ${dis}>
          </div>
          <div>
            <strong>Date:</strong> <strong>${esc(fmtDateEnLong(pack.documentDate))}</strong>
          </div>
        </div>

        <div style="margin:10px 0;">
          <div><strong>Shipped by: ${esc(seller.companyName || '')}</strong></div>
          <div>${esc(seller.addressLine1 || '')}</div>
          <div>${esc(seller.addressLine2 || '')}</div>
        </div>

        <div style="margin:12px 0;">
          <div><strong>Messrs: ${esc(pack.buyerCompanyName || '—')}</strong></div>
          <div>${esc(pack.buyerAddress || '')}</div>
          <div>TEL: ${esc(pack.buyerTel || '')} &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; FAX: ${esc(pack.buyerFax || '')}</div>
        </div>

        <div class="expk-doc-meta-row" style="margin:12px 0;">
          <div><strong>From:</strong> <strong>${esc(pack.portOfLoading || '')}</strong></div>
          <div><strong>To:</strong> <strong>${esc(pack.portOfDestination || '')}</strong></div>
        </div>

        <table class="expk-doc-table">
          <thead>
            <tr>
              <th style="width:18%;">Marks &amp; Numbers</th>
              <th style="width:40%;">Description of Goods</th>
              <th style="width:14%;">Quantity<br>(KGS)</th>
              <th style="width:13%;">Unit Price<br>(USD)</th>
              <th style="width:15%;">Amount<br>(USD)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="is-center" style="font-weight:700;">${esc(marks.line1)}</td>
              <td rowspan="2" class="is-center" style="font-weight:700;">${esc(pack.commodityHeader || '100% POLYESTER YARN')}</td>
              <td rowspan="2" colspan="3" class="is-center" style="font-weight:700;">${esc(pack.shippingTerm || '')}</td>
            </tr>
            <tr>
              <td class="is-center" style="font-weight:700;">${esc(marks.line2)}</td>
            </tr>
            ${lots.map((lot, i) => `
              <tr>
                <td></td>
                <td>
                  <input type="text" class="expk-doc-inline-edit js-lot-field" data-lot-idx="${i}" data-field="goodsName" value="${esc(lot.goodsName || '')}" style="width:100%;" ${dis}>
                </td>
                <td class="is-num">${fmtNum(lot.totalNetWeight, 2)}</td>
                <td class="is-num" title="Đơn giá cố định theo Bảng Giá Bán Ra">${fmtNum(lot.unitPrice, 2)}</td>
                <td class="is-num" data-doc-lot-amt="${i}">${fmtNum(lot.totalAmount, 3)}</td>
              </tr>
            `).join('')}
            <tr class="is-total">
              <td></td>
              <td class="is-center">TOTAL:</td>
              <td class="is-num">${fmtNum(pack.totalNetWeight, 2)}</td>
              <td class="is-center">KGS</td>
              <td class="is-num" data-doc-grand-amt>${fmtNum(pack.totalAmount, 2)}</td>
            </tr>
          </tbody>
        </table>

        <div class="expk-sign-row" style="justify-content:flex-end; padding-right:48px;">
          <div>${esc(seller.companyName || 'HIEP LOI CO., LTD')}</div>
        </div>
      </div>
    </div>
  `;
}

// =============================================================================
// 4. SALES CONTRACT (A4 LIVE LINKED DOCUMENT + INLINE EDITABLE ARTICLES 2/3/4)
// =============================================================================
export function renderSalesContractTab(pack, seller, state) {
  const marks = computeMarks(pack, seller);
  const lots = pack.lots || [];
  const dis = state.isCompleted ? 'disabled' : '';
  const sellerShortAddr = seller.shortAddress || [seller.addressLine1, seller.addressLine2].filter(Boolean).join(' ');
  const sellerBankFull = [seller.bankName, seller.bankAddress].filter(Boolean).join(', ');
  const buyerBankFull = [pack.buyerBankName, pack.buyerBankAddress].filter(Boolean).join(', ');

  const art2Title = pack.art2Title || DEFAULT_ARTICLES.art2Title;
  const art2Body = resolveArticleText(pack.art2Body, DEFAULT_ARTICLES.art2Body, pack, seller);
  const art3Title = pack.art3Title || DEFAULT_ARTICLES.art3Title;
  const art3Body = resolveArticleText(pack.art3Body, DEFAULT_ARTICLES.art3Body, pack, seller);
  const art4Title = pack.art4Title || DEFAULT_ARTICLES.art4Title;
  const art4Body = resolveArticleText(pack.art4Body, DEFAULT_ARTICLES.art4Body, pack, seller);

  return `
    <div class="expk-paper-stage">
      <div class="expk-paper">
        <div class="expk-doc-title" style="margin-top:0;">SALES CONTRACT</div>

        <div class="expk-doc-meta-row" style="margin-bottom:14px;">
          <div>
            <strong>CONTRACT NO.:</strong>
            <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="contractNo" value="${esc(pack.contractNo || '')}" style="font-weight:700; width:220px;" ${dis}>
          </div>
          <div>
            <strong>Date:</strong> <strong>${esc(fmtDateEnLong(pack.documentDate))}</strong>
          </div>
        </div>

        <div class="expk-party-grid">
          <strong>Party A:</strong><strong>${esc(seller.companyName || 'HIEP LOI CO., LTD')}</strong>
          <span>Address:</span><span>${esc(sellerShortAddr)}</span>
          <span>TEL:</span><span>${esc(seller.tel || '')} &nbsp;&nbsp;&nbsp; FAX: ${esc(seller.fax || '')}</span>
          <span>Account:</span><strong>${esc(seller.bankAccount || '')}</strong>
          <span>Bank:</span><strong>${esc(sellerBankFull)}</strong>
          <span>Represented:</span><strong>${esc(seller.representative || '')}</strong>
        </div>
        <div style="font-style:italic; font-weight:700; margin-bottom:12px;">Hereinafter Called The Seller</div>

        <div class="expk-party-grid">
          <strong>Party B:</strong><strong>${esc(pack.buyerCompanyName || '—')}</strong>
          <span>Address:</span><span>${esc(pack.buyerAddress || '')}</span>
          <span>TEL:</span><span>${esc(pack.buyerTel || '')} &nbsp;&nbsp;&nbsp; FAX: ${esc(pack.buyerFax || '')}</span>
          <span>Account:</span><strong>${esc(pack.buyerBankAccount || '')}</strong>
          <span>Bank:</span><strong>${esc(buyerBankFull)}</strong>
          <span>Represented:</span><strong>${esc(pack.buyerRepresentative || '')}</strong>
        </div>
        <div style="font-style:italic; font-weight:700; margin-bottom:10px;">Hereinafter Called The Buyer</div>

        <p style="margin:8px 0;">
          This contract is made between the buyer and the seller, where by the buyer agrees to buy and the seller
          agrees to sell the under mentioned commodities according to the term and conditions stipulated as follow:
        </p>

        <div style="margin:8px 0 4px;">
          <strong style="text-decoration:underline;">Article 1:</strong>&nbsp;&nbsp;<strong>Commodity- Quantity- Unit price- Amount</strong>
        </div>

        <table class="expk-doc-table">
          <thead>
            <tr>
              <th style="width:16%;">MARKS.</th>
              <th style="width:38%;">DESCRIPTION OF GOODS</th>
              <th style="width:12%;">Q'TY</th>
              <th style="width:8%;">UNIT</th>
              <th style="width:12%;">U.PRICE(USD)</th>
              <th style="width:14%;">AMOUNT(USD)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td class="is-center" style="font-weight:700;">${esc(marks.line1)}</td>
              <td rowspan="2" class="is-center" style="font-weight:700;">${esc(pack.commodityHeader || '100% Polyester yarn')}</td>
              <td rowspan="2" colspan="4" class="is-center" style="font-weight:700;">${esc(pack.shippingTerm || '')}</td>
            </tr>
            <tr>
              <td class="is-center" style="font-weight:700;">${esc(marks.line2)}</td>
            </tr>
            ${lots.map((lot, i) => `
              <tr>
                <td></td>
                <td>
                  <input type="text" class="expk-doc-inline-edit js-lot-field" data-lot-idx="${i}" data-field="goodsName" value="${esc(lot.goodsName || '')}" style="width:100%;" ${dis}>
                </td>
                <td class="is-num">${fmtNum(lot.totalNetWeight, 2)}</td>
                <td class="is-center">KGS</td>
                <td class="is-num" title="Đơn giá cố định theo Bảng Giá Bán Ra">${fmtNum(lot.unitPrice, 2)}</td>
                <td class="is-num" data-doc-lot-amt="${i}">${fmtNum(lot.totalAmount, 2)}</td>
              </tr>
            `).join('')}
            <tr class="is-total">
              <td></td>
              <td class="is-center">TOTAL:</td>
              <td class="is-num">${fmtNum(pack.totalNetWeight, 2)}</td>
              <td class="is-center">KGS</td>
              <td></td>
              <td class="is-num" data-doc-grand-amt>${fmtNum(pack.totalAmount, 2)}</td>
            </tr>
          </tbody>
        </table>

        <div style="margin:10px 0 14px; font-weight:700; font-size:12.5px;">
          <span>Say:</span>&nbsp;&nbsp;<span data-doc-say-text>${esc(pack.sayAmountText || '')}</span>
        </div>

        <div class="expk-article-box">
          <div>
            <strong>Article 2:</strong>&nbsp;
            <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="art2Title" value="${esc(art2Title)}" style="font-weight:700; width:240px;" ${dis}>
          </div>
          <textarea rows="2" class="js-pack-field" data-field="art2Body" ${dis}>${esc(art2Body)}</textarea>
        </div>

        <div class="expk-article-box">
          <div>
            <strong>Article 3:</strong>&nbsp;
            <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="art3Title" value="${esc(art3Title)}" style="font-weight:700; width:240px;" ${dis}>
          </div>
          <textarea rows="4" class="js-pack-field" data-field="art3Body" ${dis}>${esc(art3Body)}</textarea>
        </div>

        <div class="expk-article-box">
          <div>
            <strong>Article 4:</strong>&nbsp;
            <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="art4Title" value="${esc(art4Title)}" style="font-weight:700; width:240px;" ${dis}>
          </div>
          <textarea rows="4" class="js-pack-field" data-field="art4Body" ${dis}>${esc(art4Body)}</textarea>
        </div>

        ${pack.customerId && !state.isCompleted ? `
          <div class="expk-no-print" style="margin-top:12px; display:flex; justify-content:flex-end;">
            <button type="button" class="expk-btn is-sm" id="expkBtnSaveTermsToCustomer">
              <i data-lucide="bookmark-check"></i>
              <span>Lưu bộ điều khoản này làm mặc định cho khách hàng ${esc(pack.buyerCompanyName || '')}</span>
            </button>
          </div>
        ` : ''}

        <div class="expk-sign-row">
          <div>${esc(seller.companyName || 'HIEP LOI CO., LTD')}</div>
          <div>${esc(pack.buyerCompanyName || 'PARTY B')}</div>
        </div>
      </div>
    </div>
  `;
}

// =============================================================================
// 5. 首頁 (TAIWAN TRADITIONAL CHINESE SHEET)
// =============================================================================
export function renderTaiwanSheetTab(pack, seller) {
  const lots = pack.lots || [];
  const sailDate = pack.sailingDate || pack.documentDate;
  return `
    <div class="expk-paper-stage">
      <div class="expk-paper is-landscape">
        <div style="text-align:center; font-size:22px; font-weight:800; letter-spacing:0.06em; margin-bottom:10px;">
          ${esc(seller.companyNameCn || '越南協利撚線有限公司')}
        </div>

        <div class="expk-doc-meta-row" style="margin-bottom:12px; font-size:13px;">
          <div><strong>走船:</strong> ${esc(fmtDateTwSpaced(sailDate))}</div>
          <div style="font-size:17px; font-weight:700;">${esc(fmtDateTwMain(pack.documentDate))}</div>
          <div><strong>裝櫃:</strong> ${esc(fmtDateTwSpaced(pack.packingDate))}</div>
        </div>

        <table class="expk-doc-table">
          <thead>
            <tr>
              <th>序號</th>
              <th>品名</th>
              <th>批號</th>
              <th>打包帶</th>
              <th>管色/規格</th>
              <th>淨重</th>
              <th>毛重</th>
              <th>編號</th>
              <th>箱數</th>
              <th>管重(公斤)</th>
            </tr>
          </thead>
          <tbody>
            ${lots.map((lot, i) => `
              <tr>
                <td class="is-center">${i + 1}</td>
                <td class="is-center">${esc(lot.chineseName || '')}</td>
                <td class="is-center" style="font-family:var(--font-mono);">${esc(lot.itemCode || '')}</td>
                <td class="is-center">${esc(lot.colorBelt || '')}</td>
                <td class="is-center">${esc(lot.colorCone || '')}</td>
                <td class="is-num">${fmtNum(lot.totalNetWeight, 2)}</td>
                <td class="is-num">${fmtNum(lot.totalGrossWeight, 2)}</td>
                <td class="is-center" style="font-family:var(--font-mono);">${lot.cartonRangeText ? `(${esc(lot.cartonRangeText)})` : ''}</td>
                <td class="is-center" style="font-family:var(--font-mono);">${Number(lot.cartonCount || 0).toLocaleString('en-US')}</td>
                <td class="is-num">${fmtNum(lot.weightPerCone || 0, 2)}</td>
              </tr>
            `).join('')}
            <tr class="is-total">
              <td colspan="5" class="is-center">合計 :</td>
              <td class="is-num">${fmtNum(pack.totalNetWeight, 2)}</td>
              <td class="is-num">${fmtNum(pack.totalGrossWeight, 2)}</td>
              <td></td>
              <td class="is-center" style="font-family:var(--font-mono);">${Number(pack.totalCartons || 0).toLocaleString('en-US')}</td>
              <td></td>
            </tr>
          </tbody>
        </table>

        <div style="display:flex; justify-content:center; gap:30px; font-weight:700; margin:10px 0 22px; font-size:13px;">
          <span>實際數量 :</span>
          <span>淨重 ${fmtNum(pack.totalNetWeight, 2)} KG</span>
          <span>毛重 ${fmtNum(pack.totalGrossWeight, 2)} KG</span>
        </div>

        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:24px; padding:0 24px; font-size:13px;">
          <div>
            <div style="font-weight:700; margin-bottom:6px;">備註欄 :</div>
            <div style="margin-left:18px;">櫃號: <strong style="font-family:var(--font-mono);">${esc(pack.containerNo || '')}</strong></div>
            <div style="margin-left:18px; margin-top:4px;">封條: <strong style="font-family:var(--font-mono);">${esc(pack.sealNo || '')}</strong></div>
          </div>
          <div style="min-width:260px;">
            <strong>筆記:</strong>
          </div>
        </div>
      </div>
    </div>
  `;
}

// =============================================================================
// 6. PHIEU XUAT KHO (DELIVERY NOTE)
// =============================================================================
export function renderDeliveryNoteTab(pack, seller, state) {
  const lots = pack.lots || [];
  const dis = state.isCompleted ? 'disabled' : '';
  return `
    <div class="expk-paper-stage">
      <div class="expk-paper">
        <div class="expk-dn-top">
          <div class="expk-dn-box">
            <div><strong>SHIPPER (SELLER) : ${esc(seller.companyName || '')}</strong></div>
            <div>TAX CODE: <strong>${esc(seller.taxCode || '')}</strong></div>
            <div>ADDRESS: ${esc(seller.addressLine1 || '')} ${esc(seller.addressLine2 || '')}</div>
            <div>TEL: ${esc(seller.tel || '')} &nbsp;&nbsp; FAX: ${esc(seller.fax || '')}</div>
          </div>
          <div class="expk-dn-box">
            <div style="font-size:18px; font-weight:800; text-align:center; margin-bottom:6px;">DELIVERY NOTE</div>
            <div><strong>DELIVERY NOTE NO:</strong> <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="deliveryNoteNo" value="${esc(pack.deliveryNoteNo || '')}" style="width:120px;" ${dis}></div>
            <div style="margin-top:4px;"><strong>DATE:</strong> <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="deliveryDate" value="${esc(pack.deliveryDate || fmtDateVi(pack.documentDate))}" style="width:120px;" ${dis}></div>
            <div style="margin-top:4px;"><strong>PO NO.:</strong> <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="poNo" value="${esc(pack.poNo || '')}" style="width:120px;" ${dis}></div>
          </div>
        </div>

        <div class="expk-dn-top">
          <div class="expk-dn-box">
            <div><strong>DELIVER TO:</strong></div>
            <div>Customer Name: ${esc(pack.deliveryCustomerName || pack.buyerCompanyName || '')}</div>
            <div>TAX CODE: ${esc(pack.deliveryTaxCode || '')}</div>
            <div>Customer Address: ${esc(pack.deliveryAddress || pack.buyerAddress || '')}</div>
            <div>Tel: ${esc(pack.deliveryTel || pack.buyerTel || '')} &nbsp;&nbsp; FAX: ${esc(pack.deliveryFax || pack.buyerFax || '')}</div>
          </div>
          <div class="expk-dn-box">
            <div><strong>Shipped by : ${esc(seller.companyName || '')}</strong></div>
            <div style="margin-top:6px;"><strong>Transport by: Truck</strong></div>
            <div style="margin-top:6px;"><strong>LICENSE PLATES:</strong> <input type="text" class="expk-doc-inline-edit js-pack-field" data-field="licensePlate" value="${esc(pack.licensePlate || '')}" style="width:120px;" ${dis}></div>
          </div>
        </div>

        <div style="font-weight:700; text-decoration:underline; margin:12px 0 6px;">I. SHIPMENT DETAIL</div>

        <table class="expk-doc-table">
          <thead>
            <tr>
              <th style="width:5%;">NO</th>
              <th style="width:37%;">Description of Goods</th>
              <th style="width:12%;">PO NO.</th>
              <th style="width:11%;">No of Pkg<br>(carton)</th>
              <th style="width:11%;">Quantity<br>(KGS)</th>
              <th style="width:12%;">Net.W<br>(KGS)</th>
              <th style="width:12%;">Gross.W<br>(KGS)</th>
            </tr>
          </thead>
          <tbody>
            ${lots.map((lot, i) => `
              <tr>
                <td class="is-center">${i + 1}</td>
                <td>${esc(lot.goodsName || '')}</td>
                <td class="is-center" style="font-family:var(--font-mono);">${esc(pack.poNo || '')}</td>
                <td class="is-center" style="font-family:var(--font-mono);">${Number(lot.cartonCount || 0).toLocaleString('en-US')}</td>
                <td class="is-num">${fmtNum(lot.totalNetWeight, 2)}</td>
                <td class="is-num">${fmtNum(lot.totalNetWeight, 2)}</td>
                <td class="is-num">${fmtNum(lot.totalGrossWeight, 2)}</td>
              </tr>
            `).join('')}
            <tr class="is-total">
              <td colspan="3" class="is-center">TOTAL (KGS)</td>
              <td class="is-center" style="font-family:var(--font-mono);">${Number(pack.totalCartons || 0).toLocaleString('en-US')}</td>
              <td class="is-num">${fmtNum(pack.totalNetWeight, 2)}</td>
              <td class="is-num">${fmtNum(pack.totalNetWeight, 2)}</td>
              <td class="is-num">${fmtNum(pack.totalGrossWeight, 2)}</td>
            </tr>
          </tbody>
        </table>

        <div class="expk-sign-row" style="text-decoration:underline;">
          <div>Warehouse keeper</div>
          <div>Prepared by</div>
          <div>Deliverer</div>
          <div>Receiver</div>
        </div>
      </div>
    </div>
  `;
}

// =============================================================================
// 7. INPUT SETTINGS & PARTY A / PARTY B CONTROL PANEL
// =============================================================================
export function renderInputConfigTab(pack, companyProfiles, state) {
  const dis = state.isCompleted ? 'disabled' : '';
  return `
    <div style="display:grid; grid-template-columns:repeat(auto-fit, minmax(360px, 1fr)); gap:16px;">
      <div class="cmp-card">
        <div class="cmp-card-head">
          <span class="cmp-card-title"><i data-lucide="settings-2"></i><span>1. Thông tin chung &amp; Vận tải (INPUT)</span></span>
        </div>
        <div class="cmp-card-body">
          <div class="cmp-field">
            <label class="cmp-label">Hồ sơ Công ty Bên A (Seller / Shipper)</label>
            <div style="display:flex; gap:8px;">
              <select id="expkSelectCompanyProfile" class="cmp-input" style="flex:1;" ${dis}>
                ${(companyProfiles || []).map(cp => `
                  <option value="${esc(cp.id)}" ${cp.id === pack.companyProfileId ? 'selected' : ''}>
                    ${esc(cp.companyName)} ${cp.taxCode ? `(MST: ${esc(cp.taxCode)})` : ''} ${cp.isDefault ? '★ Mặc định' : ''}
                  </option>
                `).join('')}
              </select>
              <button type="button" class="expk-btn" id="expkBtnManageCompany" title="Mở trang quản lý Công ty Bên A">Sửa Bên A</button>
            </div>
          </div>

          <div class="cmp-grid-2">
            <div class="cmp-field">
              <label class="cmp-label">Mã chứng từ chung (Contract / Inv / PL No.)</label>
              <input type="text" class="cmp-input is-mono js-pack-field" data-field="contractNo" value="${esc(pack.contractNo || '')}" ${dis}>
            </div>
            <div class="cmp-field">
              <label class="cmp-label">Tiêu đề nhóm hàng (Commodity Header)</label>
              <input type="text" class="cmp-input js-pack-field" data-field="commodityHeader" value="${esc(pack.commodityHeader || '100% POLYESTER YARN')}" ${dis}>
            </div>
          </div>

          <div class="cmp-grid-3">
            <div class="cmp-field">
              <label class="cmp-label">Ngày chứng từ (C6)</label>
              <input type="date" class="cmp-input js-pack-date" data-field="documentDate" value="${esc(fmtDateIsoInput(pack.documentDate))}" ${dis}>
            </div>
            <div class="cmp-field">
              <label class="cmp-label">Ngày đóng hàng — 裝櫃 (C10)</label>
              <input type="date" class="cmp-input js-pack-date" data-field="packingDate" value="${esc(fmtDateIsoInput(pack.packingDate))}" ${dis}>
            </div>
            <div class="cmp-field">
              <label class="cmp-label">Ngày tàu chạy — 走船</label>
              <input type="date" class="cmp-input js-pack-date" data-field="sailingDate" value="${esc(fmtDateIsoInput(pack.sailingDate))}" ${dis}>
            </div>
          </div>

          <div class="cmp-grid-2">
            <div class="cmp-field">
              <label class="cmp-label">Cảng đi (Port of Loading — C7)</label>
              <input type="text" class="cmp-input js-pack-field" data-field="portOfLoading" value="${esc(pack.portOfLoading || '')}" ${dis}>
            </div>
            <div class="cmp-field">
              <label class="cmp-label">Cảng đến (Port of Destination — F7)</label>
              <input type="text" class="cmp-input js-pack-field" data-field="portOfDestination" value="${esc(pack.portOfDestination || '')}" ${dis}>
            </div>
          </div>

          <div class="cmp-grid-3">
            <div class="cmp-field">
              <label class="cmp-label">Shipping Term (C8)</label>
              <input type="text" class="cmp-input js-pack-field" data-field="shippingTerm" value="${esc(pack.shippingTerm || '')}" ${dis}>
            </div>
            <div class="cmp-field">
              <label class="cmp-label">Container No. (櫃號 — F8)</label>
              <input type="text" class="cmp-input is-mono js-pack-field" data-field="containerNo" value="${esc(pack.containerNo || '')}" ${dis}>
            </div>
            <div class="cmp-field">
              <label class="cmp-label">Seal No. (封條 — C9)</label>
              <input type="text" class="cmp-input is-mono js-pack-field" data-field="sealNo" value="${esc(pack.sealNo || '')}" ${dis}>
            </div>
          </div>

          <div class="cmp-grid-3">
            <div class="cmp-field">
              <label class="cmp-label">Shipping Mark (H.L)</label>
              <input type="text" class="cmp-input is-mono js-pack-field" data-field="marksPrefix" value="${esc(pack.marksPrefix || 'H.L')}" ${dis}>
            </div>
            <div class="cmp-field">
              <label class="cmp-label">N/M Pkg/No (F9 — bỏ trống = ẩn)</label>
              <input type="text" class="cmp-input is-mono js-pack-field" data-field="nmPkgNo" value="${esc(pack.nmPkgNo || '')}" ${dis}>
            </div>
            <div class="cmp-field" style="justify-content:flex-end;">
              <label style="display:inline-flex; align-items:center; gap:7px; font-size:12.5px; font-weight:600; cursor:pointer; height:36px;">
                <input type="checkbox" class="js-pack-bool" data-field="hideCno" ${pack.hideCno ? 'checked' : ''} ${dis}>
                <span>Ẩn dòng C/NO:1-N (F10)</span>
              </label>
            </div>
          </div>
        </div>
      </div>

      <div class="cmp-card">
        <div class="cmp-card-head">
          <span class="cmp-card-title"><i data-lucide="building-2"></i><span>2. Người nhận — Party B (Sales Contract / Invoice / PL)</span></span>
          ${pack.customerId && !state.isCompleted ? `
            <button type="button" class="expk-btn is-sm" id="expkBtnSyncBuyer">
              <i data-lucide="refresh-cw"></i>
              <span>Đồng bộ từ Khách hàng</span>
            </button>
          ` : ''}
        </div>
        <div class="cmp-card-body">
          <div class="cmp-field">
            <label class="cmp-label">Tên Công ty Bên B (Messrs / Buyer)</label>
            <input type="text" class="cmp-input js-pack-field" data-field="buyerCompanyName" value="${esc(pack.buyerCompanyName || '')}" ${dis}>
          </div>
          <div class="cmp-field">
            <label class="cmp-label">Địa chỉ Bên B</label>
            <input type="text" class="cmp-input js-pack-field" data-field="buyerAddress" value="${esc(pack.buyerAddress || '')}" ${dis}>
          </div>
          <div class="cmp-grid-3">
            <div class="cmp-field">
              <label class="cmp-label">TEL</label>
              <input type="text" class="cmp-input is-mono js-pack-field" data-field="buyerTel" value="${esc(pack.buyerTel || '')}" ${dis}>
            </div>
            <div class="cmp-field">
              <label class="cmp-label">FAX</label>
              <input type="text" class="cmp-input is-mono js-pack-field" data-field="buyerFax" value="${esc(pack.buyerFax || '')}" ${dis}>
            </div>
            <div class="cmp-field">
              <label class="cmp-label">Represented (Người ký)</label>
              <input type="text" class="cmp-input js-pack-field" data-field="buyerRepresentative" value="${esc(pack.buyerRepresentative || '')}" ${dis}>
            </div>
          </div>
          <div class="cmp-grid-2">
            <div class="cmp-field">
              <label class="cmp-label">Account No. (STK Bên B)</label>
              <input type="text" class="cmp-input is-mono js-pack-field" data-field="buyerBankAccount" value="${esc(pack.buyerBankAccount || '')}" ${dis}>
            </div>
            <div class="cmp-field">
              <label class="cmp-label">Bank Name</label>
              <input type="text" class="cmp-input js-pack-field" data-field="buyerBankName" value="${esc(pack.buyerBankName || '')}" ${dis}>
            </div>
          </div>
          <div class="cmp-field">
            <label class="cmp-label">Bank Address</label>
            <input type="text" class="cmp-input js-pack-field" data-field="buyerBankAddress" value="${esc(pack.buyerBankAddress || '')}" ${dis}>
          </div>

          <div class="cmp-section-lbl" style="margin-top:6px;">3. Thông tin bổ sung Phiếu Xuất Kho (Delivery Note)</div>
          <div class="cmp-grid-3">
            <div class="cmp-field">
              <label class="cmp-label">Delivery Note No.</label>
              <input type="text" class="cmp-input is-mono js-pack-field" data-field="deliveryNoteNo" value="${esc(pack.deliveryNoteNo || '')}" ${dis}>
            </div>
            <div class="cmp-field">
              <label class="cmp-label">PO No.</label>
              <input type="text" class="cmp-input is-mono js-pack-field" data-field="poNo" value="${esc(pack.poNo || '')}" ${dis}>
            </div>
            <div class="cmp-field">
              <label class="cmp-label">Biển số xe (License Plate)</label>
              <input type="text" class="cmp-input is-mono js-pack-field" data-field="licensePlate" value="${esc(pack.licensePlate || '')}" ${dis}>
            </div>
          </div>
          <div class="cmp-grid-2">
            <div class="cmp-field">
              <label class="cmp-label">Tên nơi giao hàng (nếu khác Party B)</label>
              <input type="text" class="cmp-input js-pack-field" data-field="deliveryCustomerName" value="${esc(pack.deliveryCustomerName || '')}" ${dis}>
            </div>
            <div class="cmp-field">
              <label class="cmp-label">Mã số thuế nơi nhận</label>
              <input type="text" class="cmp-input is-mono js-pack-field" data-field="deliveryTaxCode" value="${esc(pack.deliveryTaxCode || '')}" ${dis}>
            </div>
          </div>
        </div>
      </div>
    </div>
  `;
}
