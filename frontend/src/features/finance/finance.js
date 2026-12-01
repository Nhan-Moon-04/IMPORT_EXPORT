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
    <div class="card" style="padding:0; overflow:hidden;">
      <div style="padding:16px 16px 0 16px;">
        <div class="toolbar" style="margin-bottom:14px;">
          <div class="toolbar-left">
            <button class="btn btn-primary" id="btn-add-expense">+ Ghi Nhận Chi Phí Mới</button>
            <button class="btn btn-secondary" id="btn-calculate-landed">📊 Phân Bổ Giá Vốn Sợi (Landed Cost)</button>
          </div>
          <div class="toolbar-right">
            <select id="financeMilestoneFilter" class="form-control" style="width:210px;">
              <option value="">Tất cả các mốc thanh toán</option>
              <option value="deposit">Đặt cọc (Deposit 30%)</option>
              <option value="bl">Thanh toán B/L copy (70%)</option>
              <option value="customs">Nộp thuế hải quan</option>
            </select>
          </div>
        </div>

        <div style="display:grid; grid-template-columns: repeat(3, 1fr); gap:14px; margin-bottom:16px;">
          <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:14px; border-radius:6px;">
            <div style="font-size:12px; color:#6b7280;">TỔNG TIỀN HÀNG NGOẠI TỆ (USD)</div>
            <div style="font-size:20px; font-weight:700; color:var(--amis-blue); margin-top:4px;">$284,500.00</div>
            <div style="font-size:11px; color:#16a34a; margin-top:4px;">Tỷ giá quy đổi VCB: 25,450 VND/USD</div>
          </div>
          <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:14px; border-radius:6px;">
            <div style="font-size:12px; color:#6b7280;">CHI PHÍ LOGISTICS &amp; NỘI ĐỊA (VND)</div>
            <div style="font-size:20px; font-weight:700; color:#d97706; margin-top:4px;">185,400,000 ₫</div>
            <div style="font-size:11px; color:#6b7280; margin-top:4px;">Cước tàu, nâng hạ, kiểm dịch, kéo cont</div>
          </div>
          <div style="background:#f8fafc; border:1px solid #e2e8f0; padding:14px; border-radius:6px;">
            <div style="font-size:12px; color:#6b7280;">GIÁ VỐN BÌNH QUÂN / KG SỢI</div>
            <div style="font-size:20px; font-weight:700; color:var(--amis-green); margin-top:4px;">64,850 ₫ / KG</div>
            <div style="font-size:11px; color:#16a34a; margin-top:4px;">(Tương đương $2.55 / KG nhập kho)</div>
          </div>
        </div>
      </div>

      <div class="table-container" style="padding:0 16px 8px 16px;">
        <table class="data-table">
          <thead>
            <tr>
              <th>Mã Lô Hàng</th>
              <th>Mục Chi Phí</th>
              <th>Đơn Vị Thu Hưởng</th>
              <th style="text-align:right;">Số Tiền Nguyên Tệ</th>
              <th style="text-align:right;">Thành Tiền (VND)</th>
              <th>Phương Thức Phân Bổ</th>
              <th>Trạng Thái Thanh Toán</th>
            </tr>
          </thead>
          <tbody id="financeTbody"></tbody>
        </table>
      </div>

      <div id="financePaginationBar"></div>
    </div>
  `;

  const renderRows = () => {
    const tbody = document.getElementById('financeTbody');
    if (!tbody) return;
    const filtered = milestoneFilter
      ? FINANCE_ROWS.filter(r => r.milestone === milestoneFilter)
      : FINANCE_ROWS;
    const sliced = sliceMisaPage(filtered, currentPage, pageSize);
    currentPage = sliced.page;

    tbody.innerHTML = sliced.total === 0
      ? `<tr><td colspan="7" style="text-align:center; padding: 28px; color: var(--text-muted);">Không có khoản chi phí nào phù hợp.</td></tr>`
      : sliced.pageItems.map(r => `
        <tr>
          <td style="font-weight:700; color:var(--amis-blue);">${r.shipmentCode}</td>
          <td>${r.item}</td>
          <td>${r.beneficiary}</td>
          <td style="text-align:right; font-weight:600;">${r.origAmount}</td>
          <td style="text-align:right;">${r.vndAmount}</td>
          <td>${r.allocation}</td>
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
