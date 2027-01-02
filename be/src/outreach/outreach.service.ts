import { Injectable } from '@nestjs/common';
import { LeadsService } from '../leads/leads.service';
import type { Actor } from '../auth/roles';

@Injectable()
export class OutreachService {
  constructor(
    private readonly leads: LeadsService,
  ) {}

  async generateDailyList() {
    const leads = await this.leads.findForDailyOutreach();
    const rows = leads.map((lead, index) => ({
      date: new Date().toISOString().slice(0, 10),
      business_name: lead.businessName,
      country: lead.country,
      channel: index % 2 === 0 ? 'instagram' : 'whatsapp',
      message: lead.messageDraft,
      approved: lead.status === 'approved',
      sent: false,
      note: lead.note,
    }));

    return { total: rows.length, rows };
  }

  async getSentTodayCount() {
    return { sentToday: await this.leads.getSentTodayCount(), dailyLimit: 50 };
  }

  generateMessage(leadId: string, channel = 'instagram') {
    return this.leads.draftMessage(leadId, channel);
  }

  updateMessageDraft(id: string, messageDraft: string) {
    return this.leads.updateMessageDraft(id, messageDraft);
  }

  approve(id: string, actor: Actor) {
    return this.leads.approveLead(id, actor);
  }

  markSent(id: string, actor: Actor) {
    return this.leads.markContacted(id, actor);
  }
}
