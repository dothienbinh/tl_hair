import type { MappedRow } from '../mapped-lead';
import { mapGooglePlaces } from './google-places';
import { mapInstagramHashtag } from './instagram-hashtag';
import { mapInstagramProfile } from './instagram-profile';
import { mapSheet } from './sheet';

export const IMPORT_ACTORS = [
  'compass/crawler-google-places',
  'apify/instagram-hashtag-scraper',
  'apify/instagram-profile-scraper',
] as const;

export type ImportActor = (typeof IMPORT_ACTORS)[number];

const MAPPERS: Record<ImportActor, (raw: unknown[]) => MappedRow[]> = {
  'compass/crawler-google-places': mapGooglePlaces,
  'apify/instagram-hashtag-scraper': mapInstagramHashtag,
  'apify/instagram-profile-scraper': mapInstagramProfile,
};

export function mapperFor(actor: string) {
  if ((IMPORT_ACTORS as readonly string[]).includes(actor)) {
    return MAPPERS[actor as ImportActor];
  }
  const tab = actor.startsWith('sheet:') ? actor.slice('sheet:'.length).trim() : '';
  if (tab) return mapSheet;
  return undefined;
}

export function mapActor(actor: string, raw: unknown[]): { rows: MappedRow[] } | { error: string } {
  const mapper = mapperFor(actor);
  if (!mapper) return { error: `No mapper for actor ${actor}` };
  return { rows: mapper(raw) };
}
