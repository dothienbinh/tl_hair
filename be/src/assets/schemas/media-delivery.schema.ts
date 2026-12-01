import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type MediaDeliveryDocument = HydratedDocument<MediaDelivery>;

@Schema({ timestamps: true, collection: 'media_deliveries' })
export class MediaDelivery {
  @Prop({ required: true })
  folder: string;

  @Prop({ required: true })
  filename: string;

  @Prop({ required: true, index: true })
  leadId: string;

  @Prop({ required: true })
  channel: string;

  @Prop({ required: true })
  sentAt: Date;

  @Prop()
  actorType?: string;

  @Prop()
  actorId?: string;
}

export const MediaDeliverySchema = SchemaFactory.createForClass(MediaDelivery);
MediaDeliverySchema.index(
  { folder: 1, filename: 1, leadId: 1 },
  { unique: true, name: 'uniq_media_delivery' },
);
