import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type MessageLogDocument = HydratedDocument<MessageLog>;

@Schema({ timestamps: true })
export class MessageLog {
  @Prop({ required: true, index: true })
  leadId: string;

  @Prop({ required: true, enum: ['sent', 'reply'] })
  direction: 'sent' | 'reply';

  @Prop({ required: true })
  channel: string;

  @Prop()
  body?: string;

  @Prop({ required: true })
  occurredAt: Date;

  @Prop({ required: true })
  actorType: 'user' | 'bot';

  @Prop({ required: true })
  actorId: string;

  @Prop()
  actorLabel?: string;
}

export const MessageLogSchema = SchemaFactory.createForClass(MessageLog);
