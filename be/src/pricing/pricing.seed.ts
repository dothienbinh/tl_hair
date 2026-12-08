import { PRODUCT_SEED, SHIPPING_SEED } from './verified-seed';

const cents = (usd: number) => Math.round(usd * 100);
const gradeNames: Record<string, string> = {
  double_drawn: 'Double Drawn',
  super_double: 'Super Double',
  single_drawn: 'Single Drawn',
};

export const DEFAULT_PRICES = PRODUCT_SEED.sheets.flatMap(
  (sheet: any, index: number) => {
    const table = index + 1;
    if (sheet.id === 'closure_frontal') {
      return sheet.lengths.flatMap((length: any) =>
        Object.entries(length.prices).map(([product, usd]) => ({
          key: `${table}|${product}||${length.inch}`,
          table,
          product,
          grade: '',
          lengthInch: length.inch,
          lengthCm: length.cm,
          amountCents: cents(Number(usd)),
          unit: 'USD/pcs',
        })),
      );
    }
    return sheet.lengths.flatMap((length: any) =>
      Object.entries(length.prices).map(([grade, usd]) => ({
        key: `${table}|${sheet.product_type}|${gradeNames[grade] ?? grade}|${length.inch}`,
        table,
        product: sheet.product_type,
        grade: gradeNames[grade] ?? grade,
        lengthInch: length.inch,
        lengthCm: length.cm,
        amountCents: cents(Number(usd)),
        unit: sheet.unit === 'kg' ? 'USD/kg' : 'USD/100g',
      })),
    );
  },
);

function addonRows(sheet: any, table: number) {
  const result: any[] = [];
  for (const addon of sheet.addons ?? []) {
    const base = {
      table,
      name: addon.label,
      active: true,
      amountCents: addon.amount_usd == null ? 0 : cents(addon.amount_usd),
      minAmountCents:
        addon.amount_min == null ? undefined : cents(addon.amount_min),
      maxAmountCents:
        addon.amount_max == null ? undefined : cents(addon.amount_max),
      unit:
        addon.unit === 'kg'
          ? 'USD/kg'
          : addon.unit === 'pcs'
            ? 'USD/pcs'
            : 'USD/100g',
    };
    const code = String(addon.code).toLowerCase().replaceAll('_', '-');
    const appliesTo = addon.applies_to;
    if (addon.code === 'LUXURY') continue;
    if (table === 1) {
      const common = { ...base, product: 'bulk' };
      if (addon.code === 'CURLY_WAVY') {
        result.push({
          ...common,
          key: 'bulk-curly',
          name: 'Curly',
          selectOneGroup: 'texture',
        });
        result.push({
          ...common,
          key: 'bulk-wavy',
          name: 'Wavy',
          selectOneGroup: 'texture',
        });
      } else if (addon.code === 'TIPS_UIV_FLAT') {
        for (const tip of ['U', 'I', 'V', 'Flat tip']) {
          result.push({
            ...common,
            key: `bulk-${tip.toLowerCase().replace(' ', '-')}`,
            name: tip,
            selectOneGroup: 'construction',
          });
        }
      } else {
        const group = [
          'TAPE',
          'WEFT',
          'TIPS_UIV_FLAT',
          'CLIP_IN',
          'PONYTAIL',
        ].includes(addon.code)
          ? 'construction'
          : addon.code.startsWith('COLOR')
            ? 'color'
            : 'texture';
        const normalizedCents =
          addon.code === 'PONYTAIL'
            ? cents(addon.amount_usd * 10)
            : common.amountCents;
        const normalizedUnit =
          addon.code === 'PONYTAIL' ? 'USD/kg' : common.unit;
        result.push({
          ...common,
          key: `bulk-${code}`,
          amountCents: normalizedCents,
          unit: normalizedUnit,
          selectOneGroup: group,
        });
      }
    } else if (table === 2) {
      const product = appliesTo;
      if (addon.code === 'TEXTURE') {
        for (const texture of ['Wave', 'Curly', 'Bone straight']) {
          result.push({
            ...base,
            key: `${product}-texture-${texture.toLowerCase().replace(' ', '-')}`,
            name: texture,
            product,
            selectOneGroup: 'texture',
          });
        }
        continue;
      }
      result.push({
        ...base,
        key: `${product}-${code}`,
        product,
        selectOneGroup: code === 'texture' ? 'texture' : 'color',
      });
    } else {
      const group = addon.code.startsWith('COLOR') ? 'color' : 'texture';
      result.push({
        ...base,
        key: `weft-${code}`,
        product: 'weft',
        selectOneGroup: group,
      });
    }
  }
  return result;
}

