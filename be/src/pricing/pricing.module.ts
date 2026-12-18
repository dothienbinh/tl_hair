import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuditModule } from '../audit/audit.module';
import { AuthModule } from '../auth/auth.module';
import { LeadsModule } from '../leads/leads.module';
import { ApiKey, ApiKeySchema } from '../auth/schemas/api-key.schema';
import { Lead, LeadSchema } from '../leads/schemas/lead.schema';
import { PricingController, QuotesController } from './pricing.controller';
import { PricingService } from './pricing.service';
import {
  MarketGroup,
  MarketGroupSchema,
  PriceChange,
  PriceChangeSchema,
  PriceRow,
  PriceRowSchema,
  PricingSetting,
  PricingSettingSchema,
  Quote,
  QuoteSchema,
  QuoteCounter,
  QuoteCounterSchema,
  ShippingRate,
  ShippingRateSchema,
  Surcharge,
  SurchargeSchema,
  Voucher,
  VoucherSchema,
} from './pricing.schemas';

@Module({
  imports: [
    AuthModule,
    AuditModule,
    LeadsModule,
    MongooseModule.forFeature([
      { name: PriceRow.name, schema: PriceRowSchema },
      { name: Surcharge.name, schema: SurchargeSchema },
      { name: MarketGroup.name, schema: MarketGroupSchema },
      { name: ShippingRate.name, schema: ShippingRateSchema },
      { name: Voucher.name, schema: VoucherSchema },
      { name: PricingSetting.name, schema: PricingSettingSchema },
      { name: PriceChange.name, schema: PriceChangeSchema },
      { name: Quote.name, schema: QuoteSchema },
      { name: QuoteCounter.name, schema: QuoteCounterSchema },
      { name: Lead.name, schema: LeadSchema },
      { name: ApiKey.name, schema: ApiKeySchema },
    ]),
  ],
  controllers: [PricingController, QuotesController],
  providers: [PricingService],
  exports: [PricingService],
})
export class PricingModule {}
