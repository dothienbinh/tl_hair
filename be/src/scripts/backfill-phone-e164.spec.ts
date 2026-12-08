import { planPhoneBackfill, phoneDuplicatePairs, phoneScoreDistribution } from './backfill-phone-e164';

describe('phone E.164 backfill planning', () => {
  it('plans a regional phone and its score without mutating the lead', () => {
    const lead = { _id: 'us-1', businessName: 'Salon', phone: '(559) 431-7394', country: 'United States', score: 0, potentialScore: 0 };
    const plan = planPhoneBackfill(lead);
    expect(plan.set.phoneE164).toBe('+15594317394');
    expect(plan.set.phoneKeys).toEqual(['+15594317394']);
    expect(plan.set.dedupeKeys).toEqual(['phone:+15594317394']);
    expect(plan.set.phoneNeedsReview).toBe(false);
    expect(plan.set.potentialScore).toBe(30);
    expect(lead.phone).toBe('(559) 431-7394');
  });

  it('flags uninferable numbers and leaves no phone keys', () => {
    const plan = planPhoneBackfill({ _id: 'unknown', businessName: 'Unknown', phone: '0901234567', phoneKeys: ['+84901234567'], dedupeKeys: ['phone:+84901234567'] });
    expect(plan.set.phoneNeedsReview).toBe(true);
    expect(plan.set.phoneKeys).toBeUndefined();
    expect(plan.unset.phoneKeys).toBe(1);
    expect(plan.set.dedupeKeys).toEqual([]);
  });

  it('is idempotent once the planned values are applied', () => {
    const first = planPhoneBackfill({ _id: 'vn', businessName: 'Salon', phone: '0901234567', country: 'Việt Nam' });
    const next = { _id: 'vn', businessName: 'Salon', phone: '0901234567', country: 'Việt Nam', ...first.set };
    const second = planPhoneBackfill(next);
    expect(second.changed).toBe(false);
    expect(second.scoreChanged).toBe(false);
    const invalid = { _id: 'unknown', businessName: 'Unknown', phone: '0901234567' };
    const invalidFirst = planPhoneBackfill(invalid);
    expect(planPhoneBackfill({ ...invalid, ...invalidFirst.set }).changed).toBe(false);
  });

  it('repairs a stale E.164 value and does not overwrite the raw phone', () => {
    const lead = { _id: 'wrong', businessName: 'Salon', phone: '020 7946 0958', countryCode: 'GB', phoneE164: '+12079460958' };
    const plan = planPhoneBackfill(lead);
    expect(plan.set.phoneE164).toBe('+442079460958');
    expect(plan.set.phoneKeys).toEqual(['+442079460958']);
    expect(plan.set.dedupeKeys).toContain('phone:+442079460958');
    expect(lead.phone).toBe('020 7946 0958');
  });

  it('uses phoneUnformatted first and categorizes unresolved values', () => {
    expect(planPhoneBackfill({ phone: null, phoneUnformatted: '+1 718 356 5168' }).set.phoneE164).toBe('+17183565168');
    expect(planPhoneBackfill({ phone: '0912 345 678' }).reason).toBe('no_country');
    expect(planPhoneBackfill({ phone: 'not a number', country: 'US' }).reason).toBe('invalid_number');
    expect(planPhoneBackfill({ phone: '  ' }).reason).toBeUndefined();
  });

  it('builds duplicate pairs only from valid phone keys', () => {
    const pairs = phoneDuplicatePairs([
      { _id: 'a', businessName: 'Salon', phoneKeys: ['+15594317394'] },
      { _id: 'b', businessName: 'Salon', phoneKeys: ['+15594317394'] },
      { _id: 'c', businessName: 'Salon', phoneNeedsReview: true },
    ]);
    expect(pairs).toEqual([{ leadA: 'a', leadB: 'b', matchedOn: ['name', 'phone'] }]);
    expect(phoneScoreDistribution([{ score: 20 }, { potentialScore: 20 }, { score: 0 }])).toEqual({ '0': 1, '20': 2 });
  });
});
