import { inferPhoneRegion, normalizeEmail, normalizeInstagram, normalizePhone, normalizeWebsite, phoneRegion, selectPhoneSource } from './normalize';
import { maskEmail, maskLead, maskPhone } from './privacy';

describe('dedupe normalization', () => {
  it('uses the lead market and never defaults a local number to Vietnam', () => {
    expect(normalizePhone('0901 234 567', 'VN')).toBe('+84901234567');
    expect(normalizePhone('0912345678', 'VN')).toBe('+84912345678');
    expect(normalizePhone('0901234567')).toBeUndefined();
  });

  it('infers country names, Vietnamese aliases, ISO codes, and address suffixes', () => {
    expect(phoneRegion('Mỹ')).toBe('US');
    expect(phoneRegion('Việt Nam')).toBe('VN');
    expect(phoneRegion('Mexico')).toBe('MX');
    expect(phoneRegion('Canada')).toBe('CA');
    expect(phoneRegion('Anh')).toBe('GB');
    expect(phoneRegion('Úc')).toBe('AU');
    expect(phoneRegion('United States')).toBe('US');
    expect(phoneRegion('GB')).toBe('GB');
    expect(phoneRegion('Fresno, CA')).toBe('US');
    expect(inferPhoneRegion({ state: 'CA' })).toBe('US');
    expect(normalizePhone('(559) 431-7394', 'US')).toBe('+15594317394');
    expect(normalizePhone('55 1234 5678', 'MX')).toBe('+525512345678');
  });

  it('uses the given region only when the number has no + or 00 prefix', () => {
    expect(normalizePhone('(347) 858-6891', 'US')).toBe('+13478586891');
    expect(normalizePhone('(347) 858-6891', 'us')).toBe('+13478586891');
    expect(normalizePhone('+13478586891', 'VN')).toBe('+13478586891');
    expect(normalizePhone('0901234567', 'VN')).toBe('+84901234567');
  });

  it('keeps an explicit country code and does not force Vietnam', () => {
    expect(normalizePhone('+1 202-555-0123')).toBe('+12025550123');
    expect(normalizePhone('0044 20 7946 0958')).toBe('+442079460958');
    expect(normalizePhone('+84 90 123 4567')).toBe('+84901234567');
  });

  it('normalizes crawled numbers across markets and recognizes calling codes without a plus', () => {
    const cases: Array<[string, string, string]> = [
      ['(718) 356-5168', 'US', '+17183565168'], ['416 555 0123', 'CA', '+14165550123'],
      ['07 911 123456', 'GB', '+447911123456'], ['44 7911 123456', 'GB', '+447911123456'],
      ['04 1234 5678', 'AU', '+61412345678'], ['0912 345 678', 'Vietnam', '+84912345678'],
      ['081 234 5678', 'Thailand', '+66812345678'], ['55 1234 5678', 'MX', '+525512345678'],
      ['030 123456', 'Germany', '+4930123456'], ['06 12 34 56 78', 'France', '+33612345678'],
      ['050 123 4567', 'UAE', '+971501234567'], ['8123 4567', 'Singapore', '+6581234567'],
      ['0917 123 4567', 'Philippines', '+639171234567'],
    ];
    for (const [number, country, expected] of cases) expect(normalizePhone(number, country)).toBe(expected);
    expect(normalizePhone('1 718 356 5168', 'US')).toBe('+17183565168');
    expect(normalizePhone("+1 (718) 356-5168'", 'VN')).toBe('+17183565168');
    expect(normalizePhone('0912 345 678', 'Salon, Hà Nội, Việt Nam')).toBe('+84912345678');
  });

  it('selects the first nonblank crawler phone source', () => {
    expect(selectPhoneSource(null, '(718) 356-5168')).toBe('(718) 356-5168');
    expect(selectPhoneSource('   ', '(718) 356-5168')).toBe('(718) 356-5168');
    expect(selectPhoneSource('+1 718 356 5168', '(718) 356-5168')).toBe('+1 718 356 5168');
    expect(selectPhoneSource(null, '  ')).toBeUndefined();
  });

  it('rejects numbers that are not valid phone numbers', () => {
    expect(normalizePhone('abc')).toBeUndefined();
    expect(normalizePhone('123')).toBeUndefined();
    expect(normalizePhone('   ')).toBeUndefined();
  });

  it('reduces Instagram values to a lowercase handle', () => {
    expect(normalizeInstagram('@Salon.Name')).toBe('salon.name');
    expect(normalizeInstagram('HTTPS://WWW.INSTAGRAM.COM/Salon.Name/?hl=en')).toBe('salon.name');
    expect(normalizeInstagram('instagram.com/salon.name')).toBe('salon.name');
    expect(normalizeInstagram('https://m.instagr.am/salon.name')).toBe('salon.name');
  });

  it('does not treat an Instagram post or reel URL as a handle', () => {
    expect(normalizeInstagram('https://www.instagram.com/p/ABC123/')).toBeUndefined();
    expect(normalizeInstagram('https://www.instagram.com/reel/ABC123/')).toBeUndefined();
    expect(normalizeInstagram('not a handle')).toBeUndefined();
  });

  it('keeps only the website domain', () => {
    expect(normalizeWebsite('https://www.Example.com/path?q=1')).toBe('example.com');
    expect(normalizeWebsite('WWW.Example.com')).toBe('example.com');
    expect(normalizeWebsite('example.com')).toBe('example.com');
    expect(normalizeWebsite('not a domain')).toBeUndefined();
  });

  it('normalizes email without using it as a duplicate key', () => {
    expect(normalizeEmail(' Owner@Salon.co ')).toBe('owner@salon.co');
    expect(normalizeEmail('not-an-email')).toBeUndefined();
  });
});

describe('viewer masking', () => {
  it('masks phone and email fields on a lead', () => {
    expect(maskPhone('+84901234567')).toBe('+*********67');
    expect(maskEmail('owner@salon.co')).toBe('o***@salon.co');
    const masked = maskLead({
      businessName: 'Salon',
      phone: '0901234567',
      whatsapp: '+84901234567',
      email: 'owner@salon.co',
      phoneE164: '+84901234567',
      phoneKeys: ['+84901234567'],
      instagramHandle: 'salon.name',
    });
    expect(masked.businessName).toBe('Salon');
    expect(masked.instagramHandle).toBe('salon.name');
    expect(masked.phone).not.toContain('0901234567');
    expect(masked.email).toBe('o***@salon.co');
    expect(masked.phoneKeys).toEqual([maskPhone('+84901234567')]);
  });
});
