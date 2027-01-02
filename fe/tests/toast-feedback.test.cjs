const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const ts = require("typescript");

const source = fs.readFileSync(path.join(__dirname, "../lib/toast-feedback.ts"), "utf8");
const js = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText;
const helpers = {};
new Function("exports", "require", js)(helpers, require);

test("selects success messages and extracts meaningful backend errors", async () => {
  const notices = [];
  const result = await helpers.runMutation(async () => 7, { success: (value) => `Saved ${value}` }, (notice) => notices.push(notice));
  assert.equal(result, 7);
  assert.deepEqual(notices, [{ kind: "success", message: "Saved 7" }]);
  assert.equal(helpers.backendErrorMessage({ status: 400, message: "Email đã tồn tại." }), "Email đã tồn tại.");
  assert.equal(helpers.backendErrorMessage({ status: 503, message: "database unavailable" }), helpers.GENERIC_ERROR_MESSAGE);
  assert.equal(helpers.backendErrorMessage(new Error("fetch failed")), null);
});

test("does not toast on 401 or background loads and uses generic errors for network failures", async () => {
  const notices = [];
  const notify = (notice) => notices.push(notice);
  await assert.rejects(helpers.runMutation(async () => { throw { status: 401, message: "Unauthorized" }; }, { success: "Đã lưu" }, notify));
  await assert.rejects(helpers.runMutation(async () => { throw new Error("offline"); }, { success: "Đã lưu", background: true }, notify));
  assert.deepEqual(notices, []);
  await assert.rejects(helpers.runMutation(async () => { throw new Error("offline"); }, {}, notify));
  assert.deepEqual(notices, [{ kind: "error", message: helpers.GENERIC_ERROR_MESSAGE }]);
});

test("mounts the toast provider in the root app tree", () => {
  const layout = fs.readFileSync(path.join(__dirname, "../app/layout.tsx"), "utf8");
  const provider = fs.readFileSync(path.join(__dirname, "../components/toast-provider.tsx"), "utf8");
  assert.match(layout, /<ToastProvider>[\s\S]*<AuthGate>[\s\S]*<\/ToastProvider>/);
  assert.match(provider, /role="alert"|variant=\{notice\.kind === "error" \? "red"/);
  assert.match(provider, /duration=\{notice\.kind === "error" \? 6000 : 3000\}/);
});
