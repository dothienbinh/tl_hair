import { inspectIdentity, matchFilter, matchedFields } from './dedupe';

describe('shared dedupe identity', () => {
  it('accepts an Instagram-only lead and matches placeId alongside phone, handle, and domain', () => {
    const instagramOnly = inspectIdentity({ instagram: 'https://instagram.com/Salon.Name/' });
    expect(instagramOnly.errors).toEqual([]);
    expect(instagramOnly.instagramHandle).toBe('salon.name');
    expect(instagramOnly.phoneKeys).toEqual([]);
    expect(instagramOnly.placeId).toBeUndefined();
    expect(matchFilter(instagramOnly)).toEqual([{ instagramHandle: 'salon.name' }]);

    const incoming = inspectIdentity({
      phone: '0901234567',
      instagram: '@salon.name',
      website: 'https://www.example.com/path',
      placeId: 'ChIJexampleplace',
    });
    expect(incoming.errors).toEqual([]);
    expect(matchedFields({
      phoneKeys: ['+84901234567'],
      instagramHandle: 'salon.name',
      websiteDomain: 'example.com',
      placeId: 'ChIJexampleplace',
    }, incoming)).toEqual(['phone', 'instagram', 'website', 'placeId']);
    expect(matchFilter(incoming)).toEqual([
      { phoneKeys: { $in: ['+84901234567'] } },
      { instagramHandle: 'salon.name' },
      { websiteDomain: 'example.com' },
      { placeId: 'ChIJexampleplace' },
    ]);
  });
});
