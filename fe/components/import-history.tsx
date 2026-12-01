'use client';

import { useEffect, useState } from 'react';
import { ApiError, getImports, type ImportSummary } from '../lib/api';
import { formatDate } from '../lib/presentation';
import { AppShell } from './app-shell';
import { EmptyState } from './ui';

export function ImportHistory() {
  const [rows, setRows] = useState<ImportSummary[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    getImports().then(setRows).catch((cause) => {
      setError(cause instanceof ApiError ? cause.message : 'Không tải được lịch sử import.');
    });
  }, []);

  return (
    <AppShell eyebrow="Dữ liệu thô" title="Lịch sử import">
      <div className="page-content">
        <section className="panel list-panel">
          {error ? <EmptyState title="Không tải được import" body={error} /> : rows.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr><th>NGÀY</th><th>ACTOR</th><th>RUN</th><th>NGƯỜI GỬI</th><th>THÊM</th><th>TRÙNG</th><th>LỖI</th></tr>
                </thead>
                <tbody>
                  {rows.map((row) => (
                    <tr key={row.id}>
                      <td>{formatDate(row.createdAt ?? undefined)}</td>
                      <td><a className="row-link" href={`/imports/${encodeURIComponent(row.id)}`}>{row.actor}</a>{row.mapperError ? <span className="table-subtext">{row.mapperError}</span> : null}</td>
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
          ) : <EmptyState title="Chưa có import" body="Bot lead finder gửi raw Apify vào POST /imports. Mỗi lần gửi là một dòng ở đây." />}
        </section>
      </div>
    </AppShell>
  );
}
