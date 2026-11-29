import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ timestamps: true })
export class CrawlSettings {
  @Prop({ default: 'apify', unique: true })
  key: string;

  @Prop({ type: [String], default: [] })
  searchStringsArray: string[];
}

export const CrawlSettingsSchema = SchemaFactory.createForClass(CrawlSettings);
