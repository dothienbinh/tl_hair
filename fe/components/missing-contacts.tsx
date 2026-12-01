'use client';

import { useEffect, useState } from 'react';
import { ApiError, getMissingContacts, type Lead } from '../lib/api';
import { AppShell } from './app-shell';
import { EmptyState, StatusBadge } from './ui';

type Row = Lead & { missingWhatsapp?: boolean; missingInstagram?: boolean };

export function MissingContacts() {
  const [rows, setRows] = useState<Row[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    getMissingContacts().then(setRows).catch((cause) => {
      setError(cause instanceof ApiError ? cause.message : 'Không tải được danh sách thiếu liên hệ.');
    });
  }, []);

  return (
    <AppShell eyebrow="Tìm lead" title="Thiếu WhatsApp hoặc Instagram">
      <div className="page-content">
        <section className="panel list-panel">
          {error ? <EmptyState title="Không tải được" body={error} /> : rows.length ? (
            <div className="table-wrap">
              <table>
                <thead><tr><th>LEAD</th><th>TRẠNG THÁI</th><th>THIẾU</th><th>ĐÃ CÓ</th></tr></thead>
                <tbody>
                  {rows.map((lead) => (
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
          ) : <EmptyState title="Không còn lead new/qualified thiếu liên hệ" body="Lead finder bổ sung WhatsApp hoặc Instagram khi trạng thái còn new hoặc qualified." />}
        </section>
      </div>
    </AppShell>
  );
}
