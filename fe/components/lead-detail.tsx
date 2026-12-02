'use client';

import { ArrowDownLeft, ArrowUpRight, ChevronRight, Download, FileText, Globe, Map, PencilLine, Plus, RefreshCw, Send, StickyNote, X } from 'lucide-react';
import Link from 'next/link';
import { FormEvent, useEffect, useState, type ReactNode } from 'react';
import {
  clearDuplicateLabel,
  addCommercial,
  ApiError,
  getLead,
  getLeadMessages,
  getOrders,
  getQuotes,
  getSystemSettings,
  getStatusHistory,
  logLeadMessage,
  scheduleFollowUp,
  setDoNotContact,
  updateLeadStatus,
  type CommercialDoc,
  type Lead,
  type LeadMessage,
  type StatusEvent,
} from '../lib/api';
import {
  categoryLabel,
  dayKey,
  countryName,
  displayAddress,
  displayNote,
  dmyToIso,
  formatClock,
  formatMoney,
  fromLocalInput,
  isoToDmy,
  leadSubtitle,
  maskDmy,
  relativeFollowUp,
  sourceLabel,
  statusChoices,
  statusLabel,
} from '../lib/presentation';
import { useSession } from './auth-gate';
import { AppShell } from './app-shell';
import { contactLinks } from './lead-drawer';
import { LostReasonDialog } from './lost-reason-dialog';

type Tab = 'activity' | 'commercial' | 'info';
type NoteKind = 'outbound' | 'inbound' | 'note';

