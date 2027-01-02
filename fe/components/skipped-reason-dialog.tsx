"use client";
import { useEffect, useState } from "react";

export const LEAD_SKIP_REASONS = [
  "IG không tồn tại",
  "Whatsapp không tồn tại",
  "IG và Whatsapp không tồn tại",
  "Khác",
] as const;

export function SkippedReasonDialog({ onClose, onConfirm }: { onClose: () => void; onConfirm: (reason: string, note?: string) => Promise<void> }) {
  const [reason, setReason] = useState(""); const [note, setNote] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  useEffect(() => { const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape" && !busy) onClose(); }; window.addEventListener("keydown", closeOnEscape); return () => window.removeEventListener("keydown", closeOnEscape); }, [busy, onClose]);
  return <div className="lost-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}><section className="lost-dialog reason-sheet" role="dialog" aria-modal="true" aria-labelledby="skipped-dialog-title"><span className="sheet-grabber"/><header className="reason-sheet__header"><h2 id="skipped-dialog-title">Chuyển Bỏ qua</h2><button type="button" aria-label="Đóng" onClick={onClose}>×</button></header><fieldset className="reason-options"><legend>Lý do</legend>{LEAD_SKIP_REASONS.map((skipReason) => <label key={skipReason}><input type="radio" name="skip-reason" value={skipReason} checked={reason === skipReason} onChange={() => setReason(skipReason)}/><span>{skipReason}</span></label>)}</fieldset>{reason === "Khác" && <label className="lost-dialog__field">Ghi chú *<input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></label>}{error && <p className="lost-dialog__error">{error}</p>}<div className="lost-dialog__actions"><button className="lost-dialog__cancel" disabled={busy} onClick={onClose}>Hủy</button><button className="lost-dialog__confirm" disabled={!reason || (reason === "Khác" && !note.trim()) || busy} onClick={() => { setBusy(true); void onConfirm(reason, reason === "Khác" ? note.trim() : undefined).catch(() => setError("Không thể cập nhật trạng thái.")).finally(() => setBusy(false)); }}>Xác nhận</button></div></section></div>;
}
