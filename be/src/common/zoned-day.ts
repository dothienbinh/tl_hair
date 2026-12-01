const DEFAULT_TIME_ZONE = 'Asia/Ho_Chi_Minh';

export function appTimeZone() {
  return process.env.APP_TIMEZONE || DEFAULT_TIME_ZONE;
}

export function zonedDateParts(date: Date, timeZone = appTimeZone()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day) };
}

export function zonedDateKey(date = new Date(), timeZone = appTimeZone()) {
  const parts = zonedDateParts(date, timeZone);
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`;
}

export function zonedMidnight(year: number, month: number, day: number, timeZone = appTimeZone()) {
  const target = Date.UTC(year, month - 1, day);
  let timestamp = target;
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(timestamp)).map(({ type, value }) => [type, value]));
    const represented = Date.UTC(
      Number(parts.year),
      Number(parts.month) - 1,
      Number(parts.day),
      Number(parts.hour),
      Number(parts.minute),
      Number(parts.second),
    );
    timestamp += target - represented;
  }
  return new Date(timestamp);
}

/** [start, end) covering the calendar day of `date` in the app time zone. */
export function zonedDayRange(date = new Date(), timeZone = appTimeZone()) {
  const today = zonedDateParts(date, timeZone);
  const tomorrow = new Date(Date.UTC(today.year, today.month - 1, today.day + 1));
  return {
    start: zonedMidnight(today.year, today.month, today.day, timeZone),
    end: zonedMidnight(tomorrow.getUTCFullYear(), tomorrow.getUTCMonth() + 1, tomorrow.getUTCDate(), timeZone),
  };
}

/** Date-only values are interpreted as app-time-zone midnights. `to` is exclusive. */
export function parseReportRange(from?: string, to?: string, now = new Date()) {
  const today = zonedDayRange(now);
  const start = from ? parseBoundary(from, 'start') : new Date(today.start.getTime() - 29 * 24 * 60 * 60 * 1000);
  const end = to ? parseBoundary(to, 'end') : today.end;
  if (!start || !end || start >= end) return undefined;
  return { start, end };
}

function parseBoundary(value: string, bound: 'start' | 'end') {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [year, month, day] = value.split('-').map(Number);
    const shifted = new Date(Date.UTC(year, month - 1, day + (bound === 'end' ? 1 : 0)));
    return zonedMidnight(
      bound === 'end' ? shifted.getUTCFullYear() : year,
      bound === 'end' ? shifted.getUTCMonth() + 1 : month,
      bound === 'end' ? shifted.getUTCDate() : day,
    );
  }
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? undefined : parsed;
}
