'use client';

import { useEffect, useState } from 'react';
import { ApiError, getReport, type Report } from '../lib/api';
import { formatDurationHours, formatMoney, formatNumber, formatPercent } from '../lib/presentation';
import { AppShell } from './app-shell';

export function ReportsView() {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getReport().then(setReport).catch((cause) => {
      setError(cause instanceof ApiError ? cause.message : 'Không tải được báo cáo.');
    });
  }, []);

  const revenue = report?.revenue.map((row) => formatMoney(row.total, row.currency)).join(' · ') || '—';

  return (
    <AppShell title="Báo cáo" description="30 ngày gần nhất.">
      <div className="page-body">
        {error ? <p className="text-danger">{error}</p> : (
          <div className="grid-4">
            <article className="card stat"><span className="stat__label">Tin đã gửi</span><strong className="stat__value">{report ? formatNumber(report.messagesSent) : '—'}</strong></article>
            <article className="card stat"><span className="stat__label">Tỉ lệ trả lời</span><strong className="stat__value">{report ? formatPercent(report.replyRate) : '—'}</strong></article>
            <article className="card stat"><span className="stat__label">Doanh thu</span><strong className="stat__value">{report ? revenue : '—'}</strong></article>
            <article className="card stat"><span className="stat__label">Thời gian chốt</span><strong className="stat__value">{report ? formatDurationHours(report.averageTimeToCloseHours) : '—'}</strong></article>
          </div>
        )}
      </div>
    </AppShell>
  );
}
