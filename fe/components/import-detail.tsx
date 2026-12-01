'use client';

import { useEffect, useState } from 'react';
import { ApiError, getImport, getImportRaw, reprocessImport, type ImportResultRow, type ImportSummary } from '../lib/api';
import { formatDate } from '../lib/presentation';
import { AppShell } from './app-shell';
import { EmptyState, Toast } from './ui';

export function ImportDetail({ id }: { id: string }) {
  const [item, setItem] = useState<(ImportSummary & { results: ImportResultRow[] }) | null>(null);
  const [raw, setRaw] = useState('');
  const [showRaw, setShowRaw] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  function load() {
    return getImport(id).then(setItem).catch((cause) => {
      setError(cause instanceof ApiError ? cause.message : 'Không tìm thấy import.');
    });
  }

  useEffect(() => { void load(); }, [id]);

  async function openRaw() {
    setShowRaw(true);
    if (raw) return;
    try {
      const payload = await getImportRaw(id);
      const text = JSON.stringify(payload, null, 2);
      setRaw(text.length > 200000 ? `${text.slice(0, 200000)}\n… đã cắt bớt để hiển thị. Tải đủ bằng API /imports/${id}/raw.` : text);
    } catch (cause) {
      setRaw(cause instanceof ApiError ? cause.message : 'Không đọc được raw.');
    }
  }

  async function reprocess() {
    setBusy(true);
    try {
      setItem(await reprocessImport(id));
      setRaw('');
      setNotice('Đã chạy lại mapper trên raw đã lưu.');
    } catch (cause) {
      setNotice(cause instanceof ApiError ? cause.message : 'Không chạy lại được.');
      await load();
    } finally {
      setBusy(false);
    }
  }

  return (
    <AppShell eyebrow="Import" title={item?.actor ?? 'Chi tiết import'}>
      <div className="page-content lead-detail-page">
        <Toast message={notice} onClose={() => setNotice('')} />
        {error || !item ? <EmptyState title={error || 'Đang tải…'} body="" /> : (
          <>
            <section className="panel list-panel">
              <p className="muted">Run {item.runId} · {formatDate(item.createdAt ?? undefined)} · {item.submittedBy || 'không rõ người gửi'} · {item.rawBytes} byte raw{item.cost != null ? ` · cost ${item.cost}` : ''}</p>
              <p>Thêm {item.counts.added} · Trùng {item.counts.duplicate} · Lỗi {item.counts.error}{item.mapperError ? ` · ${item.mapperError}` : ''}</p>
              <div className="contact-edit-actions">
                <button className="outline-button" type="button" onClick={() => void openRaw()}>Xem raw</button>
                <button className="primary-button" type="button" disabled={busy} onClick={() => void reprocess()}>{busy ? 'Đang chạy lại…' : 'Chạy lại mapper'}</button>
              </div>
              {showRaw && <pre className="raw-block">{raw || 'Đang tải raw…'}</pre>}
            </section>
            <section className="panel list-panel">
              <div className="table-wrap">
                <table>
                  <thead><tr><th>#</th><th>KẾT QUẢ</th><th>LEAD</th><th>KHỚP</th><th>GHI CHÚ</th></tr></thead>
                  <tbody>
                    {item.results.map((row) => (
                      <tr key={row.index}>
                        <td>{row.index}</td>
                        <td>{row.outcome}</td>
                        <td>{row.leadId ? <a className="row-link" href={`/leads/${encodeURIComponent(row.leadId)}`}>{row.name || row.leadId}</a> : (row.name || '—')}</td>
                        <td>{row.outcome === 'duplicate' ? `${(row.matchedOn ?? [row.field]).filter(Boolean).join(', ') || '—'}` : '—'}</td>
                        <td>{[row.reason, row.enriched?.length ? `bổ sung: ${row.enriched.join(', ')}` : ''].filter(Boolean).join(' · ') || '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}
