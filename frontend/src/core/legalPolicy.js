/**
 * IMEX N — Chính Sách Bảo Vệ Dữ Liệu Cá Nhân & Thông Báo Xử Lý Dữ Liệu
 * Tuân thủ Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 (Quốc hội khóa XV, hiệu lực 01/01/2026),
 * Nghị định số 356/2025/NĐ-CP (hiệu lực 01/01/2026, thay thế NĐ 13/2023/NĐ-CP),
 * Luật An ninh mạng 116/2025/QH15 và chuẩn đối chiếu mhfed/vn-law-check.
 */
import { API_BASE, api, toast } from './api.js';
import { auth } from './auth.js';

export const PDP_POLICY_VERSION = 'PDP-91/2025-v1.0';
export const PDP_EFFECTIVE_DATE = '01/01/2026';

const FALLBACK_CONTROLLER = {
  policyVersion: PDP_POLICY_VERSION,
  effectiveDate: PDP_EFFECTIVE_DATE,
  lawReference: 'Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 & Nghị định 356/2025/NĐ-CP',
  controllerNameVi: 'Đơn vị vận hành Hệ thống Quản trị Xuất Nhập Khẩu IMEX N',
  controllerName: 'IMEX N Enterprise',
  taxCode: 'Theo Hồ sơ Công ty Bên A (mục Đối tác → Thông tin Công ty)',
  address: 'Trụ sở chính của Doanh nghiệp vận hành hệ thống IMEX N tại Việt Nam',
  tel: 'Liên hệ Quản trị Hệ thống / Phòng Hành chính - Pháp chế',
  email: 'dpo@imexn.internal',
  representative: 'Người đại diện theo pháp luật của Doanh nghiệp',
  dpoDepartment: 'Bộ phận Quản trị Hệ thống & Bảo vệ Dữ liệu Cá nhân (DPO)',
  incidentNotificationMaxHours: 72
};

let cachedControllerInfo = null;
let escHandler = null;

function esc(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function fmtDateTimeVi(isoStr) {
  if (!isoStr) return '—';
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return String(isoStr);
    return d.toLocaleString('vi-VN', {
      day: '2-digit', month: '2-digit', year: 'numeric',
      hour: '2-digit', minute: '2-digit', second: '2-digit'
    });
  } catch {
    return String(isoStr);
  }
}

export async function loadLegalControllerInfo(force = false) {
  if (cachedControllerInfo && !force) return cachedControllerInfo;
  try {
    const res = await fetch(`${API_BASE}/api/auth/legal-info`, {
      method: 'GET',
      headers: { Accept: 'application/json' }
    });
    if (res.ok) {
      const json = await res.json();
      if (json?.success && json?.data) {
        cachedControllerInfo = { ...FALLBACK_CONTROLLER, ...json.data };
        updateLoginControllerSlot(cachedControllerInfo);
        return cachedControllerInfo;
      }
    }
  } catch {
    // Graceful fallback when API is offline
  }
  cachedControllerInfo = { ...FALLBACK_CONTROLLER };
  updateLoginControllerSlot(cachedControllerInfo);
  return cachedControllerInfo;
}

function updateLoginControllerSlot(info) {
  const nameEl = document.getElementById('login-legal-controller-name');
  const metaEl = document.getElementById('login-legal-controller-meta');
  if (nameEl) {
    nameEl.textContent = info.controllerNameVi || info.controllerName || FALLBACK_CONTROLLER.controllerNameVi;
  }
  if (metaEl) {
    const parts = [];
    if (info.taxCode && !info.taxCode.startsWith('Theo Hồ sơ')) parts.push(`MST: ${info.taxCode}`);
    if (info.email) parts.push(`DPO: ${info.email}`);
    else parts.push(info.dpoDepartment);
    metaEl.textContent = parts.join(' · ');
  }
}

const POLICY_SECTIONS = [
  { id: 'sec-1',  num: '1',  title: 'Căn cứ pháp lý & Phạm vi áp dụng' },
  { id: 'sec-2',  num: '2',  title: 'Bên Kiểm soát dữ liệu & Đầu mối DPO' },
  { id: 'sec-3',  num: '3',  title: 'Phân loại Dữ liệu cá nhân & Lưu trữ trình duyệt' },
  { id: 'sec-4',  num: '4',  title: 'Mục đích xử lý & Tách biệt sự đồng ý' },
  { id: 'sec-5',  num: '5',  title: 'Nguyên tắc Sự đồng ý hợp lệ (Điều 9)' },
  { id: 'sec-6',  num: '6',  title: 'Quyền & Nghĩa vụ Chủ thể dữ liệu (Điều 4, 10, 13, 14)' },
  { id: 'sec-7',  num: '7',  title: 'Các hành vi bị nghiêm cấm (Điều 7)' },
  { id: 'sec-8',  num: '8',  title: 'Thời hạn lưu trữ, Xóa, Hủy & Khử nhận dạng' },
  { id: 'sec-9',  num: '9',  title: 'Chuyển giao & Chuyển dữ liệu xuyên biên giới' },
  { id: 'sec-10', num: '10', title: 'Bảo mật kỹ thuật & Thông báo sự cố ≤ 72 giờ' },
  { id: 'sec-11', num: '11', title: 'Ngoại lệ (Điều 19), Hiệu lực & Điều khoản sử dụng' }
];

