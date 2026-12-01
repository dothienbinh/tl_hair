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
      type: 'Chinese restaurant',
      customerType: 'other',
      domain: 'kimsislandsi.com',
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

  it('maps a real compass/crawler-google-places payload, including place details', () => {
    const rows = mapGooglePlaces(fixture('google-maps-full-raw.json'));
    expect(rows).toHaveLength(2);
    expect(rows[0].lead).toMatchObject({
      businessName: 'PuRity Hair Extensions',
      type: 'Hair extension technician',
      customerType: 'salon',
      domain: 'prhairextension.com',
      countryCode: 'US',
      city: 'Long Island City',
      state: 'New York',
      phone: '+13478586891',
      website: 'http://prhairextension.com/',
      placeId: 'ChIJW656ggdfwokRdhPWdU6_oDc',
      rating: 4.9,
      reviewCount: 70,
      categories: ['Hair extension technician', 'Hair extensions supplier', 'Hair salon'],
      location: { lat: 40.76516, lng: -73.923148 },
      searchString: 'hair extension technician',
      scrapedAt: '2025-09-03T09:16:27.755Z',
    });
    expect(rows[0].lead?.openingHours?.[0]).toEqual({ day: 'Monday', hours: 'Closed' });
    expect(rows[0].lead?.openingHours).toHaveLength(7);
    const identity = inspectIdentity(rows[0].lead ?? {});
    expect(identity.errors).toEqual([]);
    expect(identity.phoneE164).toBe('+13478586891');
    expect(identity.placeId).toBe('ChIJW656ggdfwokRdhPWdU6_oDc');
    expect(identity.websiteDomain).toBe('prhairextension.com');
  });

  it('uses countryCode when the only phone has no + prefix', () => {
    const [row] = mapGooglePlaces([{
      title: 'Local Salon',
      phone: '(347) 858-6891',
      phoneUnformatted: null,
      website: null,
      countryCode: 'US',
      placeId: 'ChIJnationalphone01',
    }]);
    expect(row.lead?.phone).toBe('(347) 858-6891');
    expect(row.lead?.website).toBeUndefined();
    const identity = inspectIdentity(row.lead ?? {});
    expect(identity.errors).toEqual([]);
    expect(identity.phoneE164).toBe('+13478586891');
    expect(identity.placeId).toBe('ChIJnationalphone01');
  });

  it('maps the renamed-column export and dedupes a place that has no phone or website', () => {
    const rows = mapGooglePlaces(fixture('google-maps-export-renamed-columns.json'));
    expect(rows[0].lead).toMatchObject({
      businessName: 'Pure Glam',
      type: 'Hair extension technician',
      customerType: 'salon',
      countryCode: 'US',
      city: 'Jamaica',
      state: 'New York',
      street: '126-26 Merrick Blvd',
      address: 'Jamaica, New York, US',
      placeId: 'ChIJ_Sn7erRmwokRmXNOzDgBbSo',
      categories: ['Hair extension technician'],
      searchString: 'hair extension technician',
      scrapedAt: '2025-09-03T09:42:49.915Z',
    });
    expect(rows[0].lead?.phone).toBeUndefined();
    expect(rows[0].lead?.website).toBeUndefined();
    const identity = inspectIdentity(rows[0].lead ?? {});
    expect(identity.errors).toEqual([]);
    expect(identity.phoneKeys).toEqual([]);
    expect(identity.websiteDomain).toBeUndefined();
    expect(identity.dedupeKeys).toEqual(['place:ChIJ_Sn7erRmwokRmXNOzDgBbSo']);
    expect(matchedFields({ placeId: 'ChIJ_Sn7erRmwokRmXNOzDgBbSo' }, identity)).toEqual(['placeId']);

    expect(rows[1].lead?.placeId).toBe('ChIJ38H5PXMOEggRuLIqklO-ySw');
    expect(rows[1].lead?.website).toBe('http://hairbyester.com/');
    expect(rows[1].lead?.domain).toBe('hairbyester.com');
    expect(inspectIdentity(rows[1].lead ?? {}).websiteDomain).toBe('hairbyester.com');
  });

  it('maps Instagram profiles from username, bio, external URL, and business fields', () => {
    const rows = mapInstagramProfile(fixture('instagram-profile.json'));
    expect(rows[0].lead).toMatchObject({
      businessName: 'Salon Example',
      instagram: 'salon.example',
      country: 'Vietnam',
      type: 'Beauty Salon',
      customerType: 'salon',
      domain: 'salon.example',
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
    expect(mapActor('sheet:', [])).toEqual({ error: 'No mapper for actor sheet:' });
    expect(mapActor('sheet:Trang tính1', [])).toEqual({ rows: [] });
  });
});
