import { normalizeLeadPage } from './lead-list-query';

describe('normalizeLeadPage', () => {
  it('caps page size and clamps offset', () => {
    expect(normalizeLeadPage(1000, -4)).toEqual({ limit: 200, skip: 0 });
  });

  it('uses a bounded default for invalid values', () => {
    expect(normalizeLeadPage(Number.NaN, Number.NaN)).toEqual({ limit: 100, skip: 0 });
  });
});
