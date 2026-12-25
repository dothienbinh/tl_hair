/** Reply rate is the share of contacted leads that received at least one reply. */
export function replyRateForLeads(contactedLeads: number, repliedLeads: number): number {
  if (contactedLeads <= 0) return 0;
  return Math.round(Math.min(Math.max(repliedLeads / contactedLeads, 0), 1) * 10000) / 10000;
}
