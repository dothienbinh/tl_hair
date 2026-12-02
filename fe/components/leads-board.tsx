'use client';

import { ChevronLeft, ChevronRight, Globe, Mail, MessageCircle, Phone, Plus, RefreshCw, Search, Upload } from 'lucide-react';
import { IgIcon } from './ig-icon';
import { FormEvent, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useSearchParams } from 'next/navigation';
import { ApiError, createLead, getLeads, updateLeadStatus, type Lead } from '../lib/api';
import { lacksUsableContact } from '../lib/channels';
import { LEAD_STATUSES, countryName, isOpenLead, relativeFollowUp, sourceLabel, statusLabel } from '../lib/presentation';
import { useSession } from './auth-gate';
import { AppShell } from './app-shell';
import { ImportHistory } from './import-history';
import { LeadDrawer, SourceText, contactLinks } from './lead-drawer';
import { LoadingPanel, Toast } from './ui';
import { LostReasonDialog } from './lost-reason-dialog';

type Chip = 'all' | 'due' | 'missing';

const chips: { id: Chip; label: string }[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'due', label: 'Cần nhắc' },
  { id: 'missing', label: 'Thiếu liên hệ' },
];

export function LeadsBoard() {
  const session = useSession();
  const params = useSearchParams();
  const canUpdate = session?.role === 'admin' || session?.role === 'sales_lead';
  const canCreate = session?.role === 'admin' || session?.role === 'lead_finder';
  const isAdmin = session?.role === 'admin';
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [status, setStatus] = useState(readStatus(params.get('status')));
  const [source, setSource] = useState('all');
  const [country, setCountry] = useState('all');
  const [phoneReview, setPhoneReview] = useState(false);
  const [chip, setChip] = useState<Chip>(readChip(params.get('chip')));
  const [tab, setTab] = useState(params.get('tab') === 'imports' ? 'imports' : 'customers');
  const [selected, setSelected] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [bulk, setBulk] = useState<'status' | null>(null);
  const [lostDialogOpen, setLostDialogOpen] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  const load = useCallback(async () => {
    try {
      const result = await getLeads(phoneReview);
      setLeads(result.data);
      setError('');
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : 'Không tải được danh sách khách.');
    } finally {
      setLoading(false);
    }
  }, [phoneReview]);

  useEffect(() => {
    void load();
  }, [load, canUpdate]);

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
    due: narrowed.filter((lead) => needsAttention(lead)).length,
    missing: narrowed.filter((lead) => lacksUsableContact(lead)).length,
  }), [narrowed]);

  const filtered = useMemo(() => narrowed.filter((lead) => {
    if (chip === 'due') return needsAttention(lead);
    if (chip === 'missing') return lacksUsableContact(lead);
    return true;
  }), [narrowed, chip]);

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

  async function applyStatus(next: string) {
    if (next === 'lost' && leads.some((lead) => selected.includes(lead._id) && lead.status !== 'lost')) { setLostDialogOpen(true); return; }
    await applyStatusConfirmed(next);
  }

  async function applyStatusConfirmed(next: string, lostReason?: string, lostReasonNote?: string) {
    await runBulk((lead) => {
      return updateLeadStatus(lead._id, { status: next, lostReason, lostReasonNote });
    });
    setLostDialogOpen(false);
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
            <button className={`tab ${tab === 'customers' ? 'is-active' : ''}`} type="button" onClick={() => { setTab('customers'); remember(chip, 'customers'); }}>Danh sách {!loading && <span className="tab__count">{leads.length}</span>}</button>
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
                {countries.map((item) => <option value={item} key={item}>{countryName(item)}</option>)}
              </select>
              <select className="select select--auto" aria-label="SĐT cần kiểm tra" value={phoneReview ? '1' : 'all'} onChange={(event) => { setPhoneReview(event.target.value === '1'); setPage(1); }}>
                <option value="all">Mọi SĐT</option>
                <option value="1">SĐT cần kiểm tra</option>
              </select>
            </div>
            <div className="toolbar toolbar--chips">
              <div className="chips">
                {chips.map((item) => (
                  <button className={`chip ${chip === item.id ? 'is-active' : ''}`} type="button" key={item.id} onClick={() => { setChip(item.id); setPage(1); setSelected([]); remember(item.id, tab); }}>
                    {item.label} {!loading && <span className="chip__count">{counts[item.id]}</span>}
                  </button>
                ))}
              </div>
            </div>
            {canUpdate && selected.length > 0 && (
              <div className="bulkbar">
                <span>Đã chọn {selected.length} khách</span>
                <span style={{ position: 'relative' }}>
                  <button className="btn btn--secondary btn--sm" type="button" disabled={busy} onClick={() => setBulk(bulk === 'status' ? null : 'status')}><RefreshCw size={14} />Đổi trạng thái</button>
                  {bulk === 'status' && <div className="menu" style={{ top: '110%', bottom: 'auto', minWidth: 180 }}>{LEAD_STATUSES.map((item) => <button className="menu__item" type="button" key={item} onClick={() => void applyStatus(item)}>{statusLabel(item)}</button>)}</div>}
                </span>
                <span className="spacer" />
                <button className="btn btn--ghost btn--sm" type="button" onClick={() => setSelected([])}>Bỏ chọn</button>
              </div>
            )}
            {loading ? <LoadingPanel /> : error ? <p className="empty">{error}</p> : pageLeads.length ? (
              <div className="table-wrap">
                <table className="table">
                  <thead>
                    <tr>
                      {canUpdate && <th><input className="checkbox" type="checkbox" aria-label="Chọn trang này" checked={allPageSelected} onChange={() => setSelected(allPageSelected ? selected.filter((id) => !pageIds.includes(id)) : [...new Set([...selected, ...pageIds])])} /></th>}
                      {!canUpdate && <th />}
                      <th>Tên khách</th>
                      <th>Trạng thái</th>
                      <th>Nhắc lại</th>
                      <th>Nguồn</th>
                      <th>Liên hệ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {pageLeads.map((lead) => {
                      const when = relativeFollowUp(lead.nextFollowUpAt);
                      const place = [lead.city, countryName(lead.countryCode || lead.country)].filter(Boolean).join(', ');
                      return (
                        <tr key={lead._id} className={`${selected.includes(lead._id) ? 'is-selected' : ''} ${openId === lead._id ? 'is-open' : ''}`} onClick={() => setOpenId(lead._id)}>
                          <td onClick={(event) => event.stopPropagation()}>
                            {canUpdate && <input className="checkbox" type="checkbox" aria-label={`Chọn ${lead.businessName}`} checked={selected.includes(lead._id)} onChange={() => setSelected((current) => current.includes(lead._id) ? current.filter((item) => item !== lead._id) : [...current, lead._id])} />}
                          </td>
                          <td className="cell-name"><b>{lead.businessName}</b><span>{place || '—'}</span></td>
                          <td><span className={`badge badge--${lead.status}`}>{statusLabel(lead.status)}</span></td>
                          <td>{when.tone === 'none' ? <span className="subtle">—</span> : <span className={`due ${when.tone === 'overdue' ? 'due--overdue' : when.tone === 'today' ? 'due--today' : ''}`}>{when.label}</span>}</td>
                          <td><SourceText source={lead.source} /></td>
                          <td><span>{lead.phone || lead.whatsapp || '—'}</span>{lead.phoneNeedsReview && <span className="badge badge--interested" style={{ marginLeft: 6 }}>SĐT cần kiểm tra</span>} <ContactDots lead={lead} /></td>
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
        {lostDialogOpen && <LostReasonDialog onClose={() => setLostDialogOpen(false)} onConfirm={(reason, note) => applyStatusConfirmed('lost', reason, note)} />}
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
  if (present.has('Email')) items.push({ key: 'mail', title: 'Email', icon: <Mail size={14} /> });
  if (present.has('Website')) items.push({ key: 'web', title: 'Website', icon: <Globe size={14} /> });
  if (!items.length) return null;
  return <span className="contacts">{items.map((item) => <span className="contact-dot" title={item.title} key={item.key}>{item.icon}</span>)}</span>;
}

function readChip(value: string | null): Chip {
  if (value === 'due' || value === 'missing') return value;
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

