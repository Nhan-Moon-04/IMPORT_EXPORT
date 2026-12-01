// frontend/src/features/shipping/shipping.js
import { toast } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';

const SHIPPING_ROWS = [
  {
    container: "WHLU9843210 (40'HQ)",
    bookingNo: 'BKG-WHL-20260801',
    carrier: 'WAN HAI LINES',
    vessel: 'WAN HAI 315 / V.024S',
    route: 'Shanghai ➔ Cat Lai',
    etd: '03/08/2026',
    eta: '06/08/2026',
    etaColor: 'var(--amis-blue)',
    statusText: 'Đã cập cảng',
    statusCls: 'chip-delivered',
    actionLabel: 'Chi Tiết'
  },
  {
    container: "EMCU7712390 (40'HQ)",
    bookingNo: 'BKG-EMC-20260815',
    carrier: 'EVERGREEN',
    vessel: 'EVER GIVEN / V.088W',
    route: 'Kaohsiung ➔ Cat Lai',
    etd: '16/08/2026',
    eta: '22/08/2026',
    etaColor: '#d97706',
    statusText: 'Đang trên biển',
    statusCls: 'chip-transit',
    actionLabel: 'Theo Dõi'
  },
  {
    container: "MSCU4492100 (40'HQ)",
    bookingNo: 'BKG-MSC-20260829',
    carrier: 'MSC',
    vessel: 'MSC ALEXANDRA / V.102',
    route: 'Ningbo ➔ Hai Phong',
    etd: '25/08/2026',
    eta: '30/08/2026',
    etaColor: '#0266b3',
    statusText: 'Đang xếp hàng',
    statusCls: 'chip-draft',
    actionLabel: 'Chi Tiết'
  }
];

export function renderShipping(container, subTab = 'booking') {
  let btnPrimaryText = "Tạo Mới Booking Tàu";
  let showContainerFocus = false;
  let btnPrimaryIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>`;

  if (subTab === 'containers') {
    btnPrimaryText = "Khai Báo Container";
    btnPrimaryIcon = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="7" width="20" height="14" rx="2" ry="2"></rect><path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"></path></svg>`;
    showContainerFocus = true;
  }

  let currentPage = 1;
  let pageSize = getMisaPageSize('xnk_shipping_page_size', 20);
  let searchQuery = '';

  container.innerHTML = `
    <div class="grid-card">
      <div class="misa-toolbar">
        <div class="toolbar-group">
          <button class="btn btn-primary" id="btn-create-booking">
            ${btnPrimaryIcon}
            ${btnPrimaryText}
          </button>
          <button class="btn btn-default" id="btn-track-vessel">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 2a9 9 0 0 0-9 9c0 5.25 9 13 9 13s9-7.75 9-13a9 9 0 0 0-9-9z"></path><circle cx="12" cy="11" r="3"></circle></svg>
            Cập Nhật Vị Trí Tàu (AIS Live)
          </button>
        </div>
        <div class="toolbar-group">
          <input type="text" id="shippingSearchInput" class="form-input" placeholder="Tìm số cont, số booking..." style="width:220px;">
        </div>
      </div>

      <div class="grid-scroll">
        <table class="misa-table">
          <thead>
            <tr>
              <th style="width: 40px; text-align:center;"><input type="checkbox"></th>
              ${showContainerFocus ? '<th>Số Container / Loại</th>' : ''}
              <th>Số Booking</th>
              <th>Hãng Tàu</th>
              <th>Tên Tàu / Chuyến</th>
              ${!showContainerFocus ? '<th>Số Container / Loại</th>' : ''}
              <th>Cảng Đi ➔ Cảng Đến</th>
              <th>ETD (Khởi hành)</th>
              <th>ETA (Cập cảng)</th>
              <th>Trạng Thái</th>
              <th>Thao Tác</th>
            </tr>
          </thead>
          <tbody id="shippingTbody"></tbody>
        </table>
      </div>

      <div id="shippingPaginationBar"></div>
    </div>
  `;

  const renderRows = () => {
    const tbody = document.getElementById('shippingTbody');
    if (!tbody) return;
    const q = searchQuery.toLowerCase().trim();
    const filtered = q
      ? SHIPPING_ROWS.filter(r =>
          [r.container, r.bookingNo, r.carrier, r.vessel, r.route].join(' ').toLowerCase().includes(q)
        )
      : SHIPPING_ROWS;

    const sliced = sliceMisaPage(filtered, currentPage, pageSize);
    currentPage = sliced.page;

    tbody.innerHTML = sliced.total === 0
      ? `<tr><td colspan="10" style="text-align:center; padding: 28px; color: var(--text-muted);">Không tìm thấy lịch tàu hoặc container phù hợp.</td></tr>`
      : sliced.pageItems.map(r => `
        <tr>
          <td style="text-align:center;"><input type="checkbox"></td>
          ${showContainerFocus ? `<td style="font-size: 14px;"><strong>${r.container}</strong></td>` : ''}
          <td style="font-weight:700; color:var(--amis-blue);">${r.bookingNo}</td>
          <td>${r.carrier}</td>
          <td>${r.vessel}</td>
          ${!showContainerFocus ? `<td><strong>${r.container}</strong></td>` : ''}
          <td>${r.route}</td>
          <td>${r.etd}</td>
          <td><strong style="color:${r.etaColor};">${r.eta}</strong></td>
          <td><span class="status-chip ${r.statusCls}">${r.statusText}</span></td>
          <td>
            <button class="btn btn-default btn-sm"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg> ${r.actionLabel}</button>
          </td>
        </tr>
      `).join('');

    renderMisaPagination('shippingPaginationBar', {
      total: sliced.total,
      page: currentPage,
      pageSize,
      storageKey: 'xnk_shipping_page_size',
      label: 'lịch tàu',
      scrollTarget: '.grid-scroll',
      onPageChange: (p) => { currentPage = p; renderRows(); },
      onPageSizeChange: (sz) => { pageSize = sz; currentPage = 1; renderRows(); }
    });
  };

  renderRows();

  document.getElementById('shippingSearchInput')?.addEventListener('input', (e) => {
    searchQuery = e.target.value;
    currentPage = 1;
    renderRows();
  });
  document.getElementById('btn-create-booking')?.addEventListener('click', () => {
    toast('Mở phiếu tạo Booking vận tải biển', 'info');
  });
  document.getElementById('btn-track-vessel')?.addEventListener('click', () => {
    toast('Đã cập nhật tọa độ hải trình tàu qua vệ tinh AIS', 'success');
  });
}
