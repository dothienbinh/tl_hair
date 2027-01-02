import { AssetsService, canMarkMediaPosted } from './assets.service';

describe('media posting eligibility', () => {
  it('blocks an already posted item until Admin allows reposting', () => {
    expect(canMarkMediaPosted(false, 1, false)).toBe(false);
    expect(canMarkMediaPosted(false, 0, false, true)).toBe(false);
  });

  it('allows one repost per sales user after Admin enables reposting', () => {
    expect(canMarkMediaPosted(true, 1, false, true)).toBe(true);
    expect(canMarkMediaPosted(true, 1, true, true)).toBe(false);
  });

  it('allows a media item that has not been posted yet', () => {
    expect(canMarkMediaPosted(false, 0, false)).toBe(true);
  });
});

describe('media API URLs', () => {
  it('returns a web-relative URL while preserving an absolute public URL', () => {
    const service = Object.create(AssetsService.prototype) as any;
    service.config = { get: jest.fn((key: string, fallback: any) => key === 'PUBLIC_API_URL' ? 'https://api.example.test/' : fallback) };
    const asset = service.toAsset({ filename: 'photo-123.jpg', originalname: 'photo.jpg', mimetype: 'image/jpeg', size: 123, createdAt: new Date('2026-12-17') }, '2026/12/17');
    expect(asset.url).toBe('/backend/uploads/2026/12/17/photo-123.jpg');
    expect(asset.publicUrl).toBe('https://api.example.test/uploads/2026/12/17/photo-123.jpg');
  });
});