export function LeadDetail({ id }: { id: string }) {
  const session = useSession();
  const canSell = session?.role === 'admin' || session?.role === 'sales_lead';
  const isAdmin = session?.role === 'admin';
  const [lead, setLead] = useState<Lead | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<Tab>('activity');
  const [messages, setMessages] = useState<LeadMessage[]>([]);
  const [history, setHistory] = useState<StatusEvent[]>([]);
  const [quotes, setQuotes] = useState<CommercialDoc[]>([]);
  const [orders, setOrders] = useState<CommercialDoc[]>([]);
  const [lostDialogOpen, setLostDialogOpen] = useState(false);
  const [notice, setNotice] = useState('');
  const [composerOpen, setComposerOpen] = useState(false);
  const [kind, setKind] = useState<NoteKind>('outbound');
  const [channel, setChannel] = useState('whatsapp');
  const [text, setText] = useState('');
  const [quoteOpen, setQuoteOpen] = useState<'quote' | 'order' | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('compose') === '1') setComposerOpen(true);
  }, []);

  useEffect(() => {
    let active = true;
    void getLead(id).then((result) => {
      if (active) setLead(result.data);
    }).catch(() => {
      if (active) setError('Không tìm thấy khách này.');
    });
    return () => { active = false; };
  }, [id]);

  function loadActivity() {
    void getLeadMessages(id).then(setMessages).catch(() => setMessages([]));
    void getStatusHistory(id).then(setHistory).catch(() => setHistory([]));
    void getQuotes(id).then(setQuotes).catch(() => setQuotes([]));
    void getOrders(id).then(setOrders).catch(() => setOrders([]));
  }

  useEffect(() => { loadActivity(); }, [id]);

  if (!lead) {
    return (
      <AppShell title="Khách hàng">
        <div className="page-body">{error ? <p>{error}</p> : <p className="muted">Đang tải…</p>}</div>
      </AppShell>
    );
  }

  const meta = leadSubtitle(lead);
  const follow = relativeFollowUp(lead.nextFollowUpAt);
  const address = displayAddress(lead);
  const followUpDay = lead.nextFollowUpAt ? isoToDmy(dayKey(new Date(lead.nextFollowUpAt))) : '';
  const mapHref = lead.googleMapsUrl || (address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : '');
  const links = contactLinks(lead);

  async function saveStatus(status: string) {
    if (!lead) return;
    if (status === 'lost' && lead.status !== 'lost') { setLostDialogOpen(true); return; }
    try {
      setLead(await updateLeadStatus(lead._id, { status }));
      setNotice('');
      loadActivity();
    } catch (cause) {
      setNotice(cause instanceof ApiError ? 'Không đổi được trạng thái.' : 'Không kết nối được.');
    }
  }

  async function saveLost(reason: string, note?: string) {
    if (!lead) return;
    try {
      setLead(await updateLeadStatus(lead._id, { status: 'lost', lostReason: reason, lostReasonNote: note }));
      setNotice('');
      setLostDialogOpen(false);
      loadActivity();
    } catch (cause) {
      setNotice('Không đổi được trạng thái.');
      throw cause;
    }
  }

  async function saveFollowUp(value: string) {
    if (!lead) return;
    try {
      const next = value ? fromLocalInput(`${value}T09:00`) : null;
      if (value && !next) return;
      setLead(await scheduleFollowUp(lead._id, next));
      setNotice('');
    } catch {
      setNotice('Không lưu được ngày nhắc lại.');
    }
  }

  async function saveExchange(event?: FormEvent) {
    event?.preventDefault();
    if (!lead || !text.trim()) return;
    try {
      const result = await logLeadMessage(lead._id, {
        direction: kind,
        channel: kind === 'note' ? 'other' : channel,
        text: text.trim(),
      });
      setLead(result.lead);
      setText('');
      setComposerOpen(false);
      setNotice('');
      loadActivity();
    } catch (cause) {
      setNotice(cause instanceof ApiError && cause.status === 403 ? 'Khách này đang được đánh dấu không liên hệ.' : 'Không lưu được trao đổi.');
    }
  }

  async function saveQuote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!lead || !quoteOpen) return;
    const form = new FormData(event.currentTarget);
    try {
      await addCommercial(lead._id, quoteOpen, {
        currency: String(form.get('currency') || 'USD'),
        lines: [{
          product: String(form.get('product') || ''),
          quantity: Number(form.get('quantity') || 1),
          unitPrice: Number(form.get('unitPrice') || 0),
        }],
      });
      setQuoteOpen(null);
      loadActivity();
    } catch {
      setNotice('Không lưu được báo giá.');
    }
  }

  const savedNote = lead.note?.trim();
  const noteAlreadyLogged = savedNote && messages.some((message) => (message.body || message.summary) === savedNote);
  const timeline = timelineItems(lead, messages, history, noteAlreadyLogged ? undefined : savedNote);

  return (
    <AppShell
      title={lead.businessName}
      heading={(
        <>
          <nav className="breadcrumb"><Link href="/leads">Khách hàng</Link><ChevronRight size={14} /><span>{lead.businessName}</span></nav>
          <div className="page-heading">
            <h1 className="page-title">{lead.businessName}</h1>
            {meta && <p className="page-subtitle">{meta}</p>}
          </div>
        </>
      )}
    >
      <div className="page-body">
        {notice && <p className="text-danger text-sm" style={{ marginBottom: 12 }}>{notice}</p>}
        <div className="detail">
          <aside className="detail__side">
            <section className="card card__body" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              <label className="field">
                <span className="field__label">Trạng thái</span>
                {canSell ? (
                  <select className="select" value={lead.status} onChange={(event) => void saveStatus(event.target.value)}>
                    {statusChoices(lead.status, isAdmin).map((status) => <option value={status} key={status}>{statusLabel(status)}</option>)}
                  </select>
                ) : <span className={`badge badge--${lead.status}`}>{statusLabel(lead.status)}</span>}
              </label>
              <div className="field">
                <span className="field__label">Ngày nhắc lại</span>
                {canSell ? (
                  <FollowUpDate
                    value={followUpDay}
                    tone={follow.tone}
                    onCommit={(isoDay) => void saveFollowUp(isoDay)}
                  />
                ) : <span>{followUpDay || '—'}</span>}
                {follow.tone !== 'none' && <span className={`text-xs ${follow.tone === 'overdue' ? 'text-danger' : 'muted'}`} style={follow.tone === 'today' ? { color: 'var(--warning)' } : undefined}>{follow.label}</span>}
              </div>
              {links.length > 0 && (
                <div>
                  <h3 className="section-title">Liên hệ</h3>
                  <div className="contact-actions">
                    {links.map((item) => <a className="contact-btn" href={item.href} key={item.key} target={item.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">{item.icon}{item.label}</a>)}
                  </div>
                </div>
              )}
              {address && (
                <div>
                  <h3 className="section-title">Địa chỉ</h3>
                  <div>{address}</div>
                  {mapHref && <a className="link text-sm" style={{ marginTop: 6 }} href={mapHref} target="_blank" rel="noreferrer"><Map size={14} />Mở bản đồ</a>}
                </div>
              )}
            </section>
          </aside>
          <section className="card">
            <div className="tabs" style={{ padding: '0 24px' }}>
              <button className={`tabs__item ${tab === 'activity' ? 'is-active' : ''}`} type="button" onClick={() => setTab('activity')}>Hoạt động</button>
              <button className={`tabs__item ${tab === 'commercial' ? 'is-active' : ''}`} type="button" onClick={() => setTab('commercial')}>Báo giá & đơn</button>
              <button className={`tabs__item ${tab === 'info' ? 'is-active' : ''}`} type="button" onClick={() => setTab('info')}>Thông tin</button>
            </div>
            <div className="card__body" style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
              {tab === 'activity' && (
                <>
                  {canSell && (
                    composerOpen ? (
                      <form className="composer is-focused" onSubmit={(event) => void saveExchange(event)}>
                        <div className="composer__head">
                          {kind !== 'note' && (
                            <select className="select select--auto" aria-label="Kênh" value={channel} onChange={(event) => setChannel(event.target.value)}>
                              <option value="whatsapp">WhatsApp</option>
                              <option value="instagram">Instagram</option>
                              <option value="email">Email</option>
                              <option value="other">Khác</option>
                            </select>
                          )}
                          <div className="segmented">
                            <button className={kind === 'outbound' ? 'is-active' : ''} type="button" onClick={() => setKind('outbound')}><ArrowUpRight size={14} />Đã gửi</button>
                            <button className={kind === 'inbound' ? 'is-active' : ''} type="button" onClick={() => setKind('inbound')}><ArrowDownLeft size={14} />Khách trả lời</button>
                            <button className={kind === 'note' ? 'is-active' : ''} type="button" onClick={() => setKind('note')}><StickyNote size={14} />Ghi chú</button>
                          </div>
                        </div>
                        <textarea
                          className="composer__text"
                          placeholder="Nội dung trao đổi…"
                          value={text}
                          autoFocus
                          onChange={(event) => setText(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) void saveExchange();
                          }}
                        />
                        <div className="composer__foot">
                          <span className="muted text-xs">Ctrl + Enter để lưu</span>
                          <span className="spacer" />
                          <button className="btn btn--ghost btn--sm" type="button" onClick={() => { setComposerOpen(false); setText(''); }}>Hủy</button>
                          <button className="btn btn--primary btn--sm" type="submit">Lưu</button>
                        </div>
                      </form>
                    ) : (
                      <button className="composer" type="button" style={{ width: '100%', textAlign: 'left', background: 'transparent' }} onClick={() => setComposerOpen(true)}>
                        <span className="composer__collapsed"><PencilLine size={16} />Ghi lại trao đổi…</span>
                      </button>
                    )
                  )}
                  {timeline.length ? (
                    <ul className="timeline">
                      {timeline.map((item) => <li className="tl-item" key={item.key}>{item.icon}<div className="tl-body">{item.body}</div></li>)}
                    </ul>
                  ) : <p className="muted">Chưa có hoạt động.</p>}
                </>
              )}
              {tab === 'commercial' && (
                <CommercialPanel quotes={quotes} orders={orders} canSell={canSell} onAdd={setQuoteOpen} />
              )}
              {tab === 'info' && <InfoPanel lead={lead} isAdmin={isAdmin} canSell={canSell} onLead={setLead} onError={setNotice} />}
            </div>
          </section>
        </div>
      </div>
      {quoteOpen && (
        <div className="overlay" style={{ display: 'grid', placeItems: 'center', padding: 24 }} onMouseDown={(event) => { if (event.target === event.currentTarget) setQuoteOpen(null); }}>
          <form className="card dialog" onSubmit={(event) => void saveQuote(event)}>
            <div className="row"><h2>{quoteOpen === 'quote' ? 'Báo giá' : 'Đơn hàng'}</h2><span className="spacer" /><button className="btn btn--ghost btn--icon btn--sm" type="button" aria-label="Đóng" onClick={() => setQuoteOpen(null)}><X size={16} /></button></div>
            <label className="field"><span className="field__label">Sản phẩm</span><input className="input" name="product" required /></label>
            <div className="row">
              <label className="field" style={{ flex: 1 }}><span className="field__label">Số lượng</span><input className="input" name="quantity" type="number" min="1" step="1" defaultValue="1" required /></label>
              <label className="field" style={{ flex: 1 }}><span className="field__label">Đơn giá</span><input className="input" name="unitPrice" type="number" min="0" step="0.01" required /></label>
              <label className="field" style={{ flex: 1 }}><span className="field__label">Tiền tệ</span><input className="input" name="currency" defaultValue="USD" maxLength={3} required /></label>
            </div>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn--secondary" type="button" onClick={() => setQuoteOpen(null)}>Hủy</button>
              <button className="btn btn--primary" type="submit">Lưu</button>
            </div>
          </form>
        </div>
      )}
      {lostDialogOpen && <LostReasonDialog onClose={() => setLostDialogOpen(false)} onConfirm={saveLost} />}
    </AppShell>
  );
}

function CommercialPanel({ quotes, orders, canSell, onAdd }: { quotes: CommercialDoc[]; orders: CommercialDoc[]; canSell: boolean; onAdd: (kind: 'quote' | 'order') => void }) {
  if (!quotes.length && !orders.length) {
    return (
      <div className="empty">
        <span className="empty__icon"><FileText size={20} /></span>
        <b>Chưa có báo giá</b>
        <span>Tạo báo giá đầu tiên khi khách hỏi giá sản phẩm.</span>
        {canSell && <button className="btn btn--primary" type="button" style={{ marginTop: 8 }} onClick={() => onAdd('quote')}><Plus size={16} />Báo giá</button>}
      </div>
    );
  }
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {canSell && (
        <div className="row">
          <button className="btn btn--primary btn--sm" type="button" onClick={() => onAdd('quote')}><Plus size={14} />Báo giá</button>
          <button className="btn btn--secondary btn--sm" type="button" onClick={() => onAdd('order')}><Plus size={14} />Đơn</button>
        </div>
      )}
      <DocList title="Báo giá" rows={quotes} />
      <DocList title="Đơn hàng" rows={orders} />
    </div>
  );
}

