'use client';

import { Globe, Mail, Map, MapPin, Maximize2, MessageCircle, PenLine, Phone, RefreshCw, Send, Table2, X } from 'lucide-react';
import { IgIcon } from './ig-icon';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { getLead, getLeadMessages, getStatusHistory, updateLeadStatus, type Lead, type LeadMessage, type StatusEvent } from '../lib/api';
import { channelLinks, type ChannelLink } from '../lib/channels';
import { displayAddress, displayNote, formatClock, formatDay, leadSubtitle, sourceLabel, statusChoices, statusLabel } from '../lib/presentation';
import { useSession } from './auth-gate';
import { LostReasonDialog } from './lost-reason-dialog';
import { notifyToast } from '../lib/toast-feedback';

export function LeadDrawer({ id, onClose, onUpdated }: { id: string; onClose: () => void; onUpdated: (lead: Lead) => void }) {
  const session = useSession();
  const canUpdate = session?.role === 'admin' || session?.role === 'sales_lead';
  const [lead, setLead] = useState<Lead | null>(null);
  const [events, setEvents] = useState<Array<{ at: string; kind: 'message' | 'status'; message?: LeadMessage; status?: StatusEvent }>>([]);
  const [error, setError] = useState('');
  const [lostDialogOpen, setLostDialogOpen] = useState(false);

  useEffect(() => {
    let active = true;
    setLead(null);
    setError('');
    void Promise.all([getLead(id), getLeadMessages(id).catch(() => [] as LeadMessage[]), getStatusHistory(id).catch(() => [] as StatusEvent[])])
      .then(([result, messages, history]) => {
        if (!active) return;
        setLead(result.data);
        const merged = [
          ...messages.map((message) => ({ at: message.occurredAt, kind: 'message' as const, message })),
          ...history.map((status) => ({ at: status.at, kind: 'status' as const, status })),
        ].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime()).slice(0, 2);
        setEvents(merged);
      })
      .catch(() => { if (active) setError('Không tải được khách này.'); });
    return () => { active = false; };
  }, [id]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  async function changeStatus(next: string) {
    if (!lead || next === lead.status) return;
    if (next === 'lost' && lead.status !== 'lost') { setLostDialogOpen(true); return; }
    try {
      const updated = await updateLeadStatus(lead._id, { status: next });
      notifyToast('Đã cập nhật trạng thái.');
      setLead(updated);
      onUpdated(updated);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không đổi được trạng thái.');
    }
  }

  async function saveLost(reason: string, note?: string) {
    if (!lead) return;
    try {
      const updated = await updateLeadStatus(lead._id, { status: 'lost', lostReason: reason, lostReasonNote: note });
      notifyToast('Đã cập nhật trạng thái.');
      setLead(updated);
      onUpdated(updated);
      setError('');
      setLostDialogOpen(false);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không đổi được trạng thái.');
      throw cause;
    }
  }

  const address = lead ? displayAddress(lead) : '';
  const mapHref = lead?.googleMapsUrl || (address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : '');

  return (
    <>
      <div className="overlay" onMouseDown={onClose} />
      <aside className="drawer" aria-label="Chi tiết khách" onMouseDown={(event) => event.stopPropagation()}>
        <div className="drawer__header">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 className="drawer__title">{lead?.businessName ?? 'Đang tải…'}</h2>
            <div className="muted text-sm">{lead ? leadSubtitle(lead) : ''}</div>
          </div>
          <Link className="btn btn--ghost btn--icon btn--sm" href={`/leads/${encodeURIComponent(id)}`} title="Mở trang đầy đủ"><Maximize2 size={16} /></Link>
          <button className="btn btn--ghost btn--icon btn--sm" type="button" title="Đóng" onClick={onClose}><X size={16} /></button>
        </div>
        <div className="drawer__body">
          {error && <p className="text-danger text-sm">{error}</p>}
          {lead && (
            <>
              <dl className="props">
                <dt>Trạng thái</dt>
                <dd>
                  {canUpdate ? (
                    <select className="select select--auto" aria-label="Trạng thái" value={lead.status} onChange={(event) => void changeStatus(event.target.value)}>
                      {statusChoices(lead.status, session?.role === 'admin').map((item) => <option value={item} key={item}>{statusLabel(item)}</option>)}
                    </select>
                  ) : <span className={`badge badge--${lead.status}`}>{statusLabel(lead.status)}</span>}
                </dd>
                <dt>Nguồn</dt>
                <dd><SourceText source={lead.source} /></dd>
              </dl>
              <ContactBlock lead={lead} />
              {address && (
                <div>
                  <h3 className="section-title">Địa chỉ</h3>
                  <div>{address}</div>
                  {mapHref && <a className="link text-sm" style={{ marginTop: 4 }} href={mapHref} target="_blank" rel="noreferrer"><Map size={14} />Mở bản đồ</a>}
                </div>
              )}
              {events.length > 0 && (
                <div>
                  <h3 className="section-title">Hoạt động gần nhất</h3>
                  <ul className="timeline">
                    {events.map((event) => event.kind === 'message' && event.message ? (
                      <li className="tl-item" key={`m-${event.message._id}`}>
                        <span className={`tl-icon ${event.message.direction === 'inbound' || event.message.direction === 'reply' ? 'tl-icon--in' : 'tl-icon--out'}`}><Send size={14} /></span>
                        <div className="tl-body">
                          <div className="tl-head"><b>{event.message.actorLabel || 'Nhân viên'}</b> {event.message.direction === 'inbound' || event.message.direction === 'reply' ? 'nhận tin' : 'đã nhắn'} qua {channelLabel(event.message.channel)}<span className="tl-time">{formatClock(event.message.occurredAt)}</span></div>
                          {(event.message.summary || event.message.body) && <div className={`bubble ${event.message.direction === 'inbound' || event.message.direction === 'reply' ? 'bubble--in' : ''}`}>{displayNote(event.message.summary || event.message.body)}</div>}
                        </div>
                      </li>
                    ) : event.status ? (
                      <li className="tl-item" key={`s-${event.status.at}`}>
                        <span className="tl-icon"><RefreshCw size={14} /></span>
                        <div className="tl-body">
                          <div className="tl-head">Trạng thái {event.status.from && <><span className={`badge badge--${event.status.from}`}>{statusLabel(event.status.from)}</span> → </>}<span className={`badge badge--${event.status.to}`}>{statusLabel(event.status.to)}</span><span className="tl-time">{formatClock(event.status.at)}</span></div>
                        </div>
                      </li>
                    ) : null)}
                  </ul>
                </div>
              )}
            </>
          )}
        </div>
        <div className="drawer__footer">
          <Link className="btn btn--primary" href={`/leads/${encodeURIComponent(id)}`}>Mở trang chi tiết</Link>
          <Link className="btn btn--secondary" href={`/leads/${encodeURIComponent(id)}?compose=1`}><PenLine size={16} />Ghi lại trao đổi</Link>
        </div>
      </aside>
      {lostDialogOpen && <LostReasonDialog noOutbound={!events.some((event) => event.kind === 'message' && ['outbound', 'sent'].includes(event.message?.direction ?? ''))} onClose={() => setLostDialogOpen(false)} onConfirm={saveLost} />}
    </>
  );
}

