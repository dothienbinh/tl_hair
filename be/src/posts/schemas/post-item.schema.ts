import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PostItemDocument = HydratedDocument<PostItem>;

@Schema({ timestamps: true })
export class PostItem {
  @Prop({ required: true })
  product: string;

  @Prop()
  caption: string;

  @Prop()
  imageUrl: string;

  @Prop()
  videoUrl: string;

  @Prop({ default: 'image' })
  mediaType: string;

  @Prop({ default: false })
  createdByAutomation: boolean;

  @Prop({ unique: true, sparse: true })
  automationAssetUrl: string;

  @Prop()
  vibe: string;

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

export const PostItemSchema = SchemaFactory.createForClass(PostItem);
