import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AiService } from '../ai/ai.service';
import { TREND_HASHTAGS } from '../common/constants';
import { TrendSample } from './schemas/trend-sample.schema';

@Injectable()
export class TrendService {
  constructor(
    @InjectModel(TrendSample.name) private readonly trendModel: Model<TrendSample>,
    private readonly ai: AiService,
  ) {}

  async collect(samples: Record<string, unknown>[] = []) {
    const items = samples.length
      ? samples
      : [
          {
            sourceUrl: 'https://instagram.com/demo-trend',
            platform: 'instagram',
            hashtags: TREND_HASHTAGS.slice(0, 4),
            caption: 'Premium salon hair transformation',
            likes: 100,
            comments: 12,
            views: 2000,
          },
        ];

    const created = await this.trendModel.insertMany(items);
    return { collected: created.length, samples: created };
  }

  async detectVibe(sampleId: string) {
    const sample = await this.trendModel.findById(sampleId).exec();
    const result = await this.ai.detectTrendVibe(sample.toObject() as unknown as Record<string, unknown>);
    sample.detectedVibe = result.detectedVibe;
    sample.productTopic = result.recommendedProduct;
    sample.trendScore = result.trendScore;
    await sample.save();
    return sample;
  }

  top() {
    return this.trendModel.find().sort({ trendScore: -1, views: -1 }).limit(20).exec();
  }
}