function DocList({ title, rows }: { title: string; rows: CommercialDoc[] }) {
  if (!rows.length) return null;
  return (
    <div>
      <h3 className="section-title">{title}</h3>
      <ul className="list">
        {rows.map((row) => (
          <li className="list__item" key={row._id}>
            <div>
              <b>{row.lines.map((line) => line.product).filter(Boolean).join(', ') || title}</b>
              <div className="muted text-sm">{row.createdAt ? formatClock(row.createdAt) : ''}</div>
            </div>
            <span className="spacer" />
            <b>{formatMoney(row.total, row.currency)}</b>
          </li>
        ))}
      </ul>
    </div>
  );
}

function InfoPanel({ lead, isAdmin, canSell, onLead, onError }: { lead: Lead; isAdmin: boolean; canSell: boolean; onLead: (lead: Lead) => void; onError: (message: string) => void }) {
  const [dncReasons, setDncReasons] = useState(['Khách yêu cầu không liên hệ', 'Thông tin không phù hợp', 'Khác']);
  const [dncDialogOpen, setDncDialogOpen] = useState(false);
  const [dncReason, setDncReason] = useState('');
  useEffect(() => {
    void getSystemSettings().then((settings) => {
      const configured = settings.dncReasons?.items;
      if (Array.isArray(configured) && configured.length) {
        const items = configured.filter((item): item is string => typeof item === 'string' && Boolean(item.trim()));
        if (items.length) setDncReasons(items);
      }
    }).catch(() => undefined);
  }, []);
  const facts = [
    ['Loại khách', lead.type?.trim() ? categoryLabel(lead.type) : categoryLabel(lead.customerType)],
    ['Quốc gia', countryName(lead.countryCode || lead.country)],
    ['Thành phố', lead.city],
    ['Đánh giá Google Maps', lead.rating != null || lead.reviewsCount != null || lead.reviewCount != null ? `${lead.rating ?? '—'}${(lead.reviewsCount ?? lead.reviewCount) != null ? ` · ${lead.reviewsCount ?? lead.reviewCount} đánh giá` : ''}` : ''],
    ['Website', lead.website],
    ['Email', lead.email],
    ['Điện thoại', lead.phone],
    ['Danh mục', lead.categories?.filter(Boolean).join(', ')],
    ['Lý do không thành', lead.lostReason],
    ['Nguồn', lead.source ? sourceLabel(lead.source) : ''],
  ].filter(([, value]) => value);

  async function toggleDnc() {
    const next = !lead.doNotContact;
    if (next) { setDncDialogOpen(true); return; }
    try {
      onLead(await setDoNotContact(lead._id, false));
    } catch {
      onError('Không cập nhật được.');
    }
  }

  async function saveDnc() {
    if (!dncReason) return;
    try {
      onLead(await setDoNotContact(lead._id, true, dncReason));
      setDncDialogOpen(false);
      setDncReason('');
    } catch {
      onError('Không cập nhật được.');
    }
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {facts.map(([label, value]) => (
        <div className="row" key={label} style={{ alignItems: 'flex-start' }}>
          <span className="muted" style={{ width: 140, flex: 'none' }}>{label}</span>
          <span>{value}</span>
        </div>
      ))}
      {isAdmin && lead.placeId && (
        <details className="tech-details">
          <summary>Chi tiết kỹ thuật</summary>
          <div className="row" style={{ marginTop: 8 }}><span style={{ width: 140 }}>Mã Google</span><span>{lead.placeId}</span></div>
        </details>
      )}
      {lead.doNotContact && <p>Không liên hệ{lead.doNotContactReason ? `: ${lead.doNotContactReason}` : ''}.</p>}
      {canSell && <button className="btn btn--secondary btn--sm" type="button" onClick={() => void toggleDnc()}>{lead.doNotContact ? 'Bỏ đánh dấu không liên hệ' : 'Đánh dấu không liên hệ'}</button>}
      {dncDialogOpen && <div className="lost-dialog-backdrop"><section className="lost-dialog" role="dialog" aria-modal="true" aria-labelledby="dnc-dialog-title"><h2 id="dnc-dialog-title">Lý do Không liên hệ</h2><label className="lost-dialog__field"><span>Lý do</span><select value={dncReason} onChange={(event) => setDncReason(event.target.value)}><option value="">Chọn lý do</option>{dncReasons.map((item) => <option value={item} key={item}>{item}</option>)}</select></label><div className="lost-dialog__actions"><button className="lost-dialog__cancel" type="button" onClick={() => setDncDialogOpen(false)}>Hủy</button><button className="lost-dialog__confirm" type="button" disabled={!dncReason} onClick={() => void saveDnc()}>Xác nhận</button></div></section></div>}
      {lead.website && <a className="link text-sm" href={withProtocol(lead.website)} target="_blank" rel="noreferrer"><Globe size={14} />Mở website</a>}
    </div>
  );
}

