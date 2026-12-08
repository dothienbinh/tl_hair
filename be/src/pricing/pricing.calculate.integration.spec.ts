import { QuotesController } from './pricing.controller';
import { PricingService } from './pricing.service';
import { DEFAULT_MARKET_GROUPS, DEFAULT_PRICES, DEFAULT_SETTINGS, DEFAULT_SHIPPING, DEFAULT_SURCHARGES } from './pricing.seed';
import type { Actor } from '../auth/roles';

const model = (data: any[]) => ({
  find: () => ({ lean: () => ({ exec: async () => data.map((value) => ({ data: value })) }) }),
}) as any;

describe('quote calculate API integration', () => {
  it('calculates seeded acceptance data through the controller and the same service used by web', async () => {
    const pricing = new PricingService(
      model(DEFAULT_PRICES), model(DEFAULT_SURCHARGES), model(DEFAULT_MARKET_GROUPS),
      model(DEFAULT_SHIPPING.rates), model([]), model(DEFAULT_SETTINGS), model([]),
      model([]), model([]), {} as any, {} as any, {} as any,
    );
    const api = new QuotesController(pricing);
    const actor: Actor = { kind: 'user', id: 'sales-1', role: 'sales_lead', scopes: [], label: 'Sales' };
    const bulk = { country: 'US', items: [{ table: 1, product: 'bulk', grade: 'Double Drawn', lengthInch: 20, quantity: 1, unit: 'kg', options: ['bulk-weft'] }] };
    const apiResult = await api.calculate(bulk, actor);
    const webResult = await pricing.calculate(bulk, actor);
    expect(apiResult).toEqual(webResult);
    expect(apiResult.lines[0].lineTotal).toBe(648);
    expect(apiResult.shipping.some((rate: any) => rate.carrier === 'UPS VN')).toBe(true);

    const shipping = await api.calculate({ ...bulk, chargeableWeightKg: 15 }, actor);
    expect(shipping.selectedCarrier).toBe('DHL VN');
    expect(shipping.shipping.find((rate: any) => rate.carrier === 'DHL VN')?.vnd).toBe(8253050);

    const acceptance = await api.calculate({
      country: 'US',
      items: [{ table: 1, product: 'bulk', grade: 'Double Drawn', lengthInch: 20, quantity: 1, unit: 'kg', options: [] }],
    }, actor);
    expect(acceptance.subtotal).toBe(578);
  });

  it('keeps startup non-fatal when an existing pricing collection rejects its declared index', async () => {
    const existing = (name: string) => ({
      collection: { collectionName: name },
      createIndexes: async () => { throw new Error('existing index differs'); },
      countDocuments: () => ({ exec: async () => 1 }),
    }) as any;
    const pricing = new PricingService(
      existing('pricing_prices'), existing('pricing_surcharges'), existing('pricing_market_groups'),
      existing('pricing_shipping_rates'), existing('pricing_vouchers'), existing('pricing_settings'),
      existing('pricing_change_history'), existing('order_quotes'), existing('order_quote_counters'),
      {} as any, {} as any, {} as any,
    );
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(pricing.onModuleInit()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(9);
    log.mockRestore();
  });
});
