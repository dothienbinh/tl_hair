import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ timestamps: true })
export class LeadContact {
  @Prop({ required: true, index: true }) leadId: string;
  @Prop({ required: true, enum: ['phone', 'whatsapp', 'ig', 'facebook', 'email', 'website', 'other'] }) kind: string;
  @Prop({ required: true }) value: string;
  @Prop({ required: true, enum: ['bot', 'user'] }) source: string;
  @Prop() createdBy?: string;
}
export const LeadContactSchema = SchemaFactory.createForClass(LeadContact);

@Schema({ timestamps: true })
export class CrawlRun {
  @Prop({ index: true }) bot?: string;
  @Prop({ index: true }) runId?: string;
  @Prop() cost?: number;
  @Prop({ type: Object }) criteria?: Record<string, unknown>;
  @Prop({ type: Object }) rawFile: unknown;
  @Prop({ default: 0 }) received: number;
  @Prop({ default: 0 }) added: number;
  @Prop({ default: 0 }) duplicates: number;
  @Prop({ default: 0 }) errorCount: number;
}
export const CrawlRunSchema = SchemaFactory.createForClass(CrawlRun);
CrawlRunSchema.index({ createdAt: -1, _id: 1 });

@Schema({ timestamps: true })
export class CrawlDuplicate {
  @Prop({ required: true, index: true }) crawlRunId: string;
  @Prop({ type: Object, required: true }) rawRecord: Record<string, unknown>;
  @Prop() leadId?: string;
  @Prop() leadName?: string;
  @Prop({ default: false }) sameBatch: boolean;
  @Prop({ type: [String], default: [] }) matchedOn: string[];
}
export const CrawlDuplicateSchema = SchemaFactory.createForClass(CrawlDuplicate);

@Schema({ timestamps: true })
export class LeadDuplicateLink {
  @Prop({ required: true, index: true }) leadA: string;
  @Prop({ required: true, index: true }) leadB: string;
  @Prop({ type: [String], default: [] }) matchedOn: string[];
}
export const LeadDuplicateLinkSchema = SchemaFactory.createForClass(LeadDuplicateLink);
LeadDuplicateLinkSchema.index({ leadA: 1, leadB: 1 }, { unique: true });

@Schema({ timestamps: true })
export class Conversation {
  @Prop({ required: true, index: true }) leadId: string;
  @Prop({ required: true, index: true }) userId: string;
  @Prop({ required: true, enum: ['instagram', 'whatsapp', 'other'] }) channel: string;
  @Prop({ required: true, enum: ['outbound', 'inbound'] }) direction: string;
  @Prop({ required: true }) body: string;
  @Prop() templateId?: string;
  @Prop({ default: false }) firstContact: boolean;
  @Prop({ required: true, index: true }) occurredAt: Date;
}
export const ConversationSchema = SchemaFactory.createForClass(Conversation);

@Schema({ timestamps: true })
export class FollowUp {
  @Prop({ required: true, index: true }) leadId: string;
  @Prop({ required: true, index: true }) userId: string;
  @Prop({ required: true, index: true }) dueAt: Date;
  @Prop({ required: true, enum: ['pending', 'done', 'cancelled'], default: 'pending' }) status: string;
  @Prop({ default: 0 }) reminderNumber: number;
}
export const FollowUpSchema = SchemaFactory.createForClass(FollowUp);

@Schema({ timestamps: true })
export class MessageTemplate {
  @Prop({ required: true }) name: string;
  @Prop({ required: true, enum: ['instagram', 'whatsapp'] }) channel: string;
  @Prop({ required: true }) body: string;
  @Prop() bodyVi?: string;
  @Prop({ default: true, index: true }) active: boolean;
  @Prop({ default: 0 }) usageCount: number;
  @Prop({ default: 0 }) replyCount: number;
}
export const MessageTemplateSchema = SchemaFactory.createForClass(MessageTemplate);

@Schema({ timestamps: true })
export class Media {
  @Prop({ required: true, enum: ['social', 'gui_khach'], index: true }) library: string;
  @Prop({ required: true }) file: string;
  @Prop() description?: string;
  @Prop({ default: false }) allowRepost: boolean;
  @Prop({ required: true }) uploadedBy: string;
}
export const MediaSchema = SchemaFactory.createForClass(Media);

@Schema({ timestamps: true })
export class MediaPost {
  @Prop({ required: true, index: true }) mediaId: string;
  @Prop({ required: true, index: true }) userId: string;
  @Prop() userLabel?: string;
  @Prop({ required: true }) postedAt: Date;
  @Prop() postUrl?: string;
}
export const MediaPostSchema = SchemaFactory.createForClass(MediaPost);

@Schema({ timestamps: true })
export class Setting {
  @Prop({ required: true, unique: true }) key: string;
  @Prop({ type: Object, required: true }) value: Record<string, unknown>;
}
export const SettingSchema = SchemaFactory.createForClass(Setting);

@Schema({ timestamps: true })
export class SystemNote {
  @Prop({ required: true }) body: string;
  @Prop({ required: true }) updatedBy: string;
  @Prop({ default: true, index: true }) active: boolean;
}
export const SystemNoteSchema = SchemaFactory.createForClass(SystemNote);
