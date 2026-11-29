import { BadRequestException } from '@nestjs/common';

export type ContentPeriodQuery = {
  date?: string;
  month?: string;
};

type CalendarParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_PATTERN = /^\d{4}-\d{2}$/;

export function getContentDateRange(query: ContentPeriodQuery, timeZone: string) {
  if (query.date && query.month) {
    throw new BadRequestException('Chỉ chọn lọc theo ngày hoặc theo tháng.');
  }

  const today = getCalendarDate(new Date(), timeZone);
  let startParts: CalendarParts;
  let endParts: CalendarParts;

  if (query.month) {
    if (!MONTH_PATTERN.test(query.month)) throw new BadRequestException('Tháng không hợp lệ.');
    const [year, month] = query.month.split('-').map(Number);
    if (month < 1 || month > 12) throw new BadRequestException('Tháng không hợp lệ.');
    startParts = { year, month, day: 1, hour: 0, minute: 0, second: 0 };
    endParts = month === 12
      ? { year: year + 1, month: 1, day: 1, hour: 0, minute: 0, second: 0 }
      : { year, month: month + 1, day: 1, hour: 0, minute: 0, second: 0 };
  } else {
    const date = query.date ?? `${today.year}-${pad(today.month)}-${pad(today.day)}`;
    if (!DATE_PATTERN.test(date)) throw new BadRequestException('Ngày không hợp lệ.');
    const [year, month, day] = date.split('-').map(Number);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== day) {
      throw new BadRequestException('Ngày không hợp lệ.');
    }
    startParts = { year, month, day, hour: 0, minute: 0, second: 0 };
    const next = new Date(Date.UTC(year, month - 1, day + 1));
    endParts = { year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate(), hour: 0, minute: 0, second: 0 };
  }

  return { start: zonedDateToUtc(startParts, timeZone), end: zonedDateToUtc(endParts, timeZone) };
}

function getCalendarDate(date: Date, timeZone: string) {
  const parts = getZonedParts(date, timeZone);
  return { year: parts.year, month: parts.month, day: parts.day };
}

function zonedDateToUtc(target: CalendarParts, timeZone: string) {
  const targetAsUtc = Date.UTC(target.year, target.month - 1, target.day, target.hour, target.minute, target.second);
  let guess = targetAsUtc;
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const actual = getZonedParts(new Date(guess), timeZone);
    const actualAsUtc = Date.UTC(actual.year, actual.month - 1, actual.day, actual.hour, actual.minute, actual.second);
    const adjustment = targetAsUtc - actualAsUtc;
    guess += adjustment;
    if (adjustment === 0) break;
  }
  return new Date(guess);
}

function getZonedParts(date: Date, timeZone: string): CalendarParts {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    year: Number(values.year),
    month: Number(values.month),
    day: Number(values.day),
    hour: Number(values.hour),
    minute: Number(values.minute),
    second: Number(values.second),
  };
}

function pad(value: number) {
  return String(value).padStart(2, '0');
}

