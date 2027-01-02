import { ConflictException } from '@nestjs/common';
import { PricingService } from './pricing.service';

const actor = { kind: 'user', id: 'sales-a', role: 'sales_lead', scopes: [], label: 'Sales A' } as const;
const quoteId = '507f1f77bcf86cd799439011';
const quoteBase = () => ({
  _id: quoteId, createdBy: actor.id, leadId: 'lead-1', quoteNumber: 'BG-20261217-0001',
  snapshot: { request: { items: [{ productName: 'Weft', grade: 'Double Drawn', lengthInch: 20, quantity: 2, unit: 'kg', unitPrice: 60 }] }, result: { goodsTotal: 120, goodsAfterDiscount: 100, selectedCarrier: 'Carrier', shipping: [{ carrier: 'Carrier', usd: 5, vnd: 100 }] } },
});

function setup(initialQuote: any = quoteBase(), initialOrder: any = null) {
  let quote = initialQuote;
  let order = initialOrder;
  const service = Object.create(PricingService.prototype) as any;
  service.quotes = {
    findById: jest.fn(() => ({ exec: jest.fn().mockImplementation(async () => quote) })),
    findOneAndUpdate: jest.fn((_filter, update) => ({ exec: jest.fn().mockImplementation(async () => {
      if (quote.orderState === 'creating' && (!quote.orderCreatingAt || quote.orderCreatingAt.getTime() >= Date.now() - 30 * 60 * 1000)) return null;
      quote = { ...quote, ...update.$set };
      return quote;
    }) })),
    updateOne: jest.fn((filter, update) => ({ exec: jest.fn().mockImplementation(async () => {
      if (quote.orderCreateToken !== filter.orderCreateToken) return;
      quote = { ...quote, ...(update.$set ?? {}) };
      for (const key of Object.keys(update.$unset ?? {})) delete quote[key];
    }) })),
  };
  service.leadsService = {
    findLegacyQuoteOrder: jest.fn().mockImplementation(async () => order && !order.cancelled && order.status !== 'cancelled' ? order : null),
    addCommercial: jest.fn().mockImplementation(async (_leadId, _kind, payload) => {
      order = { _id: `order-${Date.now()}`, ...payload, cancelled: false, status: 'created' };
      return order;
    }),
  };
  service.audit = { record: jest.fn().mockResolvedValue(undefined) };
  return { service, getQuote: () => quote, getOrder: () => order };
}

describe('quote order integrity', () => {
  it('relinks a quote from its cancelled linked order to a newly created order', async () => {
    const oldOrder = { _id: 'cancelled-order', cancelled: true, status: 'cancelled' };
    const { service, getQuote } = setup({ ...quoteBase(), orderId: oldOrder._id, orderState: 'created' }, oldOrder);
    const result = await service.createOrderFromQuote(quoteId, actor);
    expect(result.status).toBe('created');
    expect(service.leadsService.addCommercial).toHaveBeenCalledTimes(1);
    expect(getQuote()).toEqual(expect.objectContaining({ orderId: result._id, orderState: 'created' }));
    expect(getQuote().orderId).not.toBe(oldOrder._id);
  });

  it('returns conflict when a non-cancelled linked order exists', async () => {
    const activeOrder = { _id: 'active-order', cancelled: false, status: 'created' };
    const { service } = setup({ ...quoteBase(), orderId: activeOrder._id, orderState: 'created' }, activeOrder);
    await expect(service.createOrderFromQuote(quoteId, actor)).rejects.toMatchObject({
      response: { message: 'Báo giá này đã được tạo đơn' },
    });
    expect(service.leadsService.addCommercial).not.toHaveBeenCalled();
  });

  it('allows a quote whose legacy matching orders are all cancelled', async () => {
    const { service } = setup(quoteBase(), { _id: 'legacy-cancelled', cancelled: true, status: 'cancelled' });
    await expect(service.createOrderFromQuote(quoteId, actor)).resolves.toEqual(expect.objectContaining({ status: 'created' }));
    expect(service.leadsService.addCommercial).toHaveBeenCalledTimes(1);
  });

  it('allows only one request to create an order after cancellation', async () => {
    const oldOrder = { _id: 'cancelled-order', cancelled: true, status: 'cancelled' };
    const { service, getQuote } = setup({ ...quoteBase(), orderId: oldOrder._id, orderState: 'created' }, oldOrder);
    const results = await Promise.allSettled([
      service.createOrderFromQuote(quoteId, actor),
      service.createOrderFromQuote(quoteId, actor),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(ConflictException);
    expect(rejected.reason.response.message).toBe('Báo giá này đã được tạo đơn');
    expect(service.leadsService.addCommercial).toHaveBeenCalledTimes(1);
    expect(getQuote().orderState).toBe('created');
    expect(getQuote().orderId).not.toBe(oldOrder._id);
  });

  it('recovers an old creating marker after its lease expires', async () => {
    const { service } = setup({ ...quoteBase(), orderState: 'creating', orderCreatingAt: new Date(Date.now() - 31 * 60 * 1000) });
    await expect(service.createOrderFromQuote(quoteId, actor)).resolves.toEqual(expect.objectContaining({ status: 'created' }));
  });
});
