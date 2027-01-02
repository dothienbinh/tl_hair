import { BadRequestException, Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { mkdir } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import type { Response } from 'express';
import { CurrentActor } from '../auth/current-actor.decorator';
import { Roles, Scopes, ScopesAny } from '../auth/decorators';
import type { Actor } from '../auth/roles';
import { PricingService } from './pricing.service';

@Controller('api/pricing')
export class PricingController {
  constructor(private readonly pricing: PricingService) {}
  @Get('catalog')
  @Roles('admin', 'sales_lead', 'viewer')
  @ScopesAny('quotes:read', 'quotes:write', 'pricing:write')
  catalog() {
    return this.pricing.catalog();
  }
  @Get('reference')
  @Roles('admin', 'sales_lead', 'viewer')
  @ScopesAny('quotes:read', 'quotes:write', 'pricing:write')
  reference() {
    return this.pricing.reference();
  }
  @Post('reference')
  @Roles('admin')
  @Scopes('pricing:write')
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({
      destination: async (_request, _file, callback) => {
        try {
          const folder = resolve(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads', 'pricing-reference');
          await mkdir(folder, { recursive: true });
          callback(null, folder);
        } catch (error) { callback(error as Error, ''); }
      },
      filename: (_request, file, callback) => callback(null, `${randomUUID()}${extname(file.originalname).toLowerCase()}`),
    }),
    limits: { fileSize: 15 * 1024 * 1024 },
    fileFilter: (_request, file, callback) => {
      const valid = (file.mimetype === 'image/jpeg' && ['.jpg', '.jpeg'].includes(extname(file.originalname).toLowerCase()))
        || (file.mimetype === 'image/png' && extname(file.originalname).toLowerCase() === '.png')
        || (file.mimetype === 'image/webp' && extname(file.originalname).toLowerCase() === '.webp');
      if (!valid) return callback(new BadRequestException('Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.'), false);
      callback(null, true);
    },
  }))
  uploadReference(@UploadedFile() file: { filename: string; mimetype: string; size: number }, @Body('title') title: string, @CurrentActor() actor: Actor) {
    if (!file) throw new BadRequestException('Vui lòng chọn ảnh bảng giá.');
    return this.pricing.saveReference({ filename: file.filename, mimeType: file.mimetype, size: file.size, title: String(title ?? '').trim() || file.filename }, actor);
  }
  @Get('reference-files/:filename')
  @Roles('admin', 'sales_lead', 'viewer')
  @ScopesAny('quotes:read', 'quotes:write', 'pricing:write')
  async referenceFile(@Param('filename') filename: string, @Res() response: Response) {
    const file = await this.pricing.referenceFilePath(filename);
    response.setHeader('Cache-Control', 'private, max-age=300');
    response.sendFile(file);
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
  @Get('shipping-zones') @Roles('admin') @Scopes('pricing:write') shippingZones() {
    return this.pricing.shippingZones();
  }
  @Put('shipping-zones') @Roles('admin') @Scopes('pricing:write') setShippingZone(
    @Body() body: any,
    @CurrentActor() actor: Actor,
  ) {
    return this.pricing.setShippingZone(body, actor);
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
  @Get('history')
  @Roles('admin')
  @Scopes('pricing:write')
  history(@Query('collection') collection?: string, @Query('page') page?: string, @Query('limit') limit?: string) {
    return this.pricing.historyPage(collection, page, limit);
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
  @Delete('vouchers/:code') @Roles('admin') @Scopes('pricing:write') deleteVoucher(
    @Param('code') code: string,
    @CurrentActor() actor: Actor,
  ) {
    return this.pricing.deleteVoucher(code, actor);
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
  @HttpCode(200)
  @Roles('admin', 'sales_lead')
  @Scopes('quotes:write')
  calculate(@Body() body: any, @CurrentActor() actor: Actor) {
    return this.pricing.calculate(body, actor);
  }
  @Post() @Roles('admin', 'sales_lead') @Scopes('quotes:write') create(
    @Body() body: any,
    @CurrentActor() actor: Actor,
  ) {
    return this.pricing.saveQuote(body, actor);
  }
  @Get()
  @Roles('admin', 'sales_lead', 'viewer')
  @ScopesAny('quotes:read', 'quotes:write')
  list(@CurrentActor() actor: Actor, @Query('leadId') leadId?: string) {
    return this.pricing.listQuotes(actor, leadId);
  }
  @Get(':id')
  @Roles('admin', 'sales_lead', 'viewer')
  @ScopesAny('quotes:read', 'quotes:write')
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
