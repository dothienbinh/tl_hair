import { ConflictException } from '@nestjs/common';
import { PricingService } from './pricing.service';

describe('quote order integrity', () => {
  it('allows only one order from concurrent requests for the same quote', async () => {
    const actor = { kind: 'user', id: 'sales-a', role: 'sales_lead', scopes: [], label: 'Sales A' } as const;
    const quoteId = '507f1f77bcf86cd799439011';
    const quote: any = {
      _id: quoteId, createdBy: actor.id, leadId: 'lead-1', quoteNumber: 'BG-20261217-0001',
      snapshot: { result: { goodsAfterDiscount: 100, selectedCarrier: 'Carrier', shipping: [{ carrier: 'Carrier', usd: 5, vnd: 100 }] } },
    };
    let reserved = false;
    const service = Object.create(PricingService.prototype) as any;
    service.quotes = {
      findById: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(quote) })),
      findOneAndUpdate: jest.fn(() => ({ exec: jest.fn().mockImplementation(async () => {
        if (reserved) return null;
        reserved = true;
        return quote;
      }) })),
      updateOne: jest.fn(() => ({ exec: jest.fn().mockResolvedValue(undefined) })),
    };
    service.leadsService = { addCommercial: jest.fn().mockResolvedValue({ _id: 'order-1' }) };
    service.audit = { record: jest.fn().mockResolvedValue(undefined) };

    const results = await Promise.allSettled([
      service.createOrderFromQuote(quoteId, actor),
      service.createOrderFromQuote(quoteId, actor),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected') as PromiseRejectedResult;
    expect(rejected.reason).toBeInstanceOf(ConflictException);
    expect(rejected.reason.response.message).toBe('Báo giá này đã được tạo đơn');
    expect(service.leadsService.addCommercial).toHaveBeenCalledTimes(1);
    expect(service.quotes.updateOne).toHaveBeenCalledWith({ _id: quoteId, orderState: 'creating' }, { $set: { orderId: 'order-1', orderState: 'created' } });
  });
});