function ContactBlock({ lead }: { lead: Lead }) {
  const links = contactLinks(lead);
  if (!links.length && !lead.phone && !lead.whatsapp && !lead.phoneE164 && !lead.whatsappE164) return null;
  return (
    <div>
      <h3 className="section-title">Liên hệ</h3>
      {(lead.phone || lead.whatsapp || lead.phoneE164 || lead.whatsappE164) && <p className="text-sm" style={{ margin: '0 0 8px' }}>{lead.phone || lead.whatsapp || '—'}{(lead.phoneE164 || lead.whatsappE164) && <small className="muted" style={{ display: 'block' }}>WhatsApp: {lead.phoneE164 || lead.whatsappE164}</small>}{lead.phoneNeedsReview && <span className="badge badge--interested" style={{ marginLeft: 6 }}>SĐT cần kiểm tra</span>}</p>}
      {links.length > 0 && <div className="contact-actions">
        {links.map((item) => <a className="contact-btn" href={item.href} key={item.key} target={item.href.startsWith('http') ? '_blank' : undefined} rel="noreferrer">{item.icon}{item.label}</a>)}
      </div>}
    </div>
  );
}

function channelIcon(key: ChannelLink['key']) {
  if (key === 'whatsapp') return <MessageCircle size={16} />;
  if (key === 'instagram') return <IgIcon size={16} />;
  if (key === 'phone') return <Phone size={16} />;
  if (key === 'email') return <Mail size={16} />;
  return <Globe size={16} />;
}

export function contactLinks(lead: Lead) {
  return channelLinks(lead).map((item) => ({ ...item, icon: channelIcon(item.key) }));
}

export function SourceText({ source }: { source?: string }) {
  const label = sourceLabel(source);
  const value = (source ?? '').toLowerCase();
  const Icon = value.includes('instagram') ? IgIcon : value.includes('sheet') ? Table2 : value.includes('google') || value.includes('map') || value.includes('place') ? MapPin : PenLine;
  return <span className="source"><Icon size={14} />{label}</span>;
}

function channelLabel(channel?: string) {
  if (channel === 'instagram') return 'Instagram';
  if (channel === 'email') return 'email';
  if (channel === 'other') return 'kênh khác';
  return 'WhatsApp';
}

