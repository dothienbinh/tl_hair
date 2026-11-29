import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import OpenAI from 'openai';
import { Lead } from '../leads/schemas/lead.schema';

@Injectable()
export class AiService {
  private readonly client?: OpenAI;

  constructor(private readonly config: ConfigService) {
    const apiKey = this.config.get<string>('OPENAI_API_KEY');
    if (apiKey) {
      this.client = new OpenAI({ apiKey });
    }
  }

  async qualifyLead(lead: Partial<Lead>) {
    if (!this.client) {
      return this.localLeadQualification(lead);
    }

    const response = await this.client.chat.completions.create({
      model: this.config.get<string>('OPENAI_MODEL', 'gpt-4.1-mini'),
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are a B2B sales assistant for a Vietnamese human hair factory. Return JSON only.',
        },
        {
          role: 'user',
          content: `Analyze this lead and return businessType, score 1-100, likelyMarket, outreachAngle, priceType.\n\nLead:\n${JSON.stringify(lead)}`,
        },
      ],
    });

    return JSON.parse(response.choices[0].message.content ?? '{}');
  }

  async generateOutreachMessage(lead: Partial<Lead>, channel = 'instagram') {
    if (!this.client) {
      return `Hi, I found ${lead.businessName ?? 'your salon'} and really like your hair work.\n\nWe are TL Hair Vietnam, a direct Vietnamese human hair factory supplying bulk hair, weft, tape-in, keratin, clip-in, closures and frontals.\n\nDo you currently buy hair extensions for your salon or clients?`;
    }

    const response = await this.client.chat.completions.create({
      model: this.config.get<string>('OPENAI_MODEL', 'gpt-4.1-mini'),
      messages: [
        {
          role: 'system',
          content:
            'Generate short professional B2B outreach messages for a Vietnamese human hair factory.',
        },
        {
          role: 'user',
          content: `Generate a friendly, non-spammy ${channel} message, max 80 words, mention Vietnamese human hair factory, ask a soft question.\n\nLead:\n${JSON.stringify(lead)}`,
        },
      ],
    });

    return response.choices[0].message.content?.trim();
  }

  async detectTrendVibe(sample: Record<string, unknown>) {
    if (!this.client) {
      return {
        detectedVibe: 'beauty',
        reason: 'Local fallback selected a broad beauty vibe.',
        recommendedProduct: 'weft',
        trendScore: 60,
      };
    }

    const response = await this.client.chat.completions.create({
      model: this.config.get<string>('OPENAI_MODEL', 'gpt-4.1-mini'),
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are a social media strategist for a Vietnamese human hair factory. Return JSON only.',
        },
        {
          role: 'user',
          content: `Detect content vibe. Return detectedVibe, reason, recommendedProduct, trendScore.\n\nTrend sample:\n${JSON.stringify(sample)}`,
        },
      ],
    });

    return JSON.parse(response.choices[0].message.content ?? '{}');
  }

  async generatePostCaption(product: string, vibe = 'beauty') {
    if (!this.client) {
      return {
        caption: `Premium ${product.replaceAll('_', ' ')} from TL Hair Vietnam. Direct factory supply for salons and hair businesses. Message us for catalog and wholesale price.`,
        hashtags: ['#vietnamesehair', '#hairvendor', '#hairextensions', '#tlhairvietnam'],
      };
    }

    const response = await this.client.chat.completions.create({
      model: this.config.get<string>('OPENAI_MODEL', 'gpt-4.1-mini'),
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'Create Instagram content for a Vietnamese human hair factory. Return JSON with caption and hashtags.',
        },
        {
          role: 'user',
          content: `Product: ${product}\nVibe: ${vibe}`,
        },
      ],
    });

    return JSON.parse(response.choices[0].message.content ?? '{}');
  }

  private localLeadQualification(lead: Partial<Lead>) {
    const text = `${lead.businessName ?? ''} ${lead.type ?? ''} ${lead.website ?? ''}`.toLowerCase();
    const salon = text.includes('salon');
    const supplier = text.includes('supplier') || text.includes('vendor');
    const hasPhone = Boolean(lead.phone?.trim());
    const hasWebsite = Boolean(lead.website?.trim());
    const score = hasPhone ? 100 : hasWebsite ? 90 : supplier ? 82 : salon ? 74 : 55;
    const market = ['us', 'uk', 'ca', 'canada', 'eu'].some((item) =>
      `${lead.country ?? ''}`.toLowerCase().includes(item),
    )
      ? 'US/UK/EU/Canada'
      : 'general';

    return {
      businessType: supplier ? 'hair extension supplier' : salon ? 'hair salon' : 'hair business',
      score,
      likelyMarket: market,
      outreachAngle: supplier ? 'factory wholesale supply' : 'salon extension sourcing',
      priceType: market === 'general' ? 'usd_per_100g' : 'usd_per_kg',
    };
  }
}
