import { canEnrichLead, canTransition } from '../common/constants';
import { emptySeen, planLeadMigration } from './system-of-record.migration';

describe('system-of-record migration', () => {
  it('maps legacy statuses and keeps the oldest normalized phone, handle, and domain', () => {
    const seen = emptySeen();
    const first = planLeadMigration({
      _id: 'a',
      status: 'drafted',
      phone: '0901234567',
      country: 'Việt Nam',
      instagramUrl: '@Salon.Name',
      website: 'https://www.Example.com/catalog',
      source: 'apify_google_maps',
    }, seen);
    const second = planLeadMigration({
      _id: 'b',
      status: 'converted',
      phone: '+84 90 123 4567',
      whatsapp: '0901234567',
      country: 'Việt Nam',
      instagramUrl: 'https://instagram.com/salon.name/',
      website: 'example.com',
    }, seen);

    expect(first.set.status).toBe('qualified');
    expect(first.set.phoneE164).toBe('+84901234567');
    expect(first.set.instagramHandle).toBe('salon.name');
    expect(first.set.websiteDomain).toBe('example.com');
    expect(first.conflict).toBe(false);
    expect(first.set.phone).toBeUndefined();

    expect(second.set.status).toBe('won');
    expect(second.set.phoneE164).toBeUndefined();
    expect(second.unset.phoneE164).toBeUndefined();
    expect(second.set.dedupeConflict).toBe(true);
    expect(second.conflict).toBe(true);
    expect(second.set.phone).toBeUndefined();
    expect(second.unset.phone).toBeUndefined();
    expect(second.set.instagramHandle).toBeUndefined();
    expect(second.set.websiteDomain).toBeUndefined();
  });

  it('keeps the oldest place id, including one recovered from a Maps URL', () => {
    const seen = emptySeen();
    const first = planLeadMigration({
      _id: 'old',
      status: 'new',
      phone: '0901234567',
      country: 'Việt Nam',
      googleMapsUrl: 'https://www.google.com/maps/search/?api=1&query=Salon&query_place_id=ChIJoldestplace',
    }, seen);
    const second = planLeadMigration({
      _id: 'new',
      status: 'new',
      placeId: 'ChIJoldestplace',
      phone: '+84901234567',
    }, seen);
    expect(first.set.placeId).toBe('ChIJoldestplace');
    expect(first.set.phoneE164).toBe('+84901234567');
    expect(first.set.hasPlaceId).toBe(true);
    expect(first.conflict).toBe(false);
    expect(second.conflict).toBe(true);
    expect(second.set.placeId).toBeUndefined();
    expect(second.set.phoneE164).toBeUndefined();
    expect(second.set.hasPlaceId).toBe(false);
  });

  it('lets two different place ids keep a shared phone and records hasPlaceId', () => {
    const seen = emptySeen();
    const first = planLeadMigration({
      _id: 'branch-a',
      status: 'new',
      placeId: 'ChIJbranchA',
      phone: '+15125058525',
      website: 'https://deeprootsatxsalon.com',
      source: 'manual',
    }, seen);
    const second = planLeadMigration({
      _id: 'branch-b',
      status: 'new',
      placeId: 'ChIJbranchB',
      phone: '+15125058525',
      website: 'https://deeprootsatxsalon.com',
      source: 'manual',
    }, seen);
    expect(first.conflict).toBe(false);
    expect(second.conflict).toBe(false);
    expect(first.set.hasPlaceId).toBe(true);
    expect(second.set.hasPlaceId).toBe(true);
    expect(second.set.phoneE164).toBe('+15125058525');
    expect(second.unset.phoneE164).toBeUndefined();
  });

  it('backfills hasPlaceId on a lead the previous migration already normalized', () => {
    const plan = planLeadMigration({
      _id: 'partial',
      status: 'qualified',
      phone: '0901234567',
      country: 'Việt Nam',
      phoneE164: '+84901234567',
      phoneKeys: ['+84901234567'],
      dedupeKeys: ['phone:+84901234567'],
      dedupeConflict: false,
      source: 'manual',
    }, emptySeen());
    expect(plan.set.hasPlaceId).toBe(false);
    expect(plan.changed).toBe(true);
    expect(plan.set.phoneE164).toBeUndefined();
  });

  it('is idempotent when the same oldest lead is planned again on a fresh index', () => {
    const original = {
      _id: 'a',
      status: 'qualified',
      phone: '0901234567',
      country: 'Việt Nam',
      phoneE164: '+84901234567',
      phoneKeys: ['+84901234567'],
      instagramUrl: 'salon.name',
      instagramHandle: 'salon.name',
      website: 'example.com',
      websiteDomain: 'example.com',
      domain: 'example.com',
      dedupeKeys: ['phone:+84901234567', 'instagram:salon.name', 'website:example.com'],
      dedupeConflict: false,
      hasPlaceId: false,
      phoneNeedsReview: false,
      source: 'manual',
    };
    const plan = planLeadMigration(original, emptySeen());
    expect(plan.changed).toBe(false);
  });
});

  it('recomputes the potential score when it backfills a missing phoneE164', () => {
    const plan = planLeadMigration({
      _id: 'unnormalized',
      status: 'new',
      phone: '0901234567',
      country: 'Việt Nam',
      instagramUrl: 'salon.name',
      website: 'example.com',
      address: 'Hanoi',
      email: 'a@b.vn',
      source: 'manual',
      score: 40,
      potentialScore: 40,
    }, emptySeen());
    expect(plan.set.phoneE164).toBe('+84901234567');
    expect(plan.set.potentialScore).toBe(90);
    expect(plan.set.score).toBe(90);
  });

describe('lead rules', () => {
  it('follows the six-status flow and permits scoped lead finders to enrich existing leads', () => {
    expect(canTransition('new', 'contacted')).toBe(true);
    expect(canTransition('contacted', 'replied')).toBe(true);
    expect(canTransition('replied', 'interested')).toBe(true);
    expect(canTransition('interested', 'won')).toBe(true);
    expect(canTransition('interested', 'lost')).toBe(true);
    expect(canTransition('new', 'won')).toBe(false);
    expect(canTransition('lost', 'new')).toBe(false);
    expect(canEnrichLead('lead_finder', 'new')).toBe(true);
    expect(canEnrichLead('lead_finder', 'qualified')).toBe(true);
    expect(canEnrichLead('lead_finder', 'contacted')).toBe(true);
    expect(canEnrichLead('lead_finder', 'won')).toBe(true);
    expect(canEnrichLead('admin', 'won')).toBe(true);
    expect(canEnrichLead('sales_lead', 'new')).toBe(false);
    expect(canEnrichLead('viewer', 'new')).toBe(false);
  });
});
