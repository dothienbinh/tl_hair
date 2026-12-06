import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inspectIdentity, matchedFields, relatedFields, type LeadIdentity } from '../../identity/dedupe';
import { mapActor } from './index';
import { parseCityStateCountry, streetText } from './sheet';

function load(name: string) {
  return JSON.parse(readFileSync(join(__dirname, 'fixtures', name), 'utf8')) as unknown;
}

type Stored = {
  title: string;
  phoneKeys: string[];
  instagramHandle?: string;
  websiteDomain?: string;
  domain?: string;
  facebookPath?: string;
  placeId?: string;
};

function importRows(raw: unknown[], stored: Stored[]) {
  const mapped = mapActor('sheet:Trang tính1', raw);
  if ('error' in mapped) throw new Error(mapped.error);
  const counts = { added: 0, duplicate: 0, error: 0 };
  const reasons = new Map<string, number>();
  const duplicateFields = new Map<string, number>();
  const duplicates: { title: string; field: string }[] = [];
  const relatedFieldsCount = new Map<string, number>();
  let related = 0;
  let placeIdDuplicates = 0;
  for (const row of mapped.rows) {
    if (row.error || !row.lead) {
      counts.error += 1;
      const reason = row.error ?? 'Empty lead';
      reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
      continue;
    }
    const identity = inspectIdentity(row.lead);
    if (identity.errors.length) {
      counts.error += 1;
      const reason = identity.errors[0].message;
      reasons.set(reason, (reasons.get(reason) ?? 0) + 1);
      continue;
    }
    const match = stored.find((item) => matchedFields(item, identity).length > 0);
    if (match) {
      counts.duplicate += 1;
      const fields = matchedFields(match, identity);
      const field = fields[0] ?? 'unknown';
      duplicateFields.set(field, (duplicateFields.get(field) ?? 0) + 1);
      if (fields.includes('placeId')) placeIdDuplicates += 1;
      duplicates.push({ title: row.lead.businessName, field });
      continue;
    }
    const relation = stored.flatMap((item) => relatedFields(item, identity));
    if (relation.length) {
      related += 1;
      for (const field of new Set(relation)) relatedFieldsCount.set(field, (relatedFieldsCount.get(field) ?? 0) + 1);
    }
    counts.added += 1;
    stored.push(remember(identity, row.lead.businessName));
  }
  return { counts, reasons, duplicateFields, duplicates, related, relatedFieldsCount, placeIdDuplicates };
}

function remember(identity: LeadIdentity, title: string): Stored {
  return {
    title,
    phoneKeys: identity.phoneKeys,
    instagramHandle: identity.instagramHandle,
    websiteDomain: identity.websiteDomain,
    domain: identity.domain,
    facebookPath: identity.facebookPath,
    placeId: identity.placeId,
  };
}

describe('sheet mapper', () => {
  const sample = load('sheet-trang-tinh1-sample.json') as { rows: unknown[] };

  it('maps the cleaned Trang tính1 sample, including a wrapped file', () => {
    const rows = mapActor('sheet:Trang tính1', sample.rows);
    if ('error' in rows) throw new Error(rows.error);
    expect(rows.rows[0].lead).toMatchObject({
      businessName: 'Hair By Ester',
      type: 'Hair extension technician',
      customerType: 'salon',
      street: '123-08 Metropolitan Ave',
      city: 'Kew Gardens',
      state: 'New York',
      country: 'US',
      countryCode: 'US',
      website: 'http://hairbyester.com/',
      domain: 'hairbyester.com',
      placeId: 'ChIJ38H5PXMOEggRuLIqklO-ySw',
      scrapedAt: '2025-09-03T00:00:00',
      callingCode: '1',
    });
    expect(rows.rows[0].lead?.phone).toBeUndefined();
    expect(rows.rows[0].lead?.categories).toBeUndefined();
    expect(inspectIdentity(rows.rows[0].lead ?? {}).errors).toEqual([]);

    expect(rows.rows[1].lead?.placeId).toBe('ChIJ_Sn7erRmwokRmXNOzDgBbSo');
    expect(rows.rows[1].lead?.phone).toBeUndefined();
    expect(rows.rows[1].lead?.website).toBeUndefined();
    expect(rows.rows[1].lead?.domain).toBeUndefined();
    expect(inspectIdentity(rows.rows[1].lead ?? {}).dedupeKeys).toEqual(['place:ChIJ_Sn7erRmwokRmXNOzDgBbSo']);

    expect(rows.rows[2].lead?.phone).toBe('(347) 858-6891');
    expect(rows.rows[2].lead?.domain).toBe('prhairextension.com');
    expect(inspectIdentity(rows.rows[2].lead ?? {}).phoneE164).toBe('+13478586891');

    const wrapped = mapActor('sheet:Trang tính1', [sample]);
    if ('error' in wrapped) throw new Error(wrapped.error);
    expect(wrapped.rows.map((row) => row.lead?.placeId)).toEqual(rows.rows.map((row) => row.lead?.placeId));
  });

  it('turns a numeric street into a string without a trailing .0', () => {
    expect(streetText(1830.0)).toBe('1830');
    expect(streetText(5100.0)).toBe('5100');
  });

  it('parses a two-part city and region when Country Code is missing', () => {
    expect(parseCityStateCountry('New York, New York')).toEqual({ city: 'New York', state: 'New York' });
    expect(parseCityStateCountry('123 Main St, Testville')).toEqual({ state: 'Testville' });
  });

  it('preserves three-part parsing and two-part parsing when Country Code is present', () => {
    expect(parseCityStateCountry('123 Main St, Testville, California, US')).toEqual({ city: 'Testville', state: 'California', country: 'US' });
    expect(parseCityStateCountry('Testville, California, US')).toEqual({ city: 'Testville', state: 'California', country: 'US' });
    expect(parseCityStateCountry('New York, New York', 'US')).toEqual({ state: 'New York', country: 'New York' });
  });

  it('imports the full 708-row sheet twice and the second pass is all duplicates', () => {
    const raw = load('raw-google-maps-sheet.json') as Array<Record<string, unknown>>;
    expect(raw).toHaveLength(708);
    const mapped = mapActor('sheet:Trang tính1', raw);
    if ('error' in mapped) throw new Error(mapped.error);
    const dropped = raw.flatMap((row, index) => {
      const phone = typeof row.Phone === 'string' ? row.Phone.replace(/['’]+$/g, '').trim() : '';
      return phone && !mapped.rows[index].lead?.phone ? [phone] : [];
    });
    expect(dropped).toEqual([]);
    const stored: Stored[] = [];
    const first = importRows(raw, stored);
    const second = importRows(raw, stored);
    expect(first.counts).toEqual({ added: 708, duplicate: 0, error: 0 });
    expect(first.duplicates).toEqual([]);
    expect(first.related).toBe(66);
    expect(Object.fromEntries(first.relatedFieldsCount)).toEqual({ phone: 7, website: 63 });
    expect(second.counts).toEqual({ added: 0, duplicate: 708, error: 0 });
    expect(second.placeIdDuplicates).toBe(708);
    expect(Object.fromEntries(second.duplicateFields)).toEqual({ phone: 659, website: 14, placeId: 35 });
  });
});
