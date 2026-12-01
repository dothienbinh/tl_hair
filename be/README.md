# TL Hair — system of record

Ứng dụng nội bộ ghi nhận lead, follow-up và thư viện media của TL Hair. Người xem và điều khiển qua web UI. Bot bên ngoài làm việc tìm lead, nhắn tin và đăng bài, rồi ghi kết quả vào API. Ứng dụng **không** tự gọi Apify và **không** tự đăng Instagram hay WhatsApp.

Mã crawl, chấm điểm AI và publish Meta vẫn còn trong `src/`, nhưng cron và các route đó không chạy khi `AUTOMATION_ENABLED` khác `true` (mặc định `false`). Bật lại chỉ khi chủ động cần luồng cũ; lúc đó mới cần `APIFY_TOKEN`, `OPENAI_API_KEY`, `META_ACCESS_TOKEN`.

## Chạy local

```bash
cd be
cp .env.example .env
# điền ADMIN_EMAIL và ADMIN_PASSWORD trước khi chạy lần đầu
npm install
docker compose up -d
npm run start:dev
```

API mặc định: `http://localhost:3000`.

```bash
cd fe
npm install
npm run dev
```

Sales console: `http://localhost:3001`. Trình duyệt gọi API cùng origin qua rewrite `/backend` (cookie `httpOnly` `tl_session`). Có thể đổi API upstream bằng `NEXT_PUBLIC_API_URL`.

Migration chạy khi API khởi động: map trạng thái cũ, điền khóa chuẩn hóa, rồi tạo unique index. Có thể chạy riêng:

```bash
cd be
npm run migrate
```

## Biến môi trường mới

| Biến | Ý nghĩa |
| --- | --- |
| `ADMIN_EMAIL` | Email admin được tạo nếu chưa có user đó |
| `ADMIN_PASSWORD` | Mật khẩu admin lúc seed. Không commit mật khẩu thật |
| `ADMIN_NAME` | Tên hiển thị, mặc định `Admin` |
| `SESSION_TTL_HOURS` | Tuổi session, mặc định `168` |
| `SESSION_COOKIE_SECURE` | `true` khi site chạy HTTPS |
| `SESSION_COOKIE_SAMESITE` | `lax` khi UI proxy cùng site; `none` chỉ khi cookie phải cross-site |
| `AUTOMATION_ENABLED` | `false` tắt Apify, AI nội bộ và đăng Meta |

Các biến cũ (`MONGO_URI`, `FRONTEND_ORIGIN`, `APP_TIMEZONE`, `UPLOAD_DIR`, `PUBLIC_API_URL`, Redis, và khóa Apify/OpenAI/Meta) giữ nguyên. Khóa bên thứ ba để trống là đủ cho system of record.

## Người dùng và vai trò

Mật khẩu hash bằng argon2id. Đăng nhập `POST /auth/login` đặt cookie `tl_session` (`httpOnly`). `POST /auth/logout` xóa session. `GET /auth/me` trả hồ sơ hiện tại.

Mọi route khác từ chối nếu không đăng nhập và không khai báo vai trò (`401` / `403`). Admin đi được mọi route đã khai báo vai trò, nhưng API key của bot vẫn phải có đúng scope.

| Vai trò | Việc được làm |
| --- | --- |
| `admin` | Toàn bộ, gồm quản lý user và API key |
| `sales_lead` | Đọc lead, đổi trạng thái, ghi tin đã gửi/phản hồi, đặt follow-up, quản lý media và đánh dấu đã đăng |
| `lead_finder` | Tạo lead, kiểm tra trùng, bổ sung phone/WhatsApp/Instagram/website/email khi status là `new` hoặc `qualified`. Không xóa |
| `viewer` | Chỉ đọc. `phone`, `whatsapp`, `email` và số E.164 bị che trong response |

Không có API xóa lead. Kết thúc hồ sơ bằng `lost` hoặc `archived`.

```bash
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"change-me"}' \
  http://localhost:3000/auth/login
```

## Bot API

Mỗi bot có một API key, hash SHA-256 trong Mongo (secret đủ entropy nên không dùng argon2, để tra theo hash). Giá trị `tlh_...` chỉ trả về một lần lúc `POST /api-keys`. Thu hồi bằng `POST /api-keys/:id/revoke`. Key gắn một role và danh sách scope; scope phải nằm trong quyền của role đó.

