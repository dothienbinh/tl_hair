'use client';

import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { getImport, getImportRaw, reprocessImport, type ImportResultRow, type ImportSummary } from '../lib/api';
import { formatDay, sourceLabel } from '../lib/presentation';
import { AppShell } from './app-shell';
import { Pagination, useListPagination } from './ui';
import { notifyToast } from '../lib/toast-feedback';

const outcomeLabel: Record<string, string> = {
  added: 'Thêm',
  duplicate: 'Trùng',
  error: 'Lỗi',
};

export function ImportDetail({ id }: { id: string }) {
  const [item, setItem] = useState<(ImportSummary & { results: ImportResultRow[] }) | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const resultRows = item?.results ?? [];
  const pagination = useListPagination(resultRows);

  function load() {
    return getImport(id).then(setItem).catch(() => setError('Không tìm thấy lần nhập này.'));
  }

  useEffect(() => { void load(); }, [id]);

  async function downloadRaw() {
    try {
      const payload = await getImportRaw(id);
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `nhap-${id}.json`;
      link.click();
      URL.revokeObjectURL(url);
      notifyToast('Đã tải dữ liệu gốc.');
    } catch {
      setNotice('Không tải được tệp gốc.');
    }
  }

  async function reprocess() {
    setBusy(true);
    try {
      setItem(await reprocessImport(id));
      setNotice('Đã chạy lại.');
    } catch {
      setNotice('Không chạy lại được.');
      await load();
    } finally {
      setBusy(false);
    }
  }

  const title = item ? sourceLabel(item.actor) : 'Lần nhập';

  return (
    <AppShell
      title={title}
      heading={(
        <>
          <nav className="breadcrumb">
            <Link href="/leads?tab=imports">Khách hàng</Link>
            <ChevronRight size={14} />
            <span>{title}</span>
          </nav>
          <div className="row" style={{ width: '100%' }}>
            <h1 className="page-title">{title}</h1>
            {item?.createdAt && <span className="muted">{formatDay(item.createdAt)}</span>}
            <span className="spacer" />
            {item?.rawUnavailable && <span className="muted text-sm">Không còn dữ liệu gốc.</span>}
            {item && !item.rawUnavailable && (
              <>
                <button className="btn btn--secondary btn--sm" type="button" onClick={() => void downloadRaw()}>Tải dữ liệu gốc</button>
                <button className="btn btn--primary btn--sm" type="button" disabled={busy} onClick={() => void reprocess()}>{busy ? 'Đang chạy…' : 'Chạy lại'}</button>
              </>
            )}
          </div>
        </>
      )}
    >
      <div className="page-body list-page">
        {notice && <p className="text-sm">{notice}</p>}
        {error || !item ? <p className="muted">{error || 'Đang tải…'}</p> : (
          <>
            <div className="grid-4">
              <article className="card stat"><span className="stat__label">Khách mới</span><strong className="stat__value">{item.counts.added}</strong></article>
              <article className="card stat"><span className="stat__label">Trùng</span><strong className="stat__value">{item.counts.duplicate}</strong></article>
              <article className="card stat"><span className="stat__label">Lỗi</span><strong className="stat__value">{item.counts.error}</strong></article>
              <article className="card stat"><span className="stat__label">Tổng dòng</span><strong className="stat__value">{item.counts.total}</strong></article>
            </div>
            {item.mapperError && <p className="text-danger">Không đọc được dữ liệu.</p>}
            <section className="card list-card">
              <div className="table-wrap list-scroll-region">
                <table className="table table--plain">
                  <thead><tr><th>Kết quả</th><th>Khách</th><th>Ghi chú</th></tr></thead>
                  <tbody>
                    {pagination.pageItems.map((row) => (
                      <tr key={row.index}>
                        <td>{outcomeLabel[row.outcome] ?? 'Khác'}</td>
                        <td>{row.leadId ? <Link href={`/leads/${encodeURIComponent(row.leadId)}`}>{row.name || 'Mở khách'}</Link> : (row.name || '—')}</td>
                        <td className="cell-wrap">{noteFor(row)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination page={pagination.currentPage} pageSize={pagination.pageSize} total={resultRows.length} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />
            </section>
          </>
        )}
      </div>
    </AppShell>
  );
}

function noteFor(row: ImportResultRow) {
  if (row.outcome === 'duplicate') {
    const fields = (row.matchedOn ?? [row.field]).filter(Boolean);
    return fields.length ? `Trùng theo ${fields.join(', ')}` : 'Trùng';
  }
  if (row.outcome === 'error') return 'Không thêm được dòng này.';
  if (row.enriched?.length) return 'Đã bổ sung thông tin';
  return '—';
}
