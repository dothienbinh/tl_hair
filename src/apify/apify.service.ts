import { BadGatewayException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApifyClient } from 'apify-client';

export const DEFAULT_APIFY_SEARCH_STRINGS = [
  'hair extension salon in New York',
  'hair extension supplier in London',
  'hair extension technician in Toronto',
];

export const APIFY_CRAWL_ERROR_MESSAGE =
  'Không thể crawl data hãy kiểm tra lại env và các dữ liệu liên quan';

@Injectable()
export class ApifyService {
  private readonly client?: ApifyClient;

  constructor(private readonly config: ConfigService) {
    const token = this.config.get<string>('APIFY_TOKEN');
    if (token) {
      this.client = new ApifyClient({ token });
    }
  }

  async crawlGoogleMaps(input: { searchStringsArray?: string[]; maxCrawledPlacesPerSearch?: number }) {
    if (!this.client || !this.config.get<string>('APIFY_GOOGLE_MAPS_ACTOR_ID')) {
      throw new ServiceUnavailableException(APIFY_CRAWL_ERROR_MESSAGE);
    }

    try {
      const run = await this.client.actor(this.config.get<string>('APIFY_GOOGLE_MAPS_ACTOR_ID')).call({
        searchStringsArray: input.searchStringsArray?.length
          ? input.searchStringsArray
          : DEFAULT_APIFY_SEARCH_STRINGS,
        maxCrawledPlacesPerSearch: input.maxCrawledPlacesPerSearch ?? 50,
        language: 'en',
      });

      const { items } = await this.client.dataset(run.defaultDatasetId).listItems();
      if (!items.length) {
        throw new BadGatewayException(APIFY_CRAWL_ERROR_MESSAGE);
      }
      return items as Record<string, any>[];
    } catch {
      throw new BadGatewayException(APIFY_CRAWL_ERROR_MESSAGE);
    }
  }
}
