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
    <AppShell title="Tổng quan">
      <div className="page-content">
        {error && <p className="notice">{error}</p>}
        <section className="metrics-grid">
          <Metric label="Tổng khách" value={formatNumber(leads.length)} hint="" tone="blue" />
          <Metric label="Khách mới" value={formatNumber(counts.new ?? 0)} hint="" tone="purple" />
          <Metric label="Cần nhắc hôm nay" value={formatNumber(followUps.length)} hint="" tone="orange" />
          <Metric label="Thành công" value={formatNumber(counts.won ?? 0)} hint="" tone="green" />
        </section>
        <section className="split-grid main-split">
          <div className="panel pipeline-panel">
            <SectionTitle title="Hành trình khách hàng" />
            <div className="pipeline-list">
              {pipeline.map((status, index) => {
                const count = counts[status] ?? 0;
                const max = Math.max(leads.length, 1);
                return <div className="pipeline-row" key={status}><span className="pipeline-step">0{index + 1}</span><span className="pipeline-name">{statusLabel(status)}</span><div className="pipeline-track"><span style={{ width: `${Math.max(count ? 8 : 0, (count / max) * 100)}%` }} /></div><strong>{formatNumber(count)}</strong></div>;
              })}
            </div>
          </div>
          <div className="panel action-panel">
            <SectionTitle title="Việc cần làm" />
            <div className="automation-list">
              <a className="automation-item" href="/leads"><span className="automation-icon">◎</span><div><strong>Khách hàng</strong><p>Xem trạng thái và người phụ trách.</p></div></a>
              <a className="automation-item" href="/follow-ups"><span className="automation-icon">◷</span><div><strong>Nhắc lại</strong><p>{followUps.length} khách đến hạn.</p></div></a>
              <a className="automation-item" href="/assets"><span className="automation-icon">▤</span><div><strong>Media</strong><p>Tải lên và đánh dấu đã đăng.</p></div></a>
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
