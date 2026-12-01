'use client';

import { useEffect, useState } from 'react';
import { ApiError, getFollowUpsDue, type Lead } from '../lib/api';
import { formatDate, statusLabel } from '../lib/presentation';
import { AppShell } from './app-shell';
import { EmptyState, StatusBadge } from './ui';

export function FollowUps() {
  const [today, setToday] = useState<Lead[]>([]);
  const [overdue, setOverdue] = useState<Lead[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    getFollowUpsDue().then((result) => {
      setToday(result.today);
      setOverdue(result.overdue);
    }).catch((cause) => {
      setError(cause instanceof ApiError ? cause.message : 'Không tải được lịch nhắc lại.');
    });
  }, []);

  return (
    <AppShell title="Nhắc lại">
      <div className="page-content lead-detail-page">
        <FollowTable title="Hôm nay" leads={today} error={error} empty="Không có nhắc lại trong ngày." />
        <FollowTable title="Quá hạn" leads={overdue} error={error} empty="Không có nhắc lại quá hạn." />
      </div>
    </AppShell>
  );
}

function FollowTable({ title, leads, error, empty }: { title: string; leads: Lead[]; error: string; empty: string }) {
  return (
    <section className="panel list-panel">
      <h2>{title}</h2>
      {error ? <EmptyState title="Không tải được lịch" body={error} /> : leads.length ? (
        <div className="table-wrap">
          <table>
            <thead>
              <tr><th>GIỜ</th><th>DOANH NGHIỆP</th><th>TRẠNG THÁI</th><th>PHỤ TRÁCH</th><th>LIÊN HỆ</th></tr>
            </thead>
            <tbody>
              {leads.map((lead) => (
                <tr key={lead._id}>
                  <td>{formatDate(lead.nextFollowUpAt)}</td>
                  <td><a className="row-link" href={`/leads/${encodeURIComponent(lead._id)}`}>{lead.businessName}</a></td>
                  <td><StatusBadge status={lead.status} /> <span className="muted">{statusLabel(lead.status)}</span></td>
                  <td>{lead.assignedToLabel || '—'}</td>
                  <td>{lead.phone || lead.instagramHandle || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : <p className="crm-line">{empty}</p>}
    </section>
  );
}
