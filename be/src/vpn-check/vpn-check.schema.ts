import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type VpnCheckLogDocument = HydratedDocument<VpnCheckLog>;

@Schema({ collection: 'vpnchecklogs', versionKey: false })
export class VpnCheckLog {
  @Prop({ required: true, enum: ['user', 'apiKey'] }) actorKind: 'user' | 'apiKey';
  @Prop({ required: true }) actorId: string;
  @Prop({ required: true }) actorName: string;
  @Prop() keyId?: string;
  @Prop() linkedUserId?: string;
  @Prop() clientIp?: string | null;
  @Prop() serverIp?: string | null;
  @Prop({ type: [String], default: [] }) serverIps: string[];
  @Prop({ required: true }) vpn: boolean;
  @Prop() reason?: string;
  @Prop({ required: true, default: Date.now, expires: 90 * 24 * 60 * 60 }) createdAt: Date;
}

export const VpnCheckLogSchema = SchemaFactory.createForClass(VpnCheckLog);
