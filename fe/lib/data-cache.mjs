const cache = new Map();
const pending = new Map();

export function readCache(key, now = Date.now()) {
  const entry = cache.get(key);
  return entry ? { value: entry.value, stale: now - entry.updatedAt > entry.ttl } : undefined;
}

export function writeCache(key, value, ttl = 30_000, now = Date.now()) {
  cache.set(key, { value, ttl, updatedAt: now });
  return value;
}

export async function cachedRequest(key, fetcher, options = {}) {
  const { ttl = 30_000, onValue = () => {}, now = Date.now() } = options;
  const cached = readCache(key, now);
  if (cached) onValue(cached.value);
  const value = await fetcher();
  writeCache(key, value, ttl, now);
  onValue(value);
  return value;
}

export async function cachedRequestFresh(key, fetcher, options = {}) {
  const { ttl = 30_000, now = Date.now() } = options;
  const cached = readCache(key, now);
  if (cached && !cached.stale) return cached.value;
  if (pending.has(key)) return pending.get(key);
  const request = Promise.resolve().then(fetcher).then((value) => writeCache(key, value, ttl));
  pending.set(key, request);
  try { return await request; }
  finally { if (pending.get(key) === request) pending.delete(key); }
}

export function invalidateCache(key) {
  if (key === undefined) { cache.clear(); pending.clear(); }
  else { cache.delete(key); pending.delete(key); }
}

export function invalidateCachePrefix(prefix) {
  for (const key of cache.keys()) if (key.startsWith(prefix)) cache.delete(key);
  for (const key of pending.keys()) if (key.startsWith(prefix)) pending.delete(key);
}

export function clearCache() { cache.clear(); }
