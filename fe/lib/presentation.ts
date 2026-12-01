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

export const LEAD_STATUSES = ['new', 'qualified', 'assigned', 'contacted', 'replied', 'interested', 'quoted', 'sample', 'won', 'lost', 'archived'] as const;

/** Mirrors be/src/common/constants.ts so the status menu only offers a legal next step. */
const TRANSITIONS: Record<string, readonly string[]> = {
  new: ['qualified', 'lost', 'archived'],
  qualified: ['assigned', 'lost', 'archived'],
  assigned: ['contacted', 'lost', 'archived'],
  contacted: ['replied', 'lost', 'archived'],
  replied: ['interested', 'lost', 'archived'],
  interested: ['quoted', 'lost', 'archived'],
  quoted: ['sample', 'won', 'lost', 'archived'],
  sample: ['won', 'lost', 'archived'],
  won: ['archived'],
  lost: ['archived'],
  archived: [],
  drafted: ['qualified', 'assigned', 'lost', 'archived'],
  approved: ['qualified', 'assigned', 'lost', 'archived'],
  converted: ['won', 'lost', 'archived'],
};

export const pipeline: LeadStatus[] = [...LEAD_STATUSES];

export const scopeLabels: Record<string, string> = {
  'leads:create': 'Tạo khách',
  'leads:check': 'Kiểm tra trùng',
  'leads:read': 'Xem khách',
  'leads:update_status': 'Đổi trạng thái',
  'leads:enrich': 'Bổ sung liên hệ',
  'messages:log': 'Ghi trao đổi',
  'followups:schedule': 'Đặt nhắc lại',
  'media:read': 'Xem media',
  'media:upload': 'Tải media',
  'media:mark_posted': 'Đánh dấu đã đăng',
  'media:delete': 'Xóa media',
  'users:manage': 'Quản lý người dùng',
  'keys:manage': 'Quản lý khóa',
  'export:leads': 'Xuất khách',
  'imports:create': 'Tạo lần nhập',
  'imports:read': 'Xem lần nhập',
  'quotes:write': 'Ghi báo giá',
  'orders:write': 'Ghi đơn',
  'leads:do_not_contact': 'Không liên hệ',
  'reports:read': 'Xem báo cáo',
};

export const outreachEntryMethodLabels: Record<string, string> = {
  ai_scoring: 'Chấm điểm',
  manual_transfer: 'Đưa sang thủ công',
};

export function statusLabel(status?: string) {
  return statusLabels[status ?? ''] ?? 'Không rõ';
}

export function scopeLabel(scope: string) {
  return scopeLabels[scope] ?? 'Quyền khác';
}

export function statusChoices(current: string, isAdmin: boolean) {
  if (isAdmin) return [...LEAD_STATUSES];
  return [current, ...(TRANSITIONS[current] ?? [])].filter((status, index, all) => all.indexOf(status) === index);
}

export function sourceLabel(source?: string) {
  if (!source?.trim()) return 'Nhập tay';
  const value = source.toLowerCase();
  if (value.startsWith('sheet:') || value.includes('sheet')) {
    const tab = source.slice(source.toLowerCase().indexOf('sheet:') + 6).trim();
    return value.startsWith('sheet:') && tab ? `Bảng tính · ${tab}` : 'Bảng tính';
  }
  if (value.includes('instagram')) return 'Instagram';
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
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: APP_TZ }).format(date);
}

export function formatClock(value?: string) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit', timeZone: APP_TZ }).format(date);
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

export function relativeFollowUp(iso?: string | null): { label: string; tone: 'overdue' | 'today' | 'future' | 'none' } {
  const diff = dayDiffFromToday(iso);
  if (diff === null) return { label: '—', tone: 'none' };
  if (diff === 0) return { label: 'Hôm nay', tone: 'today' };
  if (diff > 0) return { label: `Sau ${diff} ngày`, tone: 'future' };
  const days = Math.abs(diff);
  return { label: `Quá hạn ${days} ngày`, tone: 'overdue' };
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
