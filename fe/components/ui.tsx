'use client';

import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { statusLabel } from '../lib/presentation';

export type ToastVariant = 'red' | 'green' | 'yellow';

function inferToastVariant(message: string): ToastVariant {
  const normalized = message.toLowerCase();
  if (/đạt giới hạn|không có lead mới|nhập ít nhất|dữ liệu mẫu|chưa có/.test(normalized)) return 'yellow';
  if (/không thể|không tải được|không lưu được|không tìm thấy|thất bại|lỗi|error|failed/.test(normalized)) return 'red';
  if (/đã |thành công|đã được/.test(normalized)) return 'green';
  return 'yellow';
}

export function Toast({ message, variant, onClose, duration = 5000 }: { message: string; variant?: ToastVariant; onClose?: () => void; duration?: number }) {
  const [visible, setVisible] = useState(Boolean(message));
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    setVisible(Boolean(message));
    if (!message || duration <= 0) return;
    const timeout = window.setTimeout(() => {
      setVisible(false);
      onCloseRef.current?.();
    }, duration);
    return () => window.clearTimeout(timeout);
  }, [message, duration]);

  if (!message || !visible) return null;
  const color = variant ?? inferToastVariant(message);
  const icon = color === 'red' ? '!' : color === 'green' ? '✓' : 'ⓘ';
  return <div className={`toast-notice toast-${color}`} role={color === 'red' ? 'alert' : 'status'} aria-live={color === 'red' ? 'assertive' : 'polite'}>
    <span className="toast-icon" aria-hidden="true">{icon}</span>
    <span>{message}</span>
    <button aria-label="Đóng thông báo" onClick={() => { setVisible(false); onClose?.(); }}>×</button>
  </div>;
}

export function LoadingPanel() {
  return (
    <div aria-busy="true" aria-label="Đang tải" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="grid-4">{Array.from({ length: 4 }, (_, index) => <div className="skeleton card" key={index} />)}</div>
      <div className="card card__body" style={{ display: 'grid', gap: 12 }}>
        {Array.from({ length: 6 }, (_, index) => <div className="skeleton skeleton--line" key={index} />)}
      </div>
    </div>
  );
}

export function StatusBadge({ status }: { status?: string }) {
  return <span className={`status status-${status ?? 'unknown'}`}>{statusLabel(status)}</span>;
}

export function SectionTitle({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return <div className="section-title"><div><h2>{title}</h2>{hint && <p>{hint}</p>}</div>{action}</div>;
}

export function EmptyState({ title, body }: { title: string; body: string }) {
  return <div className="empty-state"><div>◌</div><strong>{title}</strong><p>{body}</p></div>;
}

export const PAGE_SIZE_OPTIONS = [30, 50, 100, 200] as const;

export function useListPagination<T>(items: T[], initialPageSize = 30) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const pageCount = Math.max(1, Math.ceil(items.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageItems = items.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const changePageSize = (size: number) => {
    setPageSize(PAGE_SIZE_OPTIONS.includes(size as (typeof PAGE_SIZE_OPTIONS)[number]) ? size : 30);
    setPage(1);
  };
  return { page, pageSize, pageCount, currentPage, pageItems, setPage, setPageSize: changePageSize };
}

export function Pagination({ page, pageSize, total, onPageChange, onPageSizeChange }: { page: number; pageSize: number; total: number; onPageChange: (page: number) => void; onPageSizeChange?: (pageSize: number) => void }) {
  if (total <= 0) return null;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const firstItem = Math.min((page - 1) * pageSize + 1, total);
  const lastItem = Math.min(page * pageSize, total);
  return <div className="pagination"><small>Hiển thị {firstItem}–{lastItem} / {total}</small><div>{onPageSizeChange && <label className="pagination__size">Số dòng<select aria-label="Số dòng mỗi trang" value={pageSize} onChange={(event) => onPageSizeChange(Number(event.target.value))}>{PAGE_SIZE_OPTIONS.map((size) => <option key={size} value={size}>{size}</option>)}</select></label>}<button className="outline-button" disabled={page <= 1} onClick={() => onPageChange(page - 1)}>Trước</button><span>Trang {page} / {pageCount}</span><button className="outline-button" disabled={page >= pageCount} onClick={() => onPageChange(page + 1)}>Tiếp</button></div></div>;
}
