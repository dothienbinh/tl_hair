'use client';

import { MessageSquareReply, Send, Users } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiError, getReport, type Report } from '../lib/api';
import { dayKey, formatDay, formatNumber, formatPercent, LEAD_STATUSES, shiftDayKey, sourceLabel, statusLabel } from '../lib/presentation';
import { AppShell } from './app-shell';
import { LoadingPanel } from './ui';

type Range = '7' | '30' | 'month';

const funnelStatuses = LEAD_STATUSES;

export function ReportsView() {
  const [range, setRange] = useState<Range>('30');
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    setError('');
    getReport(rangeQuery(range)).then((result) => {
      if (active) setReport(result);
    }).catch((cause) => {
      if (active) setError(cause instanceof ApiError ? 'Không tải được báo cáo.' : 'Không kết nối được.');
    });
    return () => { active = false; };
  }, [range]);

  const days = report ? filledDays(rangeQuery(range), report) : [];
  const maxDay = Math.max(...days.map((day) => day.count), 1);
  const statusRows = funnelStatuses.map((status) => ({
    status,
    count: report?.statusCounts.find((row) => row.status === status)?.count ?? 0,
  }));
  const maxStatus = Math.max(...statusRows.map((row) => row.count), 1);
  const total = report?.statusCounts.reduce((sum, row) => sum + row.count, 0) ?? 0;
  const source = report ? topSource(report) : '';
  const labelStep = days.length > 16 ? 5 : days.length > 8 ? 2 : 1;

  return (
    <AppShell
      title="Báo cáo"
      actions={(
        <div className="segmented">
          {([['7', '7 ngày'], ['30', '30 ngày'], ['month', 'Tháng này']] as const).map(([id, label]) => (
            <button className={range === id ? 'is-active' : ''} type="button" key={id} onClick={() => setRange(id)}>{label}</button>
          ))}
        </div>
      )}
    >
      <div className="page-body">
        {error && <p className="text-danger">{error}</p>}
        {!report && !error ? <LoadingPanel /> : report && <>
        <section className="grid-4">
          <article className="card stat">
            <div className="stat__label"><span className="stat__icon"><Users size={16} /></span>Tổng khách</div>
            <div className="stat__value">{report ? formatNumber(total) : '—'}</div>
            {source && <div className="stat__hint">Từ {source}</div>}
          </article>
          <article className="card stat">
            <div className="stat__label"><span className="stat__icon"><Send size={16} /></span>Tin đã nhắn</div>
            <div className="stat__value">{report ? formatNumber(report.messagesSent) : '—'}</div>
            <div className="stat__hint">{rangeHint(range)}</div>
          </article>
          <article className="card stat">
            <div className="stat__label"><span className="stat__icon"><MessageSquareReply size={16} /></span>Tỉ lệ phản hồi</div>
            <div className="stat__value">{report ? formatPercent(report.replyRate) : '—'}</div>
            <div className="stat__hint">{report && report.replies > 0 ? `${formatNumber(report.replies)} tin trả lời` : 'Chưa có tin trả lời'}</div>
          </article>
        </section>
        <div className="reports-grid">
          <section className="card">
            <div className="card__header"><h2 className="card__title">Khách mới theo ngày</h2></div>
            <div className="card__body">
              <div className="bars">
                {days.map((day) => (
                  <div className="bars__col" key={day.date} title={`${formatDay(day.date)}: ${day.count}`}>
                    {day.count > 0 && <span className="bars__val">{formatNumber(day.count)}</span>}
                    <div className={`bars__bar ${day.count ? '' : 'is-muted'}`} style={{ height: `${day.count ? Math.max((day.count / maxDay) * 100, 4) : 1}%` }} />
                  </div>
                ))}
              </div>
              <div className="bars__labels">
                {days.map((day, index) => <span key={day.date}>{index % labelStep === 0 || index === days.length - 1 ? formatDay(day.date) : ''}</span>)}
              </div>
            </div>
          </section>
          <section className="card">
            <div className="card__header"><h2 className="card__title">Theo trạng thái</h2></div>
            <div className="card__body">
              {statusRows.map((row) => (
                <div className={`hbar ${row.count ? '' : 'is-zero'}`} key={row.status}>
                  <span><span className={`badge badge--${row.status}`}>{statusLabel(row.status)}</span></span>
                  <div className="hbar__track"><span style={{ width: `${(row.count / maxStatus) * 100}%` }} /></div>
                  <span className="hbar__val">{formatNumber(row.count)}</span>
                </div>
              ))}
            </div>
          </section>
          <section className="card">
            <div className="card__header"><h2 className="card__title">Hiệu quả mẫu tin</h2></div>
            <div className="card__body">{report.templatePerformance.length ? <ul className="list">{report.templatePerformance.map((item) => <li className="list__item" key={item.id}><span>{item.name}</span><span className="muted">{formatNumber(item.used)} lần · {formatPercent(item.replyRate)}</span></li>)}</ul> : <p className="muted">Chưa có dữ liệu</p>}</div>
          </section>
          <section className="card">
            <div className="card__header"><h2 className="card__title">Lý do Không thành</h2></div>
            <div className="card__body">{report.lostReasons.length ? <ul className="list">{report.lostReasons.map((item) => <li className="list__item" key={item.reason}><span>{item.reason.toLowerCase() === 'unknown' ? 'Không rõ' : item.reason}</span><span className="muted">{formatNumber(item.count)}</span></li>)}</ul> : <p className="muted">Chưa có dữ liệu</p>}</div>
          </section>
          <section className="card">
            <div className="card__header"><h2 className="card__title">Bỏ trước khi nhắn</h2></div>
            <div className="card__body">{report.bySales?.length ? <ul className="list">{report.bySales.map((sales) => <li className="list__item" key={sales.id}><span>{sales.name}</span><span className="muted">{formatNumber(sales.droppedBeforeMessage)}</span></li>)}</ul> : <p className="muted">Chưa có dữ liệu</p>}</div>
          </section>
        </div>
        </>}
      </div>
    </AppShell>
  );
}

function rangeQuery(range: Range) {
  const today = dayKey(new Date());
  if (range === '7') return { from: shiftDayKey(today, -6), to: today };
  if (range === 'month') return { from: `${today.slice(0, 8)}01`, to: today };
  return { from: shiftDayKey(today, -29), to: today };
}

function rangeHint(range: Range) {
  if (range === '7') return 'Trong 7 ngày';
  if (range === 'month') return 'Trong tháng này';
  return 'Trong 30 ngày';
}

function filledDays(query: { from: string; to: string }, report: Report) {
  const counts = new Map<string, number>();
  for (const row of report.leadsByDay) counts.set(row.date, (counts.get(row.date) ?? 0) + row.count);
  const days: { date: string; count: number }[] = [];
  let cursor = query.from;
  while (cursor <= query.to && days.length < 400) {
    days.push({ date: cursor, count: counts.get(cursor) ?? 0 });
    cursor = shiftDayKey(cursor, 1);
  }
  return days;
}

function topSource(report: Report) {
  const counts = new Map<string, number>();
  for (const row of report.leadsByDay) {
    const label = sourceLabel(row.source);
    counts.set(label, (counts.get(label) ?? 0) + row.count);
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
