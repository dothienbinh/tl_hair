import { normalizeEmail, normalizeInstagram, normalizePhone, normalizeWebsite } from './normalize';
import { maskEmail, maskLead, maskPhone } from './privacy';

describe('dedupe normalization', () => {
  it('normalizes a Vietnam number without a country code to E.164', () => {
    expect(normalizePhone('0901 234 567')).toBe('+84901234567');
    expect(normalizePhone('0912345678')).toBe('+84912345678');
  });

  it('uses the given region only when the number has no + or 00 prefix', () => {
    expect(normalizePhone('(347) 858-6891', 'US')).toBe('+13478586891');
    expect(normalizePhone('(347) 858-6891', 'us')).toBe('+13478586891');
    expect(normalizePhone('+13478586891', 'VN')).toBe('+13478586891');
    expect(normalizePhone('0901234567')).toBe('+84901234567');
  });

  it('keeps an explicit country code and does not force Vietnam', () => {
    expect(normalizePhone('+1 202-555-0123')).toBe('+12025550123');
    expect(normalizePhone('0044 20 7946 0958')).toBe('+442079460958');
    expect(normalizePhone('+84 90 123 4567')).toBe('+84901234567');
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
