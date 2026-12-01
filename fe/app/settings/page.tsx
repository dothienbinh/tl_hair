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
        <h2>Automation đang tắt</h2>
        <p>Mã Apify, OpenAI và Meta vẫn nằm trong backend nhưng cron và endpoint tương ứng không chạy khi <code>AUTOMATION_ENABLED</code> khác <code>true</code>. Không cần token Apify hay Meta cho vận hành hiện tại.</p>
      </section>
      <section className="warning-box">
        <strong>Cloudflare Access</strong>
        <p>Bot gọi API qua Cloudflare phải gửi cả service token (<code>CF-Access-Client-Id</code>, <code>CF-Access-Client-Secret</code>) và <code>Authorization: Bearer tlh_...</code>. Ứng dụng không kiểm tra header Cloudflare; Cloudflare làm việc đó trước khi request vào máy chủ.</p>
      </section>
    </div>
  </AppShell>;
}
