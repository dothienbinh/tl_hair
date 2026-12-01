'use client';

import { useEffect, useState } from 'react';
import { ApiError, getFollowUps, type Lead } from '../lib/api';
import { formatDate, statusLabel } from '../lib/presentation';
import { AppShell } from './app-shell';
import { EmptyState, StatusBadge } from './ui';

export function FollowUps() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    getFollowUps().then(setLeads).catch((cause) => {
      setError(cause instanceof ApiError ? cause.message : 'Không tải được lịch follow-up.');
    });
  }, []);

  return (
    <AppShell eyebrow="Lịch chăm sóc" title="Follow-up hôm nay">
      <div className="page-content">
        <section className="panel list-panel">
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
          ) : <EmptyState title="Không có follow-up hôm nay" body="Các lead có nextFollowUpAt trong ngày sẽ hiện ở đây." />}
        </section>
      </div>
    </AppShell>
  );
}
