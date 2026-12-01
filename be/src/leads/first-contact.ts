export const FIRST_CONTACT_CHANNELS = ['whatsapp', 'instagram'] as const;
export type FirstContactChannel = (typeof FIRST_CONTACT_CHANNELS)[number];

export function isFirstContactChannel(channel: string): channel is FirstContactChannel {
  return (FIRST_CONTACT_CHANNELS as readonly string[]).includes(channel);
}

/** Per-channel daily cap for new customers. 0 refuses every first contact. Default 50. */
export function firstContactLimit(channel: string): number {
  const specific = process.env[`FIRST_CONTACT_DAILY_LIMIT_${channel.toUpperCase()}`];
  const fallback = process.env.FIRST_CONTACT_DAILY_LIMIT;
  const raw = specific ?? fallback;
  if (raw === undefined || raw.trim() === '') return 50;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 0) return 50;
  return parsed;
}
