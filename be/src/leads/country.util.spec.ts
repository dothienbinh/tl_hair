import { normalizeCountry } from './country.util';

describe('normalized country display', () => {
  it('prefers ISO countryCode and provides a Vietnamese name', () => {
    expect(normalizeCountry('US', null)).toEqual({ code: 'US', name: 'Mỹ' });
    expect(normalizeCountry('MX', undefined)).toEqual({ code: 'MX', name: 'Mexico' });
  });

  it('derives ISO-2 from country when countryCode is missing', () => {
    expect(normalizeCountry(undefined, 'Mexico')).toEqual({ code: 'MX', name: 'Mexico' });
    expect(normalizeCountry(undefined, 'Canada')).toEqual({ code: 'CA', name: 'Canada' });
    expect(normalizeCountry(undefined, null)).toBeNull();
  });

  it('derives country from an international phone when country values are missing', () => {
    expect(normalizeCountry(undefined, undefined, '+52 55 1234 5678')).toEqual({ code: 'MX', name: 'Mexico' });
    expect(normalizeCountry(undefined, undefined, '2025550123', '+1')).toEqual({ code: 'US', name: 'Mỹ' });
  });
});
