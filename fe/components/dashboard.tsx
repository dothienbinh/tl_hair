'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getContent, getLeads, type ContentItem, type Lead, runAction } from '../lib/api';
import { formatNumber, initials, pipeline, statusLabel } from '../lib/presentation';
import { AppShell } from './app-shell';
import { SectionTitle, StatusBadge, Toast } from './ui';

type DashboardState = { leads: Lead[]; posts: ContentItem[]; reels: ContentItem[]; isDemo: boolean };

export function Dashboard() {
  const [state, setState] = useState<DashboardState | null>(null);
  const [notice, setNotice] = useState('');
  const [demoNoticeDismissed, setDemoNoticeDismissed] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [leadResult, contentResult] = await Promise.all([getLeads(), getContent()]);
    setState({ leads: leadResult.data, posts: contentResult.data.posts, reels: contentResult.data.reels, isDemo: leadResult.isDemo || contentResult.isDemo });
  }, []);

  useEffect(() => { void load(); }, [load]);

  const counts = useMemo(() => Object.fromEntries(pipeline.map((status) => [status, state?.leads.filter((lead) => lead.status === status).length ?? 0])), [state]);
  const conversion = state?.leads.length ? Math.round(((counts.interested + counts.converted) / state.leads.length) * 100) : 0;
  const newLeads = useMemo(
    () => (state?.leads ?? [])
      .filter((lead) => lead.status === 'new')
      .sort((a, b) => (b.createdAt ? Date.parse(b.createdAt) : 0) - (a.createdAt ? Date.parse(a.createdAt) : 0))
      .slice(0, 10),
    [state],
  );

  async function execute(id: string, label: string, path: string, body?: unknown) {
    setBusy(id); setNotice('');
    try {
      await runAction(path, 'POST', body);
      setNotice(`${label} đã được khởi chạy.`);
      await load();
    } catch {
      setNotice(`Không thể ${label.toLowerCase()}. Hãy kiểm tra API NestJS và biến NEXT_PUBLIC_API_URL.`);
    } finally { setBusy(null); }
  }

  return <AppShell eyebrow="Bảng điều hành" title="Tình hình sale hôm nay">
    <div className="page-content">
      <Toast message={notice || (state?.isDemo && !demoNoticeDismissed ? 'Đang hiển thị dữ liệu mẫu. Chạy Nest API để xem dữ liệu thật.' : '')} onClose={() => { setNotice(''); setDemoNoticeDismissed(true); }} />
      <section className="metrics-grid">
        <Metric label="Tổng khách hàng tiềm năng" value={state ? formatNumber(state.leads.length) : '—'} change="+18%" tone="blue" icon="◎" />
        <Metric label="Lead chất lượng" value={state ? formatNumber((counts.qualified ?? 0) + (counts.drafted ?? 0) + (counts.approved ?? 0)) : '—'} change="Điểm > 70" tone="purple" icon="✦" />
        <Metric label="Đã gửi lời mời" value={state ? formatNumber(counts.contacted ?? 0) : '—'} change="Hôm nay" tone="orange" icon="↗" />
        <Metric label="Tỷ lệ quan tâm" value={`${conversion}%`} change="Lead quan tâm" tone="green" icon="◌" />
      </section>
      <section className="split-grid main-split">
        <div className="panel pipeline-panel">
          <SectionTitle title="Phễu chuyển đổi" hint="Từ lead mới đến cơ hội có nhu cầu" action={<button className="text-button">Xem báo cáo →</button>} />
          <div className="pipeline-list">
            {pipeline.slice(0, 6).map((status, index) => {
              const count = counts[status] ?? 0; const max = Math.max(state?.leads.length ?? 1, 1);
              return <div className="pipeline-row" key={status}><span className="pipeline-step">0{index + 1}</span><span className="pipeline-name">{statusLabel(status)}</span><div className="pipeline-track"><span style={{ width: `${Math.max(8, (count / max) * 100)}%` }} /></div><strong>{formatNumber(count)}</strong></div>;
            })}
          </div>
          <div className="pipeline-foot"><span>↗ 12% so với tuần trước</span><span>{formatNumber(counts.converted ?? 0)} đã chuyển đổi</span></div>
        </div>
        <div className="panel action-panel">
          <SectionTitle title="Điều khiển automation" hint="Chạy thủ công hoặc theo lịch hàng ngày" />
          <div className="automation-list">
            <Action icon="⌁" title="Tìm khách hàng mới" text="Apify Google Maps · 01:00 hằng ngày" state="Sẵn sàng" busy={busy === 'crawl'} onClick={() => execute('crawl', 'Tìm khách hàng', '/leads/crawl', {})} />
            <Action icon="✦" title="Chấm điểm bằng AI" text="Phân loại và ưu tiên lead mới" state="Sẵn sàng" busy={busy === 'score'} onClick={() => execute('score', 'Chấm điểm lead', '/leads/score', { limit: 50 })} />
            <Action icon="↗" title="Mở danh sách nhắn tin" text="Toàn bộ lead đủ điều kiện · tối đa 50 tin/ngày" state="Danh sách đầy đủ" busy={false} buttonText="Mở" onClick={() => window.location.assign('/outreach')} />
          </div>
        </div>
      </section>
      <section className="panel recent-panel">
        <SectionTitle title="Khách hàng mới" hint="Tối đa 10 lead chưa được xử lý" action={<a className="outline-button" href="/leads">Mở danh sách lead</a>} />
        <div className="table-wrap"><table><thead><tr><th>STT</th><th>DOANH NGHIỆP</th><th>THỊ TRƯỜNG</th><th>LOẠI HÌNH</th><th>ĐIỂM AI</th><th>TRẠNG THÁI</th><th /></tr></thead><tbody>
          {newLeads.map((lead, index) => <tr key={lead._id}><td>{index + 1}</td><td><span className="lead-name"><span className="avatar lead-avatar">{initials(lead.businessName)}</span><span><strong>{lead.businessName}</strong><small>{lead.source === 'apify_google_maps' ? 'Google Maps' : 'Nhập thủ công'}</small></span></span></td><td>{lead.city ? `${lead.city}, ` : ''}{lead.country ?? '—'}</td><td>{lead.type ?? 'Hair business'}</td><td><span className="score">{lead.score ?? 0}</span></td><td><StatusBadge status={lead.status} /></td><td><a className="row-link" href={`/leads/${encodeURIComponent(lead._id)}`}>Chi tiết →</a></td></tr>)}
        </tbody></table></div>
      </section>
      <section className="bottom-grid">
        <div className="panel content-summary"><SectionTitle title="Nội dung hôm nay" hint="Instagram post & Reels" action={<a className="text-button" href="/content">Quản lý →</a>} />
          <div className="content-count"><span className="content-icon">◒</span><div><strong>{(state?.posts.length ?? 0) + (state?.reels.length ?? 0)} nội dung</strong><p>{state?.posts.filter((item) => item.status === 'pending_review').length ?? 0} bài đang chờ duyệt · {state?.reels.filter((item) => item.status === 'rendered').length ?? 0} reels sẵn sàng</p></div></div>
        </div>
        <div className="panel insight-card"><p className="insight-label">AI INSIGHT</p><strong>Salon tại New York và London đang có điểm chất lượng cao nhất.</strong><p>Ưu tiên gửi catalogue bulk hair và weft hair cho nhóm lead này.</p><a href="/leads">Xem đề xuất →</a></div>
      </section>
    </div>
  </AppShell>;
}

function Metric({ label, value, change, tone, icon }: { label: string; value: string; change: string; tone: string; icon: string }) {
  return <div className={`metric-card tone-${tone}`}><div className="metric-top"><span>{label}</span><i>{icon}</i></div><strong>{value}</strong><small>{change}</small></div>;
}

function Action({ icon, title, text, state, onClick, busy, buttonText = 'Chạy' }: { icon: string; title: string; text: string; state: string; onClick: () => void; busy: boolean; buttonText?: string }) {
  return <div className="automation-item"><span className="automation-icon">{icon}</span><div><strong>{title}</strong><p>{text}</p><small><span className="small-pulse" />{state}</small></div><button className="run-button" onClick={onClick} disabled={busy}>{busy ? 'Đang chạy…' : buttonText}</button></div>;
}
