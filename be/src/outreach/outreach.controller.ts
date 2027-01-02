import { Body, Controller, Get, Param, Patch, Post } from '@nestjs/common';
import { RequiresAutomation, Roles, Scopes } from '../auth/decorators';
import { CurrentActor } from '../auth/current-actor.decorator';
import type { Actor } from '../auth/roles';
import { OutreachService } from './outreach.service';
import { UpdateMessageDraftDto } from './dto/update-message-draft.dto';

@Controller('outreach')
@Roles('admin', 'sales_lead')
@Scopes('leads:read')
export class OutreachController {
  constructor(private readonly outreach: OutreachService) {}

  @Get('daily-send-count')
  getSentTodayCount() {
    return this.outreach.getSentTodayCount();
  }

  @Post('generate-daily-list')
  @Scopes()
  @RequiresAutomation()
  generateDailyList() {
    return this.outreach.generateDailyList();
  }

  @Post('generate-message/:leadId')
  @Scopes()
  @RequiresAutomation()
  generateMessage(@Param('leadId') leadId: string, @Body() body: { channel?: string }) {
    return this.outreach.generateMessage(leadId, body.channel ?? 'instagram');
  }

  @Patch(':id/message-draft')
  @Scopes()
  @RequiresAutomation()
  updateMessageDraft(@Param('id') id: string, @Body() body: UpdateMessageDraftDto) {
    return this.outreach.updateMessageDraft(id, body.messageDraft);
  }

  @Patch(':id/approve')
  @Scopes()
  @RequiresAutomation()
  approve(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.outreach.approve(id, actor);
  }

  @Patch(':id/mark-sent')
  @Scopes()
  @RequiresAutomation()
  markSent(@Param('id') id: string, @CurrentActor() actor: Actor) {
    return this.outreach.markSent(id, actor);
  }
}
