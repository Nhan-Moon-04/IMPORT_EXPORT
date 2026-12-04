/**
 * Orders Feature Module - Purchase Orders (PO) & Sales Orders (SO) CRUD
 */
import { api, showToast, showConfirm } from "../../core/api.js";
import { getMisaPageSize, sliceMisaPage, renderMisaPagination } from "../../core/pagination.js";

let ordersList = [];
let filteredOrdersList = [];
let selectedId = null;
let currentPage = 1;
let pageSize = getMisaPageSize('xnk_orders_page_size', 20);

export async function renderOrders(container) {
  selectedId = null;
  currentPage = 1;
  container.innerHTML = `
    <div class="grid-card">
      <div class="misa-toolbar">
        <div class="toolbar-group">
          <button id="btnOrderAdd" class="btn btn-primary">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line></svg>
            <span>Thêm mới Đơn PO</span>
          </button>
          <button id="btnOrderDelete" class="btn btn-default" style="color: var(--amis-red);" disabled>
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
            <span>Xóa</span>
          </button>
          <button id="btnOrderRefresh" class="btn btn-default">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
            <span>Nạp lại</span>
          </button>
        </div>
        <div class="toolbar-group">
          <div class="search-box">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" style="color:var(--text-muted);flex-shrink:0;"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="text" id="orderSearchInput" placeholder="Lọc số PO, nhà cung cấp...">
          </div>
        </div>
      </div>

      <div class="grid-scroll">
        <table class="misa-table" id="ordersTable">
          <thead>
            <tr>
              <th style="width: 40px; text-align:center;"><input type="checkbox"></th>
              <th>Số PO (Purchase Order)</th>
              <th>Ngày đặt hàng</th>
              <th>Nhà cung cấp</th>
              <th>Điều kiện</th>
              <th style="text-align:right;">Tổng lượng đặt</th>
              <th style="text-align:right;">Tổng tiền đơn hàng</th>
              <th>Trạng thái</th>
              <th style="text-align:center;">Thao tác</th>
            </tr>
          </thead>
          <tbody id="ordersTbody">
            <tr><td colspan="9" style="text-align:center; padding: 32px; color: var(--text-muted);">Đang tải danh sách đơn hàng...</td></tr>
          </tbody>
        </table>
      </div>

      <div id="ordersPaginationBar"></div>
    </div>
  `;

  setupOrderEvents();
  await loadOrdersData();
}

function getFilteredOrders() {
  const q = (document.getElementById("orderSearchInput")?.value || '').toLowerCase().trim();
  if (!q) return ordersList;
  return ordersList.filter(o =>
    (o.poNumber || '').toLowerCase().includes(q) ||
    (o.supplierName || '').toLowerCase().includes(q) ||
    (o.deliveryTerm || '').toLowerCase().includes(q) ||
    (o.status || '').toLowerCase().includes(q)
  );
}

async function loadOrdersData() {
  try {
    const res = await api.get("/api/orders/purchase?pageSize=500");
    ordersList = res.data?.items || res.data || [];
    filteredOrdersList = getFilteredOrders();
    renderOrdersTable(filteredOrdersList);
  } catch (err) {
    // Handled
  }
}

