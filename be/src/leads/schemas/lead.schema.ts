import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type LeadDocument = HydratedDocument<Lead>;

@Schema({ timestamps: true })
export class Lead {
  @Prop({ required: true, index: true })
  businessName: string;

  @Prop({ index: true })
  nameMatchKey?: string;

  @Prop()
  country: string;

  @Prop()
  city: string;

  @Prop()
  state?: string;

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
  market?: string;

  @Prop()
  imageUrl: string;

  @Prop()
  googleMapsUrl: string;

  @Prop({ index: true })
  website: string;

  @Prop()
  email?: string;

  @Prop()
  customerType?: string;

  @Prop()
  profileUrl?: string;

  @Prop()
  placeId?: string;

  // Equality flag for partial unique indexes. MongoDB 7 rejects `$exists: false`
  // in partialFilterExpression (it is rewritten as `$not`). Missing is not the
  // same as false, so every write and the migration set this explicitly.
  @Prop({ default: false })
  hasPlaceId: boolean;

  @Prop()
  rating?: number;

  @Prop()
  reviewCount?: number;

  @Prop({ min: 0 })
  reviewsCount?: number;

  @Prop({ default: false, index: true })
  hiddenAsDuplicate?: boolean;

  @Prop()
  duplicateOf?: string;

  @Prop({ default: false, index: true })
  suspectedDuplicate?: boolean;

  @Prop()
  suspectedDuplicateOf?: string;

  @Prop({ type: [String], default: [] })
  suspectedDuplicateCriteria?: string[];

  @Prop({ type: Object })
  droppedBeforeMessage?: { actor: string; actorLabel?: string; at: Date };

  @Prop({ type: [String] })
  categories?: string[];

  @Prop({ type: { lat: { type: Number }, lng: { type: Number } }, _id: false })
  location?: { lat: number; lng: number };

  @Prop({ type: [{ day: { type: String }, hours: { type: String }, _id: false }] })
  openingHours?: { day: string; hours: string }[];

  @Prop()
  searchString?: string;

  @Prop()
  scrapedAt?: Date;

  @Prop()
  sourceActor?: string;

  @Prop()
  sourceRunId?: string;

  @Prop({ default: false, index: true })
  doNotContact?: boolean;

  @Prop()
  doNotContactReason?: string;

  @Prop()
  doNotContactNote?: string;

  @Prop()
  doNotContactAt?: Date;

  @Prop()
  lostReason?: string;

  @Prop()
  skipReason?: string;

  @Prop()
  skipReasonNote?: string;

  @Prop()
  skippedBy?: string;

  @Prop()
  skipAccessBy?: string;

  @Prop()
  skippedByLabel?: string;

  @Prop()
  skippedAt?: Date;

  @Prop({ index: true })
  skipQuotaAt?: Date;

  @Prop({ index: true })
  skipQuotaBy?: string;

  @Prop()
  orderValue?: number;

  @Prop()
  orderCurrency?: string;

  // Canonical identifiers used for duplicate checks. Empty values are omitted so
  // the partial unique indexes do not collide on missing contact data.
  @Prop({ type: [String] })
  phoneKeys?: string[];

  @Prop()
  phoneE164?: string;

  @Prop()
  whatsappE164?: string;

  @Prop({ default: false, index: true })
  phoneNeedsReview?: boolean;

  @Prop()
  instagramHandle?: string;

  @Prop()
  websiteDomain?: string;

  @Prop()
  domain?: string;

  @Prop()
  facebook?: string;

  @Prop()
  facebookPath?: string;

  @Prop({ index: true })
  chainDomain?: string;

  @Prop({ type: [String] })
  relatedLeadIds?: string[];

  @Prop({ default: false })
  dedupeConflict?: boolean;

  // Canonical identifiers derived from contact and location fields. They make
  // repeated imports resilient to formatting changes from external sources.
  @Prop({ type: [String], default: [], index: true })
  dedupeKeys: string[];

  @Prop({ default: 'manual' })
  source: string;

  @Prop({ default: 0 })
  score: number;

  @Prop({ default: 0 })
  potentialScore: number;

  @Prop({ default: 'new', index: true })
  status: string;

  @Prop({ type: [String], enum: ['instagram', 'whatsapp'], default: [] })
  contactedChannels: string[];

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

  @Prop({ index: true })
  assignedTo?: string;

  @Prop()
  assignedToLabel?: string;

  @Prop({ index: true })
  ownerId?: string;

  @Prop()
  ownerLabel?: string;

  @Prop({ index: true })
  holdBy?: string;

  @Prop()
  holdByLabel?: string;

  @Prop({ index: true })
  holdUntil?: Date;

  @Prop({ index: true })
  holdClaimedAt?: Date;

  @Prop()
  dncBy?: string;

  @Prop()
  lostReasonNote?: string;

  @Prop()
  suitableCustomerType?: boolean;

  @Prop({ index: true })
  firstContactAt?: Date;

  @Prop({ index: true })
  contacted_by?: string;

  @Prop()
  contacted_by_label?: string;

  @Prop({ index: true })
  contacted_at?: Date;

  @Prop()
  contacted_estimated?: boolean;

  @Prop({ index: true })
  status_changed_at?: Date;

  @Prop({ type: Object })
  lastUpdatedBy?: { actorType: string; actorId: string; actorLabel: string; at: Date };
}

export const LeadSchema = SchemaFactory.createForClass(Lead);
LeadSchema.index(
  { website: 1, instagramUrl: 1, whatsapp: 1 },
  { unique: false, sparse: true },
);
LeadSchema.index(
  { phoneKeys: 1 },
  { name: 'lead_phone_keys' },
);
LeadSchema.index({ instagramHandle: 1 }, { name: 'lead_instagram_handle' });
LeadSchema.index({ websiteDomain: 1 }, { name: 'lead_website_domain' });
LeadSchema.index({ placeId: 1 }, { name: 'lead_place_id' });
LeadSchema.index({ status: 1, potentialScore: -1, score: -1, createdAt: 1 }, { name: 'lead_status_potential_created' });
LeadSchema.index({ status: 1, potentialScore: -1, createdAt: -1, reviewsCount: -1, businessName: 1, _id: 1 }, { name: 'lead_new_queue_sort_id' });
LeadSchema.index({ doNotContact: 1, status: 1, potentialScore: -1 }, { name: 'lead_dnc_status_potential' });
LeadSchema.index({ ownerId: 1, status: 1 }, { name: 'lead_owner_status' });
LeadSchema.index({ holdBy: 1, status: 1, holdUntil: 1 }, { name: 'lead_hold_status_until' });
LeadSchema.index({ phoneNeedsReview: 1, createdAt: -1 }, { name: 'lead_phone_review_created' });
LeadSchema.index({ country: 1, status: 1, createdAt: -1 }, { name: 'lead_country_status_created' });
LeadSchema.index({ createdAt: -1, _id: 1 }, { name: 'lead_created_desc_id' });
LeadSchema.index({ status: 1, createdAt: 1, _id: 1 }, { name: 'lead_status_created_asc' });
LeadSchema.index({ businessName: 1, _id: 1 }, { name: 'lead_business_name_page' });
