'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ApiError, getAssignees, getLeads, scheduleFollowUp, updateLeadStatus, type Assignee, type Lead } from '../lib/api';
import { formatDate, formatNumber, initials, statusLabel } from '../lib/presentation';
import { useSession } from './auth-gate';
import { AppShell } from './app-shell';
import { EmptyState, Pagination, SectionTitle, StatusBadge, Toast } from './ui';

const STATUSES = ['new', 'qualified', 'assigned', 'contacted', 'replied', 'interested', 'quoted', 'sample', 'won', 'lost', 'archived'];

export function LeadsBoard() {
  const session = useSession();
  const canUpdate = session?.role === 'admin' || session?.role === 'sales_lead';
  const [leads, setLeads] = useState<Lead[]>([]);
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState('all');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 30;

  const load = useCallback(async () => {
    try {
      const result = await getLeads();
      setLeads(result.data);
      setError('');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Không tải được danh sách lead.');
    }
  }, []);

  useEffect(() => {
    void load();
    if (!canUpdate) return;
    void getAssignees().then(setAssignees).catch(() => setAssignees([]));
  }, [load, canUpdate]);

  const filtered = useMemo(() => leads.filter((lead) => {
    const haystack = `${lead.businessName} ${lead.city ?? ''} ${lead.country ?? ''} ${lead.assignedToLabel ?? ''} ${lead.source ?? ''}`.toLowerCase();
    return haystack.includes(query.toLowerCase()) && (status === 'all' || lead.status === status);
  }), [leads, query, status]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageLeads = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  async function changeStatus(lead: Lead, next: string, assignedTo?: string) {
    if (next === 'assigned' && !assignedTo && !lead.assignedTo) {
      setNotice('Chọn người phụ trách trước khi chuyển sang Đã giao.');
      return;
    }
    let lostReason: string | undefined;
    if (next === 'lost' && lead.status !== 'lost') {
      const reason = window.prompt('Lý do không thành công?');
      if (!reason?.trim()) {
        setNotice('Cần lý do khi chuyển sang Không thành.');
        return;
      }
      lostReason = reason.trim();
    }
    setBusyId(lead._id);
    try {
      await updateLeadStatus(lead._id, { status: next, assignedTo: assignedTo || lead.assignedTo, lostReason });
      await load();
    } catch (cause) {
      setNotice(cause instanceof ApiError ? cause.message : 'Không cập nhật được trạng thái.');
    } finally {
      setBusyId('');
    }
  }

  async function changeFollowUp(lead: Lead, value: string) {
    setBusyId(lead._id);
    try {
      await scheduleFollowUp(lead._id, value ? new Date(value).toISOString() : null);
      await load();
    } catch (cause) {
      setNotice(cause instanceof ApiError ? cause.message : 'Không lưu được lịch follow-up.');
    } finally {
      setBusyId('');
    }
  }

  return (
    <AppShell eyebrow="Khách hàng tiềm năng" title="Danh sách lead">
      <div className="page-content">
        <Toast message={notice} onClose={() => setNotice('')} />
        <section className="panel toolbar-panel">
          <div className="toolbar-copy">
            <span className="eyebrow">SỔ GHI</span>
            <strong>{formatNumber(leads.length)} lead trong hệ thống</strong>
          </div>
          <a className="outline-button" href="/follow-ups">Follow-up hôm nay</a>
        </section>
        <section className="panel list-panel">
          <SectionTitle title="Lead, trạng thái và người phụ trách" hint="Lead không bị xóa. Trạng thái cuối là thành công, không thành hoặc lưu trữ." />
          <div className="filters">
            <label className="search-input">
              <span>⌕</span>
              <input value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Tìm tên, thành phố, người phụ trách…" />
            </label>
            <select value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
              <option value="all">Tất cả trạng thái</option>
              {STATUSES.map((item) => <option value={item} key={item}>{statusLabel(item)}</option>)}
            </select>
          </div>
          {error ? <EmptyState title="Không tải được lead" body={error} /> : filtered.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>DOANH NGHIỆP</th>
                    <th>LIÊN HỆ</th>
                    <th>TRẠNG THÁI</th>
                    <th>PHỤ TRÁCH</th>
                    <th>FOLLOW-UP</th>
                    <th>NGUỒN</th>
                  </tr>
                </thead>
                <tbody>
                  {pageLeads.map((lead) => (
                    <tr key={lead._id}>
                      <td>
                        <span className="lead-name">
                          <span className="avatar lead-avatar">{initials(lead.businessName)}</span>
                          <span>
                            <strong><a className="row-link" href={`/leads/${encodeURIComponent(lead._id)}`}>{lead.businessName}</a></strong>
                            <small>{[lead.city, lead.country].filter(Boolean).join(', ') || '—'}</small>
                          </span>
                        </span>
                      </td>
                      <td>{lead.phone || lead.instagramHandle || lead.websiteDomain || lead.email || '—'}</td>
                      <td>
                        {canUpdate ? (
                          <select aria-label={`Trạng thái ${lead.businessName}`} value={lead.status} disabled={busyId === lead._id} onChange={(event) => void changeStatus(lead, event.target.value)}>
                            {STATUSES.map((item) => <option value={item} key={item}>{statusLabel(item)}</option>)}
                          </select>
                        ) : <StatusBadge status={lead.status} />}
                      </td>
                      <td>
                        {canUpdate ? (
                          <select aria-label={`Người phụ trách ${lead.businessName}`} value={lead.assignedTo ?? ''} disabled={busyId === lead._id} onChange={(event) => void changeStatus(lead, event.target.value && (lead.status === 'new' || lead.status === 'qualified') ? 'assigned' : lead.status, event.target.value)}>
                            <option value="">Chưa giao</option>
                            {assignees.map((person) => <option value={person.id} key={person.id}>{person.name}</option>)}
                          </select>
                        ) : (lead.assignedToLabel || '—')}
                      </td>
                      <td>
                        {canUpdate ? (
                          <input className="follow-up-input" type="datetime-local" aria-label={`Follow-up ${lead.businessName}`} defaultValue={toLocalInput(lead.nextFollowUpAt)} disabled={busyId === lead._id} onBlur={(event) => void changeFollowUp(lead, event.target.value)} />
                        ) : formatDate(lead.nextFollowUpAt)}
                      </td>
                      <td>{lead.source || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <EmptyState title="Không có lead" body="Bot hoặc người tìm lead sẽ tạo hồ sơ qua API." />}
          {filtered.length > 0 && <Pagination page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} />}
        </section>
      </div>
    </AppShell>
  );
}

function toLocalInput(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}