function renderOrdersTable(items) {
  const tbody = document.getElementById("ordersTbody");
  if (!tbody) return;

  const sliced = sliceMisaPage(items, currentPage, pageSize);
  currentPage = sliced.page;

  if (sliced.total === 0) {
    tbody.innerHTML = `<tr><td colspan="9" style="text-align:center; padding: 32px; color: var(--text-muted)">Chưa có đơn mua hàng nào phù hợp.</td></tr>`;
    renderMisaPagination('ordersPaginationBar', {
      total: 0, page: 1, pageSize,
      storageKey: 'xnk_orders_page_size', label: 'đơn hàng',
      onPageChange: (p) => { currentPage = p; renderOrdersTable(getFilteredOrders()); },
      onPageSizeChange: (sz) => { pageSize = sz; currentPage = 1; renderOrdersTable(getFilteredOrders()); }
    });
    return;
  }

  tbody.innerHTML = sliced.pageItems.map(o => `
    <tr data-id="${o.id}" class="${selectedId === o.id ? 'selected' : ''}">
      <td style="text-align:center;"><input type="checkbox" class="row-checkbox" value="${o.id}" ${selectedId === o.id ? 'checked' : ''}></td>
      <td><strong style="font-family:var(--font-mono); color:var(--brand-primary);">${o.poNumber}</strong></td>
      <td>${new Date(o.poDate).toLocaleDateString('vi-VN')}</td>
      <td>${o.supplierName || '-'}</td>
      <td><span class="chip chip-gray">${o.deliveryTerm || 'CIF'}</span></td>
      <td style="text-align:right; font-family:var(--font-mono);">${Number(o.orderedQuantity || 0).toLocaleString()} kg</td>
      <td style="text-align:right; font-family:var(--font-mono);"><strong>$${Number(o.totalValue || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })} ${o.currency || 'USD'}</strong></td>
      <td><span class="chip chip-info">${o.status}</span></td>
      <td style="text-align:center;">
        <button class="btn btn-default btn-sm" onclick="window.xnkViewOrder('${o.id}')">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>
          <span>Chi tiết</span>
        </button>
        <button class="btn btn-default btn-sm" style="color: var(--amis-red);" onclick="window.xnkDeleteOrder('${o.id}')" title="Xóa đơn PO">
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
        </button>
      </td>
    </tr>
  `).join('');

  renderMisaPagination('ordersPaginationBar', {
    total: sliced.total,
    page: currentPage,
    pageSize,
    storageKey: 'xnk_orders_page_size',
    label: 'đơn hàng',
    scrollTarget: '.grid-scroll',
    onPageChange: (p) => { currentPage = p; renderOrdersTable(getFilteredOrders()); },
    onPageSizeChange: (sz) => { pageSize = sz; currentPage = 1; renderOrdersTable(getFilteredOrders()); }
  });

  tbody.querySelectorAll("tr").forEach(tr => {
    tr.addEventListener("click", (e) => {
      if (e.target.closest("button")) return;
      selectOrderRow(tr.getAttribute("data-id"));
    });
  });
}

function selectOrderRow(id) {
  selectedId = id;
  const tbody = document.getElementById("ordersTbody");
  if (!tbody) return;

  tbody.querySelectorAll("tr").forEach(tr => {
    const isCur = tr.getAttribute("data-id") === id;
    tr.classList.toggle("selected", isCur);
    const cb = tr.querySelector(".row-checkbox");
    if (cb) cb.checked = isCur;
  });

  document.getElementById("btnOrderDelete").disabled = !id;
}

function setupOrderEvents() {
  document.getElementById("btnOrderRefresh")?.addEventListener("click", loadOrdersData);
  document.getElementById("btnOrderAdd")?.addEventListener("click", openOrderForm);
  document.getElementById("btnOrderDelete")?.addEventListener("click", () => {
    if (selectedId) deleteOrder(selectedId);
  });
  document.getElementById("orderSearchInput")?.addEventListener("input", () => {
    currentPage = 1;
    renderOrdersTable(getFilteredOrders());
  });

  window.xnkViewOrder = (id) => viewOrder(id);
  window.xnkDeleteOrder = (id) => deleteOrder(id);
}

