// frontend/src/features/excel/excel.js
import { api, toast } from '../../core/api.js';

let parsedData = [];
let sheetNames = [];
let currentWorkbook = null;

export function renderExcelTool(container) {
  container.innerHTML = `
    <div style="display:flex; flex-direction:column; gap:16px;">
      <div class="card" style="flex:0 0 auto;">
        <div style="display:flex; align-items:flex-start; justify-content:space-between; gap:12px; flex-wrap:wrap; margin-bottom:16px;">
          <div>
            <h2 style="font-family:var(--font-display); font-size:18px; font-weight:700; color:var(--text-main); margin-bottom:4px;">
              Trình đọc &amp; nhập liệu Excel chuyên dụng (SheetJS)
            </h2>
            <p style="font-size:13px; color:var(--text-muted);">
              Đọc trực tiếp bảng kê hợp đồng, Packing List, tờ khai và danh mục sợi (ví dụ: <code>LONG CHENG WU.xlsx</code>, <code>ToKhaiHQ7N.xlsx</code>).
            </p>
          </div>
          <span class="chip chip-info">.xlsx • .xls • .csv</span>
        </div>

        <div class="dropzone" id="excel-dropzone">
          <div style="width:48px; height:48px; border-radius:12px; background:var(--amis-blue-light); color:var(--brand-primary); display:flex; align-items:center; justify-content:center; margin-bottom:6px;">
            <i data-lucide="file-spreadsheet" style="width:24px;height:24px;"></i>
          </div>
          <div style="font-weight:600; font-size:14px; color:var(--text-main);">Kéo thả tệp Excel vào đây hoặc bấm để chọn tệp từ máy tính</div>
          <div style="font-size:12.5px; color:var(--text-muted);">Tự động nhận diện các sheet, cấu trúc cột, số lượng kiện và trọng lượng NW / GW</div>
          <input type="file" id="excel-file-input" accept=".xlsx, .xls, .csv" style="display:none;">
        </div>
      </div>

      <div class="card" id="excel-preview-card" style="display:none;">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:12px; flex-wrap:wrap; margin-bottom:14px;">
          <div style="display:flex; align-items:center; gap:10px; flex-wrap:wrap;">
            <span style="font-weight:600; font-size:13px; color:var(--text-secondary);">Chọn Sheet:</span>
            <select id="excel-sheet-select" class="form-select" style="width:210px;"></select>
            <span id="excel-row-count" class="chip chip-gray"></span>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button class="btn btn-primary" id="btn-import-to-products">
              <i data-lucide="download" style="width:15px;height:15px;"></i>
              <span>Nhập vào Danh mục Sợi</span>
            </button>
            <button class="btn btn-secondary" id="btn-export-json">
              <i data-lucide="code-2" style="width:15px;height:15px;"></i>
              <span>Xuất JSON</span>
            </button>
          </div>
        </div>

        <div class="table-container" style="max-height: 480px; overflow: auto;">
          <table class="data-table" id="excel-table">
            <thead id="excel-table-head"></thead>
            <tbody id="excel-table-body"></tbody>
          </table>
        </div>
      </div>
    </div>
  `;

  window.lucide?.createIcons();

  const dropzone = document.getElementById('excel-dropzone');
  const fileInput = document.getElementById('excel-file-input');

  dropzone.addEventListener('click', () => fileInput.click());
  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length) handleExcelFile(e.target.files[0]);
  });

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });

  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    if (e.dataTransfer.files.length) handleExcelFile(e.dataTransfer.files[0]);
  });

  document.getElementById('excel-sheet-select').addEventListener('change', (e) => {
    renderSelectedSheet(e.target.value);
  });

  document.getElementById('btn-import-to-products').addEventListener('click', importProductsFromExcel);
  document.getElementById('btn-export-json').addEventListener('click', exportParsedJson);
}

