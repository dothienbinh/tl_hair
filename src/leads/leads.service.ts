import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AiService } from '../ai/ai.service';
import { ApifyService } from '../apify/apify.service';
import { CreateLeadDto } from './dto/create-lead.dto';
import { Lead } from './schemas/lead.schema';

@Injectable()
export class LeadsService {
  constructor(
    @InjectModel(Lead.name) private readonly leadModel: Model<Lead>,
    private readonly ai: AiService,
    private readonly apify: ApifyService,
  ) {}

  async importLeads(leads: CreateLeadDto[]) {
    const results = [];

    for (const lead of leads) {
      const existing = await this.findDuplicate(lead);
      if (existing) {
        results.push({ status: 'duplicate', lead: existing });
        continue;
      }

      const created = await this.leadModel.create({
        ...lead,
        source: lead.source ?? 'manual',
      });
      results.push({ status: 'created', lead: created });
    }

    return { imported: results.filter((item) => item.status === 'created').length, results };
  }

  async crawlFromApify(input: { searchStringsArray?: string[]; maxCrawledPlacesPerSearch?: number }) {
    const items = await this.apify.crawlGoogleMaps(input);
    const leads = items.map((item) => ({
      businessName: item.title ?? item.name ?? item.businessName ?? 'Unknown business',
      country: item.country,
      city: item.city,
      type: item.categoryName,
      instagramUrl: item.instagramUrl,
      whatsapp: item.phone,
      website: item.website,
      source: 'apify_google_maps',
    }));

    return this.importLeads(leads);
  }

  async scoreNewLeads(limit = 50) {
    const leads = await this.leadModel.find({ status: 'new' }).limit(limit).exec();
    const scored = [];

    for (const lead of leads) {
      const qualification = await this.ai.qualifyLead(lead.toObject());
      lead.type = qualification.businessType ?? lead.type;
      lead.score = Number(qualification.score ?? lead.score ?? 0);
      lead.priceType = qualification.priceType ?? lead.priceType;
      lead.outreachAngle = qualification.outreachAngle ?? lead.outreachAngle;
      lead.status = 'qualified';
      lead.note = qualification.reason ?? lead.note;
      await lead.save();
      scored.push(lead);
    }

    return { scored: scored.length, leads: scored };
  }

  async draftMessage(leadId: string, channel = 'instagram') {
    const lead = await this.leadModel.findById(leadId).exec();
    const message = await this.ai.generateOutreachMessage(lead.toObject(), channel);
    lead.messageDraft = message;
    lead.status = 'drafted';
    await lead.save();
    return lead;
  }

  async findAll(filter: { status?: string; limit?: number }) {
    const query = filter.status ? { status: filter.status } : {};
    return this.leadModel.find(query).sort({ createdAt: -1 }).limit(filter.limit ?? 100).exec();
  }

  async findForDailyOutreach(limit = 50) {
    return this.leadModel
      .find({ status: { $in: ['qualified', 'drafted', 'approved'] } })
      .sort({ score: -1, createdAt: 1 })
      .limit(limit)
      .exec();
  }

  async approveLead(id: string) {
    return this.leadModel.findByIdAndUpdate(id, { status: 'approved' }, { new: true }).exec();
  }

  async markContacted(id: string) {
    return this.leadModel
      .findByIdAndUpdate(id, { status: 'contacted', lastContactedAt: new Date() }, { new: true })
      .exec();
  }

  private findDuplicate(lead: CreateLeadDto) {
    const conditions = [lead.website, lead.instagramUrl, lead.whatsapp]
      .filter(Boolean)
      .map((value) => ({
        $or: [{ website: value }, { instagramUrl: value }, { whatsapp: value }],
      }));

    if (!conditions.length) {
      return null;
    }

    return this.leadModel.findOne({ $or: conditions }).exec();
  }
}
