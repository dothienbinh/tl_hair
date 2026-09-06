# TL Hair Outreach Automation MVP

Backend MVP được tạo dựa trên file `tl_hair_outreach_mvp_full_architecture_guide.md`.

## Bao Gồm

- NestJS API
- MongoDB schema cho leads, posts, music tracks, trend samples và reel renders
- Import lead từ Apify Google Maps, có fallback demo local khi chưa cấu hình API key
- AI qualification cho lead, tạo outreach message, nhận diện trend vibe và tạo caption
- Adapter ghi dữ liệu vào Google Sheet, có fallback in-memory local
- Adapter publish Instagram post/Reel, có mock fallback khi thiếu Meta credentials
- Cron jobs bám theo workflow hằng ngày của MVP
- Docker Compose cho MongoDB và Redis

## Chạy Local

```bash
cp .env.example .env
npm install
docker compose up -d
npm run start:dev
```

API sẽ chạy tại:

```txt
http://localhost:3000
```

## Endpoint Hữu Ích

### Leads

```txt
POST /leads/import-from-sheet
POST /leads/crawl
POST /leads/score
GET  /leads
```

Ví dụ import lead:

```bash
curl -X POST http://localhost:3000/leads/import-from-sheet \
  -H "Content-Type: application/json" \
  -d '{"leads":[{"businessName":"Demo Salon","country":"US","city":"New York","website":"https://demo.test","type":"hair salon"}]}'
```

### Outreach

```txt
POST  /outreach/generate-daily-list
POST  /outreach/generate-message/:leadId
PATCH /outreach/:id/approve
PATCH /outreach/:id/mark-sent
```

### Posts

```txt
POST  /posts/generate-daily
PATCH /posts/:id/approve
POST  /posts/publish-approved
GET   /posts/today
```

### Music

```txt
POST  /music/import
GET   /music
GET   /music/by-vibe/:vibe
PATCH /music/:id/disable
```

### Trend

```txt
POST /trend/collect
POST /trend/detect-vibe
GET  /trend/top
```

### Reels

```txt
POST  /reels/generate-daily
POST  /reels/render/:id
PATCH /reels/:id/approve
POST  /reels/publish-approved
GET   /reels/today
```

## Ghi Chú

- Khi chưa có API key, app sẽ chạy ở fallback mode để có thể test các flow chính ngay trên local.
- Render Reels cần cài `ffmpeg`, đồng thời cần local video path và local music track path.
- MVP vẫn giữ bước người dùng duyệt trước khi gửi outreach hoặc publish content.
- Không dùng trực tiếp audio Instagram/TikTok có bản quyền cho automation phục vụ business.