Scope: `leads:create`, `leads:check`, `leads:read`, `leads:update_status`, `leads:enrich`, `messages:log`, `followups:schedule`, `media:read`, `media:upload`, `media:mark_posted`, `media:delete`, `users:manage`, `keys:manage`, `export:leads`.

Gửi key bằng `Authorization: Bearer tlh_...` hoặc `X-Api-Key`. Có header key thì cookie session không được dùng làm fallback.

### Cloudflare Access

Cloudflare Access đứng trước origin. Ứng dụng không kiểm tra và không thay thế Cloudflare. Bot không đăng nhập tương tác được, nên mỗi request phải có **cả** service token của Cloudflare **và** API key của ứng dụng:

- `CF-Access-Client-Id`
- `CF-Access-Client-Secret`
- `Authorization: Bearer tlh_...`

Người dùng trên trình duyệt vẫn qua Cloudflare Access (cookie Cloudflare) và thêm session của ứng dụng. Không mở origin ra internet công cộng mà không qua Access.

Ví dụ, sau khi admin tạo key cho bot `lead_finder` với scope `leads:create`, `leads:check`, `leads:enrich`:

```bash
API=https://tl-hair.example
CF_ID=your-cloudflare-access-client-id
CF_SECRET=your-cloudflare-access-client-secret
KEY=tlh_replace_with_the_secret_shown_once

# Kiểm tra trùng theo số, handle hoặc domain
curl -sS "$API/leads/check?phone=0901234567&instagram=@salon.name&website=https://www.example.com/path" \
  -H "CF-Access-Client-Id: $CF_ID" \
  -H "CF-Access-Client-Secret: $CF_SECRET" \
  -H "Authorization: Bearer $KEY"

# Tạo lead. 409 nếu số E.164, handle hoặc domain đã có
curl -sS "$API/leads" \
  -H "CF-Access-Client-Id: $CF_ID" \
  -H "CF-Access-Client-Secret: $CF_SECRET" \
  -H "Authorization: Bearer $KEY" \
  -H 'Content-Type: application/json' \
  -d '{"businessName":"Salon Example","phone":"0901234567","instagramUrl":"https://instagram.com/salon.name/","website":"https://www.example.com","source":"bot_maps"}'

# Bổ sung liên hệ khi lead còn new hoặc qualified
curl -sS -X PATCH "$API/leads/LEAD_ID/enrich" \
  -H "CF-Access-Client-Id: $CF_ID" \
  -H "CF-Access-Client-Secret: $CF_SECRET" \
  -H "Authorization: Bearer $KEY" \
  -H 'Content-Type: application/json' \
  -d '{"whatsapp":"+84901234567","email":"owner@example.com"}'
```

Bot `sales_lead` (scope `leads:update_status`, `messages:log`, `followups:schedule`, `media:mark_posted`):

```bash
curl -sS -X PATCH "$API/leads/LEAD_ID/status" \
  -H "CF-Access-Client-Id: $CF_ID" \
  -H "CF-Access-Client-Secret: $CF_SECRET" \
  -H "Authorization: Bearer $KEY" \
  -H 'Content-Type: application/json' \
  -d '{"status":"assigned","assignedTo":"sales@example.com"}'

curl -sS -X PATCH "$API/leads/LEAD_ID/follow-up" \
  -H "CF-Access-Client-Id: $CF_ID" \
  -H "CF-Access-Client-Secret: $CF_SECRET" \
  -H "Authorization: Bearer $KEY" \
  -H 'Content-Type: application/json' \
  -d '{"nextFollowUpAt":"2026-12-02T02:00:00.000Z"}'

curl -sS -X POST "$API/leads/LEAD_ID/messages" \
  -H "CF-Access-Client-Id: $CF_ID" \
  -H "CF-Access-Client-Secret: $CF_SECRET" \
  -H "Authorization: Bearer $KEY" \
  -H 'Content-Type: application/json' \
  -d '{"direction":"sent","channel":"whatsapp","body":"Sent outside the app","occurredAt":"2026-12-01T03:00:00.000Z"}'

curl -sS -X PATCH "$API/assets/posted" \
  -H "CF-Access-Client-Id: $CF_ID" \
  -H "CF-Access-Client-Secret: $CF_SECRET" \
  -H "Authorization: Bearer $KEY" \
  -H 'Content-Type: application/json' \
  -d '{"folder":"2026/12/01","filename":"look-1.jpg","posted":true}'
```

Local không qua Cloudflare thì bỏ hai header `CF-Access-*`.

### Endpoint chính

