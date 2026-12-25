import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'node:crypto';
import { Model, Types } from 'mongoose';
import { AuditService } from '../audit/audit.service';
import type { Actor } from '../auth/roles';
import { ApiKey } from '../auth/schemas/api-key.schema';
import { Lead } from '../leads/schemas/lead.schema';
import { createStartupIndexes } from '../migrations/startup-indexes';
import {
  MarketGroup,
  PriceChange,
  PriceRow,
  PricingSetting,
  Quote,
  QuoteCounter,
  ShippingRate,
  Surcharge,
  Voucher,
} from './pricing.schemas';
import {
  DEFAULT_MARKET_GROUPS,
  DEFAULT_PRICES,
  DEFAULT_SETTINGS,
  DEFAULT_SHIPPING,
  DEFAULT_SURCHARGES,
  normalizeDuplicateZoneCountries,
  SHIPPING_ZONE_DEFINITIONS,
  normalizeShippingSeed,
} from './pricing.seed';
import { LeadsService } from '../leads/leads.service';
import { normalizeCountry } from '../leads/country.util';
import { SHIPPING_SEED } from './verified-seed';
import { resolve } from 'node:path';
import { readFile, stat } from 'node:fs/promises';

type ItemInput = {
  table: number;
  product: string;
  grade?: string;
  lengthInch: number;
  quantity: number;
  unit: 'g' | 'kg' | 'pcs';
  options?: string[];
  surchargeAmountsCents?: Record<string, number>;
};
const money = (cents: number) => Number((cents / 100).toFixed(2));
function countryCodeError(code: string, candidates: Iterable<string>) {
  const supported = new Set(candidates);
  if (supported.has(code)) return null;
  const aliases: Record<string, string> = { UK: 'GB', EL: 'GR' };
  const alias = aliases[code];
  const suggestion = alias && supported.has(alias) ? alias : undefined;
  const suffix = suggestion ? `, có phải bạn muốn dùng ${suggestion} không?` : '';
  return `Mã quốc gia không hợp lệ${suffix}`;
}
const roundHalfUp = (n: number, d: number) => {
  if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d) || d <= 0)
    throw new BadRequestException('Giá trị tiền vượt giới hạn tính toán');
  const quotient = Math.floor(n / d);
  return quotient + ((n % d) * 2 >= d ? 1 : 0);
};
export function groupForCountry(country: string, groups: any[]) {
  if (!country) throw new BadRequestException({ code: 'MARKET_UNKNOWN', message: 'Chưa xác định thị trường của khách. Hãy chọn quốc gia nhận hàng.' });
  if (groups.some((g) => g.key === 'A' && g.countries?.includes(country.toUpperCase()))) return 'A';
  const fallback = groups.find((g) => g.defaultForUnlisted === true);
  if (!fallback || !['A', 'B'].includes(fallback.key)) throw new BadRequestException({ code: 'MARKET_UNKNOWN', message: 'Chưa xác định thị trường của khách. Hãy chọn quốc gia nhận hàng.' });
  return fallback.key;
}
export function calculateVoucherDiscount(subtotalCents: number, voucher: any) {
  const raw =
    voucher.type === 'percent'
      ? roundHalfUp(subtotalCents * Number(voucher.valueBasisPoints), 10000)
      : Number(voucher.amountCents ?? 0);
  return Math.max(0, Math.min(subtotalCents, raw));
}
export function eligibleVouchers(
  vouchers: any[],
  country: string,
  group: string,
  subtotalCents: number,
  now = new Date(),
  code?: string,
) {
  return vouchers.filter(
    (voucher) =>
      voucher.active &&
      (!voucher.startsAt || new Date(voucher.startsAt) <= now) &&
      (!voucher.endsAt || new Date(voucher.endsAt) >= now) &&
      (!voucher.countries?.length || voucher.countries.includes(country)) &&
      (!voucher.groups?.length || voucher.groups.includes(group)) &&
      (!voucher.minOrderCents || subtotalCents >= voucher.minOrderCents) &&
      (!code || voucher.code.toUpperCase() === code.toUpperCase()),
  );
}
export function calculateShipping(
  rate: any,
  weightKg: number,
  exchangeRateVndUsd: number,
  safetyMarginPercent = 0,
) {
  const wholeKg = Math.ceil(weightKg);
  const vnd = rate.perKg
    ? Math.max(rate.vnd * wholeKg, Number(rate.floorVnd ?? 0))
    : rate.vnd;
  const rateCents = Math.round(exchangeRateVndUsd * 100);
  if (!Number.isSafeInteger(rateCents) || rateCents <= 0)
    throw new BadRequestException('Tỷ giá VNĐ/USD phải lớn hơn 0');
  const marginBasisPoints = Math.round(safetyMarginPercent * 100);
  const usd = Math.ceil(
    (vnd * 100 * (10000 + marginBasisPoints)) / (rateCents * 10000),
  );
  return { vnd, usd, estimated: true };
}

export function effectiveShippingRates(rates: any[]) {
  const groups = new Map<string, any[]>();
  for (const rate of rates) {
    if (rate.perKg) continue;
    const key = `${rate.carrier}|${rate.zone}`;
    groups.set(key, [...(groups.get(key) ?? []), rate]);
  }
  const effective = new Map<string, number>();
  for (const [key, rows] of groups) {
    let floor = 0;
    for (const row of [...rows].sort((a, b) => Number(a.weightKg) - Number(b.weightKg))) {
      floor = Math.max(floor, Number(row.vnd));
      effective.set(`${key}|${row.weightKg}`, floor);
    }
  }
  return rates.map((rate) => rate.perKg ? rate : {
    ...rate,
    vnd: effective.get(`${rate.carrier}|${rate.zone}|${rate.weightKg}`) ?? Number(rate.vnd),
    sourceVnd: Number(rate.vnd),
    isDecreasingCell: false,
  });
}

