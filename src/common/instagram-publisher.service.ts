import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import axios from 'axios';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { resolve, sep } from 'node:path';

type InstagramMediaKind = 'VIDEO' | 'REELS';

@Injectable()
export class InstagramPublisherService {
  constructor(private readonly config: ConfigService) {}

  async publishImage(imageUrl: string, caption: string) {
    if (!imageUrl) throw new Error('Chưa chọn ảnh cho Post.');
    const { accountId, token, graphUrl } = this.credentials();
    const container = await this.metaPost<{ id: string }>(`${graphUrl}/${accountId}/media`, {
      image_url: imageUrl,
      caption,
      access_token: token,
    });
    return this.publishContainer(graphUrl, accountId, token, container.id);
  }

  async publishLocalVideo(filePath: string, mediaKind: InstagramMediaKind, caption: string) {
    const { accountId, token, graphUrl, version } = this.credentials();
    const absolutePath = resolve(filePath);
    const allowedRoots = [
      resolve(process.cwd(), this.config.get<string>('UPLOAD_DIR', 'uploads')),
      resolve(process.cwd(), 'renders'),
    ];
    if (!allowedRoots.some((root) => absolutePath.startsWith(`${root}${sep}`))) {
      throw new Error('Video phải được chọn từ Khu lưu trữ.');
    }
    const file = await stat(absolutePath).catch(() => null);
    if (!file?.isFile()) throw new Error('Không tìm thấy video trong Khu lưu trữ.');

    const container = await this.metaPost<{ id: string; uri?: string }>(`${graphUrl}/${accountId}/media`, {
      media_type: mediaKind,
      upload_type: 'resumable',
      caption,
      access_token: token,
    });
    const uploadUrl = container.uri ?? `https://rupload.facebook.com/ig-api-upload/${version}/${container.id}`;
    await axios.post(uploadUrl, createReadStream(absolutePath), {
      headers: {
        Authorization: `OAuth ${token}`,
        offset: '0',
        file_size: String(file.size),
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(file.size),
      },
      maxBodyLength: Infinity,
      maxContentLength: Infinity,
      timeout: 15 * 60 * 1000,
    });

    await this.waitForContainer(graphUrl, token, container.id);
    return this.publishContainer(graphUrl, accountId, token, container.id);
  }

  private async waitForContainer(graphUrl: string, token: string, containerId: string) {
    for (let attempt = 0; attempt < 60; attempt += 1) {
      const response = await axios.get<{ status_code?: string; status?: string }>(`${graphUrl}/${containerId}`, {
        params: { fields: 'status_code', access_token: token },
        timeout: 30_000,
      });
      if (response.data.status_code === 'FINISHED') return;
      if (['ERROR', 'EXPIRED'].includes(response.data.status_code ?? '')) {
        throw new Error(response.data.status ?? `Instagram xử lý video thất bại (${response.data.status_code}).`);
      }
      await new Promise((resolveDelay) => setTimeout(resolveDelay, 5_000));
    }
    throw new Error('Instagram xử lý video quá thời gian chờ.');
  }

  private async publishContainer(graphUrl: string, accountId: string, token: string, containerId: string) {
    const result = await this.metaPost<{ id: string }>(`${graphUrl}/${accountId}/media_publish`, {
      creation_id: containerId,
      access_token: token,
    });
    return result.id;
  }

  private async metaPost<T>(url: string, data: Record<string, string>) {
    try {
      const response = await axios.post<T>(url, data, { timeout: 60_000 });
      return response.data;
    } catch (error) {
      const responseMessage = axios.isAxiosError(error) ? error.response?.data?.error?.message : undefined;
      throw new Error(responseMessage ?? (error instanceof Error ? error.message : 'Lỗi khi gọi Instagram API.'));
    }
  }

  private credentials() {
    const accountId = this.config.get<string>('INSTAGRAM_BUSINESS_ACCOUNT_ID');
    const token = this.config.get<string>('META_ACCESS_TOKEN');
    if (!accountId || !token) throw new Error('Thiếu INSTAGRAM_BUSINESS_ACCOUNT_ID hoặc META_ACCESS_TOKEN.');
    const rawVersion = this.config.get<string>('META_GRAPH_API_VERSION', 'v27.0');
    const version = rawVersion.startsWith('v') ? rawVersion : `v${rawVersion}`;
    return { accountId, token, version, graphUrl: `https://graph.facebook.com/${version}` };
  }
}

export function getUploadedAssetPath(mediaUrl: string, uploadDir = 'uploads') {
  let pathname: string;
  try {
    pathname = new URL(mediaUrl, 'http://local').pathname;
  } catch {
    throw new Error('Đường dẫn video không hợp lệ.');
  }
  const marker = pathname.lastIndexOf('/uploads/');
  if (marker < 0) throw new Error('Video phải được chọn từ Khu lưu trữ.');
  const segments = pathname.slice(marker + '/uploads/'.length).split('/').map((part) => decodeURIComponent(part));
  if (segments.length !== 4 || segments.some((part) => !part || part === '.' || part === '..')) {
    throw new Error('Đường dẫn video trong Khu lưu trữ không hợp lệ.');
  }
  const root = resolve(process.cwd(), uploadDir);
  const filePath = resolve(root, ...segments);
  if (!filePath.startsWith(`${root}${sep}`)) throw new Error('Đường dẫn video trong Khu lưu trữ không hợp lệ.');
  return filePath;
}
