import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type ReelRenderDocument = HydratedDocument<ReelRender>;

@Schema({ timestamps: true })
export class ReelRender {
  @Prop({ required: true })
  product: string;

  @Prop()
  vibe: string;

  @Prop()
  inputVideoUrl: string;

  @Prop()
  inputVideoPath: string;

  @Prop()
  musicTrackId: string;

  @Prop()
  outputVideoPath: string;

  @Prop()
  outputVideoUrl: string;

  @Prop()
  caption: string;

  @Prop({ type: [String], default: [] })
  hashtags: string[];

  @Prop({ default: 'draft' })
  status: string;

  @Prop()
  scheduledAt: Date;

  @Prop()
  postedAt: Date;

  @Prop()
  instagramPostId: string;

  @Prop()
  errorMessage: string;

  @Prop({ default: 0 })
  publishAttempts: number;
}

export const ReelRenderSchema = SchemaFactory.createForClass(ReelRender);
