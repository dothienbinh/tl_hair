export function websiteDomain(value) {
  if (!value?.trim()) return '';
  const raw = value.trim();
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `https://${raw}`);
    return url.hostname.replace(/^www\./i, '');
  } catch {
    return raw.replace(/^https?:\/\//i, '').split(/[/?#]/)[0].replace(/^www\./i, '') || raw;
  }
}

export function disabledContactReason({ doNotContact = false, canSell = false, heldByOther = false, holderLabel = '' } = {}) {
  if (doNotContact) return 'Khách có cờ Không liên hệ';
  if (!canSell) return 'Bạn chỉ có quyền xem';
  if (heldByOther) return `Khách đang được giữ bởi ${holderLabel || 'người khác'}`;
  return 'Nhận khách trước khi nhắn';
}

export function conversationActorLabel(actorType, actorLabel) {
  if (actorLabel?.trim()) return actorLabel.trim();
  if (actorType === 'sales_bot') return 'Bot sales';
  if (actorType === 'search_bot') return 'Bot tìm kiếm';
  if (actorType === 'admin') return 'Admin';
  if (actorType === 'user') return 'Người dùng';
  return 'Hệ thống';
}

export function lostReasonOptions(noOutbound, configured = ['Không phản hồi', 'Không có nhu cầu', 'Giá không phù hợp', 'Đã có nhà cung cấp', 'Sai đối tượng', 'Khác']) {
  if (!noOutbound) return configured;
  return ['Sai đối tượng', 'Khác'];
}