export const DEFAULT_SURCHARGES = PRODUCT_SEED.sheets.flatMap(
  (sheet: any, index: number) => addonRows(sheet, index + 1),
);

const EU27 = [
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'HU',
  'IE',
  'IT',
  'LV',
  'LT',
  'LU',
  'MT',
  'NL',
  'PL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
];
export const DEFAULT_MARKET_GROUPS = [
  {
    key: 'A',
    name: 'Nhóm A',
    countries: ['US', 'CA', 'MX', ...EU27, 'GB', 'CH', 'NO'],
  },
  { key: 'B', name: 'Nhóm B', countries: [], defaultForUnlisted: true },
];

export const DEFAULT_SETTINGS = [
  { key: 'exchangeRateVndUsd', value: 25000, updatedAt: new Date() },
  { key: 'packagingKgPerParcel', value: 0.3 },
  { key: 'packagingPercent', value: 5 },
  { key: 'closureWeightKg', value: 0.05 },
  { key: 'frontalWeightKg', value: 0.08 },
  { key: 'volumetricDivisor', value: 5000 },
  { key: 'roundUpStepKg', value: 0.5 },
  { key: 'safetyMarginPercent', value: 0 },
  { key: 'quoteValidityDays', value: 7 },
  { key: 'luxuryPercent', value: 15 },
  { key: 'colorRangeThresholdInch', value: 20 },
  { key: 'bulkGroupBPriceTable', value: 1 },
];

const serviceLabels: Record<string, string> = {
  ups_vn: 'UPS VN',
  fedex_vn: 'FedEx VN',
  dhl_vn: 'DHL VN',
  dhl_sin: 'DHL SIN',
};

type RegionDefinition = { key: string; label: string; zones: Record<string, string> };
type CountryZoneDefinition = { name: string; mainZones: Record<string, string>; regions: RegionDefinition[]; ambiguous?: boolean };

// Shared by seed normalization, runtime zone selection, catalog consumers and
// startup repair. Missing carrier entries mean that carrier keeps its main zone.
export const SHIPPING_ZONE_DEFINITIONS: Record<string, CountryZoneDefinition> = {
  ES: { name: 'Spain', mainZones: { 'UPS VN': '6', 'DHL VN': 'Vùng 8', 'DHL SIN': 'EU 1' }, regions: [
    { key: 'canary-islands', label: 'Quần đảo Canary', zones: { 'UPS VN': '18', 'DHL VN': 'Vùng 10', 'DHL SIN': 'Zone 7' } },
    { key: 'ceuta-melilla', label: 'Ceuta / Melilla', zones: { 'UPS VN': '18' } },
  ] },
  PT: { name: 'Portugal', mainZones: { 'UPS VN': '7' }, regions: [
    { key: 'azores-madeira', label: 'Azores / Madeira', zones: { 'UPS VN': '19' } },
  ] },
  IT: { name: 'Italy', mainZones: { 'UPS VN': '6' }, regions: [
    { key: 'livigno-lake-lugano', label: 'Livigno / Lake Lugano', zones: { 'UPS VN': '18' } },
  ] },
  NO: { name: 'Norway', mainZones: { 'UPS VN': '6' }, regions: [
    { key: 'helgeland', label: 'Helgeland', zones: { 'UPS VN': '18' } },
  ] },
  CN: { name: 'China', mainZones: {}, ambiguous: true, regions: [
    { key: 'south', label: 'Nam Trung Quốc', zones: { 'UPS VN': '10', 'FedEx VN': 'K', 'DHL VN': 'Vùng 2', 'DHL SIN': 'Zone 11' } },
    { key: 'other', label: 'Trung Quốc khác', zones: { 'UPS VN': '3', 'FedEx VN': 'W', 'DHL VN': 'Vùng 5', 'DHL SIN': 'Zone 11' } },
  ] },
  MP: { name: 'Northern Mariana Islands', mainZones: { 'UPS VN': '22' }, regions: [
    { key: 'saipan-tinian-rota', label: 'Saipan / Tinian / Rota', zones: { 'UPS VN': '23' } },
  ] },
};