function buildFullPolicySectionsHtml(info) {
  const ctrlNameVi = esc(info.controllerNameVi || FALLBACK_CONTROLLER.controllerNameVi);
  const ctrlNameEn = esc(info.controllerName || FALLBACK_CONTROLLER.controllerName);
  const taxCode = esc(info.taxCode || FALLBACK_CONTROLLER.taxCode);
  const address = esc(info.address || FALLBACK_CONTROLLER.address);
  const tel = esc(info.tel || FALLBACK_CONTROLLER.tel);
  const email = esc(info.email || FALLBACK_CONTROLLER.email);
  const rep = esc(info.representative || FALLBACK_CONTROLLER.representative);
  const dpo = esc(info.dpoDepartment || FALLBACK_CONTROLLER.dpoDepartment);

  return `
    <article class="pdp-article" id="pdp-sec-1">
      <h4><span>Điều 1.</span> Căn cứ pháp lý &amp; Phạm vi áp dụng</h4>
      <p>
        Chính sách Bảo vệ Dữ liệu Cá nhân &amp; Thông báo Xử lý Dữ liệu Cá nhân này (sau đây gọi là <strong>“Chính sách”</strong>)
        được xây dựng và ban hành tuân thủ đầy đủ các văn bản quy phạm pháp luật hiện hành của nước Cộng hòa xã hội chủ nghĩa Việt Nam:
      </p>
      <ul>
        <li><strong>Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15</strong> được Quốc hội khóa XV, kỳ họp thứ 9 thông qua ngày <strong>26/06/2025</strong>, có hiệu lực thi hành từ ngày <strong>01/01/2026</strong>;</li>
        <li><strong>Nghị định số 356/2025/NĐ-CP</strong> ngày <strong>31/12/2025</strong> của Chính phủ quy định chi tiết một số điều và biện pháp thi hành Luật Bảo vệ dữ liệu cá nhân (hiệu lực từ 01/01/2026, thay thế Nghị định số 13/2023/NĐ-CP);</li>
        <li><strong>Luật An ninh mạng số 116/2025/QH15</strong>, Luật Giao dịch điện tử, Luật Kế toán và Luật Hải quan liên quan đến an toàn hệ thống thông tin và lưu trữ chứng từ xuất nhập khẩu.</li>
      </ul>
      <p>
        Chính sách áp dụng cho toàn bộ cán bộ, nhân viên, quản trị viên nội bộ khi đăng nhập, khai thác <strong>Hệ thống Quản trị Xuất Nhập Khẩu IMEX N</strong> (phiên bản Web Portal và Ứng dụng di động Android), đồng thời điều chỉnh việc xử lý thông tin liên hệ cá nhân của người đại diện/đầu mối đối tác phát sinh trong bộ chứng từ ngoại thương.
      </p>
    </article>

    <article class="pdp-article" id="pdp-sec-2">
      <h4><span>Điều 2.</span> Bên Kiểm soát &amp; Xử lý dữ liệu cá nhân và Đầu mối BVDLCN (DPO)</h4>
      <p>Căn cứ <strong>Điều 9 khoản 2</strong> và <strong>Điều 33 Luật số 91/2025/QH15</strong> cùng <strong>Nghị định 356/2025/NĐ-CP</strong>, thông tin định danh Bên Kiểm soát và Xử lý dữ liệu cá nhân được công khai minh bạch trước thời điểm thu thập:</p>
      <div class="pdp-info-table-wrap">
        <table class="pdp-info-table">
          <tbody>
            <tr><th>Đơn vị Kiểm soát &amp; Xử lý DLCN</th><td><strong>${ctrlNameVi}</strong>${ctrlNameEn && ctrlNameEn !== ctrlNameVi ? ` <span class="pdp-muted">(${ctrlNameEn})</span>` : ''}</td></tr>
            <tr><th>Mã số thuế / Đăng ký DN</th><td><code>${taxCode}</code></td></tr>
            <tr><th>Địa chỉ trụ sở</th><td>${address}</td></tr>
            <tr><th>Người đại diện theo pháp luật</th><td>${rep}</td></tr>
            <tr><th>Bộ phận / Nhân sự BVDLCN (DPO)</th><td>${dpo}</td></tr>
            <tr><th>Kênh tiếp nhận yêu cầu &amp; sự cố</th><td>Email: <strong>${email}</strong> · Điện thoại: <strong>${tel}</strong></td></tr>
            <tr><th>Phiên bản &amp; Ngày hiệu lực</th><td><code>${esc(info.policyVersion || PDP_POLICY_VERSION)}</code> · Hiệu lực từ <strong>${esc(info.effectiveDate || PDP_EFFECTIVE_DATE)}</strong></td></tr>
          </tbody>
        </table>
      </div>
    </article>

    <article class="pdp-article" id="pdp-sec-3">
      <h4><span>Điều 3.</span> Phân loại Dữ liệu cá nhân thu thập &amp; Lưu trữ trình duyệt</h4>
      <p>Theo phân loại tại <strong>Nghị định 356/2025/NĐ-CP</strong> và <strong>Điều 11 Luật số 91/2025/QH15</strong>, hệ thống IMEX N áp dụng nguyên tắc tối thiểu hóa dữ liệu và chỉ xử lý các nhóm thông tin sau:</p>
      <ul>
        <li><strong>3.1. Dữ liệu cá nhân cơ bản:</strong> Họ và tên, tên đăng nhập (<code>Username</code>), địa chỉ email công vụ, số điện thoại liên hệ, phòng ban, chức danh/vai trò phân quyền (<code>Role</code>), địa chỉ IP truy cập, thông tin trình duyệt/thiết bị (<code>User-Agent</code>), thời điểm đăng nhập/đăng xuất và Nhật ký thao tác nghiệp vụ (<code>Audit Log</code>).</li>
        <li><strong>3.2. Dữ liệu cá nhân nhạy cảm (chỉ phát sinh khi được phân quyền nghiệp vụ):</strong> Thông tin chứng thực tài khoản khai báo hải quan điện tử VNACCS/VCIS hoặc thông tin người đại diện ký chứng từ xuất nhập khẩu. Hệ thống <strong>không</strong> thu thập dữ liệu sinh trắc học, tình trạng sức khỏe, tín ngưỡng, định vị GPS ngầm hay dữ liệu cá nhân của trẻ em.</li>
        <li><strong>3.3. Bộ nhớ trình duyệt (LocalStorage / SessionStorage) &amp; Tài nguyên ngoài:</strong>
          <ul>
            <li>IMEX N <strong>không</strong> sử dụng cookie quảng cáo, không tích hợp mã theo dõi hành vi bên thứ ba (không gắn Google Analytics, Meta Pixel, TikTok Pixel).</li>
            <li>Mặc định sau khi đăng nhập, mã phiên xác thực JWT chỉ lưu tạm tại <code>sessionStorage</code> và <strong>tự động xóa khi đóng tab trình duyệt</strong>.</li>
            <li>Mã phiên chỉ lưu lâu dài vào <code>localStorage</code> <strong>khi và chỉ khi</strong> người dùng chủ động tích chọn ô tùy chọn <em>“Duy trì phiên làm việc”</em>.</li>
            <li>Các tùy chọn hiển thị thuần giao diện (chế độ Sáng/Tối, cấu hình ẩn/hiện cột bảng) lưu cục bộ trên trình duyệt, không chứa dữ liệu nhạy cảm. Giao diện Web có thể tải bộ phông chữ tiếng Việt từ Google Fonts CDN (chỉ truyền yêu cầu tải font, không gửi thông tin tài khoản hay dữ liệu nghiệp vụ).</li>
          </ul>
        </li>
      </ul>
    </article>

    <article class="pdp-article" id="pdp-sec-4">
      <h4><span>Điều 4.</span> Mục đích xử lý dữ liệu &amp; Tách biệt sự đồng ý</h4>
      <p>Tuân thủ <strong>Điều 3</strong> và <strong>Điều 9 khoản 4 điểm a, b Luật số 91/2025/QH15</strong>, từng mục đích xử lý được tách bạch rõ ràng để chủ thể dữ liệu tự quyết định:</p>
      <div class="pdp-purpose-grid">
        <div class="pdp-purpose-card is-required">
          <div class="pdp-purpose-head">
            <span class="pdp-badge is-req">Mục đích 1 · Thiết yếu</span>
            <strong>Xác thực, Phân quyền &amp; Nhật ký An toàn (Audit Log)</strong>
          </div>
          <p>Xác minh danh tính đăng nhập (BCrypt + JWT), kiểm soát quyền truy cập 8 phân hệ XNK, bảo vệ tính toàn vẹn hồ sơ chứng từ/tờ khai hải quan và ghi nhận Audit Log (thời gian, IP, thao tác) nhằm phòng ngừa truy cập trái phép và truy vết kiểm toán nội bộ.</p>
        </div>
        <div class="pdp-purpose-card is-optional">
          <div class="pdp-purpose-head">
            <span class="pdp-badge is-opt">Mục đích 2 · Tùy chọn độc lập</span>
            <strong>Duy trì phiên đăng nhập trên trình duyệt (LocalStorage)</strong>
          </div>
          <p>Giữ trạng thái đăng nhập thuận tiện giữa các lần mở trình duyệt. Đây là mục đích <strong>hoàn toàn tự nguyện</strong>: nếu bạn <strong>không tích chọn</strong>, bạn vẫn đăng nhập và sử dụng đầy đủ mọi tính năng bình thường với phiên tạm (<code>sessionStorage</code>).</p>
        </div>
      </div>
      <p style="margin-top:10px;">
        Ngoài ra, hệ thống xử lý dữ liệu liên quan đến hồ sơ lao động nội bộ (<strong>Điều 25</strong>) và lưu trữ chứng từ kế toán – hải quan – thuế theo đúng nghĩa vụ pháp luật quy định tại <strong>Điều 19 Luật số 91/2025/QH15</strong>.
      </p>
    </article>

    <article class="pdp-article" id="pdp-sec-5">
      <h4><span>Điều 5.</span> Nguyên tắc Sự đồng ý hợp lệ &amp; Nghĩa vụ chứng minh (Điều 9)</h4>
      <p>Thực hiện nguyên văn <strong>Khoản 4, Điều 9 Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15</strong>:</p>
      <blockquote class="pdp-legal-quote">
        <strong>Khoản 4, Điều 9 Luật số 91/2025/QH15:</strong> Sự đồng ý của chủ thể dữ liệu cá nhân phải bảo đảm các nguyên tắc:
        (a) Thể hiện sự đồng ý đối với từng mục đích;
        (b) Không được kèm theo điều kiện bắt buộc phải đồng ý với các mục đích khác với nội dung thỏa thuận;
        (c) Sự đồng ý có hiệu lực cho đến khi chủ thể dữ liệu cá nhân thay đổi sự đồng ý đó hoặc theo quy định của pháp luật;
        (d) <strong>Sự im lặng hoặc không phản hồi không được coi là sự đồng ý.</strong>
      </blockquote>
      <ul>
        <li><strong>Cấm thiết kế đánh lừa (No Dark Patterns):</strong> Toàn bộ các ô checkbox đồng ý tại màn hình đăng nhập đều ở trạng thái <strong>chưa tích sẵn (unchecked)</strong>. Hệ thống không sử dụng bất kỳ tuyên bố đồng ý ngầm nào kiểu <em>“Bằng việc tiếp tục sử dụng, bạn mặc nhiên đồng ý”</em>.</li>
        <li><strong>Bằng chứng điện tử kiểm chứng được (Điều 9 khoản 2 &amp; 3):</strong> Mỗi lần người dùng tích chọn đồng ý và đăng nhập, hệ thống ghi nhận biên nhận đồng ý điện tử vào bảng <code>AuditLogs</code> trên PostgreSQL (gồm: phiên bản chính sách, dấu thời gian UTC/VN, danh sách mục đích đã chọn, địa chỉ IP và định danh trình duyệt). Người dùng có thể xem lại, in hoặc sao chép biên nhận này bất kỳ lúc nào.</li>
      </ul>
    </article>

    <article class="pdp-article" id="pdp-sec-6">
      <h4><span>Điều 6.</span> Quyền và Nghĩa vụ của Chủ thể dữ liệu cá nhân</h4>
      <p>Theo <strong>Điều 4, Điều 10, Điều 13 và Điều 14 Luật số 91/2025/QH15</strong>, bạn có đầy đủ các quyền sau đối với dữ liệu cá nhân của mình:</p>
      <ol>
        <li><strong>Quyền được biết:</strong> Được thông báo minh bạch về hoạt động xử lý dữ liệu trước khi thực hiện (qua Thông báo này tại màn hình đăng nhập).</li>
        <li><strong>Quyền đồng ý hoặc không đồng ý:</strong> Chủ động quyết định tích chọn hoặc từ chối từng mục đích xử lý dữ liệu cá nhân.</li>
        <li><strong>Quyền xem, truy cập và nhận bản sao dữ liệu:</strong> Tự xem hồ sơ, xem biên nhận đồng ý và tải xuống bản sao dữ liệu cá nhân định dạng JSON trong mục <em>Quyền riêng tư &amp; Dữ liệu cá nhân</em> sau khi đăng nhập.</li>
        <li><strong>Quyền rút lại sự đồng ý (Điều 10):</strong> Có quyền gửi yêu cầu bằng văn bản điện tử rút lại sự đồng ý đã cấp (trừ trường hợp xử lý theo nghĩa vụ luật định tại Điều 19). Việc rút lại không ảnh hưởng đến tính hợp pháp của hoạt động xử lý đã thực hiện trước thời điểm rút lại.</li>
        <li><strong>Quyền yêu cầu chỉnh sửa dữ liệu cá nhân (Điều 13):</strong> Tự cập nhật thông tin cá nhân tại trang <em>Hồ sơ cá nhân</em> hoặc gửi yêu cầu chỉnh sửa tới DPO/Quản trị viên.</li>
        <li><strong>Quyền yêu cầu xóa, hủy, khử nhận dạng dữ liệu cá nhân (Điều 14):</strong> Yêu cầu xóa/hủy dữ liệu khi không còn mục đích xử lý hoặc đã rút lại sự đồng ý, trừ phần pháp luật kế toán – hải quan – lao động bắt buộc lưu giữ.</li>
        <li><strong>Quyền hạn chế hoặc phản đối xử lý dữ liệu (Điều 10):</strong> Yêu cầu hạn chế phạm vi xử lý khi có nghi ngờ về mục đích hoặc tính chính xác của dữ liệu.</li>
        <li><strong>Quyền khiếu nại, tố cáo, khởi kiện và yêu cầu bồi thường thiệt hại:</strong> Theo quy định của Luật 91/2025/QH15 và pháp luật có liên quan.</li>
      </ol>
      <p><strong>Nghĩa vụ của chủ thể dữ liệu (Điều 4):</strong> Tự bảo vệ mật khẩu và tài khoản truy cập, không chia sẻ tài khoản cho người khác, cung cấp thông tin chính xác và tuân thủ nghĩa vụ bảo mật đối với dữ liệu cá nhân của nhân sự, khách hàng và nhà cung cấp trên hệ thống.</p>
    </article>

    <article class="pdp-article" id="pdp-sec-7">
      <h4><span>Điều 7.</span> Các hành vi bị nghiêm cấm (Điều 7 Luật số 91/2025/QH15)</h4>
      <ul>
        <li>Nghiêm cấm mua, bán dữ liệu cá nhân dưới mọi hình thức;</li>
        <li>Nghiêm cấm thu thập, sao chép, trích xuất, chia sẻ hoặc phát tán trái phép danh bạ nhân sự, khách hàng, nhà cung cấp và chứng từ có chứa dữ liệu cá nhân ra ngoài phạm vi công việc được phân quyền;</li>
        <li>Nghiêm cấm sử dụng dữ liệu cá nhân trái mục đích đã thông báo hoặc cản trở việc thực hiện quyền hợp pháp của chủ thể dữ liệu.</li>
      </ul>
    </article>

    <article class="pdp-article" id="pdp-sec-8">
      <h4><span>Điều 8.</span> Thời hạn lưu trữ, Xóa, Hủy &amp; Khử nhận dạng dữ liệu (Điều 14 &amp; Điều 25)</h4>
      <ul>
        <li><strong>Hồ sơ tài khoản nhân sự:</strong> Lưu trữ trong suốt thời gian làm việc theo quan hệ lao động (<strong>Điều 25 Luật 91/2025/QH15</strong>). Khi chấm dứt hợp đồng lao động, tài khoản bị vô hiệu hóa ngay lập tức và dữ liệu không thuộc diện lưu trữ bắt buộc sẽ được xóa, hủy hoặc khử nhận dạng theo quy trình nội bộ.</li>
        <li><strong>Nhật ký hệ thống (Audit Log) &amp; Biên nhận đồng ý:</strong> Lưu trữ phục vụ bảo đảm an ninh mạng, chứng minh sự đồng ý và kiểm toán theo quy định của Luật An ninh mạng và Luật Kế toán.</li>
        <li><strong>Chứng từ XNK, Hợp đồng, Invoice, Tờ khai hải quan:</strong> Lưu trữ tối thiểu <strong>05 – 10 năm</strong> theo quy định bắt buộc của Luật Hải quan và Luật Kế toán.</li>
      </ul>
    </article>

    <article class="pdp-article" id="pdp-sec-9">
      <h4><span>Điều 9.</span> Chuyển giao dữ liệu &amp; Chuyển dữ liệu cá nhân xuyên biên giới (Điều 17 &amp; Điều 20)</h4>
      <ul>
        <li>Hệ thống IMEX N vận hành trên hạ tầng máy chủ nội bộ (<strong>On-Premise PostgreSQL</strong> đặt tại Việt Nam). Hệ thống <strong>không</strong> chuyển dữ liệu tài khoản người dùng sang dịch vụ quảng cáo hay nền tảng đám mây nước ngoài trái phép.</li>
        <li>Trường hợp phát sinh việc gửi chứng từ thương mại quốc tế (Sales Contract, Commercial Invoice, Packing List, B/L có chứa họ tên, chức danh, email hoặc điện thoại liên hệ của người đại diện/đầu mối phụ trách) cho đối tác nhập khẩu, nhà cung cấp hoặc hãng tàu ở nước ngoài nhằm thực hiện hợp đồng ngoại thương: Doanh nghiệp thực hiện nguyên tắc tối thiểu hóa dữ liệu theo <strong>Điều 17</strong> và lập <strong>Hồ sơ đánh giá tác động chuyển dữ liệu cá nhân xuyên biên giới</strong> theo <strong>Điều 20 Luật 91/2025/QH15</strong> và <strong>Nghị định 356/2025/NĐ-CP</strong> khi thuộc diện áp dụng.</li>
      </ul>
    </article>

    <article class="pdp-article" id="pdp-sec-10">
      <h4><span>Điều 10.</span> Biện pháp bảo vệ kỹ thuật &amp; Thông báo sự cố vi phạm trong 72 giờ (Điều 12, 23, 33)</h4>
      <ul>
        <li><strong>Biện pháp kỹ thuật &amp; tổ chức (Điều 12 &amp; Điều 33):</strong> Mật khẩu người dùng được băm một chiều bằng thuật toán <strong>BCrypt</strong> (không lưu dạng văn bản thuần); xác thực phiên bằng <strong>JWT Bearer</strong> có thời hạn hết hiệu lực tự động; phân quyền chi tiết theo vai trò trên 8 phân hệ nghiệp vụ; kiểm soát truy cập sao lưu cơ sở dữ liệu PostgreSQL; ghi nhận Audit Log chống chối bỏ.</li>
        <li><strong>Quy trình ứng phó &amp; Thông báo vi phạm ≤ 72 giờ (Điều 23 Luật 91/2025/QH15):</strong> Khi phát hiện sự cố lộ, mất, truy cập trái phép hoặc xâm phạm dữ liệu cá nhân có nguy cơ gây thiệt hại, Bên Kiểm soát dữ liệu lập tức cô lập sự cố, lập biên bản xác nhận và thực hiện <strong>thông báo tới Cơ quan chuyên trách bảo vệ dữ liệu cá nhân (Cục An ninh mạng và phòng, chống tội phạm sử dụng công nghệ cao — A05, Bộ Công an)</strong> và chủ thể dữ liệu bị ảnh hưởng trong thời hạn <strong>không quá 72 giờ</strong> kể từ thời điểm phát hiện.</li>
      </ul>
    </article>

    <article class="pdp-article" id="pdp-sec-11">
      <h4><span>Điều 11.</span> Trường hợp xử lý không cần sự đồng ý (Điều 19), Cập nhật &amp; Điều khoản sử dụng</h4>
      <ul>
        <li><strong>Ngoại lệ theo Điều 19 Luật 91/2025/QH15:</strong> Dữ liệu cá nhân có thể được xử lý không cần sự đồng ý trong các trường hợp luật định (bảo vệ tính mạng, sức khỏe trong tình huống khẩn cấp; thực hiện nghĩa vụ theo yêu cầu bằng văn bản của cơ quan nhà nước có thẩm quyền; phục vụ quốc phòng, an ninh quốc gia, trật tự an toàn xã hội; phòng, chống dịch bệnh và thiên tai).</li>
        <li><strong>Điều khoản sử dụng hệ thống nội bộ:</strong> Tài khoản IMEX N được cấp đích danh cho từng nhân sự. Người dùng chịu trách nhiệm trước Doanh nghiệp và pháp luật đối với mọi thao tác phát sinh từ tài khoản của mình; không cố ý vượt quyền, can thiệp kỹ thuật trái phép hoặc phát tán dữ liệu giá mua/bán, định mức và hồ sơ hải quan ra bên ngoài.</li>
        <li><strong>Cập nhật Chính sách:</strong> Mọi sửa đổi, bổ sung làm thay đổi mục đích hoặc phạm vi xử lý dữ liệu cá nhân sẽ được công bố số phiên bản mới, ngày hiệu lực mới và yêu cầu người dùng xác nhận đồng ý rõ ràng lại bằng thao tác chủ động (không áp dụng cơ chế đồng ý ngầm).</li>
      </ul>
    </article>
  `;
}

