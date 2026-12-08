import { Body, Controller, Get, Param, Post, Put, Query } from '@nestjs/common';
import { CurrentActor } from '../auth/current-actor.decorator';
import { Roles, Scopes, ScopesAny } from '../auth/decorators';
import type { Actor } from '../auth/roles';
import { PricingService } from './pricing.service';

@Controller('api/pricing')
export class PricingController {
  constructor(private readonly pricing: PricingService) {}
  @Get('catalog')
  @Roles('admin', 'sales_lead', 'viewer')
  @ScopesAny('quotes:write', 'pricing:write')
  catalog() {
    return this.pricing.catalog();
  }
  @Get('reference')
  @Roles('admin', 'sales_lead', 'viewer')
  @ScopesAny('quotes:write', 'pricing:write')
  reference() {
    return this.pricing.reference();
  }
  @Get('prices') @Roles('admin') @Scopes('pricing:write') prices() {
    return this.pricing.readCollection('prices');
  }
  @Put('prices') @Roles('admin') @Scopes('pricing:write') setPrices(
    @Body() body: any,
    @CurrentActor() actor: Actor,
  ) {
    return this.pricing.replaceCollection('prices', body, actor);
  }
  @Get('surcharges') @Roles('admin') @Scopes('pricing:write') surcharges() {
    return this.pricing.readCollection('surcharges');
  }
  @Put('surcharges') @Roles('admin') @Scopes('pricing:write') setSurcharges(
    @Body() body: any,
    @CurrentActor() actor: Actor,
  ) {
    return this.pricing.replaceCollection('surcharges', body, actor);
  }
  @Get('market-groups') @Roles('admin') @Scopes('pricing:write') groups() {
    return this.pricing.readCollection('marketGroups');
  }
  @Put('market-groups') @Roles('admin') @Scopes('pricing:write') setGroups(
    @Body() body: any,
    @CurrentActor() actor: Actor,
  ) {
    return this.pricing.replaceCollection('marketGroups', body, actor);
  }
  @Get('shipping-rates') @Roles('admin') @Scopes('pricing:write') shipping() {
    return this.pricing.readCollection('shippingRates');
  }
  @Put('shipping-rates') @Roles('admin') @Scopes('pricing:write') setShipping(
    @Body() body: any,
    @CurrentActor() actor: Actor,
  ) {
    return this.pricing.replaceCollection('shippingRates', body, actor);
  }
  @Get('shipping-anomalies')
  @Roles('admin')
  @Scopes('pricing:write')
  shippingAnomalies() {
    return this.pricing.shippingAnomalies();
  }
  @Get('vouchers') @Roles('admin') @Scopes('pricing:write') vouchers() {
    return this.pricing.readCollection('vouchers');
  }
  @Put('vouchers') @Roles('admin') @Scopes('pricing:write') setVouchers(
    @Body() body: any,
    @CurrentActor() actor: Actor,
  ) {
    return this.pricing.replaceCollection('vouchers', body, actor);
  }
  @Get('settings') @Roles('admin') @Scopes('pricing:write') settings() {
    return this.pricing.readCollection('settings');
  }
  @Put('settings') @Roles('admin') @Scopes('pricing:write') setSettings(
    @Body() body: any,
    @CurrentActor() actor: Actor,
  ) {
    return this.pricing.replaceCollection('settings', body, actor);
  }
}

@Controller('api/quotes')
export class QuotesController {
  constructor(private readonly pricing: PricingService) {}
  @Post('calculate')
  @Roles('admin', 'sales_lead')
  @Scopes('quotes:write')
  calculate(@Body() body: any) {
    return this.pricing.calculate(body);
  }
  @Post() @Roles('admin', 'sales_lead') @Scopes('quotes:write') create(
    @Body() body: any,
    @CurrentActor() actor: Actor,
  ) {
    return this.pricing.saveQuote(body, actor);
  }
  @Get()
  @Roles('admin', 'sales_lead', 'viewer')
  @Scopes('quotes:write')
  list(@CurrentActor() actor: Actor, @Query('leadId') leadId?: string) {
    return this.pricing.listQuotes(actor, leadId);
  }
  @Get(':id')
  @Roles('admin', 'sales_lead', 'viewer')
  @Scopes('quotes:write')
  get(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.pricing.getQuote(id, actor);
  }
  @Post(':id/order')
  @Roles('admin', 'sales_lead')
  @Scopes('quotes:write', 'orders:write')
  createOrder(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.pricing.createOrderFromQuote(id, actor);
  }
}