// ==================== CREATE PO MODAL ====================
async function openOrderForm() {
  const [supRes, prodRes] = await Promise.all([
    api.get("/api/suppliers?pageSize=100"),
    api.get("/api/products?pageSize=100")
  ]);

  const suppliers = supRes.data.items;
  const products = prodRes.data.items;

  const title = document.getElementById("modalTitle");
  const tabs = document.getElementById("modalTabs");
  const body = document.getElementById("modalBody");
  const footer = document.getElementById("modalFooter");

  tabs.style.display = "none";
  title.innerHTML = `Tạo mới Đơn mua hàng quốc tế (Purchase Order - PO)`;

  body.innerHTML = `
    <form id="orderForm">
      <div class="form-row-3">
        <div class="form-group">
          <label class="form-label required">Số PO (PO Number)</label>
          <input type="text" id="poNum" class="form-input" required value="PO-${new Date().getFullYear()}-${Math.floor(1000 + Math.random() * 9000)}">
        </div>
        <div class="form-group">
          <label class="form-label required">Ngày đặt hàng</label>
          <input type="date" id="poDate" class="form-input" required value="${new Date().toISOString().split('T')[0]}">
        </div>
        <div class="form-group">
          <label class="form-label required">Nhà cung cấp</label>
          <select id="poSupplier" class="form-select" required>
            <option value="">-- Chọn nhà cung cấp --</option>
            ${suppliers.map(s => `<option value="${s.id}">${s.companyName} (${s.country})</option>`).join('')}
          </select>
        </div>
      </div>

      <div class="form-row-2">
        <div class="form-group">
          <label class="form-label">Điều kiện giao hàng (Incoterm)</label>
          <select id="poTerm" class="form-select">
            <option value="CIF">CIF</option>
            <option value="FOB">FOB</option>
            <option value="EXW">EXW</option>
            <option value="CFR">CFR</option>
          </select>
        </div>
        <div class="form-group">
          <label class="form-label">Ngày giao hàng dự kiến</label>
          <input type="date" id="poExpectedDate" class="form-input">
        </div>
      </div>

      <div style="margin: 16px 0 8px 0; font-weight: 700; font-size: 13px; color: var(--text-main);">Chi tiết mặt hàng đặt mua</div>
      <div class="grid-card" style="margin-bottom: 14px; height:auto;">
        <table class="misa-table">
          <thead>
            <tr>
              <th>Sản phẩm / Mã sợi</th>
              <th style="width: 150px;">Số lượng (kg)</th>
              <th style="width: 150px;">Đơn giá ($ USD)</th>
              <th style="width: 170px; text-align:right;">Thành tiền ($)</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>
                <select id="poProdId" class="form-select" required>
                  <option value="">-- Chọn mặt hàng sợi --</option>
                  ${products.map(p => `<option value="${p.id}">${p.sku} - ${p.name}</option>`).join('')}
                </select>
              </td>
              <td><input type="number" id="poItemQty" class="form-input" value="10000" min="1"></td>
              <td><input type="number" step="0.01" id="poItemPrice" class="form-input" value="2.30" min="0"></td>
              <td style="text-align:right; font-family:var(--font-mono);"><strong id="poItemTotal">$23,000.00</strong></td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="form-group">
        <label class="form-label">Ghi chú đơn hàng</label>
        <textarea id="poNotes" class="form-textarea" rows="2" placeholder="Ghi chú điều khoản thanh toán, quy cách đóng gói..."></textarea>
      </div>
    </form>
  `;

  footer.innerHTML = `
    <button type="button" class="btn btn-default" onclick="window.closeModal()">Hủy bỏ</button>
    <button type="button" id="btnSaveOrder" class="btn btn-primary">Lưu đơn PO</button>
  `;

  const calcTotal = () => {
    const q = parseFloat(document.getElementById("poItemQty").value) || 0;
    const p = parseFloat(document.getElementById("poItemPrice").value) || 0;
    document.getElementById("poItemTotal").textContent = `$${Number(q * p).toLocaleString('en-US', { minimumFractionDigits: 2 })}`;
  };
  document.getElementById("poItemQty").oninput = calcTotal;
  document.getElementById("poItemPrice").oninput = calcTotal;

  document.getElementById("btnSaveOrder").onclick = async () => {
    const poNumber = document.getElementById("poNum").value.trim();
    const supplierId = document.getElementById("poSupplier").value;
    const productId = document.getElementById("poProdId").value;
    const qty = parseFloat(document.getElementById("poItemQty").value) || 0;
    const price = parseFloat(document.getElementById("poItemPrice").value) || 0;

    if (!poNumber || !supplierId || !productId || qty <= 0) {
      showToast("Vui lòng nhập đầy đủ thông tin số PO, nhà cung cấp và sản phẩm", "error");
      return;
    }

    const payload = {
      poNumber,
      poDate: new Date(document.getElementById("poDate").value).toISOString(),
      supplierId,
      deliveryTerm: document.getElementById("poTerm").value,
      expectedDeliveryDate: document.getElementById("poExpectedDate").value ? new Date(document.getElementById("poExpectedDate").value).toISOString() : null,
      currency: "USD",
      notes: document.getElementById("poNotes").value.trim() || null,
      items: [
        { productId, quantity: qty, unitPrice: price }
      ]
    };

    try {
      await api.post("/api/orders/purchase", payload);
      showToast("Tạo Đơn mua hàng PO thành công!");
      window.closeModal();
      await loadOrdersData();
    } catch (err) {
      // Handled
    }
  };

  window.openModal();
}

