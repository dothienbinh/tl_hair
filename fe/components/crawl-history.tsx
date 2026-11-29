'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getCrawlHistory, type CrawlHistory } from '../lib/api';
import { formatNumber } from '../lib/presentation';
import { AppShell } from './app-shell';
import { EmptyState, SectionTitle, StatusBadge, Toast } from './ui';

function formatDate(value?: string) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('vi-VN', {
    dateStyle: 'short', timeStyle: 'short', timeZone: process.env.NEXT_PUBLIC_APP_TIMEZONE ?? 'Asia/Ho_Chi_Minh',
  }).format(new Date(value));
}

export function CrawlHistoryBoard() {
  const [history, setHistory] = useState<CrawlHistory[]>([]);
  const [isDemo, setIsDemo] = useState(false);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const result = await getCrawlHistory();
      setHistory(result.data);
      setIsDemo(result.isDemo);
      setError('');
    } catch {
      setError('Không thể tải lịch sử crawl. Hãy kiểm tra API NestJS.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const totals = useMemo(() => history.reduce(
    (summary, item) => ({
      runs: summary.runs + 1,
      total: summary.total + item.totalFound,
      newLeads: summary.newLeads + item.newLeads,
      existing: summary.existing + item.existingLeads,
    }),
    { runs: 0, total: 0, newLeads: 0, existing: 0 },
  ), [history]);

  return <AppShell eyebrow="Nguồn dữ liệu" title="Lịch sử crawl khách hàng">
    <div className="page-content">
      <Toast message={error || (isDemo ? 'Đang hiển thị dữ liệu mẫu. Nest API chưa phản hồi.' : '')} onClose={() => { setError(''); setIsDemo(false); }} />
      <section className="metrics-grid crawl-metrics">
        <Metric label="Lần crawl đã lưu" value={formatNumber(totals.runs)} icon="◷" tone="blue" />
        <Metric label="Tổng kết quả Apify" value={formatNumber(totals.total)} icon="⌁" tone="purple" />
        <Metric label="Khách hàng mới" value={formatNumber(totals.newLeads)} icon="＋" tone="green" />
        <Metric label="Khách hàng đã có" value={formatNumber(totals.existing)} icon="◎" tone="orange" />
      </section>
      <section className="panel list-panel">
        <SectionTitle title="Các lần crawl gần đây" hint="Mỗi lần chạy lưu số kết quả, khách hàng mới và khách hàng đã có trong hệ thống." action={<button className="outline-button" onClick={() => void load()}>↻ Làm mới</button>} />
        {history.length ? <div className="table-wrap"><table className="crawl-history-table"><thead><tr><th>THỜI GIAN</th><th>TỪ KHÓA</th><th>TRẠNG THÁI</th><th>TỔNG KẾT QUẢ</th><th>KHÁCH MỚI</th><th>KHÁCH ĐÃ CÓ</th><th>GHI CHÚ</th></tr></thead><tbody>
          {history.map((item) => <tr key={item._id}>
            <td><strong>{formatDate(item.startedAt)}</strong><small className="table-subtext">{item.completedAt ? `Hoàn tất ${formatDate(item.completedAt)}` : 'Đang xử lý'}</small></td>
            <td><span className="keyword-list">{item.searchStringsArray.length ? item.searchStringsArray.join(' · ') : 'Từ khóa mặc định'}</span></td>
            <td><StatusBadge status={item.status} /></td>
            <td>{formatNumber(item.totalFound)}</td>
            <td><span className="crawl-count crawl-count-new">+{formatNumber(item.newLeads)}</span></td>
            <td><span className="crawl-count">{formatNumber(item.existingLeads)}</span></td>
            <td>{item.errorMessage ? <span className="crawl-error">{item.errorMessage}</span> : <span className="muted">—</span>}</td>
          </tr>)}
        </tbody></table></div> : <EmptyState title="Chưa có lịch sử crawl" body="Lịch sử sẽ xuất hiện sau lần chạy Apify đầu tiên." />}
      </section>
      <section className="panel crawl-rule-panel">
        <SectionTitle title="Cách hệ thống nhận diện khách hàng đã có" hint="Các dấu hiệu được chuẩn hóa trước khi đối chiếu." />
        <div className="crawl-rules">
          <div><strong>Ưu tiên cao</strong><p>Google Maps URL, tên miền website, tài khoản Instagram, số điện thoại và WhatsApp.</p></div>
          <div><strong>Dự phòng</strong><p>Tên doanh nghiệp kết hợp với địa chỉ. Tên + thành phố + quốc gia chỉ dùng khi cả hai bản ghi đều chưa có định danh liên hệ.</p></div>
          <div><strong>Chuẩn hóa</strong><p>Bỏ khác biệt hoa thường, dấu câu, tham số theo dõi URL và định dạng số điện thoại.</p></div>
        </div>
      </section>
    </div>
  </AppShell>;
}

function Metric({ label, value, icon, tone }: { label: string; value: string; icon: string; tone: string }) {
  return <div className={`metric-card tone-${tone}`}><div className="metric-top"><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><small>Toàn bộ lịch sử đang hiển thị</small></div>;
}
