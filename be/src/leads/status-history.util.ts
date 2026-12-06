type StatusChangeLike = {
  from?: unknown;
  to?: unknown;
  fromStatus?: unknown;
  toStatus?: unknown;
  previous?: unknown;
  status?: unknown;
};

function statusValue(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

export function isNoOpStatusChange(event: StatusChangeLike) {
  const from = statusValue(event.from ?? event.fromStatus ?? event.previous) || 'new';
  const to = statusValue(event.to ?? event.toStatus ?? event.status) || 'new';
  return from === to;
}
