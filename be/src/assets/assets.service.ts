import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import type { Actor } from '../auth/roles';
import { PostItem } from '../posts/schemas/post-item.schema';
import { ReelRender } from '../reels/schemas/reel-render.schema';
import { MediaDelivery } from './schemas/media-delivery.schema';
import { MediaFlag } from './schemas/media-flag.schema';
import { MediaPost } from '../system-record/schemas';
import { AuditService } from '../audit/audit.service';
import { User } from '../auth/schemas/user.schema';
import { readdir, stat, unlink } from 'node:fs/promises';
import { basename, extname, join, relative, resolve, sep } from 'node:path';

type StoredFile = {
  filename: string;
  originalname?: string;
  mimetype: string;
  size: number;
  path: string;
  createdAt?: Date;
};

export function canMarkMediaPosted(allowRepost: boolean, previousPostCount: number, alreadyPostedByActor: boolean, previouslyPosted = false) {
  if ((previousPostCount > 0 || previouslyPosted) && !allowRepost) return false;
  if (allowRepost && alreadyPostedByActor) return false;
  return true;
}

@Injectable()
export class AssetsService {
  private readonly storageRoot: string;

  constructor(
    private readonly config: ConfigService,
    @InjectModel(PostItem.name) private readonly postModel: Model<PostItem>,
    @InjectModel(ReelRender.name) private readonly reelModel: Model<ReelRender>,
    @InjectModel(MediaFlag.name) private readonly flagModel: Model<MediaFlag>,
    @InjectModel(MediaDelivery.name) private readonly deliveryModel: Model<MediaDelivery>,
    @InjectModel(MediaPost.name) private readonly mediaPostModel: Model<MediaPost>,
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly audit: AuditService,
  ) {
    this.storageRoot = resolve(process.cwd(), this.config.get<string>('UPLOAD_DIR', 'uploads'));
  }

  getStoragePath(folder: string) {
    return join(this.storageRoot, ...folder.split('/'));
  }

