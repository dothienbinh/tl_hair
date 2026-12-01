'use client';

import { ArrowRight, Bell, ChevronRight, MessageSquareReply, Trophy, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useMemo, useState } from 'react';
import { getFollowUpsDue, getLeads, type Lead } from '../lib/api';
import { countryName, formatNumber, initials, isThisWeek, leadSeenAt, LEAD_STATUSES, relativeFollowUp, sourceLabel, statusLabel } from '../lib/presentation';
import { AppShell } from './app-shell';
import { LoadingPanel } from './ui';

const funnelStatuses = LEAD_STATUSES.filter((status) => status !== 'archived');

export function Dashboard() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [overdue, setOverdue] = useState<Lead[]>([]);
  const [today, setToday] = useState<Lead[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.all([getLeads(), getFollowUpsDue()])
      .then(([leadResult, due]) => {
        setLeads(leadResult.data);
        setOverdue(due.overdue);
        setToday(due.today);
      })
      .catch(() => setError('Không tải được số liệu.'))
      .finally(() => setLoading(false));
  }, []);

  const counts = useMemo(() => Object.fromEntries(funnelStatuses.map((status) => [status, leads.filter((lead) => lead.status === status).length])), [leads]);
  const weekLeads = leads.filter((lead) => isThisWeek(leadSeenAt(lead)));
  const present = funnelStatuses.filter((status) => (counts[status] ?? 0) > 0);
  const missing = funnelStatuses.filter((status) => (counts[status] ?? 0) === 0);
  const total = funnelStatuses.reduce((sum, status) => sum + (counts[status] ?? 0), 0);
  const tasks = [...overdue, ...today];
  const weekSource = topSource(weekLeads);
  const replyBase = ['contacted', 'replied', 'interested', 'quoted', 'sample', 'won'].reduce((sum, status) => sum + (counts[status] ?? 0), 0);
  const replyPct = replyBase ? Math.round(((counts.replied ?? 0) / replyBase) * 100) : 0;

  return (
    <AppShell title="Tổng quan">
      <div className="page-body">
        {error && <p className="text-danger" style={{ marginBottom: 12 }}>{error}</p>}
        {loading ? <LoadingPanel /> : <>
        <section className="grid-4">
          <article className="card stat">
            <div className="stat__label"><span className="stat__icon"><UserPlus size={16} /></span>Khách mới tuần này</div>
            <div className="stat__value">{formatNumber(weekLeads.length)}</div>
            {weekSource && <div className="stat__hint">Từ {weekSource}</div>}
          </article>
          <Link className="card stat" href="/follow-ups">
            <div className="stat__label"><span className="stat__icon"><Bell size={16} /></span>Cần nhắc hôm nay</div>
            <div className="stat__value">{formatNumber(tasks.length)}</div>
            {overdue.length > 0 && <div className="stat__hint stat__hint--danger">{formatNumber(overdue.length)} khách quá hạn</div>}
          </Link>
          <article className="card stat">
            <div className="stat__label"><span className="stat__icon"><MessageSquareReply size={16} /></span>Đã phản hồi</div>
            <div className="stat__value">{formatNumber(counts.replied ?? 0)}</div>
            {replyBase > 0 && <div className={`stat__hint ${replyPct === 0 ? 'stat__hint--zero' : ''}`}>{replyPct}% trong {formatNumber(replyBase)} khách đã liên hệ</div>}
          </article>
          <article className="card stat">
            <div className="stat__label"><span className="stat__icon"><Trophy size={16} /></span>Thành công</div>
            <div className="stat__value">{formatNumber(counts.won ?? 0)}</div>
          </article>
        </section>
        <section className="card">
          <div className="card__header">
            <h2 className="card__title">Hành trình khách hàng</h2>
            <span className="muted text-sm">{formatNumber(total)} khách</span>
            <span className="spacer" />
            <Link className="link text-sm" href="/leads">Xem danh sách <ArrowRight size={14} /></Link>
          </div>
          <div className="card__body">
            <div className="funnel">
              {present.map((status) => (
                <Link className="funnel__step" href={`/leads?status=${status}`} key={status}>
                  <span className={`funnel__label badge--${status}`}>{statusLabel(status)}</span>
                  <span className="funnel__value">{formatNumber(counts[status] ?? 0)}</span>
                  <span className="funnel__bar"><span style={{ width: `${total ? ((counts[status] ?? 0) / total) * 100 : 0}%` }} /></span>
                </Link>
              ))}
              {missing.length > 0 && (
                <span className="funnel__step is-zero" title={missing.map((status) => statusLabel(status)).join(', ')}>
                  <span className="funnel__label">{missing.length} bước khác</span>
                  <span className="funnel__value">0</span>
                  <span className="funnel__bar"><span style={{ width: 0 }} /></span>
                </span>
              )}
            </div>
          </div>
        </section>
        <section className="card">
          <div className="card__header">
            <h2 className="card__title">Việc cần làm hôm nay</h2>
            {overdue.length > 0 && <span className="badge badge--lost">{formatNumber(overdue.length)} quá hạn</span>}
            <span className="spacer" />
            <Link className="link text-sm" href="/follow-ups">Mở Nhắc lại <ArrowRight size={14} /></Link>
          </div>
          {tasks.length ? (
            <ul className="list">
              {tasks.map((lead) => {
                const due = relativeFollowUp(lead.nextFollowUpAt);
                const place = [lead.city, countryName(lead.countryCode || lead.country)].filter(Boolean).join(', ');
                return (
                  <li key={lead._id}>
                    <Link className="list__item" href={`/leads/${lead._id}`}>
                      <span className="avatar avatar--teal">{initials(lead.businessName)}</span>
                      <div className="list__main">
                        <div className="list__title">{lead.businessName}</div>
                        {place && <div className="list__meta">{place}</div>}
                      </div>
                      <span className={`badge badge--${lead.status}`}>{statusLabel(lead.status)}</span>
                      <span className={`due ${due.tone === 'overdue' ? 'due--overdue' : 'due--today'}`} style={{ width: 110, textAlign: 'right' }}>{due.label}</span>
                      <ChevronRight size={16} />
                    </Link>
                  </li>
                );
              })}
            </ul>
          ) : <p className="card__body muted">Không có việc cần làm hôm nay.</p>}
        </section>
      </>}
      </div>
    </AppShell>
  );
}

function topSource(leads: Lead[]) {
  const counts = new Map<string, number>();
  for (const lead of leads) {
    const label = sourceLabel(lead.source);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  let best = '';
  let bestCount = 0;
  for (const [label, count] of counts) {
    if (count > bestCount) {
      best = label;
      bestCount = count;
    }
  }
  return best;
}
