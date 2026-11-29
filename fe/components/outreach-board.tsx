'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getLeads, request, runAction, type Lead } from '../lib/api';
import { initials, outreachEntryMethodLabels } from '../lib/presentation';
import { AppShell } from './app-shell';
import { EmptyState, Pagination, SectionTitle, StatusBadge, Toast } from './ui';

export function OutreachBoard() {
  const [leads, setLeads] = useState<Lead[]>([]); const [messageEdits, setMessageEdits] = useState<Record<string, string>>({}); const [isDemo, setIsDemo] = useState(false); const [notice, setNotice] = useState(''); const [toast, setToast] = useState(''); const [demoNoticeDismissed, setDemoNoticeDismissed] = useState(false); const [busyId, setBusyId] = useState<string | null>(null); const [targetId, setTargetId] = useState<string | null>(null); const [sentToday, setSentToday] = useState(0); const scrolledTargetId = useRef<string | null>(null);
  const [page, setPage] = useState(1); const [sentFilter, setSentFilter] = useState<'all' | 'sent' | 'unsent'>('all'); const [prioritySort, setPrioritySort] = useState(false); const pageSize = 30;
  const load = useCallback(async () => { const [data, sendCount] = await Promise.all([getLeads(), request<{ sentToday: number }>('/outreach/daily-send-count').catch(() => ({ sentToday: 0 }))]); setLeads(data.data); setMessageEdits(Object.fromEntries(data.data.map((lead) => [lead._id, lead.messageDraft ?? '']))); setIsDemo(data.isDemo); setSentToday(sendCount.sentToday); }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { setTargetId(new URLSearchParams(window.location.search).get('leadId')); }, []);
  const displayQueue = useMemo(() => leads.filter((lead) => {
    if (['qualified', 'drafted', 'approved'].includes(lead.status)) return true;
    return ['contacted', 'replied', 'interested', 'converted'].includes(lead.status) && Boolean(lead.messageDraft?.trim());
  }).sort((a, b) => (b.score ?? 0) - (a.score ?? 0)), [leads]);
  const filteredQueue = useMemo(() => displayQueue.filter((lead) => sentFilter === 'all' || (sentFilter === 'sent' ? lead.status === 'contacted' : lead.status !== 'contacted')), [displayQueue, sentFilter]);
  const sortedQueue = useMemo(() => {
    const getInfoCompleteness = (lead: Lead) => {
      const fields = [lead.country, lead.city, lead.type, lead.phone, lead.whatsapp, lead.instagramUrl, lead.website, lead.address, lead.googleMapsUrl, lead.outreachAngle, lead.messageDraft];
      return fields.filter((value) => Boolean(value?.toString().trim())).length / fields.length * 100;
    };
    return [...filteredQueue].sort((a, b) => {
      if (prioritySort) {
        const aPotential = (Math.max(0, Math.min(100, a.score ?? 0)) * 0.7) + (getInfoCompleteness(a) * 0.3);
        const bPotential = (Math.max(0, Math.min(100, b.score ?? 0)) * 0.7) + (getInfoCompleteness(b) * 0.3);
        if (bPotential !== aPotential) return bPotential - aPotential;
        const scoreDifference = (b.score ?? 0) - (a.score ?? 0);
        if (scoreDifference) return scoreDifference;
        return getInfoCompleteness(b) - getInfoCompleteness(a);
      }
      return (b.score ?? 0) - (a.score ?? 0);
    });
  }, [filteredQueue, prioritySort]);
  const pageCount = Math.max(1, Math.ceil(sortedQueue.length / pageSize)); const currentPage = Math.min(page, pageCount); const pageQueue = sortedQueue.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  useEffect(() => {
    if (!targetId) return;
    const targetIndex = sortedQueue.findIndex((lead) => lead._id === targetId);
    const target = sortedQueue[targetIndex];
    if (targetIndex >= 0 && target?.messageDraft?.trim()) setPage(Math.floor(targetIndex / pageSize) + 1);
  }, [targetId, sortedQueue, pageSize]);
  useEffect(() => {
    if (!targetId || scrolledTargetId.current === targetId) return;
    const lead = leads.find((item) => item._id === targetId);
    if (!lead?.messageDraft?.trim()) return;
    const target = document.getElementById(`outreach-lead-${targetId}`);
    if (!target) return;
    scrolledTargetId.current = targetId;
    target.scrollIntoView({ behavior: 'smooth', block: 'center' });
    target.classList.add('queue-card-target');
    const timeout = window.setTimeout(() => target.classList.remove('queue-card-target'), 2600);
    return () => window.clearTimeout(timeout);
  }, [targetId, currentPage, pageQueue, leads]);
  useEffect(() => {
    const target = leads.find((lead) => lead._id === targetId);
    if (target && ['contacted', 'replied', 'interested', 'converted'].includes(target.status) && !target.messageDraft?.trim()) {
      setToast('Khách hàng được nhắn tin không qua phần mềm');
      const timeout = window.setTimeout(() => setToast(''), 4500);
      return () => window.clearTimeout(timeout);
    }
  }, [targetId, leads]);
  async function action(id: string, label: string, path: string, method = 'POST', body?: unknown) { setBusyId(id); try { await runAction(path, method, body); setNotice(label); await load(); } catch (error) { setNotice(error instanceof Error && error.message.includes('50') ? 'Đã đạt giới hạn 50 tin nhắn được ghi nhận trong hôm nay.' : 'Không thể thực hiện thao tác. Hãy kiểm tra API NestJS.'); } finally { setBusyId(null); } }
  async function saveMessage(lead: Lead, messageDraft: string) { setBusyId(lead._id); try { await runAction(`/outreach/${lead._id}/message-draft`, 'PATCH', { messageDraft }); setNotice(messageDraft.trim() ? 'Đã lưu nội dung tin nhắn.' : 'Đã xóa nội dung tin nhắn.'); await load(); } catch { setNotice('Không thể lưu tin nhắn. Hãy kiểm tra API NestJS.'); } finally { setBusyId(null); } }
  function prioritizeLeads() { setPrioritySort(true); setPage(1); setNotice('Đã ưu tiên lead theo điểm AI (70%) và độ đầy đủ thông tin (30%).'); }
  return <AppShell eyebrow="Sales outreach" title="Hàng đợi liên hệ">
    <div className="page-content">
      <Toast message={notice || toast || (isDemo && !demoNoticeDismissed ? 'Đang hiển thị dữ liệu mẫu. Kết nối API để thao tác với lead thật.' : '')} onClose={() => { setNotice(''); setToast(''); setDemoNoticeDismissed(true); }} />
      <section className="outreach-hero"><div><p className="eyebrow">OUTREACH HÔM NAY</p><h2>{sortedQueue.length} lead trong danh sách</h2><p>Sắp xếp ưu tiên theo điểm AI và mức độ đầy đủ thông tin. Đã ghi nhận gửi hôm nay: {sentToday}/50 tin nhắn.</p></div><button className="primary-button" onClick={prioritizeLeads}>↗ Ưu tiên lead tiềm năng</button></section>
      <section className="outreach-stats"><div><strong>{leads.filter((lead) => lead.status === 'approved').length}</strong><span>Chờ gửi</span></div><div><strong>{leads.filter((lead) => lead.status === 'contacted').length}</strong><span>Đã gửi</span></div><div><strong>{leads.filter((lead) => lead.status === 'replied').length}</strong><span>Đã phản hồi</span></div><div><strong>{leads.filter((lead) => lead.status === 'interested').length}</strong><span>Đang quan tâm</span></div></section>
      <section className="outreach-layout"><div className="panel queue-panel"><SectionTitle title="Danh sách cần tiếp cận" hint="Ưu tiên kết hợp điểm AI và độ đầy đủ dữ liệu" action={<select aria-label="Lọc theo trạng thái gửi tin" value={sentFilter} onChange={(event) => { setSentFilter(event.target.value as 'all' | 'sent' | 'unsent'); setPage(1); }}><option value="all">Tất cả trạng thái gửi</option><option value="unsent">Chưa gửi tin</option><option value="sent">Đã gửi tin</option></select>} />
        {sortedQueue.length ? <div className="queue-list">{pageQueue.map((lead, index) => { const message = messageEdits[lead._id] ?? ''; const changed = message !== (lead.messageDraft ?? ''); const locked = ['contacted', 'replied', 'interested', 'converted'].includes(lead.status); return <article className="queue-card" id={`outreach-lead-${lead._id}`} key={lead._id}><span className="queue-serial">{(currentPage - 1) * pageSize + index + 1}</span><span className="avatar lead-avatar">{initials(lead.businessName)}</span><div className="queue-body"><div className="queue-head"><div><strong>{lead.businessName}</strong><p>{lead.type || 'Hair business'} · {lead.city || lead.country || 'Chưa xác định'}</p></div><div><span className="score">{lead.score ?? 0}</span><StatusBadge status={lead.status} /><small className="muted">{lead.outreachEntryMethod === 'manual_transfer' ? outreachEntryMethodLabels.manual_transfer : outreachEntryMethodLabels.ai_scoring}</small></div></div><label className="message-label" htmlFor={`message-${lead._id}`}>Tin nhắn</label><textarea id={`message-${lead._id}`} className="message-editor" value={message} placeholder="Chưa có bản nháp. Soạn bằng AI hoặc nhập nội dung tin nhắn…" disabled={locked || busyId === lead._id} onChange={(event) => setMessageEdits((current) => ({ ...current, [lead._id]: event.target.value }))} /><div className="queue-actions">{!locked && changed && <button disabled={busyId === lead._id} className="primary-button" onClick={() => saveMessage(lead, message)}>Lưu nội dung</button>}{!locked && message.trim() && <button disabled={busyId === lead._id} className="outline-button" onClick={() => setMessageEdits((current) => ({ ...current, [lead._id]: '' }))}>Xóa text</button>}{!locked && !lead.messageDraft && !changed && <button disabled={busyId === lead._id} className="outline-button" onClick={() => action(lead._id, 'Đã tạo bản nháp AI.', `/outreach/generate-message/${lead._id}`, 'POST', { channel: 'instagram' })}>✦ Soạn bằng AI</button>}{!locked && lead.messageDraft && lead.status !== 'approved' && <button disabled={busyId === lead._id || changed} className="outline-button" onClick={() => action(lead._id, 'Đã duyệt tin nhắn.', `/outreach/${lead._id}/approve`, 'PATCH')}>✓ Duyệt</button>}{lead.status === 'approved' && <button disabled={busyId === lead._id || changed || sentToday >= 50} className="primary-button" onClick={() => action(lead._id, 'Đã đánh dấu gửi.', `/outreach/${lead._id}/mark-sent`, 'PATCH')}>Đánh dấu đã gửi</button>}</div></div></article>; })}</div> : <EmptyState title="Không có khách hàng phù hợp" body="Thử đổi bộ lọc trạng thái gửi tin." />}
        {sortedQueue.length > 0 && <Pagination page={currentPage} pageSize={pageSize} total={sortedQueue.length} onPageChange={setPage} />}
      </div><aside className="panel outreach-note"><p className="insight-label">QUY TẮC GỬI TIN</p><h3>Giữ outreach tự nhiên và có kiểm soát.</h3><ul><li>Sắp xếp theo điểm AI và độ đầy đủ thông tin</li><li>Duyệt nội dung trước khi gửi</li><li>Lead đã gửi được khóa chỉnh sửa</li><li>Tin nhắn cần gửi thủ công qua kênh liên hệ</li></ul><p className="muted">Để gửi tự động, cần kết nối WhatsApp Business API hoặc quyền Instagram Messaging hợp lệ.</p></aside></section>
    </div>
  </AppShell>;
}
