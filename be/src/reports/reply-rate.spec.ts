import { replyRateForLeads } from './reply-rate';

describe('replyRateForLeads', () => {
  it('counts replied leads rather than reply message volume and never exceeds one', () => {
    expect(replyRateForLeads(3, 3)).toBe(1);
    expect(replyRateForLeads(3, 8)).toBe(1);
  });

  it('returns zero when no leads were contacted', () => {
    expect(replyRateForLeads(0, 0)).toBe(0);
    expect(replyRateForLeads(0, 4)).toBe(0);
  });
});
