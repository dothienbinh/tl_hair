export function readCache<T = unknown>(key: string, now?: number): { value: T; stale: boolean } | undefined;
export function writeCache<T>(key: string, value: T, ttl?: number, now?: number): T;
export function cachedRequest<T>(key: string, fetcher: () => Promise<T>, options?: { ttl?: number; onValue?: (value: T) => void; now?: number }): Promise<T>;
export function cachedRequestFresh<T>(key: string, fetcher: () => Promise<T>, options?: { ttl?: number; now?: number }): Promise<T>;
export function invalidateCache(key?: string): void;
export function invalidateCachePrefix(prefix: string): void;
export function clearCache(): void;
