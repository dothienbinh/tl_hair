'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppShell } from './app-shell';
import { EmptyState, SectionTitle, Toast } from './ui';
import { deleteAsset, getAssets, markAssetPosted, type AssetFolderYear, type StoredAsset, uploadAsset } from '../lib/api';
import { useSession } from './auth-gate';

export function AssetLibrary() {
  const session = useSession();
  const canManage = session?.role === 'admin' || session?.role === 'sales_lead';
  const [folders, setFolders] = useState<AssetFolderYear[]>([]);
  const [assets, setAssets] = useState<StoredAsset[]>([]);
  const [year, setYear] = useState('');
  const [month, setMonth] = useState('');
  const [day, setDay] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [uploadProgress, setUploadProgress] = useState('');
  const [deleting, setDeleting] = useState<string | null>(null);
  const [assetToDelete, setAssetToDelete] = useState<StoredAsset | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const result = await getAssets({ year, month, day });
      setFolders(result.folders);
      setAssets(result.assets);
    } catch {
      setNotice('Không tải được thư viện. Hãy kiểm tra API NestJS.');
    }
  }, [year, month, day]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!assetToDelete || deleting) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setAssetToDelete(null);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [assetToDelete, deleting]);

  const availableMonths = useMemo(
    () => folders.find((item) => item.year === year)?.months ?? [],
    [folders, year],
  );
  const availableDays = useMemo(
    () => availableMonths.find((item) => item.month === month)?.days ?? [],
    [availableMonths, month],
  );

  async function handleUpload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setNotice('');
    let uploaded = 0;
    const errors: string[] = [];
    const selectedFiles = Array.from(files);
    for (const [index, file] of selectedFiles.entries()) {
      setUploadProgress(`Đang tải ${index + 1}/${selectedFiles.length}: ${file.name}`);
      try {
        await uploadAsset(file);
        uploaded += 1;
      } catch (error) {
        errors.push(error instanceof Error ? `${file.name}: ${error.message}` : file.name);
      }
    }
    setUploadProgress('');
    setBusy(false);
    setNotice(errors.length
      ? `Đã tải ${uploaded}/${selectedFiles.length} tệp. ${errors[0]}`
      : `Đã tải lên ${uploaded} tài nguyên.`);
    if (inputRef.current) inputRef.current.value = '';
    if (year || month || day) {
      setYear(''); setMonth(''); setDay('');
    } else {
      await load();
    }
  }

  async function copyUrl(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      setNotice('Đã sao chép URL công khai của tài nguyên.');
    } catch {
      setNotice('Trình duyệt không cho phép sao chép URL. Hãy mở tài nguyên để lấy liên kết.');
    }
  }

  async function removeAsset(asset: StoredAsset) {
    const key = `${asset.folder}/${asset.filename}`;
    setDeleting(key);
    try {
      await deleteAsset(asset);
      setAssetToDelete(null);
      setNotice('Đã xóa tài nguyên khỏi máy chủ.');
      await load();
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Không xóa được tài nguyên.');
    } finally {
      setDeleting(null);
    }
  }

  const folderPath = [year, month, day].filter(Boolean).join(' / ') || 'Tất cả thư mục';

  return <AppShell eyebrow="Thư viện media" title="Khu lưu trữ">
    <div className="page-content">
      <Toast message={notice} onClose={() => setNotice('')} />
      <section className="content-hero asset-hero">
        <div>
          <p className="eyebrow">MEDIA LIBRARY</p>
          <h2>Thư viện ảnh và video.</h2>
          <p>Đánh dấu đã đăng khi nội dung đã được đưa lên bên ngoài hệ thống.</p>
        </div>
        {canManage && <div className="asset-upload-actions">
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" multiple hidden onChange={(event) => void handleUpload(event.target.files)} />
          <button className="primary-button" type="button" disabled={busy} onClick={() => inputRef.current?.click()}>{busy ? 'Đang tải lên…' : '＋ Tải ảnh / video'}</button>
          <small>{uploadProgress || 'JPG, PNG, WebP, MP4 hoặc MOV · tối đa 512 MB/tệp'}</small>
        </div>}
      </section>

      <section className="panel asset-browser">
        <div className="asset-browser-heading">
          <SectionTitle title="Thư viện tài nguyên" hint={`Thư mục đang xem: ${folderPath}`} />
          <div className="asset-filters">
            <select aria-label="Lọc theo năm" value={year} onChange={(event) => { setYear(event.target.value); setMonth(''); setDay(''); }}>
              <option value="">Tất cả năm</option>
              {folders.map((folder) => <option value={folder.year} key={folder.year}>{folder.year}</option>)}
            </select>
            <select aria-label="Lọc theo tháng" value={month} disabled={!year} onChange={(event) => { setMonth(event.target.value); setDay(''); }}>
              <option value="">Tất cả tháng</option>
              {availableMonths.map((folder) => <option value={folder.month} key={folder.month}>{folder.month}</option>)}
            </select>
            <select aria-label="Lọc theo ngày" value={day} disabled={!month} onChange={(event) => setDay(event.target.value)}>
              <option value="">Tất cả ngày</option>
              {availableDays.map((folderDay) => <option value={folderDay} key={folderDay}>{folderDay}</option>)}
            </select>
          </div>
        </div>
        {assets.length ? <div className="asset-grid">{assets.map((asset) => <article className="asset-card" key={`${asset.folder}/${asset.filename}`}>
          <a className="asset-preview" href={asset.url} target="_blank" rel="noreferrer" aria-label={`Mở ${asset.originalName}`}>
            {asset.kind === 'image' ? <img src={asset.url} alt={asset.originalName} /> : <video src={asset.url} muted preload="metadata" />}
            <span className="asset-type-flag">{asset.kind === 'image' ? 'Ảnh' : 'Video'}</span>
            {asset.posted && <span className="asset-used-flag">Đã đăng</span>}
            {!asset.posted && asset.isUsed && <span className="asset-used-flag">Đã dùng{asset.usedIn.length ? ` · ${asset.usedIn.map((item) => item === 'post' ? 'Post' : 'Reel').join(', ')}` : ''}</span>}
          </a>
          <div className="asset-card-info">
            <strong title={asset.originalName}>{asset.originalName}</strong>
            <small>{asset.folder} · {formatSize(asset.size)}</small>
            {asset.posted && <small>{[asset.channel, asset.postedAt ? new Date(asset.postedAt).toLocaleString('vi-VN') : '', asset.postUrl].filter(Boolean).join(' · ') || 'Đã đăng'}</small>}
            {!!asset.sentToLeadIds?.length && <small>Đã gửi cho {asset.sentToLeadIds.length} lead</small>}
            <div className="asset-card-actions"><button className="outline-button" type="button" onClick={() => void copyUrl(asset.url)}>Sao chép URL</button>{canManage && <button className="outline-button" type="button" onClick={() => {
              const posted = !asset.posted;
              const postUrl = posted ? window.prompt('URL bài đã đăng (có thể bỏ trống)') ?? undefined : undefined;
              const channelRaw = posted ? window.prompt('Kênh: instagram, whatsapp hoặc other', 'instagram')?.trim().toLowerCase() : undefined;
              const channel = channelRaw === 'instagram' || channelRaw === 'whatsapp' || channelRaw === 'other' ? channelRaw : undefined;
              void markAssetPosted(asset, posted, posted ? { postUrl: postUrl || undefined, channel } : undefined).then(load).catch((cause) => setNotice(cause instanceof Error ? cause.message : 'Không cập nhật được cờ đã đăng.'));
            }}>{asset.posted ? 'Bỏ đã đăng' : 'Đánh dấu đã đăng'}</button>}{canManage && <button className="asset-delete-button" type="button" disabled={Boolean(deleting)} onClick={() => setAssetToDelete(asset)}>Xóa</button>}</div>
          </div>
        </article>)}</div> : <EmptyState title="Chưa có tài nguyên trong thư mục này" body="Tải ảnh hoặc video lên để lưu vào Khu lưu trữ và dùng URL cho nội dung." />}
      </section>
      <section className="panel publishing-note"><span className="content-icon">↗</span><div><strong>Đăng bài nằm ngoài ứng dụng</strong><p>Ứng dụng không tự đăng Instagram. Sau khi đăng thủ công hoặc bằng bot, đánh dấu tài nguyên là đã đăng.</p></div></section>
    </div>
    {assetToDelete && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !deleting) setAssetToDelete(null); }}>
      <section className="confirm-modal" role="dialog" aria-modal="true" aria-labelledby="delete-asset-title" aria-describedby="delete-asset-description">
        <span className="confirm-modal-icon" aria-hidden="true">!</span>
        <h2 id="delete-asset-title">Xóa tài nguyên?</h2>
        <p className="confirm-modal-file">{assetToDelete.originalName}</p>
        <p id="delete-asset-description">File sẽ bị xóa khỏi máy chủ. Nội dung đang dùng URL này sẽ không tải được ảnh/video nữa.</p>
        <div className="confirm-modal-actions">
          <button className="outline-button" type="button" disabled={Boolean(deleting)} onClick={() => setAssetToDelete(null)}>Hủy</button>
          <button className="confirm-delete-button" type="button" disabled={Boolean(deleting)} onClick={() => void removeAsset(assetToDelete)}>{deleting ? 'Đang xóa…' : 'Xóa vĩnh viễn'}</button>
        </div>
      </section>
    </div>}
  </AppShell>;
}

function formatSize(size: number) {
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}