function timelineItems(lead: Lead, messages: LeadMessage[], history: StatusEvent[], savedNote?: string) {
  const items: { key: string; at: string; icon: ReactNode; body: ReactNode }[] = [];
  for (const message of messages) {
    const note = message.direction === 'note';
    const inbound = message.direction === 'inbound' || message.direction === 'reply';
    items.push({
      key: `m-${message._id}`,
      at: message.occurredAt,
      icon: <span className={`tl-icon ${note ? '' : inbound ? 'tl-icon--in' : 'tl-icon--out'}`}>{note ? <StickyNote size={14} /> : <Send size={14} />}</span>,
      body: (
        <>
          <div className="tl-head"><b>{message.actorLabel || 'Nhân viên'}</b> {note ? 'ghi chú' : inbound ? 'nhận tin' : 'đã nhắn'}{!note && <> qua <b>{channelName(message.channel)}</b></>}<span className="tl-time">{formatClock(message.occurredAt)}</span></div>
          {(message.body || message.summary) && <div className={`bubble ${note ? 'bubble--note' : inbound ? 'bubble--in' : ''}`}>{displayNote(message.body || message.summary)}</div>}
        </>
      ),
    });
  }
  if (savedNote) {
    items.push({
      key: 'saved-note',
      at: lead.updatedAt || lead.createdAt || '',
      icon: <span className="tl-icon"><StickyNote size={14} /></span>,
      body: (
        <>
          <div className="tl-head"><b>Nhân viên</b> ghi chú<span className="tl-time">{formatClock(lead.updatedAt || lead.createdAt)}</span></div>
          <div className="bubble bubble--note">{displayNote(savedNote)}</div>
        </>
      ),
    });
  }
  for (const event of history) {
    items.push({
      key: `s-${event.at}-${event.to}`,
      at: event.at,
      icon: <span className="tl-icon"><RefreshCw size={14} /></span>,
      body: (
        <div className="tl-head">
          Trạng thái {event.from && <><span className={`badge badge--${event.from}`}>{statusLabel(event.from)}</span> → </>}
          <span className={`badge badge--${event.to}`}>{statusLabel(event.to)}</span>
          <span className="tl-time">{formatClock(event.at)}</span>
        </div>
      ),
    });
  }
  if (lead.createdAt) {
    items.push({
      key: 'created',
      at: lead.createdAt,
      icon: <span className="tl-icon"><Download size={14} /></span>,
      body: <div className="tl-head">Thêm từ <b>{sourceLabel(lead.source)}</b><span className="tl-time">{formatClock(lead.createdAt)}</span></div>,
    });
  }
  return items.sort((a, b) => Date.parse(b.at || '0') - Date.parse(a.at || '0'));
}

function FollowUpDate({ value, tone, onCommit }: { value: string; tone: string; onCommit: (isoDay: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <input
      className="input"
      inputMode="numeric"
      placeholder="dd/mm/yyyy"
      aria-label="Ngày nhắc lại"
      value={text}
      style={tone === 'overdue' ? { borderColor: 'var(--danger)' } : tone === 'today' ? { borderColor: 'var(--warning)' } : undefined}
      onChange={(event) => setText(maskDmy(event.target.value))}
      onBlur={() => {
        if (!text.trim()) {
          if (value) onCommit('');
          return;
        }
        const iso = dmyToIso(text);
        if (!iso) {
          setText(value);
          return;
        }
        if (isoToDmy(iso) !== value) onCommit(iso);
      }}
    />
  );
}

function channelName(channel?: string) {
  if (channel === 'instagram') return 'Instagram';
  if (channel === 'email') return 'email';
  if (channel === 'other') return 'kênh khác';
  return 'WhatsApp';
}

function withProtocol(value: string) {
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}
