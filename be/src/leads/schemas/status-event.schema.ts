import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type StatusEventDocument = HydratedDocument<StatusEvent>;

@Schema({ collection: 'status_events' })
export class StatusEvent {
  @Prop({ required: true, index: true })
  leadId: string;

  @Prop()
  from?: string;

  @Prop({ required: true })
  to: string;

  @Prop({ required: true })
  at: Date;

  @Prop({ required: true })
  actorType: string;

  @Prop({ required: true })
  actorId: string;

  @Prop()
  actorLabel?: string;

  @Prop()
  lostReason?: string;

  @Prop()
  skipReason?: string;

  @Prop()
  skipReasonNote?: string;
}

export const StatusEventSchema = SchemaFactory.createForClass(StatusEvent);
StatusEventSchema.index({ leadId: 1, at: 1 });
StatusEventSchema.index({ to: 1, at: 1 });
