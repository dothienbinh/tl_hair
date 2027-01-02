# TL Hair Outreach Automation MVP

> **Trạng thái tài liệu:** Đây là bản thiết kế/roadmap ban đầu, không phải mô tả hoàn toàn chính xác về source hiện tại. README backend và `fe/FRONTEND_EXTRACTION_GUIDE.md` là hướng dẫn vận hành theo implementation mới nhất. Phần dưới đây giữ lại các đề xuất kiến trúc để tham khảo.

## Current implementation (2026-11)

- Lead được crawl/import, chấm điểm và lưu trong MongoDB. Hồ sơ khách hàng hỗ trợ cập nhật `phone` và `instagramUrl` qua `PATCH /leads/:id/contact`.
- Outreach hiện đi theo luồng **AI draft → chỉnh sửa/lưu → duyệt → gửi thủ công ngoài ứng dụng → đánh dấu đã gửi**.
- `PATCH /outreach/:id/mark-sent` chỉ đổi trạng thái và ghi thời điểm liên hệ. Không có kết nối gửi DM tự động qua Instagram hoặc WhatsApp.
- Khu lưu trữ (`/assets`) giữ file ảnh/video trên backend theo `uploads/YYYY/MM/DD`; MongoDB chỉ lưu URL tham chiếu trong Post/Reel. Nội dung & Reels có thư viện chọn media, cờ tài nguyên đã dùng, xem trước ảnh/video và xóa bản nháp có xác nhận.
- Video Post/Reel từ Khu lưu trữ được upload binary trực tiếp từ backend lên Meta; Post ảnh cần URL công khai. `PUBLIC_API_URL` tạo URL ảnh public khi dùng Instagram Graph API.
- Cron hiện có: 01:00 crawl lead, 03:00 chấm điểm lead mới, 04:00 tạo message draft, 09:00 tạo Reel draft, 10:00 tạo post draft và kiểm tra hàng chờ nội dung mỗi giờ đúng giờ tròn. Chỉ nội dung đã duyệt và đến lịch mới được đăng. Múi giờ lấy từ `APP_TIMEZONE` (mặc định `Asia/Ho_Chi_Minh`).
- Các phần mô tả tự động gửi DM, follow-up hoặc phân bổ cố định số lượng tin bên dưới là mục tiêu thiết kế, chưa phải hành vi của ứng dụng hiện tại.

## Project Goal

Build an AI-powered outreach automation system for:

- Hair extension technicians
- Hair salons
- Hair extension suppliers

Target markets:

- US
- UK
- EU
- Canada

Main channels:

- Instagram
- WhatsApp

Main objectives:

1. Automatically collect leads daily
2. AI qualify and score leads
3. AI generate outreach messages
4. Human approval workflow
5. Daily outreach management
6. Instagram posting automation
7. Future AI sales assistant

---

# Business Context

## Brand

Instagram:

https://www.instagram.com/tlhair_factory_vietnam/

Products:

- Bulk hair
- Weft hair
- Tape-in
- Keratin
- Clip-in
- Closures
- Frontals

Pricing strategy:

### US / UK / EU / Canada

Use:

- USD per KG pricing

### Africa market

Use:

- USD per 100 gram pricing

---

# System Architecture

```txt
Apify
↓
NestJS Cron Jobs
↓
MongoDB
↓
AI Services
↓
MongoDB-backed Sales Console
↓
Instagram / WhatsApp Outreach
```

---

# Recommended Tech Stack

## Backend

- NestJS
- MongoDB
- Redis
- BullMQ

## AI

- OpenAI API or Claude API

## Crawling

- Apify Google Maps Actor

## Storage

- MongoDB (system of record)

## Posting

- Instagram Graph API

## Infrastructure

- Docker
- Local PC running 24/24

---

# Development Phases

## Phase 1 — MVP

Build:

- Lead crawling
- AI lead scoring
- AI message generation
- MongoDB-backed sales console and approval workflow
- Manual sending workflow
- Instagram post scheduling

DO NOT build yet:

