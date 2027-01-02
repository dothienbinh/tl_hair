import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

@Schema({ _id: false })
export class CommercialLine {
  @Prop({ required: true })
  product: string;

  @Prop({ required: true })
  quantity: number;

  @Prop({ required: true })
  unitPrice: number;

  @Prop()
  unit?: string;

  @Prop({ min: 0 })
  lineTotal?: number;
}

export const CommercialLineSchema = SchemaFactory.createForClass(CommercialLine);

export type CommercialDocument = HydratedDocument<CommercialDocumentRecord>;

@Schema({ timestamps: true, collection: 'commercial_documents' })
export class CommercialDocumentRecord {
  @Prop({ required: true, index: true })
  leadId: string;

  @Prop({ required: true, enum: ['quote', 'order'] })
  kind: 'quote' | 'order';

  @Prop({ required: true })
  currency: string;

  @Prop({ type: [CommercialLineSchema], required: true })
  lines: CommercialLine[];

  @Prop({ required: true })
  total: number;

  @Prop({ default: 0, min: 0 })
  discount?: number;

  @Prop()
  note?: string;

  @Prop({ type: Object })
  shipping?: { carrier?: string; amountVnd?: number; amountUsd?: number };

  @Prop({ required: true })
  actorType: string;

  @Prop({ required: true })
  actorId: string;

  @Prop()
  actorLabel?: string;

  @Prop({ default: false })
  cancelled?: boolean;

  @Prop({ enum: ['active', 'cancelled'], default: 'active' })
  status?: 'active' | 'cancelled';

  @Prop()
  cancelledAt?: Date;

  @Prop()
  cancelledBy?: string;

  @Prop()
  cancelReason?: string;

  @Prop()
  updatedBy?: string;
}

export const CommercialSchema = SchemaFactory.createForClass(CommercialDocumentRecord);
CommercialSchema.index({ leadId: 1, kind: 1, createdAt: -1 });
