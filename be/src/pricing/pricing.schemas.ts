import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema } from 'mongoose';

// Dedicated, new collections. Index names are deliberately unique to this module.
@Schema({ collection: 'pricing_prices', timestamps: true })
export class PriceRow {
  @Prop({ type: MongooseSchema.Types.Mixed, required: true }) data: Record<
    string,
    unknown
  >;
}
export const PriceRowSchema = SchemaFactory.createForClass(PriceRow);
PriceRowSchema.index(
  { 'data.key': 1 },
  { unique: true, name: 'pricing_prices_key_v1' },
);

@Schema({ collection: 'pricing_surcharges', timestamps: true })
export class Surcharge {
  @Prop({ type: MongooseSchema.Types.Mixed, required: true }) data: Record<
    string,
    unknown
  >;
}
export const SurchargeSchema = SchemaFactory.createForClass(Surcharge);
SurchargeSchema.index(
  { 'data.key': 1 },
  { unique: true, name: 'pricing_surcharges_key_v1' },
);

@Schema({ collection: 'pricing_market_groups', timestamps: true })
export class MarketGroup {
  @Prop({ type: MongooseSchema.Types.Mixed, required: true }) data: Record<
    string,
    unknown
  >;
}
export const MarketGroupSchema = SchemaFactory.createForClass(MarketGroup);
MarketGroupSchema.index(
  { 'data.key': 1 },
  { unique: true, name: 'pricing_market_groups_key_v1' },
);

@Schema({ collection: 'pricing_shipping_rates', timestamps: true })
export class ShippingRate {
  @Prop({ type: MongooseSchema.Types.Mixed, required: true }) data: Record<
    string,
    unknown
  >;
}
export const ShippingRateSchema = SchemaFactory.createForClass(ShippingRate);
ShippingRateSchema.index(
  { 'data.carrier': 1, 'data.zone': 1, 'data.weightKg': 1 },
  { unique: true, name: 'pricing_shipping_rate_triplet_v1' },
);

@Schema({ collection: 'pricing_vouchers', timestamps: true })
export class Voucher {
  @Prop({ type: MongooseSchema.Types.Mixed, required: true }) data: Record<
    string,
    unknown
  >;
}
export const VoucherSchema = SchemaFactory.createForClass(Voucher);
VoucherSchema.index(
  { 'data.code': 1 },
  { unique: true, name: 'pricing_vouchers_code_v1' },
);

@Schema({ collection: 'pricing_settings', timestamps: true })
export class PricingSetting {
  @Prop({ type: MongooseSchema.Types.Mixed, required: true }) data: Record<
    string,
    unknown
  >;
}
export const PricingSettingSchema =
  SchemaFactory.createForClass(PricingSetting);
PricingSettingSchema.index(
  { 'data.key': 1 },
  { unique: true, name: 'pricing_settings_key_v1' },
);

@Schema({ collection: 'pricing_change_history', timestamps: true })
export class PriceChange {
  @Prop({ type: MongooseSchema.Types.Mixed, required: true }) data: Record<
    string,
    unknown
  >;
}
export const PriceChangeSchema = SchemaFactory.createForClass(PriceChange);
PriceChangeSchema.index(
  { createdAt: -1 },
  { name: 'pricing_change_history_created_v1' },
);

@Schema({ collection: 'order_quotes', timestamps: true })
export class Quote {
  @Prop({ required: true }) quoteNumber: string;
  @Prop({ required: true, index: true }) createdBy: string;
  @Prop() createdByLabel?: string;
  @Prop() leadId?: string;
  @Prop() orderId?: string;
  @Prop() orderState?: 'creating' | 'created';
  @Prop() orderCreatingAt?: Date;
  @Prop() orderCreateToken?: string;
  @Prop() sentAt?: Date;
  @Prop() sentBy?: string;
  @Prop({ required: true }) validUntil: Date;
  @Prop({ type: MongooseSchema.Types.Mixed, required: true }) snapshot: Record<
    string,
    unknown
  >;
}
export type QuoteDocument = HydratedDocument<Quote>;
export const QuoteSchema = SchemaFactory.createForClass(Quote);
QuoteSchema.index(
  { createdBy: 1, createdAt: -1 },
  { name: 'order_quotes_owner_created_v1' },
);
QuoteSchema.index(
  { leadId: 1, createdAt: -1 },
  { name: 'order_quotes_lead_created_v1' },
);
QuoteSchema.index(
  { quoteNumber: 1 },
  { unique: true, name: 'order_quotes_quote_number_v1' },
);

@Schema({ collection: 'order_quote_counters', timestamps: true })
export class QuoteCounter {
  @Prop({ required: true }) key: string;
  @Prop({ required: true, default: 0 }) value: number;
}
export const QuoteCounterSchema = SchemaFactory.createForClass(QuoteCounter);
QuoteCounterSchema.index(
  { key: 1 },
  { unique: true, name: 'order_quote_counters_key_v1' },
);
