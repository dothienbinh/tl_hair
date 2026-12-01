import { AppShell } from '../../components/app-shell';
import { getApiUrl } from '../../lib/api';

export default function SettingsPage() {
  return <AppShell eyebrow="Hệ thống" title="Ghi chú vận hành">
    <div className="page-content">
      <section className="settings-intro">
        <p className="eyebrow">SYSTEM OF RECORD</p>
        <h2>Ứng dụng ghi nhận công việc, không tự đi tìm lead hay tự đăng bài.</h2>
        <p>Người dùng đăng nhập bằng mật khẩu. Bot ghi lead, trạng thái, tin nhắn và cờ đã đăng qua API key. Frontend đang nói chuyện với API qua cùng origin <code>/backend</code>; API cấu hình là <code>{getApiUrl()}</code>.</p>
      </section>
      <section className="panel settings-card">
        <h2>Không còn tác vụ nền</h2>
        <p>Ứng dụng không chạy cron. Bot bên ngoài ghi lead, tin nhắn và cờ đã đăng qua API. Mã Apify, OpenAI và Meta vẫn nằm trong backend; các endpoint đó chỉ trả lời khi <code>AUTOMATION_ENABLED=true</code>, và không có lịch nào gọi chúng.</p>
      </section>
      <section className="warning-box">
        <strong>Cloudflare Access</strong>
        <p>Bot gọi API qua Cloudflare phải gửi cả service token (<code>CF-Access-Client-Id</code>, <code>CF-Access-Client-Secret</code>) và <code>Authorization: Bearer tlh_...</code>. Ứng dụng không kiểm tra header Cloudflare; Cloudflare làm việc đó trước khi request vào máy chủ.</p>
      </section>
    </div>
  </AppShell>;
}
