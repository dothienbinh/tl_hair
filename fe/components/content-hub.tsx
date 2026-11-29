'use client';

import { useCallback, useEffect, useState } from 'react';
import { getAssets, getContent, getPostAutomationSettings, runAction, runPostAutomationNow, setPostAutomationEnabled, type ContentItem, type StoredAsset } from '../lib/api';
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
  const [postScheduleInput, setPostScheduleInput] = useState('');
  const [reelScheduleInput, setReelScheduleInput] = useState('');
  const [postAutomationEnabled, setPostAutomationEnabledState] = useState(false);
  const [postAutomationStartedAt, setPostAutomationStartedAt] = useState<string | null>(null);
  const [postAutomationSchedule, setPostAutomationSchedule] = useState('15 3 * * *');
  const [postAutomationBusy, setPostAutomationBusy] = useState(false);
  const [postAutomationRunBusy, setPostAutomationRunBusy] = useState(false);
  const [scheduleModalTarget, setScheduleModalTarget] = useState<'post' | 'reel' | null>(null);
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
    void getPostAutomationSettings().then((settings) => {
      setPostAutomationEnabledState(settings.enabled);
      setPostAutomationStartedAt(settings.startedAt);
      setPostAutomationSchedule(settings.schedule);
    }).catch(() => undefined);
  }, []);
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
  async function changePostAutomation(enabled: boolean) {
    if (postAutomationEnabled === enabled || postAutomationBusy) return;
    setPostAutomationBusy(true);
    try {
      const settings = await setPostAutomationEnabled(enabled);
      setPostAutomationEnabledState(settings.enabled);
      setPostAutomationStartedAt(settings.startedAt);
      setPostAutomationSchedule(settings.schedule);
      setNotice(enabled
        ? `Đã bật tự động. Hệ thống sẽ quét media và tạo Post lúc ${postAutomationScheduleLabel(settings.schedule)} (${process.env.NEXT_PUBLIC_APP_TIMEZONE ?? 'Asia/Ho_Chi_Minh'}).`
        : 'Đã chuyển Post sang chế độ thủ công. Post tự động đã xếp lịch vẫn được đăng theo lịch.');
      await load();
    } catch {
      setNotice('Không thể đổi chế độ Post. Hãy kiểm tra kết nối API.');
    } finally {
      setPostAutomationBusy(false);
    }
  }
  async function runAutomaticPostsNow() {
    if (!postAutomationEnabled || postAutomationRunBusy || postAutomationBusy) return;
    setPostAutomationRunBusy(true);
    try {
      const result = await runPostAutomationNow();
      setNotice(result.enabled
        ? result.created
          ? `Đã tạo và tự duyệt ${result.created} Post từ media chưa dùng.`
          : 'Không có media mới đủ điều kiện để tạo Post tự động.'
        : 'Chế độ tự động đang tắt. Hãy bật chế độ này trước.');
      await load();
    } catch {
      setNotice('Không thể chạy tạo Post tự động. Hãy kiểm tra kết nối API.');
    } finally {
      setPostAutomationRunBusy(false);
    }
  }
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
      <section className="content-hero"><div><p className="eyebrow">CONTENT PIPELINE</p><h2>Tạo, duyệt và xuất bản nội dung mỗi ngày.</h2><p>Chọn media, đặt lịch riêng rồi gửi Post hoặc Reel vào hàng chờ duyệt.</p></div><a className="outline-button" href="/assets">▤ Mở Khu lưu trữ</a></section>
      <section className="content-create panel" aria-label="Tạo Post hoặc Reel">
        <div className="content-create-heading"><div><h3>Tạo nội dung</h3><p>Chọn chế độ cho Post; Reel tiếp tục được tạo thủ công.</p></div></div>
        <div className="content-create-grid">
          <article className="content-create-card">
            <div className="content-create-card-heading"><span className="content-create-icon post">✦</span><div><h4>Tạo Post</h4><p>Chọn cách tạo Post</p></div></div>
            <div className="post-mode-switch" role="group" aria-label="Chế độ tạo Post">
              <button type="button" className={!postAutomationEnabled ? 'active' : ''} aria-pressed={!postAutomationEnabled} disabled={postAutomationBusy} onClick={() => void changePostAutomation(false)}>Thủ công</button>
              <button type="button" className={postAutomationEnabled ? 'active' : ''} aria-pressed={postAutomationEnabled} disabled={postAutomationBusy} onClick={() => void changePostAutomation(true)}>Tự động</button>
            </div>
            {postAutomationEnabled ? <div className="post-automation-info">
              <span className="post-automation-status"><i /> Đang tự động</span>
              <p>Ảnh và video chưa được dùng trong Post hoặc Reel sẽ được lấy từ Khu lưu trữ. Hệ thống tự tạo, tự duyệt và dàn lịch đều nhất có thể vào các giờ còn lại trong ngày. Lịch chạy: {postAutomationScheduleLabel(postAutomationSchedule)} ({process.env.NEXT_PUBLIC_APP_TIMEZONE ?? 'Asia/Ho_Chi_Minh'}).</p>
              {postAutomationStartedAt && <small>Bật từ {formatDate(postAutomationStartedAt)}</small>}
              <button className="primary-button content-create-submit" type="button" disabled={postAutomationRunBusy || postAutomationBusy} onClick={() => void runAutomaticPostsNow()}>{postAutomationRunBusy ? 'Đang tạo Post…' : '▶ Chạy tạo Post ngay'}</button>
              <button className="outline-button content-create-submit" type="button" disabled={postAutomationBusy} onClick={() => void changePostAutomation(false)}>{postAutomationBusy ? 'Đang cập nhật…' : 'Tắt tự động · chuyển sang thủ công'}</button>
            </div> : <>
              <select className="content-create-media-type" aria-label="Loại media cho Post" value={postMediaType} onChange={(event) => setPostMediaType(event.target.value as 'image' | 'video')}><option value="image">Ảnh</option><option value="video">Video</option></select>
              <button className="outline-button media-picker-trigger" type="button" onClick={() => openPicker('post', postMediaType)}>{selectedPostAsset ? `▧ ${selectedPostAsset.originalName}` : `Chọn ${postMediaType === 'image' ? 'ảnh' : 'video'} từ thư viện`}</button>
              <button className="outline-button schedule-trigger content-create-schedule" type="button" onClick={() => setScheduleModalTarget('post')}><span>◷</span><span><small>Lịch đăng Post này</small><strong>{scheduleLabel(postScheduleInput)}</strong></span><span aria-hidden="true">›</span></button>
              <button className="primary-button content-create-submit" disabled={busy === 'post' || !selectedPostUrl} onClick={() => action('post', 'Đã tạo Post nháp, chờ duyệt.', '/posts/generate-daily', 'POST', { product: 'bulk_hair', vibe: 'luxury', imageUrl: postMediaType === 'image' ? postImageUrl : undefined, videoUrl: postMediaType === 'video' ? postVideoUrl : undefined, scheduledAt: postScheduleInput || undefined })}>＋ Tạo Post</button>
            </>}
          </article>
          <article className="content-create-card">
            <div className="content-create-card-heading"><span className="content-create-icon reel">▶</span><div><h4>Tạo Reel</h4><p>Video từ Khu lưu trữ</p></div></div>
            <button className="outline-button media-picker-trigger" type="button" onClick={() => openPicker('reel', 'video')}>{selectedReelAsset ? `▶ ${selectedReelAsset.originalName}` : 'Chọn video từ thư viện'}</button>
            <button className="outline-button schedule-trigger content-create-schedule" type="button" onClick={() => setScheduleModalTarget('reel')}><span>◷</span><span><small>Lịch đăng Reel này</small><strong>{scheduleLabel(reelScheduleInput)}</strong></span><span aria-hidden="true">›</span></button>
            <button className="primary-button content-create-submit" disabled={busy === 'reel' || !reelVideoUrl} onClick={() => action('reel', 'Đã tạo Reel nháp, chờ duyệt.', '/reels/generate-daily', 'POST', { product: 'bulk_hair', vibe: 'luxury', inputVideoUrl: reelVideoUrl, scheduledAt: reelScheduleInput || undefined })}>◒ Tạo Reel</button>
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
      <section className="content-grid"><ContentColumn title="Instagram Post" hint="Caption và lịch xuất bản" items={posts} type="post" busy={busy} action={action} onDelete={requestDelete} onPreview={(src, kind, title) => setPreviewTarget({ src, kind, title })} /><ContentColumn title="Reels" hint="Video, nhạc và caption" items={reels} type="reel" busy={busy} action={action} onDelete={requestDelete} onPreview={(src, kind, title) => setPreviewTarget({ src, kind, title })} /></section>
      <section className="panel publishing-note"><span className="content-icon">◒</span><div><strong>Đăng tự động theo lịch</strong><p>Chỉ nội dung đã duyệt mới được đăng. Backend kiểm tra hàng chờ mỗi giờ theo APP_TIMEZONE; video được tải trực tiếp từ Khu lưu trữ lên Meta.</p></div><a className="outline-button" href="/settings">Mở cài đặt</a></section>
    </div>
    {scheduleModalTarget && <SchedulePickerModal
      contentType={scheduleModalTarget}
      initialValue={scheduleModalTarget === 'post' ? postScheduleInput : reelScheduleInput}
      onClose={() => setScheduleModalTarget(null)}
      onConfirm={(value) => {
        if (scheduleModalTarget === 'post') setPostScheduleInput(value);
        else setReelScheduleInput(value);
        setScheduleModalTarget(null);
      }}
    />}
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

