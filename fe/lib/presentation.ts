import type { LeadStatus } from './api';

export const APP_TZ = 'Asia/Ho_Chi_Minh';

export const statusLabels: Record<string, string> = {
  new: 'Mới',
  qualified: 'Đủ điều kiện',
  assigned: 'Đã giao',
  contacted: 'Đã liên hệ',
  replied: 'Đã phản hồi',
  interested: 'Quan tâm',
  quoted: 'Đã báo giá',
  sample: 'Đã gửi mẫu',
  won: 'Thành công',
  lost: 'Không thành',
  skipped: 'Bỏ qua',
  archived: 'Lưu trữ',
  drafted: 'Đã soạn tin',
  approved: 'Đã duyệt',
  converted: 'Chuyển đổi',
  pending_review: 'Chờ duyệt',
  rendered: 'Đã render',
  posted: 'Đã đăng',
  publishing: 'Đang đăng',
  failed: 'Lỗi',
  running: 'Đang chạy',
  completed: 'Hoàn tất',
};

/** Mirrors be/src/common/constants.ts so the status menu only offers a legal next step. */
const TRANSITIONS: Record<string, readonly string[]> = {
  new: ['contacted', 'replied', 'lost', 'skipped'],
  contacted: ['replied', 'interested', 'won', 'lost'],
  replied: ['interested', 'won', 'lost'],
  interested: ['won', 'lost'],
  won: [],
  lost: [],
  skipped: ['new'],
};

export const LEAD_STATUSES = ['new', 'contacted', 'replied', 'interested', 'won', 'lost', 'skipped'] as const;

export const pipeline: LeadStatus[] = [...LEAD_STATUSES];

export const scopeLabels: Record<string, string> = {
  'leads:create': 'Tạo khách',
  'leads:check': 'Kiểm tra trùng',
  'leads:read': 'Xem khách',
  'leads:update_status': 'Đổi trạng thái',
  'leads:enrich': 'Bổ sung liên hệ',
  'messages:log': 'Ghi trao đổi',
  'media:read': 'Xem media',
  'media:upload': 'Tải media',
  'media:mark_posted': 'Đánh dấu đã đăng',
  'media:delete': 'Xóa media',
  'media:write': 'Quản lý media',
  'users:manage': 'Quản lý người dùng',
  'keys:manage': 'Quản lý khóa',
  'export:leads': 'Xuất khách',
  'imports:create': 'Tạo lần nhập',
  'imports:read': 'Xem lần nhập',
  'quotes:write': 'Ghi báo giá',
  'pricing:write': 'Quản lý bảng giá',
  'orders:write': 'Ghi đơn',
  'leads:do_not_contact': 'Không liên hệ',
  'reports:read': 'Xem báo cáo',
  'outreach:write': 'Thao tác tiếp cận',
  'notes:read': 'Đọc ghi chú hệ thống',
  'stats:read': 'Xem số liệu tổng hợp',
  'crawl:write': 'Ghi lần crawl',
};

export const outreachEntryMethodLabels: Record<string, string> = {
  ai_scoring: 'Chấm điểm',
  manual_transfer: 'Đưa sang thủ công',
};

export function statusLabel(status?: string) {
  if (status?.trim().toLowerCase() === 'unknown') return 'Không rõ';
  return statusLabels[status ?? ''] ?? 'Không rõ';
}

export function scopeLabel(scope: string) {
  return scopeLabels[scope] ?? 'Quyền khác';
}

export function statusChoices(current: string, isAdmin: boolean) {
  const choices = isAdmin ? [...LEAD_STATUSES] : [current, ...(TRANSITIONS[current] ?? [])];
  return choices.filter((status, index, all) => all.indexOf(status) === index && (LEAD_STATUSES as readonly string[]).includes(status));
}

export function sourceLabel(source?: string) {
  if (source?.trim().toLowerCase() === 'unknown') return 'Không rõ';
  if (!source?.trim()) return 'Nhập tay';
  const value = source.toLowerCase();
  if (value.startsWith('sheet:') || value.includes('sheet')) {
    const tab = source.slice(source.toLowerCase().indexOf('sheet:') + 6).trim();
    return value.startsWith('sheet:') && tab ? `Bảng tính · ${tab}` : 'Bảng tính';
  }
  if (value.includes('instagram')) return 'Instagram';
  if (value === 'crawl' || value.includes('bot')) return 'Bot tìm kiếm';
  if (value.includes('google') || value.includes('maps') || value.includes('place')) return 'Google Maps';
  if (value === 'manual') return 'Nhập tay';
  if (value.includes('/') || value.includes('_') || value.includes('apify')) return 'Khác';
  return source;
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat('vi-VN').format(value);
}

export function formatMoney(total: number, currency: string) {
  try {
    return new Intl.NumberFormat('vi-VN', { style: 'currency', currency, maximumFractionDigits: 0 }).format(total);
  } catch {
    return `${formatNumber(total)} ${currency}`;
  }
}

export function formatPercent(rate: number | null) {
  if (rate == null || Number.isNaN(rate)) return '—';
  return `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 }).format(rate * 100)}%`;
}

