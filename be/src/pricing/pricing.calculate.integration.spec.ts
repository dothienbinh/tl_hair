import { QuotesController } from './pricing.controller';
import { PricingService } from './pricing.service';
import { DEFAULT_MARKET_GROUPS, DEFAULT_PRICES, DEFAULT_SETTINGS, DEFAULT_SHIPPING, DEFAULT_SURCHARGES, normalizeDuplicateZoneCountries, SHIPPING_ZONE_DEFINITIONS } from './pricing.seed';
import type { Actor } from '../auth/roles';

const model = (data: any[]) => ({
  find: () => ({ lean: () => ({ exec: async () => data.map((value) => ({ data: value })) }) }),
}) as any;

describe('quote calculate API integration', () => {
  it('rejects Double Drawn for group A with the stable market grade error', async () => {
    const pricing = new PricingService(
      model(DEFAULT_PRICES), model(DEFAULT_SURCHARGES), model(DEFAULT_MARKET_GROUPS),
      model(DEFAULT_SHIPPING.rates), model([]), model(DEFAULT_SETTINGS), model([]),
      model([]), model([]), {} as any, {} as any, {} as any,
    );
    await expect(pricing.calculate({ country: 'MX', items: [{ table: 3, product: 'weft', grade: 'Double Drawn', lengthInch: 20, quantity: 1, unit: 'kg', options: [] }] })).rejects.toMatchObject({ response: { code: 'GRADE_NOT_ALLOWED_FOR_MARKET', message: 'Thị trường A chỉ dùng hạng Super Double. Hãy đổi hạng sang Super Double.' } });
    await expect(pricing.calculate({ items: [{ table: 1, product: 'bulk', grade: 'Super Double', lengthInch: 20, quantity: 1, unit: 'kg', options: [] }] })).rejects.toMatchObject({ response: { code: 'MARKET_UNKNOWN', message: 'Chưa xác định thị trường của khách. Hãy chọn quốc gia nhận hàng.' } });
  });

  it('requires a market when creating a quote without a country or a resolvable lead country', async () => {
    const leadId = '507f1f77bcf86cd799439011';
    const leads = { findById: jest.fn(() => ({ lean: () => ({ exec: async () => ({ countryCode: '', country: 'Unknown', market: '' }) }) })) } as any;
    const quotes = { create: jest.fn() } as any;
    const pricing = new PricingService(
      model(DEFAULT_PRICES), model(DEFAULT_SURCHARGES), model(DEFAULT_MARKET_GROUPS),
      model(DEFAULT_SHIPPING.rates), model([]), model(DEFAULT_SETTINGS), model([]),
      quotes, {} as any, leads, {} as any, {} as any, {} as any,
    );
    const api = new QuotesController(pricing);
    const actor: Actor = { kind: 'user', id: 'sales-1', role: 'sales_lead', scopes: [], label: 'Sales' };
    const message = 'Chưa xác định thị trường của khách. Hãy chọn quốc gia nhận hàng.';
    await expect(api.create({ items: [] }, actor)).rejects.toMatchObject({ response: { code: 'MARKET_UNKNOWN', message } });
    await expect(api.create({ leadId, items: [] }, actor)).rejects.toMatchObject({ response: { code: 'MARKET_UNKNOWN', message } });
    expect(quotes.create).not.toHaveBeenCalled();
  });

  it('persists country and region zone overrides with reason and audit history', async () => {
    const settingsData: any[] = DEFAULT_SETTINGS.map((row: any) => ({ ...row }));
    const settings = {
      find: () => ({ lean: () => ({ exec: async () => settingsData.map((data) => ({ data })) }) }),
      updateOne: (_filter: any, update: any) => ({ exec: async () => { const value = update.$set.data; const index = settingsData.findIndex((row) => row.key === value.key); if (index < 0) settingsData.push(value); else settingsData[index] = value; } }),
    } as any;
    const history = { create: jest.fn(async () => undefined) } as any;
    const audit = { record: jest.fn(async () => undefined) } as any;
    const pricing = new PricingService(
      model(DEFAULT_PRICES), model(DEFAULT_SURCHARGES), model(DEFAULT_MARKET_GROUPS), model(DEFAULT_SHIPPING.rates), model([]),
      settings, history, {} as any, {} as any, {} as any, audit, {} as any,
    );
    const actor: Actor = { kind: 'user', id: 'admin-1', role: 'admin', scopes: ['pricing:write'], label: 'Admin' };
    const saved = await pricing.setShippingZone({ carrier: 'UPS VN', countryCode: 'US', zone: '7', reason: 'Điều chỉnh theo hãng' }, actor);
    expect(saved).toMatchObject({ carrier: 'UPS VN', countryCode: 'US', region: null, zone: '7' });
    expect(await pricing.shippingZones()).toEqual([saved]);
    const quote = await pricing.calculate({ country: 'US', chargeableWeightKg: 1, items: [{ table: 1, product: 'bulk', grade: 'Super Double', lengthInch: 20, quantity: 1, unit: 'kg', options: [] }] }, actor);
    expect(quote.shipping.find((rate: any) => rate.carrier === 'UPS VN')?.zone).toBe('7');
    expect(history.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ collection: 'shippingZones', reason: 'Điều chỉnh theo hãng', oldValue: expect.objectContaining({ zone: expect.any(String) }), newValue: saved }) }));
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'pricing.shippingZones.update' }));
    await expect(pricing.setShippingZone({ carrier: 'UPS VN', countryCode: 'US', zone: 'unknown', reason: 'valid reason' }, actor)).rejects.toThrow('Zone không có trong bảng cước');
    await expect(pricing.setShippingZone({ carrier: 'UPS VN', countryCode: 'ES', region: 'not-a-region', zone: '7', reason: 'valid reason' }, actor)).rejects.toThrow('Vùng nhận không hợp lệ');
    await expect(pricing.setShippingZone({ carrier: 'UPS VN', countryCode: 'US', zone: '7', reason: 'abc' }, actor)).rejects.toThrow('ít nhất 5 ký tự');
  });

  it('calculates seeded acceptance data through the controller and the same service used by web', async () => {
    const vouchers = [
      { code: 'AUTO', name: 'Auto', active: true, type: 'percent', valueBasisPoints: 1000, countries: ['US'], groups: [], minOrderCents: 0 },
      { code: 'OLD', name: 'Old', active: true, type: 'percent', valueBasisPoints: 5000, countries: ['US'], groups: [], endsAt: new Date('2000-01-01') },
      { code: 'OTHER', name: 'Other market', active: true, type: 'percent', valueBasisPoints: 5000, countries: ['AU'], groups: [] },
    ];
    const pricing = new PricingService(
      model(DEFAULT_PRICES), model(DEFAULT_SURCHARGES), model(DEFAULT_MARKET_GROUPS),
      model(DEFAULT_SHIPPING.rates), model(vouchers), model(DEFAULT_SETTINGS), model([]),
      model([]), model([]), {} as any, {} as any, {} as any,
    );
    const api = new QuotesController(pricing);
    const actor: Actor = { kind: 'user', id: 'sales-1', role: 'sales_lead', scopes: [], label: 'Sales' };
    const bulk = { country: 'US', items: [{ table: 1, product: 'bulk', grade: 'Super Double', lengthInch: 20, quantity: 1, unit: 'kg', options: ['bulk-weft'] }] };
    const apiResult = await api.calculate(bulk, actor);
    const webResult = await pricing.calculate(bulk, actor);
    expect(apiResult).toEqual(webResult);
    expect(apiResult.lines[0].lineTotal).toBe(761);
    expect(apiResult.lines[0].explanation).toContain('$70.00 (WEFT)');
    expect(apiResult.shipping.some((rate: any) => rate.carrier === 'UPS VN')).toBe(true);

    const shipping = await api.calculate({ ...bulk, chargeableWeightKg: 15 }, actor);
    expect(shipping.selectedCarrier).toBe('DHL VN');
    expect(shipping.shipping.find((rate: any) => rate.carrier === 'DHL VN')?.vnd).toBe(8253050);

    const acceptance = await api.calculate({
      country: 'US',
      items: [{ table: 1, product: 'bulk', grade: 'Super Double', lengthInch: 20, quantity: 1, unit: 'kg', options: [] }],
    }, actor);
    expect(acceptance.subtotal).toBe(691);

    const catalog = await pricing.catalog();
    expect(catalog.groups.find((x: any) => x.key === 'A')).toMatchObject({ priceTable: 1, role: 'market' });
    expect(catalog.groups.find((x: any) => x.key === 'B')).toMatchObject({ priceTable: 3, role: 'market' });
    const groupABulk = catalog.groups.find((x: any) => x.key === 'A').products.find((x: any) => x.table === 1 && x.product === 'bulk');
    expect(groupABulk.grades).toContain('Super Double');
    expect(groupABulk.grades).not.toContain('Double Drawn');
    const groupAWeft = catalog.groups.find((x: any) => x.key === 'A').products.find((x: any) => x.product === 'weft');
    expect(groupAWeft.grades).toContain('Luxury');
    expect(groupAWeft.grades).not.toContain('Double Drawn');
    expect(groupAWeft.options.some((x: any) => x.selectOneGroup === 'construction' || x.key === 'bulk-weft')).toBe(false);
    expect(groupAWeft.options.some((x: any) => x.key === 'bulk-wavy')).toBe(true);
    expect(groupAWeft.options.some((x: any) => x.key.startsWith('bulk-color-'))).toBe(true);
    expect(catalog.options.some((x: any) => x.key === 'luxury')).toBe(false);
    await expect(api.calculate({ country: 'US', items: [{ ...bulk.items[0], options: ['luxury'] }] }, actor)).rejects.toThrow('Luxury là hạng (grade), hãy chọn grade = Luxury');

    for (const voucherCode of ['UNKNOWN', 'OLD', 'OTHER']) {
      const invalidVoucher = await api.calculate({ ...bulk, voucherCode }, actor);
      expect(invalidVoucher.voucher.code).toBe('AUTO');
      expect(invalidVoucher.warnings).toContain('Mã voucher không hợp lệ hoặc không áp dụng cho đơn này');
      expect(invalidVoucher.shipping.filter((x: any) => x.available).every((x: any) => x.estimated === true)).toBe(true);
    }
    await expect(api.calculate({
      country: 'US',
      items: [{ table: 3, product: 'weft', grade: 'Super Double', lengthInch: 20, quantity: 1, unit: 'kg', options: ['bulk-tape'] }],
    }, actor)).rejects.toThrow('Weft nhóm A đã bao gồm phụ phí WEFT');
  });

  it('returns unavailable carrier rows, defaults to the cheapest available carrier, and rejects saving an unavailable carrier', async () => {
    const onlyFedex = DEFAULT_SHIPPING.rates.filter((rate: any) => rate.carrier === 'FedEx VN');
    const pricing = new PricingService(
      model(DEFAULT_PRICES), model(DEFAULT_SURCHARGES), model(DEFAULT_MARKET_GROUPS),
      model(onlyFedex), model([]), model(DEFAULT_SETTINGS), model([]),
      model([]), model([]), {} as any, {} as any, {} as any,
    );
    const request = { country: 'US', chargeableWeightKg: 3, items: [{ table: 1, product: 'bulk', grade: 'Super Double', lengthInch: 20, quantity: 1, unit: 'kg', options: [] }] };
    const result = await pricing.calculate(request);
    expect(result.selectedCarrier).toBe('FedEx VN');
    expect(result.shipping.find((rate: any) => rate.carrier === 'UPS VN')).toMatchObject({ available: false, estimated: false, warning: expect.any(String) });
    expect(result.shipping.find((rate: any) => rate.carrier === 'FedEx VN')).toMatchObject({ available: true, estimated: true, cheapest: true });
    await expect(pricing.calculate({ ...request, carrier: 'UPS VN' })).rejects.toThrow('Hãng vận chuyển này không có giá cho kiện hàng');
    const actor: Actor = { kind: 'user', id: 'sales-1', role: 'sales_lead', scopes: [], label: 'Sales' };
    await expect(pricing.saveQuote({ ...request, carrier: 'UPS VN' }, actor)).rejects.toThrow('Hãng vận chuyển này không có giá cho kiện hàng');
  });

  it('allows only admins to override the automatic price group, regardless of legacy settings', async () => {
    const settings = [...DEFAULT_SETTINGS, { key: 'allowSalesChangePriceGroup', value: true }];
    const pricing = new PricingService(
      model(DEFAULT_PRICES), model(DEFAULT_SURCHARGES), model(DEFAULT_MARKET_GROUPS),
      model(DEFAULT_SHIPPING.rates), model([]), model(settings), model([]),
      model([]), model([]), {} as any, {} as any, {} as any,
    );
    const api = new QuotesController(pricing);
    const request = {
      country: 'US',
      priceGroup: 'B',
      reason: 'Khách cần bảng giá nhóm B',
      items: [{ table: 1, product: 'bulk', grade: 'Super Double', lengthInch: 20, quantity: 1, unit: 'kg', options: [] }],
    };
    const admin: Actor = { kind: 'user', id: 'admin-1', role: 'admin', scopes: [], label: 'Admin' };
    const adminKey: Actor = { kind: 'bot', id: 'key-admin', role: 'admin', scopes: ['quotes:write'], label: 'Admin API key' };
    const sales: Actor = { kind: 'user', id: 'sales-1', role: 'sales_lead', scopes: [], label: 'Sales' };
    const salesKey: Actor = { kind: 'bot', id: 'key-sales', role: 'sales_lead', scopes: ['quotes:write'], label: 'Sales API key' };

    const result = await api.calculate(request, admin);
    expect(result.priceGroup).toBe('B');
    expect(result.priceGroupOverride).toEqual({ from: 'A', to: 'B', reason: request.reason, changedBy: 'admin-1', changedByRole: 'admin' });
    await expect(api.calculate({ ...request, reason: '  ab ' }, admin)).rejects.toThrow('Lý do đổi nhóm giá phải có ít nhất 5 ký tự');
    await expect(api.calculate(request, sales)).rejects.toThrow('Chỉ Admin được đổi nhóm giá');
    await expect(api.calculate(request, salesKey)).rejects.toThrow('Chỉ Admin được đổi nhóm giá');
    expect((await api.calculate(request, adminKey)).priceGroupOverride?.changedByRole).toBe('admin');

    const sameAsAutomatic = await api.calculate({ ...request, priceGroup: 'A', reason: undefined, items: [{ ...request.items[0], grade: 'Super Double' }] }, sales);
    expect(sameAsAutomatic.priceGroup).toBe('A');
    expect(sameAsAutomatic.priceGroupOverride).toBeNull();
    expect((await pricing.catalog() as any).allowSalesChangePriceGroup).toBeUndefined();
    expect((await pricing.readCollection('settings')).some((setting: any) => setting.key === 'allowSalesChangePriceGroup')).toBe(false);
  });

  it('validates quote ids and Chinese sub-regions and selects carrier-specific zones', async () => {
    const pricing = new PricingService(
      model(DEFAULT_PRICES), model(DEFAULT_SURCHARGES), model(DEFAULT_MARKET_GROUPS),
      model(DEFAULT_SHIPPING.rates), model([]), model(DEFAULT_SETTINGS), model([]),
      model([]), model([]), {} as any, {} as any, {} as any,
    );
    const api = new QuotesController(pricing);
    const actor: Actor = { kind: 'user', id: 'sales-1', role: 'sales_lead', scopes: [], label: 'Sales' };
    await expect(api.get('abc', actor)).rejects.toThrow('Mã báo giá không hợp lệ');
    await expect(api.createOrder('abc', actor)).rejects.toThrow('Mã báo giá không hợp lệ');
    await expect(api.create({ leadId: 'abc' }, actor)).rejects.toThrow('Mã khách không hợp lệ');
    await expect(api.list(actor, 'abc')).rejects.toThrow('Mã khách không hợp lệ');
    await expect(pricing.historyPage(undefined, 'NaN')).rejects.toThrow('Trang không hợp lệ');
    await expect(pricing.referenceFilePath('../bad.jpg')).rejects.toThrow('Không tìm thấy ảnh tham khảo');
    const request = { country: 'CN', chargeableWeightKg: 1, items: [{ table: 1, product: 'bulk', grade: 'Super Double', lengthInch: 20, quantity: 1, unit: 'kg', options: [] }] };
    const south = await api.calculate({ ...request, region: 'south' }, actor);
    expect(south.chinaRegion).toBe('south');
    expect(Object.fromEntries(south.shipping.map((x: any) => [x.carrier, x.zone]))).toMatchObject({ 'UPS VN': '10', 'FedEx VN': 'K', 'DHL VN': 'Vùng 2', 'DHL SIN': 'Zone 11' });
    const other = await api.calculate({ ...request, region: 'other' }, actor);
    expect(Object.fromEntries(other.shipping.map((x: any) => [x.carrier, x.zone]))).toMatchObject({ 'UPS VN': '3', 'FedEx VN': 'W', 'DHL VN': 'Vùng 5', 'DHL SIN': 'Zone 11' });
    const unknown = await api.calculate(request, actor);
    expect(unknown.chinaRegion).toBeNull();
    expect(unknown.warnings).toContain('Chưa chọn vùng Trung Quốc: dùng giá vùng cao hơn cho từng hãng');
    expect(unknown.shipping.every((x: any) => x.chinaRegion === 'higher-priced')).toBe(true);
    await expect(api.calculate({ ...request, region: 'north' }, actor)).rejects.toThrow('Vùng Trung Quốc không hợp lệ');
    await expect(api.calculate({ ...request, country: 'US', region: 'south' }, actor)).rejects.toThrow('Quốc gia này không có vùng nhận để chọn');
  });

  it('defaults duplicate zone countries to the main country and uses configured regions', async () => {
    const pricing = new PricingService(
      model(DEFAULT_PRICES), model(DEFAULT_SURCHARGES), model(DEFAULT_MARKET_GROUPS),
      model(DEFAULT_SHIPPING.rates), model([]), model(DEFAULT_SETTINGS), model([]),
      model([]), model([]), {} as any, {} as any, {} as any,
    );
    const actor: Actor = { kind: 'user', id: 'sales-1', role: 'sales_lead', scopes: [], label: 'Sales' };
    const item = [{ table: 1, product: 'bulk', grade: 'Super Double', lengthInch: 20, quantity: 1, unit: 'kg', options: [] }];
    const spain = await pricing.calculate({ country: 'ES', chargeableWeightKg: 3, items: item }, actor);
    expect(Object.fromEntries(spain.shipping.map((x: any) => [x.carrier, [x.zone, x.vnd]]))).toMatchObject({
      'UPS VN': ['6', 1936571], 'DHL VN': ['Vùng 8', 3338373], 'DHL SIN': ['EU 1', 1924940],
    });
    const canary = await pricing.calculate({ country: 'ES', region: 'canary-islands', chargeableWeightKg: 3, items: item }, actor);
    expect(Object.fromEntries(canary.shipping.map((x: any) => [x.carrier, x.zone]))).toMatchObject({ 'UPS VN': '18', 'DHL VN': 'Vùng 10', 'DHL SIN': 'Zone 7' });
    for (const country of ['IT', 'NO', 'PT']) {
      const result = await pricing.calculate({ country, chargeableWeightKg: 3, items: item }, actor);
      expect(result.shipping.find((x: any) => x.carrier === 'UPS VN')?.zone).toBe(SHIPPING_ZONE_DEFINITIONS[country].mainZones['UPS VN']);
    }
    const catalog = await pricing.catalog();
    expect(catalog.countries.find((x: any) => x.iso2 === 'ES').regions).toContainEqual({ key: 'canary-islands', label: 'Quần đảo Canary' });
    expect(DEFAULT_SHIPPING.duplicateZoneCountries.map((x: any) => x.iso2)).toEqual(expect.arrayContaining(['ES', 'IT', 'NO', 'PT', 'CN']));
    const repaired = normalizeDuplicateZoneCountries(DEFAULT_SHIPPING.rates);
    expect(repaired.rates.some((x: any) => x.carrier === 'DHL SIN' && x.zone === 'Zone 7' && x.countries.includes('ES'))).toBe(false);
    expect(repaired.rates.some((x: any) => x.carrier === 'DHL SIN' && x.zone === 'EU 1' && x.countries.includes('ES'))).toBe(true);
    expect(repaired.rates.filter((x: any) => x.carrier === 'UPS VN' && x.countries.includes('CN')).map((x: any) => x.zone)).toEqual(expect.arrayContaining(['3', '10']));
  });

  it('rejects unknown countries with known aliases and chooses higher CN rates carrier by carrier', async () => {
    const pricing = new PricingService(
      model(DEFAULT_PRICES), model(DEFAULT_SURCHARGES), model(DEFAULT_MARKET_GROUPS),
      model(DEFAULT_SHIPPING.rates), model([]), model(DEFAULT_SETTINGS), model([]),
      model([]), model([]), {} as any, {} as any, {} as any,
    );
    const request = { country: 'CN', chargeableWeightKg: 10, items: [{ table: 1, product: 'bulk', grade: 'Super Double', lengthInch: 20, quantity: 1, unit: 'kg', options: [] }] };
    const result = await pricing.calculate(request);
    for (const carrier of ['UPS VN', 'FedEx VN', 'DHL VN']) {
      const candidates = DEFAULT_SHIPPING.rates.filter((rate: any) => rate.carrier === carrier && rate.countries.includes('CN') && rate.weightKg === 10);
      const selected = result.shipping.find((rate: any) => rate.carrier === carrier);
      expect(selected?.vnd).toBe(Math.max(...candidates.map((rate: any) => rate.vnd)));
    }
    await expect(pricing.calculate({ ...request, country: 'ZZ' })).rejects.toThrow('Mã quốc gia không hợp lệ');
    await expect(pricing.calculate({ ...request, country: 'UK' })).rejects.toThrow('GB');
    const south = await pricing.calculate({ ...request, region: 'south' });
    const other = await pricing.calculate({ ...request, region: 'other' });
    expect(Object.fromEntries(south.shipping.map((x: any) => [x.carrier, x.zone]))).toMatchObject({ 'UPS VN': '10', 'FedEx VN': 'K', 'DHL VN': 'Vùng 2' });
    expect(Object.fromEntries(other.shipping.map((x: any) => [x.carrier, x.zone]))).toMatchObject({ 'UPS VN': '3', 'FedEx VN': 'W', 'DHL VN': 'Vùng 5' });
  });

  it('uses the higher CN region zone even when only the cheaper zone lists CN', async () => {
    const storedRates = DEFAULT_SHIPPING.rates.map((rate: any) => ({
      ...rate,
      countries: rate.carrier === 'UPS VN' && rate.zone === '3'
        ? rate.countries.filter((country: string) => country !== 'CN')
        : [...rate.countries],
    }));
    const pricing = new PricingService(
      model(DEFAULT_PRICES), model(DEFAULT_SURCHARGES), model(DEFAULT_MARKET_GROUPS),
      model(storedRates), model([]), model(DEFAULT_SETTINGS), model([]),
      model([]), model([]), {} as any, {} as any, {} as any,
    );

    const request = { country: 'CN', chargeableWeightKg: 15, items: [{ table: 1, product: 'bulk', grade: 'Super Double', lengthInch: 20, quantity: 1, unit: 'kg', options: [] }] };
    const defaultRegion = await pricing.calculate(request);
    const ups = defaultRegion.shipping.find((rate: any) => rate.carrier === 'UPS VN');
    expect(ups).toMatchObject({ zone: '3', vnd: 6324445, chinaRegion: 'higher-priced' });

    const otherRegion = await pricing.calculate({ ...request, region: 'other' });
    expect(otherRegion.shipping.find((rate: any) => rate.carrier === 'UPS VN')).toMatchObject({ zone: '3', vnd: 6324445, chinaRegion: 'other' });
  });

  it('rejects unknown voucher fields, deletes with audit history and declares calculate as HTTP 200', async () => {
    const deleted = { data: { code: 'OLD', name: 'Old', type: 'fixed', amountCents: 10 } };
    const vouchers: any = {
      findOneAndDelete: () => ({ lean: () => ({ exec: async () => deleted }) }),
    };
    const history: any = { create: jest.fn(async () => undefined) };
    const audit: any = { record: jest.fn(async () => undefined) };
    const pricing = new PricingService(
      model(DEFAULT_PRICES), model(DEFAULT_SURCHARGES), model(DEFAULT_MARKET_GROUPS),
      model(DEFAULT_SHIPPING.rates), vouchers, model(DEFAULT_SETTINGS), history,
      model([]), model([]), {} as any, audit, {} as any,
    );
    const actor: Actor = { kind: 'user', id: 'admin-1', role: 'admin', scopes: [], label: 'Admin' };
    await expect(pricing.replaceCollection('vouchers', [{ code: 'BAD', type: 'fixed', amountCents: 10, minimumCents: 1 }], actor)).rejects.toThrow('minimumCents');
    expect(await pricing.deleteVoucher('OLD', actor)).toEqual({ deleted: true, code: 'OLD' });
    expect(history.create).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(expect.objectContaining({ action: 'pricing.vouchers.delete' }));
    const missing = new PricingService(
      model(DEFAULT_PRICES), model(DEFAULT_SURCHARGES), model(DEFAULT_MARKET_GROUPS),
      model(DEFAULT_SHIPPING.rates), { findOneAndDelete: () => ({ lean: () => ({ exec: async () => null }) }) } as any,
      model(DEFAULT_SETTINGS), history, model([]), model([]), {} as any, audit, {} as any,
    );
    await expect(missing.deleteVoucher('MISSING', actor)).rejects.toThrow('Không tìm thấy voucher');
    expect(Reflect.getMetadata('__httpCode__', QuotesController.prototype.calculate)).toBe(200);
  });

  it('keeps startup non-fatal when an existing pricing collection rejects its declared index', async () => {
    const existing = (name: string) => ({
      collection: { collectionName: name },
      createIndexes: async () => { throw new Error('existing index differs'); },
      countDocuments: () => ({ exec: async () => 1 }),
      updateMany: () => ({ exec: async () => ({ modifiedCount: 0 }) }),
      updateOne: () => ({ exec: async () => ({ modifiedCount: 0 }) }),
      find: () => ({ lean: () => ({ exec: async () => [] }) }),
    }) as any;
    const pricing = new PricingService(
      existing('pricing_prices'), existing('pricing_surcharges'), existing('pricing_market_groups'),
      existing('pricing_shipping_rates'), existing('pricing_vouchers'), existing('pricing_settings'),
      existing('pricing_change_history'), existing('order_quotes'), existing('order_quote_counters'),
      {} as any, {} as any, {} as any,
    );
    const log = jest.spyOn(console, 'error').mockImplementation(() => undefined);
    await expect(pricing.onModuleInit()).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledTimes(10);
    log.mockRestore();
  });
});
