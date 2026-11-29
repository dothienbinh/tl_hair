import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type LeadDocument = HydratedDocument<Lead>;

@Schema({ timestamps: true })
export class Lead {
  @Prop({ required: true, index: true })
  businessName: string;

  @Prop()
  country: string;

  @Prop()
  city: string;

  @Prop()
  type: string;

  @Prop({ index: true })
  instagramUrl: string;

  @Prop({ index: true })
  whatsapp: string;

  @Prop({ index: true })
  phone: string;

  @Prop()
  address: string;

  @Prop()
  street: string;

  @Prop()
  callingCode: string;

  @Prop()
  countryCode: string;

  @Prop()
  imageUrl: string;

  @Prop()
  googleMapsUrl: string;

  @Prop({ index: true })
  website: string;

  // Canonical identifiers derived from contact and location fields. They make
  // repeated imports resilient to formatting changes from external sources.
  @Prop({ type: [String], default: [], index: true })
  dedupeKeys: string[];

  @Prop({ default: 'manual' })
  source: string;

  @Prop({ default: 0 })
  score: number;

  @Prop({ default: 'new', index: true })
  status: string;

  @Prop({ enum: ['ai_scoring', 'manual_transfer'] })
  outreachEntryMethod: string;

  @Prop()
  priceType: string;

  @Prop()
  outreachAngle: string;

  @Prop()
  messageDraft: string;

  @Prop()
  note: string;

  @Prop()
  lastContactedAt: Date;
}

export const LeadSchema = SchemaFactory.createForClass(Lead);
LeadSchema.index(
  { website: 1, instagramUrl: 1, whatsapp: 1 },
  { unique: false, sparse: true },
);