  async list(filter: { year?: string; month?: string; day?: string }) {
    const folders = await this.getFolders();
    const selected = [filter.year, filter.month, filter.day].filter(Boolean) as string[];
    if (selected.some((part) => !/^\d{2,4}$/.test(part))) {
      return { folders, assets: [] };
    }

    const assets: Record<string, unknown>[] = [];
    const matchingDays = folders
      .flatMap((year) => year.months.flatMap((month) => month.days.map((day) => ({ year: year.year, month: month.month, day }))))
      .filter((folder) => (!filter.year || folder.year === filter.year)
        && (!filter.month || folder.month === filter.month)
        && (!filter.day || folder.day === filter.day));

    for (const folder of matchingDays) {
      const folderPath = `${folder.year}/${folder.month}/${folder.day}`;
      const diskPath = this.getStoragePath(folderPath);
      const names = await readdir(diskPath).catch(() => []);
      for (const filename of names) {
        const fullPath = join(diskPath, filename);
        const fileStat = await stat(fullPath).catch(() => null);
        if (!fileStat?.isFile()) continue;
        assets.push(this.toAsset({
          filename,
          mimetype: this.mimeType(filename),
          size: fileStat.size,
          path: fullPath,
          createdAt: fileStat.mtime,
        }, folderPath));
      }
    }

    const [posts, reels] = await Promise.all([
      this.postModel.find({ $or: [{ imageUrl: { $exists: true, $ne: '' } }, { videoUrl: { $exists: true, $ne: '' } }] }, { imageUrl: 1, videoUrl: 1 }).lean().exec(),
      this.reelModel.find({ $or: [{ inputVideoUrl: { $exists: true, $ne: '' } }, { outputVideoUrl: { $exists: true, $ne: '' } }] }, { inputVideoUrl: 1, outputVideoUrl: 1 }).lean().exec(),
    ]);
    const usage = new Map<string, Set<string>>();
    const addUsage = (url: string | undefined, kind: string) => {
      if (!url) return;
      const path = this.mediaPath(url);
      if (!path) return;
      const usedIn = usage.get(path) ?? new Set<string>();
      usedIn.add(kind);
      usage.set(path, usedIn);
    };
    posts.forEach((post) => {
      addUsage(post.imageUrl, 'post');
      addUsage(post.videoUrl, 'post');
    });
    reels.forEach((reel) => {
      addUsage(reel.inputVideoUrl, 'reel');
      addUsage(reel.outputVideoUrl, 'reel');
    });
    for (const asset of assets) {
      const path = this.mediaPath(String(asset.url));
      const usedIn = path ? usage.get(path) : undefined;
      asset.isUsed = Boolean(usedIn?.size);
      asset.usedIn = [...(usedIn ?? [])];
    }
    const flags = assets.length
      ? await this.flagModel.find({
        $or: assets.map((asset) => ({ folder: asset.folder, filename: asset.filename })),
      }).lean().exec()
      : [];
    const posted = new Map(flags.map((flag) => [`${flag.folder}/${flag.filename}`, flag]));
    const mediaIds = assets.map((asset) => `${asset.folder}/${asset.filename}`);
    const mediaPosts = mediaIds.length
      ? await this.mediaPostModel.find({ mediaId: { $in: mediaIds } }).sort({ postedAt: -1 }).lean().exec()
      : [];
    const postsByMedia = new Map<string, typeof mediaPosts>();
    for (const post of mediaPosts) postsByMedia.set(post.mediaId, [...(postsByMedia.get(post.mediaId) ?? []), post]);
    const deliveries = assets.length
      ? await this.deliveryModel.find({
        $or: assets.map((asset) => ({ folder: asset.folder, filename: asset.filename })),
      }).select('folder filename leadId').lean().exec()
      : [];
    const sentTo = new Map<string, string[]>();
    for (const delivery of deliveries) {
      const key = `${delivery.folder}/${delivery.filename}`;
      const leads = sentTo.get(key) ?? [];
      leads.push(delivery.leadId);
      sentTo.set(key, leads);
    }
    for (const asset of assets) {
      const flag = posted.get(`${asset.folder}/${asset.filename}`);
      asset.posted = flag?.posted === true;
      asset.library = flag?.library ?? 'social';
      asset.allowRepost = flag?.allowRepost === true;
      asset.uploadedBy = flag?.uploadedBy;
      asset.uploadedByLabel = flag?.uploadedByLabel;
      asset.postedByLabel = flag?.actorLabel;
      const posts = postsByMedia.get(`${asset.folder}/${asset.filename}`) ?? [];
      asset.postCount = posts.length;
      asset.postedByLabel = posts[0]?.userLabel ?? flag?.actorLabel;
      asset.postedByUserIds = posts.map((post) => post.userId);
      asset.postedAt = flag?.postedAt ?? null;
      asset.postUrl = flag?.postUrl ?? null;
      asset.channel = flag?.channel ?? null;
      asset.sentToLeadIds = sentTo.get(`${asset.folder}/${asset.filename}`) ?? [];
    }
    assets.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return { folders, assets };
  }

  async describe(file: StoredFile, library: 'social' | 'gui_khach', actor: Actor) {
    const relativePath = relative(this.storageRoot, file.path);
    const folder = relativePath.split(sep).slice(0, 3).join('/');
    const asset = this.toAsset(file, folder);
    await this.flagModel.findOneAndUpdate(
      { folder, filename: asset.filename },
      { $set: { library, uploadedBy: actor.id, uploadedByLabel: actor.label } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).exec();
    await this.audit.record({ action: 'media.upload', actor, targetType: 'media', targetId: `${folder}/${asset.filename}`, metadata: { library, size: file.size } });
    return { ...asset, library, uploadedBy: actor.id, uploadedByLabel: actor.label };
  }

  async deleteAsset(folder: string, filename: string, actor: Actor) {
    this.assertAssetPath(folder, filename);
    const target = resolve(this.storageRoot, folder, filename);
    try {
      await unlink(target);
      await this.flagModel.deleteOne({ folder, filename }).exec();
      await this.audit.record({ action: 'media.delete', actor, targetType: 'media', targetId: `${folder}/${filename}` });
      return { deleted: true, folder, filename };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') {
        throw new NotFoundException('Không tìm thấy file trong Khu lưu trữ.');
      }
      throw error;
    }
  }

