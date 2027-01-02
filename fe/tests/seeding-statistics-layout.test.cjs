const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { currentVietnamMonth } = require("../lib/seeding-statistics.ts");

const read = (file) => fs.readFileSync(path.join(__dirname, "..", file), "utf8");

test("Seeding statistics has a month calendar, day details and read-only API endpoints", () => {
  const screen = read("components/system-screens.tsx");
  const api = read("lib/api.ts");
  const css = read("app/phase-two.css");
  assert.match(screen, /Thống kê/);
  assert.match(screen, /Tháng trước/);
  assert.match(screen, /statisticsDays/);
  assert.match(screen, /openStatisticsDay/);
  assert.match(screen, /aria-label=\{`Tick ngày \$\{statisticsDay\}`\}/);
  assert.match(screen, /row\.postLinks\.map/);
  assert.match(screen, /row\.userName/);
  assert.match(screen, /Asia\/Ho_Chi_Minh/);
  assert.match(api, /seeding\/statistics\/month/);
  assert.match(api, /seeding\/statistics\/day/);
  assert.match(css, /seeding-calendar-days/);
  assert.match(css, /seeding-statistics-modal/);
});

test("opening Seeding statistics resets to the current Vietnam month and closes day details", () => {
  const screen = read("components/system-screens.tsx");
  assert.match(screen, /const openStatistics = \(\) => \{[\s\S]*?setStatisticsMonth\(currentVietnamMonth\(\)\);[\s\S]*?setStatisticsDay\(null\);[\s\S]*?setStatisticsOpen\(true\);/);
  assert.match(screen, /onClick=\{openStatistics\}>Thống kê/);
  assert.equal(currentVietnamMonth(new Date("2026-12-31T18:00:00Z")), "2027-01");
  assert.equal(currentVietnamMonth(new Date("2026-06-30T16:59:59Z")), "2026-06");
});

test("shared shell lets tall pages scroll while preserving the template list and mobile sidebar scrolling", () => {
  const css = read("app/phase-two.css");
  assert.match(css, /\.app\{height:auto;min-height:100vh;min-height:100dvh;overflow:visible\}/);
  assert.match(css, /\.main\{height:auto;min-height:100vh;min-height:100dvh;overflow:visible\}/);
  assert.match(css, /\.main:has\(\.list-page\)/);
  assert.match(css, /\.sidebar\{[^}]*overflow-y:auto/);
});

test("page list scroll regions chain wheel and touch gestures to the document", () => {
  const css = read("app/phase-two.css");
  assert.match(css, /\.list-scroll-region:not\(\.modal-list-region\),\.settings-row-list\{overscroll-behavior:auto\}/);
  assert.match(css, /\.modal-list-region\{[^}]*flex:1/);
  assert.match(css, /\.seeding-statistics-modal\{[^}]*overscroll-behavior:contain/);
});

test("page table regions do not trap sticky headers while modal tables retain vertical scrolling", () => {
  const css = read("app/phase-two.css");
  assert.match(css, /\.list-scroll-region thead th\{position:sticky;top:0/);
  assert.match(css, /\.table-wrap\.list-scroll-region:not\(\.modal-list-region\)\{overflow-y:clip\}/);
  assert.match(css, /\.list-scroll-region\{[^}]*overflow:auto/);
});

test("VPN detail header has separate normal-flow rows and mobile sidebar scrolls", () => {
  const shell = read("components/app-shell.tsx");
  const css = read("app/phase-two.css");
  assert.match(shell, /page-header--detail/);
  assert.match(css, /\.page-header--detail\{[^}]*flex-direction:column/);
  assert.match(css, /\.page-header--detail \.vpn-status\{[^}]*align-self:flex-end/);
  assert.match(css, /\.sidebar\{[^}]*height:100dvh[^}]*overflow-y:auto/);
  assert.match(css, /env\(safe-area-inset-bottom\)/);
});

test("settings screen includes the shared logout API and login redirect", () => {
  const screen = read("components/system-screens.tsx");
  assert.match(screen, /import[\s\S]*?logout,[\s\S]*?from "\.\.\/lib\/api"/);
  assert.match(screen, /className="settings-logout"[\s\S]*?logout\(\)[\s\S]*?window\.location\.assign\("\/login"\)/);
});
