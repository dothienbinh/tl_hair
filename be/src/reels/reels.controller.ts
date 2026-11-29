import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import type { ContentPeriodQuery } from '../common/date-range';
import { ReelsService } from './reels.service';

@Controller('reels')
export class ReelsController {
  constructor(private readonly reels: ReelsService) {}

  @Post('generate-daily')
  generateDaily(@Body() body: { product?: string; vibe?: string; inputVideoPath?: string; inputVideoUrl?: string; scheduledAt?: string }) {
    return this.reels.generateDaily(body);
  }

  @Post('render/:id')
  render(@Param('id') id: string) {
    return this.reels.render(id);
  }

  @Patch(':id/approve')
  approve(@Param('id') id: string) {
    return this.reels.approve(id);
  }

  @Patch(':id/retry')
  retry(@Param('id') id: string) {
    return this.reels.retry(id);
  }

  @Delete(':id')
  deleteDraft(@Param('id') id: string) {
    return this.reels.deleteDraft(id);
  }

  @Post('publish-approved')
  publishApproved() {
    return this.reels.publishApproved();
  }

  @Get('today')
  today() {
    return this.reels.today();
  }

  @Get()
  listForPeriod(@Query() query: ContentPeriodQuery) {
    return this.reels.listForPeriod(query);
  }
}
