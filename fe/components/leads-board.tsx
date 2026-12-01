'use client';

import { ChevronLeft, ChevronRight, Globe, MessageCircle, Phone, Plus, RefreshCw, Search, Upload, UserRoundPlus } from 'lucide-react';
import { IgIcon } from './ig-icon';
import { FormEvent, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { ApiError, createLead, getAssignees, getLeads, getMissingContacts, updateLeadStatus, type Assignee, type Lead } from '../lib/api';
import { LEAD_STATUSES, isOpenLead, relativeFollowUp, sourceLabel, statusLabel } from '../lib/presentation';
import { useSession } from './auth-gate';
import { AppShell } from './app-shell';
import { ImportHistory } from './import-history';
import { LeadDrawer, SourceText, contactLinks } from './lead-drawer';
import { Toast } from './ui';

type Chip = 'all' | 'unassigned' | 'due' | 'missing' | 'mine';

const chips: { id: Chip; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'unassigned', label: 'Chưa giao' },
  { id: 'due', label: 'Cần nhắc' },
  { id: 'missing', label: 'Thiếu liên hệ' },
  { id: 'mine', label: 'Của tôi' },
];

export function LeadsBoard() {
  const session = useSession();
  const params = useSearchParams();
  const canUpdate = session?.role === 'admin' || session?.role === 'sales_lead';
  const canCreate = session?.role === 'admin' || session?.role === 'lead_finder';
  const isAdmin = session?.role === 'admin';
  const [leads, setLeads] = useState<Lead[]>([]);
  const [missingIds, setMissingIds] = useState<Set<string> | null>(null);
  const [assignees, setAssignees] = useState<Assignee[]>([]);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState(readStatus(params.get('status')));
  const [source, setSource] = useState('all');
  const [country, setCountry] = useState('all');
  const [chip, setChip] = useState<Chip>(readChip(params.get('chip')));
  const [tab, setTab] = useState(params.get('tab') === 'imports' ? 'imports' : 'customers');
  const [selected, setSelected] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [bulk, setBulk] = useState<'owner' | 'status' | null>(null);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const load = useCallback(async () => {
    try {
      const result = await getLeads();
      setLeads(result.data);
      setError('');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Không tải được danh sách khách.');
    }
  }, []);

  useEffect(() => {
    void load();
    if (session && session.role !== 'viewer' && session.role !== 'reporter') {
      void getMissingContacts().then((rows) => setMissingIds(new Set(rows.map((row) => row._id)))).catch(() => setMissingIds(null));
    }
    if (canUpdate) void getAssignees().then(setAssignees).catch(() => setAssignees([]));
  }, [load, canUpdate, session]);

  useEffect(() => {
    if (params.get('tab') === 'imports' && isAdmin) setTab('imports');
    if (params.get('chip')) setChip(readChip(params.get('chip')));
  }, [params, isAdmin]);

  const countries = useMemo(() => [...new Set(leads.map((lead) => lead.country).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'vi')), [leads]);
  const sources = useMemo(() => [...new Set(leads.map((lead) => sourceLabel(lead.source)))].sort((a, b) => a.localeCompare(b, 'vi')), [leads]);

  const narrowed = useMemo(() => leads.filter((lead) => {
    const haystack = `${lead.businessName} ${lead.city ?? ''} ${lead.country ?? ''} ${lead.phone ?? ''} ${lead.whatsapp ?? ''}`.toLowerCase();
    if (query && !haystack.includes(query.toLowerCase())) return false;
    if (status !== 'all' && lead.status !== status) return false;
    if (source !== 'all' && sourceLabel(lead.source) !== source) return false;
    if (country !== 'all' && lead.country !== country) return false;
    return true;
  }), [leads, query, status, source, country]);

  const counts = useMemo(() => ({
    all: narrowed.length,
    unassigned: narrowed.filter((lead) => !lead.assignedTo).length,
    due: narrowed.filter((lead) => needsAttention(lead)).length,
    missing: narrowed.filter((lead) => (missingIds ? missingIds.has(lead._id) : lacksContact(lead))).length,
    mine: narrowed.filter((lead) => lead.assignedTo === session?.id).length,
  }), [narrowed, missingIds, session?.id]);

  const filtered = useMemo(() => narrowed.filter((lead) => {
    if (chip === 'unassigned') return !lead.assignedTo;
    if (chip === 'mine') return lead.assignedTo === session?.id;
    if (chip === 'due') return needsAttention(lead);
    if (chip === 'missing') return missingIds ? missingIds.has(lead._id) : lacksContact(lead);
    return true;
  }), [narrowed, chip, session?.id, missingIds]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageLeads = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const pageIds = pageLeads.map((lead) => lead._id);
  const allPageSelected = pageIds.length > 0 && pageIds.every((id) => selected.includes(id));
  const firstItem = filtered.length ? (currentPage - 1) * pageSize + 1 : 0;
  const lastItem = Math.min(currentPage * pageSize, filtered.length);

  function remember(nextChip: Chip, nextTab: string) {
    const url = new URL(window.location.href);
    if (nextChip === 'all') url.searchParams.delete('chip');
    else url.searchParams.set('chip', nextChip);
    if (nextTab === 'imports') url.searchParams.set('tab', 'imports');
    else url.searchParams.delete('tab');
    window.history.replaceState(null, '', `${url.pathname}${url.search}`);
  }

  async function runBulk(action: (lead: Lead) => Promise<unknown>) {
    const chosen = leads.filter((lead) => selected.includes(lead._id));
    setBusy(true);
    let ok = 0;
    let failed = 0;
    for (const lead of chosen) {
      try {
        await action(lead);
        ok += 1;
      } catch {
        failed += 1;
      }
    }
    await load();
    setSelected([]);
    setBulk(null);
    setBusy(false);
    setNotice(failed ? `Đã cập nhật ${ok} khách. ${failed} khách không đổi được.` : `Đã cập nhật ${ok} khách.`);
  }

  async function applyOwner(assignedTo: string) {
    await runBulk((lead) => updateLeadStatus(lead._id, { status: lead.status, assignedTo }));
  }

  async function applyStatus(next: string) {
    const chosen = leads.filter((lead) => selected.includes(lead._id));
    let lostReason: string | undefined;
    if (next === 'lost' && chosen.some((lead) => lead.status !== 'lost')) {
      const reason = window.prompt('Lý do không thành?');
      if (!reason?.trim()) return;
      lostReason = reason.trim();
    }
    await runBulk((lead) => {
      if (next === 'assigned' && !lead.assignedTo) throw new Error('missing owner');
      return updateLeadStatus(lead._id, { status: next, assignedTo: lead.assignedTo, lostReason });
    });
  }

  async function addLead(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    try {
      await createLead({
        businessName: String(form.get('businessName') ?? ''),
        city: String(form.get('city') ?? '') || undefined,
        country: String(form.get('country') ?? '') || undefined,
        phone: String(form.get('phone') ?? '') || undefined,
      });
      setCreating(false);
      setNotice('Đã thêm khách.');
      await load();
    } catch (cause) {
      setNotice(cause instanceof ApiError ? cause.message : 'Không thêm được khách.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell
      title="Khách hàng"
      actions={(
        <>
          {isAdmin && <button className="btn btn--secondary" type="button" onClick={() => { setTab('imports'); remember(chip, 'imports'); }}><Upload size={16} />Nhập dữ liệu</button>}
          {canCreate && <button className="btn btn--primary" type="button" onClick={() => setCreating(true)}><Plus size={16} />Thêm khách</button>}
        </>
      )}
    >
      <div className="page-body">
        <Toast message={notice} onClose={() => setNotice('')} />
        {isAdmin && (
          <div className="tabs">
            <button className={`tab ${tab === 'customers' ? 'is-active' : ''}`} type="button" onClick={() => { setTab('customers'); remember(chip, 'customers'); }}>Danh sách <span className="tab__count">{leads.length}</span></button>
            <button className={`tab ${tab === 'imports' ? 'is-active' : ''}`} type="button" onClick={() => { setTab('imports'); remember(chip, 'imports'); }}>Lịch sử nhập</button>
          </div>
        )}
        {tab === 'imports' && isAdmin ? <ImportHistory embedded /> : (
          <section className="card">
            <div className="toolbar">
              <label className="search"><Search size={16} /><input className="input" value={query} onChange={(event) => { setQuery(event.target.value); setPage(1); }} placeholder="Tìm tên, thành phố, số điện thoại…" /></label>
              <span className="spacer" />
              <select className="select select--auto" aria-label="Trạng thái" value={status} onChange={(event) => { setStatus(event.target.value); setPage(1); }}>
                <option value="all">Trạng thái</option>
                {LEAD_STATUSES.map((item) => <option value={item} key={item}>{statusLabel(item)}</option>)}
              </select>
              <select className="select select--auto" aria-label="Nguồn" value={source} onChange={(event) => { setSource(event.target.value); setPage(1); }}>
                <option value="all">Nguồn</option>
                {sources.map((item) => <option value={item} key={item}>{item}</option>)}
              </select>
              <select className="select select--auto" aria-label="Thị trường" value={country} onChange={(event) => { setCountry(event.target.value); setPage(1); }}>
                <option value="all">Thị trường</option>
                {countries.map((item) => <option value={item} key={item}>{item}</option>)}
              </select>
            </div>
            <div className="toolbar toolbar--chips">
              <div className="chips">
                {chips.map((item) => (
                  <button className={`chip ${chip === item.id ? 'is-active' : ''}`} type="button" key={item.id} onClick={() => { setChip(item.id); setPage(1); setSelected([]); remember(item.id, tab); }}>
                    {item.label} <span className="chip__count">{counts[item.id]}</span>
                  </button>
                ))}
              </div>
            </div>
            {canUpdate && selected.length > 0 && (
              <div className="bulkbar">
                <span>Đã chọn {selected.length} khách</span>
                <span style={{ position: 'relative' }}>
                  <button className="btn btn--secondary btn--sm" type="button" disabled={busy} onClick={() => setBulk(bulk === 'owner' ? null : 'owner')}><UserRoundPlus size={14} />Giao cho…</button>
                  {bulk === 'owner' && <div className="menu" style={{ top: '110%', bottom: 'auto' }}>{assignees.map((person) => <button className="menu__item" type="button" key={person.id} onClick={() => void applyOwner(person.id)}>{person.name}</button>)}</div>}
                </span>
                <span style={{ position: 'relative' }}>
                  <button className="btn btn--secondary btn--sm" type="button" disabled={busy} onClick={() => setBulk(bulk === 'status' ? null : 'status')}><RefreshCw size={14} />Đổi trạng thái</button>
                  {bulk === 'status' && <div className="menu" style={{ top: '110%', bottom: 'auto', minWidth: 180 }}>{LEAD_STATUSES.map((item) => <button className="menu__item" type="button" key={item} onClick={() => void applyStatus(item)}>{statusLabel(item)}</button>)}</div>}
                </span>
                <span className="spacer" />
                <button className="btn btn--ghost btn--sm" type="button" onClick={() => setSelected([])}>Bỏ chọn</button>
              </div>
            )}
            {error ? <p className="empty">{error}</p> : pageLeads.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      {canUpdate && <th><input className="checkbox" type="checkbox" aria-label="Chọn trang này" checked={allPageSelected} onChange={() => setSelected(allPageSelected ? selected.filter((id) => !pageIds.includes(id)) : [...new Set([...selected, ...pageIds])])} /></th>}
                      {!canUpdate && <th />}
                      <th>Tên khách</th>
                      <th>Trạng thái</th>
                      <th>Phụ trách</th>
                      <th>Nhắc lại</th>
                      <th>Nguồn</th>
                      <th>Liên hệ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageLeads.map((lead) => {
                      const when = relativeFollowUp(lead.nextFollowUpAt);
                      const place = [lead.city, lead.countryCode || lead.country].filter(Boolean).join(', ');
                      return (
                        <tr key={lead._id} className={`${selected.includes(lead._id) ? 'is-selected' : ''} ${openId === lead._id ? 'is-open' : ''}`} onClick={() => setOpenId(lead._id)}>
                          <td onClick={(event) => event.stopPropagation()}>
                            {canUpdate && <input className="checkbox" type="checkbox" aria-label={`Chọn ${lead.businessName}`} checked={selected.includes(lead._id)} onChange={() => setSelected((current) => current.includes(lead._id) ? current.filter((item) => item !== lead._id) : [...current, lead._id])} />}
                          </td>
                          <td className="cell-name"><b>{lead.businessName}</b><span>{place || '—'}</span></td>
                          <td><span className={`badge badge--${lead.status}`}>{statusLabel(lead.status)}</span></td>
                          <td>{lead.assignedToLabel ? <span className="owner"><span className="avatar avatar--sm">{initialsSafe(lead.assignedToLabel)}</span>{lead.assignedToLabel}</span> : <span className="unassigned">Chưa giao</span>}</td>
                          <td>{when.tone === 'none' ? <span className="subtle">—</span> : <span className={`due ${when.tone === 'overdue' ? 'due--overdue' : when.tone === 'today' ? 'due--today' : ''}`}>{when.label}</span>}</td>
                          <td><SourceText source={lead.source} /></td>
                          <td><ContactDots lead={lead} /></td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : <p className="empty">Không có khách nào khớp bộ lọc.</p>}
            {filtered.length > 0 && (
              <div className="table-footer">
                <span>Hiển thị {firstItem}–{lastItem} trên {filtered.length} khách</span>
                <div className="pagination">
                  <button className="page-btn" type="button" disabled={currentPage <= 1} onClick={() => setPage(currentPage - 1)}><ChevronLeft size={16} /></button>
                  <button className="page-btn is-active" type="button">{currentPage}</button>
                  <button className="page-btn" type="button" disabled={currentPage >= pageCount} onClick={() => setPage(currentPage + 1)}><ChevronRight size={16} /></button>
                </div>
              </div>
            )}
          </section>
        )}
      </div>
      {openId && <LeadDrawer id={openId} onClose={() => setOpenId(null)} onUpdated={(lead) => setLeads((current) => current.map((item) => item._id === lead._id ? lead : item))} />}
      {creating && (
        <div className="overlay" style={{ display: 'grid', placeItems: 'center', padding: 24 }} onMouseDown={() => setCreating(false)}>
          <form className="card dialog" onMouseDown={(event) => event.stopPropagation()} onSubmit={(event) => void addLead(event)}>
            <h2>Thêm khách</h2>
            <label className="field"><span className="field__label">Tên</span><input className="input" name="businessName" required /></label>
            <label className="field"><span className="field__label">Thành phố</span><input className="input" name="city" /></label>
            <label className="field"><span className="field__label">Thị trường</span><input className="input" name="country" /></label>
            <label className="field"><span className="field__label">Điện thoại</span><input className="input" name="phone" /></label>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn--secondary" type="button" onClick={() => setCreating(false)}>Hủy</button>
              <button className="btn btn--primary" type="submit" disabled={busy}>Lưu</button>
            </div>
          </form>
        </div>
      )}
    </AppShell>
  );
}

function ContactDots({ lead }: { lead: Lead }) {
  const present = new Set(contactLinks(lead).map((item) => item.label));
  const items: { key: string; title: string; icon: ReactNode }[] = [];
  if (present.has('WhatsApp')) items.push({ key: 'wa', title: 'WhatsApp', icon: <MessageCircle size={14} /> });
  if (present.has('Instagram')) items.push({ key: 'ig', title: 'Instagram', icon: <IgIcon size={14} /> });
  if (present.has('Gọi')) items.push({ key: 'tel', title: 'Điện thoại', icon: <Phone size={14} /> });
  if (present.has('Website')) items.push({ key: 'web', title: 'Website', icon: <Globe size={14} /> });
  if (!items.length) return null;
  return <span className="contacts">{items.map((item) => <span className="contact-dot" title={item.title} key={item.key}>{item.icon}</span>)}</span>;
}

function initialsSafe(value: string) {
  return value.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || '?';
}

function readChip(value: string | null): Chip {
  if (value === 'unassigned' || value === 'due' || value === 'missing' || value === 'mine') return value;
  return 'all';
}

function readStatus(value: string | null) {
  return value && (LEAD_STATUSES as readonly string[]).includes(value) ? value : 'all';
}

function needsAttention(lead: Lead) {
  if (!isOpenLead(lead.status)) return false;
  const when = relativeFollowUp(lead.nextFollowUpAt);
  return when.tone === 'overdue' || when.tone === 'today';
}

function lacksContact(lead: Lead) {
  return (lead.status === 'new' || lead.status === 'qualified') && (!lead.whatsapp?.trim() || !(lead.instagramUrl?.trim() || lead.instagramHandle?.trim()));
}
