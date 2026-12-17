import { firstContactLimit } from './first-contact';

describe('first-contact fallback limits', () => {
  const original = { generic: process.env.FIRST_CONTACT_DAILY_LIMIT, wa: process.env.FIRST_CONTACT_DAILY_LIMIT_WHATSAPP };
  afterEach(() => {
    if (original.generic === undefined) delete process.env.FIRST_CONTACT_DAILY_LIMIT; else process.env.FIRST_CONTACT_DAILY_LIMIT = original.generic;
    if (original.wa === undefined) delete process.env.FIRST_CONTACT_DAILY_LIMIT_WHATSAPP; else process.env.FIRST_CONTACT_DAILY_LIMIT_WHATSAPP = original.wa;
  });

  it('defaults to 50 and honors channel-specific environment fallback', () => {
    delete process.env.FIRST_CONTACT_DAILY_LIMIT;
    delete process.env.FIRST_CONTACT_DAILY_LIMIT_WHATSAPP;
    expect(firstContactLimit('instagram')).toBe(50);
    process.env.FIRST_CONTACT_DAILY_LIMIT = '40';
    process.env.FIRST_CONTACT_DAILY_LIMIT_WHATSAPP = '35';
    expect(firstContactLimit('instagram')).toBe(40);
    expect(firstContactLimit('whatsapp')).toBe(35);
  });
});
