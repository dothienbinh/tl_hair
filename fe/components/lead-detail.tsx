'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { getLead, updateLeadContact, type Lead } from '../lib/api';
import { LeadOperations } from './lead-operations';
import { formatDate as formatDateTime } from '../lib/presentation';
import { useSession } from './auth-gate';
import { AppShell } from './app-shell';
import { EmptyState, StatusBadge, Toast } from './ui';

function withProtocol(value?: string) {
  if (!value) return undefined;
  return /^https?:\/\//i.test(value) ? value : `https://${value}`;
}

function digits(value: string) {
  return value.replace(/\D/g, '');
}

function phoneLinks(lead: Lead): { tel?: string; whatsapp?: string } {
  if (!lead.phone) return {};
  const callingCode = digits(lead.callingCode ?? '');
  const phoneNumber = digits(lead.phone);
  const fullNumber = callingCode && phoneNumber.startsWith(callingCode) ? phoneNumber : `${callingCode}${phoneNumber.replace(/^0+/, '')}`;
  const international = lead.phone.trim().startsWith('+')
    ? `+${phoneNumber}`
    : `+${fullNumber}`;
  return {
    tel: `tel:${international}`,
    whatsapp: `https://wa.me/${digits(international)}`,
  };
}

function formatDate(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : new Intl.DateTimeFormat('vi-VN', { dateStyle: 'medium' }).format(date);
}

