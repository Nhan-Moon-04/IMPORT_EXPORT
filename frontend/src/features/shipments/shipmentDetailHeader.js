/**
 * IMEX N — Khối Tiêu đề & Tờ khai Chứng từ MISA AMIS cho Chi tiết Lô hàng (shipmentDetailHeader.js)
 * Hiển thị rõ ràng: Mã & Ngày Invoice, Hợp đồng, Packing List, Tờ khai HQ, Phân luồng VNACCS,
 * Tuyến vận tải, B/L, Container, Lịch trình ETD/ETA và Bảng tổng hợp kế toán – thuế.
 */

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function fmtShortDate(raw) {
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

const CHANNEL_BADGE = {
  1: { label: 'Luồng Xanh', cls: 'is-green' },
  2: { label: 'Luồng Vàng', cls: 'is-yellow' },
  3: { label: 'Luồng Đỏ', cls: 'is-red' }
};

/**
 * Trả về HTML phần Top Action Bar + Alert Banners + MISA Master Voucher Sheet
 * Bảo toàn 100% DOM IDs & data-goto-pane hooks của shipmentDetail.js
 */
export function renderShipmentDetailHeaderHtml(ctx) {
  const {
    shipment,
    shpCode,
    typeClass,
    typeLabel,
    statusClass,
    statusLabel,
    isCompleted,
    etaAlert,
    isDetailsCollapsed,
    readyDocsCount,
    totalRequiredDocs,
    supplierTitle,
    partnerCodeDisplay,
    contactPerson,
    contactPhone,
    contactEmail,
    polDisplay,
    podDisplay,
    polShortHdr,
    podShortHdr,
    incotermDisplay,
    currency,
    isVnd,
    etdDisplay,
    etaDisplay,
    createdDisplay,
    blNumberDisplay,
    primaryBL,
    primaryCD,
    primaryDeclarationNumber,
    primaryInvoiceNumber,
    primaryContractNumber,
    primaryPackingListNumber,
    trueInvoices,
    salesContracts,
    packingLists,
    blList,
    hasCustoms,
    showCO,
    hasCO,
    coDocs,
    displayItemsCount,
    totalQty,
    totalPackages,
    totalNetWeight,
    totalGrossWeight,
    totalVal,
    customsExchangeRate,
    customsTaxableVal,
    customsTaxAmount,
    formatSdMoney,
    ICON
  } = ctx;

  const primaryInv = trueInvoices?.find(i => i.type === 'CommercialInvoice') || trueInvoices?.[0] || null;
  const primarySC = salesContracts?.[0] || null;
  const primaryPL = packingLists?.[0] || null;

  const invDateStr = primaryInv ? fmtShortDate(primaryInv.invoiceDate || primaryInv.issueDate || primaryInv.createdAt) : '—';
  const scDateStr = primarySC ? fmtShortDate(primarySC.invoiceDate || primarySC.issueDate || primarySC.createdAt) : '—';
  const plDateStr = primaryPL ? fmtShortDate(primaryPL.invoiceDate || primaryPL.packingListDate || primaryPL.issueDate || primaryPL.createdAt) : '—';
  const cdDateStr = primaryCD ? fmtShortDate(primaryCD.declarationDate || primaryCD.createdAt) : '—';
  const blDateStr = primaryBL ? fmtShortDate(primaryBL.issueDate) : '—';

  const cdChannelNum = primaryCD && typeof primaryCD.status === 'number' ? primaryCD.status : null;
  const channelBadge = cdChannelNum ? (CHANNEL_BADGE[cdChannelNum] || null) : null;

  const contactLine = contactPerson !== '---'
    ? `${esc(contactPerson)}${contactPhone && contactPhone !== '---' ? ` · ${esc(contactPhone)}` : ''}`
    : (contactEmail ? esc(contactEmail) : (shipment.partnerTaxCode ? `MST: ${esc(shipment.partnerTaxCode)}` : '—'));

  const vesselLine = [
    primaryBL?.shippingLine && primaryBL.shippingLine !== '---' ? primaryBL.shippingLine : '',
    primaryBL?.vesselVoyage && primaryBL.vesselVoyage !== '---' ? primaryBL.vesselVoyage : ''
  ].filter(Boolean).join(' · ');

  const containerLine = (primaryBL?.containerNo && primaryBL.containerNo !== '---')
    ? `${primaryBL.containerNo}${primaryBL?.sealNo && primaryBL.sealNo !== '---' ? ` / Seal: ${primaryBL.sealNo}` : ''}`
    : 'Chưa cập nhật';

  return `
    <!-- 1. MISA AMIS TOP COMMAND BAR -->
    <div class="sdx-topbar">
      <div class="sdx-topbar-left">
        <button type="button" class="sdx-back-btn" id="sd-back-link" title="Quay lại danh sách lô hàng">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>
        </button>
        <div class="sdx-title-block">
          <h1 class="sdx-title">Lô hàng ${esc(shpCode)}</h1>
          <button type="button" class="sdx-copy-btn" id="sd-btn-copy" title="Sao chép mã lô hàng">
            ${ICON.copy}
          </button>
          <span class="${typeClass}">${esc(typeLabel)}</span>
          <span class="sdx-pill ${statusClass}">
            <span class="sdx-dot"></span>${esc(statusLabel)}
          </span>
          ${channelBadge ? `
            <span class="sdx-ch-pill ${channelBadge.cls} sd-ref-clickable" data-goto-pane="customs" title="Phân luồng VNACCS — bấm để mở tab Hải quan & Thuế">
              <span class="sdx-dot"></span>${channelBadge.label}
            </span>
          ` : ''}
          <span class="sdx-date-chip" title="Ngày lập hồ sơ lô hàng">
            Lập: <strong>${esc(createdDisplay)}</strong>
          </span>
        </div>
      </div>

      <div class="sdx-topbar-right">
        <button type="button" class="sdx-btn sdx-btn-ghost" id="sd-btn-crosscheck" title="Kiểm tra đối chiếu chéo bộ chứng từ">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 11l3 3L22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
          Đối chiếu hồ sơ
          <span class="sdx-badge-count ${readyDocsCount === totalRequiredDocs ? 'is-ok' : ''}">${readyDocsCount}/${totalRequiredDocs}</span>
        </button>
        <button type="button" class="sdx-btn sdx-btn-ghost" id="sd-btn-clone" title="Nhân bản thông tin lô hàng sang lô mới">
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
          Nhân bản
        </button>
        <button type="button" class="sdx-btn sdx-btn-ghost" id="sd-btn-print" title="In hồ sơ lô hàng">
          ${ICON.print} In hồ sơ
        </button>
        <button type="button" class="sdx-btn sdx-btn-primary" id="sd-btn-edit" ${isCompleted ? 'disabled' : ''} title="${isCompleted ? 'Lô hàng đã chốt sổ — hãy mở khóa trước khi sửa' : 'Chỉnh sửa thông tin lô hàng'}">
          ${ICON.edit} Chỉnh sửa
        </button>
      </div>
    </div>

    <!-- 2. SEMANTIC LOCKED & ETA BANNERS -->
    ${isCompleted ? `
      <div class="sdx-banner is-locked">
        <div class="sdx-banner-main">
          <span class="sdx-banner-badge is-green">Đã chốt sổ</span>
          <span><strong>Đã hoàn thành &amp; khóa chứng từ:</strong> Mọi thao tác thêm/sửa/xóa hàng hóa, hóa đơn, hợp đồng, packing list, vận đơn, tờ khai và tệp đính kèm đều đã được bảo vệ.</span>
        </div>
        <button type="button" class="sdx-banner-link" id="sd-btn-focus-unlock" title="Di chuyển tới ô Ghi chú tiến độ để nhập lệnh mở khóa">
          Gõ "mở khóa" ở Ghi chú tiến độ ↗
        </button>
      </div>
    ` : ''}

    ${etaAlert ? `
      <div class="sdx-banner sdx-eta-alert ${etaAlert.level === 'danger' ? 'is-danger' : 'is-warn'}">
        <div class="sdx-banner-main">
          <span class="sdx-banner-badge ${etaAlert.level === 'danger' ? 'is-red' : 'is-amber'}">${esc(etaAlert.badge)}</span>
          <span><strong>${esc(etaAlert.title)}:</strong> ${esc(etaAlert.message)}</span>
        </div>
        <button type="button" class="sdx-btn sdx-btn-ghost sdx-btn-sm" id="sd-btn-eta-quick-fix">
          ${etaAlert.kind === 'missing-eta' ? 'Cập nhật ETA ngay' : 'Ghi chú tiến độ'}
        </button>
      </div>
    ` : ''}

    <!-- 3. MISA AMIS MASTER VOUCHER SHEET (2-ZONE: STRUCTURED KV LEDGER | ACCOUNTING SUMMARY) -->
    <div class="sdx-summary-card ${isDetailsCollapsed ? 'is-collapsed' : ''}" id="sd-general-panel">
      <div class="sdx-summary-body" id="sd-general-body">
        <div class="sdx-voucher-cols">

          <!-- BLOCK 1: ĐỐI TÁC & ĐIỀU KIỆN THƯƠNG MẠI -->
          <div class="sdx-vcol">
            <div class="sdx-vcol-head">${shipment.type === 'Export' ? 'Khách hàng (Consignee)' : 'Nhà cung cấp (Shipper)'}</div>
            <div class="sdx-vcol-title" title="${esc(supplierTitle)}">${esc(supplierTitle)}</div>
            <div class="sdx-kv-list">
              <div class="sdx-kv-row">
                <span class="sdx-kv-k">Mã đối tác</span>
                <span class="sdx-kv-v is-mono">${esc(partnerCodeDisplay)}</span>
              </div>
              <div class="sdx-kv-row">
                <span class="sdx-kv-k">Người liên hệ</span>
                <span class="sdx-kv-v" title="${contactLine}">${contactLine}</span>
              </div>
              <div class="sdx-kv-row">
                <span class="sdx-kv-k">Điều kiện / Tiền tệ</span>
                <span class="sdx-kv-v"><strong>${esc(incotermDisplay)}</strong> (${esc(currency)}) · ${esc(shipment.transportType || 'Sea FCL')}</span>
              </div>
              <div class="sdx-kv-row">
                <span class="sdx-kv-k">Ngày lập hồ sơ</span>
                <span class="sdx-kv-v is-mono">${esc(createdDisplay)}</span>
              </div>
            </div>
          </div>

          <!-- BLOCK 2: CHỨNG TỪ KẾ TOÁN (MÃ & NGÀY INVOICE, HỢP ĐỒNG, PACKING LIST, TKHQ) -->
          <div class="sdx-vcol">
            <div class="sdx-vcol-head">Chứng từ Kế toán &amp; Hải quan</div>
            <div class="sdx-kv-list is-tight">
              <div class="sdx-kv-row">
                <span class="sdx-kv-k">Số Invoice</span>
                <span class="sdx-kv-v">
                  <span class="sdx-ref-code sd-ref-clickable ${primaryInvoiceNumber === '---' ? 'is-empty' : ''}" data-goto-pane="invoices" title="Mở tab Hóa đơn thương mại">
                    ${primaryInvoiceNumber !== '---' ? esc(primaryInvoiceNumber) : 'Chưa lập'}
                  </span>
                  ${primaryInv ? `<span class="sdx-kv-date" title="Ngày phát hành Invoice">${esc(invDateStr)}</span>` : ''}
                </span>
              </div>
              <div class="sdx-kv-row">
                <span class="sdx-kv-k">Hợp đồng (SC)</span>
                <span class="sdx-kv-v">
                  <span class="sdx-ref-code sd-ref-clickable ${primaryContractNumber === '---' ? 'is-empty' : ''}" data-goto-pane="contracts" title="Mở tab Hợp đồng">
                    ${primaryContractNumber !== '---' ? esc(primaryContractNumber) : 'Chưa lập'}
                  </span>
                  ${primarySC ? `<span class="sdx-kv-date" title="Ngày ký hợp đồng">${esc(scDateStr)}</span>` : ''}
                </span>
              </div>
              <div class="sdx-kv-row">
                <span class="sdx-kv-k">Packing List</span>
                <span class="sdx-kv-v">
                  <span class="sdx-ref-code sd-ref-clickable ${primaryPackingListNumber === '---' ? 'is-empty' : ''}" data-goto-pane="packing" title="Mở tab Packing List">
                    ${primaryPackingListNumber !== '---' ? esc(primaryPackingListNumber) : 'Chưa lập'}
                  </span>
                  ${primaryPL ? `<span class="sdx-kv-date" title="Ngày lập Packing List">${esc(plDateStr)}</span>` : ''}
                </span>
              </div>
              <div class="sdx-kv-row">
                <span class="sdx-kv-k">Tờ khai HQ</span>
                <span class="sdx-kv-v">
                  <span class="sdx-ref-code is-customs sd-ref-clickable ${primaryDeclarationNumber === '---' ? 'is-empty' : ''}" data-goto-pane="customs" title="Mở tab Hải quan & Thuế">
                    ${primaryDeclarationNumber !== '---' ? `${esc(primaryDeclarationNumber)}${primaryCD?.declarationType ? ` (${esc(primaryCD.declarationType)})` : ''}` : 'Chưa mở TK'}
                  </span>
                  ${primaryCD ? `<span class="sdx-kv-date" title="Ngày đăng ký tờ khai">${esc(cdDateStr)}</span>` : ''}
                </span>
              </div>
              ${showCO ? `
                <div class="sdx-kv-row">
                  <span class="sdx-kv-k">Chứng nhận C/O</span>
                  <span class="sdx-kv-v">
                    <span class="sdx-ref-code sd-ref-clickable ${hasCO ? 'is-ok' : 'is-empty'}" data-goto-pane="co" title="Mở tab Chứng nhận xuất xứ C/O">
                      ${hasCO ? `Đã đính kèm (${coDocs.length})` : 'Thiếu tệp C/O'}
                    </span>
                  </span>
                </div>
              ` : ''}
            </div>
          </div>

          <!-- BLOCK 3: TUYẾN VẬN TẢI, B/L & LỊCH TRÌNH -->
          <div class="sdx-vcol">
            <div class="sdx-vcol-head">Vận tải biển, B/L &amp; Lịch trình</div>
            <div class="sdx-route-line" title="${esc(`${polDisplay} → ${podDisplay}`)}">
              <span>${esc(polShortHdr)}</span>
              <span class="sdx-route-arrow">→</span>
              <span>${esc(podShortHdr)}</span>
            </div>
            <div class="sdx-kv-list">
              <div class="sdx-kv-row">
                <span class="sdx-kv-k">Vận đơn (B/L)</span>
                <span class="sdx-kv-v">
                  <span class="sdx-ref-code sd-ref-clickable ${blNumberDisplay === '---' ? 'is-empty' : ''}" data-goto-pane="logistics" title="Mở tab Vận tải & B/L">
                    ${blNumberDisplay !== '---' ? esc(blNumberDisplay) : 'Chưa có B/L'}
                  </span>
                  ${primaryBL && blDateStr !== '—' ? `<span class="sdx-kv-date">${esc(blDateStr)}</span>` : ''}
                </span>
              </div>
              <div class="sdx-kv-row">
                <span class="sdx-kv-k">Hãng tàu / Tàu</span>
                <span class="sdx-kv-v" title="${esc(vesselLine || '—')}">${esc(vesselLine || 'Chưa cập nhật')}</span>
              </div>
              <div class="sdx-kv-row">
                <span class="sdx-kv-k">Lịch trình</span>
                <span class="sdx-kv-v is-mono">ETD: ${esc(etdDisplay)} · ETA: <strong class="is-accent">${esc(etaDisplay)}</strong></span>
              </div>
              <div class="sdx-kv-row">
                <span class="sdx-kv-k">Container / Seal</span>
                <span class="sdx-kv-v is-mono" title="${esc(containerLine)}">${esc(containerLine)}</span>
              </div>
            </div>
          </div>
        </div>

        <!-- RIGHT PANEL: MISA ACCOUNTING & TAX TOTALS -->
        <div class="sdx-kpi-box">
          <div class="sdx-kpi-hero">
            <div class="sdx-kpi-caption">Tổng giá trị lô hàng (${esc(currency)})</div>
            <div class="sdx-kpi-amount">${formatSdMoney(totalVal, currency)}</div>
            <div class="sdx-kpi-sub">${displayItemsCount} mặt hàng · ${Number(totalQty).toLocaleString('vi-VN')} kg NW</div>
          </div>
          <div class="sdx-kpi-rows">
            <div class="sdx-kpi-row">
              <span>Đóng gói / Gross Weight</span>
              <strong>${totalPackages ? `${totalPackages.toLocaleString('vi-VN')} kiện` : '0 kiện'} · ${Number(totalGrossWeight || totalNetWeight).toLocaleString('vi-VN')} kg</strong>
            </div>
            ${customsExchangeRate && !isVnd ? `
              <div class="sdx-kpi-row">
                <span>Tỷ giá Hải quan</span>
                <strong>${Number(customsExchangeRate).toLocaleString('vi-VN')} ₫</strong>
              </div>
            ` : ''}
            <div class="sdx-kpi-row">
              <span>Trị giá tính thuế HQ</span>
              <strong>${customsTaxableVal ? `${Number(customsTaxableVal).toLocaleString('vi-VN')} ₫` : '—'}</strong>
            </div>
            <div class="sdx-kpi-row is-emphasis">
              <span>Thuế Hải quan phải nộp</span>
              <strong class="${customsTaxAmount ? 'is-tax' : ''}">${customsTaxAmount ? `${Number(customsTaxAmount).toLocaleString('vi-VN')} ₫` : '0 ₫'}</strong>
            </div>
          </div>
        </div>
      </div>

      <!-- BOTTOM INTERACTIVE DOCUMENT CHECKLIST RIBBON + COLLAPSE BAR -->
      <div class="sdx-summary-bar" id="sd-general-toggle">
        <div class="sdx-expanded-meta">
          <span class="sdx-ribbon-lbl">Bộ chứng từ (${readyDocsCount}/${totalRequiredDocs}):</span>
          <div class="sdx-doc-ribbon">
            <span class="sdx-doc-chip sd-ref-clickable ${salesContracts.length ? 'is-ok' : ''}" data-goto-pane="contracts" title="${primaryContractNumber !== '---' ? `SC: ${esc(primaryContractNumber)} (${scDateStr})` : 'Chưa lập Hợp đồng'}">
              <span class="sdx-doc-dot"></span>Hợp đồng
            </span>
            <span class="sdx-doc-chip sd-ref-clickable ${trueInvoices.length ? 'is-ok' : ''}" data-goto-pane="invoices" title="${primaryInvoiceNumber !== '---' ? `Invoice: ${esc(primaryInvoiceNumber)} (${invDateStr})` : 'Chưa lập Invoice'}">
              <span class="sdx-doc-dot"></span>Invoice
            </span>
            <span class="sdx-doc-chip sd-ref-clickable ${packingLists.length ? 'is-ok' : ''}" data-goto-pane="packing" title="${primaryPackingListNumber !== '---' ? `PL: ${esc(primaryPackingListNumber)} (${plDateStr})` : 'Chưa lập Packing List'}">
              <span class="sdx-doc-dot"></span>Packing List
            </span>
            <span class="sdx-doc-chip sd-ref-clickable ${blList.length ? 'is-ok' : ''}" data-goto-pane="logistics" title="${blNumberDisplay !== '---' ? `B/L: ${esc(blNumberDisplay)}` : 'Chưa có Vận đơn B/L'}">
              <span class="sdx-doc-dot"></span>Vận đơn B/L
            </span>
            <span class="sdx-doc-chip sd-ref-clickable ${hasCustoms ? 'is-ok' : ''}" data-goto-pane="customs" title="${primaryDeclarationNumber !== '---' ? `TKHQ: ${esc(primaryDeclarationNumber)} (${cdDateStr})` : 'Chưa mở Tờ khai HQ'}">
              <span class="sdx-doc-dot"></span>Tờ khai HQ
            </span>
            ${showCO ? `
              <span class="sdx-doc-chip sd-ref-clickable ${hasCO ? 'is-ok' : ''}" data-goto-pane="co" title="${hasCO ? `Đã đính kèm ${coDocs.length} tệp C/O` : 'Thiếu tệp C/O — bấm để tải lên'}">
                <span class="sdx-doc-dot"></span>C/O
              </span>
            ` : (!isCompleted && shipment.type !== 'Export' ? `
              <span class="sdx-doc-chip is-add" id="sd-btn-enable-co" title="Bật yêu cầu Chứng nhận xuất xứ C/O cho lô hàng này">
                + Yêu cầu C/O
              </span>
            ` : '')}
          </div>
          ${shipment.notes ? `<span class="sdx-note-chip" title="${esc(shipment.notes)}">Ghi chú: ${esc(shipment.notes)}</span>` : ''}
        </div>

        <div class="sdx-collapsed-summary">
          <strong>${esc(supplierTitle)}</strong>
          <span>·</span>
          <span>INV: <strong>${primaryInvoiceNumber !== '---' ? esc(primaryInvoiceNumber) : '—'}</strong></span>
          <span>·</span>
          <span>${esc(polShortHdr)} → ${esc(podShortHdr)}</span>
          <span>·</span>
          <strong class="is-money">${formatSdMoney(totalVal, currency)}</strong>
          <span>·</span>
          <span>Hồ sơ: <strong>${readyDocsCount}/${totalRequiredDocs}</strong></span>
        </div>

        <button type="button" class="erp-toggle-text-btn" id="sd-general-toggle-btn">
          ${isDetailsCollapsed ? 'Mở rộng chứng từ ▾' : 'Thu gọn ▴'}
        </button>
      </div>
    </div>
  `;
}
