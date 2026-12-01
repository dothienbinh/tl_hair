import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AiService } from '../ai/ai.service';
import { getContentDateRange, type ContentPeriodQuery } from '../common/date-range';
import { getNextScheduledHour, resolveScheduledAt } from '../common/schedule-time';
import { getUploadedAssetPath, InstagramPublisherService } from '../common/instagram-publisher.service';
import { PostItem } from './schemas/post-item.schema';

@Injectable()
export class PostsService {
  constructor(
    @InjectModel(PostItem.name) private readonly postModel: Model<PostItem>,
    private readonly ai: AiService,
    private readonly config: ConfigService,
    private readonly instagram: InstagramPublisherService,
  ) {}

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

  private get timeZone() {
    return this.config.get<string>('APP_TIMEZONE') ?? 'Asia/Ho_Chi_Minh';
  }
}
