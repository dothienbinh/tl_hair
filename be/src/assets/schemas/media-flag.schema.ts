import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type MediaFlagDocument = HydratedDocument<MediaFlag>;

@Schema({ timestamps: true })
export class MediaFlag {
  @Prop({ required: true })
  folder: string;

  @Prop({ required: true })
  filename: string;

  @Prop({ default: false })
  posted: boolean;

  @Prop({ default: false })
  allowRepost: boolean;

  @Prop()
  postedAt?: Date;

  @Prop()
  postUrl?: string;

  @Prop()
  channel?: string;

  @Prop()
  actorType?: string;

  @Prop()
  actorId?: string;
}

export const MediaFlagSchema = SchemaFactory.createForClass(MediaFlag);
MediaFlagSchema.index({ folder: 1, filename: 1 }, { unique: true, name: 'uniq_media_flag' });
