'use client';

import { CheckCircle2, Download, Film, Link2, MoreHorizontal, Search, Trash2, Upload } from 'lucide-react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { deleteAsset, getAssets, markAssetPosted, mediaSrc, type AssetFolderYear, type StoredAsset, uploadAsset } from '../lib/api';
import { formatDay } from '../lib/presentation';
import { useSession } from './auth-gate';
import { AppShell } from './app-shell';
import { Pagination, useListPagination } from './ui';
import { notifyToast } from '../lib/toast-feedback';

type PostedFilter = 'all' | 'unposted' | 'posted';

export function AssetLibrary() {
  const session = useSession();
  const canManage = session?.role === 'admin' || session?.role === 'sales_lead';
  const [folders, setFolders] = useState<AssetFolderYear[]>([]);
  const [assets, setAssets] = useState<StoredAsset[]>([]);
  const [year, setYear] = useState('');
  const [month, setMonth] = useState('');
  const [query, setQuery] = useState('');
  const [posted, setPosted] = useState<PostedFilter>('all');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [menuKey, setMenuKey] = useState<string | null>(null);
  const [assetToDelete, setAssetToDelete] = useState<StoredAsset | null>(null);
  const [deleting, setDeleting] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const result = await getAssets({ year, month });
      setFolders(result.folders);
      setAssets(result.assets);
    } catch {
      setNotice('Không tải được media.');
    }
  }, [year, month]);

  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (!menuKey && !assetToDelete) return;
    function onKey(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMenuKey(null);
        if (!deleting) setAssetToDelete(null);
      }
    }
    function onPointer(event: MouseEvent) {
      const target = event.target as HTMLElement;
      if (!target.closest('.media-card')) setMenuKey(null);
    }
    window.addEventListener('keydown', onKey);
    window.addEventListener('mousedown', onPointer);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('mousedown', onPointer);
    };
  }, [menuKey, assetToDelete, deleting]);

  const months = useMemo(() => folders.flatMap((folder) => folder.months.map((item) => ({
    value: `${folder.year}/${item.month}`,
    label: `Tháng ${Number(item.month)}/${folder.year}`,
  }))).sort((a, b) => b.value.localeCompare(a.value)), [folders]);

  const visible = assets.filter((asset) => {
    if (posted === 'posted' && !asset.posted) return false;
    if (posted === 'unposted' && asset.posted) return false;
    const name = `${asset.originalName} ${asset.filename}`.toLowerCase();
    return !query.trim() || name.includes(query.trim().toLowerCase());
  });
  const pagination = useListPagination(visible);

  async function handleUpload(files: FileList | null) {
    if (!files?.length) return;
    setBusy(true);
    setNotice('');
    let uploaded = 0;
    for (const file of Array.from(files)) {
      try {
        await uploadAsset(file);
        uploaded += 1;
      } catch {
        setNotice(`Không tải được ${file.name}.`);
      }
    }
    setBusy(false);
    if (uploaded) setNotice(`Đã tải lên ${uploaded} tệp.`);
    if (inputRef.current) inputRef.current.value = '';
    if (year || month) {
      setYear('');
      setMonth('');
    } else {
      await load();
    }
  }

  async function togglePosted(asset: StoredAsset) {
    setMenuKey(null);
    try {
      await markAssetPosted(asset, !asset.posted, asset.posted ? undefined : { channel: 'instagram' });
      notifyToast(asset.posted ? 'Đã bỏ đánh dấu đã đăng.' : 'Đã đánh dấu đã đăng.');
      await load();
    } catch {
      setNotice('Không cập nhật được.');
    }
  }

  async function copyUrl(asset: StoredAsset) {
    setMenuKey(null);
    try {
      const path = mediaSrc(asset.url);
      await navigator.clipboard.writeText(path.startsWith('/') ? `${window.location.origin}${path}` : path);
      setNotice('Đã sao chép liên kết.');
    } catch {
      setNotice('Không sao chép được liên kết.');
    }
  }

  function download(asset: StoredAsset) {
    setMenuKey(null);
    const link = document.createElement('a');
    link.href = mediaSrc(asset.url);
    link.download = asset.originalName || asset.filename;
    link.target = '_blank';
    link.rel = 'noreferrer';
    link.click();
    notifyToast('Đã tải xuống media.');
  }

  async function removeAsset() {
    if (!assetToDelete) return;
    setDeleting(true);
    try {
      await deleteAsset(assetToDelete);
      setAssetToDelete(null);
      setNotice('Đã xóa tệp.');
      await load();
    } catch {
      setNotice('Không xóa được tệp.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <AppShell
      title="Media"
      actions={canManage ? (
        <>
          <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime" multiple hidden onChange={(event) => void handleUpload(event.target.files)} />
          <button className="btn btn--primary" type="button" disabled={busy} onClick={() => inputRef.current?.click()}><Upload size={16} />{busy ? 'Đang tải lên…' : 'Tải lên'}</button>
        </>
      ) : undefined}
    >
      <div className="page-body list-page">
        {notice && <p className="text-sm" role="status">{notice}</p>}
        <div className="row" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div className="chips">
            {([['all', 'Tất cả'], ['unposted', 'Chưa đăng'], ['posted', 'Đã đăng']] as const).map(([id, label]) => (
              <button className={`chip ${posted === id ? 'is-active' : ''}`} type="button" key={id} onClick={() => { setPosted(id); pagination.setPage(1); }}>{label}</button>
            ))}
          </div>
          <span className="spacer" />
          <label className="search" style={{ width: 260 }}>
            <Search size={16} />
            <input className="input" value={query} onChange={(event) => { setQuery(event.target.value); pagination.setPage(1); }} placeholder="Tìm tên tệp…" />
          </label>
          <select
            className="select select--auto"
            aria-label="Tháng"
            value={year && month ? `${year}/${month}` : ''}
            onChange={(event) => {
              const [nextYear, nextMonth] = event.target.value.split('/');
              setYear(nextYear ?? '');
              setMonth(nextMonth ?? '');
              pagination.setPage(1);
            }}
          >
            <option value="">Mọi tháng</option>
            {months.map((item) => <option value={item.value} key={item.value}>{item.label}</option>)}
          </select>
        </div>
        {visible.length ? (
          <>
          <div className="media-grid list-scroll-region">
            {pagination.pageItems.map((asset) => {
              const key = `${asset.folder}/${asset.filename}`;
              return (
                <article className="card media-card" key={key} style={{ position: 'relative' }}>
                  <div className="media-card__thumb" style={asset.kind === 'image' ? undefined : { background: '#D5E0DD' }}>
                    <MediaThumb asset={asset} />
                    <span className={asset.posted ? 'badge badge--won' : 'badge badge--plain badge--plain-white'}>{asset.posted ? 'Đã đăng' : 'Chưa đăng'}</span>
                    <button className="btn btn--icon btn--sm btn--secondary" type="button" title="Thao tác" aria-label="Thao tác" onClick={() => setMenuKey(menuKey === key ? null : key)}><MoreHorizontal size={16} /></button>
                  </div>
                  {menuKey === key && (
                    <div className="menu" style={{ top: 44, right: 8, left: 'auto', bottom: 'auto', minWidth: 200 }}>
                      {canManage && <button className="menu__item" type="button" onClick={() => void togglePosted(asset)}><CheckCircle2 size={16} />{asset.posted ? 'Bỏ đánh dấu đã đăng' : 'Đánh dấu đã đăng'}</button>}
                      <button className="menu__item" type="button" onClick={() => void copyUrl(asset)}><Link2 size={16} />Sao chép liên kết</button>
                      <button className="menu__item" type="button" onClick={() => download(asset)}><Download size={16} />Tải xuống</button>
                      {canManage && (
                        <>
                          <div className="menu__sep" />
                          <button className="menu__item menu__item--danger" type="button" onClick={() => { setMenuKey(null); setAssetToDelete(asset); }}><Trash2 size={16} />Xóa</button>
                        </>
                      )}
                    </div>
                  )}
                  <div className="media-card__meta">
                    <b>{asset.originalName || asset.filename}</b>
                    <span className="muted text-xs">{formatDay(asset.createdAt)} · {formatSize(asset.size)}</span>
                  </div>
                </article>
              );
            })}
          </div>
          <Pagination page={pagination.currentPage} pageSize={pagination.pageSize} total={visible.length} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />
          </>
        ) : <p className="muted">Không có tệp nào khớp bộ lọc.</p>}
      </div>
      {assetToDelete && (
        <div className="overlay" style={{ display: 'grid', placeItems: 'center', padding: 24 }} onMouseDown={(event) => { if (event.target === event.currentTarget && !deleting) setAssetToDelete(null); }}>
          <div className="card dialog" role="dialog" aria-modal="true">
            <h2>Xóa tệp?</h2>
            <p>{assetToDelete.originalName}</p>
            <p className="muted text-sm">Tệp sẽ bị xóa và không hoàn tác được.</p>
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button className="btn btn--secondary" type="button" disabled={deleting} onClick={() => setAssetToDelete(null)}>Hủy</button>
              <button className="btn btn--primary" type="button" disabled={deleting} onClick={() => void removeAsset()}>{deleting ? 'Đang xóa…' : 'Xóa'}</button>
            </div>
          </div>
        </div>
      )}
    </AppShell>
  );
}

function MediaThumb({ asset }: { asset: StoredAsset }) {
  const [failed, setFailed] = useState(false);
  if (asset.kind !== 'image' || failed) return <span className="media-card__ph"><Film size={36} /></span>;
  return <img src={mediaSrc(asset.url)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} onError={() => setFailed(true)} />;
}

function formatSize(size: number) {
  if (size < 1024 * 1024) return `${new Intl.NumberFormat('vi-VN').format(Math.max(1, Math.round(size / 1024)))} KB`;
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(size / (1024 * 1024))} MB`;
}
