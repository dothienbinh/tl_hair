const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");
const {
  statusLabel,
  holdHoursRemaining,
  kpiCounterText,
} = require("../lib/system-ui.mjs");
const presentationSource = fs.readFileSync(path.join(__dirname, "../lib/presentation.ts"), "utf8");
const presentationJs = ts.transpileModule(presentationSource, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const presentationExports = {};
new Function("exports", "require", presentationJs)(presentationExports, require);

test("formats report calendar dates without timezone shifting", () => {
  assert.equal(presentationExports.formatDateOnly("2026-11-07"), "07/11/2026");
});

test("keeps the mobile sidebar scrollable and renders its account menu outside the narrow sidebar", () => {
  const css = fs.readFileSync(path.join(__dirname, "../app/phase-two.css"), "utf8");
  const menuMobile = css.match(/@media\(max-width:720px\)\{\.sidebar__footer \.menu\{[^}]*\}\}/)?.[0];

  assert.match(css, /\.sidebar\{[^}]*overflow-x:hidden;overflow-y:auto/);
  assert.ok(menuMobile, "mobile account menu styles exist");
  assert.match(menuMobile, /position:fixed/);
  assert.match(menuMobile, /left:72px/);
  assert.match(menuMobile, /right:8px/);
  assert.match(menuMobile, /z-index:3300/);
  const desktopMenu = fs.readFileSync(path.join(__dirname, "../app/design-extra.css"), "utf8");
  assert.match(desktopMenu, /\.sidebar__footer \.menu\s*\{[^}]*left:\s*0;[^}]*right:\s*0;[^}]*bottom:\s*calc\(100% \+ 8px\);[^}]*top:\s*auto/);
});

test("renders customer notes after all detail sections", () => {
  const source = fs.readFileSync(path.join(__dirname, "../components/system-screens.tsx"), "utf8");
  const gridEnd = source.indexOf("        </div>\n        <section className=\"screen-card lead-note-card\">");
  const note = source.indexOf("<section className=\"screen-card lead-note-card\">");
  assert.notEqual(gridEnd, -1);
  assert.equal(note, gridEnd + "        </div>\n        ".length);
  assert.ok(source.lastIndexOf("<h2>Thay đổi trạng thái</h2>") < note);
  assert.ok(source.lastIndexOf("<h2>Khách trùng</h2>") < note);
});

test("lead conversation UI accepts actual occurrence time and labels later logging time", () => {
  const source = fs.readFileSync(path.join(__dirname, "../components/system-screens.tsx"), "utf8");
  assert.match(source, /Thời điểm thực tế/);
  assert.match(source, /<SharedDatePicker label="Ngày thực tế"/);
  assert.match(source, /type="time"/);
  assert.match(source, /occurredAt: new Date\(entryOccurredAt\)\.toISOString\(\)/);
  assert.match(source, /ghi lúc \{dateText\(m\.loggedAt\)\}/);
});

