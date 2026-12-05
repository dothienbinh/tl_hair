'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { getCrawlHistory, type CrawlHistory } from '../lib/api';
import { formatDate, formatNumber, statusLabel } from '../lib/presentation';
import { AppShell } from './app-shell';
import { Pagination, useListPagination } from './ui';

export function CrawlHistoryBoard() {
  const [history, setHistory] = useState<CrawlHistory[]>([]);
  const [isDemo, setIsDemo] = useState(false);
  const [error, setError] = useState('');
  const pagination = useListPagination(history);
  const load = useCallback(async () => {
    try {
      const result = await getCrawlHistory();
      setHistory(result.data);
      setIsDemo(result.isDemo);
      setError('');
    } catch {
      setError('Không tải được lịch sử thu thập.');
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const totals = useMemo(() => history.reduce(
    (summary, item) => ({
      runs: summary.runs + 1,
      total: summary.total + item.totalFound,
      newLeads: summary.newLeads + item.newLeads,
      existing: summary.existing + item.existingLeads,
    }),
    { runs: 0, total: 0, newLeads: 0, existing: 0 },
  ), [history]);

  return <AppShell title="Lịch sử thu thập" actions={<button className="btn btn--secondary btn--sm" type="button" onClick={() => void load()}>Làm mới</button>}>
    <div className="page-body list-page">
      {error && <p className="text-danger">{error}</p>}
      {isDemo && <p className="muted text-sm">Đang hiển thị dữ liệu mẫu.</p>}
      <section className="grid-4">
        <article className="card stat"><span className="stat__label">Lần thu thập</span><strong className="stat__value">{formatNumber(totals.runs)}</strong></article>
        <article className="card stat"><span className="stat__label">Kết quả</span><strong className="stat__value">{formatNumber(totals.total)}</strong></article>
        <article className="card stat"><span className="stat__label">Khách mới</span><strong className="stat__value">{formatNumber(totals.newLeads)}</strong></article>
        <article className="card stat"><span className="stat__label">Đã có</span><strong className="stat__value">{formatNumber(totals.existing)}</strong></article>
      </section>
      <section className="card list-card">
        {history.length ? <><div className="table-wrap list-scroll-region"><table className="table table--plain"><thead><tr><th>Thời gian</th><th>Từ khóa</th><th>Trạng thái</th><th>Kết quả</th><th>Khách mới</th><th>Đã có</th></tr></thead><tbody>
          {pagination.pageItems.map((item) => <tr key={item._id}>
            <td>{formatDate(item.startedAt)}</td>
            <td className="cell-wrap">{item.searchStringsArray.length ? item.searchStringsArray.join(' · ') : 'Từ khóa mặc định'}</td>
            <td><span className={`badge badge--${item.status}`}>{statusLabel(item.status)}</span></td>
            <td>{formatNumber(item.totalFound)}</td>
            <td>{formatNumber(item.newLeads)}</td>
            <td>{formatNumber(item.existingLeads)}</td>
          </tr>)}
        </tbody></table></div><Pagination page={pagination.currentPage} pageSize={pagination.pageSize} total={history.length} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} /></> : <p className="card__body muted">Chưa có lần thu thập nào.</p>}
      </section>
    </div>
  </AppShell>;
}