  private async getFolders() {
    const years = await readdir(this.storageRoot, { withFileTypes: true }).catch(() => []);
    const folders = [];
    for (const year of years.filter((entry) => entry.isDirectory() && /^\d{4}$/.test(entry.name))) {
      const months = await readdir(join(this.storageRoot, year.name), { withFileTypes: true }).catch(() => []);
      const monthFolders = [];
      for (const month of months.filter((entry) => entry.isDirectory() && /^\d{2}$/.test(entry.name))) {
        const days = await readdir(join(this.storageRoot, year.name, month.name), { withFileTypes: true }).catch(() => []);
        const dayNames = days.filter((entry) => entry.isDirectory() && /^\d{2}$/.test(entry.name)).map((entry) => entry.name).sort();
        if (dayNames.length) monthFolders.push({ month: month.name, days: dayNames });
      }
      if (monthFolders.length) folders.push({ year: year.name, months: monthFolders });
    }
    return folders.sort((a, b) => b.year.localeCompare(a.year));
  }

  private toAsset(file: StoredFile, folder: string) {
    const publicBase = (this.config.get<string>('PUBLIC_API_URL') ?? `http://localhost:${this.config.get<number>('PORT', 3000)}`).replace(/\/$/, '');
    const safeFolder = folder.split('/').map(encodeURIComponent).join('/');
    const safeFilename = encodeURIComponent(basename(file.filename));
    const filename = basename(file.filename);
    const generatedSuffix = /-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\.)/i;
    return {
      filename,
      originalName: file.originalname ?? filename.replace(generatedSuffix, ''),
      mimeType: file.mimetype,
      kind: file.mimetype.startsWith('image/') ? 'image' : 'video',
      size: file.size,
      folder,
      url: `/backend/uploads/${safeFolder}/${safeFilename}`,
      publicUrl: `${publicBase}/uploads/${safeFolder}/${safeFilename}`,
      createdAt: (file.createdAt ?? new Date()).toISOString(),
      extension: extname(file.filename).toLowerCase(),
      isUsed: false,
      usedIn: [] as string[],
      posted: false,
    };
  }

  async markPosted(
    folder: string,
    filename: string,
    posted: boolean,
    actor: Actor,
    details?: { postUrl?: string; postedAt?: string; channel?: string },
  ) {
    this.assertAssetPath(folder, filename);
    const target = resolve(this.storageRoot, folder, filename);
    const fileStat = await stat(target).catch(() => null);
    if (!fileStat?.isFile()) throw new NotFoundException('Không tìm thấy file trong Khu lưu trữ.');
    const postedAt = details?.postedAt ? new Date(details.postedAt) : new Date();
    const user = posted && actor.kind === 'user' ? await this.userModel.findById(actor.id).select('name').lean().exec() : null;
    const actorLabel = user?.name?.trim() || actor.label;
    if (posted && Number.isNaN(postedAt.getTime())) throw new BadRequestException('Thời điểm đăng không hợp lệ');
    if (posted) {
      const flagBefore = await this.flagModel.findOne({ folder, filename }).lean().exec();
      const mediaId = `${folder}/${filename}`;
      const priorPosts = await this.mediaPostModel.find({ mediaId }).lean().exec();
      const priorUsers = new Set(priorPosts.map((item) => item.userId));
      const alreadyPostedByActor = priorUsers.has(actor.id) || Boolean(flagBefore?.posted && priorPosts.length === 0 && flagBefore.actorId === actor.id);
      if (!canMarkMediaPosted(Boolean(flagBefore?.allowRepost), priorPosts.length, alreadyPostedByActor, flagBefore?.posted === true)) {
        throw new ConflictException(flagBefore?.allowRepost ? 'Bạn đã đăng media này rồi.' : 'Media đã được đăng; Admin cần bật cho phép đăng trùng.');
      }
      await this.mediaPostModel.create({ mediaId, userId: actor.id, userLabel: actorLabel, postedAt, postUrl: details?.postUrl?.trim() || undefined });
    }
    const flag = await this.flagModel.findOneAndUpdate(
      { folder, filename },
      posted
        ? {
          $set: {
            posted: true,
            postedAt,
            postUrl: details?.postUrl?.trim() || undefined,
            channel: details?.channel,
            actorType: actor.kind,
            actorId: actor.id,
            actorLabel,
          },
        }
        : { $set: { posted: false, actorType: actor.kind, actorId: actor.id }, $unset: { postedAt: 1, postUrl: 1, channel: 1 } },
      { upsert: true, new: true, setDefaultsOnInsert: true },
    ).exec();
    if (posted) await this.audit.record({ action: 'media.mark_posted', actor, targetType: 'media', targetId: `${folder}/${filename}`, metadata: { postedAt: postedAt.toISOString(), postUrl: details?.postUrl ?? null } });
    return {
      folder,
      filename,
      posted: flag.posted,
      postedAt: flag.postedAt ?? null,
      postUrl: flag.postUrl ?? null,
      channel: flag.channel ?? null,
    };
  }

  async setAllowRepost(folder: string, filename: string, allowRepost: boolean, actor: Actor) {
    if (actor.role !== 'admin') throw new ForbiddenException('Chỉ Admin được cho phép đăng trùng');
    this.assertAssetPath(folder, filename);
    const flag = await this.flagModel.findOneAndUpdate({ folder, filename }, { $set: { allowRepost } }, { upsert: true, new: true, setDefaultsOnInsert: true }).exec();
    await this.audit.record({ action: 'media.allow_repost', actor, targetType: 'media', targetId: `${folder}/${filename}`, metadata: { allowRepost } });
    return { folder, filename, allowRepost: flag.allowRepost };
  }

  async assertCanSend(folder: string, filename: string, leadId: string) {
    this.assertAssetPath(folder, filename);
    const target = resolve(this.storageRoot, folder, filename);
    const fileStat = await stat(target).catch(() => null);
    if (!fileStat?.isFile()) throw new NotFoundException('Không tìm thấy file trong Khu lưu trữ.');
    const existing = await this.deliveryModel.findOne({ folder, filename, leadId }).lean().exec();
    if (existing) {
      throw new ConflictException({
        message: 'This media item was already sent to the lead',
        folder,
        filename,
        leadId,
        sentAt: existing.sentAt,
      });
    }
  }

  async recordDelivery(input: { folder: string; filename: string; leadId: string; channel: string; sentAt: Date }, actor: Actor) {
    await this.assertCanSend(input.folder, input.filename, input.leadId);
    try {
      return await this.deliveryModel.create({
        ...input,
        actorType: actor.kind,
        actorId: actor.id,
      });
    } catch (error) {
      if (typeof error === 'object' && error !== null && (error as { code?: number }).code === 11000) {
        throw new ConflictException('Tài nguyên này đã được gửi cho khách');
      }
      throw error;
    }
  }

  async deliveriesForLead(leadId: string) {
    return this.deliveryModel.find({ leadId }).sort({ sentAt: -1 }).lean().exec();
  }

  private assertAssetPath(folder: string, filename: string) {
    if (!/^\d{4}\/\d{2}\/\d{2}$/.test(folder ?? '') || !filename || basename(filename) !== filename) {
      throw new BadRequestException('Đường dẫn tài nguyên không hợp lệ.');
    }
    const target = resolve(this.storageRoot, folder, filename);
    if (!target.startsWith(`${this.storageRoot}${sep}`)) {
      throw new BadRequestException('Đường dẫn tài nguyên không hợp lệ.');
    }
  }

  private mimeType(filename: string) {
    const extension = extname(filename).toLowerCase();
    const types: Record<string, string> = {
      '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
      '.mp4': 'video/mp4', '.mov': 'video/quicktime',
    };
    return types[extension] ?? 'application/octet-stream';
  }

  private mediaPath(value: string) {
    try {
      const pathname = new URL(value, 'http://local').pathname;
      const marker = pathname.lastIndexOf('/uploads/');
      return marker >= 0 ? decodeURIComponent(pathname.slice(marker)) : '';
    } catch {
      return '';
    }
  }
}
