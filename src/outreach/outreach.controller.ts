import { Body, Controller, Param, Patch, Post } from '@nestjs/common';
import { OutreachService } from './outreach.service';

@Controller('outreach')
export class OutreachController {
  constructor(private readonly outreach: OutreachService) {}

  @Post('generate-daily-list')
  generateDailyList(@Body() body: { limit?: number }) {
    return this.outreach.generateDailyList(body.limit ?? 50);
  }

  @Post('generate-message/:leadId')
  generateMessage(@Param('leadId') leadId: string, @Body() body: { channel?: string }) {
    return this.outreach.generateMessage(leadId, body.channel ?? 'instagram');
  }

  @Patch(':id/approve')
  approve(@Param('id') id: string) {
    return this.outreach.approve(id);
  }

  @Patch(':id/mark-sent')
  markSent(@Param('id') id: string) {
    return this.outreach.markSent(id);
  }
}