export function duplicateCountryZones(rates: any[]) {
  const byCarrier = new Map<string, Map<string, Set<string>>>();
  for (const rate of rates) for (const country of rate.countries ?? []) {
    const zones = byCarrier.get(rate.carrier) ?? new Map<string, Set<string>>();
    const countryZones = zones.get(country) ?? new Set<string>();
    countryZones.add(rate.zone);
    zones.set(country, countryZones);
    byCarrier.set(rate.carrier, zones);
  }
  const duplicates = new Map<string, { iso2: string; carriers: Record<string, string[]> }>();
  for (const [carrier, countries] of byCarrier) for (const [iso2, zones] of countries) {
    if (zones.size < 2) continue;
    const row = duplicates.get(iso2) ?? { iso2, carriers: {} };
    row.carriers[carrier] = [...zones];
    duplicates.set(iso2, row);
  }
  return [...duplicates.values()].sort((a, b) => a.iso2.localeCompare(b.iso2));
}

export function normalizeDuplicateZoneCountries(rates: any[]) {
  const duplicateZoneCountries = duplicateCountryZones(rates);
  const normalized = rates.map((rate) => ({ ...rate, countries: [...(rate.countries ?? [])] }));
  for (const duplicate of duplicateZoneCountries) {
    const definition = SHIPPING_ZONE_DEFINITIONS[duplicate.iso2];
    if (definition?.ambiguous) continue;
    for (const [carrier, zones] of Object.entries(duplicate.carriers)) {
      const mainZone = definition?.mainZones[carrier] ?? zones[0];
      for (const rate of normalized) {
        if (rate.carrier === carrier && rate.zone !== mainZone)
          rate.countries = rate.countries.filter((country: string) => country !== duplicate.iso2);
      }
    }
  }
  return { rates: normalized, duplicateZoneCountries };
}

