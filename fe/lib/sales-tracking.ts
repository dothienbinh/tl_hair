export function projectedQueueDate(today: string, rank: number, dailyLimit: number, activeSales = 1) {
  const date = new Date(`${today}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + Math.ceil(rank / Math.max(1, dailyLimit * activeSales)) - 1);
  return date.toISOString().slice(0, 10);
}

export function todayInVietnam(now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const values = Object.fromEntries(parts.map(p => [p.type, p.value]));
  return `${values.year}-${values.month}-${values.day}`;
}
