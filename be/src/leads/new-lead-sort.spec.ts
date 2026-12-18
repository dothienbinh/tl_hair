import { compareNewLeads, planDuplicateGroup } from './new-lead-sort';

describe('new lead ordering', () => {
  it('uses potential score, newest date, review count nulls last, then Vietnamese collation', () => {
    const rows = [
      { businessName: 'Zed', potentialScore: 70, createdAt: '2026-12-01', reviewsCount: 10 },
      { businessName: 'Earlier', potentialScore: 80, createdAt: '2026-11-01', reviewsCount: 1 },
      { businessName: 'Newer', potentialScore: 80, createdAt: '2026-12-01' },
      { businessName: 'Ten', potentialScore: 80, createdAt: '2026-12-01', reviewsCount: 10 },
      { businessName: 'Mười', potentialScore: 80, createdAt: '2026-12-01', reviewsCount: 10 },
      { businessName: 'Fallback', score: 90, createdAt: '2026-12-02' },
    ].sort(compareNewLeads);
    expect(rows.map((row) => row.businessName)).toEqual(['Fallback', 'Mười', 'Ten', 'Newer', 'Earlier', 'Zed']);
  });
});

describe('duplicate hiding plan', () => {
  it('chooses message history before richer contact and is idempotent', () => {
    expect(planDuplicateGroup([
      { id: 'a', businessName: 'A', hasHistory: false, filledContactFields: 7 },
      { id: 'b', businessName: 'B', hasHistory: true, filledContactFields: 1 },
      { id: 'c', businessName: 'C', hasHistory: false, filledContactFields: 2, alreadyHidden: true },
    ])).toMatchObject({ primaryId: 'b', reason: 'message-history', hidden: [{ id: 'a' }] });
  });
  it('keeps the richer record when neither has history and never plans deletion', () => {
    expect(planDuplicateGroup([
      { id: 'a', businessName: 'A', hasHistory: false, filledContactFields: 2 },
      { id: 'b', businessName: 'B', hasHistory: false, filledContactFields: 5 },
    ])).toMatchObject({ primaryId: 'b', reason: 'richer-contact', hidden: [{ id: 'a' }] });
  });
});