- React dashboard
- Full auto DM
- AI chatbot
- Analytics dashboard

Focus only on:

- lead quality
- reply rate
- real customers

---

# Local Infrastructure Setup

## Required Software

Install:

- Docker Desktop
- NodeJS 20+
- VS Code
- Git
- MongoDB Compass

---

# Create NestJS Project

```bash
nest new tl-hair-outreach
cd tl-hair-outreach
```

---

# Install Dependencies

```bash
npm i @nestjs/config
npm i @nestjs/mongoose mongoose
npm i @nestjs/schedule
npm i bullmq ioredis
npm i axios
npm i openai
npm i apify-client
npm i class-validator class-transformer
```

---

# Generate Modules

```bash
nest g module leads
nest g service leads
nest g controller leads

nest g module ai
nest g service ai

nest g module apify
nest g service apify

nest g module sheets
nest g service sheets

nest g module outreach
nest g service outreach
nest g controller outreach

nest g module posts
nest g service posts
nest g controller posts
```

---

# Docker Setup

## docker-compose.yml

```yml
services:
  mongo:
    image: mongo:7
    container_name: tl-hair-mongo
    restart: always
    ports:
      - "27017:27017"
    volumes:
      - mongo_data:/data/db

  redis:
    image: redis:7
    container_name: tl-hair-redis
    restart: always
    ports:
      - "6379:6379"

volumes:
  mongo_data:
```

Run:

```bash
docker compose up -d
```

---

# Environment Variables

Create `.env`

```env
PORT=3000

MONGO_URI=mongodb://localhost:27017/tl-hair-outreach

OPENAI_API_KEY=

APIFY_TOKEN=
APIFY_GOOGLE_MAPS_ACTOR_ID=


INSTAGRAM_BUSINESS_ACCOUNT_ID=
META_ACCESS_TOKEN=

REDIS_HOST=localhost
REDIS_PORT=6379
```

---

# Suggested Project Structure

```txt
src/
├── ai/
├── apify/
├── common/
├── configs/
├── leads/
├── outreach/
├── posts/
├── schedules/
├── sheets/
├── shared/
└── utils/
```

---

# MongoDB Schema

## Lead Schema

Create:

```txt
src/leads/schemas/lead.schema.ts
```

```ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ timestamps: true })
export class Lead {
  @Prop()
  businessName: string;

  @Prop()
  country: string;

  @Prop()
  city: string;

  @Prop()
  type: string;

  @Prop()
  instagramUrl: string;

  @Prop()
  whatsapp: string;

  @Prop()
  website: string;

  @Prop()
  source: string;

  @Prop({ default: 0 })
  score: number;

  @Prop({ default: 'new' })
  status: string;

  @Prop()
  priceType: string;

  @Prop()
  messageDraft: string;

  @Prop()
  note: string;

  @Prop()
  lastContactedAt: Date;
}

export const LeadSchema = SchemaFactory.createForClass(Lead);
```

---

# Lead Status Flow

```txt
new
↓
qualified
↓
drafted
↓
approved
↓
contacted
↓
replied
↓
interested
↓
converted
```

---

# Proposed Daily Workflow (design target)

Phần workflow dưới đây là đề xuất trong bản thiết kế ban đầu. Lịch cron đang chạy thực tế được liệt kê trong mục **Current implementation**.

## 01:00 — Crawl Leads (proposed)

System:

- Calls Apify Actor
- Crawls Google Maps
- Imports leads into MongoDB

---

## 02:00 — Deduplicate Leads (proposed)

Deduplicate using:

- website
- instagram_url
- whatsapp
- phone number

---

## 03:00 — AI Lead Qualification (proposed)

AI automatically:

- classifies business type
- scores lead quality
- determines pricing type
- determines outreach angle

---

## 04:00 — AI Message Generation (draft only in current implementation)

AI creates:

- Instagram DM
- WhatsApp message
- Follow-up messages

---

## 08:00 — Generate Daily Outreach Queue (proposed; no scheduled job currently)

System creates:

```txt
50 leads/day
```

Suggested distribution:

```txt
20 Instagram DMs
20 WhatsApp
10 Follow-ups
```

---

## 10:00 — Generate Instagram Posts

AI generates:

- caption
- hashtags
- post ideas

---

## 19:00 — Publish Instagram Post (content publish cron exists; see current implementation)

System:

- checks approved posts
- publishes via Instagram Graph API
- saves publish log

---

# Apify Integration

## Install

```bash
npm i apify-client
```

---

## Example Service

```ts
import { ApifyClient } from 'apify-client';

const client = new ApifyClient({
  token: process.env.APIFY_TOKEN,
});

const run = await client
  .actor(process.env.APIFY_GOOGLE_MAPS_ACTOR_ID)
  .call({
    searchStringsArray: [
      'hair extension salon in New York',
      'hair extension supplier in London',
      'hair extension technician in Toronto',
    ],
    maxCrawledPlacesPerSearch: 50,
    language: 'en',
  });

const { items } = await client
  .dataset(run.defaultDatasetId)
  .listItems();
```

---

# MongoDB-backed Sales Console

MongoDB is the source of truth for leads, message drafts, approval status, posts, and Reels. The sales console reads and updates those records directly.

---

# AI Prompt Templates

## Lead Qualification Prompt

```txt
You are a B2B sales assistant for a Vietnamese human hair factory.

Analyze this lead and return:
- business type
- lead quality score from 1-100
- likely market
- best outreach angle
- correct pricing type

Lead:
{{lead_data}}
```

---

## Outreach Message Prompt

```txt
Generate a short professional Instagram outreach message for a hair salon.

Requirements:
- friendly
- not spammy
- max 80 words
- mention Vietnamese human hair factory
- ask a soft question
```

---

# Example Outreach Message

```txt
Hi, I found your salon page and really like your hair work.

We are TL Hair Vietnam, a direct Vietnamese human hair factory supplying bulk hair, weft, tape-in, keratin, clip-in, closures and frontals.

Do you currently buy hair extensions for your salon or clients?
```

---

# Instagram Posting Workflow

## Daily Process

```txt
AI generates post
↓
User reviews in sheet
↓
Status = approved
↓
Cron publishes at 19:00
```

---

# Instagram Content Strategy

## Monday

- Bulk hair
- Raw Vietnamese hair

## Tuesday

- Weft hair

## Wednesday

- Tape-in / Keratin / Clip-in

## Thursday

- Closure / Frontal

## Friday

- Factory process
- Packaging

## Saturday

- Customer feedback
- Before / After

## Sunday

- Price list CTA
- Catalog CTA

---

# AI Trend Vibe Music Automation

## Goal

Build a safe 100% automated music workflow without downloading copyrighted Instagram/TikTok trending songs directly.

Instead of copying trend audio, the system will:

```txt
Detect trending content vibe
↓
Map vibe to royalty-free music library
↓
Pick a commercial-safe track
↓
Render video with FFmpeg
↓
Publish Reel through Instagram Graph API
```

This keeps the workflow:

- automated
- safer for business account
- lower copyright risk
- scalable

---

## Music Sources

Recommended safe sources:

- Meta Sound Collection
- Pixabay Music
- Epidemic Sound
- Artlist
- Local purchased music library

Do not auto-download commercial trending music from Instagram/TikTok for business use.

---

## New Modules

Generate additional modules:

```bash
nest g module music
nest g service music
nest g controller music

nest g module reels
nest g service reels
nest g controller reels

nest g module trend
nest g service trend
nest g controller trend
```

---

## Music Track Schema

Create:

```txt
src/music/schemas/music-track.schema.ts
```

```ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ timestamps: true })
export class MusicTrack {
  @Prop({ required: true })
  title: string;

  @Prop()
  artist: string;

  @Prop({ required: true })
  fileUrl: string;

  @Prop()
  localPath: string;

  @Prop({ default: 'royalty_free' })
  licenseType: string;

  @Prop()
  source: string; // meta_sound_collection, pixabay, epidemic_sound, artlist, local

  @Prop({ type: [String], default: [] })
  vibes: string[]; // luxury, beauty, transformation, factory, clean, elegant

  @Prop({ type: [String], default: [] })
  productTags: string[]; // bulk_hair, weft, tape_in, keratin, clip_in, closure, frontal

  @Prop({ default: true })
  commercialSafe: boolean;

  @Prop({ default: 0 })
  durationSeconds: number;

  @Prop({ default: true })
  active: boolean;
}

export const MusicTrackSchema = SchemaFactory.createForClass(MusicTrack);
```

---

## Trend Sample Schema

Create:

```txt
src/trend/schemas/trend-sample.schema.ts
```

```ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ timestamps: true })
export class TrendSample {
  @Prop({ required: true })
  sourceUrl: string;

  @Prop()
  platform: string; // instagram, tiktok, youtube_shorts

  @Prop({ type: [String], default: [] })
  hashtags: string[];

  @Prop()
  caption: string;

  @Prop()
  productTopic: string;

  @Prop()
  detectedVibe: string; // luxury, beauty, transformation, factory, clean, elegant

  @Prop({ default: 0 })
  likes: number;

  @Prop({ default: 0 })
  comments: number;

  @Prop({ default: 0 })
  views: number;

  @Prop({ default: 0 })
  trendScore: number;
}

export const TrendSampleSchema = SchemaFactory.createForClass(TrendSample);
```

---

## Reel Render Schema

Create:

```txt
src/reels/schemas/reel-render.schema.ts
```

```ts
import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';

@Schema({ timestamps: true })
export class ReelRender {
  @Prop({ required: true })
  product: string;

  @Prop()
  vibe: string;

  @Prop()
  inputVideoUrl: string;

  @Prop()
  inputVideoPath: string;

  @Prop()
  musicTrackId: string;

  @Prop()
  outputVideoPath: string;

  @Prop()
  outputVideoUrl: string;

  @Prop()
  caption: string;

  @Prop({ type: [String], default: [] })
  hashtags: string[];

  @Prop({ default: 'draft' })
  status: string; // draft, rendered, pending_review, approved, posted, failed

  @Prop()
  scheduledAt: Date;

  @Prop()
  postedAt: Date;

  @Prop()
  instagramPostId: string;

  @Prop()
  errorMessage: string;
}

export const ReelRenderSchema = SchemaFactory.createForClass(ReelRender);
```

---

## Vibe Categories

Use these initial vibe categories:

```txt
luxury
beauty
transformation
factory
clean
soft_feminine
premium_salon
wholesale_supplier
before_after
packaging
```

---

## Product To Vibe Mapping

```ts
const PRODUCT_VIBE_MAP = {
  bulk_hair: ['luxury', 'premium_salon', 'wholesale_supplier'],
  weft: ['beauty', 'transformation', 'premium_salon'],
  tape_in: ['beauty', 'soft_feminine', 'premium_salon'],
  keratin: ['beauty', 'transformation'],
  clip_in: ['soft_feminine', 'before_after'],
  closure: ['transformation', 'beauty'],
  frontal: ['transformation', 'before_after'],
  factory_process: ['factory', 'clean', 'wholesale_supplier'],
  packaging: ['clean', 'factory', 'wholesale_supplier'],
};
```

---

## AI Trend Vibe Detection Prompt

```txt
You are a social media strategist for a Vietnamese human hair factory.

Analyze this trend sample and detect its content vibe.

Return JSON only:
{
  "detectedVibe": "luxury | beauty | transformation | factory | clean | soft_feminine | premium_salon | wholesale_supplier | before_after | packaging",
  "reason": "short explanation",
  "recommendedProduct": "bulk_hair | weft | tape_in | keratin | clip_in | closure | frontal | factory_process | packaging",
  "trendScore": 1-100
}

Trend sample:
{{trend_sample}}
```

---

## Music Matching Prompt