function getLocalHourValue() {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: process.env.NEXT_PUBLIC_APP_TIMEZONE ?? 'Asia/Ho_Chi_Minh',
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(new Date());
  return Number(hour);
}

function getNextDefaultScheduleValue() {
  const today = getLocalDateValue();
  const [year, month, day] = today.split('-').map(Number);
  const nextDate = getLocalHourValue() >= 19
    ? new Date(Date.UTC(year, month - 1, day + 1))
    : new Date(Date.UTC(year, month - 1, day));
  const date = `${nextDate.getUTCFullYear()}-${String(nextDate.getUTCMonth() + 1).padStart(2, '0')}-${String(nextDate.getUTCDate()).padStart(2, '0')}`;
  return `${date}T19:00`;
}

function scheduleLabel(value: string) {
  if (!value) return '19:00 mặc định';
  const [date, time] = value.split('T');
  return `${formatSelectedDate(date)} · ${time?.slice(0, 5) ?? '19:00'}`;
}

function postAutomationScheduleLabel(schedule: string) {
  const match = /^(\d{1,2})\s+(\d{1,2})\s+\*\s+\*\s+\*$/.exec(schedule.trim());
  return match ? `${match[2].padStart(2, '0')}:${match[1].padStart(2, '0')} hằng ngày` : `theo cron ${schedule}`;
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

function SchedulePickerModal({ contentType, initialValue, onClose, onConfirm }: {
  contentType: 'post' | 'reel';
  initialValue: string;
  onClose: () => void;
  onConfirm: (value: string) => void;
}) {
  const defaultValue = getNextDefaultScheduleValue();
  const initialHour = Number(initialValue.slice(11, 13));
  const initialIsAvailable = Boolean(initialValue)
    && initialValue.slice(0, 10) >= getLocalDateValue()
    && (initialValue.slice(0, 10) > getLocalDateValue() || initialHour > getLocalHourValue());
  const seed = initialIsAvailable ? initialValue : defaultValue;
  const [selectedDate, setSelectedDate] = useState(seed.slice(0, 10));
  const [selectedHour, setSelectedHour] = useState(Number(seed.slice(11, 13)));
  const [calendarMonth, setCalendarMonth] = useState(seed.slice(0, 7));
  const today = getLocalDateValue();
  const nowHour = getLocalHourValue();
  const [year, month] = calendarMonth.split('-').map(Number);
  const firstWeekday = (new Date(Date.UTC(year, month - 1, 1)).getUTCDay() + 6) % 7;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const monthLabel = new Intl.DateTimeFormat('vi-VN', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(Date.UTC(year, month - 1, 1)));
  const contentLabel = contentType === 'post' ? 'Post' : 'Reel';

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  function shiftMonth(delta: number) {
    const next = new Date(Date.UTC(year, month - 1 + delta, 1));
    setCalendarMonth(`${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`);
  }

  return <div className="schedule-picker-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
    <section className="schedule-picker-modal" role="dialog" aria-modal="true" aria-labelledby="schedule-picker-title">
      <header className="schedule-picker-header">
        <div><p className="eyebrow">LỊCH XUẤT BẢN</p><h2 id="schedule-picker-title">Chọn lịch đăng {contentLabel}</h2><p>Lịch này chỉ áp dụng cho {contentLabel} mới tạo ngay sau đây.</p></div>
        <button className="media-library-close" type="button" aria-label="Đóng lịch đăng" onClick={onClose}>×</button>
      </header>
      <div className="schedule-picker-scope"><span aria-hidden="true">◷</span><div><strong>Áp dụng riêng cho {contentLabel} này</strong><small>Không thay đổi lịch của các Post, Reel hoặc bản nháp đã tạo trước đó.</small></div></div>
      <div className="schedule-picker-body">
        <div className="schedule-picker-calendar">
          <div className="period-picker-navigation">
            <button type="button" aria-label="Tháng trước" disabled={calendarMonth <= today.slice(0, 7)} onClick={() => shiftMonth(-1)}>‹</button>
            <strong>{monthLabel}</strong>
            <button type="button" aria-label="Tháng sau" onClick={() => shiftMonth(1)}>›</button>
          </div>
          <div className="period-picker-weekdays">{['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((day) => <span key={day}>{day}</span>)}</div>
          <div className="period-picker-days">
            {Array.from({ length: firstWeekday }, (_, index) => <span className="period-picker-blank" key={`blank-${index}`} />)}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const date = `${year}-${String(month).padStart(2, '0')}-${String(index + 1).padStart(2, '0')}`;
              const disabled = date < today;
              return <button className={`${date === selectedDate ? 'selected' : ''} ${date === today ? 'today' : ''}`} type="button" key={date} disabled={disabled} aria-pressed={date === selectedDate} onClick={() => setSelectedDate(date)}>{index + 1}</button>;
            })}
          </div>
        </div>
        <div className="schedule-picker-hours">
          <div className="schedule-picker-hours-heading"><strong>Giờ đăng</strong><span>Chọn giờ tròn</span></div>
          <div className="schedule-picker-hour-grid">{Array.from({ length: 24 }, (_, hour) => {
            const disabled = selectedDate < today || (selectedDate === today && hour <= nowHour);
            return <button type="button" key={hour} disabled={disabled} className={selectedHour === hour ? 'selected' : ''} aria-pressed={selectedHour === hour} onClick={() => setSelectedHour(hour)}>{String(hour).padStart(2, '0')}:00</button>;
          })}</div>
          <p className="schedule-picker-timezone">Múi giờ: {process.env.NEXT_PUBLIC_APP_TIMEZONE ?? 'Asia/Ho_Chi_Minh'}. Cron kiểm tra hàng giờ.</p>
        </div>
      </div>
      <footer className="schedule-picker-footer"><span>Đã chọn <strong>{formatSelectedDate(selectedDate)} · {String(selectedHour).padStart(2, '0')}:00</strong></span><div><button className="outline-button" type="button" onClick={onClose}>Hủy</button><button className="primary-button" type="button" disabled={selectedDate < today || (selectedDate === today && selectedHour <= nowHour)} onClick={() => onConfirm(`${selectedDate}T${String(selectedHour).padStart(2, '0')}:00`)}>Dùng lịch này cho {contentLabel}</button></div></footer>
    </section>
  </div>;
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
              {item.status === 'approved' && <small className="scheduled-note">Đã duyệt · chờ cron đăng theo lịch</small>}
              {item.status === 'failed' && <button className="primary-button" disabled={busy === item._id} onClick={() => action(item._id, 'Đã đưa lại vào hàng chờ. Sẽ thử đăng ở giờ tròn kế tiếp.', `/${type === 'post' ? 'posts' : 'reels'}/${encodeURIComponent(item._id)}/retry`, 'PATCH')}>↻ Đăng lại</button>}
              {deletableStatuses.includes(item.status) && <button className="asset-delete-button" type="button" disabled={busy === item._id} onClick={() => onDelete(item, type)}>Xóa nháp</button>}
            </div>
          </div>
        </article>)}
      </div>
      <Pagination page={currentPage} pageSize={pageSize} total={items.length} onPageChange={setPage} />
    </> : <EmptyState title={`Chưa có ${title}`} body="Tạo nội dung mới để bắt đầu quy trình duyệt." />}
  </section>;
}
