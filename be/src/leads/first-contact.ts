export const FIRST_CONTACT_CHANNELS = ['whatsapp', 'instagram'] as const;
export type FirstContactChannel = (typeof FIRST_CONTACT_CHANNELS)[number];

export function isFirstContactChannel(channel: string): channel is FirstContactChannel {
  return (FIRST_CONTACT_CHANNELS as readonly string[]).includes(channel);
}

/** Per-channel daily cap for new customers. 0 refuses every first contact. Default 20. */
export function firstContactLimit(channel: string): number {
  void channel;
  return 20;
}
