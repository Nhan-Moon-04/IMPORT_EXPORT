// frontend/src/features/finance/finance.js
import { toast } from '../../core/api.js';
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from '../../core/pagination.js';

const FINANCE_ROWS = [
  {
    shipmentCode: 'SHP-20260806-LCW',
    milestone: 'deposit',
    item: 'Tiền mua sợi theo hợp đồng',
    beneficiary: 'LONG CHENG WU TEXTILE CO., LTD',
    origAmount: '$51,200.00 USD',
    vndAmount: '1,303,040,000 ₫',
    allocation: 'Theo giá trị hàng',
    status: 'Đã chuyển T/T'
  },
  {
    shipmentCode: 'SHP-20260806-LCW',
    milestone: 'bl',
    item: 'Cước vận chuyển biển Quốc tế',
    beneficiary: 'WAN HAI LINES',
    origAmount: '$750.00 USD',
    vndAmount: '19,087,500 ₫',
    allocation: 'Theo trọng lượng (kg)',
    status: 'Đã thanh toán'
  },
  {
    shipmentCode: 'SHP-20260806-LCW',
    milestone: 'customs',
    item: 'Local charges cảng Cát Lái',
    beneficiary: 'Cảng Sài Gòn Cát Lái',
    origAmount: '3,450,000 VND',
    vndAmount: '3,450,000 ₫',
    allocation: 'Số container',
    status: 'Đã thanh toán'
  }
];

export function renderFinance(container, subTab = 'costs') {
  let currentPage = 1;
  let pageSize = getMisaPageSize('xnk_finance_page_size', 20);
  let milestoneFilter = '';

  container.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:14px; height:100%;">
      <!-- KPI Ledger Strip -->
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap:14px;">
        <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-top:3px solid var(--brand-primary); padding:16px 18px; border-radius:var(--radius-md); box-shadow:var(--shadow-sm);">
          <div style="font-size:12px; font-weight:600; color:var(--text-muted);">Tổng tiền hàng ngoại tệ (USD)</div>
          <div style="font-family:var(--font-display); font-size:22px; font-weight:700; color:var(--text-main); margin-top:6px; font-variant-numeric:tabular-nums;">$284,500.00</div>
          <div style="font-size:11.5px; color:var(--amis-green); margin-top:4px; font-weight:500;">Tỷ giá quy đổi VCB: 25,450 VND/USD</div>
        </div>
        <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-top:3px solid var(--amis-orange); padding:16px 18px; border-radius:var(--radius-md); box-shadow:var(--shadow-sm);">
          <div style="font-size:12px; font-weight:600; color:var(--text-muted);">Chi phí Logistics &amp; Nội địa (VND)</div>
          <div style="font-family:var(--font-display); font-size:22px; font-weight:700; color:var(--text-main); margin-top:6px; font-variant-numeric:tabular-nums;">185,400,000 ₫</div>
          <div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">Cước tàu, nâng hạ, kiểm dịch, kéo cont</div>
        </div>
        <div style="background:var(--bg-surface); border:1px solid var(--border-color); border-top:3px solid var(--amis-green); padding:16px 18px; border-radius:var(--radius-md); box-shadow:var(--shadow-sm);">
          <div style="font-size:12px; font-weight:600; color:var(--text-muted);">Giá vốn bình quân / KG sợi</div>
          <div style="font-family:var(--font-display); font-size:22px; font-weight:700; color:var(--amis-green); margin-top:6px; font-variant-numeric:tabular-nums;">64,850 ₫ / KG</div>
          <div style="font-size:11.5px; color:var(--text-muted); margin-top:4px;">Tương đương $2.55 / KG nhập kho</div>
        </div>
      </div>

      <!-- Main Ledger Table Card -->
      <div class="grid-card" style="flex:1;">
        <div class="misa-toolbar">
          <div class="toolbar-group">
            <button class="btn btn-primary" id="btn-add-expense">
              <i data-lucide="plus" style="width:15px;height:15px;"></i>
              <span>Ghi nhận chi phí mới</span>
            </button>
            <button class="btn btn-secondary" id="btn-calculate-landed">
              <i data-lucide="calculator" style="width:15px;height:15px;"></i>
              <span>Phân bổ giá vốn sợi (Landed Cost)</span>
            </button>
          </div>
          <div class="toolbar-group">
            <select id="financeMilestoneFilter" class="form-select" style="width:225px;">
              <option value="">Tất cả các mốc thanh toán</option>
              <option value="deposit">Đặt cọc (Deposit 30%)</option>
              <option value="bl">Thanh toán B/L copy (70%)</option>
              <option value="customs">Nộp thuế hải quan</option>
            </select>
          </div>
        </div>

        <div class="grid-scroll">
          <table class="misa-table">
            <thead>
              <tr>
                <th>Mã lô hàng</th>
                <th>Hạng mục chi phí</th>
                <th>Đơn vị thụ hưởng</th>
                <th style="text-align:right;">Số tiền nguyên tệ</th>
                <th style="text-align:right;">Thành tiền (VND)</th>
                <th>Tiêu thức phân bổ</th>
                <th>Trạng thái thanh toán</th>
              </tr>
            </thead>
            <tbody id="financeTbody"></tbody>
          </table>
        </div>

        <div id="financePaginationBar"></div>
      </div>
    </div>
  `;

  window.lucide?.createIcons();

  const renderRows = () => {
    const tbody = document.getElementById('financeTbody');
    if (!tbody) return;
    const filtered = milestoneFilter
      ? FINANCE_ROWS.filter(r => r.milestone === milestoneFilter)
      : FINANCE_ROWS;
    const sliced = sliceMisaPage(filtered, currentPage, pageSize);
    currentPage = sliced.page;

    tbody.innerHTML = sliced.total === 0
      ? `<tr><td colspan="7" style="text-align:center; padding: 32px; color: var(--text-muted);">Không có khoản chi phí nào phù hợp.</td></tr>`
      : sliced.pageItems.map(r => `
        <tr>
          <td style="font-family:var(--font-mono); font-weight:600; color:var(--brand-primary); cursor:pointer;" onclick="window.appNavigateTo('shipments')">${r.shipmentCode}</td>
          <td style="font-weight:500;">${r.item}</td>
          <td>${r.beneficiary}</td>
          <td style="text-align:right; font-family:var(--font-mono); font-weight:600;">${r.origAmount}</td>
          <td style="text-align:right; font-family:var(--font-mono);">${r.vndAmount}</td>
          <td><span class="chip chip-gray">${r.allocation}</span></td>
          <td><span class="status-chip chip-delivered">${r.status}</span></td>
        </tr>
      `).join('');

    renderMisaPagination('financePaginationBar', {
      total: sliced.total,
      page: currentPage,
      pageSize,
      storageKey: 'xnk_finance_page_size',
      label: 'khoản chi phí',
      onPageChange: (p) => { currentPage = p; renderRows(); },
      onPageSizeChange: (sz) => { pageSize = sz; currentPage = 1; renderRows(); }
    });
  };

  renderRows();

  document.getElementById('financeMilestoneFilter')?.addEventListener('change', (e) => {
    milestoneFilter = e.target.value;
    currentPage = 1;
    renderRows();
  });
  document.getElementById('btn-add-expense')?.addEventListener('click', () => {
    toast('Mở phiếu nhập chi phí phát sinh lô hàng', 'info');
  });
  document.getElementById('btn-calculate-landed')?.addEventListener('click', () => {
    toast('Phân bổ giá vốn tự động vào từng kg sợi hoàn tất!', 'success');
  });
}
