const DEFAULT_CHUNK_BYTES = 750_000;

export function importRawMaxBytes() {
  const raw = process.env.IMPORT_RAW_MAX_BYTES;
  const parsed = raw ? Number(raw) : 32 * 1024 * 1024;
  if (!Number.isFinite(parsed) || parsed < 1024) return 32 * 1024 * 1024;
  return Math.floor(parsed);
}

/** Splits a JSON string into BSON-safe chunks. Join them to restore the exact text. */
export function chunkText(text: string, maxBytes = DEFAULT_CHUNK_BYTES): string[] {
  if (!text) return [];
  const size = Math.max(1, maxBytes);
  const chunks: string[] = [];
  let start = 0;
  while (start < text.length) {
    let end = Math.min(text.length, start + size);
    while (end > start && Buffer.byteLength(text.slice(start, end)) > size) end -= 1;
    if (end === start) end = start + 1;
    const code = text.charCodeAt(end - 1);
    if (end < text.length && code >= 0xd800 && code <= 0xdbff) end -= 1;
    if (end === start) end = start + 1;
    chunks.push(text.slice(start, end));
    start = end;
  }
  return chunks;
}

export function joinChunks(chunks: readonly string[]) {
  return chunks.join('');
}
