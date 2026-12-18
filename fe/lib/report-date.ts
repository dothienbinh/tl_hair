export type ReportDateRange = { from: string; to: string };

export function formatReportDate(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

export function parseReportDate(input: string): string | null {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(input.trim());
  if (!match) return null;
  const [, dayText, monthText, yearText] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return null;
  return `${yearText}-${monthText}-${dayText}`;
}

export function maskReportDate(input: string): string {
  const digits = input.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

function zonedDate(now: Date): { year: number; month: number; day: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(now);
  return Object.fromEntries(parts.filter((part) => part.type !== 'literal').map((part) => [part.type, Number(part.value)])) as { year: number; month: number; day: number };
}

const iso = (date: Date) => date.toISOString().slice(0, 10);

export function quickReportRange(preset: 'today' | '7' | '30' | 'month', now = new Date()): ReportDateRange {
  const { year, month, day } = zonedDate(now);
  const today = new Date(Date.UTC(year, month - 1, day));
  const end = iso(today);
  if (preset === 'today') return { from: end, to: end };
  if (preset === 'month') return { from: `${year}-${String(month).padStart(2, '0')}-01`, to: end };
  const days = preset === '7' ? 7 : 30;
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return { from: iso(start), to: end };
}
