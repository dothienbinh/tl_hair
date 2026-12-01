'use client';

import { Globe, Map, MapPin, Maximize2, MessageCircle, PenLine, Phone, RefreshCw, Send, Table2, X } from 'lucide-react';
import { IgIcon } from './ig-icon';
import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { getLead, getLeadMessages, getStatusHistory, updateLeadStatus, type Lead, type LeadMessage, type StatusEvent } from '../lib/api';
import { formatClock, formatDay, initials, relativeFollowUp, sourceLabel, statusChoices, statusLabel } from '../lib/presentation';
import { useSession } from './auth-gate';

export function LeadDrawer({ id, onClose, onUpdated }: { id: string; onClose: () => void; onUpdated: (lead: Lead) => void }) {
  const session = useSession();
  const canUpdate = session?.role === 'admin' || session?.role === 'sales_lead';
  const [lead, setLead] = useState<Lead | null>(null);
  const [events, setEvents] = useState<Array<{ at: string; kind: 'message' | 'status'; message?: LeadMessage; status?: StatusEvent }>>([]);
  const [error, setError] = useState('');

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
    let lostReason: string | undefined;
    if (next === 'lost' && lead.status !== 'lost') {
      const reason = window.prompt('Lý do không thành?');
      if (!reason?.trim()) return;
      lostReason = reason.trim();
    }
    if (next === 'assigned' && !lead.assignedTo) {
      setError('Chọn người phụ trách trên trang chi tiết trước khi chuyển sang Đã giao.');
      return;
    }
    try {
      const updated = await updateLeadStatus(lead._id, { status: next, assignedTo: lead.assignedTo, lostReason });
      setLead(updated);
      onUpdated(updated);
      setError('');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Không đổi được trạng thái.');
    }
  }

  const when = relativeFollowUp(lead?.nextFollowUpAt);
  const place = [lead?.city, lead?.countryCode || lead?.country].filter(Boolean).join(', ');
  const address = [lead?.street, lead?.address, lead?.city, lead?.country].filter(Boolean).join(', ');
  const mapHref = lead?.googleMapsUrl || (address ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}` : '');

  return (
    <>
      <div className="overlay" onMouseDown={onClose} />
      <aside className="drawer" aria-label="Chi tiết khách" onMouseDown={(event) => event.stopPropagation()}>
        <div className="drawer__header">
          <div style={{ flex: 1, minWidth: 0 }}>
            <h2 className="drawer__title">{lead?.businessName ?? 'Đang tải…'}</h2>
            <div className="muted text-sm">{[lead?.type, place].filter(Boolean).join(' · ')}</div>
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
                <dt>Phụ trách</dt>
                <dd>{lead.assignedToLabel ? <span className="owner"><span className="avatar avatar--sm">{initials(lead.assignedToLabel)}</span>{lead.assignedToLabel}</span> : <span className="unassigned">Chưa giao</span>}</dd>
                <dt>Nhắc lại</dt>
                <dd>{lead.nextFollowUpAt ? <span className={`due ${when.tone === 'overdue' ? 'due--overdue' : when.tone === 'today' ? 'due--today' : ''}`}>{formatDay(lead.nextFollowUpAt).slice(0, 5)} · {when.label.toLowerCase()}</span> : <span className="subtle">—</span>}</dd>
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
                          {(event.message.summary || event.message.body) && <div className={`bubble ${event.message.direction === 'inbound' || event.message.direction === 'reply' ? 'bubble--in' : ''}`}>{event.message.summary || event.message.body}</div>}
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
    </>
  );
}

function ContactBlock({ lead }: { lead: Lead }) {
  const links = contactLinks(lead);
  if (!links.length) return null;
  return (
    <div>
      <h3 className="section-title">Liên hệ</h3>
      <div className="contact-actions">
        {links.map((item) => <a className="contact-btn" href={item.href} key={item.label} target={item.href.startsWith('tel:') ? undefined : '_blank'} rel="noreferrer">{item.icon}{item.label}</a>)}
      </div>
    </div>
  );
}

export function contactLinks(lead: Lead) {
  const links: { label: string; href: string; icon: ReactNode }[] = [];
  const whatsapp = whatsappHref(lead);
  const instagram = instagramHref(lead);
  const phone = phoneHref(lead);
  const website = withProtocol(lead.website);
  if (whatsapp) links.push({ label: 'WhatsApp', href: whatsapp, icon: <MessageCircle size={16} /> });
  if (instagram) links.push({ label: 'Instagram', href: instagram, icon: <IgIcon size={16} /> });
  if (phone) links.push({ label: 'Gọi', href: phone, icon: <Phone size={16} /> });
  if (website) links.push({ label: 'Website', href: website, icon: <Globe size={16} /> });
  return links;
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

function withProtocol(value?: string) {
  if (!value?.trim()) return '';
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

function digits(value: string) {
  return value.replace(/\D/g, '');
}

function phoneHref(lead: Lead) {
  if (!lead.phone?.trim()) return '';
  const callingCode = digits(lead.callingCode ?? '');
  const phoneNumber = digits(lead.phone);
  const full = callingCode && phoneNumber.startsWith(callingCode) ? phoneNumber : `${callingCode}${phoneNumber.replace(/^0+/, '')}`;
  const international = lead.phone.trim().startsWith('+') ? `+${phoneNumber}` : `+${full}`;
  return `tel:${international}`;
}

function whatsappHref(lead: Lead) {
  if (lead.whatsapp?.trim()) {
    if (/^(https?:\/\/|wa\.me\/)/i.test(lead.whatsapp)) return withProtocol(lead.whatsapp);
    return `https://wa.me/${digits(`${lead.callingCode ?? ''}${lead.whatsapp}`)}`;
  }
  return '';
}

function instagramHref(lead: Lead) {
  const value = (lead.instagramUrl || lead.instagramHandle || '').trim();
  if (!value) return '';
  if (/^https?:\/\//i.test(value) || value.includes('instagram.com')) return withProtocol(value);
  return `https://instagram.com/${value.replace(/^@/, '')}`;
}
