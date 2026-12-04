// frontend/src/features/shipping/shipping.js
/**
 * Phân hệ Vận chuyển (Booking / Container & Seal / Tracking)
 * Hiện đang tạm khóa — đang phát triển.
 */

const FEATURE_META = {
  booking: {
    icon: 'calendar-clock',
    title: 'Booking Vận Tải Biển',
    desc: 'Quản lý yêu cầu đặt chỗ (Booking), xác nhận hãng tàu và lịch cắt máng (SI / VGM / Closing Time).'
  },
  containers: {
    icon: 'container',
    title: 'Quản Lý Container & Số Chì (Seal)',
    desc: 'Theo dõi danh sách số Container, số Seal, loại cont (20\'DC / 40\'HQ) và tình trạng hạ bãi / trả rỗng.'
  },
  tracking: {
    icon: 'compass',
    title: 'Theo Dõi Hải Trình Tàu / ETD / ETA',
    desc: 'Giám sát hành trình tàu biển theo thời gian thực, lịch khởi hành (ETD) và dự kiến cập cảng (ETA).'
  }
};

export function renderShipping(container, subTab = 'booking') {
  const meta = FEATURE_META[subTab] || FEATURE_META.booking;

  container.innerHTML = `
    <div style="min-height:calc(100vh - 116px); display:flex; align-items:center; justify-content:center; padding:32px 20px;">
      <div style="max-width:520px; width:100%; background:var(--bg-surface); border:1px solid var(--border-color); border-radius:14px; padding:40px 34px; text-align:center; box-shadow:var(--shadow-md);">
        <div style="width:56px; height:56px; margin:0 auto 18px; border-radius:14px; background:var(--amis-blue-light); border:1px solid rgba(29, 78, 216, 0.2); display:flex; align-items:center; justify-content:center; color:var(--brand-primary);">
          <i data-lucide="${meta.icon}" style="width:26px;height:26px;"></i>
        </div>

        <div class="chip chip-warning" style="margin-bottom:14px;">
          <span style="width:6px; height:6px; border-radius:50%; background:currentColor;"></span>
          <span>Phân hệ đang phát triển</span>
        </div>

        <h2 style="margin:0 0 8px; font-family:var(--font-display); font-size:20px; font-weight:700; color:var(--text-main);">
          ${meta.title}
        </h2>

        <p style="margin:0 0 14px; font-size:13.5px; line-height:1.6; color:var(--text-secondary);">
          ${meta.desc}
        </p>

        <p style="margin:0 0 24px; font-size:12.5px; line-height:1.55; color:var(--text-muted); background:var(--bg-subtle); border:1px solid var(--border-color); border-radius:9px; padding:12px 16px;">
          Trong khi phân hệ độc lập đang hoàn thiện, bạn có thể quản lý đầy đủ số vận đơn (B/L), số Container, Seal và lịch tàu ETD / ETA trực tiếp trong hồ sơ từng lô hàng.
        </p>

        <div style="display:flex; align-items:center; justify-content:center; gap:10px; flex-wrap:wrap;">
          <button type="button" class="btn btn-primary" onclick="window.appNavigateTo('shipments')">
            Về Danh sách lô hàng
          </button>
          <button type="button" class="btn btn-secondary" onclick="window.appNavigateTo('bill-of-lading')">
            Mở Vận đơn (B/L)
          </button>
        </div>
      </div>
    </div>
  `;

  window.lucide?.createIcons();
}
