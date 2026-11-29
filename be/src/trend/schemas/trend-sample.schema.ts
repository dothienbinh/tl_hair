import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type TrendSampleDocument = HydratedDocument<TrendSample>;

@Schema({ timestamps: true })
export class TrendSample {
  @Prop({ required: true })
  sourceUrl: string;

  @Prop()
  platform: string;

  @Prop({ type: [String], default: [] })
  hashtags: string[];

  @Prop()
  caption: string;

  @Prop()
  productTopic: string;

  @Prop()
  detectedVibe: string;

  @Prop({ default: 0 })
  likes: number;

  @Prop({ default: 0 })
  comments: number;

  @Prop({ default: 0 })
  views: number;

  @Prop({ default: 0 })
  trendScore: number;
}

export const TrendSampleSchema = SchemaFactory.createForClass(TrendSample);