async function viewOrder(id) {
  try {
    const res = await api.get(`/api/orders/purchase/${id}`);
    const o = res.data;

    const title = document.getElementById("modalTitle");
    const tabs = document.getElementById("modalTabs");
    const body = document.getElementById("modalBody");
    const footer = document.getElementById("modalFooter");

    tabs.style.display = "none";
    title.innerHTML = `Chi tiết Đơn hàng PO: <strong style="font-family:var(--font-mono);color:var(--brand-primary);">${o.poNumber}</strong>`;

    body.innerHTML = `
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 14px; background: var(--bg-subtle); border: 1px solid var(--border-color); padding: 14px 16px; border-radius: var(--radius-md); margin-bottom: 16px; font-size: 13px;">
        <div><span style="color:var(--text-muted);">Nhà cung cấp:</span><br><strong>${o.supplierName}</strong></div>
        <div><span style="color:var(--text-muted);">Ngày PO:</span><br><strong>${new Date(o.poDate).toLocaleDateString('vi-VN')}</strong></div>
        <div><span style="color:var(--text-muted);">Incoterm:</span><br><span class="chip chip-gray">${o.deliveryTerm || 'CIF'}</span></div>
        <div><span style="color:var(--text-muted);">Tổng lượng đặt:</span><br><strong style="font-family:var(--font-mono);">${Number(o.orderedQuantity || 0).toLocaleString()} kg</strong></div>
        <div><span style="color:var(--text-muted);">Tổng tiền:</span><br><strong style="color: var(--amis-green); font-family:var(--font-mono); font-size: 14.5px;">$${Number(o.totalValue || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })} ${o.currency}</strong></div>
        <div><span style="color:var(--text-muted);">Trạng thái:</span><br><span class="chip chip-info">${o.status}</span></div>
      </div>

      <div style="font-weight: 700; margin-bottom: 8px; color: var(--text-main);">Chi tiết các mặt hàng</div>
      <div class="grid-card" style="height:auto;">
        <table class="misa-table">
          <thead>
            <tr>
              <th>Mã SKU</th>
              <th>Tên hàng hóa</th>
              <th style="text-align:right;">Số lượng (kg)</th>
              <th style="text-align:right;">Đơn giá ($)</th>
              <th style="text-align:right;">Thành tiền ($)</th>
            </tr>
          </thead>
          <tbody>
            ${o.items.map(it => `
              <tr>
                <td><strong style="font-family:var(--font-mono);">${it.sku || '-'}</strong></td>
                <td>${it.productName || '-'}</td>
                <td style="text-align:right; font-family:var(--font-mono);">${Number(it.quantity || 0).toLocaleString()}</td>
                <td style="text-align:right; font-family:var(--font-mono);">$${Number(it.unitPrice || 0).toFixed(4)}</td>
                <td style="text-align:right; font-family:var(--font-mono);"><strong>$${Number(it.totalValue || 0).toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong></td>
              </tr>
            `).join('')}
          </tbody>
        </table>
      </div>
    `;

    footer.innerHTML = `
      <button type="button" class="btn btn-default" onclick="window.closeModal()">Đóng</button>
    `;

    window.openModal();
  } catch (err) {
    // Handled
  }
}

async function deleteOrder(id) {
  const o = ordersList.find(x => x.id === id);
  const confirmed = await showConfirm({
    title: 'Xóa Đơn mua hàng PO',
    message: 'Bạn có chắc chắn muốn xóa đơn đặt hàng này khỏi hệ thống?',
    highlight: o?.poNumber || id,
    type: 'danger',
    confirmText: 'Xóa đơn PO',
    cancelText: 'Hủy bỏ'
  });
  if (!confirmed) return;

  try {
    await api.delete(`/api/orders/purchase/${id}`);
    showToast("Đã xóa đơn hàng thành công!");
    selectedId = null;
    await loadOrdersData();
  } catch (err) {
    // Handled
  }
}
