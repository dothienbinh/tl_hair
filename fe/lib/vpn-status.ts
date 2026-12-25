export type VpnCheckResult = {
  vpn: boolean;
  reason?: string;
  client?: { ip?: string | null; org?: string | null };
};

export type VpnStatusView = {
  icon: "⏳" | "✅" | "❌";
  label: string;
  detail?: string;
  client?: string;
};

const reasonLabels: Record<string, string> = {
  ip_mismatch: "IP của bạn không khớp với IP VPN của máy chủ.",
  missing_client_ip: "Không nhận được IP của bạn từ Cloudflare.",
  invalid_client_ip: "IP nhận được từ Cloudflare không hợp lệ.",
  server_ip_unavailable: "Không xác định được IP công khai của máy chủ.",
};

export function vpnStatusView(
  state: "loading" | "result" | "error",
  result?: VpnCheckResult,
): VpnStatusView {
  if (state === "loading") return { icon: "⏳", label: "Đang kiểm tra VPN…" };
  if (state === "error" || !result || typeof result.vpn !== "boolean") {
    return { icon: "❌", label: "Không kiểm tra được VPN", detail: "Vui lòng thử lại." };
  }
  const client = [result.client?.ip, result.client?.org].filter(Boolean).join(" · ") || undefined;
  if (result.vpn) return { icon: "✅", label: "Đang qua VPN", client };
  return {
    icon: "❌",
    label: "Chưa qua VPN",
    detail: result.reason ? reasonLabels[result.reason] ?? result.reason : undefined,
    client,
  };
}
