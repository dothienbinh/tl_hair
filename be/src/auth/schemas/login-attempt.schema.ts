import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type LoginAttemptDocument = HydratedDocument<LoginAttempt>;

@Schema({ timestamps: false })
export class LoginAttempt {
  @Prop({ required: true })
  email: string;

  @Prop({ required: true })
  ip: string;

  @Prop({ required: true })
  failedAt: Date;
}

export const LoginAttemptSchema = SchemaFactory.createForClass(LoginAttempt);
LoginAttemptSchema.index({ email: 1, ip: 1, failedAt: 1 });
LoginAttemptSchema.index({ failedAt: 1 }, { expireAfterSeconds: 60 * 60 });
