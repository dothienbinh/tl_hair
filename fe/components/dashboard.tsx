'use client';

import { useEffect, useMemo, useState } from 'react';
import { getFollowUps, getLeads, type Lead } from '../lib/api';
import { formatNumber, pipeline, statusLabel } from '../lib/presentation';
import { AppShell } from './app-shell';
import { SectionTitle } from './ui';

export function Dashboard() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [followUps, setFollowUps] = useState<Lead[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([getLeads(), getFollowUps()])
      .then(([leadResult, due]) => {
        setLeads(leadResult.data);
        setFollowUps(due);
      })
      .catch(() => setError('Không tải được số liệu. Hãy kiểm tra phiên đăng nhập và API.'));
  }, []);

  const counts = useMemo(() => Object.fromEntries(pipeline.map((status) => [status, leads.filter((lead) => lead.status === status).length])), [leads]);

  return (
    <AppShell eyebrow="Sổ ghi" title="TL Hair hôm nay">
      <div className="page-content">
        {error && <p className="notice">{error}</p>}
        <section className="metrics-grid">
          <Metric label="Tổng lead" value={formatNumber(leads.length)} hint="Không xóa cứng" tone="blue" />
          <Metric label="Lead mới" value={formatNumber(counts.new ?? 0)} hint="Chờ đủ điều kiện" tone="purple" />
          <Metric label="Follow-up hôm nay" value={formatNumber(followUps.length)} hint="Theo múi giờ ứng dụng" tone="orange" />
          <Metric label="Thành công" value={formatNumber(counts.won ?? 0)} hint="Won" tone="green" />
        </section>
        <section className="split-grid main-split">
          <div className="panel pipeline-panel">
            <SectionTitle title="Trạng thái lead" hint="new → qualified → assigned → contacted → replied → interested → quoted → sample → won, hoặc lost" />
            <div className="pipeline-list">
              {pipeline.map((status, index) => {
                const count = counts[status] ?? 0;
                const max = Math.max(leads.length, 1);
                return <div className="pipeline-row" key={status}><span className="pipeline-step">0{index + 1}</span><span className="pipeline-name">{statusLabel(status)}</span><div className="pipeline-track"><span style={{ width: `${Math.max(count ? 8 : 0, (count / max) * 100)}%` }} /></div><strong>{formatNumber(count)}</strong></div>;
              })}
            </div>
          </div>
          <div className="panel action-panel">
            <SectionTitle title="Việc của người dùng" hint="Bot ghi dữ liệu qua API. Ứng dụng không gọi Apify hay đăng Instagram." />
            <div className="automation-list">
              <a className="automation-item" href="/leads"><span className="automation-icon">◎</span><div><strong>Danh sách lead</strong><p>Xem trạng thái và người phụ trách.</p></div></a>
              <a className="automation-item" href="/follow-ups"><span className="automation-icon">◷</span><div><strong>Follow-up hôm nay</strong><p>{followUps.length} lead đến hạn.</p></div></a>
              <a className="automation-item" href="/assets"><span className="automation-icon">▤</span><div><strong>Thư viện media</strong><p>Tải lên và đánh dấu đã đăng.</p></div></a>
            </div>
          </div>
        </section>
      </div>
    </AppShell>
  );
}

function Metric({ label, value, hint, tone }: { label: string; value: string; hint: string; tone: string }) {
  return <div className={`metric-card tone-${tone}`}><div className="metric-top"><span>{label}</span></div><strong>{value}</strong><small>{hint}</small></div>;
}