function buildComplianceAuditHtml() {
  const rows = [
    {
      law: 'Luật 91/2025/QH15 · Điều 9.4(d)',
      rule: 'Sự im lặng hoặc không phản hồi không được coi là sự đồng ý; cấm checkbox tích sẵn (pre-checked) và câu chữ đồng ý ngầm',
      impl: 'Cả 2 checkbox tại màn hình Đăng nhập (Web & APK) đều mặc định CHƯA tích. Chặn đăng nhập & hiển thị cảnh báo nếu chưa tích ô bắt buộc. Loại bỏ hoàn toàn câu “tiếp tục sử dụng đồng nghĩa đồng ý”.',
      status: 'Đạt chuẩn'
    },
    {
      law: 'Luật 91/2025/QH15 · Điều 9.4(a), (b)',
      rule: 'Thể hiện sự đồng ý đối với từng mục đích; không kèm điều kiện bắt buộc đồng ý mục đích phụ',
      impl: 'Tách riêng 2 ô chọn độc lập: (1) Xác thực & Audit Log (Bắt buộc vận hành) và (2) Duy trì phiên bằng localStorage (Tùy chọn — bỏ chọn vẫn đăng nhập bình thường bằng sessionStorage tự xóa khi đóng tab).',
      status: 'Đạt chuẩn'
    },
    {
      law: 'Luật 91/2025/QH15 · Điều 9.2',
      rule: 'Thông báo rõ loại dữ liệu, mục đích, Bên Kiểm soát DLCN và quyền chủ thể trước khi thu thập; có thể in, sao chép',
      impl: 'Hiển thị tóm tắt chính sách + thông tin Bên Kiểm soát trực tiếp dưới mục thông tin đăng nhập, kèm nút mở Toàn văn 11 mục & nút In/Lưu bản sao PDF-HTML ngay trước khi đăng nhập.',
      status: 'Đạt chuẩn'
    },
    {
      law: 'Luật 91/2025/QH15 · Điều 9.2 & 9.3',
      rule: 'Nghĩa vụ chứng minh sự đồng ý bằng định dạng điện tử kiểm chứng được',
      impl: 'Backend AuthController + AuthService ghi biên nhận đồng ý (phiên bản chính sách, thời điểm UTC, mục đích đã chọn, IP, User-Agent) vào bảng AuditLogs của PostgreSQL mỗi phiên đăng nhập.',
      status: 'Đạt chuẩn'
    },
    {
      law: 'NĐ 356/2025/NĐ-CP (hiệu lực 01/01/2026)',
      rule: 'Không viện dẫn văn bản hết hiệu lực (NĐ 13/2023/NĐ-CP); phân định rõ DLCN cơ bản/nhạy cảm & đầu mối DPO',
      impl: 'Toàn văn chính sách cập nhật đúng Luật 91/2025/QH15 & Nghị định 356/2025/NĐ-CP; công khai đầu mối DPO lấy động từ Hồ sơ Công ty Bên A (không lộ STK ngân hàng).',
      status: 'Đạt chuẩn'
    },
    {
      law: 'Luật 91/2025/QH15 · Điều 4, 10, 13, 14',
      rule: 'Bảo đảm thực thi quyền truy cập, xuất bản sao, chỉnh sửa, rút lại sự đồng ý, hạn chế xử lý và xóa dữ liệu',
      impl: 'Tích hợp trung tâm Quyền Chủ thể ngay trong ứng dụng: xuất dữ liệu cá nhân JSON (GET /api/auth/my-privacy-data), sửa hồ sơ (/profile), gửi yêu cầu điện tử có mã biên nhận DSR-... (POST /api/auth/privacy-request).',
      status: 'Đạt chuẩn'
    },
    {
      law: 'Luật 91/2025/QH15 · Điều 12, 23 & ANM 116/2025',
      rule: 'Bảo vệ kỹ thuật (mã hóa, phân quyền, Audit Log), không tracking ngầm & quy trình thông báo sự cố ≤ 72 giờ tới Cục A05',
      impl: 'BCrypt + JWT Bearer + RBAC 8 phân hệ + PostgreSQL On-Premise; không gắn Google Analytics / Meta Pixel; quy định rõ quy trình báo cáo Cục A05 (Bộ Công an) trong tối đa 72 giờ.',
      status: 'Đạt chuẩn'
    }
  ];

  return `
    <div class="pdp-audit-intro">
      <div class="pdp-audit-banner">
        <strong>Đối chiếu chuẩn tuân thủ pháp lý Việt Nam (tham chiếu khung kiểm tra <code>mhfed/vn-law-check</code>)</strong>
        <span>Phạm vi: Luật Bảo vệ dữ liệu cá nhân số 91/2025/QH15 · Nghị định 356/2025/NĐ-CP · Luật An ninh mạng 116/2025/QH15</span>
      </div>
    </div>
    <div class="pdp-audit-table-wrap">
      <table class="pdp-audit-table">
        <thead>
          <tr>
            <th style="width:205px;">Điều khoản pháp lý</th>
            <th style="width:28%;">Yêu cầu bắt buộc</th>
            <th>Cơ chế triển khai thực tế tại IMEX N</th>
            <th style="width:98px; text-align:center;">Trạng thái</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(r => `
            <tr>
              <td><code class="pdp-law-code">${esc(r.law)}</code></td>
              <td>${esc(r.rule)}</td>
              <td>${esc(r.impl)}</td>
              <td style="text-align:center;"><span class="pdp-pass-pill">${esc(r.status)}</span></td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

async function renderRightsTabContent(host, info) {
  if (!auth.isAuthenticated()) {
    host.innerHTML = `
      <div class="pdp-rights-guest">
        <div class="pdp-rights-guest-box">
          <h4>Thực thi Quyền của Chủ thể Dữ liệu (Điều 4, 10, 13, 14 Luật 91/2025/QH15)</h4>
          <p>
            Sau khi đăng nhập tài khoản IMEX N, bạn có thể trực tiếp thực hiện ngay trên hệ thống:
          </p>
          <ul>
            <li><strong>Xem &amp; in Biên nhận đồng ý điện tử</strong> (phiên bản chính sách, thời gian, phạm vi mục đích, IP);</li>
            <li><strong>Tải xuống bản sao Dữ liệu cá nhân (JSON)</strong> theo Điều 4 Luật 91/2025/QH15;</li>
            <li><strong>Chỉnh sửa thông tin cá nhân</strong> trực tiếp theo Điều 13;</li>
            <li><strong>Gửi yêu cầu Rút lại sự đồng ý / Hạn chế xử lý / Xóa dữ liệu / Khiếu nại</strong> (Điều 10 &amp; Điều 14) và nhận ngay <strong>mã biên nhận điện tử <code>DSR-...</code></strong>.</li>
          </ul>
          <div class="pdp-rights-contact">
            <span><strong>Trường hợp chưa đăng nhập hoặc cần hỗ trợ khẩn cấp:</strong> gửi văn bản/email tới <strong>${esc(info.dpoDepartment)}</strong> qua địa chỉ <strong>${esc(info.email || FALLBACK_CONTROLLER.email)}</strong> (${esc(info.tel || FALLBACK_CONTROLLER.tel)}).</span>
          </div>
        </div>
      </div>
    `;
    return;
  }

  host.innerHTML = `
    <div class="pdp-rights-loading">
      <div class="spinner"></div>
      <span>Đang tải hồ sơ dữ liệu cá nhân &amp; biên nhận đồng ý điện tử…</span>
    </div>
  `;

  try {
    const res = await api.get('/api/auth/my-privacy-data');
    const data = res?.data;
    if (!data) throw new Error('Không lấy được dữ liệu');

    const latestConsent = data.consentRecords?.[0] || null;
    let parsedLatest = null;
    if (latestConsent?.payloadJson) {
      try { parsedLatest = JSON.parse(latestConsent.payloadJson); } catch {}
    }

    host.innerHTML = `
      <div class="pdp-rights-grid">
        <div class="pdp-rights-card">
          <div class="pdp-rights-card-head">
            <div>
              <h5>Biên nhận Đồng ý Điện tử &amp; Bản sao Dữ liệu (Điều 4 &amp; Điều 9)</h5>
              <span class="pdp-muted">Định dạng điện tử kiểm chứng được lưu tại PostgreSQL AuditLog</span>
            </div>
            <div class="pdp-rights-actions">
              <button type="button" class="pdp-btn pdp-btn-secondary" id="pdpGoEditProfileBtn">Chỉnh sửa hồ sơ (Đ.13)</button>
              <button type="button" class="pdp-btn pdp-btn-primary" id="pdpExportJsonBtn">Tải bản sao JSON (Đ.4)</button>
            </div>
          </div>

          <div class="pdp-receipt-box">
            <div><span>Chủ thể dữ liệu:</span> <strong>${esc(data.profile?.fullName)} (@${esc(data.profile?.username)})</strong></div>
            <div><span>Email / Vai trò:</span> <strong>${esc(data.profile?.email)} · ${esc(data.profile?.roleName)}</strong></div>
            <div><span>Phiên bản chính sách đã đồng ý:</span> <code>${esc(parsedLatest?.policyVersion || PDP_POLICY_VERSION)}</code></div>
            <div><span>Thời điểm xác nhận gần nhất:</span> <strong>${fmtDateTimeVi(latestConsent?.timestampUtc)}</strong> ${latestConsent?.ipAddress ? `<span class="pdp-muted">(IP: ${esc(latestConsent.ipAddress)})</span>` : ''}</div>
            <div><span>Phạm vi mục đích đã chọn:</span> <strong>${parsedLatest?.consentPersistSession ? 'Xác thực & Audit Log + Duy trì phiên (localStorage)' : 'Xác thực & Audit Log (Phiên tạm sessionStorage)'}</strong></div>
          </div>

          <h6 class="pdp-subhead">Lịch sử ghi nhận yêu cầu quyền chủ thể gần đây (${data.rightsRequests?.length || 0})</h6>
          ${data.rightsRequests?.length ? `
            <div class="pdp-mini-list">
              ${data.rightsRequests.slice(0, 6).map(r => `
                <div class="pdp-mini-item">
                  <div class="pdp-mini-desc">${esc(r.description)}</div>
                  <div class="pdp-mini-time">${fmtDateTimeVi(r.timestampUtc)}</div>
                </div>
              `).join('')}
            </div>
          ` : `<p class="pdp-muted" style="margin:6px 0 0; font-size:12.5px;">Chưa có yêu cầu rút lại sự đồng ý, hạn chế xử lý hay xóa dữ liệu nào được gửi.</p>`}
        </div>

        <div class="pdp-rights-card">
          <div class="pdp-rights-card-head">
            <div>
              <h5>Gửi Yêu cầu Thực thi Quyền Chủ thể Dữ liệu (Điều 10 &amp; Điều 14)</h5>
              <span class="pdp-muted">Ghi nhận văn bản điện tử kiểm chứng được gửi tới Bộ phận BVDLCN (DPO)</span>
            </div>
          </div>

          <form id="pdpRightsRequestForm" class="pdp-rights-form">
            <div class="pdp-form-row">
              <label for="pdpReqType">Loại yêu cầu theo Luật số 91/2025/QH15</label>
              <select id="pdpReqType" required>
                <option value="WITHDRAW_CONSENT">Rút lại sự đồng ý xử lý dữ liệu cá nhân (Điều 10)</option>
                <option value="RESTRICT_PROCESSING">Hạn chế / Phản đối xử lý dữ liệu cá nhân (Điều 4 &amp; Điều 10)</option>
                <option value="DELETE_DATA">Yêu cầu xóa, hủy hoặc khử nhận dạng dữ liệu (Điều 14)</option>
                <option value="RECTIFY_DATA">Yêu cầu chỉnh sửa dữ liệu cá nhân (Điều 13)</option>
                <option value="COMPLAINT">Khiếu nại / Phản ánh về bảo vệ dữ liệu cá nhân (Điều 4)</option>
              </select>
            </div>
            <div class="pdp-form-row">
              <label for="pdpReqReason">Nội dung chi tiết yêu cầu (tối thiểu 5 ký tự)</label>
              <textarea id="pdpReqReason" rows="3" required minlength="5" maxlength="1000" placeholder="Mô tả cụ thể phạm vi dữ liệu hoặc lý do yêu cầu xử lý..."></textarea>
            </div>
            <div class="pdp-form-foot">
              <span class="pdp-muted" style="font-size:11.5px;">Lưu ý: Nếu rút lại đồng ý duy trì phiên, bạn có thể đăng xuất để xóa ngay token cục bộ.</span>
              <button type="submit" class="pdp-btn pdp-btn-primary" id="pdpReqSubmitBtn">Gửi yêu cầu điện tử</button>
            </div>
            <div id="pdpReqResult" class="pdp-req-result" style="display:none;"></div>
          </form>
        </div>
      </div>
    `;

    document.getElementById('pdpExportJsonBtn')?.addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `DuLieuCaNhan_${data.profile?.username || 'user'}_${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      toast('Đã tải xuống bản sao Dữ liệu Cá nhân (JSON) theo Điều 4 Luật 91/2025/QH15', 'success');
    });

    document.getElementById('pdpGoEditProfileBtn')?.addEventListener('click', () => {
      closeLegalPolicyModal();
      window.appNavigateTo?.('profile');
    });

    const reqForm = document.getElementById('pdpRightsRequestForm');
    reqForm?.addEventListener('submit', async (e) => {
      e.preventDefault();
      const requestType = document.getElementById('pdpReqType')?.value;
      const reason = (document.getElementById('pdpReqReason')?.value || '').trim();
      const submitBtn = document.getElementById('pdpReqSubmitBtn');
      const resultEl = document.getElementById('pdpReqResult');

      if (reason.length < 5) {
        toast('Vui lòng nhập nội dung yêu cầu tối thiểu 5 ký tự.', 'warning');
        return;
      }

      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.textContent = 'Đang ghi nhận…';
      }
      try {
        const resp = await api.post('/api/auth/privacy-request', { requestType, reason });
        const rc = resp?.data;
        if (resultEl && rc) {
          resultEl.style.display = 'block';
          resultEl.innerHTML = `
            <strong>Đã ghi nhận thành công · Mã biên nhận: <code>${esc(rc.receiptCode)}</code></strong>
            <div>${esc(rc.message)}</div>
          `;
        }
        toast(`Đã ghi nhận yêu cầu quyền chủ thể dữ liệu (${rc?.receiptCode || 'OK'})`, 'success');
        if (document.getElementById('pdpReqReason')) document.getElementById('pdpReqReason').value = '';
      } catch {
        // Error toast already handled in api.js
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.textContent = 'Gửi yêu cầu điện tử';
        }
      }
    });
  } catch {
    host.innerHTML = `<div class="pdp-rights-guest"><p class="pdp-muted">Không thể tải dữ liệu hồ sơ quyền riêng tư lúc này. Vui lòng thử lại.</p></div>`;
  }
}

export async function printLegalPolicyDocument() {
  const info = await loadLegalControllerInfo();
  const win = window.open('', '_blank', 'width=960,height=760');
  if (!win) {
    toast('Trình duyệt đang chặn cửa sổ in. Vui lòng cho phép popup để in bản Chính sách.', 'warning');
    return;
  }
  win.document.write(`
    <!DOCTYPE html>
    <html lang="vi">
    <head>
      <meta charset="UTF-8">
      <title>Chính Sách Bảo Vệ Dữ Liệu Cá Nhân — IMEX N (${esc(info.policyVersion || PDP_POLICY_VERSION)})</title>
      <style>
        body { font-family: "Segoe UI", Arial, sans-serif; color: #0f172a; line-height: 1.55; margin: 28px 36px; font-size: 13px; }
        h1 { font-size: 18px; margin: 0 0 4px; color: #0b2545; text-transform: uppercase; }
        .meta { font-size: 12px; color: #475569; margin-bottom: 18px; padding-bottom: 10px; border-bottom: 2px solid #16528e; }
        h4 { font-size: 14px; margin: 16px 0 6px; color: #16528e; }
        h4 span { margin-right: 4px; }
        ul, ol { margin: 6px 0 8px 20px; padding: 0; }
        li { margin-bottom: 4px; }
        blockquote { margin: 8px 0; padding: 10px 14px; border-left: 3px solid #16528e; background: #f8fafc; font-style: italic; }
        table { width: 100%; border-collapse: collapse; margin: 8px 0 12px; font-size: 12.5px; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 9px; text-align: left; vertical-align: top; }
        th { background: #f1f5f9; width: 32%; font-weight: 600; }
        code { font-family: Consolas, monospace; background: #f1f5f9; padding: 1px 4px; border-radius: 3px; font-size: 12px; }
        .pdp-purpose-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
        .pdp-purpose-card { border: 1px solid #cbd5e1; padding: 10px; border-radius: 6px; }
        .pdp-badge { display: inline-block; font-size: 11px; font-weight: 700; margin-bottom: 4px; color: #16528e; }
        @media print { body { margin: 14mm; } }
      </style>
    </head>
    <body>
      <h1>Chính Sách Bảo Vệ Dữ Liệu Cá Nhân &amp; Thông Báo Xử Lý Dữ Liệu</h1>
      <div class="meta">
        Hệ thống Quản trị Xuất Nhập Khẩu IMEX N · Phiên bản <strong>${esc(info.policyVersion || PDP_POLICY_VERSION)}</strong> ·
        Căn cứ <strong>Luật số 91/2025/QH15</strong> (Quốc hội khóa XV) &amp; <strong>Nghị định 356/2025/NĐ-CP</strong> (hiệu lực từ ${esc(info.effectiveDate || PDP_EFFECTIVE_DATE)}) ·
        Ngày in: ${new Date().toLocaleString('vi-VN')}
      </div>
      ${buildFullPolicySectionsHtml(info)}
      <script>window.onload = () => { window.print(); };<\/script>
    </body>
    </html>
  `);
  win.document.close();
}

export function closeLegalPolicyModal() {
  const overlay = document.getElementById('pdpPolicyOverlay');
  if (overlay) {
    overlay.classList.remove('is-open');
    overlay.setAttribute('aria-hidden', 'true');
  }
  if (escHandler) {
    document.removeEventListener('keydown', escHandler, true);
    escHandler = null;
  }
}

export async function openLegalPolicyModal({ tab = 'policy', section = null } = {}) {
  const info = await loadLegalControllerInfo();

  let overlay = document.getElementById('pdpPolicyOverlay');
  if (!overlay) {
    overlay = document.createElement('div');
    overlay.id = 'pdpPolicyOverlay';
    overlay.className = 'pdp-modal-overlay';
    overlay.setAttribute('aria-hidden', 'true');
    document.body.appendChild(overlay);
  }

  overlay.innerHTML = `
    <div class="pdp-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="pdpModalTitle">
      <div class="pdp-modal-header">
        <div class="pdp-modal-title-wrap">
          <div class="pdp-modal-kicker">
            <span class="pdp-law-pill">Luật số 91/2025/QH15 · Quốc hội khóa XV</span>
            <span class="pdp-ver-pill">NĐ 356/2025/NĐ-CP · ${esc(info.policyVersion || PDP_POLICY_VERSION)}</span>
          </div>
          <h3 id="pdpModalTitle" class="pdp-modal-title">Chính Sách Bảo Vệ Dữ Liệu Cá Nhân &amp; Thông Báo Xử Lý Dữ Liệu</h3>
        </div>
        <div class="pdp-modal-head-actions">
          <button type="button" class="pdp-btn pdp-btn-secondary" id="pdpPrintBtn" title="In hoặc lưu bản sao văn bản theo Điều 9 khoản 2">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
            <span>In / Lưu bản sao</span>
          </button>
          <button type="button" class="pdp-modal-close" id="pdpCloseBtn" aria-label="Đóng cửa sổ chính sách">&times;</button>
        </div>
      </div>

      <div class="pdp-modal-tabs" role="tablist">
        <button type="button" class="pdp-tab-btn ${tab === 'policy' ? 'active' : ''}" data-pdp-tab="policy" role="tab">
          Toàn văn Chính sách (11 Điều)
        </button>
        <button type="button" class="pdp-tab-btn ${tab === 'audit' ? 'active' : ''}" data-pdp-tab="audit" role="tab">
          Bảng đối chiếu Tuân thủ (vn-law-check)
        </button>
        <button type="button" class="pdp-tab-btn ${tab === 'rights' ? 'active' : ''}" data-pdp-tab="rights" role="tab">
          Quyền Chủ thể &amp; Biên nhận đồng ý
        </button>
      </div>

      <div class="pdp-modal-body">
        <div class="pdp-pane ${tab === 'policy' ? 'active' : ''}" data-pdp-pane="policy">
          <div class="pdp-policy-layout">
            <aside class="pdp-toc" aria-label="Mục lục chính sách">
              <div class="pdp-toc-title">Mục lục (11 Điều)</div>
              ${POLICY_SECTIONS.map(s => `
                <button type="button" class="pdp-toc-link" data-pdp-jump="pdp-${s.id}">
                  <span class="pdp-toc-num">${s.num}.</span>
                  <span>${esc(s.title)}</span>
                </button>
              `).join('')}
            </aside>
            <div class="pdp-policy-scroll" id="pdpPolicyScroll">
              ${buildFullPolicySectionsHtml(info)}
            </div>
          </div>
        </div>

        <div class="pdp-pane ${tab === 'audit' ? 'active' : ''}" data-pdp-pane="audit">
          <div class="pdp-pane-scroll">
            ${buildComplianceAuditHtml()}
          </div>
        </div>

        <div class="pdp-pane ${tab === 'rights' ? 'active' : ''}" data-pdp-pane="rights">
          <div class="pdp-pane-scroll" id="pdpRightsPaneHost"></div>
        </div>
      </div>

      <div class="pdp-modal-footer">
        <span class="pdp-footer-note">
          Hiệu lực thi hành từ <strong>${esc(info.effectiveDate || PDP_EFFECTIVE_DATE)}</strong> · Không sử dụng đồng ý ngầm hay checkbox tích sẵn (Điều 9.4 Luật 91/2025/QH15).
        </span>
        <button type="button" class="pdp-btn pdp-btn-primary" id="pdpFooterCloseBtn">Đã hiểu &amp; Đóng</button>
      </div>
    </div>
  `;

  // Wire close & backdrop click
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeLegalPolicyModal();
  });
  overlay.querySelector('#pdpCloseBtn')?.addEventListener('click', closeLegalPolicyModal);
  overlay.querySelector('#pdpFooterCloseBtn')?.addEventListener('click', closeLegalPolicyModal);
  overlay.querySelector('#pdpPrintBtn')?.addEventListener('click', printLegalPolicyDocument);

  // Wire tabs
  const switchTab = (nextTab) => {
    overlay.querySelectorAll('[data-pdp-tab]').forEach(b => b.classList.toggle('active', b.getAttribute('data-pdp-tab') === nextTab));
    overlay.querySelectorAll('[data-pdp-pane]').forEach(p => p.classList.toggle('active', p.getAttribute('data-pdp-pane') === nextTab));
    if (nextTab === 'rights') {
      const host = overlay.querySelector('#pdpRightsPaneHost');
      if (host) renderRightsTabContent(host, info);
    }
  };

  overlay.querySelectorAll('[data-pdp-tab]').forEach(btn => {
    btn.addEventListener('click', () => switchTab(btn.getAttribute('data-pdp-tab')));
  });

  // Wire TOC jump links
  overlay.querySelectorAll('[data-pdp-jump]').forEach(btn => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-pdp-jump');
      const targetEl = overlay.querySelector(`#${targetId}`);
      if (targetEl) targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  });

  // Open overlay
  overlay.classList.add('is-open');
  overlay.setAttribute('aria-hidden', 'false');

  if (tab === 'rights') {
    const host = overlay.querySelector('#pdpRightsPaneHost');
    if (host) renderRightsTabContent(host, info);
  }

  if (section && tab === 'policy') {
    setTimeout(() => {
      const targetEl = overlay.querySelector(`#pdp-${section}`);
      if (targetEl) targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
  }

  if (escHandler) document.removeEventListener('keydown', escHandler, true);
  escHandler = (e) => {
    if (e.key === 'Escape') {
      e.stopImmediatePropagation();
      closeLegalPolicyModal();
    }
  };
  document.addEventListener('keydown', escHandler, true);
}

export function initLoginLegalBindings() {
  loadLegalControllerInfo();

  document.querySelectorAll('[data-open-pdp]').forEach(el => {
    el.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      const tab = el.getAttribute('data-open-pdp') || 'policy';
      const sec = el.getAttribute('data-pdp-sec') || null;
      openLegalPolicyModal({ tab, section: sec });
    });
  });

  document.getElementById('btn-print-login-policy')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    printLegalPolicyDocument();
  });

  const consentCb = document.getElementById('login-consent-required');
  const consentWrap = document.getElementById('login-consent-box');
  const consentErr = document.getElementById('login-consent-error');
  consentCb?.addEventListener('change', () => {
    if (consentCb.checked) {
      consentWrap?.classList.remove('has-error');
      if (consentErr) consentErr.style.display = 'none';
    }
  });
}

if (typeof window !== 'undefined') {
  window.openLegalPolicyModal = openLegalPolicyModal;
}
