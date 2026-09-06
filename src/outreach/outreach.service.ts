import { Injectable } from '@nestjs/common';
import { LeadsService } from '../leads/leads.service';
import { SheetsService } from '../sheets/sheets.service';

@Injectable()
export class OutreachService {
  constructor(
    private readonly leads: LeadsService,
    private readonly sheets: SheetsService,
  ) {}

  async generateDailyList(limit = 50) {
    const leads = await this.leads.findForDailyOutreach(limit);
    const rows = leads.map((lead, index) => ({
      date: new Date().toISOString().slice(0, 10),
      business_name: lead.businessName,
      country: lead.country,
      channel: index % 5 === 4 ? 'follow_up' : index % 2 === 0 ? 'instagram' : 'whatsapp',
      message: lead.messageDraft,
      approved: lead.status === 'approved',
      sent: false,
      note: lead.note,
    }));

    await this.sheets.appendRows('daily_outreach', rows);
    return { total: rows.length, rows };
  }

  generateMessage(leadId: string, channel = 'instagram') {
    return this.leads.draftMessage(leadId, channel);
  }

  approve(id: string) {
    return this.leads.approveLead(id);
  }

  markSent(id: string) {
    return this.leads.markContacted(id);
  }
}
