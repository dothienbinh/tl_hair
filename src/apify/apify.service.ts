import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApifyClient } from 'apify-client';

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
      return [
        {
          title: 'Demo Hair Extension Salon',
          country: 'US',
          city: 'New York',
          categoryName: 'Hair salon',
          website: 'https://example-salon.test',
          phone: '+10000000000',
        },
      ];
    }

    const run = await this.client.actor(this.config.get<string>('APIFY_GOOGLE_MAPS_ACTOR_ID')).call({
      searchStringsArray: input.searchStringsArray ?? [
        'hair extension salon in New York',
        'hair extension supplier in London',
        'hair extension technician in Toronto',
      ],
      maxCrawledPlacesPerSearch: input.maxCrawledPlacesPerSearch ?? 50,
      language: 'en',
    });

    const { items } = await this.client.dataset(run.defaultDatasetId).listItems();
    return items as Record<string, any>[];
  }
}
