import { AppShell } from '../../components/app-shell';
import { getApiUrl } from '../../lib/api';
import { CrawlSettings } from '../../components/crawl-settings';

const configs = [
  ['Lead sourcing', 'APIFY_TOKEN, APIFY_GOOGLE_MAPS_ACTOR_ID', 'Tìm salon, technician và supplier từ Google Maps.'],
  ['AI assistant', 'OPENAI_API_KEY, OPENAI_MODEL', 'Chấm điểm lead, soạn outreach và caption.'],
  ['Instagram publish', 'INSTAGRAM_BUSINESS_ACCOUNT_ID, META_ACCESS_TOKEN', 'Xuất bản nội dung đã duyệt qua Meta Graph API.'],
];

export default function SettingsPage() {
  return <AppShell eyebrow="Hệ thống" title="Cài đặt & kết nối">
    <div className="page-content">
      <section className="settings-intro"><p className="eyebrow">MÁY CHỦ LOCAL</p><h2>Máy tính của bạn là nơi điều phối toàn bộ automation.</h2><p>MongoDB lưu dữ liệu của ứng dụng. Frontend hiện kết nối tới <code>{getApiUrl()}</code>.</p></section>
      <CrawlSettings />
      <section className="settings-grid"><div className="panel settings-card"><h2>Khởi động hệ thống</h2><ol><li><code>docker compose up -d</code><span>Khởi động MongoDB và Redis.</span></li><li><code>npm run start:dev</code><span>Chạy Nest API ở cổng 3000.</span></li><li><code>cd fe && npm run dev</code><span>Chạy sales console ở cổng 3001.</span></li></ol></div><div className="panel settings-card"><h2>Lịch automation đề xuất</h2><div className="schedule-row"><span>01:00</span><p>Crawl lead từ Apify</p></div><div className="schedule-row"><span>03:00</span><p>AI chấm điểm lead mới</p></div><div className="schedule-row"><span>04:00</span><p>Soạn bản nháp outreach</p></div><div className="schedule-row"><span>09:00</span><p>Tạo Reel</p></div><div className="schedule-row"><span>10:00</span><p>Tạo post</p></div><div className="schedule-row"><span>19:00</span><p>Publish nội dung đã duyệt</p></div></div></section>
      <section className="panel integration-panel"><div><p className="eyebrow">BIẾN MÔI TRƯỜNG BACKEND</p><h2>Kết nối dịch vụ bên ngoài</h2><p>Điền các giá trị vào <code>be/.env</code>. Không đưa secret vào frontend.</p></div><div className="integration-list">{configs.map(([name, keys, description]) => <article key={name}><span className="integration-dot" /><div><strong>{name}</strong><code>{keys}</code><p>{description}</p></div><span className="not-configured">Cần cấu hình</span></article>)}</div></section>
      <section className="warning-box"><strong>Lưu ý về gửi tin tự động</strong><p>Instagram và WhatsApp yêu cầu tài khoản Business, quyền API phù hợp và chính sách opt-in. Chỉ bật auto-send sau khi hệ thống xác nhận channel, template và giới hạn gửi hợp lệ.</p></section>
    </div>
  </AppShell>;
}
