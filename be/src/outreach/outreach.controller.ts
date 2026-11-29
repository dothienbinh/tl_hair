import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { OutreachService } from './outreach.service';
import { UpdateMessageDraftDto } from './dto/update-message-draft.dto';

@Controller('outreach')
export class OutreachController {
  constructor(private readonly outreach: OutreachService) {}

  @Get('daily-send-count')
  getSentTodayCount() {
    return this.outreach.getSentTodayCount();
  }

  @Post('generate-daily-list')
  generateDailyList() {
    return this.outreach.generateDailyList();
  }

  @Post('generate-message/:leadId')
  generateMessage(@Param('leadId') leadId: string, @Body() body: { channel?: string }) {
    return this.outreach.generateMessage(leadId, body.channel ?? 'instagram');
  }

  @Patch(':id/message-draft')
  updateMessageDraft(@Param('id') id: string, @Body() body: UpdateMessageDraftDto) {
    return this.outreach.updateMessageDraft(id, body.messageDraft);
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
