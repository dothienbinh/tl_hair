import { planCountryBackfill } from './backfill-countries';

describe('country backfill', () => {
  it('fills derivable country fields and remains idempotent', () => {
    const row = { _id: 'lead-1', countryCode: 'US', phone: '+1 202 555 0100' };
    const first = planCountryBackfill(row);
    expect(first).toEqual({ id: 'lead-1', set: { country: 'Mỹ' } });
    expect(planCountryBackfill({ ...row, ...first?.set })).toBeNull();
  });

  it('uses an international phone only when country fields cannot identify a country', () => {
    expect(planCountryBackfill({ _id: 'lead-2', phone: '+52 55 1234 5678' })).toEqual({ id: 'lead-2', set: { countryCode: 'MX', country: 'Mexico' } });
  });
});
