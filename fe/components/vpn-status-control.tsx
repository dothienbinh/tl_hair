"use client";

import { useCallback, useEffect, useState } from "react";
import { request } from "../lib/api";
import { vpnStatusView, type VpnCheckResult } from "../lib/vpn-status";

export function VpnStatusControl() {
  const [state, setState] = useState<"loading" | "result" | "error">("loading");
  const [result, setResult] = useState<VpnCheckResult>();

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
    </div>
  );
}
