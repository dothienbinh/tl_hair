const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../lib/dashboard-helpers.ts"), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const helpers = {};
new Function("exports", js)(helpers);

test("shows the first-contact quota only to roles allowed by the backend", () => {
  assert.equal(helpers.canViewFirstContactQuota("admin"), true);
  assert.equal(helpers.canViewFirstContactQuota("sales_lead"), true);
  assert.equal(helpers.canViewFirstContactQuota("viewer"), false);
  assert.equal(helpers.canViewFirstContactQuota("lead_finder"), false);
  assert.equal(helpers.canViewFirstContactQuota("reporter"), false);
});

test("a quota request failure degrades without rejecting dashboard data", async () => {
  assert.equal(await helpers.loadOptionalQuota(async () => { throw new Error("403"); }), undefined);
  assert.deepEqual(await helpers.loadOptionalQuota(async () => ({ used: 2, limit: 10 })), { used: 2, limit: 10 });
});

test("a geo request failure degrades to the dashboard block", async () => {
  assert.equal(await helpers.loadOptionalGeo(async () => { throw new Error("403"); }), undefined);
  assert.deepEqual(await helpers.loadOptionalGeo(async () => ({ byCountry: [], byCity: [] })), { byCountry: [], byCity: [] });
});
