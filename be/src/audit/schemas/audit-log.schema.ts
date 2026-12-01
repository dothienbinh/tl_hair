import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type AuditLogDocument = HydratedDocument<AuditLog>;

@Schema({ timestamps: { createdAt: true, updatedAt: false } })
export class AuditLog {
  @Prop({ required: true, index: true })
  action: string;

  @Prop({ required: true, enum: ['user', 'bot'] })
  actorType: 'user' | 'bot';

  @Prop({ required: true })
  actorId: string;

  @Prop()
  actorLabel?: string;

  @Prop()
  targetType?: string;

  @Prop()
  targetId?: string;

  @Prop({ type: Object })
  metadata?: Record<string, unknown>;
}

export const AuditLogSchema = SchemaFactory.createForClass(AuditLog);
