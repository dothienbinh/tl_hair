import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AiService } from '../ai/ai.service';
import { getContentDateRange, type ContentPeriodQuery } from '../common/date-range';
import { getNextScheduledHour, resolveScheduledAt } from '../common/schedule-time';
import { getUploadedAssetPath, InstagramPublisherService } from '../common/instagram-publisher.service';
import { AssetsService } from '../assets/assets.service';
import { PostItem } from './schemas/post-item.schema';
import { PostAutomationSettings } from './schemas/post-automation-settings.schema';

type AutomationAsset = { url: string; kind: 'image' | 'video'; createdAt: string; usedIn: ('post' | 'reel')[] };

@Injectable()
export class PostsService {
  constructor(
    @InjectModel(PostItem.name) private readonly postModel: Model<PostItem>,
    @InjectModel(PostAutomationSettings.name) private readonly automationSettingsModel: Model<PostAutomationSettings>,
    private readonly ai: AiService,
    private readonly config: ConfigService,
    private readonly instagram: InstagramPublisherService,
    private readonly assets: AssetsService,
  ) {}

  private automationRunInProgress = false;

  async generateDaily(input: { product?: string; vibe?: string; imageUrl?: string; videoUrl?: string; scheduledAt?: string } = {}) {
    if (input.imageUrl && input.videoUrl) throw new ConflictException('Chọn ảnh hoặc video cho mỗi Post.');
    const product = input.product ?? 'bulk_hair';
    const vibe = input.vibe ?? 'luxury';
    const content = await this.ai.generatePostCaption(product, vibe);
    const post = await this.postModel.create({
      product,
      caption: content.caption,
      imageUrl: input.imageUrl,
      videoUrl: input.videoUrl,
      mediaType: input.videoUrl ? 'video' : 'image',
      hashtags: content.hashtags ?? [],
      status: 'pending_review',
      scheduledAt: resolveScheduledAt(input.scheduledAt, this.timeZone),
    });
    return post;
  }

  async getAutomationSettings() {
    const settings = await this.automationSettingsModel.findOne({ key: 'post-automation' }).lean().exec();
    return { enabled: settings?.enabled ?? false, startedAt: settings?.startedAt ?? null, schedule: this.automationCron };
  }

  async setAutomationEnabled(enabled: boolean) {
    if (typeof enabled !== 'boolean') throw new ConflictException('Chọn chế độ tự động hoặc thủ công.');
    const settings = await this.automationSettingsModel.findOneAndUpdate(
      { key: 'post-automation' },
      { $set: { enabled, startedAt: enabled ? new Date() : null } },
      { new: true, upsert: true, setDefaultsOnInsert: true },
    ).exec();
    return { enabled: settings.enabled, startedAt: settings.startedAt ?? null, schedule: this.automationCron };
  }

  async createAutomatedPostsIfEnabled() {
    const settings = await this.automationSettingsModel.findOne({ key: 'post-automation', enabled: true }).lean().exec();
    if (!settings) return { enabled: false, created: 0 };
    return { enabled: true, created: await this.createAutomatedPostsFromAssets() };
  }

  async generateManualScheduledDraft() {
    const settings = await this.automationSettingsModel.findOne({ key: 'post-automation', enabled: true }).lean().exec();
    if (settings) return { skipped: true, reason: 'automatic_post_mode_enabled' };
    return this.generateDaily({ product: 'bulk_hair', vibe: 'luxury' });
  }

  get automationCron() {
    return this.config.get<string>('POST_AUTOMATION_CRON', '15 3 * * *');
  }

  async approve(id: string) {
    const post = await this.postModel.findById(id).exec();
    if (!post) throw new NotFoundException('Không tìm thấy post.');
    if (post.status !== 'pending_review') throw new ConflictException('Chỉ có thể duyệt Post đang chờ duyệt.');
    post.status = 'approved';
    post.errorMessage = undefined;
    return post.save();
  }

  async retry(id: string) {
    const post = await this.postModel.findById(id).exec();
    if (!post) throw new NotFoundException('Không tìm thấy post.');
    if (post.status !== 'failed') throw new ConflictException('Chỉ có thể đăng lại Post bị lỗi.');
    post.status = 'approved';
    post.scheduledAt = getNextScheduledHour(this.timeZone);
    post.errorMessage = undefined;
    post.instagramPostId = undefined;
    post.postedAt = undefined;
    return post.save();
  }

  async deleteDraft(id: string) {
    const post = await this.postModel.findById(id).exec();
    if (!post) throw new NotFoundException('Không tìm thấy post.');
    if (!['draft', 'pending_review', 'failed'].includes(post.status)) {
      throw new ConflictException('Chỉ có thể xóa post đang ở trạng thái nháp.');
    }
    await post.deleteOne();
    return { deleted: true, id };
  }

  async publishApproved() {
    await this.postModel.updateMany(
      { status: 'publishing', updatedAt: { $lt: new Date(Date.now() - 20 * 60 * 1000) } },
      { $set: { status: 'failed', errorMessage: 'Tiến trình đăng bị gián đoạn trước khi hoàn tất.' } },
    ).exec();
    const duePosts = await this.postModel.find({ status: 'approved', scheduledAt: { $lte: new Date() } }).sort({ scheduledAt: 1 }).select('_id').exec();
    const results = [];

    for (const item of duePosts) {
      const post = await this.postModel.findOneAndUpdate(
        { _id: item._id, status: 'approved' },
        { $set: { status: 'publishing' }, $inc: { publishAttempts: 1 } },
        { new: true },
      ).exec();
      if (!post) continue;
      try {
        const instagramPostId = await this.publishToInstagram(post);
        post.status = 'posted';
        post.instagramPostId = instagramPostId;
        post.postedAt = new Date();
        post.errorMessage = undefined;
      } catch (error) {
        post.status = 'failed';
        post.errorMessage = error instanceof Error ? error.message : 'Không thể publish post.';
      }
      await post.save();
      results.push(post);
    }

    return { published: results.filter((post) => post.status === 'posted').length, results };
  }

