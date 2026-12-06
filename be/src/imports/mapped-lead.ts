export type MapsLocation = { lat: number; lng: number };
export type MapsHours = { day: string; hours: string };

/** Lead shape produced by an actor mapper, before the shared dedupe module runs. */
export type MappedLead = {
  businessName: string;
  /** Original category label, such as "Hair salon". */
  type?: string;
  /** vendor | beauty_supply | salon | other */
  customerType?: string;
  domain?: string;
  callingCode?: string;
  country?: string;
  countryCode?: string;
  market?: string;
  city?: string;
  state?: string;
  address?: string;
  street?: string;
  phone?: string;
  whatsapp?: string;
  instagram?: string;
  email?: string;
  website?: string;
  facebook?: string;
  mapsUrl?: string;
  profileUrl?: string;
  placeId?: string;
  imageUrl?: string;
  rating?: number;
  reviewCount?: number;
  reviewsCount?: number;
  notes?: string;
  categories?: string[];
  location?: MapsLocation;
  openingHours?: MapsHours[];
  searchString?: string;
  scrapedAt?: string;
};

export type MappedRow = {
  index: number;
  lead?: MappedLead;
  /** Set on later hashtag posts that collapse onto the owner's first row. */
  mergeIntoHandle?: string;
  error?: string;
};
