import { Body, Controller, Get, Post } from '@nestjs/common';
import { RequiresAutomation, Roles, Scopes } from '../auth/decorators';
import { TrendService } from './trend.service';

@Controller('trend')
@Roles('admin')
@Scopes()
export class TrendController {
  constructor(private readonly trend: TrendService) {}

  @Post('collect')
  @RequiresAutomation()
  collect(@Body() body: { samples?: Record<string, unknown>[] }) {
    return this.trend.collect(body.samples);
  }

  @Post('detect-vibe')
  @RequiresAutomation()
  detectVibe(@Body() body: { sampleId: string }) {
    return this.trend.detectVibe(body.sampleId);
  }

  @Get('top')
  top() {
    return this.trend.top();
  }
}
