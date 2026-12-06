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
