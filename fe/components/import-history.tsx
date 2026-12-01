'use client';

import { useEffect, useState } from 'react';
import { ApiError, getImports, type ImportSummary } from '../lib/api';
import { formatDate, sourceLabel } from '../lib/presentation';
import { AppShell } from './app-shell';
import { EmptyState } from './ui';

export function ImportHistory({ embedded = false }: { embedded?: boolean }) {
  const [rows, setRows] = useState<ImportSummary[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    getImports().then(setRows).catch((cause) => {
      setError(cause instanceof ApiError ? cause.message : 'Không tải được lịch sử import.');
    });
  }, []);

  const body = (
        <section className="panel list-panel">
          {error ? <EmptyState title="Không tải được lịch sử" body={error} /> : rows.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>Ngày</th><th>Nguồn</th><th>Mã</th><th>Người gửi</th><th>Khách mới</th><th>Trùng</th><th>Lỗi</th></tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>{formatDate(row.createdAt ?? undefined)}</td>
                      <td><a className="row-link" href={`/imports/${encodeURIComponent(row.id)}`}>{sourceLabel(row.actor)}</a>{row.mapperError ? <span className="table-subtext">Không đọc được dữ liệu</span> : null}</td>
                      <td>{row.runId}</td>
                      <td>{row.submittedBy || '—'}</td>
                      <td>{row.counts.added}</td>
                      <td>{row.counts.duplicate}</td>
                      <td>{row.counts.error}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="crm-line">Chưa có lần nhập nào.</p>}
        </section>
  );

  if (embedded) return body;
  return <AppShell title="Lịch sử nhập">{body}</AppShell>;
}
