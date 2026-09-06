import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { promisify } from 'node:util';
import axios from 'axios';
import { Model } from 'mongoose';
import { AiService } from '../ai/ai.service';
import { MusicService } from '../music/music.service';
import { SheetsService } from '../sheets/sheets.service';
import { ReelRender } from './schemas/reel-render.schema';

const execFileAsync = promisify(execFile);

@Injectable()
export class ReelsService {
  constructor(
    @InjectModel(ReelRender.name) private readonly reelModel: Model<ReelRender>,
    private readonly ai: AiService,
    private readonly music: MusicService,
    private readonly sheets: SheetsService,
    private readonly config: ConfigService,
  ) {}

  async generateDaily(input: {
    product?: string;
    vibe?: string;
    inputVideoPath?: string;
    inputVideoUrl?: string;
  }) {
    const product = input.product ?? 'bulk_hair';
    const vibe = input.vibe ?? 'luxury';
    const track = await this.music.findBest(product, vibe);
    const content = await this.ai.generatePostCaption(product, vibe);
    const reel = await this.reelModel.create({
      product,
      vibe,
      inputVideoPath: input.inputVideoPath,
      inputVideoUrl: input.inputVideoUrl,
      musicTrackId: track?._id?.toString(),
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
        input_video_url: input.inputVideoUrl,
        music_title: track?.title,
        music_source: track?.source,
        caption: reel.caption,
        hashtags: reel.hashtags.join(' '),
        status: reel.status,
        scheduled_at: reel.scheduledAt?.toISOString(),
      },
    ]);

    return reel;
  }

  async render(id: string) {
    const reel = await this.reelModel.findById(id).exec();
    const track = reel.musicTrackId ? await this.music.findAll().then((tracks) => tracks.find((item) => item._id.toString() === reel.musicTrackId)) : null;

    if (!reel.inputVideoPath || !track?.localPath) {
      reel.status = 'failed';
      reel.errorMessage = 'Missing inputVideoPath or local music track path.';
      await reel.save();
      return reel;
    }

    await mkdir('renders', { recursive: true });
    const output = `renders/reel-${reel._id}.mp4`;

    try {
      await execFileAsync('ffmpeg', [
        '-y',
        '-i',
        reel.inputVideoPath,
        '-i',
        track.localPath,
        '-filter_complex',
        '[1:a]volume=0.25[a1]',
        '-map',
        '0:v',
        '-map',
        '[a1]',
        '-shortest',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        output,
      ]);
      reel.outputVideoPath = output;
      reel.status = 'rendered';
    } catch (error) {
      reel.status = 'failed';
      reel.errorMessage = error instanceof Error ? error.message : 'FFmpeg render failed';
    }

    await reel.save();
    return reel;
  }

  approve(id: string) {
    return this.reelModel.findByIdAndUpdate(id, { status: 'approved' }, { new: true }).exec();
  }

  async publishApproved() {
    const reels = await this.reelModel.find({ status: 'approved' }).exec();
    const results = [];

    for (const reel of reels) {
      const instagramPostId = await this.publishToInstagram(reel);
      reel.status = instagramPostId ? 'posted' : 'failed';
      reel.instagramPostId = instagramPostId;
      reel.postedAt = new Date();
      await reel.save();
      results.push(reel);
    }

    return { published: results.filter((reel) => reel.status === 'posted').length, results };
  }

  today() {
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return this.reelModel.find({ createdAt: { $gte: start } }).sort({ createdAt: -1 }).exec();
  }

  private async publishToInstagram(reel: ReelRender) {
    const accountId = this.config.get<string>('INSTAGRAM_BUSINESS_ACCOUNT_ID');
    const token = this.config.get<string>('META_ACCESS_TOKEN');
    if (!accountId || !token) {
      return `mock_reel_${Date.now()}`;
    }

    const media = await axios.post(`https://graph.facebook.com/v19.0/${accountId}/media`, {
      media_type: 'REELS',
      video_url: reel.outputVideoUrl,
      caption: `${reel.caption}\n\n${reel.hashtags.join(' ')}`,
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
