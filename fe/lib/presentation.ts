import type { LeadStatus } from './api';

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
};

export const pipeline: LeadStatus[] = ['new', 'qualified', 'assigned', 'contacted', 'replied', 'interested', 'quoted', 'sample', 'won', 'lost'];

export const outreachEntryMethodLabels: Record<string, string> = {
  ai_scoring: 'AI chấm điểm',
  manual_transfer: 'Đưa sang thủ công',
};

export function statusLabel(status?: string) {
  return statusLabels[status ?? ''] ?? status ?? 'Không rõ';
}

export function formatNumber(value: number) {
  return new Intl.NumberFormat('vi-VN').format(value);
}

export function formatDate(value?: string) {
  if (!value) return '—';
  return new Intl.DateTimeFormat('vi-VN', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }).format(new Date(value));
}

export function initials(value: string) {
  return value.split(' ').slice(0, 2).map((part) => part[0]).join('').toUpperCase();
}
