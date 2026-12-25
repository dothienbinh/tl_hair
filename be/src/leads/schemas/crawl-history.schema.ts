import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type CrawlHistoryDocument = HydratedDocument<CrawlHistory>;

@Schema({ timestamps: true })
export class CrawlHistory {
  @Prop({ default: 'apify_google_maps', index: true })
  source: string;

  @Prop({ type: [String], default: [] })
  searchStringsArray: string[];

  @Prop()
  maxCrawledPlacesPerSearch: number;

  @Prop({ default: 'running', index: true })
  status: 'running' | 'completed' | 'failed';

  @Prop({ required: true, index: true })
  startedAt: Date;

  @Prop()
  completedAt: Date;

  @Prop({ default: 0 })
  totalFound: number;

  @Prop({ default: 0 })
  newLeads: number;

  @Prop({ default: 0 })
  existingLeads: number;

  @Prop({ default: 0 })
  skippedLeads: number;

  @Prop()
  errorMessage: string;
}

export const CrawlHistorySchema = SchemaFactory.createForClass(CrawlHistory);
CrawlHistorySchema.index({ startedAt: -1, _id: 1 });
