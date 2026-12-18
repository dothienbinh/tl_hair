const WAIT_TIME_ZONE = 'Asia/Ho_Chi_Minh';

function localCalendarDay(date: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: WAIT_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day));
}

export function daysWaited(createdAt?: string | Date | null, now: Date = new Date()) {
  if (!createdAt) return 0;
  const created = new Date(createdAt);
  if (Number.isNaN(created.getTime())) return 0;
  return Math.max(0, Math.floor((localCalendarDay(now) - localCalendarDay(created)) / 86_400_000));
}

export function waitedLabel(createdAt?: string | Date | null, now: Date = new Date()) {
  const days = daysWaited(createdAt, now);
  return days === 0 ? 'Hôm nay' : `${days} ngày`;
}
