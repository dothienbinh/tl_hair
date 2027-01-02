"use client";

import { useCallback, useEffect, useState } from "react";
import { request } from "../lib/api";
import { vpnStatusView, type VpnCheckResult } from "../lib/vpn-status";

export function VpnStatusControl() {
  const [state, setState] = useState<"loading" | "result" | "error">("loading");
  const [result, setResult] = useState<VpnCheckResult>();
  const [detailsOpen, setDetailsOpen] = useState(false);

  const check = useCallback(async () => {
    setState("loading");
    try {
      const response = await request<VpnCheckResult>("/api/vpn-check");
      if (!response || typeof response.vpn !== "boolean") throw new Error("Invalid VPN response");
      setResult(response);
      setState("result");
    } catch {
      setResult(undefined);
      setState("error");
    }
  }, []);

  useEffect(() => { void check(); }, [check]);

  const view = vpnStatusView(state, result);
  return (
    <div className="vpn-status" aria-live="polite">
      <div className="vpn-status__text">
        <strong>{view.icon} {view.label}</strong>
        {view.detail && <small>{view.detail}</small>}
        {view.client && <small>IP / ISP: {view.client}</small>}
      </div>
      <button type="button" className="vpn-status__button" onClick={() => void check()} disabled={state === "loading"}>
        {state === "loading" ? "Đang kiểm tra…" : "Kiểm tra VPN"}
      </button>
      <button type="button" className={`vpn-status__mobile-trigger ${view.label === "Chưa qua VPN" || state === "error" ? "is-error" : "is-ok"}`} onClick={() => setDetailsOpen(true)} aria-label={`Chi tiết VPN: ${view.label}`}>{view.label === "Đang qua VPN" ? "VPN ổn" : view.label}</button>
      {detailsOpen && <div className="lost-dialog-backdrop vpn-detail-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setDetailsOpen(false); }}><section className="lost-dialog vpn-detail-sheet" role="dialog" aria-modal="true" aria-label="Trạng thái VPN"><h2>Trạng thái VPN</h2><strong>{view.icon} {view.label}</strong>{view.detail && <p>{view.detail}</p>}{view.client && <p>IP / ISP: {view.client}</p>}<div className="lost-dialog__actions"><button className="lost-dialog__cancel" type="button" onClick={() => setDetailsOpen(false)}>Đóng</button><button className="lost-dialog__confirm" type="button" disabled={state === "loading"} onClick={() => void check()}>Kiểm tra VPN</button></div></section></div>}
    </div>
  );
}
