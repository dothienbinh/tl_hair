import { inspectIdentity, matchFilter, matchedFields, relatedFields } from './dedupe';
import { scoreInputFromRecord, scoreLead } from '../system-record/rules';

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
      countryCode: 'VN',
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
      { domain: 'example.com' },
      { placeId: 'ChIJexampleplace' },
    ]);
  });

  it('marks a bad or uninferable phone for review and leaves it out of duplicate keys', () => {
    const unknown = inspectIdentity({ phone: '0901234567' });
    expect(unknown.phoneNeedsReview).toBe(true);
    expect(unknown.phoneE164).toBeUndefined();
    expect(unknown.phoneKeys).toEqual([]);
    expect(unknown.dedupeKeys).toEqual([]);
    expect(unknown.errors).toEqual([]);
    const invalid = inspectIdentity({ phone: '123', country: 'US' });
    expect(invalid.phoneNeedsReview).toBe(true);
    expect(invalid.phoneKeys).toEqual([]);
    const us = inspectIdentity({ phone: '(559) 431-7394', country: 'United States' });
    expect(us.phoneE164).toBe('+15594317394');
    expect(us.phoneNeedsReview).toBe(false);
    expect(inspectIdentity({ phone: "(212) 555-0175'", callingCode: '1' }).phoneE164).toBe('+12125550175');
    expect(inspectIdentity({ phone: "55 1234 5671'", callingCode: '52' }).phoneE164).toBe('+525512345671');
  });

  it('prefers phoneUnformatted while falling back from null, empty, or whitespace values', () => {
    expect(inspectIdentity({ phone: null, phoneUnformatted: '+1 718 356 5168' }).phoneE164).toBe('+17183565168');
    expect(inspectIdentity({ phone: '(718) 356-5168', phoneUnformatted: null, countryCode: 'US' }).phoneE164).toBe('+17183565168');
    expect(inspectIdentity({ phone: '(718) 356-5168', phoneUnformatted: '  ', countryCode: 'US' }).phoneE164).toBe('+17183565168');
    expect(inspectIdentity({ phone: '0912 345 678', country: 'Vietnam' }).phoneE164).toBe('+84912345678');
  });

  it('does not dedupe a shared host, and turns a profile URL into a handle or page', () => {
    const instagram = inspectIdentity({
      website: 'https://www.instagram.com/bswbayarea/',
      placeId: 'ChIJoneplace',
    });
    expect(instagram.errors).toEqual([]);
    expect(instagram.websiteDomain).toBeUndefined();
    expect(instagram.domain).toBeUndefined();
    expect(instagram.instagramHandle).toBe('bswbayarea');
    expect(instagram.dedupeKeys).toEqual(['instagram:bswbayarea', 'place:ChIJoneplace']);

    const invite = inspectIdentity({ website: 'https://www.instagram.com/invites/contact/?i=abc', placeId: 'ChIJinvite' });
    expect(invite.instagramHandle).toBeUndefined();
    expect(invite.websiteDomain).toBeUndefined();

    const facebook = inspectIdentity({ website: 'https://www.facebook.com/Catsbeautysupply', placeId: 'ChIJfb1' });
    const otherPage = inspectIdentity({ website: 'https://m.facebook.com/persuasivehairbycristina/', placeId: 'ChIJfb2' });
    expect(facebook.facebookPath).toBe('catsbeautysupply');
    expect(facebook.websiteDomain).toBeUndefined();
    expect(matchedFields({ facebookPath: 'catsbeautysupply', placeId: 'ChIJother' }, facebook)).toEqual(['facebook']);
    expect(matchedFields({ facebookPath: otherPage.facebookPath, placeId: 'ChIJfb2' }, facebook)).toEqual([]);
    expect(inspectIdentity({ website: 'https://facebook.com/share/19eYhKUUUE/' }).facebookPath).toBeUndefined();
    expect(inspectIdentity({ website: 'https://linktr.ee/summerfreemanhair' }).websiteDomain).toBe('linktr.ee/summerfreemanhair');
  });

  it('classifies website social links into their own scoring channel and keeps existing identities', () => {
    const instagram = inspectIdentity({ website: 'https://m.instagr.am/Salon.Name/' });
    expect(instagram.instagramHandle).toBe('salon.name');
    expect(instagram.websiteDomain).toBeUndefined();
    expect(scoreLead(scoreInputFromRecord({ instagramHandle: instagram.instagramHandle, websiteDomain: instagram.websiteDomain }))).toBe(25);

    const facebook = inspectIdentity({ website: 'https://m.facebook.com/MySalon/' });
    expect(facebook.facebookPath).toBe('mysalon');
    expect(facebook.websiteDomain).toBeUndefined();
    expect(scoreLead(scoreInputFromRecord({ facebookPath: facebook.facebookPath, websiteDomain: facebook.websiteDomain }))).toBe(5);

    for (const website of ['https://linktr.ee/salon', 'https://booksy.com/en-us/123_salon']) {
      const identity = inspectIdentity({ website });
      expect(identity.websiteDomain).toBeTruthy();
      expect(scoreLead(scoreInputFromRecord({ websiteDomain: identity.websiteDomain }))).toBe(15);
    }

    const existingInstagram = inspectIdentity({ website: 'https://instagram.com/new.handle', instagramHandle: 'old.handle' });
    expect(existingInstagram.instagramHandle).toBe('old.handle');
    expect(scoreLead(scoreInputFromRecord({ instagramHandle: existingInstagram.instagramHandle, websiteDomain: existingInstagram.websiteDomain }))).toBe(25);
    const existingFacebook = inspectIdentity({ website: 'https://facebook.com/new.page', facebookPath: 'old.page' });
    expect(existingFacebook.facebookPath).toBe('old.page');
  });

  it('keeps chain branches with different place ids, including a shared phone or store domain', () => {
    const branch = inspectIdentity({
      phone: '+15125058525',
      website: 'https://stores.sallybeauty.com/ca/fresno/beauty-supply-fresno-ca-2957.html?utm_source=GMB',
      placeId: 'ChIJbranchA',
    });
    const other = {
      phoneKeys: ['+15125058525'],
      domain: 'stores.sallybeauty.com',
      websiteDomain: 'stores.sallybeauty.com/ca/eureka/other.html',
      placeId: 'ChIJbranchB',
    };
    expect(branch.domain).toBe('stores.sallybeauty.com');
    expect(branch.websiteDomain).toBe('stores.sallybeauty.com/ca/fresno/beauty-supply-fresno-ca-2957.html');
    expect(matchedFields(other, branch)).toEqual([]);
    expect(relatedFields(other, branch)).toEqual(['phone', 'website']);
    expect(matchedFields({ ...other, placeId: 'ChIJbranchA' }, branch)).toEqual(['phone', 'placeId']);
    expect(matchedFields({
      phoneKeys: ['+15125058525'],
      websiteDomain: 'deeprootsatxsalon.com',
      domain: 'deeprootsatxsalon.com',
    }, inspectIdentity({ phone: '+15125058525', website: 'http://deeprootsatxsalon.com/', placeId: 'ChIJonlyone' }))).toEqual(['phone', 'website']);
  });
});
