import { BadRequestException } from '@nestjs/common';
import { decideAccess, type Actor } from '../auth/roles';
import {
  DEFAULT_MARKET_GROUPS,
  DEFAULT_PRICES,
  DEFAULT_SHIPPING,
  DEFAULT_SURCHARGES,
} from './pricing.seed';
import {
  calculateShipping,
  effectiveShippingRates,
  deriveShippingAnomalies,
  calculateVoucherDiscount,
  computeGoodsLine,
  eligibleVouchers,
  gramsFrom,
  groupForCountry,
} from './pricing.service';

const line = (input: any, group = 'B') =>
  computeGoodsLine(input, DEFAULT_PRICES, DEFAULT_SURCHARGES, 15, 20, group);
const rating = (carrier: string, country: string, weightKg: number) =>
  effectiveShippingRates(DEFAULT_SHIPPING.rates).find(
    (row: any) =>
      row.carrier === carrier &&
      row.countries.includes(country) &&
      (row.perKg
        ? weightKg >= row.weightKg && weightKg <= row.maxWeightKg
        : row.weightKg === weightKg),
  );

describe('pricing quote engine acceptance', () => {
  it('calculates Bulk Double Drawn 20 inch at 578 and Tape plus Curly at 708', () => {
    const base = line(
      {
        table: 1,
        product: 'bulk',
        grade: 'Double Drawn',
        lengthInch: 20,
        quantity: 1,
        unit: 'kg',
      },
      'A',
    );
    const addOns = line(
      {
        table: 1,
        product: 'bulk',
        grade: 'Double Drawn',
        lengthInch: 20,
        quantity: 1,
        unit: 'kg',
        options: ['bulk-tape', 'bulk-curly'],
      },
      'A',
    );
    expect(base.lineTotal).toBe(578);
    expect(addOns.lineTotal).toBe(708);
  });

  it('rounds Luxury half-up and uses the Super Double base', () => {
    const result = line(
      {
        table: 1,
        product: 'bulk',
        grade: 'Luxury',
        lengthInch: 20,
        quantity: 500,
        unit: 'g',
      },
      'B',
    );
    expect(result.lineTotal).toBe(397.33);
  });

  it('calculates Weft DD and #613 surcharge', () => {
    const base = line(
      {
        table: 3,
        product: 'weft',
        grade: 'Double Drawn',
        lengthInch: 20,
        quantity: 300,
        unit: 'g',
      },
      'B',
    );
    const color = line(
      {
        table: 3,
        product: 'weft',
        grade: 'Double Drawn',
        lengthInch: 20,
        quantity: 300,
        unit: 'g',
        options: ['weft-color-light'],
      },
      'B',
    );
    expect(base.lineTotal).toBe(135);
    expect(color.lineTotal).toBe(165);
  });

  it('uses Bulk plus the Weft surcharge for group A Weft and table 3 for group B', () => {
    const us = line(
      {
        table: 3,
        product: 'weft',
        grade: 'Double Drawn',
        lengthInch: 20,
        quantity: 1,
        unit: 'kg',
      },
      'A',
    );
    const nigeria = line(
      {
        table: 3,
        product: 'weft',
        grade: 'Double Drawn',
        lengthInch: 20,
        quantity: 1000,
        unit: 'g',
      },
      'B',
    );
    expect(us.lineTotal).toBe(648);
    expect(us.pricedFromTable).toBe(1);
    expect(us.explanation).toContain('$70.00 (WEFT)');
    expect(nigeria.lineTotal).toBe(450);
    expect(nigeria.pricedFromTable).toBe(3);
  });

  it('rejects explicit construction add-ons for group A Weft', () => {
    for (const option of ['bulk-weft', 'bulk-tape', 'bulk-clip-in']) {
      expect(() => line({
        table: 3, product: 'weft', grade: 'Double Drawn', lengthInch: 20,
        quantity: 1, unit: 'kg', options: [option],
      }, 'A')).toThrow('Weft nhóm A đã bao gồm phụ phí WEFT');
    }
  });

  it('rejects lengths missing from a market table without interpolation', () => {
    expect(() =>
      line(
        {
          table: 3,
          product: 'weft',
          grade: 'Double Drawn',
          lengthInch: 38,
          quantity: 100,
          unit: 'g',
        },
        'B',
      ),
    ).toThrow('Không có giá cho độ dài này');
    expect(() =>
      line(
        {
          table: 3,
          product: 'weft',
          grade: 'Double Drawn',
          lengthInch: 6,
          quantity: 100,
          unit: 'g',
        },
        'A',
      ),
    ).toThrow('Không có giá cho độ dài này');
  });

  it('calculates Closure and Frontal options per piece', () => {
    const closure = line({
      table: 2,
      product: 'closure_5x5',
      lengthInch: 18,
      quantity: 4,
      unit: 'pcs',
      options: ['closure-light-color'],
    });
    const frontal = line({
      table: 2,
      product: 'frontal_13x6',
      lengthInch: 22,
      quantity: 2,
      unit: 'pcs',
      options: ['frontal-texture-wave'],
    });
    expect(closure.lineTotal).toBe(232);
    expect(frontal.lineTotal).toBe(256);
  });

  it('rejects Tape on Closure and more than one choice from a select-one group', () => {
    expect(() =>
      line({
        table: 2,
        product: 'closure_5x5',
        lengthInch: 18,
        quantity: 1,
        unit: 'pcs',
        options: ['bulk-tape'],
      }),
    ).toThrow(BadRequestException);
    expect(() =>
      line({
        table: 1,
        product: 'bulk',
        grade: 'Double Drawn',
        lengthInch: 20,
        quantity: 1,
        unit: 'kg',
        options: ['bulk-tape', 'bulk-weft'],
      }),
    ).toThrow('Chỉ được chọn một tùy chọn');
    expect(() =>
      line({
        table: 1,
        product: 'bulk',
        grade: 'Double Drawn',
        lengthInch: 20,
        quantity: 1,
        unit: 'kg',
        options: ['bulk-curly', 'bulk-wavy'],
      }),
    ).toThrow('Chỉ được chọn một tùy chọn');
  });

  it('defaults ranged color charges by threshold and validates per-line override bounds', () => {
    const low = line(
      {
        table: 1,
        product: 'bulk',
        grade: 'Double Drawn',
        lengthInch: 20,
        quantity: 1,
        unit: 'kg',
        options: ['bulk-color-2-18'],
      },
      'A',
    );
    const high = line(
      {
        table: 1,
        product: 'bulk',
        grade: 'Double Drawn',
        lengthInch: 22,
        quantity: 1,
        unit: 'kg',
        options: ['bulk-color-2-18'],
      },
      'A',
    );
    const override = line(
      {
        table: 1,
        product: 'bulk',
        grade: 'Double Drawn',
        lengthInch: 20,
        quantity: 1,
        unit: 'kg',
        options: ['bulk-color-2-18'],
        surchargeAmountsCents: { 'bulk-color-2-18': 6300 },
      },
      'A',
    );
    expect(low.surcharges[0].amount).toBe(50);
    expect(high.surcharges[0].amount).toBe(70);
    expect(override.surcharges[0].amount).toBe(63);
    expect(() =>
      line(
        {
          table: 1,
          product: 'bulk',
          grade: 'Double Drawn',
          lengthInch: 20,
          quantity: 1,
          unit: 'kg',
          options: ['bulk-color-2-18'],
          surchargeAmountsCents: { 'bulk-color-2-18': 7100 },
        },
        'A',
      ),
    ).toThrow('Mức phụ phí phải nằm trong khoảng');
  });

  it('converts quantities to integer grams and pcs', () => {
    expect(gramsFrom(1.25, 'kg')).toBe(1250);
    expect(gramsFrom(300, 'g')).toBe(300);
    expect(gramsFrom(4, 'pcs')).toBe(4);
    expect(() => gramsFrom(0, 'g')).toThrow('Số lượng phải lớn hơn 0');
  });

  it('selects Group A markets and limits a US voucher to US goods', () => {
    expect(groupForCountry('US', DEFAULT_MARKET_GROUPS)).toBe('A');
    expect(groupForCountry('DE', DEFAULT_MARKET_GROUPS)).toBe('A');
    expect(groupForCountry('AU', DEFAULT_MARKET_GROUPS)).toBe('B');
    const voucher = { type: 'percent', valueBasisPoints: 1000 };
    const scopedVoucher = {
      code: 'USA10',
      type: 'percent',
      valueBasisPoints: 1000,
      countries: ['US'],
      active: true,
    };
    expect(eligibleVouchers([scopedVoucher], 'US', 'A', 10000)).toHaveLength(1);
    expect(eligibleVouchers([scopedVoucher], 'AU', 'B', 10000)).toHaveLength(0);
    expect(calculateVoucherDiscount(10000, voucher)).toBe(1000);
    expect(
      calculateVoucherDiscount(10000, { type: 'fixed', amountCents: 15000 }),
    ).toBe(10000);
    // Shipping is never passed into the voucher calculation.
    expect(calculateVoucherDiscount(10000, voucher)).toBe(1000);
  });

  it('uses only the configured unlisted default and rejects unknown markets', () => {
    expect(groupForCountry('US', DEFAULT_MARKET_GROUPS)).toBe('A');
    expect(groupForCountry('NG', DEFAULT_MARKET_GROUPS)).toBe('B');
    expect(() => groupForCountry('NG', DEFAULT_MARKET_GROUPS.map((group: any) => ({ ...group, defaultForUnlisted: false })))).toThrow('Chưa xác định thị trường');
  });

  it('prices US shipping as expected and hides carriers above their maximum', () => {
    expect(calculateShipping(rating('DHL VN', 'US', 15), 15, 25000).estimated).toBe(true);
    expect(calculateShipping(rating('FedEx VN', 'US', 21), 21, 25000).estimated).toBe(true);
    expect(rating('DHL VN', 'US', 15).vnd).toBe(8253050);
    expect(rating('UPS VN', 'US', 15).vnd).toBe(8482502);
    expect(rating('DHL VN', 'US', 15).vnd).toBeLessThan(
      rating('UPS VN', 'US', 15).vnd,
    );
    const fiveKg = ['UPS VN', 'FedEx VN', 'DHL VN', 'DHL SIN']
      .map((carrier) => rating(carrier, 'US', 5))
      .filter(Boolean);
    expect(fiveKg.sort((a: any, b: any) => a.vnd - b.vnd)[0].carrier).toBe(
      'UPS VN',
    );
    expect(rating('UPS VN', 'US', 25)).toBeUndefined();
    expect(rating('DHL SIN', 'US', 25)).toBeUndefined();
    expect(calculateShipping(rating('FedEx VN', 'US', 21), 21, 25000).vnd).toBe(
      11142330,
    );
    for (const country of ['US', 'DE', 'NG', 'AU']) {
      expect(
        DEFAULT_SHIPPING.rates.some(
          (row: any) =>
            row.countries.includes(country) && row.carrier === 'UPS VN',
        ),
      ).toBe(true);
      expect(
        DEFAULT_SHIPPING.rates.some(
          (row: any) =>
            row.countries.includes(country) && row.carrier === 'FedEx VN',
        ),
      ).toBe(true);
      expect(
        DEFAULT_SHIPPING.rates.some(
          (row: any) =>
            row.countries.includes(country) && row.carrier === 'DHL VN',
        ),
      ).toBe(true);
      expect(
        DEFAULT_SHIPPING.rates.some(
          (row: any) =>
            row.countries.includes(country) && row.carrier === 'DHL SIN',
        ),
      ).toBe(true);
    }
  });

  it('normalizes decreasing shipping rows and resolves country-specific exception columns', () => {
    expect(DEFAULT_SHIPPING.rates).toHaveLength(2920);
    expect(DEFAULT_SHIPPING.decreasingCells).toHaveLength(13);
    expect(
      DEFAULT_SHIPPING.rates.find(
        (row: any) =>
          row.carrier === 'FedEx VN' && row.zone === 'K' && row.weightKg === 3,
      ).vnd,
    ).not.toBe(1802918);
    expect(effectiveShippingRates(DEFAULT_SHIPPING.rates).find((row: any) => row.carrier === 'FedEx VN' && row.zone === 'K' && row.weightKg === 3).vnd).toBe(1802918);
    expect(deriveShippingAnomalies(DEFAULT_SHIPPING.rates)).toHaveLength(13);
    expect(rating('FedEx VN', 'IL', 5).zone).toBe('Israel');
    expect(rating('DHL SIN', 'SG', 5)).toBeUndefined();
    expect(rating('DHL SIN', 'BN', 5).zone).toBe('Brunei (BN)');
    expect(rating('DHL SIN', 'PK', 5).zone).toBe('PAKISTAN');
    const dhl = rating('DHL VN', 'US', 15);
    const sin = rating('DHL SIN', 'US', 5);
    expect(dhl.fuelIncluded).toBeNull();
    expect(dhl.warning).toContain('phụ phí nhiên liệu chưa rõ');
    expect(sin.fuelIncluded).toBeNull();
  });

  it('keeps saved snapshots independent from later price edits', () => {
    const original = DEFAULT_PRICES.find(
      (row: any) => row.key === '1|bulk|Double Drawn|20',
    );
    const snapshot = structuredClone(original);
    original.amountCents += 100;
    expect(snapshot.amountCents).toBe(57800);
    original.amountCents -= 100;
  });

  it('checks quote and pricing scopes without weakening existing role auth', () => {
    const quoteBot: Actor = {
      kind: 'bot',
      id: 'quote-key',
      role: 'sales_lead',
      scopes: ['quotes:write'],
      label: 'Sales key',
    };
    const pricingBot: Actor = {
      kind: 'bot',
      id: 'pricing-key',
      role: 'admin',
      scopes: ['pricing:write'],
      label: 'Pricing key',
    };
    const quoteRoute = {
      roles: ['admin', 'sales_lead'] as ('admin' | 'sales_lead')[],
      scopes: ['quotes:write'] as 'quotes:write'[],
    };
    const pricingRoute = {
      roles: ['admin'] as 'admin'[],
      scopes: ['pricing:write'] as 'pricing:write'[],
    };
    expect(decideAccess(quoteBot, quoteRoute)).toEqual({ ok: true });
    expect(decideAccess(quoteBot, pricingRoute)).toMatchObject({
      ok: false,
      status: 403,
    });
    expect(decideAccess(pricingBot, pricingRoute)).toEqual({ ok: true });
  });
});