```txt
You are selecting royalty-free music for an Instagram Reel for a Vietnamese human hair factory.

Choose the best music track based on:
- product
- detected vibe
- target customer
- commercial safety

Return JSON only:
{
  "selectedMusicTrackId": "...",
  "reason": "...",
  "volume": 0.15-0.35
}

Product:
{{product}}

Detected vibe:
{{vibe}}

Available tracks:
{{music_tracks}}
```

---

## FFmpeg Render Command

Use FFmpeg to merge safe music into video:

```bash
ffmpeg -i input.mp4 -i music.mp3 \
-filter_complex "[1:a]volume=0.25[a1]" \
-map 0:v -map "[a1]" \
-shortest -c:v copy -c:a aac output.mp4
```

If the source video already has original sound and you want to keep it lightly:

```bash
ffmpeg -i input.mp4 -i music.mp3 \
-filter_complex "[0:a]volume=0.4[a0];[1:a]volume=0.2[a1];[a0][a1]amix=inputs=2:duration=shortest[aout]" \
-map 0:v -map "[aout]" \
-shortest -c:v copy -c:a aac output.mp4
```

---

## Music Automation Flow

```txt
Cron 09:00
→ collect trend samples by hashtag
→ AI detects trend vibe
→ choose product topic for today
→ find matching royalty-free track
→ render Reel with FFmpeg
→ generate caption and hashtags
→ save content and approval status to MongoDB
→ user approves
→ publish approved Reel at 19:00
```

---

## Hashtags For Trend Collection

Use these hashtags:

```txt
#hairextensions
#vietnamesehair
#hairvendor
#hairvendors
#hairextensionsupplier
#bulkhairextensions
#wefthair
#tapeinhairextensions
#keratinhairextensions
#lacefrontal
#hairfactory
#rawvietnamesehair
```

---

## New APIs

## Music

```txt
POST /music/import
GET /music
GET /music/by-vibe/:vibe
PATCH /music/:id/disable
```

---

## Trend

```txt
POST /trend/collect
POST /trend/detect-vibe
GET /trend/top
```

---

## Reels

```txt
POST /reels/generate-daily
POST /reels/render/:id
PATCH /reels/:id/approve
POST /reels/publish-approved
GET /reels/today
```

---

## Implementation Notes

- Never auto-use copyrighted trend audio for business posts.
- Use trend samples only to detect style/vibe.
- Use royalty-free or commercial-safe music for final rendered video.
- Keep user approval before posting during MVP.
- Store all rendered videos locally and optionally upload to Cloudinary/S3 for public URL.

---

# Future Features

## Phase 2

- BullMQ queues
- Auto follow-up
- Full CRM dashboard

---

## Phase 3

- WhatsApp Business API
- Instagram DM automation
- AI reply assistant

---

## Phase 4

- AI sales assistant
- Catalog recommendation engine
- Multi-language outreach
- Voice AI assistant

---

# Recommended MVP APIs

## Leads

```txt
POST /leads
POST /leads/score
GET /leads
```

---

## Outreach

```txt
POST /outreach/generate-daily-list
POST /outreach/generate-message/:leadId
PATCH /outreach/:id/approve
PATCH /outreach/:id/mark-sent
```

`POST /leads/:id/quotes/:quoteId/mark-sent` (and `/api/leads/:id/quotes/:quoteId/mark-sent`) is idempotent: repeated or concurrent calls return the existing sent state with HTTP 200 and create at most one conversation log row. Optional `body`/`content` and `templateId` values are saved with that outbound log entry; an omitted message keeps the existing default text.

---

## Posts

```txt
POST /posts/generate-daily
PATCH /posts/:id/approve
POST /posts/publish-approved
GET /posts/today
```

---

# Recommended Priorities

Build in this exact order:

1. MongoDB setup
2. Lead schema
3. Apify integration
4. AI scoring
5. MongoDB-backed approval dashboard
6. Outreach generation
7. Instagram posting

DO NOT overbuild.

Goal of MVP:

```txt
Get qualified leads
Get replies
Get customers
```

Everything else can come later.

