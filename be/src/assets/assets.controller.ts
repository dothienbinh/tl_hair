import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  Post,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { mkdir } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { AssetsService } from './assets.service';

const MAX_FILE_SIZE = 512 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/quicktime',
]);

@Controller('assets')
export class AssetsController {
  constructor(private readonly assets: AssetsService) {}

  @Get()
  list(@Query('year') year?: string, @Query('month') month?: string, @Query('day') day?: string) {
    return this.assets.list({ year, month, day });
  }

  @Post('upload')
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: async (_request, _file, callback) => {
          try {
            const timeZone = process.env.APP_TIMEZONE ?? 'Asia/Ho_Chi_Minh';
            const parts = Object.fromEntries(
              new Intl.DateTimeFormat('en-US', {
                timeZone,
                year: 'numeric',
                month: '2-digit',
                day: '2-digit',
              }).formatToParts(new Date()).map(({ type, value }) => [type, value]),
            );
            const destination = resolve(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads', parts.year, parts.month, parts.day);
            await mkdir(destination, { recursive: true });
            callback(null, destination);
          } catch (error) {
            callback(error as Error, '');
          }
        },
        filename: (_request, file, callback) => {
          const name = file.originalname
            .replace(extname(file.originalname), '')
            .normalize('NFKD')
            .replace(/[^a-zA-Z0-9_-]+/g, '-')
            .replace(/^-+|-+$/g, '')
            .slice(0, 70) || 'asset';
          callback(null, `${name}-${randomUUID()}${extname(file.originalname).toLowerCase()}`);
        },
      }),
      limits: { fileSize: MAX_FILE_SIZE },
      fileFilter: (_request, file, callback) => {
        const extension = extname(file.originalname).toLowerCase();
        const mimeMatchesExtension =
          (file.mimetype === 'image/jpeg' && ['.jpg', '.jpeg'].includes(extension))
          || (file.mimetype === 'image/png' && extension === '.png')
          || (file.mimetype === 'image/webp' && extension === '.webp')
          || (file.mimetype === 'video/mp4' && extension === '.mp4')
          || (file.mimetype === 'video/quicktime' && extension === '.mov');
        if (!ALLOWED_MIME_TYPES.has(file.mimetype) || !mimeMatchesExtension) {
          callback(new BadRequestException('Chỉ hỗ trợ ảnh JPG, PNG, WebP và video MP4, MOV.'), false);
          return;
        }
        callback(null, true);
      },
    }),
  )
  upload(@UploadedFile() file: {
    filename: string;
    originalname: string;
    mimetype: string;
    size: number;
    path: string;
  }) {
    if (!file) throw new BadRequestException('Vui lòng chọn một ảnh hoặc video để tải lên.');
    return this.assets.describe(file);
  }

  @Delete()
  delete(@Query('folder') folder: string, @Query('filename') filename: string) {
    return this.assets.deleteAsset(folder, filename);
  }
}
