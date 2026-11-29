import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { PostItem } from '../posts/schemas/post-item.schema';
import { ReelRender } from '../reels/schemas/reel-render.schema';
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

@Injectable()
export class AssetsService {
  private readonly storageRoot: string;

  constructor(
    private readonly config: ConfigService,
    @InjectModel(PostItem.name) private readonly postModel: Model<PostItem>,
    @InjectModel(ReelRender.name) private readonly reelModel: Model<ReelRender>,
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
    assets.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    return { folders, assets };
  }

  describe(file: StoredFile) {
    const relativePath = relative(this.storageRoot, file.path);
    const folder = relativePath.split(sep).slice(0, 3).join('/');
    return this.toAsset(file, folder);
  }

  async deleteAsset(folder: string, filename: string) {
    if (!/^\d{4}\/\d{2}\/\d{2}$/.test(folder ?? '') || !filename || basename(filename) !== filename) {
      throw new BadRequestException('Đường dẫn tài nguyên không hợp lệ.');
    }
    const target = resolve(this.storageRoot, folder, filename);
    if (!target.startsWith(`${this.storageRoot}${sep}`)) {
      throw new BadRequestException('Đường dẫn tài nguyên không hợp lệ.');
    }
    try {
      await unlink(target);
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
      url: `${publicBase}/uploads/${safeFolder}/${safeFilename}`,
      createdAt: (file.createdAt ?? new Date()).toISOString(),
      extension: extname(file.filename).toLowerCase(),
      isUsed: false,
      usedIn: [] as string[],
    };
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
