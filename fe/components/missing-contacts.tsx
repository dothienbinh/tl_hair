'use client';

import { useEffect, useState } from 'react';
import { ApiError, getMissingContacts, type Lead } from '../lib/api';
import { AppShell } from './app-shell';
import { EmptyState, Pagination, StatusBadge, useListPagination } from './ui';

type Row = Lead & { missingWhatsapp?: boolean; missingInstagram?: boolean };

export function MissingContacts() {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');
  const pagination = useListPagination(rows);

  useEffect(() => {
    getMissingContacts().then(setRows).catch((cause) => {
      setError(cause instanceof ApiError ? cause.message : 'Không tải được danh sách thiếu liên hệ.');
    });
  }, []);

  return (
    <AppShell eyebrow="Tìm lead" title="Thiếu WhatsApp hoặc Instagram">
      <div className="page-body list-page">
        <section className="panel list-panel list-card">
          {error ? <EmptyState title="Không tải được" body={error} /> : rows.length ? (
            <>
            <div className="table-wrap list-scroll-region">
              <table>
                <thead><tr><th>LEAD</th><th>TRẠNG THÁI</th><th>THIẾU</th><th>ĐÃ CÓ</th></tr></thead>
                <tbody>
                  {pagination.pageItems.map((lead) => (
                    <tr key={lead._id}>
                      <td><a className="row-link" href={`/leads/${encodeURIComponent(lead._id)}`}>{lead.businessName}</a></td>
                      <td><StatusBadge status={lead.status} /></td>
                      <td>{[lead.missingWhatsapp ? 'WhatsApp' : '', lead.missingInstagram ? 'Instagram' : ''].filter(Boolean).join(', ')}</td>
                      <td>{lead.phoneE164 || lead.websiteDomain || lead.placeId || '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={pagination.currentPage} pageSize={pagination.pageSize} total={rows.length} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />
            </>
          ) : <EmptyState title="Không còn khách Mới thiếu liên hệ" body="Lead finder bổ sung WhatsApp hoặc Instagram khi trạng thái còn Mới." />}
        </section>
      </div>
    </AppShell>
  );
}
