'use client';

import { useEffect, useState } from 'react';
import { getImports, type ImportSummary } from '../lib/api';
import { formatDay, sourceLabel } from '../lib/presentation';
import { AppShell } from './app-shell';
import { LoadingPanel, Pagination, useListPagination } from './ui';

export function ImportHistory({ embedded = false }: { embedded?: boolean }) {
  const [rows, setRows] = useState<ImportSummary[]>([]);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const pagination = useListPagination(rows);

  useEffect(() => {
    getImports().then(setRows).catch(() => setError('Không tải được lịch sử nhập.')).finally(() => setLoading(false));
  }, []);

  const body = loading ? <div className="card__body"><LoadingPanel /></div> : error ? <p className="text-danger">{error}</p> : rows.length ? (
    <>
    <div className="table-wrap list-scroll-region">
      <table className="table table--plain">
        <thead>
          <tr><th>Ngày</th><th>Nguồn</th><th>Khách mới</th><th>Trùng</th><th>Lỗi</th></tr>
        </thead>
        <tbody>
          {pagination.pageItems.map((row) => (
            <tr key={row.id} style={{ cursor: 'pointer' }} onClick={() => { window.location.assign(`/imports/${encodeURIComponent(row.id)}`); }}>
              <td>{formatDay(row.createdAt ?? undefined)}</td>
              <td>{sourceLabel(row.actor)}{row.rawUnavailable ? <div className="muted text-xs">Không còn dữ liệu gốc</div> : row.mapperError ? <div className="muted text-xs">Không đọc được dữ liệu</div> : null}</td>
              <td>{row.counts.added}</td>
              <td>{row.counts.duplicate}</td>
              <td>{row.counts.error}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
    <Pagination page={pagination.currentPage} pageSize={pagination.pageSize} total={rows.length} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />
    </>
  ) : <p className="muted" style={{ padding: 24 }}>Chưa có lần nhập nào.</p>;

  if (embedded) return <section className="card list-card">{body}</section>;
  return <AppShell title="Lịch sử nhập"><div className="page-body list-page"><section className="card list-card">{body}</section></div></AppShell>;
}
