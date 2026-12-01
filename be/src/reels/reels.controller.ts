import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { RequiresAutomation, Roles, Scopes } from '../auth/decorators';
import type { ContentPeriodQuery } from '../common/date-range';
import { ReelsService } from './reels.service';

@Controller('reels')
@Roles('admin', 'sales_lead', 'viewer')
@Scopes('media:read')
export class ReelsController {
  constructor(private readonly reels: ReelsService) {}

  @Post('generate-daily')
  @Roles('admin')
  @Scopes()
  @RequiresAutomation()
  generateDaily(@Body() body: { product?: string; vibe?: string; inputVideoPath?: string; inputVideoUrl?: string; scheduledAt?: string }) {
    return this.reels.generateDaily(body);
  }

  @Post('render/:id')
  @Roles('admin')
  @Scopes()
  @RequiresAutomation()
  render(@Param('id') id: string) {
    return this.reels.render(id);
  }

  @Patch(':id/approve')
  @Roles('admin')
  @Scopes()
  @RequiresAutomation()
  approve(@Param('id') id: string) {
    return this.reels.approve(id);
  }

  @Patch(':id/retry')
  @Roles('admin')
  @Scopes()
  @RequiresAutomation()
  retry(@Param('id') id: string) {
    return this.reels.retry(id);
  }

  @Delete(':id')
  @Roles('admin')
  @Scopes()
  @RequiresAutomation()
  deleteDraft(@Param('id') id: string) {
    return this.reels.deleteDraft(id);
  }

  @Post('publish-approved')
  @Roles('admin')
  @Scopes()
  @RequiresAutomation()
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
