export function maskPhone(value?: string | null): string | undefined {
  if (value == null || value === '') return value ?? undefined;
  const digits = value.replace(/\D/g, '');
  if (digits.length <= 2) return '***';
  const last = digits.slice(-2);
  const hidden = '*'.repeat(Math.max(digits.length - 2, 3));
  return value.trim().startsWith('+') ? `+${hidden}${last}` : `${hidden}${last}`;
}

export function maskEmail(value?: string | null): string | undefined {
  if (value == null || value === '') return value ?? undefined;
  const at = value.indexOf('@');
  if (at <= 0) return '***';
  return `${value.slice(0, 1)}***${value.slice(at)}`;
}

const SENSITIVE_KEYS = ['phone', 'whatsapp', 'email', 'phoneE164', 'whatsappE164'] as const;

export function maskLead(lead: Record<string, unknown>) {
  const masked: Record<string, unknown> = { ...lead };
  for (const key of SENSITIVE_KEYS) {
    const value = masked[key];
    if (typeof value === 'string') {
      masked[key] = key === 'email' ? maskEmail(value) : maskPhone(value);
    }
  }
  if (Array.isArray(masked.phoneKeys)) {
    masked.phoneKeys = masked.phoneKeys.map((item) => (typeof item === 'string' ? maskPhone(item) : item));
  }
  return masked;
}
