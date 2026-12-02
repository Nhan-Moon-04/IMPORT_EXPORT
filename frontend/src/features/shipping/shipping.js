// frontend/src/features/shipping/shipping.js
/**
 * Phân hệ Vận chuyển (Booking / Container & Seal / Tracking)
 * Hiện đang tạm khóa — đang phát triển.
 */

const FEATURE_META = {
  booking: {
    title: 'Booking Vận Tải Biển',
    desc: 'Quản lý yêu cầu đặt chỗ (Booking), xác nhận hãng tàu và lịch cắt máng (SI / VGM / Closing Time).'
  },
  containers: {
    title: 'Quản Lý Container & Số Chì (Seal)',
    desc: 'Theo dõi danh sách số Container, số Seal, loại cont (20\'DC / 40\'HQ) và tình trạng hạ bãi / trả rỗng.'
  },
  tracking: {
    title: 'Theo Dõi Hải Trình Tàu / ETD / ETA',
    desc: 'Giám sát hành trình tàu biển theo thời gian thực, lịch khởi hành (ETD) và dự kiến cập cảng (ETA).'
  }
};

export function renderShipping(container, subTab = 'booking') {
  const meta = FEATURE_META[subTab] || FEATURE_META.booking;

  container.innerHTML = `
    <div style="min-height:calc(100vh - 110px); display:flex; align-items:center; justify-content:center; padding:32px 20px; background:var(--bg-canvas, #f4f6f9);">
      <div style="max-width:500px; width:100%; background:var(--bg-surface, #ffffff); border:1px solid var(--border-color, #e2e8f0); border-radius:12px; padding:36px 32px; text-align:center; box-shadow:0 4px 16px rgba(15, 23, 42, 0.05);">
        <div style="width:56px; height:56px; margin:0 auto 16px; border-radius:14px; background:rgba(37, 99, 235, 0.08); border:1px solid rgba(37, 99, 235, 0.18); display:flex; align-items:center; justify-content:center; color:#2563eb;">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect>
            <path d="M7 11V7a5 5 0 0 1 10 0v4"></path>
          </svg>
        </div>

        <div style="display:inline-flex; align-items:center; gap:6px; padding:3px 10px; border-radius:999px; background:#fef3c7; color:#b45309; font-size:11.5px; font-weight:600; margin-bottom:12px;">
          <span style="width:6px; height:6px; border-radius:50%; background:#d97706;"></span>
          Tính năng đang phát triển
        </div>

        <h2 style="margin:0 0 8px; font-size:19px; font-weight:700; color:var(--text-primary, #0f172a);">
          ${meta.title}
        </h2>

        <p style="margin:0 0 12px; font-size:13px; line-height:1.6; color:var(--text-secondary, #475569);">
          ${meta.desc}
        </p>

        <p style="margin:0 0 24px; font-size:12.5px; line-height:1.55; color:var(--text-muted, #64748b); background:var(--bg-subtle, #f8fafc); border:1px solid var(--border-color, #e2e8f0); border-radius:8px; padding:10px 14px;">
          Phân hệ <strong>Vận chuyển</strong> hiện đang được tạm khóa để tiếp tục hoàn thiện. Trong thời gian này, bạn có thể quản lý số vận đơn (B/L), Container, Seal và ngày ETD/ETA trực tiếp trong chi tiết từng lô hàng.
        </p>

        <div style="display:flex; align-items:center; justify-content:center; gap:10px; flex-wrap:wrap;">
          <button type="button" class="misa-btn misa-btn-primary" onclick="window.appNavigateTo('shipments')">
            Về Danh sách lô hàng
          </button>
          <button type="button" class="misa-btn misa-btn-default" onclick="window.appNavigateTo('bill-of-lading')">
            Mở Vận đơn (B/L)
          </button>
        </div>
      </div>
    </div>
  `;
}
