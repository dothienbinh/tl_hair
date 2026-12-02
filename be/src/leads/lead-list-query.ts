export function normalizeLeadPage(limit?: number, skip?: number) {
  return {
    limit: Number.isFinite(limit) ? Math.min(Math.max(Math.floor(limit ?? 100), 1), 200) : 100,
    skip: Number.isFinite(skip) ? Math.max(Math.floor(skip ?? 0), 0) : 0,
  };
}
