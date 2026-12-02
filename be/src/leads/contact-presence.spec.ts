import { hasUsableChannel } from './contact-presence';

describe('usable contact channels', () => {
  it('treats phone, email, Instagram, and a real website as contact', () => {
    expect(hasUsableChannel({ phone: '2125550100' })).toBe(false);
    expect(hasUsableChannel({ phoneE164: '+12125550100' })).toBe(true);
    expect(hasUsableChannel({ phone: 'not a number', phoneNeedsReview: true })).toBe(false);
    expect(hasUsableChannel({ email: 'salon@example.com' })).toBe(true);
    expect(hasUsableChannel({ instagramHandle: 'pureglam' })).toBe(true);
    expect(hasUsableChannel({ website: 'https://pureglam.example' })).toBe(true);
  });

  it('does not count a shared host, and an Instagram URL still counts', () => {
    expect(hasUsableChannel({ website: 'https://instagram.com/pureglam' })).toBe(true);
    expect(hasUsableChannel({ website: 'https://linktr.ee/pureglam' })).toBe(false);
    expect(hasUsableChannel({ website: 'https://facebook.com/pureglam' })).toBe(false);
    expect(hasUsableChannel({})).toBe(false);
  });
});
