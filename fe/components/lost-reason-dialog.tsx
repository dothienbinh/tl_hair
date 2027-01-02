'use client';

import { useEffect, useState } from 'react';
import { getSystemSettings } from '../lib/api';
import { lostReasonOptions } from '../lib/lead-detail-helpers.mjs';

const DEFAULT_REASONS = ['Không phản hồi', 'Không có nhu cầu', 'Giá không phù hợp', 'Đã có nhà cung cấp', 'Sai đối tượng', 'Khác'];

export function LostReasonDialog({
  onClose,
  onConfirm,
  noOutbound = false,
}: {
  onClose: () => void;
  onConfirm: (reason: string, note?: string) => void | Promise<void>;
  noOutbound?: boolean;
}) {
  const [reasons, setReasons] = useState(DEFAULT_REASONS);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    void getSystemSettings().then((settings) => {
      const items = settings.lostReasons?.items;
      if (active && Array.isArray(items) && items.length) {
        const configured = items.filter((item): item is string => typeof item === 'string' && Boolean(item.trim()));
        if (configured.length) setReasons(configured);
      }
    }).catch(() => undefined);
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) onClose(); };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [busy, onClose]);

  const options = lostReasonOptions(noOutbound, reasons);
  const canConfirm = options.includes(reason) && (reason !== 'Khác' || Boolean(note.trim())) && !busy;

  async function confirm() {
    if (!canConfirm) return;
    setBusy(true);
    setError('');
    try {
      await onConfirm(reason, reason === 'Khác' ? note.trim() : undefined);
    } catch {
      setError('Không thể cập nhật trạng thái.');
      setBusy(false);
    }
  }

  return (
    <div className="lost-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section className="lost-dialog reason-sheet" role="dialog" aria-modal="true" aria-labelledby="lost-dialog-title">
        <span className="sheet-grabber"/><header className="reason-sheet__header"><h2 id="lost-dialog-title">Chuyển Không thành</h2><button type="button" aria-label="Đóng" onClick={onClose}>×</button></header>
        {noOutbound && <p className="muted">Chưa nhắn khách: chỉ chọn “Sai đối tượng” hoặc “Khác” (cần ghi chú).</p>}
        <label className="lost-dialog__field">
          <span>Lý do *</span>
          <span className="reason-options">{options.map((item) => <label key={item}><input type="radio" name="lost-reason" value={item} checked={reason===item} onChange={() => setReason(item)}/><span>{item}</span></label>)}</span>
        </label>
        {reason === 'Khác' && (
          <label className="lost-dialog__field">
            <span>Ghi chú</span>
            <textarea value={note} onChange={(event) => setNote(event.target.value)} rows={3} placeholder="Nhập ghi chú lý do" />
          </label>
        )}
        {error && <p className="lost-dialog__error">{error}</p>}
        <div className="lost-dialog__actions">
          <button type="button" className="lost-dialog__cancel" disabled={busy} onClick={onClose}>Hủy</button>
          <button type="button" className="lost-dialog__confirm" disabled={!canConfirm} onClick={() => void confirm()}>{busy ? 'Đang lưu…' : 'Xác nhận'}</button>
        </div>
      </section>
    </div>
  );
}