test("maps duplicate modes from legacy and canonical URL params", () => {
  const source = fs.readFileSync(path.join(__dirname, "../lib/duplicate-mode.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const helpers = {};
  new Function("exports", js)(helpers);
  const { duplicatesFromSearchParams, writeDuplicatesParam } = helpers;
  assert.equal(duplicatesFromSearchParams(new URLSearchParams()), "hide");
  assert.equal(duplicatesFromSearchParams(new URLSearchParams("duplicate=1")), "only");
  assert.equal(duplicatesFromSearchParams(new URLSearchParams("includeDuplicates=true")), "include");
  assert.equal(duplicatesFromSearchParams(new URLSearchParams("duplicates=only&duplicate=1")), "only");
  assert.equal(duplicatesFromSearchParams(new URLSearchParams("duplicates=include&duplicate=1")), "include");
  assert.equal(duplicatesFromSearchParams(new URLSearchParams("duplicates=invalid&duplicate=1")), "hide");
  assert.equal(writeDuplicatesParam(new URLSearchParams("duplicate=1&includeDuplicates=true"), "only").toString(), "duplicates=only");
  assert.equal(writeDuplicatesParam(new URLSearchParams("duplicates=include"), "hide").toString(), "");
});

test("counts active non-default lead filters and ignores the default sort", () => {
  const source = fs.readFileSync(path.join(__dirname, "../lib/lead-filter-count.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const helpers = {};
  new Function("exports", js)(helpers);
  const count = helpers.activeLeadFilterCount;
  const defaults = { status: "all", country: "all", market: "all", channel: "all", duplicates: "hide", includeDoNotContact: false, phoneReview: false };
  assert.equal(count(defaults), 0);
  assert.equal(count({ ...defaults, status: "contacted" }), 1);
  assert.equal(count({ ...defaults, country: "US", market: "US", channel: "ig", duplicates: "include", includeDoNotContact: true, phoneReview: true }), 6);
});

test("calculates waited days on Ho Chi Minh calendar dates around UTC midnight", () => {
  const source = fs.readFileSync(path.join(__dirname, "../lib/waited-days.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const helpers = {};
  new Function("exports", js)(helpers);
  assert.equal(helpers.daysWaited("2026-12-01T17:01:00.000Z", new Date("2026-12-02T16:59:00.000Z")), 0);
  assert.equal(helpers.waitedLabel("2026-12-01T17:01:00.000Z", new Date("2026-12-02T17:01:00.000Z")), "1 ngày");
  assert.equal(helpers.daysWaited("2026-12-02T17:01:00.000Z", new Date("2026-12-02T17:00:00.000Z")), 0);
});

test("parses and formats strict dd/mm/yyyy report dates", () => {
  const source = fs.readFileSync(path.join(__dirname, "../lib/report-date.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const helpers = {};
  new Function("exports", js)(helpers);
  assert.equal(helpers.parseReportDate("07/11/2026"), "2026-11-07");
  assert.equal(helpers.formatReportDate("2026-11-07"), "07/11/2026");
  assert.equal(helpers.parseReportDate("31/02/2026"), null);
  assert.equal(helpers.parseReportDate("7/11/2026"), null);
});

test("calculates quick report ranges in Ho Chi Minh time around UTC midnight", () => {
  const source = fs.readFileSync(path.join(__dirname, "../lib/report-date.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const helpers = {};
  new Function("exports", js)(helpers);
  const now = new Date("2026-12-31T17:30:00.000Z"); // 00:30 on Jan 1 in Ho Chi Minh City
  assert.deepEqual(helpers.quickReportRange("today", now), { from: "2027-01-01", to: "2027-01-01" });
  assert.deepEqual(helpers.quickReportRange("7", now), { from: "2026-12-26", to: "2027-01-01" });
  assert.deepEqual(helpers.quickReportRange("30", now), { from: "2026-12-03", to: "2027-01-01" });
  assert.deepEqual(helpers.quickReportRange("month", now), { from: "2027-01-01", to: "2027-01-01" });
});

test("maps the system statuses to Vietnamese badges including skipped", () => {
  assert.equal(statusLabel("new"), "Mới");
  assert.equal(statusLabel("contacted"), "Đã liên hệ");
  assert.equal(statusLabel("replied"), "Đã phản hồi");
  assert.equal(statusLabel("interested"), "Quan tâm");
  assert.equal(statusLabel("won"), "Thành công");
  assert.equal(statusLabel("lost"), "Không thành");
  assert.equal(statusLabel("skipped"), "Bỏ qua");
});

test("shows skipped reasons in lead status surfaces and requires a reason in the status dialog", () => {
  const system = fs.readFileSync(path.join(__dirname, "../components/system-screens.tsx"), "utf8");
  const board = fs.readFileSync(path.join(__dirname, "../components/leads-board.tsx"), "utf8");
  const dialog = fs.readFileSync(path.join(__dirname, "../components/skipped-reason-dialog.tsx"), "utf8");
  assert.match(system, /Lý do Bỏ qua: \{lead\.skipReason/);
  assert.match(board, /lead\.skipReason/);
  const reasons = dialog.match(/LEAD_SKIP_REASONS = \[([\s\S]*?)\] as const/)?.[1]
    .match(/"([^"]+)"/g)?.map((reason) => reason.slice(1, -1));
  assert.deepEqual(reasons, ["IG không tồn tại", "Whatsapp không tồn tại", "IG và Whatsapp không tồn tại", "Khác"]);
  assert.match(dialog, /LEAD_SKIP_REASONS\.map/);
  assert.match(dialog, /disabled=\{!reason \|\| \(reason === "Khác" && !note\.trim\(\)\)/);
});

test("shows a skipped lead in contacted tracking using its canonical contacted attribution", () => {
  const salesTracking = fs.readFileSync(path.join(__dirname, "../app/theo-doi-sales/page.tsx"), "utf8");
  assert.match(salesTracking, /\["contacted", "Sales đã tiếp cận"\]/);
  assert.match(salesTracking, /formatDate\(row\.contacted_at, true\)/);
  assert.match(salesTracking, /label="Nhắn lần đầu" value=\{stat\.contacted\}/);
  assert.match(salesTracking, /label="Bỏ qua" value=\{stat\.skipped\}/);
});

test("uses the shared date picker for report, seeding and saved quote date fields", () => {
  const system = fs.readFileSync(path.join(__dirname, "../components/system-screens.tsx"), "utf8");
  const pricing = fs.readFileSync(path.join(__dirname, "../components/pricing-screens.tsx"), "utf8");
  const picker = fs.readFileSync(path.join(__dirname, "../components/shared-date-picker.tsx"), "utf8");
  const content = fs.readFileSync(path.join(__dirname, "../components/content-hub.tsx"), "utf8");
  const salesTracking = fs.readFileSync(path.join(__dirname, "../app/theo-doi-sales/page.tsx"), "utf8");
  assert.match(system, /<SharedDatePicker label="Từ ngày"/);
  assert.match(system, /label="Ngày tick cần chỉnh"/);
  assert.match(system, /label="Ngày tương tác"/);
  assert.match(pricing, /<SharedDatePicker label="Từ ngày"/);
  assert.match(salesTracking, /skipped: "Bỏ qua"/);
  assert.match(content, /period-picker-calendar/);
  assert.doesNotMatch(content, /report-calendar__quick/);
  assert.match(system, /report-quick-ranges/);
  assert.doesNotMatch(picker, /report-calendar__quick/);
  for (const preset of ["Hôm nay", "7 ngày", "30 ngày", "Tháng này"]) assert.ok(system.includes(preset));
});

test("builds WhatsApp links only from canonical E.164 values", () => {
  const source = fs.readFileSync(path.join(__dirname, "../lib/channels.ts"), "utf8");
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText;
  const helpers = {};
  new Function("exports", js)(helpers);
  assert.equal(helpers.channelLinks({ phone: "0912 345 678" }).some((link) => link.key === "whatsapp"), false);
  assert.equal(helpers.channelLinks({ whatsapp: "0912 345 678", phoneE164: "+84912345678" }).find((link) => link.key === "whatsapp").href, "https://wa.me/84912345678");
  assert.equal(helpers.channelLinks({ whatsappE164: "+447911123456" }).find((link) => link.key === "whatsapp").href, "https://wa.me/447911123456");
  assert.equal(helpers.channelLinks({ phoneE164: "invalid", whatsappE164: "invalid" }).some((link) => link.key === "whatsapp"), false);
});

test("lead detail provides a permission-aware saved note editor", () => {
  const source = fs.readFileSync(path.join(__dirname, "../components/system-screens.tsx"), "utf8");
  const api = fs.readFileSync(path.join(__dirname, "../lib/api.ts"), "utf8");
  assert.match(source, /<h2>Ghi chú<\/h2>/);
  assert.match(source, /id="lead-note"[\s\S]*maxLength=\{5000\}/);
  assert.match(source, /disabled=\{readonly \|\| noteSaving\}/);
  assert.match(source, /noteSaveState === "saved" \? " · Đã lưu"/);
  assert.match(source, /Không lưu được ghi chú/);
  assert.match(api, /\/leads\/\$\{encodeURIComponent\(id\)\}\/note/);
});

test("lead detail renders saved pricing quotes, inbound warnings and cancelled order controls", () => {
  const source = fs.readFileSync(path.join(__dirname, "../components/system-screens.tsx"), "utf8");
  assert.match(source, /getLeadQuotes\(id\)/);
  assert.match(source, /quote\.quoteNumber/);
  assert.match(source, /result\.warning \?\? "Đã ghi nhận trao đổi\."/);
  assert.match(source, /cancelOrder\(id, order\._id, reason\)/);
  assert.match(source, /textDecoration: "line-through"/);
  assert.match(source, /Đã hủy/);
  assert.match(source, /Sao chép nội dung báo giá/);
  assert.match(source, /Tạo đơn từ báo giá/);
  assert.match(source, /Đánh dấu đã gửi/);
  assert.match(source, /Đã gửi báo giá, chờ khách/);
  assert.match(source, /Quốc gia/);
  assert.match(source, /lead\.canClaim \|\| lead\.inQueue/);
});

test("catalog settings use the main page scroll and keep both cards at natural height", () => {
  const componentSource = fs.readFileSync(path.join(__dirname, "../components/system-screens.tsx"), "utf8");
  const phaseTwoCss = fs.readFileSync(path.join(__dirname, "../app/phase-two.css"), "utf8");
  const templateSettings = componentSource.slice(componentSource.indexOf("function TemplateSettings("), componentSource.indexOf("function CatalogSettings("));

  assert.match(templateSettings, /className="screen-card template-settings-card"/);
  assert.match(componentSource, /className=\{`page-body list-page settings-page\$\{tab === "catalog" \? " settings-page--catalog" : ""\}[\s\S]*?`\}/);
  assert.match(phaseTwoCss, /\.main:has\(\.settings-page--catalog\)\{[^}]*overflow-x:hidden;overflow-y:auto/);
  assert.match(phaseTwoCss, /\.main:has\(\.settings-page--catalog\)>\.settings-page--catalog\{[^}]*flex:0 0 auto;min-height:max-content;overflow:visible/);
  assert.match(phaseTwoCss, /\.settings-page--catalog>\.template-settings-card,\.settings-page--catalog>\.catalog-settings\{[^}]*flex:0 0 auto;min-height:auto;overflow:visible/);
  assert.match(phaseTwoCss, /\.template-settings-card \.template-form textarea\{[^}]*max-height:35vh;overflow-y:auto/);
  assert.match(phaseTwoCss, /\.app\{height:auto;min-height:100vh;min-height:100dvh;overflow:visible\}/);
  assert.match(phaseTwoCss, /\.main\{height:auto;min-height:100vh;min-height:100dvh;overflow:visible\}/);
  assert.match(phaseTwoCss, /\.main:has\(\.list-page\)\{[^}]*overflow:hidden/);
  assert.match(templateSettings, /<button className="primary-button">Thêm mẫu<\/button>/);
  assert.match(templateSettings, /t\.active \? "Tắt mẫu" : "Bật mẫu"/);
  assert.match(templateSettings, /preview\.renderedBody \?\? preview\.body/);
  assert.match(componentSource, /function ContactInfoSettings\(/);
  assert.match(componentSource, /\["contact", "Thông tin liên hệ"\]/);
  assert.match(phaseTwoCss, /\.contact-info-form\{display:grid;gap:12px;max-width:620px/);
});

test("lead detail has template actions in normal flow and no template preview or modal", () => {
  const source = fs.readFileSync(path.join(__dirname, "../components/system-screens.tsx"), "utf8");
  const phaseTwoCss = fs.readFileSync(path.join(__dirname, "../app/phase-two.css"), "utf8");
  const detailStart = source.indexOf("export function SystemLeadDetail()");
  const detailEnd = source.indexOf("\nexport function ", detailStart + 1);
  const leadDetail = source.slice(detailStart, detailEnd);

  assert.match(leadDetail, /<div className="action-row lead-message-actions">[\s\S]*?aria-label="Chọn mẫu tin"[\s\S]*?Sao chép mẫu tin[\s\S]*?Đánh dấu đã DM/);
  assert.match(leadDetail, /<div className="page-body detail-page">/);
  assert.doesNotMatch(leadDetail, /template[^\n]*(preview|modal)|(preview|modal)[^\n]*template/i);
  assert.doesNotMatch(leadDetail, /className="[^"]*(?:modal-card|template-preview)[^"]*"/);
  assert.match(phaseTwoCss, /\.screen-card>\.history-row p\{[^}]*overflow-wrap:anywhere/);
  assert.match(phaseTwoCss, /\.main\{[^}]*overflow-y:auto/);
});

test("lead detail prevents outbound logs on lost leads and exposes recommended channel and quote message text", () => {
  const source = fs.readFileSync(path.join(__dirname, "../components/system-screens.tsx"), "utf8");
  const css = fs.readFileSync(path.join(__dirname, "../app/phase-two.css"), "utf8");
  assert.match(source, /<option value="inbound">Khách đã nhắn<\/option>/);
  assert.match(source, /<option value="outbound" disabled=\{lead\.status === "lost"\}>Đã nhắn khách<\/option>/);
  assert.match(source, /Khách đã Không thành, chỉ ghi được tin khách nhắn hoặc ghi chú\./);
  assert.match(source, /entryChannelManuallyChanged\.current = true/);
  assert.match(source, /!entryChannelManuallyChanged\.current && leadData\.recommendedChannel/);
  assert.match(source, /Kênh nên dùng:/);
  assert.match(source, /<details open><summary>Thêm nội dung tin báo giá \(không bắt buộc\)<\/summary>/);
  assert.match(css, /\.leads-table \.status-pill\.status-quoted\{[^}]*white-space:normal/);
  assert.match(source, /<div className="lead-status-stack">\s*<StatusBadge lead=\{lead\} \/>\s*\{lead\.awaitingQuoteReply && <span className="status-pill status-quoted">Đã gửi báo giá, chờ khách<\/span>\}/);
  assert.match(css, /\.leads-table td:nth-child\(6\)\{[^}]*white-space:normal!important/);
  assert.match(css, /\.leads-table \.status-pill\.status-quoted\{[^}]*display:block[^}]*overflow:visible/);
});

test("lead list filters by ISO code and displays Vietnamese country names", () => {
  const source = fs.readFileSync(path.join(__dirname, "../components/leads-board.tsx"), "utf8");
  assert.match(source, /lead\.countryInfo\?\.code !== country/);
  assert.match(source, /countryName\(item\)/);
  assert.match(source, /Đã gửi báo giá, chờ khách/);
});

test("customer country filter keeps ISO values and displays localized labels", () => {
  const source = fs.readFileSync(path.join(__dirname, "../components/system-screens.tsx"), "utf8");
  assert.match(source, /<option key=\{c\} value=\{c\}>\{countryName\(c\)\}<\/option>/);
  assert.match(source, /<option value="all">Tất cả quốc gia<\/option>/);
  assert.match(source, /Bạn không có quyền xem khách này\./);
  assert.match(source, /disabled=\{Boolean\(quote\.sentAt \|\| quote\.orderCreated\)\}/);
  assert.match(source, /Nội dung còn chỗ giữ trong ngoặc vuông/);
  assert.match(source, /const ownsLead = Boolean\(lead\?\.ownerId && lead\.ownerId === session\?\.id\)/);
  assert.match(source, /admin \|\| ownsLead/);
  assert.match(source, /disabled=\{!anyDirectionAllowed\}/);
  assert.match(source, /setEntryDirection\("outbound"\)/);
  assert.equal(presentationExports.countryName("US"), "Mỹ");
  assert.notEqual(presentationExports.countryName("MX"), "MX");
});

test("saved quote totals disclose shipping and the lead list uses the Vietnamese country label", () => {
  const quotes = fs.readFileSync(path.join(__dirname, "../components/pricing-screens.tsx"), "utf8");
  const leads = fs.readFileSync(path.join(__dirname, "../components/leads-board.tsx"), "utf8");
  assert.match(quotes, /Tổng \(gồm ship\)/);
  assert.match(quotes, /displayVietnamese\.of\(q\.snapshot\?\.result\?\.country/);
  assert.match(leads, /lead\.countryInfo\?\.code !== country/);
});

test("asset previews use relative URLs while Instagram image publishing keeps the absolute public URL", () => {
  const source = fs.readFileSync(path.join(__dirname, "../components/content-hub.tsx"), "utf8");
  const api = fs.readFileSync(path.join(__dirname, "../lib/api.ts"), "utf8");
  assert.match(api, /publicUrl\?: string/);
  assert.match(source, /selectedPostAsset\?\.publicUrl \?\? postImageUrl/);
});

test("computes remaining hold time in whole hours", () => {
  const now = Date.parse("2026-12-02T00:00:00Z");
  assert.equal(holdHoursRemaining("2026-12-02T01:01:00Z", now), 2);
  assert.equal(holdHoursRemaining("2026-12-01T23:00:00Z", now), 0);
});

test("formats the daily first-contact limit lock text", () => {
  assert.equal(kpiCounterText(20, 20), "Đã đạt 20/20 hôm nay");
});

test("translates customer categories and formats unknown imported values", () => {
  const { categoryLabel } = presentationExports;
  assert.equal(categoryLabel("Hair extensions supplier"), "Nhà cung cấp tóc nối");
  assert.equal(categoryLabel("hair extension supplier"), "Nhà cung cấp tóc nối");
  assert.equal(categoryLabel("Hair extension technician"), "Thợ nối tóc");
  assert.equal(categoryLabel("hair salon"), "Salon tóc");
  assert.equal(categoryLabel("Hair salon"), "Salon tóc");
  assert.equal(categoryLabel("Beauty salon"), "Salon làm đẹp");
  assert.equal(categoryLabel("Nail salon"), "Tiệm nail");
  assert.equal(categoryLabel("Beauty Product Supplier"), "Nhà cung cấp sản phẩm làm đẹp");
  assert.equal(presentationExports.countryName("unknown"), "Không rõ");
  assert.equal(presentationExports.sourceLabel("unknown"), "Không rõ");
  assert.equal(categoryLabel("salon"), "Salon tóc");
  assert.equal(categoryLabel("wig shop"), "Cửa hàng tóc giả");
  assert.equal(categoryLabel("wig_supplier"), "Nhà cung cấp tóc giả");
  assert.equal(categoryLabel("beauty_supply_store"), "Cửa hàng vật tư làm đẹp");
  assert.equal(categoryLabel("wholesaler/distributor"), "Nhà phân phối");
  assert.equal(categoryLabel("barber shop"), "Tiệm cắt tóc nam");
  assert.equal(categoryLabel("hair_tools_vendor"), "Hair Tools Vendor");
});

test("filters no-op status events and keeps real status changes", () => {
  const { filterStatusHistory, isNoOpStatusChange } = presentationExports;
  const events = [
    { from: "new", to: "new", at: "migration" },
    { from: "new", to: "contacted", at: "sent" },
    { to: "new", at: "created" },
    { fromStatus: "new", toStatus: "new", at: "alternate-migration" },
    { previous: "contacted", to: "replied", at: "alternate-change" },
  ];
  assert.deepEqual(filterStatusHistory(events), [events[1], events[4]]);
  assert.equal(isNoOpStatusChange({ from: "contacted", to: "contacted" }), true);
  assert.equal(isNoOpStatusChange({ from: "contacted", to: "replied" }), false);
});

test("stores and reads the last leads list URL, defaulting to /leads", () => {
  const helperSource = fs.readFileSync(path.join(__dirname, "../lib/leads-list-url.ts"), "utf8");
  const helperJs = ts.transpileModule(helperSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const helperExports = {};
  new Function("exports", "require", helperJs)(helperExports, require);
  const storage = new Map();
  const previousWindow = global.window;
  global.window = {
    sessionStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
    dispatchEvent: () => true,
  };
  try {
    assert.equal(helperExports.readLastLeadsListUrl(), "/leads");
    assert.equal(helperExports.saveLastLeadsListUrl("/leads?q=salon&status=contacted"), "/leads?q=salon&status=contacted");
    assert.equal(helperExports.readLastLeadsListUrl(), "/leads?q=salon&status=contacted");
    storage.set(helperExports.LAST_LEADS_LIST_URL_KEY, "/leads/123");
    assert.equal(helperExports.readLastLeadsListUrl(), "/leads");
  } finally {
    if (previousWindow === undefined) delete global.window;
    else global.window = previousWindow;
  }
});

test("saves and reads customer list scroll by URL, defaulting missing or invalid values to zero", () => {
  const helperSource = fs.readFileSync(path.join(__dirname, "../lib/scroll-restore.ts"), "utf8");
  const helperJs = ts.transpileModule(helperSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const helperExports = {};
  new Function("exports", "require", helperJs)(helperExports, require);
  const storage = new Map();
  const previousWindow = global.window;
  global.window = {
    sessionStorage: {
      getItem: (key) => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
    },
  };
  try {
    const element = { scrollTop: 428, scrollHeight: 1200, clientHeight: 600 };
    assert.equal(helperExports.readListScroll("/leads?q=salon"), 0);
    helperExports.saveListScroll("/leads?q=salon", element);
    assert.equal(helperExports.readListScroll("/leads?q=salon"), 428);
    assert.equal(helperExports.readListScroll("/leads"), 0);
    storage.set("leads-scroll:/leads?status=new", "not-a-number");
    assert.equal(helperExports.readListScroll("/leads?status=new"), 0);
  } finally {
    if (previousWindow === undefined) delete global.window;
    else global.window = previousWindow;
  }
});

test("restore does nothing when the URL has no stored scroll position", () => {
  const helperSource = fs.readFileSync(path.join(__dirname, "../lib/scroll-restore.ts"), "utf8");
  const helperJs = ts.transpileModule(helperSource, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
  }).outputText;
  const helperExports = {};
  new Function("exports", "require", helperJs)(helperExports, require);
  const previousWindow = global.window;
  global.window = { sessionStorage: { getItem: () => null, setItem: () => assert.fail("unexpected save") } };
  try {
    const element = { scrollTop: 37, scrollHeight: 1200, clientHeight: 600 };
    assert.equal(helperExports.restoreListScroll("/leads", element), false);
    assert.equal(element.scrollTop, 37);
  } finally {
    if (previousWindow === undefined) delete global.window;
    else global.window = previousWindow;
  }
});

test("shows remaining first-contact quota without going below zero", () => {
  const { remainingQuota, remainingQuotaText } = presentationExports;
  assert.equal(remainingQuota(7, 20), 13);
  assert.equal(remainingQuota(21, 20), 0);
  assert.equal(remainingQuotaText(7, 20), "Còn 13 khách cần DM hôm nay");
});

test("formats website domains and conversation actors for lead detail", async () => {
  const { websiteDomain, conversationActorLabel } = await import("../lib/lead-detail-helpers.mjs");
  assert.equal(websiteDomain("https://www.example.co.uk/about?ref=1"), "example.co.uk");
  assert.equal(websiteDomain("salon.example"), "salon.example");
  assert.equal(websiteDomain(""), "");
  assert.equal(conversationActorLabel("sales_bot"), "Bot sales");
  assert.equal(conversationActorLabel("search_bot"), "Bot tìm kiếm");
  assert.equal(conversationActorLabel("admin"), "Admin");
  assert.equal(conversationActorLabel("user", "Nguyễn An"), "Nguyễn An");
});

test("explains why a lead cannot be contacted", async () => {
  const { disabledContactReason } = await import("../lib/lead-detail-helpers.mjs");
  assert.equal(disabledContactReason({ doNotContact: true, canSell: true }), "Khách có cờ Không liên hệ");
  assert.equal(disabledContactReason({ canSell: false }), "Bạn chỉ có quyền xem");
  assert.equal(disabledContactReason({ canSell: true, heldByOther: true, holderLabel: "Linh" }), "Khách đang được giữ bởi Linh");
  assert.equal(disabledContactReason({ canSell: true }), "Nhận khách trước khi nhắn");
});
