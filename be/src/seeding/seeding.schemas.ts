import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ timestamps: true })
export class SeedingNetwork {
  @Prop({ required: true, unique: true, lowercase: true }) code: string;
  @Prop({ required: true }) name: string;
  @Prop({ default: true }) active: boolean;
  @Prop({ required: true }) createdBy: string;
}
export const SeedingNetworkSchema = SchemaFactory.createForClass(SeedingNetwork);
SeedingNetworkSchema.index({ name: 1 }, { unique: true, collation: { locale: 'vi', strength: 2 } });

@Schema({ timestamps: true })
export class SeedingAccount {
  @Prop({ required: true, index: true }) networkId: string;
  @Prop({ required: true, lowercase: true }) handle: string;
  @Prop() handleNorm?: string;
  @Prop() profileUrl?: string;
  @Prop() profileUrlNorm?: string;
  @Prop() displayName?: string;
  @Prop() note?: string;
  @Prop({ default: true }) active: boolean;
  @Prop() deletedAt?: Date;
  @Prop() deletedBy?: string;
  @Prop({ required: true }) createdBy: string;
  @Prop() updatedBy?: string;
}
export const SeedingAccountSchema = SchemaFactory.createForClass(SeedingAccount);
SeedingAccountSchema.index({ networkId: 1, handle: 1 }, { unique: true });
SeedingAccountSchema.index({ networkId: 1, handleNorm: 1 });
SeedingAccountSchema.index({ profileUrlNorm: 1 });

@Schema({ timestamps: true })
export class SeedingTick {
  @Prop({ required: true, index: true }) accountId: string;
  @Prop({ required: true, index: true }) userId: string;
  @Prop({ required: true }) day: string;
  @Prop({ required: true }) tickedAt: Date;
  @Prop({ required: true, enum: ['web', 'api'] }) source: string;
  @Prop() keyId?: string;
}
export const SeedingTickSchema = SchemaFactory.createForClass(SeedingTick);
SeedingTickSchema.index({ accountId: 1, userId: 1, day: 1 }, { unique: true });

@Schema({ timestamps: true })
export class SeedingPost {
  @Prop({ required: true, index: true }) accountId: string;
  @Prop({ required: true, index: true }) userId: string;
  @Prop({ required: true, maxlength: 500 }) url: string;
  @Prop({ maxlength: 500 }) note?: string;
  @Prop({ required: true, index: true }) day: string;
  @Prop() keyId?: string;
  @Prop() deletedAt?: Date;
  @Prop() deletedBy?: string;
  @Prop() updatedBy?: string;
}
export const SeedingPostSchema = SchemaFactory.createForClass(SeedingPost);
