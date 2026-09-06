import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type PostItemDocument = HydratedDocument<PostItem>;

@Schema({ timestamps: true })
export class PostItem {
  @Prop({ required: true })
  product: string;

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
}

export const PostItemSchema = SchemaFactory.createForClass(PostItem);
