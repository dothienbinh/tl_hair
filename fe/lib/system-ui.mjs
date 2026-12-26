export const statusLabels = Object.freeze({
  new: "Mới",
  contacted: "Đã liên hệ",
  replied: "Đã phản hồi",
  interested: "Quan tâm",
  won: "Thành công",
  lost: "Không thành",
  skipped: "Bỏ qua",
});

export function statusLabel(status) {
  return statusLabels[status] ?? "Mới";
}

export function holdHoursRemaining(until, now = Date.now()) {
  const timestamp = new Date(until).getTime();
  if (!Number.isFinite(timestamp)) return 0;
  return Math.max(0, Math.ceil((timestamp - now) / 3_600_000));
}

export function kpiCounterText(used, limit) {
  return `Đã đạt ${used}/${limit} hôm nay`;
}
