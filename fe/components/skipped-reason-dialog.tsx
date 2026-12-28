"use client";
import { useState } from "react";

export const LEAD_SKIP_REASONS = [
  "IG không tồn tại",
  "Whatsapp không tồn tại",
  "IG và Whatsapp không tồn tại",
  "Khác",
] as const;

export function SkippedReasonDialog({ onClose, onConfirm }: { onClose: () => void; onConfirm: (reason: string, note?: string) => Promise<void> }) {
  const [reason, setReason] = useState(""); const [note, setNote] = useState(""); const [busy, setBusy] = useState(false); const [error, setError] = useState("");
  return <div className="lost-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}><section className="lost-dialog" role="dialog" aria-modal="true" aria-labelledby="skipped-dialog-title"><h2 id="skipped-dialog-title">Chuyển Bỏ qua</h2><label className="lost-dialog__field">Lý do<select value={reason} onChange={(e) => setReason(e.target.value)}><option value="">Chọn lý do</option>{LEAD_SKIP_REASONS.map((skipReason) => <option key={skipReason}>{skipReason}</option>)}</select></label>{reason === "Khác" && <label className="lost-dialog__field">Ghi chú<input value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} /></label>}{error && <p className="lost-dialog__error">{error}</p>}<div className="lost-dialog__actions"><button className="lost-dialog__cancel" disabled={busy} onClick={onClose}>Hủy</button><button className="lost-dialog__confirm" disabled={!reason || (reason === "Khác" && !note.trim()) || busy} onClick={() => { setBusy(true); void onConfirm(reason, reason === "Khác" ? note.trim() : undefined).catch(() => setError("Không thể cập nhật trạng thái.")).finally(() => setBusy(false)); }}>Xác nhận</button></div></section></div>;
}
