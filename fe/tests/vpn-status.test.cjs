const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../lib/vpn-status.ts"), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const helpers = {};
new Function("exports", "require", js)(helpers, require);

test("shows loading while the VPN check is pending", () => {
  assert.deepEqual(helpers.vpnStatusView("loading"), { icon: "⏳", label: "Đang kiểm tra VPN…" });
});

test("shows a successful VPN result with client IP and ISP", () => {
  assert.deepEqual(helpers.vpnStatusView("result", { vpn: true, client: { ip: "203.0.113.4", org: "Example ISP" } }), {
    icon: "✅", label: "Đang qua VPN", client: "203.0.113.4 · Example ISP",
  });
});

test("shows a failed result and a Vietnamese known reason", () => {
  assert.equal(helpers.vpnStatusView("result", { vpn: false, reason: "ip_mismatch" }).detail, "IP của bạn không khớp với IP VPN của máy chủ.");
  assert.equal(helpers.vpnStatusView("result", { vpn: false, reason: "other_reason" }).detail, "other_reason");
});

test("turns request errors and invalid data into a visible failure state", () => {
  assert.equal(helpers.vpnStatusView("error").icon, "❌");
  assert.equal(helpers.vpnStatusView("result", { vpn: "yes" }).icon, "❌");
});

test("renders the control for signed-in users and requests through the cookie-aware API client", () => {
  const shell = fs.readFileSync(path.join(__dirname, "../components/app-shell.tsx"), "utf8");
  const control = fs.readFileSync(path.join(__dirname, "../components/vpn-status-control.tsx"), "utf8");
  const api = fs.readFileSync(path.join(__dirname, "../lib/api.ts"), "utf8");
  assert.match(shell, /\{session && <VpnStatusControl \/>\}/);
  assert.match(control, /request<VpnCheckResult>\("\/api\/vpn-check"\)/);
  assert.match(control, /useEffect\(\(\) => \{ void check\(\); \}, \[check\]\)/);
  assert.match(api, /credentials:\s*"include"/);
});