export function LeadDetail({ id }: { id: string }) {
  const session = useSession();
  const canEnrich = session?.role === 'admin' || session?.role === 'lead_finder';
  const [lead, setLead] = useState<Lead | null>(null);
  const [isDemo, setIsDemo] = useState(false);
  const [error, setError] = useState('');
  const [editingContact, setEditingContact] = useState(false);
  const [phoneInput, setPhoneInput] = useState('');
  const [instagramInput, setInstagramInput] = useState('');
  const [savingContact, setSavingContact] = useState(false);
  const [contactMessage, setContactMessage] = useState('');

  useEffect(() => {
    let active = true;
    void getLead(id).then((result) => {
      if (!active) return;
      setLead(result.data);
      setIsDemo(result.isDemo);
    }).catch(() => {
      if (active) setError('Không tìm thấy thông tin khách hàng.');
    });
    return () => { active = false; };
  }, [id]);

  if (!lead) return <AppShell eyebrow="Hồ sơ khách hàng" title="Chi tiết khách hàng"><div className="page-content">{error ? <EmptyState title={error} body="Quay lại danh sách khách hàng để chọn lead khác." /> : <div className="panel lead-detail-loading">Đang tải hồ sơ khách hàng…</div>}</div></AppShell>;

  const location = [lead.street, lead.address, lead.city, lead.country].filter(Boolean).join(', ');
  const mapQuery = encodeURIComponent(location || lead.businessName);
  const mapHref = lead.googleMapsUrl || `https://www.google.com/maps/search/?api=1&query=${mapQuery}`;
  const website = withProtocol(lead.website);
  const instagramValue = lead.instagramUrl?.trim();
  const instagram = instagramValue
    ? withProtocol(/^https?:\/\//i.test(instagramValue) || instagramValue.includes('instagram.com') ? instagramValue : `instagram.com/${instagramValue.replace(/^@/, '')}`)
    : undefined;
  const links = phoneLinks(lead);
  const whatsappHref = lead.whatsapp
    ? (/^(https?:\/\/|wa\.me\/)/i.test(lead.whatsapp) ? withProtocol(lead.whatsapp) : `https://wa.me/${digits(`${lead.callingCode ?? ''}${lead.whatsapp}`)}`)
    : links.whatsapp;

  function startEditingContact() {
    if (!lead) return;
    setPhoneInput(lead.phone ?? '');
    setInstagramInput(lead.instagramUrl ?? '');
    setContactMessage('');
    setEditingContact(true);
  }

  async function saveContact(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!lead) return;
    setSavingContact(true);
    setContactMessage('');
    try {
      const updated = await updateLeadContact(lead._id, { phone: phoneInput, instagramUrl: instagramInput });
      setLead(updated);
      setEditingContact(false);
      setContactMessage('Đã cập nhật thông tin liên hệ.');
    } catch {
      setContactMessage('Không thể lưu thông tin. Hãy kiểm tra kết nối API rồi thử lại.');
    } finally {
      setSavingContact(false);
    }
  }

  return <AppShell eyebrow="Hồ sơ khách hàng" title={lead.businessName}>
    <div className="page-content lead-detail-page">
      {isDemo && <Toast message="Đang hiển thị dữ liệu mẫu. Nest API chưa phản hồi." variant="yellow" />}
      <section className="lead-profile-hero">
        <div className="lead-profile-heading">
          {lead.imageUrl ? <img className="lead-profile-image" src={lead.imageUrl} alt={`Ảnh ${lead.businessName}`} /> : <span className="lead-profile-image lead-profile-fallback">{lead.businessName.slice(0, 1).toUpperCase()}</span>}
          <div><p className="eyebrow">{lead.type || 'Doanh nghiệp làm tóc'}</p><h2>{lead.businessName}</h2><p>{[lead.city, lead.country].filter(Boolean).join(', ') || 'Chưa có địa chỉ'}</p></div>
        </div>
        <div className="lead-profile-status"><StatusBadge status={lead.status} /><span className="score">{lead.score ?? 0}</span><small>Điểm AI</small></div>
      </section>

      <section className="lead-detail-grid">
        <article className="panel lead-detail-card">
          <SectionHeading title="Thông tin khách hàng" />
          <div className="lead-facts">
            <Fact label="Tên doanh nghiệp" value={lead.businessName} />
            <Fact label="Loại hình" value={lead.type} />
            {lead.customerType && <Fact label="Nhóm khách" value={customerTypeLabel(lead.customerType)} />}
            {lead.domain && <Fact label="Domain" value={lead.domain} />}
            {lead.chainDomain && <Fact label="Chuỗi" value={lead.chainDomain} />}
            {!!lead.relatedLeadIds?.length && <Fact label="Cơ sở liên quan" value={String(lead.relatedLeadIds.length)} />}
            <Fact label="Địa chỉ đường" value={lead.street} />
            <Fact label="Địa chỉ" value={lead.address} />
            <Fact label="Thành phố" value={lead.city} />
            <Fact label="Quốc gia" value={lead.countryCode && lead.countryCode !== lead.country ? `${lead.country || '—'} (${lead.countryCode})` : lead.country || lead.countryCode} />
            <Fact label="Nguồn dữ liệu" value={lead.source === 'apify_google_maps' ? 'Google Maps · Apify' : lead.source || 'Nhập thủ công'} />
            <Fact label="Người phụ trách" value={lead.assignedToLabel} />
            <Fact label="Follow-up" value={lead.nextFollowUpAt ? formatDateTime(lead.nextFollowUpAt) : undefined} />
            <Fact label="Ngày thêm" value={formatDate(lead.createdAt)} />
            {lead.placeId && <Fact label="Place ID" value={lead.placeId} />}
            {!!lead.categories?.length && <Fact label="Danh mục" value={lead.categories.join(', ')} />}
            {lead.searchString && <Fact label="Từ khóa tìm" value={lead.searchString} />}
            {lead.scrapedAt && <Fact label="Ngày cào" value={formatDate(lead.scrapedAt)} />}
            {!!lead.openingHours?.length && <Fact label="Giờ mở cửa" value={lead.openingHours.map((row) => `${row.day}: ${row.hours}`).join(' · ')} />}
          </div>
        </article>

        <article className="panel lead-detail-card">
          <div className="lead-detail-title">
            <SectionHeading title="Thông tin liên hệ" />
            {canEnrich && !editingContact && <button className="outline-button" type="button" onClick={startEditingContact}>Chỉnh sửa</button>}
          </div>
          {editingContact ? <form className="contact-edit-form" onSubmit={saveContact}>
            <label><span>Số điện thoại</span><input type="tel" value={phoneInput} onChange={(event) => setPhoneInput(event.target.value)} placeholder="Ví dụ: +84 912 345 678" /></label>
            <label><span>Instagram</span><input type="text" value={instagramInput} onChange={(event) => setInstagramInput(event.target.value)} placeholder="Tên tài khoản hoặc instagram.com/..." /></label>
            <div className="contact-edit-actions"><button className="primary-button" type="submit" disabled={savingContact}>{savingContact ? 'Đang lưu…' : 'Lưu thông tin'}</button><button className="outline-button" type="button" disabled={savingContact} onClick={() => setEditingContact(false)}>Hủy</button></div>
          </form> : <div className="lead-contact-list">
            {lead.phone ? <a href={links.tel}><span className="contact-icon">☎</span><span><small>Số điện thoại</small><strong>{lead.callingCode && !lead.phone.trim().startsWith('+') ? `+${digits(lead.callingCode)} ` : ''}{lead.phone}</strong></span></a> : <ContactMissing label="Số điện thoại" />}
            {whatsappHref ? <a href={whatsappHref} target="_blank" rel="noreferrer"><span className="contact-icon">◉</span><span><small>WhatsApp</small><strong>{lead.whatsapp || 'Mở chat bằng số điện thoại'}</strong></span></a> : <ContactMissing label="WhatsApp" />}
            {instagram ? <a href={instagram} target="_blank" rel="noreferrer"><span className="contact-icon">◎</span><span><small>Instagram</small><strong>{lead.instagramUrl}</strong></span></a> : <ContactMissing label="Instagram" />}
            {website ? <a href={website} target="_blank" rel="noreferrer"><span className="contact-icon">↗</span><span><small>Website</small><strong>{lead.website}</strong></span></a> : <ContactMissing label="Website" />}
          </div>}
          {contactMessage && <p className="contact-edit-message" role="status">{contactMessage}</p>}
        </article>

        <article className="panel lead-detail-card lead-map-card">
          <div className="lead-detail-title"><SectionHeading title="Vị trí trên bản đồ" /><a className="outline-button" href={mapHref} target="_blank" rel="noreferrer">Mở Google Maps ↗</a></div>
          <iframe title={`Bản đồ vị trí ${lead.businessName}`} src={`https://maps.google.com/maps?q=${mapQuery}&output=embed`} loading="lazy" referrerPolicy="no-referrer-when-downgrade" />
          <p>{location || 'Chưa có địa chỉ cụ thể; bản đồ đang tìm theo tên doanh nghiệp.'}</p>
        </article>

        <article className="panel lead-detail-card lead-website-card">
          <SectionHeading title="Website của khách" />
          {website ? <><div className="website-preview"><span>↗</span><div><strong>{lead.website}</strong><p>Mở website doanh nghiệp trong tab mới.</p></div></div><a className="primary-button" href={website} target="_blank" rel="noreferrer">Truy cập website</a></> : <p className="muted">File dữ liệu chưa có website cho khách hàng này.</p>}
        </article>

        <LeadOperations lead={lead} onLead={setLead} />
        {(lead.outreachAngle || lead.note || lead.messageDraft) && <article className="panel lead-detail-card lead-ai-card">
          <SectionHeading title="Thông tin chăm sóc" />
          {lead.outreachAngle && <Fact label="Hướng tiếp cận AI" value={lead.outreachAngle} />}
          {lead.note && <Fact label="Ghi chú" value={lead.note} />}
          {lead.messageDraft && <div className="lead-message-detail"><small>Bản nháp tin nhắn</small><p>{lead.messageDraft}</p></div>}
        </article>}
      </section>
    </div>
  </AppShell>;
}

function customerTypeLabel(value: string) {
  const labels: Record<string, string> = {
    vendor: 'Nhà cung cấp',
    beauty_supply: 'Beauty supply',
    salon: 'Salon',
    other: 'Khác',
  };
  return labels[value] ?? value;
}

function SectionHeading({ title }: { title: string }) {
  return <div className="section-title"><div><h2>{title}</h2></div></div>;
}

function Fact({ label, value }: { label: string; value?: string }) {
  return <div className="lead-fact"><small>{label}</small><strong>{value || 'Chưa có dữ liệu'}</strong></div>;
}

function ContactMissing({ label }: { label: string }) {
  return <div className="lead-contact-missing"><span className="contact-icon">—</span><span><small>{label}</small><strong>Chưa có dữ liệu</strong></span></div>;
}
