export const FIRST_CONTACT_CHANNELS = ['whatsapp', 'instagram'] as const;
export type FirstContactChannel = (typeof FIRST_CONTACT_CHANNELS)[number];

export function isFirstContactChannel(channel: string): channel is FirstContactChannel {
  return (FIRST_CONTACT_CHANNELS as readonly string[]).includes(channel);
}

/** Per-channel daily cap for new customers. 0 refuses every first contact. Default 50. */
export function firstContactLimit(channel: string): number {
  const channelKey = channel === 'whatsapp' || channel === 'instagram' ? `FIRST_CONTACT_DAILY_LIMIT_${channel.toUpperCase()}` : '';
  const configured = (channelKey ? process.env[channelKey] : undefined) ?? process.env.FIRST_CONTACT_DAILY_LIMIT;
  if (configured?.trim()) {
    const parsed = Number(configured);
    if (Number.isFinite(parsed) && parsed >= 0) return Math.floor(parsed);
  }
  return 50;
}
