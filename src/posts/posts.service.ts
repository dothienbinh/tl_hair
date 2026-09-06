import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import axios from 'axios';
import { Model } from 'mongoose';
import { AiService } from '../ai/ai.service';
import { SheetsService } from '../sheets/sheets.service';
import { PostItem } from './schemas/post-item.schema';

@Injectable()
export class PostsService {
  constructor(
    @InjectModel(PostItem.name) private readonly postModel: Model<PostItem>,
    private readonly ai: AiService,
    private readonly sheets: SheetsService,
    private readonly config: ConfigService,
  ) {}

  async generateDaily(product = 'bulk_hair', vibe = 'luxury') {
    const content = await this.ai.generatePostCaption(product, vibe);
    const post = await this.postModel.create({
      product,
      caption: content.caption,
      hashtags: content.hashtags ?? [],
      status: 'pending_review',
      scheduledAt: this.todayAt(19),
    });
    await this.sheets.appendRows('post_queue', [
      {
        date: new Date().toISOString().slice(0, 10),
        product,
        vibe,
        caption: post.caption,
        hashtags: post.hashtags.join(' '),
        status: post.status,
        scheduled_at: post.scheduledAt?.toISOString(),
      },
    ]);
    return post;
  }

  approve(id: string) {
    return this.postModel.findByIdAndUpdate(id, { status: 'approved' }, { new: true }).exec();
  }

  async publishApproved() {
    const posts = await this.postModel.find({ status: 'approved' }).exec();
    const results = [];

    for (const post of posts) {
      const instagramPostId = await this.publishToInstagram(post);
      post.status = instagramPostId ? 'posted' : 'failed';
      post.instagramPostId = instagramPostId;
      post.postedAt = new Date();
      await post.save();
      results.push(post);
    }

    return { published: results.filter((post) => post.status === 'posted').length, results };
  }

  today() {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return this.postModel.find({ createdAt: { $gte: start } }).sort({ createdAt: -1 }).exec();
  }

  private async publishToInstagram(post: PostItem) {
    const accountId = this.config.get<string>('INSTAGRAM_BUSINESS_ACCOUNT_ID');
    const token = this.config.get<string>('META_ACCESS_TOKEN');
    if (!accountId || !token) {
      return `mock_${Date.now()}`;
    }

    const media = await axios.post(`https://graph.facebook.com/v19.0/${accountId}/media`, {
      caption: `${post.caption}\n\n${post.hashtags.join(' ')}`,
      access_token: token,
    });
    const publish = await axios.post(`https://graph.facebook.com/v19.0/${accountId}/media_publish`, {
      creation_id: media.data.id,
      access_token: token,
    });
    return publish.data.id;
  }

  private todayAt(hour: number) {
    const date = new Date();
    date.setHours(hour, 0, 0, 0);
    return date;
  }
}
