'use client';

import { FormEvent, useEffect, useState } from 'react';
import { addCommercial, getLeadMessages, getOrders, getQuotes, getStatusHistory, logLeadMessage, setDoNotContact, type CommercialDoc, type Lead, type LeadMessage, type StatusEvent } from '../lib/api';
import { formatDate, statusLabel } from '../lib/presentation';
import { useSession } from './auth-gate';

export function LeadOperations({ lead, onLead }: { lead: Lead; onLead: (lead: Lead) => void }) {
  const session = useSession();
  const canSell = session?.role === 'admin' || session?.role === 'sales_lead';
  const [messages, setMessages] = useState<LeadMessage[]>([]);
  const [quotes, setQuotes] = useState<CommercialDoc[]>([]);
  const [orders, setOrders] = useState<CommercialDoc[]>([]);
  const [history, setHistory] = useState<StatusEvent[]>([]);
  const [notice, setNotice] = useState('');

  function load() {
    void getLeadMessages(lead._id).then(setMessages).catch(() => setMessages([]));
    void getQuotes(lead._id).then(setQuotes).catch(() => setQuotes([]));
    void getOrders(lead._id).then(setOrders).catch(() => setOrders([]));
    void getStatusHistory(lead._id).then(setHistory).catch(() => setHistory([]));
  }

  useEffect(() => { load(); }, [lead._id]);

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await logLeadMessage(lead._id, {
        direction: String(form.get('direction') ?? 'outbound'),
        channel: String(form.get('channel') ?? 'whatsapp'),
        text: String(form.get('text') ?? ''),
        summary: String(form.get('summary') ?? ''),
      });
      event.currentTarget.reset();
      setNotice('Đã ghi tin nhắn.');
      load();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Không ghi được tin.');
    }
  }

  async function saveCommercial(event: FormEvent<HTMLFormElement>, kind: 'quote' | 'order') {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      await addCommercial(lead._id, kind, {
        currency: String(form.get('currency') ?? 'USD'),
        lines: [{
          product: String(form.get('product') ?? ''),
          quantity: Number(form.get('quantity') ?? 1),
          unitPrice: Number(form.get('unitPrice') ?? 0),
        }],
      });
      event.currentTarget.reset();
      setNotice(kind === 'quote' ? 'Đã lưu báo giá.' : 'Đã lưu đơn.');
      load();
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Không lưu được.');
    }
  }

  async function toggleDnc() {
    const next = !lead.doNotContact;
    const reason = next ? window.prompt('Lý do không liên hệ?') ?? '' : undefined;
    if (next && !reason?.trim()) return;
    try {
      onLead(await setDoNotContact(lead._id, next, reason));
    } catch (cause) {
      setNotice(cause instanceof Error ? cause.message : 'Không cập nhật được cờ không liên hệ.');
    }
  }

  return (
    <>
      {notice && <p className="contact-edit-message" role="status">{notice}</p>}
      <article className="panel lead-detail-card">
        <h2>Hội thoại</h2>
        {messages.length ? <ul className="lead-facts">{messages.map((message) => (
          <li key={message._id}><small>{formatDate(message.occurredAt)} · {message.channel} · {message.direction}</small><strong>{message.summary || message.body || '—'}</strong></li>
        ))}</ul> : <p className="muted">Chưa có tin nhắn.</p>}
        {canSell && <form className="contact-edit-form" onSubmit={sendMessage}>
          <label><span>Chiều</span><select name="direction" defaultValue="outbound"><option value="outbound">Đi</option><option value="inbound">Đến</option></select></label>
          <label><span>Kênh</span><select name="channel" defaultValue="whatsapp"><option value="whatsapp">WhatsApp</option><option value="instagram">Instagram</option></select></label>
          <label><span>Nội dung</span><input name="text" /></label>
          <label><span>Tóm tắt</span><input name="summary" /></label>
          <button className="primary-button" type="submit">Ghi tin</button>
        </form>}
        {canSell && <button className="outline-button" type="button" onClick={() => void toggleDnc()}>{lead.doNotContact ? 'Bỏ không liên hệ' : 'Đánh dấu không liên hệ'}</button>}
        {lead.doNotContact && <p className="muted">Không liên hệ{lead.doNotContactReason ? `: ${lead.doNotContactReason}` : ''}.</p>}
      </article>
      <article className="panel lead-detail-card">
        <h2>Báo giá và đơn</h2>
        <CommerceList title="Báo giá" rows={quotes} />
        <CommerceList title="Đơn hàng" rows={orders} />
        {lead.orderValue != null && <p className="muted">Giá trị đơn: {lead.orderValue} {lead.orderCurrency || ''}</p>}
        {canSell && (
          <>
            <CommerceForm kind="quote" onSubmit={(event) => void saveCommercial(event, 'quote')} />
            <CommerceForm kind="order" onSubmit={(event) => void saveCommercial(event, 'order')} />
          </>
        )}
      </article>
      <article className="panel lead-detail-card lead-map-card">
        <h2>Lịch sử trạng thái</h2>
        {lead.lostReason && <p className="muted">Lý do không thành: {lead.lostReason}</p>}
        {history.length ? <ul className="lead-facts">{history.map((event, index) => (
          <li key={`${event.at}-${index}`}><small>{formatDate(event.at)} · {event.actorLabel || 'hệ thống'}</small><strong>{event.from ? `${statusLabel(event.from)} → ` : ''}{statusLabel(event.to)}{event.lostReason ? ` · ${event.lostReason}` : ''}</strong></li>
        ))}</ul> : <p className="muted">Chưa có lịch sử.</p>}
      </article>
    </>
  );
}

function CommerceList({ title, rows }: { title: string; rows: CommercialDoc[] }) {
  return (
    <div>
      <p className="eyebrow">{title}</p>
      {rows.length ? rows.map((row) => (
        <p key={row._id}><strong>{row.total} {row.currency}</strong> <span className="muted">{row.lines.map((line) => `${line.product} × ${line.quantity}`).join(', ')}</span></p>
      )) : <p className="muted">Chưa có.</p>}
    </div>
  );
}

function CommerceForm({ kind, onSubmit }: { kind: 'quote' | 'order'; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  return (
    <form className="contact-edit-form" onSubmit={onSubmit}>
      <p className="eyebrow">{kind === 'quote' ? 'Thêm báo giá' : 'Thêm đơn'}</p>
      <label><span>Sản phẩm</span><input name="product" required /></label>
      <label><span>Số lượng</span><input name="quantity" type="number" min="0.01" step="0.01" defaultValue="1" required /></label>
      <label><span>Đơn giá</span><input name="unitPrice" type="number" min="0" step="0.01" required /></label>
      <label><span>Tiền tệ</span><input name="currency" defaultValue="USD" maxLength={3} required /></label>
      <button className="outline-button" type="submit">Lưu</button>
    </form>
  );
}
