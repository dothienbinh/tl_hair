const test = require('node:test');
const assert = require('node:assert/strict');
const { readCache, writeCache, cachedRequest, cachedRequestFresh, invalidateCache, clearCache } = require('../lib/data-cache.mjs');

test('cache hit returns the cached value and indicates freshness', () => {
  clearCache();
  writeCache('lead', { id: 1 }, 100, 1000);
  assert.deepEqual(readCache('lead', 1050), { value: { id: 1 }, stale: false });
});

test('stale cache is shown immediately and replaced by background revalidation', async () => {
  clearCache();
  writeCache('report', 'old', 10, 1000);
  const seen = [];
  await cachedRequest('report', async () => 'new', { now: 1020, onValue: (value) => seen.push(value) });
  assert.deepEqual(seen, ['old', 'new']);
  assert.equal(readCache('report', 1020).value, 'new');
});

test('invalidate removes one cached entry', () => {
  clearCache();
  writeCache('lead:1', 1);
  invalidateCache('lead:1');
  assert.equal(readCache('lead:1'), undefined);
});

test('fresh request cache coalesces concurrent reads and avoids repeated fetches', async () => {
  clearCache();
  let calls = 0;
  const fetcher = async () => { calls += 1; await new Promise((resolve) => setTimeout(resolve, 5)); return { catalog: true }; };
  const [first, second] = await Promise.all([
    cachedRequestFresh('pricing:catalog', fetcher),
    cachedRequestFresh('pricing:catalog', fetcher),
  ]);
  assert.deepEqual(first, second);
  assert.equal(calls, 1);
  assert.deepEqual(await cachedRequestFresh('pricing:catalog', fetcher), first);
  assert.equal(calls, 1);
});
