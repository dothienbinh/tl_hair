import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inspectIdentity, matchedFields } from '../../identity/dedupe';
import { mapActor } from './index';
import { mapGooglePlaces } from './google-places';
import { mapInstagramHashtag } from './instagram-hashtag';
import { mapInstagramProfile } from './instagram-profile';

function fixture(name: string) {
  return JSON.parse(readFileSync(join(__dirname, 'fixtures', name), 'utf8')) as unknown[];
}

describe('actor mappers', () => {
  it('maps a documented Google Maps place and keeps Instagram-only data off the place fields', () => {
    const [row] = mapGooglePlaces(fixture('google-places.json'));
    expect(row.lead).toMatchObject({
      businessName: "Kim's Island",
      customerType: 'Chinese restaurant',
      country: 'US',
      city: 'Staten Island',
      address: '175 Main St, Staten Island, NY 10307',
      phone: '+17183565168',
      website: 'http://kimsislandsi.com/',
      placeId: 'ChIJJQz5EZzKw4kRCZ95UajbyGw',
      rating: 4.5,
      reviewCount: 91,
      instagram: 'https://www.instagram.com/kimsisland/',
    });
    expect(row.lead?.mapsUrl).toContain('query_place_id=ChIJJQz5EZzKw4kRCZ95UajbyGw');
    const identity = inspectIdentity(row.lead ?? {});
    expect(identity.errors).toEqual([]);
    expect(identity.phoneE164).toBe('+17183565168');
    expect(identity.placeId).toBe('ChIJJQz5EZzKw4kRCZ95UajbyGw');
    expect(identity.websiteDomain).toBe('kimsislandsi.com');
    expect(identity.instagramHandle).toBe('kimsisland');
  });

  it('maps Instagram profiles from username, bio, external URL, and business fields', () => {
    const rows = mapInstagramProfile(fixture('instagram-profile.json'));
    expect(rows[0].lead).toMatchObject({
      businessName: 'Salon Example',
      instagram: 'salon.example',
      country: 'Vietnam',
      customerType: 'Beauty Salon',
      website: 'https://www.salon.example/book',
      email: 'owner@salon.example',
      whatsapp: '+84901234567',
      profileUrl: 'https://www.instagram.com/salon.example/',
    });
    expect(rows[0].lead?.placeId).toBeUndefined();
    expect(rows[0].lead?.phone).toBeUndefined();
    expect(inspectIdentity(rows[0].lead ?? {}).errors).toEqual([]);
    expect(rows[1].lead).toMatchObject({
      email: 'hello@studio.example',
      phone: '+1 202-555-0123',
      address: '1 Main St, Hanoi',
    });
  });

  it('collapses hashtag posts onto the owner and shares the profile handle', () => {
    const posts = mapInstagramHashtag(fixture('instagram-hashtag.json'));
    const profiles = mapInstagramProfile(fixture('instagram-profile.json'));
    expect(posts).toHaveLength(3);
    expect(posts[0].lead?.instagram).toBe('salon.example');
    expect(posts[0].lead?.whatsapp).toBe('+84901234567');
    expect(posts[0].lead?.email).toBe('owner@salon.example');
    expect(posts[0].lead?.notes).toContain('2 hashtag posts');
    expect(posts[1].mergeIntoHandle).toBe('salon.example');
    expect(posts[1].lead).toBeUndefined();
    expect(posts[2].lead?.instagram).toBe('other.stylist');
    expect(posts[2].lead?.businessName).toBe('other.stylist');

    const hashtagIdentity = inspectIdentity(posts[0].lead ?? {});
    const profileIdentity = inspectIdentity(profiles[0].lead ?? {});
    expect(matchedFields(
      { instagramHandle: profileIdentity.instagramHandle, phoneKeys: profileIdentity.phoneKeys },
      hashtagIdentity,
    )).toEqual(expect.arrayContaining(['instagram', 'phone']));
  });

  it('stores no lead rows for an actor without a mapper', () => {
    expect(mapActor('some-future/actor', [{ title: 'Ignored' }])).toEqual({
      error: 'No mapper for actor some-future/actor',
    });
    expect(mapActor('apify/instagram-profile-scraper', [])).toEqual({ rows: [] });
  });
});
