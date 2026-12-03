'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getAllLeads, getFollowUpsDue, type Lead } from '../lib/api';
import { initials, isOpenLead, relativeFollowUp, statusLabel } from '../lib/presentation';
import { AppShell } from './app-shell';
import { Pagination, useListPagination } from './ui';

export function FollowUps() {
  const [overdue, setOverdue] = useState<Lead[]>([]);
  const [today, setToday] = useState<Lead[]>([]);
  const [upcoming, setUpcoming] = useState<Lead[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    Promise.all([getFollowUpsDue(), getAllLeads()]).then(([due, leads]) => {
      setOverdue(due.overdue);
      setToday(due.today);
      const dueIds = new Set([...due.overdue, ...due.today].map((lead) => lead._id));
      setUpcoming(leads.data
        .filter((lead) => !dueIds.has(lead._id) && isOpenLead(lead.status) && relativeFollowUp(lead.nextFollowUpAt).tone === 'future')
        .sort((a, b) => Date.parse(a.nextFollowUpAt ?? '') - Date.parse(b.nextFollowUpAt ?? '')));
    }).catch(() => setError('Không tải được lịch nhắc lại.'));
  }, []);

  return (
    <AppShell title="Nhắc lại">
      <div className="page-body">
        {error && <p className="text-danger">{error}</p>}
        <Group title="Quá hạn" leads={overdue} empty="Không có nhắc lại quá hạn." />
        <Group title="Hôm nay" leads={today} empty="Không có nhắc lại trong ngày." />
        <Group title="Sắp tới" leads={upcoming} empty="Không có nhắc lại sắp tới." />
      </div>
    </AppShell>
  );
}

function Group({ title, leads, empty }: { title: string; leads: Lead[]; empty: string }) {
  const pagination = useListPagination(leads);
  return (
    <section className="card">
      <div className="card__header"><h2 className="card__title">{title}</h2>{leads.length > 0 && <span className="muted text-sm">{leads.length}</span>}</div>
      {leads.length ? (
        <>
        <ul className="list">
          {pagination.pageItems.map((lead) => {
            const due = relativeFollowUp(lead.nextFollowUpAt);
            const place = [lead.city, lead.country].filter(Boolean).join(', ');
            return (
              <li key={lead._id}>
                <Link className="list__item" href={`/leads/${lead._id}`}>
                  <span className="avatar avatar--teal">{initials(lead.businessName)}</span>
                  <div className="list__main">
                    <div className="list__title">{lead.businessName}</div>
                    {place && <div className="list__meta">{place}</div>}
                  </div>
                  <span className={`badge badge--${lead.status}`}>{statusLabel(lead.status)}</span>
                  <span className={`due ${due.tone === 'overdue' ? 'due--overdue' : due.tone === 'today' ? 'due--today' : ''}`} style={{ width: 120, textAlign: 'right' }}>{due.label}</span>
                  <ChevronRight size={16} />
                </Link>
              </li>
            );
          })}
        </ul>
        <Pagination page={pagination.currentPage} pageSize={pagination.pageSize} total={leads.length} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />
        </>
      ) : <p className="card__body muted">{empty}</p>}
    </section>
  );
}
