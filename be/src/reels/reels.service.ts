import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { execFile } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { promisify } from 'node:util';
import { Model } from 'mongoose';
import { AiService } from '../ai/ai.service';
import { MusicService } from '../music/music.service';
import { getContentDateRange, type ContentPeriodQuery } from '../common/date-range';
import { getNextScheduledHour, resolveScheduledAt } from '../common/schedule-time';
import { getUploadedAssetPath, InstagramPublisherService } from '../common/instagram-publisher.service';
import { ReelRender } from './schemas/reel-render.schema';

const execFileAsync = promisify(execFile);

@Injectable()
export class ReelsService {
  constructor(
    @InjectModel(ReelRender.name) private readonly reelModel: Model<ReelRender>,
    private readonly ai: AiService,
    private readonly music: MusicService,
    private readonly config: ConfigService,
    private readonly instagram: InstagramPublisherService,
  ) {}

  async generateDaily(input: {
    product?: string;
    vibe?: string;
    inputVideoPath?: string;
    inputVideoUrl?: string;
    scheduledAt?: string;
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
      scheduledAt: resolveScheduledAt(input.scheduledAt, this.timeZone),
    });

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

  async approve(id: string) {
    const reel = await this.reelModel.findById(id).exec();
    if (!reel) throw new NotFoundException('Không tìm thấy Reel.');
    if (reel.status !== 'pending_review') throw new ConflictException('Chỉ có thể duyệt Reel đang chờ duyệt.');
    reel.status = 'approved';
    reel.errorMessage = undefined;
    return reel.save();
  }

  async retry(id: string) {
    const reel = await this.reelModel.findById(id).exec();
    if (!reel) throw new NotFoundException('Không tìm thấy Reel.');
    if (reel.status !== 'failed') throw new ConflictException('Chỉ có thể đăng lại Reel bị lỗi.');
    reel.status = 'approved';
    reel.scheduledAt = getNextScheduledHour(this.timeZone);
    reel.errorMessage = undefined;
    reel.instagramPostId = undefined;
    reel.postedAt = undefined;
    return reel.save();
  }

  async deleteDraft(id: string) {
    const reel = await this.reelModel.findById(id).exec();
    if (!reel) throw new NotFoundException('Không tìm thấy Reel.');
    if (!['draft', 'pending_review', 'rendered', 'failed'].includes(reel.status)) {
      throw new ConflictException('Chỉ có thể xóa Reel đang ở trạng thái nháp.');
    }
    await reel.deleteOne();
    return { deleted: true, id };
  }

  async publishApproved() {
    await this.reelModel.updateMany(
      { status: 'publishing', updatedAt: { $lt: new Date(Date.now() - 20 * 60 * 1000) } },
      { $set: { status: 'failed', errorMessage: 'Tiến trình đăng bị gián đoạn trước khi hoàn tất.' } },
    ).exec();
    const dueReels = await this.reelModel.find({ status: 'approved', scheduledAt: { $lte: new Date() } }).sort({ scheduledAt: 1 }).select('_id').exec();
    const results = [];

    for (const item of dueReels) {
      const reel = await this.reelModel.findOneAndUpdate(
        { _id: item._id, status: 'approved' },
        { $set: { status: 'publishing' }, $inc: { publishAttempts: 1 } },
        { new: true },
      ).exec();
      if (!reel) continue;
      try {
        const instagramPostId = await this.publishToInstagram(reel);
        reel.status = 'posted';
        reel.instagramPostId = instagramPostId;
        reel.postedAt = new Date();
        reel.errorMessage = undefined;
      } catch (error) {
        reel.status = 'failed';
        reel.errorMessage = error instanceof Error ? error.message : 'Không thể publish Reel.';
      }
      await reel.save();
      results.push(reel);
    }

    return { published: results.filter((reel) => reel.status === 'posted').length, results };
  }

  today() {
    return this.listForPeriod({});
  }

  listForPeriod(query: ContentPeriodQuery) {
    const { start, end } = getContentDateRange(query, this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Ho_Chi_Minh');
    return this.reelModel.find({ createdAt: { $gte: start, $lt: end } }).sort({ createdAt: -1 }).exec();
  }

  private async publishToInstagram(reel: ReelRender) {
    const videoPath = reel.outputVideoPath
      ? reel.outputVideoPath
      : reel.inputVideoUrl
        ? getUploadedAssetPath(reel.inputVideoUrl, this.config.get<string>('UPLOAD_DIR', 'uploads'))
        : '';
    if (!videoPath) throw new Error('Reel cần video trong Khu lưu trữ trước khi đăng.');
    const caption = [reel.caption, reel.hashtags?.join(' ')].filter(Boolean).join('\n\n');
    return this.instagram.publishLocalVideo(videoPath, 'REELS', caption);
  }

  private get timeZone() {
    return this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Ho_Chi_Minh';
  }
}