export function formatDurationHours(hours: number | null) {
  if (hours == null || Number.isNaN(hours)) return '—';
  if (hours < 48) return `${Math.round(hours)} giờ`;
  const days = Math.max(1, Math.round(hours / 24));
  return `${days} ngày`;
}

export function formatDate(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  const parts = zonedParts(date);
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

export function formatDateOnly(value?: string) {
  if (!value) return '—';
  const calendarDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (calendarDate) {
    const [, year, month, day] = calendarDate;
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
    if (date.getUTCFullYear() !== Number(year) || date.getUTCMonth() !== Number(month) - 1 || date.getUTCDate() !== Number(day)) return '—';
    return `${day}/${month}/${year}`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: APP_TZ }).format(date);
}

export function formatClock(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = zonedParts(date);
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

const regionNames = new Intl.DisplayNames(['vi'], { type: 'region' });

export function countryName(value?: string) {
  const raw = value?.trim();
  if (!raw) return '';
  if (raw.toLowerCase() === 'unknown') return 'Không rõ';
  if (!/^[A-Za-z]{2}$/.test(raw)) return raw;
  if (raw.toUpperCase() === 'US') return 'Mỹ';
  try {
    return regionNames.of(raw.toUpperCase()) || raw;
  } catch {
    return raw;
  }
}

const categoryLabels: Record<string, string> = {
  'hair extension technician': 'Thợ nối tóc',
  'hair extensions technician': 'Thợ nối tóc',
  'hair extension service': 'Dịch vụ nối tóc',
  'hair extensions': 'Nối tóc',
  'hair salon': 'Salon tóc',
  hairdresser: 'Thợ làm tóc',
  'hair stylist': 'Nhà tạo mẫu tóc',
  'barber shop': 'Tiệm cắt tóc',
  barber: 'Thợ cắt tóc',
  'beauty salon': 'Salon làm đẹp',
  'nail salon': 'Tiệm nail',
  'wig shop': 'Cửa hàng tóc giả',
  'beauty supply store': 'Cửa hàng phụ kiện làm đẹp',
  'beauty product supplier': 'Nhà cung cấp sản phẩm làm đẹp',
  'beauty products supplier': 'Nhà cung cấp sản phẩm làm đẹp',
  'beauty products wholesaler': 'Nhà bán buôn sản phẩm làm đẹp',
  'beauty supply wholesaler': 'Nhà bán buôn vật tư làm đẹp',
  'hair product supplier': 'Nhà cung cấp sản phẩm tóc',
  'hair products supplier': 'Nhà cung cấp sản phẩm tóc',
  'hair extension supplier': 'Nhà cung cấp tóc nối',
  'wig supplier': 'Nhà cung cấp tóc giả',
  'beauty products store': 'Cửa hàng sản phẩm làm đẹp',
  'cosmetics wholesaler': 'Nhà bán buôn mỹ phẩm',
  'beauty school': 'Trường đào tạo làm đẹp',
  'beauty products': 'Sản phẩm làm đẹp',
  'cosmetics store': 'Cửa hàng mỹ phẩm',
  'makeup artist': 'Chuyên viên trang điểm',
  spa: 'Spa',
  'massage therapist': 'Kỹ thuật viên massage',
  vendor: 'Nhà cung cấp',
  beauty_supply: 'Cửa hàng phụ kiện',
  salon: 'Salon',
  other: 'Khác',
};

export function categoryLabel(value?: string) {
  const raw = value?.trim();
  if (!raw) return '';
  const normalized = raw.toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (normalized === 'unknown') return 'Không rõ';
  const aliases: Record<string, string> = {
    'hair extension supplier': 'hair extensions supplier',
    'hair extensions supplier': 'hair extensions supplier',
    'hair extension technician': 'hair extension technician',
    'hair extensions technician': 'hair extension technician',
    'wig supplier': 'wig supplier',
    'wig shop': 'wig shop',
    'beauty supply': 'beauty supply store',
    'beauty supply store': 'beauty supply store',
    'hair salon': 'hair salon',
    salon: 'salon',
    'wholesale distributor': 'distributor',
    'wholesaler/distributor': 'distributor',
    'wholesaler / distributor': 'distributor',
    'wholesaler distributor': 'distributor',
    wholesaler: 'distributor',
    distributor: 'distributor',
    'barber shop': 'barber shop',
    barber: 'barber',
  };
  const key = aliases[normalized] ?? normalized;
  const labels: Record<string, string> = {
    ...categoryLabels,
    'hair extensions supplier': 'Nhà cung cấp tóc nối',
    'hair extension technician': 'Thợ nối tóc',
    'wig supplier': 'Nhà cung cấp tóc giả',
    'beauty supply store': 'Cửa hàng vật tư làm đẹp',
    distributor: 'Nhà phân phối',
    'barber shop': 'Tiệm cắt tóc nam',
    barber: 'Thợ cắt tóc nam',
    salon: 'Salon tóc',
  };
  const known = labels[key];
  if (known) return known;
  // Imported English values can be inconsistent. Make unknown values readable
  // instead of exposing lowercase snake_case or kebab-case identifiers.
  return normalized.replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase('vi-VN'));
}

