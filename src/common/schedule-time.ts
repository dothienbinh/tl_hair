import { BadRequestException } from '@nestjs/common';

type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; second: number };

export function resolveScheduledAt(value: string | undefined, timeZone: string, defaultHour = 19) {
  if (value) {
    const localPartsMatch = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
    let date: Date;
    let parts: ZonedParts;
    if (localPartsMatch) {
      const [, year, month, day, hour, minute] = localPartsMatch.map(Number);
      const validation = new Date(Date.UTC(year, month - 1, day, hour, minute));
      if (validation.getUTCFullYear() !== year || validation.getUTCMonth() !== month - 1 || validation.getUTCDate() !== day || hour > 23 || minute > 59) {
        throw new BadRequestException('Thời gian đăng không hợp lệ.');
      }
      parts = { year, month, day, hour, minute, second: 0 };
      date = zonedDateToUtc(parts, timeZone);
    } else {
      date = new Date(value);
      if (Number.isNaN(date.getTime())) throw new BadRequestException('Thời gian đăng không hợp lệ.');
      parts = getZonedParts(date, timeZone);
    }
    if (parts.minute !== 0 || parts.second !== 0 || date.getMilliseconds() !== 0) {
      throw new BadRequestException('Chỉ chọn giờ đăng tròn, ví dụ 19:00.');
    }
    if (date.getTime() <= Date.now()) throw new BadRequestException('Thời gian đăng phải ở tương lai.');
    return date;
  }

  const now = getZonedParts(new Date(), timeZone);
  const day = new Date(Date.UTC(now.year, now.month - 1, now.day + (now.hour >= defaultHour ? 1 : 0)));
  return zonedDateToUtc({
    year: day.getUTCFullYear(), month: day.getUTCMonth() + 1, day: day.getUTCDate(),
    hour: defaultHour, minute: 0, second: 0,
  }, timeZone);
}

export function getNextScheduledHour(timeZone: string) {
  const now = getZonedParts(new Date(), timeZone);
  const next = new Date(Date.UTC(now.year, now.month - 1, now.day, now.hour + 1));
  return zonedDateToUtc({
    year: next.getUTCFullYear(), month: next.getUTCMonth() + 1, day: next.getUTCDate(),
    hour: next.getUTCHours(), minute: 0, second: 0,
  }, timeZone);
}

function zonedDateToUtc(target: ZonedParts, timeZone: string) {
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

function getZonedParts(date: Date, timeZone: string): ZonedParts {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return {
    year: Number(values.year), month: Number(values.month), day: Number(values.day),
    hour: Number(values.hour), minute: Number(values.minute), second: Number(values.second),
  };
}
