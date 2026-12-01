'use client';

import { useCallback, useEffect, useState } from 'react';
import { getAssets, getContent, runAction, type ContentItem, type StoredAsset } from '../lib/api';
import { formatDate } from '../lib/presentation';
import { AppShell } from './app-shell';
import { EmptyState, Pagination, SectionTitle, StatusBadge, Toast } from './ui';

export function ContentHub() {
  const [posts, setPosts] = useState<ContentItem[]>([]); const [reels, setReels] = useState<ContentItem[]>([]); const [isDemo, setIsDemo] = useState(false); const [notice, setNotice] = useState(''); const [demoNoticeDismissed, setDemoNoticeDismissed] = useState(false); const [busy, setBusy] = useState<string | null>(null);
  const [periodMode, setPeriodMode] = useState<'day' | 'month'>('day');
  const [selectedDate, setSelectedDate] = useState(() => getLocalDateValue());
  const [selectedMonth, setSelectedMonth] = useState(() => getLocalMonthValue());
  const [periodPickerOpen, setPeriodPickerOpen] = useState(false);
  const [calendarMonth, setCalendarMonth] = useState(() => getLocalMonthValue());
  const [calendarYear, setCalendarYear] = useState(() => Number(getLocalDateValue().slice(0, 4)));
  const [libraryAssets, setLibraryAssets] = useState<StoredAsset[]>([]);
  const [postImageUrl, setPostImageUrl] = useState('');
  const [postVideoUrl, setPostVideoUrl] = useState('');
  const [postMediaType, setPostMediaType] = useState<'image' | 'video'>('image');
  const [reelVideoUrl, setReelVideoUrl] = useState('');
  const [pickerType, setPickerType] = useState<'image' | 'video' | null>(null);
  const [pickerTarget, setPickerTarget] = useState<'post' | 'reel' | null>(null);
  const [pendingAssetUrl, setPendingAssetUrl] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<{ item: ContentItem; type: 'post' | 'reel' } | null>(null);
  const [deleteError, setDeleteError] = useState('');
  const [previewTarget, setPreviewTarget] = useState<{ src: string; kind: 'image' | 'video'; title: string } | null>(null);
  const load = useCallback(async () => {
    const result = await getContent({ mode: periodMode, date: selectedDate, month: selectedMonth }); setPosts(result.data.posts); setReels(result.data.reels); setIsDemo(result.isDemo);
    try { const library = await getAssets(); setLibraryAssets(library.assets); } catch { setLibraryAssets([]); }
  }, [periodMode, selectedDate, selectedMonth]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!pickerType) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPickerType(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pickerType]);
  useEffect(() => {
    if (!deleteTarget || busy) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDeleteTarget(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [deleteTarget, busy]);
  useEffect(() => {
    if (!previewTarget) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPreviewTarget(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [previewTarget]);
  useEffect(() => {
    if (!periodPickerOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPeriodPickerOpen(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [periodPickerOpen]);
  async function action(id: string, label: string, path: string, method = 'POST', body?: unknown) { setBusy(id); try { await runAction(path, method, body); setNotice(label); await load(); } catch { setNotice('Không thể thực hiện thao tác. Hãy kiểm tra API NestJS.'); } finally { setBusy(null); } }
  async function deleteDraft() {
    if (!deleteTarget) return;
    const { item, type } = deleteTarget;
    setBusy(item._id);
    try {
      await runAction(`/${type === 'post' ? 'posts' : 'reels'}/${encodeURIComponent(item._id)}`, 'DELETE');
      setDeleteTarget(null);
      setDeleteError('');
      setNotice(`Đã xóa ${type === 'post' ? 'Post' : 'Reel'} nháp. Tài nguyên trong Khu lưu trữ vẫn được giữ.`);
      await load();
    } catch {
      setDeleteError('Không thể xóa bản nháp. Nội dung có thể đã được duyệt hoặc đã đăng.');
    } finally {
      setBusy(null);
    }
  }
  function requestDelete(item: ContentItem, type: 'post' | 'reel') {
    setDeleteError('');
    setDeleteTarget({ item, type });
  }
  const selectedPostUrl = postMediaType === 'image' ? postImageUrl : postVideoUrl;
  const selectedPostAsset = libraryAssets.find((asset) => asset.url === selectedPostUrl);
  const selectedReelAsset = libraryAssets.find((asset) => asset.url === reelVideoUrl);
  const pickerAssets = libraryAssets.filter((asset) => asset.kind === pickerType);
  function openPicker(target: 'post' | 'reel', type: 'image' | 'video') {
    setPickerTarget(target);
    setPendingAssetUrl(target === 'reel' ? reelVideoUrl : type === 'image' ? postImageUrl : postVideoUrl);
    setPickerType(type);
  }
  function confirmAssetSelection() {
    if (pickerTarget === 'post' && pickerType === 'image') setPostImageUrl(pendingAssetUrl);
    if (pickerTarget === 'post' && pickerType === 'video') setPostVideoUrl(pendingAssetUrl);
    if (pickerTarget === 'reel' && pickerType === 'video') setReelVideoUrl(pendingAssetUrl);
    setPickerType(null);
    setPickerTarget(null);
  }
  return <AppShell eyebrow="Instagram studio" title="Nội dung & Reels">
    <div className="page-content">
      <Toast message={notice || (isDemo && !demoNoticeDismissed ? 'Đang hiển thị dữ liệu mẫu. Nest API chưa phản hồi.' : '')} onClose={() => { setNotice(''); setDemoNoticeDismissed(true); }} />
      <section className="content-hero"><div><p className="eyebrow">CONTENT PIPELINE</p><h2>Tạo và duyệt nội dung.</h2><p>Chọn media rồi gửi Post hoặc Reel vào hàng chờ duyệt. Ứng dụng không tự đăng theo lịch.</p></div><a className="outline-button" href="/assets">▤ Mở Khu lưu trữ</a></section>
      <section className="content-create panel" aria-label="Tạo Post hoặc Reel">
        <div className="content-create-heading"><div><h3>Tạo nội dung</h3><p>Post và Reel đều được tạo thủ công từ Khu lưu trữ.</p></div></div>
        <div className="content-create-grid">
          <article className="content-create-card">
            <div className="content-create-card-heading"><span className="content-create-icon post">✦</span><div><h4>Tạo Post</h4><p>Ảnh hoặc video từ thư viện</p></div></div>
            <select className="content-create-media-type" aria-label="Loại media cho Post" value={postMediaType} onChange={(event) => setPostMediaType(event.target.value as 'image' | 'video')}><option value="image">Ảnh</option><option value="video">Video</option></select>
            <button className="outline-button media-picker-trigger" type="button" onClick={() => openPicker('post', postMediaType)}>{selectedPostAsset ? `▧ ${selectedPostAsset.originalName}` : `Chọn ${postMediaType === 'image' ? 'ảnh' : 'video'} từ thư viện`}</button>
            <button className="primary-button content-create-submit" disabled={busy === 'post' || !selectedPostUrl} onClick={() => action('post', 'Đã tạo Post nháp, chờ duyệt.', '/posts/generate-daily', 'POST', { product: 'bulk_hair', vibe: 'luxury', imageUrl: postMediaType === 'image' ? postImageUrl : undefined, videoUrl: postMediaType === 'video' ? postVideoUrl : undefined })}>＋ Tạo Post</button>
          </article>
          <article className="content-create-card">
            <div className="content-create-card-heading"><span className="content-create-icon reel">▶</span><div><h4>Tạo Reel</h4><p>Video từ Khu lưu trữ</p></div></div>
            <button className="outline-button media-picker-trigger" type="button" onClick={() => openPicker('reel', 'video')}>{selectedReelAsset ? `▶ ${selectedReelAsset.originalName}` : 'Chọn video từ thư viện'}</button>
            <button className="primary-button content-create-submit" disabled={busy === 'reel' || !reelVideoUrl} onClick={() => action('reel', 'Đã tạo Reel nháp, chờ duyệt.', '/reels/generate-daily', 'POST', { product: 'bulk_hair', vibe: 'luxury', inputVideoUrl: reelVideoUrl })}>◒ Tạo Reel</button>
          </article>
        </div>
      </section>
      <section className="content-period panel" aria-label="Lọc nội dung theo thời gian">
        <label htmlFor="content-period-mode">Xem nội dung theo</label>
        <select id="content-period-mode" value={periodMode} onChange={(event) => setPeriodMode(event.target.value as 'day' | 'month')}>
          <option value="day">Ngày</option>
          <option value="month">Tháng</option>
        </select>
        <button className="period-picker-trigger" type="button" aria-haspopup="dialog" onClick={() => {
          setCalendarMonth(periodMode === 'day' ? selectedDate.slice(0, 7) : selectedMonth);
          setCalendarYear(Number((periodMode === 'day' ? selectedDate : selectedMonth).slice(0, 4)));
          setPeriodPickerOpen(true);
        }}><span aria-hidden="true">▦</span>{periodMode === 'day' ? formatSelectedDate(selectedDate) : formatSelectedMonth(selectedMonth)}</button>
        <span>{periodMode === 'day' ? 'Hiển thị nội dung được tạo trong ngày đã chọn.' : 'Hiển thị nội dung được tạo trong tháng đã chọn.'}</span>
      </section>
      <section className="content-grid"><ContentColumn title="Instagram Post" hint="Caption và trạng thái" items={posts} type="post" busy={busy} action={action} onDelete={requestDelete} onPreview={(src, kind, title) => setPreviewTarget({ src, kind, title })} /><ContentColumn title="Reels" hint="Video, nhạc và caption" items={reels} type="reel" busy={busy} action={action} onDelete={requestDelete} onPreview={(src, kind, title) => setPreviewTarget({ src, kind, title })} /></section>
    </div>
    {periodPickerOpen && <PeriodPicker
      mode={periodMode}
      selectedDate={selectedDate}
      selectedMonth={selectedMonth}
      calendarMonth={calendarMonth}
      calendarYear={calendarYear}
      onCalendarMonthChange={setCalendarMonth}
      onCalendarYearChange={setCalendarYear}
      onClose={() => setPeriodPickerOpen(false)}
      onSelectDate={(date) => { setSelectedDate(date); setPeriodPickerOpen(false); }}
      onSelectMonth={(month) => { setSelectedMonth(month); setPeriodPickerOpen(false); }}
    />}
    {pickerType && <div className="media-library-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPickerType(null); }}>
      <section className="media-library-modal" role="dialog" aria-modal="true" aria-labelledby="media-library-title">
        <header className="media-library-header">
          <div><p className="eyebrow">KHU LƯU TRỮ</p><h2 id="media-library-title">Chọn {pickerType === 'image' ? 'ảnh' : 'video'}</h2><p>Chạm vào một tài nguyên để chọn.</p></div>
          <button className="media-library-close" type="button" aria-label="Đóng thư viện" onClick={() => setPickerType(null)}>×</button>
        </header>
        {pickerAssets.length ? <div className="media-library-grid">{pickerAssets.map((asset) => <button className={`media-library-item ${pendingAssetUrl === asset.url ? 'selected' : ''}`} type="button" key={asset.url} aria-pressed={pendingAssetUrl === asset.url} onClick={() => setPendingAssetUrl(asset.url)}>
          <span className="media-library-thumbnail">{asset.kind === 'image' ? <img src={asset.url} alt={asset.originalName} /> : <video src={asset.url} muted preload="metadata" />}{pendingAssetUrl === asset.url && <span className="media-selected-check">✓</span>}{asset.isUsed && <span className="asset-used-flag">Đã dùng</span>}</span>
          <strong title={asset.originalName}>{asset.originalName}</strong><small>{asset.folder}</small>
        </button>)}</div> : <div className="media-library-empty"><EmptyState title={`Chưa có ${pickerType === 'image' ? 'ảnh' : 'video'}`} body="Tải tài nguyên lên Khu lưu trữ rồi quay lại để chọn." /><a className="outline-button" href="/assets">Mở Khu lưu trữ</a></div>}
        <footer className="media-library-footer"><span>{pendingAssetUrl ? 'Đã chọn 1 tài nguyên' : 'Chưa chọn tài nguyên'}{pickerAssets.find((asset) => asset.url === pendingAssetUrl)?.isUsed ? ' · Đã dùng trong nội dung' : ''}</span><button className="outline-button" type="button" onClick={() => setPickerType(null)}>Hủy</button><button className="primary-button" type="button" disabled={!pendingAssetUrl} onClick={confirmAssetSelection}>Dùng tài nguyên</button></footer>
      </section>
    </div>}
    {deleteTarget && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) setDeleteTarget(null); }}>
      <section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-content-title" aria-describedby="delete-content-description">
        <span className="confirm-modal-icon" aria-hidden="true">!</span>
        <h2 id="delete-content-title">Xóa bản nháp?</h2>
        <p className="confirm-modal-file">{deleteTarget.type === 'post' ? 'Instagram Post' : 'Reel'} · {deleteTarget.item.product.replaceAll('_', ' ')}</p>
        <p id="delete-content-description">Bản nháp sẽ bị xóa khỏi danh sách nội dung. Ảnh/video trong Khu lưu trữ không bị xóa.</p>
        {deleteError && <p className="content-delete-error" role="alert">{deleteError}</p>}
        <div className="confirm-modal-actions">
          <button className="outline-button" type="button" disabled={Boolean(busy)} onClick={() => setDeleteTarget(null)}>Hủy</button>
          <button className="confirm-delete-button" type="button" disabled={Boolean(busy)} onClick={() => void deleteDraft()}>{busy ? 'Đang xóa…' : 'Xóa bản nháp'}</button>
        </div>
      </section>
    </div>}
    {previewTarget && <div className="media-preview-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreviewTarget(null); }}>
      <section className="media-preview-modal" role="dialog" aria-modal="true" aria-labelledby="content-preview-title">
        <header className="media-preview-header"><div><p className="eyebrow">XEM TRƯỚC NỘI DUNG</p><h2 id="content-preview-title">{previewTarget.title}</h2></div><button className="media-library-close" type="button" aria-label="Đóng xem trước" onClick={() => setPreviewTarget(null)}>×</button></header>
        <div className="media-preview-stage">{previewTarget.kind === 'image' ? <img src={previewTarget.src} alt={previewTarget.title} /> : <video src={previewTarget.src} controls playsInline />}</div>
      </section>
    </div>}
  </AppShell>;
}

function getLocalDateValue() {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: process.env.NEXT_PUBLIC_APP_TIMEZONE ?? 'Asia/Ho_Chi_Minh',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function getLocalMonthValue() {
  return getLocalDateValue().slice(0, 7);
}

function formatSelectedDate(value: string) {
  const [year, month, day] = value.split('-');
  return `${day}/${month}/${year}`;
}

function formatSelectedMonth(value: string) {
  const [year, month] = value.split('-');
  return `${month}/${year}`;
}

function PeriodPicker({ mode, selectedDate, selectedMonth, calendarMonth, calendarYear, onCalendarMonthChange, onCalendarYearChange, onClose, onSelectDate, onSelectMonth }: {
  mode: 'day' | 'month';
  selectedDate: string;
  selectedMonth: string;
  calendarMonth: string;
  calendarYear: number;
  onCalendarMonthChange: (month: string) => void;
  onCalendarYearChange: (year: number) => void;
  onClose: () => void;
  onSelectDate: (date: string) => void;
  onSelectMonth: (month: string) => void;
}) {
  const monthNames = Array.from({ length: 12 }, (_, index) => new Intl.DateTimeFormat('vi-VN', { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, index, 1))));
  const [viewYear, viewMonth] = calendarMonth.split('-').map(Number);
  const firstWeekday = (new Date(Date.UTC(viewYear, viewMonth - 1, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(viewYear, viewMonth, 0)).getUTCDate();
  const today = getLocalDateValue();
  const monthLabel = new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(viewYear, viewMonth - 1, 1)));
  const shiftCalendarMonth = (delta: number) => {
    const next = new Date(Date.UTC(viewYear, viewMonth - 1 + delta, 1));
    onCalendarMonthChange(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`);
    onCalendarYearChange(next.getUTCFullYear());
  };

  return <div className="period-picker-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="period-picker-modal" role="dialog" aria-modal="true" aria-labelledby="period-picker-title">
      <header className="period-picker-header">
        <div><p className="eyebrow">LỌC NỘI DUNG</p><h2 id="period-picker-title">{mode === 'day' ? 'Chọn ngày' : 'Chọn tháng'}</h2></div>
        <button className="media-library-close" type="button" aria-label="Đóng" onClick={onClose}>×</button>
      </header>
      <div className="period-picker-calendar">
        <div className="period-picker-navigation">
          <button type="button" aria-label={mode === 'day' ? 'Tháng trước' : 'Năm trước'} onClick={() => mode === 'day' ? shiftCalendarMonth(-1) : onCalendarYearChange(calendarYear - 1)}>‹</button>
          <strong>{mode === 'day' ? monthLabel : calendarYear}</strong>
          <button type="button" aria-label={mode === 'day' ? 'Tháng sau' : 'Năm sau'} onClick={() => mode === 'day' ? shiftCalendarMonth(1) : onCalendarYearChange(calendarYear + 1)}>›</button>
        </div>
        {mode === 'day' ? <>
          <div className="period-picker-weekdays">{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((day) => <span key={day}>{day}</span>)}</div>
          <div className="period-picker-days">
            {Array.from({ length: firstWeekday }, (_, index) => <span className="period-picker-blank" key={`blank-${index}`} />)}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const date = `${viewYear}-${String(viewMonth).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`;
              return <button className={`${date === selectedDate ? 'selected' : ''} ${date === today ? 'today' : ''}`} type="button" key={date} aria-pressed={date === selectedDate} onClick={() => onSelectDate(date)}>{index + 1}</button>;
            })}
          </div>
        </> : <div className="period-picker-months">
          {monthNames.map((month, index) => {
            const value = `${calendarYear}-${String(index + 1).padStart(2, '0')}`;
            return <button className={value === selectedMonth ? 'selected' : ''} type="button" key={value} aria-pressed={value === selectedMonth} onClick={() => onSelectMonth(value)}>{month}</button>;
          })}
        </div>}
      </div>
      <footer className="period-picker-footer">
        <span>{mode === 'day' ? `Đang chọn: ${formatSelectedDate(selectedDate)}` : `Đang chọn: ${formatSelectedMonth(selectedMonth)}`}</span>
        <button className="outline-button" type="button" onClick={onClose}>Đóng</button>
      </footer>
    </section>
  </div>;
}

function ContentColumn({ title, hint, items, type, busy, action, onDelete, onPreview }: {
  title: string;
  hint?: string;
  items: ContentItem[];
  type: 'post' | 'reel';
  busy: string | null;
  action: (id: string, label: string, path: string, method?: string, body?: unknown) => Promise<void>;
  onDelete: (item: ContentItem, type: 'post' | 'reel') => void;
  onPreview: (src: string, kind: 'image' | 'video', title: string) => void;
}) {
  const [page, setPage] = useState(1);
  const pageSize = 30;
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageItems = items.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const deletableStatuses = type === 'post'
    ? ['draft', 'pending_review', 'failed']
    : ['draft', 'pending_review', 'rendered', 'failed'];

  return <section className="panel content-column">
    <SectionTitle title={title} hint={hint} />
    {items.length ? <>
      <div className="content-list">
        {pageItems.map((item, index) => <article className="content-card" key={item._id}>
          <div className={`media-placeholder ${type}`}>
            {((type === 'post' && item.videoUrl) || (type === 'reel' && (item.outputVideoUrl || item.inputVideoUrl)))
              ? <button className="content-preview-trigger" type="button" aria-label={`Xem trước video ${item.product.replaceAll('_', ' ')}`} onClick={() => onPreview((type === 'post' ? item.videoUrl : item.outputVideoUrl || item.inputVideoUrl)!, 'video', `${type === 'post' ? 'Instagram Post' : 'Reel'} · ${item.product.replaceAll('_', ' ')}`)}><video src={type === 'post' ? item.videoUrl : item.outputVideoUrl || item.inputVideoUrl} muted preload="metadata" /><span>▶ Xem video</span></button>
              : type === 'post' && item.imageUrl
                ? <button className="content-preview-trigger" type="button" aria-label={`Xem trước ảnh ${item.product.replaceAll('_', ' ')}`} onClick={() => onPreview(item.imageUrl!, 'image', `Instagram Post · ${item.product.replaceAll('_', ' ')}`)}><img src={item.imageUrl} alt="Ảnh post" /><span>⌕ Xem ảnh</span></button>
                : <><span>{type === 'post' ? '✦' : '▶'}</span><small>#{(currentPage - 1) * pageSize + index + 1} · {item.product.replaceAll('_', ' ')}</small></>}
          </div>
          <div className="content-card-body">
            <div className="content-card-head"><div className="content-status-group"><StatusBadge status={item.status} />{type === 'post' && item.createdByAutomation && <span className="auto-post-badge">⚡ Tự động</span>}</div><span>{formatDate(item.scheduledAt)}</span></div>
            <p>{item.caption || 'Chưa có caption.'}</p>
            {item.errorMessage && <small className="error-text">{item.errorMessage}</small>}
            <div className="queue-actions">
              {item.status === 'pending_review' && <button className="outline-button" disabled={busy === item._id} onClick={() => action(item._id, 'Đã duyệt nội dung.', `/${type === 'post' ? 'posts' : 'reels'}/${item._id}/approve`, 'PATCH')}>✓ Duyệt</button>}
              {item.status === 'approved' && <small className="scheduled-note">Đã duyệt</small>}
              {item.status === 'failed' && <button className="primary-button" disabled={busy === item._id} onClick={() => action(item._id, 'Đã đưa lại vào trạng thái đã duyệt.', `/${type === 'post' ? 'posts' : 'reels'}/${encodeURIComponent(item._id)}/retry`, 'PATCH')}>↻ Đăng lại</button>}
              {deletableStatuses.includes(item.status) && <button className="asset-delete-button" type="button" disabled={busy === item._id} onClick={() => onDelete(item, type)}>Xóa nháp</button>}
            </div>
          </div>
        </article>)}
      </div>
      <Pagination page={currentPage} pageSize={pageSize} total={items.length} onPageChange={setPage} />
    </> : <EmptyState title={`Chưa có ${title}`} body="Tạo nội dung mới để bắt đầu quy trình duyệt." />}
  </section>;
}