| Method | Endpoint | Role | Scope (bắt buộc với bot) |
| --- | --- | --- | --- |
| `POST` | `/auth/login` | public | — |
| `POST` | `/auth/logout` | public | — |
| `GET` | `/auth/me` | đã đăng nhập | — |
| `GET` | `/leads/check` | admin, lead_finder | `leads:check` |
| `POST` | `/leads` | admin, lead_finder | `leads:create` |
| `GET` | `/leads`, `/leads/:id` | mọi role | `leads:read` |
| `GET` | `/leads/follow-ups/today` | mọi role | `leads:read` |
| `GET` | `/leads/export` | admin, sales_lead | `export:leads` |
| `PATCH` | `/leads/:id/enrich` hoặc `/contact` | admin, lead_finder | `leads:enrich` |
| `PATCH` | `/leads/:id/status` | admin, sales_lead | `leads:update_status` |
| `PATCH` | `/leads/:id/follow-up` | admin, sales_lead | `followups:schedule` |
| `POST` | `/leads/:id/messages` | admin, sales_lead | `messages:log` |
| `GET` | `/assets` | admin, sales_lead, viewer | `media:read` |
| `POST` | `/assets/upload` | admin, sales_lead | `media:upload` |
| `PATCH` | `/assets/posted` | admin, sales_lead | `media:mark_posted` |
| `DELETE` | `/assets` | admin, sales_lead | `media:delete` |
| `GET/POST/PATCH` | `/users`, `/api-keys` | admin | `users:manage` hoặc `keys:manage` |

`POST /leads` nhận một lead hoặc `{ "leads": [ ... ] }`. Lô trả `created`, `duplicate`, `invalid` theo từng dòng. Một lead bị trùng trả `409` với `matches[].matchedOn`.

`assignedTo` là id hoặc email của user đang hoạt động. `source` nên do bot gửi; nếu bỏ trống thì bot được ghi `bot`, người dùng được ghi `manual`.

Ghi `direction: sent` khi status là `assigned` chuyển lead sang `contacted`. Ghi `direction: reply` khi status là `contacted` chuyển sang `replied`. Các bước khác dùng `PATCH /status`.

Luồng trạng thái: `new → qualified → assigned → contacted → replied → interested → won` hoặc `lost`. `archived` đi được từ mọi trạng thái đang mở. Admin có thể sửa lệch luồng; role khác bị `400` nếu nhảy bước. Lead không hard-delete.

## Dedupe

Chuẩn hóa trước khi so và trước khi ghi:

- Số điện thoại / WhatsApp: E.164 qua `libphonenumber`. Chỉ khi chuỗi **không** bắt đầu bằng `+` hoặc `00` thì mặc định region `VN`.
- Instagram: chữ thường, bỏ `@`, nếu là URL thì chỉ lấy handle profile (bỏ `/p/`, `/reel/`, …).
- Website: chỉ domain, bỏ `www`.

Unique index một phần trên `phoneKeys` (mảng E.164 của phone và WhatsApp), `instagramHandle`, `websiteDomain`. Lead không có các trường này không bị coi là trùng nhau. Index được tạo sau bước migration, `autoIndex` của Mongoose tắt để dữ liệu cũ được gỡ xung đột trước.

Nếu dữ liệu cũ trùng khóa, bản ghi sớm hơn giữ khóa chuẩn. Bản sau giữ nguyên số/URL gốc, bỏ khóa unique và gắn `dedupeConflict: true`. Không xóa lead.

Trạng thái cũ được map khi boot: `drafted` và `approved` → `qualified`, `converted` → `won`.

## Audit

Collection `auditlogs` ghi:

- `lead.status_change` (người và bot; `actorType` phân biệt)
- `api_key.create`, `api_key.revoke`
- `export` khi `GET /leads/export`

Metadata của key chỉ có tên và prefix, không có secret.

## Giao diện

Tối giản, để designer chỉnh sau:

- `/login`
- `/` tổng quan
- `/leads` danh sách, trạng thái, người phụ trách, follow-up
- `/follow-ups` việc đến hạn trong ngày theo `APP_TIMEZONE`
- `/assets` thư viện và cờ đã đăng
- `/admin` user và API key

## Automation cũ

`SchedulesService` và các route crawl, score, soạn tin, publish Post/Reel trả `403` với thông báo automation đang tắt, trừ khi `AUTOMATION_ENABLED=true`. Không cần xóa các service Apify, OpenAI hay Meta để giữ khả năng bật lại.
