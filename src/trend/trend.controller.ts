import { Body, Controller, Get, Post } from '@nestjs/common';
import { TrendService } from './trend.service';

@Controller('trend')
export class TrendController {
  constructor(private readonly trend: TrendService) {}

  @Post('collect')
  collect(@Body() body: { samples?: Record<string, unknown>[] }) {
    return this.trend.collect(body.samples);
  }

  @Post('detect-vibe')
  detectVibe(@Body() body: { sampleId: string }) {
    return this.trend.detectVibe(body.sampleId);
  }

  @Get('top')
  top() {
    return this.trend.top();
  }
}