function handleExcelFile(file) {
  if (typeof XLSX === 'undefined') {
    toast('Đang tải thư viện xử lý Excel...', 'info');
    const script = document.createElement('script');
    script.src = '/src/vendor/xlsx.full.min.js';
    script.onload = () => parseWorkbook(file);
    script.onerror = () => toast('Không tải được thư viện SheetJS', 'error');
    document.head.appendChild(script);
  } else {
    parseWorkbook(file);
  }
}

function parseWorkbook(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const data = new Uint8Array(e.target.result);
      currentWorkbook = XLSX.read(data, { type: 'array' });
      sheetNames = currentWorkbook.SheetNames;

      const sheetSelect = document.getElementById('excel-sheet-select');
      sheetSelect.innerHTML = sheetNames.map(name => `<option value="${name}">${name}</option>`).join('');

      document.getElementById('excel-preview-card').style.display = 'flex';
      renderSelectedSheet(sheetNames[0]);
      toast(`Đã đọc thành công tệp ${file.name} (${sheetNames.length} sheet)`, 'success');
    } catch (err) {
      toast(`Lỗi đọc tệp Excel: ${err.message}`, 'error');
    }
  };
  reader.readAsArrayBuffer(file);
}

function renderSelectedSheet(sheetName) {
  if (!currentWorkbook) return;
  const worksheet = currentWorkbook.Sheets[sheetName];
  const json = XLSX.utils.sheet_to_json(worksheet, { header: 1 });

  if (json.length === 0) {
    document.getElementById('excel-table-head').innerHTML = '';
    document.getElementById('excel-table-body').innerHTML = '<tr><td style="padding:24px; text-align:center; color:var(--text-muted);">Sheet không có dữ liệu</td></tr>';
    return;
  }

  const headerRow = json[0];
  const rows = json.slice(1);
  parsedData = rows;

  document.getElementById('excel-row-count').textContent = `${rows.length} dòng dữ liệu`;

  document.getElementById('excel-table-head').innerHTML = `
    <tr>
      <th style="width:44px; text-align:center;">#</th>
      ${headerRow.map(h => `<th>${h || ''}</th>`).join('')}
    </tr>
  `;

  document.getElementById('excel-table-body').innerHTML = rows.map((r, idx) => `
    <tr>
      <td style="text-align:center; font-weight:600; color:var(--text-muted);">${idx + 1}</td>
      ${headerRow.map((_, colIdx) => `<td>${r[colIdx] !== undefined ? r[colIdx] : ''}</td>`).join('')}
    </tr>
  `).join('');
}

async function importProductsFromExcel() {
  if (!parsedData || parsedData.length === 0) {
    toast('Chưa có dữ liệu để nhập!', 'warning');
    return;
  }

  let successCount = 0;
  for (const row of parsedData) {
    if (!row || !row[0]) continue;
    const code = String(row[0]).trim();
    const name = row[1] ? String(row[1]).trim() : code;
    const yarnType = row[2] ? String(row[2]).trim() : 'DTY';
    const denier = parseFloat(row[3]) || 150;
    const filament = parseInt(row[4], 10) || 48;
    const luster = row[5] ? String(row[5]).trim() : 'Semi-Dull';

    try {
      await api.post('/api/products', {
        code: code,
        name: name,
        yarnType: yarnType,
        denier: denier,
        filament: filament,
        luster: luster,
        unit: 'KG',
        standardPrice: 2.50
      });
      successCount++;
    } catch {
      // Continue next rows
    }
  }

  toast(`Đã nhập thành công ${successCount} sản phẩm sợi vào hệ thống!`, 'success');
}

function exportParsedJson() {
  if (!parsedData || parsedData.length === 0) {
    toast('Không có dữ liệu để xuất', 'warning');
    return;
  }
  const blob = new Blob([JSON.stringify(parsedData, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `excel-export-${Date.now()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  toast('Đã xuất tệp JSON thành công!', 'success');
}
