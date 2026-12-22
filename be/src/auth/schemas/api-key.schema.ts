import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';
import { ROLES, type Role, type Scope } from '../roles';

export type ApiKeyDocument = HydratedDocument<ApiKey>;

@Schema({ timestamps: true })
export class ApiKey {
  @Prop({ required: true })
  name: string;

  @Prop({ required: true })
  prefix: string;

  @Prop({ required: true, unique: true })
  keyHash: string;

  @Prop({ required: true, enum: [...ROLES] })
  role: Role;

  @Prop({ type: [String], required: true })
  scopes: Scope[];

  @Prop({ required: true })
  createdBy: string;

  @Prop()
  linkedUserId?: string;

  @Prop()
  revokedAt?: Date;

  @Prop() disabledAt?: Date;
  @Prop() disabledBy?: string;
  @Prop({ maxlength: 200 }) disabledReason?: string;
  @Prop() enabledAt?: Date;
  @Prop() enabledBy?: string;

  @Prop()
  lastUsedAt?: Date;
}

export const ApiKeySchema = SchemaFactory.createForClass(ApiKey);