export function isNoOpStatusChange(event: {
  from?: string | null;
  to?: string | null;
  fromStatus?: string | null;
  toStatus?: string | null;
  previous?: string | null;
  status?: string | null;
}) {
  const from = (event.from ?? event.fromStatus ?? event.previous ?? "").trim() || "new";
  const to = (event.to ?? event.toStatus ?? event.status ?? "").trim() || "new";
  return from === to;
}

export function filterStatusHistory<T extends {
  from?: string | null;
  to?: string | null;
  fromStatus?: string | null;
  toStatus?: string | null;
  previous?: string | null;
  status?: string | null;
}>(events: T[]) {
  return events.filter((event) => !isNoOpStatusChange(event));
}

export function remainingQuota(used: number, limit: number) {
  return Math.max(0, limit - used);
}

export function remainingQuotaText(used: number, limit: number) {
  return `Còn ${remainingQuota(used, limit)} khách cần DM hôm nay`;
}

export function leadSubtitle(lead: { type?: string; customerType?: string; city?: string; country?: string; countryCode?: string }) {
  const kind = lead.type?.trim() ? categoryLabel(lead.type) : categoryLabel(lead.customerType);
  const place = [lead.city?.trim(), countryName(lead.countryCode || lead.country)].filter(Boolean).join(', ');
  return [kind, place].filter(Boolean).join(' · ');
}

export function displayAddress(lead: { street?: string; address?: string; city?: string; state?: string; country?: string; countryCode?: string }) {
  const address = lead.address?.trim();
  const street = lead.street?.trim();
  if (address) {
    if (street && !address.toLowerCase().includes(street.toLowerCase())) return `${street}, ${address}`;
    return address;
  }
  return [street, lead.city, lead.state, countryName(lead.countryCode || lead.country)].filter((part) => part?.trim()).join(', ');
}

/** Known English import notes, translated for display. The stored note is left as-is. */
export function displayNote(value?: string) {
  const text = value?.trim() ?? '';
  if (!text) return '';
  const imported = /^Imported from ([^,;]+?),\s*Excel row (\d+)\s*;\s*previous outreach before tool\.?$/i.exec(text);
  if (imported) return `Nhập từ ${imported[1].trim()}, dòng ${imported[2]} trong Excel; đã liên hệ trước khi dùng công cụ.`;
  const fileOnly = /^Imported from ([^,;]+?)\.?$/i.exec(text);
  if (fileOnly) return `Nhập từ ${fileOnly[1].trim()}.`;
  return text;
}

export function leadSeenAt(lead: { createdAt?: string; importedAt?: string; firstSeenAt?: string; _id?: string }) {
  if (lead.createdAt) return lead.createdAt;
  if (lead.importedAt) return lead.importedAt;
  if (lead.firstSeenAt) return lead.firstSeenAt;
  if (lead._id && /^[a-f0-9]{24}$/i.test(lead._id)) {
    return new Date(parseInt(lead._id.slice(0, 8), 16) * 1000).toISOString();
  }
  return undefined;
}

export function maskDmy(raw: string) {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function isoToDmy(isoDay: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDay);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : '';
}

export function dmyToIso(value: string) {
  const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  if (!match) return '';
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) return '';
  return `${match[3]}-${match[2]}-${match[1]}`;
}

function zonedParts(date: Date) {
  return Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: APP_TZ,
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date).map(({ type, value }) => [type, value])) as { day: string; month: string; year: string; hour: string; minute: string };
}

export function formatDay(value?: string) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: APP_TZ }).format(date);
}

export function initials(value: string) {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  return parts.slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}

export function dayKey(value: Date, timeZone = APP_TZ) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
}

export function dayDiffFromToday(iso?: string | null) {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const target = Date.parse(`${dayKey(date)}T00:00:00Z`);
  const today = Date.parse(`${dayKey(new Date())}T00:00:00Z`);
  return Math.round((target - today) / 86_400_000);
}

export function shiftDayKey(key: string, days: number) {
  const [year, month, day] = key.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day + days));
  return utc.toISOString().slice(0, 10);
}

export function startOfWeekKey(now = new Date()) {
  const key = dayKey(now);
  const [year, month, day] = key.split('-').map(Number);
  const utc = new Date(Date.UTC(year, month - 1, day));
  const weekday = utc.getUTCDay();
  const offset = weekday === 0 ? 6 : weekday - 1;
  utc.setUTCDate(utc.getUTCDate() - offset);
  return utc.toISOString().slice(0, 10);
}

export function isThisWeek(iso?: string) {
  if (!iso) return false;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return false;
  return dayKey(date) >= startOfWeekKey();
}

export function isOpenLead(status?: string) {
  return !['won', 'lost', 'archived'].includes(status ?? '');
}

export function fromLocalInput(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  return new Date(Date.UTC(year, month - 1, day, hour - 7, minute)).toISOString();
}

export function toLocalInput(value?: string | null) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: APP_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date).map(({ type, value }) => [type, value]));
  return `${parts.year}-${parts.month}-${parts.day}T${parts.hour}:${parts.minute}`;
}
