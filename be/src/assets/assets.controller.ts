import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Patch,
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
import { CurrentActor } from '../auth/current-actor.decorator';
import { Roles, Scopes } from '../auth/decorators';
import type { Actor } from '../auth/roles';
import { AssetsService } from './assets.service';
import { MarkPostedDto } from './dto/mark-posted.dto';
import { SetAllowRepostDto } from './dto/set-allow-repost.dto';

const MAX_FILE_SIZE = 512 * 1024 * 1024;
const ALLOWED_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'video/mp4',
  'video/quicktime',
]);

@Controller('assets')
@Roles('admin', 'sales_lead', 'viewer')
@Scopes('media:read')
export class AssetsController {
  constructor(private readonly assets: AssetsService) {}

  @Get()
  list(@Query('year') year?: string, @Query('month') month?: string, @Query('day') day?: string) {
    return this.assets.list({ year, month, day });
  }

  @Patch('posted')
  @Roles('admin', 'sales_lead')
  @Scopes('media:mark_posted')
  markPosted(@Body() body: MarkPostedDto, @CurrentActor() actor: Actor) {
    return this.assets.markPosted(body.folder, body.filename, body.posted, actor, {
      postUrl: body.postUrl,
      postedAt: body.postedAt,
      channel: body.channel,
    });
  }

  @Patch('allow-repost')
  @Roles('admin')
  @Scopes('media:mark_posted')
  allowRepost(@Body() body: SetAllowRepostDto, @CurrentActor() actor: Actor) {
    return this.assets.setAllowRepost(body.folder, body.filename, body.allowRepost, actor);
  }

  @Post('upload')
  @Roles('admin', 'sales_lead')
  @Scopes('media:upload')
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
  }, @Body('library') library: string | undefined, @CurrentActor() actor: Actor) {
    if (!file) throw new BadRequestException('Vui lòng chọn một ảnh hoặc video để tải lên.');
    const selectedLibrary = library ?? 'social';
    if (selectedLibrary !== 'social' && selectedLibrary !== 'gui_khach') {
      throw new BadRequestException('Thư viện media không hợp lệ.');
    }
    return this.assets.describe(file, selectedLibrary, actor);
  }

  @Delete()
  @Roles('admin', 'sales_lead')
  @Scopes('media:delete')
  delete(@Query('folder') folder: string, @Query('filename') filename: string, @CurrentActor() actor: Actor) {
    return this.assets.deleteAsset(folder, filename, actor);
  }
}

@Controller('api/assets')
@Roles('admin', 'sales_lead')
@Scopes('media:write')
export class AssetsApiAliasController {
  constructor(private readonly assets: AssetsService) {}
  @Get()
  list(@Query('year') year?: string, @Query('month') month?: string, @Query('day') day?: string) { return this.assets.list({ year, month, day }); }
  @Patch('posted')
  markPosted(@Body() body: MarkPostedDto, @CurrentActor() actor: Actor) {
    return this.assets.markPosted(body.folder, body.filename, body.posted, actor, { postUrl: body.postUrl, postedAt: body.postedAt, channel: body.channel });
  }
}