  today() {
    return this.listForPeriod({});
  }

  listForPeriod(query: ContentPeriodQuery) {
    const { start, end } = getContentDateRange(query, this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Ho_Chi_Minh');
    return this.postModel.find({ createdAt: { $gte: start, $lt: end } }).sort({ createdAt: -1 }).exec();
  }

  private async publishToInstagram(post: PostItem) {
    const caption = [post.caption, post.hashtags?.join(' ')].filter(Boolean).join('\n\n');
    if (post.videoUrl) {
      const videoPath = getUploadedAssetPath(post.videoUrl, this.config.get<string>('UPLOAD_DIR', 'uploads'));
      return this.instagram.publishLocalVideo(videoPath, 'VIDEO', caption);
    }
    if (post.imageUrl) return this.instagram.publishImage(post.imageUrl, caption);
    throw new Error('Post cần có ảnh hoặc video trong Khu lưu trữ trước khi đăng.');
  }

  private async createAutomatedPostsFromAssets() {
    if (this.automationRunInProgress) return 0;
    this.automationRunInProgress = true;
    let created = 0;
    try {
      const library = await this.assets.list({}) as unknown as { assets: AutomationAsset[] };
      const candidates = library.assets
        .filter((asset) => (asset.kind === 'image' || asset.kind === 'video') && asset.url && asset.usedIn.length === 0);
      if (!candidates.length) return 0;
      const availableSlots = this.getAvailablePostSlots();
      if (!availableSlots.length) return 0;
      const existing = await this.postModel.find({
        createdByAutomation: true,
        status: 'approved',
        scheduledAt: { $gte: availableSlots[0].date, $lte: availableSlots[availableSlots.length - 1].date },
      }).select('scheduledAt').lean().exec();
      const loads = availableSlots.map(({ date }) => existing.filter((post) => post.scheduledAt?.getTime() === date.getTime()).length);
      candidates.sort((left, right) => left.createdAt.localeCompare(right.createdAt));

      for (let index = 0; index < candidates.length; index += 1) {
        const asset = candidates[index];
        const targetIndex = candidates.length === 1
          ? Math.max(0, availableSlots.findIndex((slot) => slot.localHour >= 19))
          : Math.round(index * (availableSlots.length - 1) / (candidates.length - 1));
        let slotIndex = 0;
        for (let candidateIndex = 1; candidateIndex < availableSlots.length; candidateIndex += 1) {
          if (loads[candidateIndex] < loads[slotIndex]
            || (loads[candidateIndex] === loads[slotIndex]
              && Math.abs(candidateIndex - targetIndex) < Math.abs(slotIndex - targetIndex))) {
            slotIndex = candidateIndex;
          }
        }
        const scheduledAt = availableSlots[slotIndex].date;
        try {
          const content = await this.ai.generatePostCaption('bulk_hair', 'luxury');
          await this.postModel.create({
            product: 'bulk_hair',
            vibe: 'luxury',
            caption: content.caption,
            hashtags: content.hashtags ?? [],
            imageUrl: asset.kind === 'image' ? asset.url : undefined,
            videoUrl: asset.kind === 'video' ? asset.url : undefined,
            mediaType: asset.kind,
            status: 'approved',
            scheduledAt,
            createdByAutomation: true,
            automationAssetUrl: asset.url,
          });
          loads[slotIndex] += 1;
          created += 1;
        } catch (error) {
          if ((error as { code?: number }).code === 11000) continue;
        }
      }
    } finally {
      this.automationRunInProgress = false;
    }
    return created;
  }

  private getAvailablePostSlots() {
    const now = new Date();
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
      timeZone: this.timeZone,
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).map(({ type, value }) => [type, value]));
    const year = Number(parts.year);
    const month = Number(parts.month);
    const day = Number(parts.day);
    const hour = Number(parts.hour);
    let date = new Date(Date.UTC(year, month - 1, day));
    let firstHour = hour + 1;
    if (firstHour > 23) {
      date = new Date(Date.UTC(year, month - 1, day + 1));
      firstHour = 0;
    }
    const dateString = `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
    const slots: { date: Date; localHour: number }[] = [];
    for (let localHour = firstHour; localHour < 24; localHour += 1) {
      const value = `${dateString}T${String(localHour).padStart(2, '0')}:00`;
      const scheduledAt = resolveScheduledAt(value, this.timeZone);
      if (scheduledAt.getTime() > now.getTime()) slots.push({ date: scheduledAt, localHour });
    }
    if (!slots.length) {
      const nextDate = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1));
      const nextDateString = `${nextDate.getUTCFullYear()}-${String(nextDate.getUTCMonth() + 1).padStart(2, '0')}-${String(nextDate.getUTCDate()).padStart(2, '0')}`;
      for (let localHour = 0; localHour < 24; localHour += 1) {
        slots.push({ date: resolveScheduledAt(`${nextDateString}T${String(localHour).padStart(2, '0')}:00`, this.timeZone), localHour });
      }
    }
    return slots;
  }

  private get timeZone() {
    return this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Ho_Chi_Minh';
  }
}
