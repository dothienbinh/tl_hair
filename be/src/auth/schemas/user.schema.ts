import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import type { Role } from '../roles';

export type UserDocument = HydratedDocument<User>;

@Schema({ timestamps: true })
export class User {
  @Prop({ required: true, unique: true, lowercase: true, trim: true })
  email: string;

  @Prop({ required: true })
  name: string;

  @Prop({ required: true, select: false })
  passwordHash: string;

  @Prop({ required: true, enum: ['admin', 'sales_lead', 'lead_finder', 'viewer'], index: true })
  role: Role;

  @Prop({ default: true })
  active: boolean;
}

export const UserSchema = SchemaFactory.createForClass(User);

function hideSecret(_doc: unknown, ret: { passwordHash?: string }) {
  delete ret.passwordHash;
  return ret;
}

UserSchema.set('toJSON', { transform: hideSecret });
UserSchema.set('toObject', { transform: hideSecret });
