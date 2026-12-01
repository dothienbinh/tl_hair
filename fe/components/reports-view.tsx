'use client';

import { useEffect, useState } from 'react';
import { ApiError, getReport } from '../lib/api';
import { AppShell } from './app-shell';
import { EmptyState } from './ui';

export function ReportsView() {
  const [report, setReport] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getReport().then(setReport).catch((cause) => {
      setError(cause instanceof ApiError ? cause.message : 'Không tải được báo cáo.');
    });
  }, []);

  return (
    <AppShell eyebrow="Báo cáo" title="Số liệu tổng hợp">
      <div className="page-content">
        <section className="panel list-panel">
          {error ? <EmptyState title="Không tải được báo cáo" body={error} /> : (
            <pre className="raw-block">{report ? JSON.stringify(report, null, 2) : 'Đang tải…'}</pre>
          )}
        </section>
      </div>
    </AppShell>
  );
}