export function normalizeShippingSeed(source: any) {
  const rates: any[] = [];
  const decreasingCells: any[] = [];
  const duplicateZoneCountries = new Map<string, { iso2: string; carriers: Record<string, string[]> }>();
  for (const service of source.services ?? []) {
    const carrier = serviceLabels[service.id] ?? service.id;
    const countryZone: Record<string, string> = {};
    const sourceCountryZones = new Map<string, Array<{ zone: string; name: string }>>();
    for (const entry of service.zone_countries ?? []) {
      for (const country of entry.countries ?? []) {
        const specialNames: Record<string, string> = {
          'Netherlands Antilles': 'CW',
          'Somaliland (Bắc Somali)': 'SO',
          'Somaliland, Rep Of (XS)': 'SO',
          'Cộng hòa Trung Mỹ': 'CF',
        };
        const iso2 = specialNames[country.name_in_source] ?? country.iso2;
        if (iso2) {
          const entries = sourceCountryZones.get(iso2) ?? [];
          entries.push({ zone: entry.zone, name: String(country.name_in_source ?? '') });
          sourceCountryZones.set(iso2, entries);
        }
      }
    }
    for (const [iso2, entries] of sourceCountryZones) {
      const definition = SHIPPING_ZONE_DEFINITIONS[iso2];
      const preferred = definition?.mainZones[carrier];
      const main = entries.find((entry) => entry.zone === preferred)
        ?? entries.find((entry) => entry.name.toLowerCase() === (definition?.name ?? '').toLowerCase())
        ?? entries[0];
      if (main) countryZone[iso2] = main.zone;
      if (entries.length > 1) {
        const duplicate = duplicateZoneCountries.get(iso2) ?? { iso2, carriers: {} };
        duplicate.carriers[carrier] = [...new Set(entries.map((entry) => entry.zone))];
        duplicateZoneCountries.set(iso2, duplicate);
      }
    }
    if (service.id === 'ups_vn') {
      // CNS is the Southern China zone corresponding to rate-grid column 10.
      for (const entry of service.zone_countries ?? []) {
        if (entry.zone === 'CNS')
          for (const country of entry.countries ?? [])
            countryZone[country.iso2 ?? 'CN'] = '10';
      }
    }
    if (service.id === 'fedex_vn') {
      countryZone.IL = 'Israel';
      countryZone.MX = 'US/CA';
    }
    if (service.id === 'dhl_sin') {
      countryZone.BN = 'Brunei (BN)';
      countryZone.PK = 'PAKISTAN';
      delete countryZone.SG;
    }
    const countriesByZone = new Map<string, string[]>();
    for (const [country, zone] of Object.entries(countryZone)) {
      const list = countriesByZone.get(zone) ?? [];
      if (!list.includes(country)) list.push(country);
      countriesByZone.set(zone, list);
    }
    for (const [iso2, definition] of Object.entries(SHIPPING_ZONE_DEFINITIONS)) {
      if (!definition.ambiguous) continue;
      for (const region of definition.regions) {
        const zone = region.zones[carrier];
        if (!zone) continue;
        const list = countriesByZone.get(zone) ?? [];
        if (!list.includes(iso2)) list.push(iso2);
        countriesByZone.set(zone, list);
      }
    }
    const headers = new Set<string>([
      ...Object.keys(service.rates?.[0]?.vnd_per_shipment ?? {}),
      ...Object.keys(service.per_kg_tiers?.[0]?.vnd_per_kg ?? {}),
    ]);
    for (const zone of headers) {
      let maxLighter = 0;
      for (const bracket of service.rates ?? []) {
        const raw = Number(bracket.vnd_per_shipment?.[zone]);
        if (!Number.isFinite(raw)) continue;
        const original = Math.round(raw);
        if (original < maxLighter)
          decreasingCells.push({
            service: service.id,
            zone,
            weightKg: bracket.weight_kg,
            originalVnd: original,
            floorVnd: maxLighter,
          });
        rates.push({
          carrier,
          zone,
          countries: countriesByZone.get(zone) ?? [],
          weightKg: Number(bracket.weight_kg),
          // Keep the source sheet value intact. The running floor is applied
          // only when a quote is calculated.
          vnd: original,
          sourceVnd: original,
          fuelIncluded: service.fuel_surcharge_included ?? null,
          warning:
            service.fuel_surcharge_included == null
              ? 'phụ phí nhiên liệu chưa rõ'
              : null,
          isDecreasingCell: original < maxLighter,
        });
        maxLighter = Math.max(maxLighter, original);
      }
      const lotFloor =
        service.id === 'fedex_vn'
          ? Number(
              service.rates.find((row: any) => Number(row.weight_kg) === 20.5)
                ?.vnd_per_shipment?.[zone] ?? 0,
            )
          : 0;
      for (const tier of service.per_kg_tiers ?? []) {
        const perKg = Number(tier.vnd_per_kg?.[zone]);
        if (!Number.isFinite(perKg)) continue;
        rates.push({
          carrier,
          zone,
          countries: countriesByZone.get(zone) ?? [],
          weightKg: Number(tier.from_kg),
          maxWeightKg: Number(tier.to_kg),
          vnd: Math.round(perKg),
          perKg: true,
          floorVnd: lotFloor,
          fuelIncluded: service.fuel_surcharge_included ?? null,
          warning: null,
        });
      }
    }
  }
  return { rates, decreasingCells, duplicateZoneCountries: [...duplicateZoneCountries.values()].sort((a, b) => a.iso2.localeCompare(b.iso2)) };
}

export const DEFAULT_SHIPPING = normalizeShippingSeed(SHIPPING_SEED);