export function deriveShippingAnomalies(rates: any[]) {
  const groups = new Map<string, any[]>();
  for (const row of rates.filter((rate) => !rate.perKg)) {
    const key = `${row.carrier}|${row.zone}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const decreasingCells: any[] = [];
  for (const rows of groups.values()) {
    let floor = 0;
    for (const row of rows.sort((a, b) => Number(a.weightKg) - Number(b.weightKg))) {
      const sourceVnd = Number(row.vnd);
      if (sourceVnd < floor) decreasingCells.push({ carrier: row.carrier, zone: row.zone, weightKg: row.weightKg, sourceVnd, usedVnd: floor });
      floor = Math.max(floor, sourceVnd);
    }
  }
  return decreasingCells;
}

export function gramsFrom(quantity: number, unit: ItemInput['unit']): number {
  if (!Number.isFinite(quantity) || quantity <= 0)
    throw new BadRequestException('Số lượng phải lớn hơn 0');
  if (unit === 'pcs') {
    if (!Number.isSafeInteger(quantity))
      throw new BadRequestException('Số lượng cái phải là số nguyên');
    return quantity;
  }
  const grams = unit === 'kg' ? quantity * 1000 : quantity;
  if (!Number.isSafeInteger(grams))
    throw new BadRequestException(
      'Khối lượng phải quy đổi thành số gram nguyên',
    );
  return grams;
}

export function computeGoodsLine(
  input: ItemInput,
  priceRows: any[],
  surcharges: any[],
  luxuryPercent: number,
  thresholdInch = 20,
  group = 'B',
  bulkGroupBPriceTable = 1,
) {
  const sourceTable =
    input.table === 3 && group === 'A'
      ? 1
      : input.table === 1 && input.product === 'bulk' && group === 'B'
        ? bulkGroupBPriceTable
        : input.table;
  const product = input.table === 3 && group === 'A' ? 'bulk' : input.product;
  const displayProduct = input.product;
  if (input.table === 3 && group === 'A') {
    const constructionOptions = new Set([
      'bulk-tape',
      'bulk-weft',
      'bulk-u',
      'bulk-i',
      'bulk-v',
      'bulk-flat-tip',
      'bulk-clip-in',
      'bulk-ponytail',
    ]);
    if ((input.options ?? []).some((key) => constructionOptions.has(key)))
      throw new BadRequestException(
        'Weft nhóm A đã bao gồm phụ phí WEFT; không áp dụng kiểu hàng khác',
      );
  }
  if (
    sourceTable === 2 ? input.unit !== 'pcs' : !['g', 'kg'].includes(input.unit)
  )
    throw new BadRequestException('Đơn vị số lượng không phù hợp với bảng giá');
  const options = [...new Set(input.options ?? [])];
  if (options.includes('luxury'))
    throw new BadRequestException('Luxury là hạng (grade), hãy chọn grade = Luxury');
  const luxury = input.grade === 'Luxury';
  if (input.table === 3 && group === 'A' && !options.includes('bulk-weft'))
    options.push('bulk-weft');
  const row = priceRows.find(
    (r) =>
      r.table === sourceTable &&
      r.product === product &&
      (r.grade ?? '') === (luxury ? 'Super Double' : (input.grade ?? '')) &&
      r.lengthInch === input.lengthInch,
  );
  if (!row) throw new BadRequestException('Không có giá cho độ dài này');
  const applicable = surcharges.filter(
    (s) =>
      s.active !== false &&
      s.key !== 'luxury' &&
      s.table === sourceTable &&
      (s.product === product ||
        s.product ===
          (sourceTable === 2 && product.startsWith('frontal')
            ? 'frontal'
            : sourceTable === 2
              ? 'closure'
              : product)),
  );
  const validOptionKeys = new Set(applicable.map((s) => s.key));
  if (sourceTable === 2 && options.some((key) => key.startsWith('bulk-')))
    throw new BadRequestException(
      'Không thể áp dụng Tape hoặc kiểu hàng này cho Closure/Frontal',
    );
  if (options.some((key) => !validOptionKeys.has(key)))
    throw new BadRequestException(
      'Tùy chọn phụ phí không hợp lệ cho sản phẩm này',
    );
  for (const group of new Set(applicable.map((s) => s.selectOneGroup))) {
    if (
      group &&
      options.filter((key) =>
        applicable.some((s) => s.selectOneGroup === group && s.key === key),
      ).length > 1
    )
      throw new BadRequestException(
        'Chỉ được chọn một tùy chọn trong cùng nhóm',
      );
  }
  let baseCents = row.amountCents;
  if (luxury) {
    if (sourceTable !== 1)
      throw new BadRequestException('Luxury chỉ áp dụng cho bảng Bulk');
    const superRow = priceRows.find(
      (r) =>
        r.table === 1 &&
        r.product === product &&
        r.grade === 'Super Double' &&
        r.lengthInch === input.lengthInch,
    );
    if (!superRow) throw new BadRequestException('Không có giá cho độ dài này');
    const luxuryBasisPoints = Math.round(luxuryPercent * 100);
    baseCents = roundHalfUp(
      superRow.amountCents * (10000 + luxuryBasisPoints),
      10000,
    );
  }
  const applied = applicable
    .filter((s) => options.includes(s.key))
    .map((s) => {
      const ranged =
        Number.isInteger(s.minAmountCents) &&
        Number.isInteger(s.maxAmountCents);
      const defaultAmount = ranged
        ? input.lengthInch <= thresholdInch
          ? s.minAmountCents
          : s.maxAmountCents
        : s.amountCents;
      const override = input.surchargeAmountsCents?.[s.key];
      if (
        override !== undefined &&
        (!ranged ||
          !Number.isSafeInteger(override) ||
          override < s.minAmountCents ||
          override > s.maxAmountCents)
      ) {
        throw new BadRequestException(
          'Mức phụ phí phải nằm trong khoảng cho phép',
        );
      }
      return {
        key: s.key,
        name: s.name,
        amountCents: override ?? defaultAmount,
        minAmountCents: s.minAmountCents,
        maxAmountCents: s.maxAmountCents,
        defaultAmountCents: defaultAmount,
        unit: s.unit,
      };
    });
  let unitCents =
    baseCents + applied.reduce((sum, s) => sum + s.amountCents, 0);
  const quantity =
    sourceTable === 2
      ? gramsFrom(input.quantity, 'pcs')
      : gramsFrom(input.quantity, input.unit);
  const denominator = sourceTable === 1 ? 1000 : sourceTable === 3 ? 100 : 1;
  const lineCents =
    sourceTable === 2
      ? unitCents * quantity
      : roundHalfUp(unitCents * quantity, denominator);
  if (!Number.isSafeInteger(lineCents) || lineCents < 0)
    throw new BadRequestException('Thành tiền vượt giới hạn tính toán');
  const unit = sourceTable === 1 ? 'kg' : sourceTable === 3 ? '100g' : 'cái';
  const pricedQuantity = sourceTable === 1
    ? quantity / 1000
    : sourceTable === 3
      ? quantity / 100
      : quantity;
  const surchargeExplanation = applied
    .filter((s) => s.amountCents !== 0)
    .map((s) => ` + $${money(s.amountCents).toFixed(2)} (${s.name})`)
    .join('');
  const explanation = `$${money(baseCents).toFixed(2)}${surchargeExplanation} = $${money(unitCents).toFixed(2)}/${unit} × ${pricedQuantity} ${unit} = $${money(lineCents).toFixed(2)}`;
  return {
    table: input.table,
    item: { ...input, options: [...(input.options ?? [])] },
    productLabel: sourceTable === 1 ? 'Bulk' : sourceTable === 3 ? 'Weft' : String(product).replace(/^closure_/, 'Closure ').replace(/^frontal_/, 'Frontal ').replaceAll('_', ' ×'),
    optionLabels: Object.fromEntries(applied.map((s) => [s.key, s.name])),
    pricedFromTable: sourceTable,
    product: displayProduct,
    grade: input.grade ?? null,
    lengthInch: input.lengthInch,
    quantity: input.quantity,
    unit: input.unit,
    quantityBase: quantity,
    basePrice: money(baseCents),
    basePriceCents: baseCents,
    unitPrice: money(unitCents),
    unitPriceCents: unitCents,
    surcharges: applied.map((s) => ({ ...s, amount: money(s.amountCents) })),
    lineTotal: money(lineCents),
    lineTotalCents: lineCents,
    explanation,
    warning:
      sourceTable !== 2 && quantity % 100 !== 0
        ? 'Khối lượng không chia hết cho 100 gram'
        : null,
  };
}

@Injectable()
export class PricingService implements OnModuleInit {
  constructor(
    @InjectModel(PriceRow.name) private prices: Model<PriceRow>,
    @InjectModel(Surcharge.name) private surcharges: Model<Surcharge>,
    @InjectModel(MarketGroup.name) private groups: Model<MarketGroup>,
    @InjectModel(ShippingRate.name) private shipping: Model<ShippingRate>,
    @InjectModel(Voucher.name) private vouchers: Model<Voucher>,
    @InjectModel(PricingSetting.name) private settings: Model<PricingSetting>,
    @InjectModel(PriceChange.name) private history: Model<PriceChange>,
    @InjectModel(Quote.name) private quotes: Model<Quote>,
    @InjectModel(QuoteCounter.name) private quoteCounters: Model<QuoteCounter>,
    @InjectModel(Lead.name) private leads: Model<Lead>,
    private readonly audit: AuditService,
    private readonly leadsService: LeadsService,
    @Optional() @InjectModel(ApiKey.name) private apiKeys?: Model<ApiKey>,
  ) {}

  async onModuleInit() {
    const models = [
      this.prices,
      this.surcharges,
      this.groups,
      this.shipping,
      this.vouchers,
      this.settings,
      this.history,
      this.quotes,
      this.quoteCounters,
    ];
    // Pricing collections are dedicated and new. Existing deployments may already
    // have a differently named index on one of them; report that condition without
    // preventing the rest of the application from starting.
    for (const model of models) {
      try { await createStartupIndexes([model]); }
      catch (error) { console.error(`Pricing index setup failed for ${model.collection.collectionName}`, error); }
    }
    for (const [model, values] of [
      [this.prices, DEFAULT_PRICES],
      [this.surcharges, DEFAULT_SURCHARGES],
      [this.groups, DEFAULT_MARKET_GROUPS],
      [this.settings, DEFAULT_SETTINGS],
      [this.shipping, DEFAULT_SHIPPING.rates],
    ] as Array<[Model<any>, any[]]>) {
      try { await this.seedIfEmpty(model, values); }
      catch (error) { console.error(`Pricing seed failed for ${model.collection.collectionName}`, error); }
    }
    try { await this.normalizeStoredShippingZones(); }
    catch (error) { console.error('Pricing shipping zone normalization failed', error); }
    try { await this.ensureDefaultMarketGroup(); }
    catch (error) { console.error('Pricing default market group setup failed', error); }
    try {
      const retired = await this.surcharges.updateMany(
        { 'data.key': 'luxury' },
        { $set: { 'data.active': false } },
      ).exec();
      if (retired.matchedCount) console.warn(`Deactivated legacy luxury surcharge row(s): matched ${retired.matchedCount}, changed ${retired.modifiedCount}`);
    } catch (error) { console.error('Legacy luxury surcharge cleanup failed', error); }
  }
  private async ensureDefaultMarketGroup() {
    const group = await this.groups.findOne({ 'data.key': 'B' }).lean().exec() as any;
    if (!group || Object.prototype.hasOwnProperty.call(group.data ?? {}, 'defaultForUnlisted')) return;
    await this.groups.updateOne({ _id: group._id }, { $set: { 'data.defaultForUnlisted': true } }).exec();
    const newValue = { ...group.data, defaultForUnlisted: true };
    await this.history.create({ data: { collection: 'marketGroups', key: 'B', actorId: 'system', actorLabel: 'System', at: new Date(), oldValue: group.data, newValue } });
    await this.audit.record({ action: 'pricing.marketGroups.defaultForUnlisted', actor: { kind: 'user', id: 'system', role: 'admin', scopes: [], label: 'System' }, targetType: 'marketGroups', targetId: 'B', metadata: { oldValue: group.data, newValue } });
  }
  private async seedIfEmpty(model: Model<any>, values: any[]) {
    if ((await model.countDocuments().exec()) === 0)
      await model.insertMany(values.map((data) => ({ data })));
  }
  private async normalizeStoredShippingZones() {
    const before = await this.records(this.shipping);
    const normalized = normalizeDuplicateZoneCountries(before.map((row: any) => ({ ...row, vnd: Number(row.sourceVnd ?? row.vnd) })));
    const anomalyKeys = new Set(deriveShippingAnomalies(normalized.rates).map((row: any) => `${row.carrier}|${row.zone}|${row.weightKg}`));
    const normalizedRates = normalized.rates.map((row: any) => {
      const sourceVnd = Number(row.sourceVnd ?? row.vnd);
      return {
        ...row,
        ...(!row.perKg ? { vnd: sourceVnd, sourceVnd, isDecreasingCell: anomalyKeys.has(`${row.carrier}|${row.zone}|${row.weightKg}`) } : {}),
        warning: row.perKg || row.fuelIncluded != null ? null : 'phụ phí nhiên liệu chưa rõ',
      };
    });
    const changed = normalizedRates.filter((row: any, index: number) =>
      JSON.stringify(row) !== JSON.stringify(before[index]),
    );
    if (changed.length) {
      for (const row of changed) await this.shipping.updateOne(
        { 'data.carrier': row.carrier, 'data.zone': row.zone, 'data.weightKg': row.weightKg },
        { $set: { data: row } },
      ).exec();
      await this.history.create({ data: {
        collection: 'shippingRates', key: 'startup-zone-normalization', actorId: 'system', actorLabel: 'System', at: new Date(),
        oldValue: { changedRows: changed.length }, newValue: { changedRows: changed.length, duplicateZoneCountries: normalized.duplicateZoneCountries, rawPricesPreserved: true },
      } });
      await this.audit.record({ action: 'pricing.shippingRates.normalizeZones', actor: { kind: 'user', id: 'system', role: 'admin', scopes: [], label: 'System' }, targetType: 'shippingRates', targetId: 'startup-zone-normalization', metadata: { changedRows: changed.length, duplicateZoneCountries: normalized.duplicateZoneCountries } });
    }
    await this.settings.updateOne(
      { 'data.key': 'shippingDuplicateZoneCountries' },
      { $setOnInsert: { data: { key: 'shippingDuplicateZoneCountries', value: DEFAULT_SHIPPING.duplicateZoneCountries ?? normalized.duplicateZoneCountries } } },
      { upsert: true },
    ).exec();
  }
  private async records(model: Model<any>) {
    return (await model.find().lean().exec()).map((x: any) => x.data);
  }

  async catalog() {
    const [prices, surcharges, groups, settings, rates] = await Promise.all([
      this.records(this.prices),
      this.records(this.surcharges),
      this.records(this.groups),
      this.records(this.settings),
      this.records(this.shipping),
    ]);
    const setting = Object.fromEntries(
      settings.map((row: any) => [row.key, row.value]),
    );
    const productRows = prices.reduce((acc: any[], row) => {
      let target = acc.find(
        (item) => item.table === row.table && item.product === row.product,
      );
      if (!target) {
        target = {
          table: row.table,
          product: row.product,
          grades: [],
          lengths: [],
        };
        acc.push(target);
      }
      if (row.grade && !target.grades.includes(row.grade))
        target.grades.push(row.grade);
      if (!target.lengths.some((length: any) => length.inch === row.lengthInch))
        target.lengths.push({ inch: row.lengthInch, cm: row.lengthCm });
      return acc;
    }, []);
    const bulkCatalogRow = productRows.find(
      (row) => row.table === 1 && row.product === 'bulk',
    );
    if (bulkCatalogRow && !bulkCatalogRow.grades.includes('Luxury'))
      bulkCatalogRow.grades.push('Luxury');
    const optionRows = surcharges
      .filter((s) => s.active !== false && s.key !== 'luxury')
      .map((s) => ({
        ...s,
        amount: money(s.amountCents),
        min: s.minAmountCents == null ? undefined : money(s.minAmountCents),
        max: s.maxAmountCents == null ? undefined : money(s.maxAmountCents),
        thresholdSetting: 'colorRangeThresholdInch',
      }));
    const groupProducts = (marketKey: string) => {
      const rows =
        marketKey === 'A'
          ? productRows
              .filter((row) => row.table === 1 || row.table === 2)
              .concat([
                {
                  table: 3,
                  product: 'weft',
                  grades:
                    productRows.find(
                      (row) => row.table === 1 && row.product === 'bulk',
                    )?.grades ?? [],
                  lengths:
                    productRows.find(
                      (row) => row.table === 1 && row.product === 'bulk',
                    )?.lengths ?? [],
                  pricedFromTable: 1,
                },
              ])
          : productRows;
      return rows.map((row) => {
        const configuredTable =
          marketKey === 'B' && row.table === 1 && row.product === 'bulk'
            ? Number(setting.bulkGroupBPriceTable ?? 1)
            : (row.pricedFromTable ?? row.table);
        const optionTable = configuredTable;
        const surchargeProduct = row.product.startsWith('frontal')
          ? 'frontal'
          : row.table === 2
            ? 'closure'
            : row.product === 'weft' && marketKey === 'A'
              ? 'bulk'
              : row.product;
        const options = optionRows.filter(
          (option) =>
            option.table === optionTable &&
            (option.product === surchargeProduct ||
              (option.product === 'closure' &&
                surchargeProduct === 'closure') ||
              (option.product === 'frontal' && surchargeProduct === 'frontal')),
        );
        const validOptions = row.table === 3 && marketKey === 'A'
          ? options.filter((option) => option.selectOneGroup !== 'construction' && option.key !== 'bulk-weft')
          : options;
        return {
          ...row,
          pricedFromTable: configuredTable,
          groups: [marketKey],
          options: validOptions,
        };
      });
    };
    const groupsCatalog = groups.map((group: any) => {
      const priceTable = group.key === 'A' ? 1 : group.key === 'B' ? 3 : null;
      const products = groupProducts(group.key).map((product: any) => group.key === 'A' && [1, 3].includes(product.table)
        ? { ...product, grades: product.grades.filter((grade: string) => grade !== 'Double Drawn') }
        : product);
      return { ...group, priceTable, role: priceTable === null ? 'unassigned' : 'market', products };
    });
    const regionsByCountry = new Map<string, Array<{ key: string; label: string }>>();
    for (const [iso2, definition] of Object.entries(SHIPPING_ZONE_DEFINITIONS)) {
      regionsByCountry.set(iso2, definition.regions.map(({ key, label }) => ({ key, label })));
    }
    return {
      groups: groupsCatalog,
      products: productRows,
      options: optionRows,
      countries: [...new Set<string>([
        ...groups.flatMap((row: any) => row.countries ?? []),
        ...rates.flatMap((row: any) => row.countries ?? []),
      ])].sort().map((iso2) => {
        const source = SHIPPING_SEED.services.flatMap((service: any) =>
          service.zone_countries.flatMap((zone: any) => zone.countries),
        ).find((item: any) => item.iso2 === iso2);
        return { iso2, name: SHIPPING_ZONE_DEFINITIONS[iso2]?.name ?? source?.name_in_source ?? iso2, regions: regionsByCountry.get(iso2) ?? [] };
      }),
      references: [
        {
          title: 'Bảng giá Bulk USD/kg',
          url: '/pricing-reference/1-bulk-usd-per-kg.jpg',
        },
        {
          title: 'Bảng giá Closure/Frontal USD/pcs',
          url: '/pricing-reference/2-closure-frontal-usd-per-pcs.jpg',
        },
        {
          title: 'Bảng giá Weft USD/100g',
          url: '/pricing-reference/3-weft-usd-per-100g.jpg',
        },
      ],
    };
  }
  async reference() {
    const bundled = (await this.catalog()).references;
    const row: any = await this.settings.findOne({ 'data.key': 'uploadedReferences' }).lean().exec();
    const uploaded: any[] = row?.data?.value ?? [];
    const byTitle = new Map(uploaded.map((image) => [image.title, image]));
    const merged = bundled.map((image) => byTitle.get(image.title) ?? image);
    for (const image of uploaded) if (!bundled.some((entry) => entry.title === image.title)) merged.push(image);
    return merged;
  }
  async saveReference(image: { filename: string; mimeType: string; size: number; title: string }, actor: Actor) {
    const uploadedPath = resolve(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads', 'pricing-reference', image.filename);
    const signature = await readFile(uploadedPath).then((data) => data.subarray(0, 12)).catch(() => null);
    const validImage = signature && (
      image.mimeType === 'image/jpeg' && signature[0] === 0xff && signature[1] === 0xd8 && signature[2] === 0xff ||
      image.mimeType === 'image/png' && signature.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
      image.mimeType === 'image/webp' && signature.toString('ascii', 0, 4) === 'RIFF' && signature.toString('ascii', 8, 12) === 'WEBP'
    );
    if (!validImage) throw new BadRequestException('Tệp tải lên không phải ảnh hợp lệ.');
    const current: any = await this.settings.findOne({ 'data.key': 'uploadedReferences' }).lean().exec();
    const rows: any[] = current?.data?.value ?? [];
    const entry = { title: image.title, url: `/api/pricing/reference-files/${image.filename}`, filename: image.filename, mimeType: image.mimeType, size: image.size, updatedAt: new Date().toISOString() };
    const index = rows.findIndex((row) => row.title === image.title);
    if (index >= 0) rows[index] = entry; else rows.push(entry);
    await this.settings.updateOne({ 'data.key': 'uploadedReferences' }, { $set: { data: { key: 'uploadedReferences', value: rows } } }, { upsert: true }).exec();
    await this.audit.record({ action: 'pricing.reference.update', actor, targetType: 'pricing-reference', targetId: image.title, metadata: { filename: image.filename, size: image.size } });
    return entry;
  }
  async referenceFilePath(filename: string) {
    if (!/^[a-f0-9-]+\.(?:jpg|jpeg|png|webp)$/i.test(filename)) throw new NotFoundException('Không tìm thấy ảnh tham khảo');
    const record: any = await this.settings.findOne({ 'data.key': 'uploadedReferences' }).lean().exec();
    if (!(record?.data?.value ?? []).some((image: any) => image.filename === filename)) throw new NotFoundException('Không tìm thấy ảnh tham khảo');
    const filePath = resolve(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads', 'pricing-reference', filename);
    const exists = await stat(filePath).catch(() => null);
    if (!exists?.isFile()) throw new NotFoundException('Không tìm thấy ảnh tham khảo');
    return filePath;
  }

  async calculate(body: any, actor?: Actor, marketSource = 'request') {
    if (!body || typeof body.country !== 'string' || !body.country.trim())
      throw new BadRequestException({ code: 'MARKET_UNKNOWN', message: 'Chưa xác định thị trường của khách. Hãy chọn quốc gia nhận hàng.' });
    if (!Array.isArray(body.items) || !body.items.length)
      throw new BadRequestException(
        'Cần có ít nhất một dòng hàng',
      );
    if (
      body.items.some(
        (item: any) =>
          !item ||
          ![1, 2, 3].includes(Number(item.table)) ||
          typeof item.product !== 'string' ||
          !Number.isFinite(Number(item.lengthInch)) ||
          !Number.isFinite(Number(item.quantity)) ||
          !Array.isArray(item.options ?? []),
      )
    )
      throw new BadRequestException('Thông tin dòng hàng không hợp lệ');
    if (body.items.some((item: any) => (item.options ?? []).includes('luxury')))
      throw new BadRequestException('Luxury là hạng (grade), hãy chọn grade = Luxury');
    const quoteItems: ItemInput[] = body.items.map((item: any) => ({
      ...item,
      table: Number(item.table),
      lengthInch: Number(item.lengthInch),
      quantity: Number(item.quantity),
    }));
    const [prices, surcharges, groups, rates, vouchers, settings] =
      await Promise.all([
        this.records(this.prices),
        this.records(this.surcharges),
        this.records(this.groups),
        this.records(this.shipping),
        this.records(this.vouchers),
        this.records(this.settings),
      ]);
    const effectiveRates = effectiveShippingRates(rates);
    const setting = Object.fromEntries(
      settings.map((s: any) => [s.key, s.value]),
    );
    const country = body.country.trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(country))
      throw new BadRequestException('Quốc gia cần dùng mã ISO-2');
    const supportedCountries = new Set<string>([
      ...groups.flatMap((row: any) => row.countries ?? []),
      ...rates.flatMap((row: any) => row.countries ?? []),
    ]);
    const countryError = countryCodeError(country, supportedCountries);
    if (countryError) throw new BadRequestException(countryError);
    const zoneDefinition = SHIPPING_ZONE_DEFINITIONS[country];
    const regionDefinition = body.region === undefined ? undefined : zoneDefinition?.regions.find((region) => region.key === body.region);
    if (body.region !== undefined && !zoneDefinition?.regions.length)
      throw new BadRequestException('Quốc gia này không có vùng nhận để chọn');
    if (body.region !== undefined && !regionDefinition)
      throw new BadRequestException(country === 'CN' ? 'Vùng Trung Quốc không hợp lệ' : `Vùng nhận không hợp lệ cho mã quốc gia ${country}`);
    const autoGroup = groupForCountry(country, groups);
    const group = body.priceGroup ?? autoGroup;
    if (!['A', 'B'].includes(group))
      throw new BadRequestException('Nhóm giá không hợp lệ');
    const isPriceGroupOverride = Boolean(body.priceGroup && body.priceGroup !== autoGroup);
    const overrideReason = typeof body.reason === 'string' ? body.reason.trim() : '';
    if (isPriceGroupOverride && actor?.role !== 'admin')
      throw new ForbiddenException('Chỉ Admin được đổi nhóm giá');
    if (isPriceGroupOverride && overrideReason.length < 5)
      throw new BadRequestException('Lý do đổi nhóm giá phải có ít nhất 5 ký tự');
    if (group === 'A' && quoteItems.some((item) => [1, 3].includes(item.table) && item.grade === 'Double Drawn'))
      throw new BadRequestException({ code: 'GRADE_NOT_ALLOWED_FOR_MARKET', message: 'Thị trường A chỉ dùng hạng Super Double. Hãy đổi hạng sang Super Double.' });
    if (body.noVoucher && !body.noVoucherReason && !body.reason)
      throw new BadRequestException('Cần nhập lý do khi bỏ voucher');
    const lines = quoteItems.map((item, index) => {
      try {
        return computeGoodsLine(
          item,
          prices,
          surcharges,
          Number(setting.luxuryPercent ?? 15),
          Number(setting.colorRangeThresholdInch ?? 20),
          group,
          Number(setting.bulkGroupBPriceTable ?? 1),
        );
      } catch (error: any) {
        const message = typeof error?.message === 'string' ? error.message : 'Thông tin dòng hàng không hợp lệ';
        throw new BadRequestException(`Dòng ${index + 1}: ${message}`);
      }
    });
    const subtotalCents = lines.reduce(
      (sum: number, line: any) => sum + line.lineTotalCents,
      0,
    );
    if (!Number.isSafeInteger(subtotalCents))
      throw new BadRequestException('Tổng tiền vượt giới hạn tính toán');
    const requestedVoucher = body.voucherCode ? String(body.voucherCode) : undefined;
    let eligible = eligibleVouchers(
      vouchers,
      country,
      group,
      subtotalCents,
      new Date(),
      requestedVoucher,
    );
    const warnings: string[] = [];
    if (requestedVoucher && eligible.length === 0) {
      warnings.push('Mã voucher không hợp lệ hoặc không áp dụng cho đơn này');
      eligible = eligibleVouchers(vouchers, country, group, subtotalCents);
    }
    if (body.noVoucher) eligible = [];
    const discounts = eligible.map((v: any) => ({
      voucher: v,
      cents: calculateVoucherDiscount(subtotalCents, v),
    }));
    const best = discounts.sort((a: any, b: any) => b.cents - a.cents)[0];
    const discountCents = Math.min(subtotalCents, best?.cents ?? 0);
    const goodsWeightKg = quoteItems.reduce(
      (sum: number, item: ItemInput) =>
        sum +
        (item.table === 2
          ? item.quantity *
            Number(
              String(item.product).startsWith('frontal')
                ? setting.frontalWeightKg
                : setting.closureWeightKg,
            )
          : gramsFrom(item.quantity, item.unit) / 1000),
      0,
    );
    const packaging =
      Number(setting.packagingKgPerParcel ?? 0.3) +
      (goodsWeightKg * Number(setting.packagingPercent ?? 5)) / 100;
    const box = body.boxCm;
    const volumetric = box
      ? (Number(box.length) * Number(box.width) * Number(box.height)) /
        Number(setting.volumetricDivisor ?? 5000)
      : 0;
    let weight =
      body.chargeableWeightKg == null
        ? Math.max(goodsWeightKg + packaging, volumetric)
        : Number(body.chargeableWeightKg);
    if (!Number.isFinite(weight) || weight <= 0)
      throw new BadRequestException('Cân tính cước không hợp lệ');
    const roundUpStepKg = Number(setting.roundUpStepKg ?? 0.5);
    if (!Number.isFinite(roundUpStepKg) || roundUpStepKg <= 0)
      throw new BadRequestException('Bước làm tròn cân cần lớn hơn 0');
    if (
      box &&
      ['length', 'width', 'height'].some(
        (key) => !Number.isFinite(Number(box[key])) || Number(box[key]) <= 0,
      )
    )
      throw new BadRequestException('Kích thước thùng phải là số dương');
    weight = Math.ceil(weight / roundUpStepKg - 1e-9) * roundUpStepKg;
    const eligibleRates = effectiveRates
      .filter(
        (r: any) =>
          r.countries?.includes(country) &&
          (r.perKg
            ? Math.ceil(weight) >= r.weightKg &&
              Math.ceil(weight) <= r.maxWeightKg
            : r.weightKg === weight),
      );
    const regionSelections = new Map<string, { zone: string; region: string }>();
    const zoneOverrides = Array.isArray(setting.shippingZoneOverrides) ? setting.shippingZoneOverrides : [];
    const hasCountryOverride = zoneOverrides.some((item: any) => item.countryCode === country);
    if ((zoneDefinition || hasCountryOverride) && (regionDefinition || zoneDefinition?.ambiguous || hasCountryOverride)) {
      const regionZonesByCarrier = new Map<string, Set<string>>();
      if (zoneDefinition?.ambiguous) {
        for (const region of zoneDefinition.regions) {
          for (const [carrier, zone] of Object.entries(region.zones)) {
            const zones = regionZonesByCarrier.get(carrier) ?? new Set<string>();
            zones.add(zone);
            regionZonesByCarrier.set(carrier, zones);
          }
        }
      }
      const carriers = [
        ...new Set(
          zoneDefinition?.ambiguous
            ? [...regionZonesByCarrier.keys()]
            : [...new Set([...eligibleRates.map((rate: any) => rate.carrier), ...zoneOverrides.filter((item: any) => item.countryCode === country).map((item: any) => item.carrier)])],
        ),
      ];
      for (const carrier of carriers) {
        const defaultCandidates = eligibleRates.filter((rate: any) => rate.carrier === carrier);
        const candidates = zoneDefinition?.ambiguous
          ? [...(regionZonesByCarrier.get(carrier) ?? [])]
              .map((zone) =>
                effectiveRates.find(
                  (rate: any) =>
                    rate.carrier === carrier &&
                    rate.zone === zone &&
                    (rate.perKg
                      ? Math.ceil(weight) >= rate.weightKg &&
                        Math.ceil(weight) <= rate.maxWeightKg
                      : rate.weightKg === weight),
                ),
              )
              .filter(Boolean)
          : defaultCandidates;
        const matchingOverride = zoneOverrides.find((item: any) => item.carrier === carrier && item.countryCode === country && (item.region ?? null) === (regionDefinition?.key ?? null));
        const requestedZone = matchingOverride?.zone ?? regionDefinition?.zones[carrier];
        const chosen = requestedZone
          ? effectiveRates.find((rate: any) => rate.carrier === carrier && rate.zone === requestedZone && (rate.perKg ? Math.ceil(weight) >= rate.weightKg && Math.ceil(weight) <= rate.maxWeightKg : rate.weightKg === weight))
          : zoneDefinition?.ambiguous
            ? [...candidates].sort((a: any, b: any) => calculateShipping(b, weight, Number(setting.exchangeRateVndUsd ?? 25000), Number(setting.safetyMarginPercent ?? 0)).vnd - calculateShipping(a, weight, Number(setting.exchangeRateVndUsd ?? 25000), Number(setting.safetyMarginPercent ?? 0)).vnd)[0]
            : defaultCandidates[0];
        if (chosen) regionSelections.set(carrier, { zone: chosen.zone, region: regionDefinition?.key ?? (zoneDefinition?.ambiguous ? 'higher-priced' : 'default') });
      }
    }
    const selectedRegionRates = [...regionSelections.entries()].flatMap(([carrier, selection]) => {
      const row = effectiveRates.find((rate: any) => rate.carrier === carrier && rate.zone === selection.zone && (rate.perKg ? Math.ceil(weight) >= rate.weightKg && Math.ceil(weight) <= rate.maxWeightKg : rate.weightKg === weight));
      return row ? [row] : [];
    });
    const carrierQuoteRates = regionSelections.size
      ? [...eligibleRates.filter((rate: any) => !regionSelections.has(rate.carrier)), ...selectedRegionRates]
      : eligibleRates;
    const carrierQuotes = carrierQuoteRates
      .map((r: any) => {
        const converted = calculateShipping(
          r,
          weight,
          Number(setting.exchangeRateVndUsd ?? 25000),
          Number(setting.safetyMarginPercent ?? 0),
        );
        const previous = effectiveRates.find(
          (candidate: any) =>
            candidate.carrier === r.carrier &&
            candidate.zone === r.zone &&
            candidate.weightKg === weight - 0.5 &&
            !candidate.perKg,
        );
        const jump =
          previous && (converted.vnd - previous.vnd) * 100 >= previous.vnd * 6;
        const warningText =
          [
            r.warning,
            jump
              ? 'Bậc cước tăng đáng kể; cân nhẹ hơn 0,5 kg có thể rẻ hơn'
              : null,
          ]
            .filter(Boolean)
            .join('; ') || null;
        return {
          carrier: r.carrier,
          zone: r.zone,
          ...(regionSelections.has(r.carrier) ? {
            region: regionSelections.get(r.carrier)?.region,
            ...(country === 'CN' ? { chinaRegion: regionSelections.get(r.carrier)?.region } : {}),
          } : {}),
          weightKg: weight,
          fuelIncluded: r.fuelIncluded ?? null,
          warning: warningText,
          ...converted,
        };
      });
    const ranked = carrierQuotes.sort((a: any, b: any) => a.vnd - b.vnd);
    const cheapest = ranked[0];
    const availableQuotes = ranked.map((x: any) => ({
      ...x,
      available: true,
      cheapest: x.carrier === cheapest?.carrier,
    }));
    const chosenShipping = body.carrier
      ? availableQuotes.find((x: any) => x.carrier === body.carrier)
      : cheapest;
    if (body.carrier && !chosenShipping)
      throw new BadRequestException(
        'Hãng vận chuyển này không có giá cho kiện hàng',
      );
    const carrierOrder = ['UPS VN', 'FedEx VN', 'DHL VN', 'DHL SIN'];
    const shippingQuotes = carrierOrder.map((carrier) =>
      availableQuotes.find((x: any) => x.carrier === carrier) ?? {
        carrier,
        available: false,
        estimated: false,
        cheapest: false,
        zone: null,
        weightKg: weight,
        warning: 'Không có giá cho nước nhận hoặc mức cân này',
      },
    );
    warnings.push(...lines.map((x: any) => x.warning).filter(Boolean));
    if (zoneDefinition?.ambiguous && body.region === undefined)
      warnings.push('Chưa chọn vùng Trung Quốc: dùng giá vùng cao hơn cho từng hãng');
    warnings.push('Cước ước tính, chưa gồm thuế/phí nhập khẩu nước đến');
    if (availableQuotes.some((item: any) => item.warning))
      warnings.push('DHL VN/DHL SIN: phụ phí nhiên liệu chưa rõ');
    if (!shippingQuotes.length)
      warnings.push('Cần báo giá riêng với THD Express');
    if (isPriceGroupOverride)
      warnings.push(`Đã đổi nhóm giá sang ${group}: ${overrideReason}`);
    return {
      country,
      region: body.region ?? null,
      chinaRegion: country === 'CN' ? (body.region ?? null) : null,
      priceGroup: group,
      marketGroupKey: group,
      marketGroupName: String(groups.find((row: any) => row.key === group)?.name ?? '').trim() || `Nhóm ${group}`,
      marketSource: isPriceGroupOverride ? 'admin_override' : marketSource,
      priceGroupOverride: isPriceGroupOverride
        ? { from: autoGroup, to: group, reason: overrideReason, changedBy: actor?.id ?? null, changedByRole: actor?.role ?? null }
        : null,
      lines,
      subtotal: money(subtotalCents),
      subtotalCents,
      goodsAfterDiscount: money(subtotalCents - discountCents),
      goodsAfterDiscountCents: subtotalCents - discountCents,
      voucher: best
        ? {
            code: best.voucher.code,
            name: best.voucher.name,
            discount: money(discountCents),
          }
        : body.noVoucher
          ? {
              code: null,
              reason: body.noVoucherReason ?? body.reason,
              discount: 0,
            }
          : null,
      discount: money(discountCents),
      shipping: shippingQuotes,
      selectedCarrier: chosenShipping?.carrier ?? null,
      shippingUsd: chosenShipping?.usd ?? 0,
      total: money(
        subtotalCents - discountCents + Number(chosenShipping?.usd ?? 0) * 100,
      ),
      chargeableWeightKg: weight,
      weightDetails: {
        goodsWeightKg,
        packagingKg: packaging,
        volumetricWeightKg: volumetric,
        manuallySet: body.chargeableWeightKg != null,
      },
      exchangeRateVndUsd: Number(setting.exchangeRateVndUsd ?? 25000),
      warnings,
      snapshot: { prices, surcharges, groups, settings, rates, vouchers },
    };
  }

  async saveQuote(body: any, actor: Actor) {
    const quoteInput = { ...body };
    if (quoteInput.leadId && !Types.ObjectId.isValid(quoteInput.leadId))
      throw new BadRequestException('Mã khách không hợp lệ');
    const leadSnapshot: any = quoteInput.leadId
      ? await this.leads.findById(quoteInput.leadId).lean().exec()
      : null;
    if (!quoteInput.country && quoteInput.leadId) {
      if (!leadSnapshot) throw new NotFoundException('Không tìm thấy khách hàng');
      const sources = [ ['countryCode', leadSnapshot.countryCode], ['country', leadSnapshot.country], ['market', leadSnapshot.market] ] as const;
      for (const [source, value] of sources) {
        const normalized = normalizeCountry(value, value);
        if (normalized) { quoteInput.country = normalized.code; quoteInput.marketSource = `lead.${source}`; break; }
      }
      if (!quoteInput.country) throw new BadRequestException({ code: 'MARKET_UNKNOWN', message: 'Chưa xác định thị trường của khách. Hãy chọn quốc gia nhận hàng.' });
    }
    if (body.leadId && actor.kind === 'bot') {
      if (!leadSnapshot || !(await this.actorIds(actor)).includes(leadSnapshot.ownerId))
        throw new ForbiddenException(
          'Khóa API chỉ được gắn báo giá với khách hàng của mình',
        );
    }
    const result = await this.calculate(quoteInput, actor, quoteInput.marketSource ?? 'request');
    const now = new Date();
    const vietnamDate = new Date(now.getTime() + 7 * 60 * 60 * 1000);
    const stamp = `${vietnamDate.getUTCFullYear()}${String(vietnamDate.getUTCMonth() + 1).padStart(2, '0')}${String(vietnamDate.getUTCDate()).padStart(2, '0')}`;
    const sequenceKey = `BG-${stamp}`;
    let counter: any;
    try {
      counter = await this.quoteCounters
        .findOneAndUpdate(
          { key: sequenceKey },
          { $inc: { value: 1 } },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        )
        .exec();
    } catch (error: any) {
      if (error?.code !== 11000) throw error;
      counter = await this.quoteCounters
        .findOneAndUpdate(
          { key: sequenceKey },
          { $inc: { value: 1 } },
          { new: true },
        )
        .exec();
    }
    const settings = Object.fromEntries(
      (await this.records(this.settings)).map((s: any) => [s.key, s.value]),
    );
    const quote = await this.quotes.create({
      quoteNumber: `BG-${stamp}-${String(counter.value).padStart(4, '0')}`,
      createdBy: actor.linkedUserId ?? actor.id,
      createdByLabel: actor.linkedUserLabel ?? actor.label,
      leadId: body.leadId,
      validUntil: new Date(
        now.getTime() + Number(settings.quoteValidityDays ?? 7) * 86400000,
      ),
      snapshot: {
        request: quoteInput,
        result,
        lead: leadSnapshot ? {
          businessName: leadSnapshot.businessName,
          city: leadSnapshot.city,
          country: leadSnapshot.country,
          type: leadSnapshot.type ?? leadSnapshot.customerType,
        } : null,
        capturedAt: now.toISOString(),
      },
    });
    await this.audit.record({
      action: 'quote.create',
      actor,
      targetType: 'quote',
      targetId: quote.id,
      metadata: { quoteNumber: quote.quoteNumber, leadId: body.leadId ?? null, ...(actor.keyId ? { viaApiKeyId: actor.keyId } : {}) },
    });
    if (
      quoteInput.priceGroup &&
      quoteInput.priceGroup !==
        groupForCountry(quoteInput.country, await this.records(this.groups)) &&
      quoteInput.reason
    )
      await this.audit.record({
        action: 'quote.price_group_override',
        actor,
        targetType: 'quote',
        targetId: quote.id,
        metadata: {
          priceGroup: quoteInput.priceGroup,
          reason: String(quoteInput.reason).trim(),
          from: result.priceGroupOverride?.from ?? null,
          changedByRole: actor.role,
          country: quoteInput.country,
        },
      });
    if (
      quoteInput.noVoucher &&
      (quoteInput.noVoucherReason || quoteInput.reason)
    )
      await this.audit.record({
        action: 'quote.voucher_ignored',
        actor,
        targetType: 'quote',
        targetId: quote.id,
        metadata: { reason: quoteInput.noVoucherReason ?? quoteInput.reason },
      });
    return quote;
  }
  async createOrderFromQuote(id: string, actor: Actor) {
    this.validateQuoteId(id);
    const quote = await this.quotes.findById(id).exec();
    if (!quote) throw new NotFoundException('Không tìm thấy báo giá');
    if (!quote.leadId)
      throw new BadRequestException('Báo giá chưa gắn với khách hàng');
    if (actor.role !== 'admin' && !(await this.actorIds(actor)).includes(quote.createdBy))
      throw new ForbiddenException('Bạn chỉ được tạo đơn từ báo giá của mình');
    const existingOrder = await this.leadsService.findLegacyQuoteOrder(String(quote.leadId), String(quote.quoteNumber), String(quote._id), quote.orderId);
    if (existingOrder) throw new ConflictException('Báo giá này đã được tạo đơn');
    const now = new Date();
    const staleBefore = new Date(now.getTime() - 30 * 60 * 1000);
    const token = randomUUID();
    const reserved = await this.quotes.findOneAndUpdate(
      { _id: quote._id, $or: [
        { orderState: { $ne: 'creating' } },
        { orderState: 'creating', orderCreatingAt: { $lt: staleBefore } },
        { orderState: 'creating', orderCreatingAt: { $exists: false }, updatedAt: { $lt: staleBefore } },
      ] },
      { $set: { orderState: 'creating', orderCreatingAt: now, orderCreateToken: token } }, { new: true },
    ).exec();
    if (!reserved) throw new ConflictException('Báo giá này đã được tạo đơn');
    const result: any = (quote.snapshot as any).result;
    const goods = Number(result.goodsAfterDiscount ?? result.goodsTotal ?? 0);
    const request: any = (quote.snapshot as any).request ?? {};
    const quoteItems: any[] = Array.isArray(request.items) ? request.items : [];
    const lines: Array<{ product: string; quantity: number; unitPrice: number; unit?: string; lineTotal?: number }> = quoteItems.map((item: any, index: number) => {
      const resultLine: any = result.lines?.[index] ?? {};
      const grade = item.grade === 'Double Drawn' ? 'DD' : item.grade;
      const length = item.lengthInch ?? resultLine.lengthInch;
      const product = [resultLine.productLabel ?? item.productName ?? item.name ?? item.product ?? 'Sản phẩm', length ? `${length}"` : undefined, grade].filter(Boolean).join(' ');
      const quantity = Number(resultLine.quantity ?? item.quantity ?? item.qty ?? 1);
      const unitPrice = Number(resultLine.unitPrice ?? item.unitPrice ?? item.price ?? 0);
      return { product, quantity, unitPrice, unit: resultLine.unit ?? item.unit, lineTotal: Number(resultLine.lineTotal ?? unitPrice * quantity) };
    }).filter((line) => line.quantity > 0 && line.lineTotal >= 0);
    if (!lines.length) {
      for (const [index, row] of (result.lines ?? []).entries()) {
        const item = row.item ?? {};
        const quantity = Number(row.quantity ?? row.qty ?? 1);
        const lineTotal = Number(row.lineTotal ?? row.total ?? 0);
        const gradeValue = item.grade ?? row.grade;
        const grade = gradeValue === 'Double Drawn' ? 'DD' : gradeValue;
        const length = item.lengthInch ?? row.lengthInch;
        const product = [row.productLabel ?? row.description ?? row.product ?? `Sản phẩm ${index + 1}`, length ? `${length}"` : undefined, grade].filter(Boolean).join(' ');
        lines.push({ product, quantity, unitPrice: Number(row.unitPrice ?? (quantity > 0 ? lineTotal / quantity : 0)), unit: row.unit, lineTotal });
      }
    }
    if (!lines.length && goods > 0) lines.push({ product: `Báo giá ${quote.quoteNumber}`, quantity: 1, unitPrice: goods, unit: undefined, lineTotal: goods });
    const undiscounted = lines.reduce((sum, line) => sum + (line.lineTotal ?? line.quantity * line.unitPrice), 0);
    const discount = Math.max(0, Math.round((undiscounted - goods) * 100) / 100);
    const shipping = (result.shipping ?? []).find(
      (row: any) => row.carrier === result.selectedCarrier,
    );
    const note = `Từ báo giá ${quote.quoteNumber}; cước ${shipping?.carrier ?? 'THD Express'}: ${shipping?.vnd ?? 0} VND (${shipping?.usd ?? 0} USD), lưu riêng.`;
    let order;
    try {
      order = await this.leadsService.addCommercial(
        quote.leadId,
        'order',
        {
          currency: 'USD',
          lines,
          discount,
          note,
          shipping: shipping
            ? {
                carrier: shipping.carrier,
                amountVnd: shipping.vnd,
                amountUsd: shipping.usd,
              }
            : undefined,
        } as any,
        actor,
        { preserveQuoteLines: true },
      );
    } catch (error) {
      await this.quotes.updateOne({ _id: quote._id, orderState: 'creating', orderCreateToken: token }, { $unset: { orderState: 1, orderCreatingAt: 1, orderCreateToken: 1 } }).exec();
      throw error;
    }
    await this.quotes.updateOne({ _id: quote._id, orderState: 'creating', orderCreateToken: token }, { $set: { orderId: String((order as any)._id), orderState: 'created' }, $unset: { orderCreatingAt: 1, orderCreateToken: 1 } }).exec();
    await this.audit.record({
      action: 'quote.create_order',
      actor,
      targetType: 'quote',
      targetId: id,
      metadata: { quoteNumber: quote.quoteNumber, leadId: quote.leadId, orderId: String((order as any)._id), ...(actor.keyId ? { viaApiKeyId: actor.keyId } : {}) },
    });
    return order;
  }
  async listQuotes(actor: Actor, leadId?: string) {
    if (leadId && !Types.ObjectId.isValid(leadId)) throw new BadRequestException('Mã khách không hợp lệ');
    const filter: any = leadId ? { leadId } : {};
    if (actor.role !== 'admin' && actor.role !== 'viewer') {
      filter.createdBy = { $in: await this.actorIds(actor) };
    }
    return this.quotes.find(filter).sort({ createdAt: -1 }).limit(200).exec();
  }
  async getQuote(id: string, actor: Actor) {
    this.validateQuoteId(id);
    const q = await this.quotes.findById(id).exec();
    if (!q) throw new NotFoundException('Không tìm thấy báo giá');
    if (
      actor.role !== 'admin' &&
      actor.role !== 'viewer' &&
      !(await this.actorIds(actor)).includes(q.createdBy)
    )
      throw new ForbiddenException('Bạn chỉ được xem báo giá của mình');
    return q;
  }
  private validateQuoteId(id: string) {
    if (!Types.ObjectId.isValid(id)) throw new BadRequestException('Mã báo giá không hợp lệ');
  }

  private async actorIds(actor: Actor): Promise<string[]> {
    const ids = new Set([actor.id, actor.linkedUserId].filter(Boolean) as string[]);
    const userId = actor.linkedUserId ?? (actor.kind === 'user' && actor.role === 'sales_lead' ? actor.id : undefined);
    if (userId && this.apiKeys) {
      const keys = await this.apiKeys.find({ linkedUserId: userId }).select('_id').lean().exec();
      for (const key of keys) ids.add(String(key._id));
    }
    return [...ids];
  }

  async readCollection(name: string) {
    const model = this.model(name);
    const rows = await this.records(model);
    if (name === 'marketGroups') return rows.map((group: any) => {
      const priceTable = group.key === 'A' ? 1 : group.key === 'B' ? 3 : null;
      return { ...group, priceTable, role: priceTable === null ? 'unassigned' : 'market' };
    });
    return name === 'settings'
      ? rows.filter((row: any) => row.key !== 'allowSalesChangePriceGroup')
      : rows;
  }
  async historyPage(collection?: string, pageInput?: string, limitInput?: string) {
    const allowed = new Set(['prices', 'surcharges', 'marketGroups', 'shippingRates', 'vouchers', 'settings']);
    if (collection && !allowed.has(collection)) throw new BadRequestException('Danh mục lịch sử không hợp lệ');
    const parsePositiveInteger = (input: string | undefined, fallback: number, maximum: number, name: string) => {
      if (input === undefined) return fallback;
      const value = Number(input);
      if (!Number.isSafeInteger(value) || value < 1 || value > maximum)
        throw new BadRequestException(`${name} không hợp lệ`);
      return value;
    };
    const page = parsePositiveInteger(pageInput, 1, 1000000, 'Trang');
    const limit = parsePositiveInteger(limitInput, 25, 100, 'Giới hạn');
    const filter = collection ? { 'data.collection': collection } : {};
    const [rows, total] = await Promise.all([
      this.history.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit).lean().exec(),
      this.history.countDocuments(filter).exec(),
    ]);
    return { rows: rows.map((row: any) => ({ ...(row.data ?? {}), _id: row._id, createdAt: row.createdAt })), page, limit, total, pages: Math.ceil(total / limit) };
  }
  async shippingAnomalies() {
    const [rates, warningRow] = await Promise.all([this.records(this.shipping), this.settings.findOne({ 'data.key': 'shippingDuplicateZoneCountries' }).lean().exec()]);
    return {
      decreasingCells: deriveShippingAnomalies(rates),
      duplicateZoneCountries: warningRow?.data?.value ?? [],
    };
  }
  async shippingZones() {
    const rows = await this.records(this.settings);
    return rows.find((row: any) => row.key === 'shippingZoneOverrides')?.value ?? [];
  }
  async setShippingZone(input: any, actor: Actor) {
    const carrier = typeof input?.carrier === 'string' ? input.carrier.trim() : '';
    const countryCode = typeof input?.countryCode === 'string' ? input.countryCode.trim().toUpperCase() : '';
    const region = input?.region == null || input.region === '' ? null : String(input.region);
    const zone = typeof input?.zone === 'string' ? input.zone.trim() : '';
    const reason = typeof input?.reason === 'string' ? input.reason.trim() : '';
    if (!carrier || !countryCode || !zone || reason.length < 5) throw new BadRequestException('Cần nhập hãng, mã nước, zone và lý do ít nhất 5 ký tự');
    const rates = await this.records(this.shipping);
    if (!rates.some((rate: any) => rate.carrier === carrier)) throw new BadRequestException('Hãng vận chuyển không tồn tại');
    if (!rates.some((rate: any) => rate.carrier === carrier && rate.zone === zone)) throw new BadRequestException('Zone không có trong bảng cước của hãng này');
    const knownCountries = new Set<string>([...DEFAULT_MARKET_GROUPS.flatMap((group: any) => group.countries ?? []), ...rates.flatMap((rate: any) => rate.countries ?? [])]);
    if (!/^[A-Z]{2}$/.test(countryCode) || countryCodeError(countryCode, knownCountries)) throw new BadRequestException('Mã quốc gia không có trong danh mục');
    const definition = SHIPPING_ZONE_DEFINITIONS[countryCode];
    if (region && !definition?.regions.some((item) => item.key === region)) throw new BadRequestException('Vùng nhận không hợp lệ cho quốc gia này');
    const current = await this.shippingZones();
    const key = (row: any) => `${row.carrier}|${row.countryCode}|${row.region ?? ''}`;
    const target = { carrier, countryCode, region, zone };
    const defaultZone = region
      ? definition?.regions.find((item) => item.key === region)?.zones[carrier]
      : definition?.mainZones[carrier] ?? rates.find((rate: any) => rate.carrier === carrier && rate.countries?.includes(countryCode))?.zone;
    const before = current.find((row: any) => key(row) === key(target)) ?? (defaultZone ? { carrier, countryCode, region, zone: defaultZone } : null);
    const next = [...current.filter((row: any) => key(row) !== key(target)), target];
    await this.settings.updateOne({ 'data.key': 'shippingZoneOverrides' }, { $set: { data: { key: 'shippingZoneOverrides', value: next } } }, { upsert: true }).exec();
    await this.history.create({ data: { collection: 'shippingZones', key: key(target), actorId: actor.id, actorLabel: actor.label, at: new Date(), reason, oldValue: before, newValue: target } });
    await this.audit.record({ action: 'pricing.shippingZones.update', actor, targetType: 'shippingZones', targetId: key(target), metadata: { oldValue: before, newValue: target, reason } });
    return target;
  }
  private model(name: string): Model<any> {
    const models: Record<string, Model<any>> = {
      prices: this.prices,
      surcharges: this.surcharges,
      marketGroups: this.groups,
      shippingRates: this.shipping,
      vouchers: this.vouchers,
      settings: this.settings,
    };
    if (!models[name]) throw new NotFoundException('Không tìm thấy danh mục');
    return models[name];
  }
  async replaceCollection(name: string, input: any, actor: Actor) {
    const model = this.model(name);
    const rows = Array.isArray(input) ? input : input?.rows;
    if (name === 'shippingRates') {
      let imported: { rates: any[]; decreasingCells: any[]; duplicateZoneCountries: any[] };
      if (Array.isArray(input) || Array.isArray(input?.rows)) {
        const deduped = normalizeDuplicateZoneCountries(rows.map((row: any) => {
          if (!row || typeof row !== 'object' || Array.isArray(row)) return row;
          const { sourceVnd: _sourceVnd, isDecreasingCell: _anomaly, floorVnd: _floor, effectiveVnd: _effective, warning: _warning, ...source } = row;
          return { ...source, vnd: Number(row.vnd), sourceVnd: Number(row.vnd) };
        }));
        const rates = deduped.rates.map((row: any) => {
          const fedexLotFloor = row.carrier === 'FedEx VN' && row.perKg
            ? Number(deduped.rates.find((candidate: any) => candidate.carrier === row.carrier && candidate.zone === row.zone && Number(candidate.weightKg) === 20.5)?.vnd ?? 0)
            : row.floorVnd;
          return { ...row, ...(row.perKg ? { floorVnd: fedexLotFloor } : {}), warning: row.fuelIncluded == null && !row.perKg ? 'phụ phí nhiên liệu chưa rõ' : null };
        });
        const decreasingCells = deriveShippingAnomalies(rates);
        const rawByKey = new Map<string, number>();
        for (const values of rates.filter((item: any) => !item.perKg).sort((a: any, b: any) => Number(a.weightKg) - Number(b.weightKg))) {
          const key = `${values.carrier}|${values.zone}`;
          const previous = rawByKey.get(key);
          values.isDecreasingCell = previous !== undefined && Number(values.vnd) < previous;
          values.sourceVnd = Number(values.vnd);
          rawByKey.set(key, Math.max(previous ?? 0, Number(values.vnd)));
        }
        imported = { rates, decreasingCells, duplicateZoneCountries: deduped.duplicateZoneCountries };
      } else {
        const normalized = normalizeShippingSeed(input);
        imported = {
          rates: normalized.rates,
          duplicateZoneCountries: normalized.duplicateZoneCountries,
          decreasingCells: deriveShippingAnomalies(normalized.rates),
        };
      }
      const normalizedRates = imported.rates;
      const keys = new Set<string>();
      for (const row of normalizedRates) {
        if (!row || typeof row.carrier !== 'string' || !row.carrier ||
          typeof row.zone !== 'string' || !row.zone ||
          !Number.isFinite(Number(row.weightKg)) || Number(row.weightKg) <= 0 ||
          !Number.isSafeInteger(Number(row.vnd)) || Number(row.vnd) < 0 ||
          !Array.isArray(row.countries))
          throw new BadRequestException('Mỗi dòng cước cần hãng, zone, cân, giá VND và danh sách nước hợp lệ');
        const knownCountries = new Set<string>([
          ...DEFAULT_MARKET_GROUPS.flatMap((group: any) => group.countries ?? []),
          ...DEFAULT_SHIPPING.rates.flatMap((rate: any) => rate.countries ?? []),
        ]);
        for (const country of row.countries) {
          if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country))
            throw new BadRequestException('Danh sách nước cước cần mã ISO-2');
          const error = countryCodeError(country, knownCountries);
          if (error) throw new BadRequestException(error);
        }
        const key = `${row.carrier}|${row.zone}|${row.weightKg}`;
        if (keys.has(key)) throw new BadRequestException('Có dòng cước bị trùng hãng, zone và cân');
        keys.add(key);
      }
      if (!normalizedRates.length)
        throw new BadRequestException(
          'Không tìm thấy bảng cước hợp lệ trong dữ liệu nhập',
        );
      const before = await this.records(model);
      const oldByKey = new Map(
        before.map((r: any) => [`${r.carrier}|${r.zone}|${r.weightKg}`, r]),
      );
      const changed = normalizedRates.filter(
        (r: any) =>
          JSON.stringify(
            oldByKey.get(`${r.carrier}|${r.zone}|${r.weightKg}`) ?? null,
          ) !== JSON.stringify(r),
      );
      await model.deleteMany({}).exec();
      await model.insertMany(
        normalizedRates.map((data: any) => ({ data })),
        { ordered: false },
      );
      if (changed.length)
        await this.history.insertMany(
          changed.map((data: any) => ({
            data: {
              collection: name,
              key: `${data.carrier}|${data.zone}|${data.weightKg}`,
              actorId: actor.id,
              actorLabel: actor.label,
              at: new Date(),
              oldValue:
                oldByKey.get(`${data.carrier}|${data.zone}|${data.weightKg}`) ??
                null,
              newValue: data,
            },
          })),
          { ordered: false },
        );
      await this.audit.record({
        action: 'pricing.shippingRates.update',
        actor,
        targetType: name,
        targetId: 'bulk-import',
        metadata: {
          rows: normalizedRates.length,
          decreasingCells: imported.decreasingCells,
          duplicateZoneCountries: imported.duplicateZoneCountries,
        },
      });
      await this.settings.updateOne(
        { 'data.key': 'shippingDuplicateZoneCountries' },
        { $set: { data: { key: 'shippingDuplicateZoneCountries', value: imported.duplicateZoneCountries } } },
        { upsert: true },
      ).exec();
      return {
        rows: normalizedRates.length,
        decreasingCells: imported.decreasingCells,
        duplicateZoneCountries: imported.duplicateZoneCountries,
      };
    }
    if (!Array.isArray(rows))
      throw new BadRequestException('Dữ liệu phải là một danh sách');
    if (name === 'marketGroups') {
      for (const row of rows) if (row && typeof row === 'object') { delete row.priceTable; delete row.role; }
      const normalized = rows.map((row: any) => ({ ...row, name: typeof row.name === 'string' ? row.name.trim() : '' }));
      normalized.forEach((row: any, index: number) => { rows[index].name = row.name; });
      if (normalized.some((row: any) => !row.name)) throw new BadRequestException('Tên nhóm thị trường không được để trống');
      if (normalized.some((row: any) => row.name.length > 60)) throw new BadRequestException('Tên nhóm thị trường không được dài quá 60 ký tự');
      const names = normalized.map((row: any) => row.name.toLocaleLowerCase());
      if (new Set(names).size !== names.length) throw new BadRequestException('Tên nhóm thị trường bị trùng');
      if (normalized.filter((row: any) => row.defaultForUnlisted === true).length > 1) throw new BadRequestException('Chỉ một nhóm được làm mặc định cho nước chưa liệt kê');
      const owners = new Map<string, string>();
      for (const row of normalized) for (const country of row.countries ?? []) {
        if (owners.has(country)) throw new BadRequestException(`Quốc gia ${country} không được nằm trong hai nhóm`);
        owners.set(country, row.key);
      }
    }
    if (name === 'prices') {
      const existing = await this.records(this.prices);
      const protectedRows = existing.filter((row: any) => row.table === 1 && row.grade === 'Double Drawn');
      const submitted = new Map(rows.map((row: any) => [row.key, row]));
      for (const row of protectedRows) {
        const next: any = submitted.get(row.key);
        if (next && JSON.stringify(next) !== JSON.stringify(row)) throw new BadRequestException('Giá Double Drawn của bảng thị trường A không dùng, không sửa được');
      }
    }
    for (const data of rows) {
      if (!data || typeof data !== 'object' || Array.isArray(data))
        throw new BadRequestException('Mỗi dòng cài đặt phải là một đối tượng');
      if (
        name === 'prices' &&
        (!data.key ||
          !Number.isSafeInteger(data.amountCents) ||
          data.amountCents < 0)
      )
        throw new BadRequestException('Giá phải là số cents nguyên không âm');
      if (name === 'surcharges') {
        if (
          !data.key ||
          !Number.isSafeInteger(data.amountCents) ||
          data.amountCents < 0
        )
          throw new BadRequestException(
            'Phụ phí cần key và giá cents nguyên không âm',
          );
        if (data.minAmountCents != null || data.maxAmountCents != null) {
          if (
            !Number.isSafeInteger(data.minAmountCents) ||
            !Number.isSafeInteger(data.maxAmountCents) ||
            data.minAmountCents < 0 ||
            data.maxAmountCents < data.minAmountCents
          )
            throw new BadRequestException('Khoảng phụ phí không hợp lệ');
        }
      }
      if (
        name === 'marketGroups' &&
        (!data.key ||
          !Array.isArray(data.countries) ||
          data.countries.some(
            (country: any) =>
              typeof country !== 'string' || !/^[A-Z]{2}$/.test(country),
          ))
      )
        throw new BadRequestException('Nhóm thị trường cần danh sách mã ISO-2');
      if (name === 'marketGroups') {
        const knownCountries = new Set<string>([
          ...DEFAULT_MARKET_GROUPS.flatMap((group: any) => group.countries ?? []),
          ...DEFAULT_SHIPPING.rates.flatMap((rate: any) => rate.countries ?? []),
        ]);
        for (const country of data.countries) {
          const error = countryCodeError(country, knownCountries);
          if (error) throw new BadRequestException(error);
        }
      }
      if (
        name === 'settings' &&
        data.key !== 'uploadedReferences' &&
        (!data.key || !Number.isFinite(Number(data.value)))
      )
        throw new BadRequestException(
          'Thông số phải có key và giá trị số hợp lệ',
        );
      if (
        name === 'settings' &&
        data.key === 'exchangeRateVndUsd' &&
        Number(data.value) <= 0
      )
        throw new BadRequestException('Tỷ giá VNĐ/USD phải lớn hơn 0');
      if (
        name === 'settings' &&
        data.key === 'roundUpStepKg' &&
        Number(data.value) <= 0
      )
        throw new BadRequestException('Bước làm tròn cân cần lớn hơn 0');
      if (
        name === 'settings' &&
        [
          'packagingKgPerParcel',
          'packagingPercent',
          'closureWeightKg',
          'frontalWeightKg',
          'safetyMarginPercent',
          'luxuryPercent',
          'colorRangeThresholdInch',
        ].includes(data.key) &&
        Number(data.value) < 0
      )
        throw new BadRequestException('Thông số không được âm');
      if (
        name === 'settings' &&
        ['volumetricDivisor', 'quoteValidityDays'].includes(data.key) &&
        Number(data.value) <= 0
      )
        throw new BadRequestException('Thông số cần lớn hơn 0');
      if (
        name === 'vouchers' &&
        Object.keys(data).some((field) => !['code', 'name', 'type', 'valueBasisPoints', 'amountCents', 'scope', 'countries', 'groups', 'minOrderCents', 'startsAt', 'endsAt', 'active'].includes(field))
      ) {
        const unknown = Object.keys(data).filter((field) => !['code', 'name', 'type', 'valueBasisPoints', 'amountCents', 'scope', 'countries', 'groups', 'minOrderCents', 'startsAt', 'endsAt', 'active'].includes(field));
        throw new BadRequestException(`Trường voucher không hợp lệ: ${unknown.join(', ')}`);
      }
      if (
        name === 'vouchers' &&
        (!data.code ||
          !['percent', 'fixed'].includes(data.type) ||
          (data.type === 'percent' &&
            (!Number.isSafeInteger(data.valueBasisPoints) ||
              data.valueBasisPoints < 0)) ||
          (data.type === 'fixed' &&
            (!Number.isSafeInteger(data.amountCents) || data.amountCents < 0)))
      )
        throw new BadRequestException('Thông tin voucher không hợp lệ');
      if (name === 'vouchers' && data.countries != null) {
        if (!Array.isArray(data.countries)) throw new BadRequestException('Danh sách quốc gia voucher không hợp lệ');
        const knownCountries = new Set<string>([
          ...DEFAULT_MARKET_GROUPS.flatMap((group: any) => group.countries ?? []),
          ...DEFAULT_SHIPPING.rates.flatMap((rate: any) => rate.countries ?? []),
        ]);
        for (const country of data.countries) {
          if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country)) throw new BadRequestException('Danh sách quốc gia voucher cần mã ISO-2');
          const error = countryCodeError(country, knownCountries);
          if (error) throw new BadRequestException(error);
        }
      }
      if (name === 'settings' && data.key === 'exchangeRateVndUsd')
        data.updatedAt = new Date();
      const selector: any =
        name === 'prices'
          ? { key: data.key }
          : name === 'marketGroups'
            ? { key: data.key }
            : name === 'shippingRates'
              ? {
                  carrier: data.carrier,
                  zone: data.zone,
                  weightKg: data.weightKg,
                }
              : name === 'settings'
                ? { key: data.key }
                : name === 'vouchers'
                  ? { code: data.code }
                  : { key: data.key };
      const prior = await model
        .findOne(
          Object.fromEntries(
            Object.entries(selector).map(([k, v]) => [`data.${k}`, v]),
          ),
        )
        .lean()
        .exec();
      const oldValue = (prior as any)?.data ?? null;
      await model
        .updateOne(
          Object.fromEntries(
            Object.entries(selector).map(([k, v]) => [`data.${k}`, v]),
          ),
          { $set: { data } },
          { upsert: true },
        )
        .exec();
      await this.history.create({
        data: {
          collection: name,
          key: JSON.stringify(selector),
          actorId: actor.id,
          actorLabel: actor.label,
          at: new Date(),
          oldValue,
          newValue: data,
        },
      });
      await this.audit.record({
        action: `pricing.${name}.update`,
        actor,
        targetType: name,
        targetId: JSON.stringify(selector),
        metadata: { oldValue, newValue: data },
      });
    }
    return this.readCollection(name);
  }

  async deleteVoucher(code: string, actor: Actor) {
    const normalizedCode = String(code ?? '').trim();
    const prior = await this.vouchers.findOneAndDelete({ 'data.code': normalizedCode }).lean().exec();
    if (!prior) throw new NotFoundException('Không tìm thấy voucher');
    const oldValue = (prior as any).data;
    await this.history.create({ data: { collection: 'vouchers', key: JSON.stringify({ code: normalizedCode }), actorId: actor.id, actorLabel: actor.label, at: new Date(), oldValue, newValue: null } });
    await this.audit.record({ action: 'pricing.vouchers.delete', actor, targetType: 'vouchers', targetId: normalizedCode, metadata: { oldValue } });
    return { deleted: true, code: normalizedCode };
  }
}
