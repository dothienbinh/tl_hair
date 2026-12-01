/** Lead shape produced by an actor mapper, before the shared dedupe module runs. */
export type MappedLead = {
  businessName: string;
  customerType?: string;
  country?: string;
  city?: string;
  address?: string;
  phone?: string;
  whatsapp?: string;
  instagram?: string;
  email?: string;
  website?: string;
  mapsUrl?: string;
  profileUrl?: string;
  placeId?: string;
  rating?: number;
  reviewCount?: number;
  notes?: string;
};

export type MappedRow = {
  index: number;
  lead?: MappedLead;
  /** Set on later hashtag posts that collapse onto the owner's first row. */
  mergeIntoHandle?: string;
  error?: string;
};
