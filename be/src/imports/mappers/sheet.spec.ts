import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { inspectIdentity, matchedFields, type LeadIdentity } from '../../identity/dedupe';
import { mapActor } from './index';
import { streetText } from './sheet';

function load(name: string) {
  return JSON.parse(readFileSync(join(__dirname, 'fixtures', name), 'utf8')) as unknown;
}

type Stored = {
  phoneKeys: string[];
  instagramHandle?: string;
  websiteDomain?: string;
  placeId?: string;
};

function importRows(raw: unknown[], stored: Stored[]) {
  const mapped = mapActor('sheet:Trang tính1', raw);
  if ('error' in mapped) throw new Error(mapped.error);
  const counts = { added: 0, duplicate: 0, error: 0 };
  const reasons = new Map<string, number>();
  const duplicateFields = new Map<string, number>();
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
      const field = matchedFields(match, identity)[0] ?? 'unknown';
      duplicateFields.set(field, (duplicateFields.get(field) ?? 0) + 1);
      continue;
    }
    counts.added += 1;
    stored.push(remember(identity));
  }
  return { counts, reasons, duplicateFields };
}

function remember(identity: LeadIdentity): Stored {
  return {
    phoneKeys: identity.phoneKeys,
    instagramHandle: identity.instagramHandle,
    websiteDomain: identity.websiteDomain,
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

    expect(rows.rows[2].lead?.phone).toBe('+13478586891');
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
    expect(first.counts).toEqual({ added: 585, duplicate: 123, error: 0 });
    expect(Object.fromEntries(first.duplicateFields)).toEqual({ phone: 7, website: 116 });
    expect(second.counts).toEqual({ added: 0, duplicate: 708, error: 0 });
    expect([...first.reasons.entries()]).toEqual([]);
  });
});
