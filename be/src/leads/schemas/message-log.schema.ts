import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type MessageLogDocument = HydratedDocument<MessageLog>;

@Schema({ timestamps: true })
export class MessageLog {
  @Prop({ required: true, index: true })
  leadId: string;

  @Prop({ required: true, enum: ['sent', 'reply', 'outbound', 'inbound', 'note'] })
  direction: 'sent' | 'reply' | 'outbound' | 'inbound' | 'note';

  @Prop({ required: true })
  channel: string;

  @Prop()
  body?: string;

  @Prop()
  summary?: string;

  @Prop()
  templateId?: string;

  @Prop({ default: false })
  firstContact?: boolean;

  @Prop({ type: [{ folder: String, filename: String }], default: undefined })
  media?: { folder: string; filename: string }[];

  @Prop({ required: true })
  occurredAt: Date;

  @Prop({ required: true, default: Date.now })
  loggedAt: Date;

  @Prop()
  loggedBy: string;

  @Prop()
  loggedByKeyId?: string;

  @Prop({ required: true })
  actorType: 'user' | 'bot';

  @Prop({ required: true })
  actorId: string;

  @Prop()
  actorLabel?: string;
}

export const MessageLogSchema = SchemaFactory.createForClass(MessageLog);
MessageLogSchema.index({ channel: 1, firstContact: 1, occurredAt: 1 });
MessageLogSchema.index({ channel: 1, firstContact: 1, loggedAt: 1 });
MessageLogSchema.index({ leadId: 1, channel: 1, direction: 1 });
MessageLogSchema.index({ leadId: 1, direction: 1 }, { name: 'message_lead_direction' });
