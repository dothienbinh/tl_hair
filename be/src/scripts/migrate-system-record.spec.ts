import { makeMigrationUpdate } from './migrate-system-record';

describe('system record migration plan', () => {
  it.each([
    ['drafted', 'new'], ['approved', 'new'], ['qualified', 'new'], ['assigned', 'new'],
    ['contacted', 'contacted'], ['replied', 'replied'], ['quoted', 'interested'], ['sample', 'interested'],
    ['converted', 'won'], ['won', 'won'], ['lost', 'lost'], ['archived', 'lost'],
  ])('maps legacy status %s to %s', (oldStatus, expected) => {
    const result = makeMigrationUpdate({ _id: { getTimestamp: () => new Date('2020-01-01T00:00:00Z') }, businessName: 'Salon', status: oldStatus }, new Date('2026-01-01T00:00:00Z'));
    expect(result.$set.status).toBe(expected);
    if (expected === 'lost') expect(result.$set.lostReason).toBe('Khác');
  });

  it('sets a missing createdAt from the ObjectId timestamp and calculates normalized fields and score', () => {
    const createdAt = new Date('2020-01-01T00:00:00Z');
    const result = makeMigrationUpdate({
      _id: { getTimestamp: () => createdAt }, businessName: 'SÁLON Tóc', status: 'new',
      phone: '+84901234567', instagramUrl: '@salon.toc', website: 'https://www.salon.vn/path', address: 'Hà Nội',
    });
    expect(result.$set.createdAt).toEqual(createdAt);
    expect(result.$set.nameMatchKey).toBe('salontoc');
    expect(result.$set.instagramHandle).toBe('salon.toc');
    expect(result.$set.websiteDomain).toBe('salon.vn');
    expect(result.$set.potentialScore).toBe(80);
  });
});
