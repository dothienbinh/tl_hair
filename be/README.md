# TL Hair — system of record

Ứng dụng nội bộ ghi nhận lead, follow-up và thư viện media của TL Hair. Người xem và điều khiển qua web UI. Bot bên ngoài làm việc tìm lead, nhắn tin và đăng bài, rồi ghi kết quả vào API. Ứng dụng **không** tự gọi Apify và **không** tự đăng Instagram hay WhatsApp.

Mã crawl, chấm điểm AI và publish Meta vẫn còn trong `src/`. Không còn cron: không có `@nestjs/schedule`, không có job nền. Các route crawl / publish chỉ trả lời khi `AUTOMATION_ENABLED=true` (mặc định `false`), và không có lịch nào gọi chúng. Bật biến đó chỉ khi chủ động cần gọi tay các route cũ; lúc đó mới cần `APIFY_TOKEN`, `OPENAI_API_KEY`, `META_ACCESS_TOKEN`.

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

Migration chạy khi API khởi động: map trạng thái cũ, điền khóa chuẩn hóa (kể cả `hasPlaceId`), rồi tạo unique index. Có thể chạy riêng:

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
| `IMPORT_RAW_MAX_BYTES` | Trần payload raw của `POST /imports`, mặc định 32MB. File lớn hơn bị từ chối; phần dưới trần được cắt chunk |
| `FIRST_CONTACT_DAILY_LIMIT` | Trần liên hệ lần đầu mỗi ngày khi không đặt riêng theo kênh. Mặc định `20`. `0` là chặn hết |
| `FIRST_CONTACT_DAILY_LIMIT_WHATSAPP` | Ghi đè trần WhatsApp. Bỏ trống thì dùng `FIRST_CONTACT_DAILY_LIMIT` |
| `FIRST_CONTACT_DAILY_LIMIT_INSTAGRAM` | Ghi đè trần Instagram |

Các biến cũ (`MONGO_URI`, `FRONTEND_ORIGIN`, `APP_TIMEZONE`, `UPLOAD_DIR`, `PUBLIC_API_URL`, Redis, và khóa Apify/OpenAI/Meta) giữ nguyên. Khóa bên thứ ba để trống là đủ cho system of record.

## Người dùng và vai trò

Mật khẩu hash bằng argon2id. Đăng nhập `POST /auth/login` đặt cookie `tl_session` (`httpOnly`). `POST /auth/logout` xóa session. `GET /auth/me` trả hồ sơ hiện tại, gồm `mustChangePassword`.

User có `mustChangePassword: true` vẫn đăng nhập được, nhưng mọi route khác trả `403` với `code: "PASSWORD_CHANGE_REQUIRED"`. Hai route còn dùng được là `GET /auth/me` và `POST /auth/change-password` (cùng logout vì route đó public). UI chuyển sang `/change-password`.

`POST /auth/change-password` cần mật khẩu hiện tại và mật khẩu mới. Mật khẩu mới phải dài ít nhất 10 ký tự, khác mật khẩu hiện tại, và không nằm trong danh sách quá phổ biến (`password`, `123456`, `password123`, …). Thành công thì xóa `mustChangePassword` và hủy mọi session khác của user đó; session đang dùng để đổi mật khẩu vẫn còn.

Admin đặt lại mật khẩu bằng `POST /users/:id/reset-password` với `{ "password" }`. Mật khẩu tạm không bị chính sách 10 ký tự chặn. API đặt `mustChangePassword=true` và xóa mọi session của user đó. Tạo user mới cũng bật cờ này. `PATCH /users/:id` khi gửi `password` làm cùng việc.

Đăng nhập sai quá 5 lần cho cùng email và IP trong 15 phút thì `POST /auth/login` trả `429` với `code: "LOGIN_RATE_LIMITED"`. Bộ đếm nằm trong Mongo (`loginattempts`), không cần Redis. IP lấy từ `CF-Connecting-IP` khi có, không tin `X-Forwarded-For`. Đăng nhập đúng sẽ xóa các lần sai của cặp email+IP đó. Cửa sổ 15 phút trượt theo `failedAt`.

### Đặt lại mật khẩu admin trong container

Script không kiểm tra độ mạnh của mật khẩu tạm, vì user bị buộc đổi ngay sau khi đăng nhập. Chạy **bên trong** container backend, tại thư mục chứa `dist/` (nơi `node dist/main.js` đang chạy):

```bash
node dist/scripts/reset-admin-password.js --email admin@example.com --password 'mat-khau-tam'
```

Cùng script, đọc từ biến môi trường hoặc stdin:

```bash
RESET_ADMIN_EMAIL=admin@example.com RESET_ADMIN_PASSWORD='mat-khau-tam' node dist/scripts/reset-admin-password.js
printf '%s\n%s\n' 'admin@example.com' 'mat-khau-tam' | node dist/scripts/reset-admin-password.js
```

`MONGO_URI` lấy từ môi trường của container. User phải đã tồn tại. Script ghi `passwordHash`, đặt `mustChangePassword=true`, và xóa session của user đó.

Trên máy dev, sau `npm run build`:

```bash
cd be
npm run reset-admin-password -- --email admin@example.com --password 'mat-khau-tam'
```

Mọi route khác từ chối nếu không đăng nhập và không khai báo vai trò (`401` / `403`). Admin đi được mọi route đã khai báo vai trò, nhưng API key của bot vẫn phải có đúng scope.

| Vai trò | Việc được làm |
| --- | --- |
| `admin` | Toàn bộ, gồm quản lý user và API key |
| `sales_lead` | Đọc lead, đổi trạng thái, ghi tin đã gửi/phản hồi, đặt follow-up, quản lý media và đánh dấu đã đăng |
| `lead_finder` | Tạo lead, kiểm tra trùng, gửi raw Apify vào `/imports`, bổ sung liên hệ khi status là `new` hoặc `qualified`. Không xóa |
| `viewer` | Chỉ đọc. `phone`, `whatsapp`, `email` và số E.164 bị che trong response |
| `reporter` | Chỉ `GET /reports`. Không thấy liên hệ, chỉ số tổng hợp |

Không có API xóa lead. Kết thúc hồ sơ bằng `lost` hoặc `archived`.

```bash
curl -c cookies.txt -H 'Content-Type: application/json' \
  -d '{"email":"admin@example.com","password":"change-me"}' \
  http://localhost:3000/auth/login
```

## Bot API

Mỗi bot có một API key, hash SHA-256 trong Mongo (secret đủ entropy nên không dùng argon2, để tra theo hash). Giá trị `tlh_...` chỉ trả về một lần lúc `POST /api-keys`. Thu hồi bằng `POST /api-keys/:id/revoke`. Key gắn một role và danh sách scope; scope phải nằm trong quyền của role đó.

Scope: `leads:create`, `leads:check`, `leads:read`, `leads:update_status`, `leads:enrich`, `leads:do_not_contact`, `messages:log`, `followups:schedule`, `quotes:write`, `orders:write`, `imports:create`, `imports:read`, `reports:read`, `media:read`, `media:upload`, `media:mark_posted`, `media:delete`, `users:manage`, `keys:manage`, `export:leads`.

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
  -d '{"folder":"2026/12/01","filename":"look-1.jpg","posted":true,"postUrl":"https://instagram.com/p/example","channel":"instagram","postedAt":"2026-12-01T03:00:00.000Z"}'

# Liên hệ lần đầu. 429 khi hết hạn mức ngày của kênh. Lead doNotContact bị 403.
curl -sS "$API/leads/first-contact-limits" \
  -H "CF-Access-Client-Id: $CF_ID" \
  -H "CF-Access-Client-Secret: $CF_SECRET" \
  -H "Authorization: Bearer $KEY"

curl -sS -X POST "$API/leads/LEAD_ID/orders" \
  -H "CF-Access-Client-Id: $CF_ID" \
  -H "CF-Access-Client-Secret: $CF_SECRET" \
  -H "Authorization: Bearer $KEY" \
  -H 'Content-Type: application/json' \
  -d '{"currency":"USD","lines":[{"product":"weft","quantity":2,"unitPrice":80}]}'
```

Bot `lead_finder` gửi **raw Apify**, không gửi lead đã chuẩn hóa. Ứng dụng không gọi Apify. `actor` là chuỗi tự do; ba mapper hiện có:

- `compass/crawler-google-places`
- `apify/instagram-hashtag-scraper`
- `apify/instagram-profile-scraper`

Actor lạ vẫn được lưu raw và trả `422` với `No mapper for actor ...`. Admin chạy lại `POST /imports/:id/reprocess` sau khi mapper đổi.

```bash
curl -sS -X POST "$API/imports" \
  -H "CF-Access-Client-Id: $CF_ID" \
  -H "CF-Access-Client-Secret: $CF_SECRET" \
  -H "Authorization: Bearer $KEY" \
  -H 'Content-Type: application/json' \
  -d '{"actor":"compass/crawler-google-places","runId":"RUN_ID","cost":1.2,"raw":[{"title":"Salon Example","phoneUnformatted":"+84901234567","placeId":"ChIJexampleplace","city":"Hanoi","countryCode":"VN","categoryName":"Hair salon","website":"https://example.com","url":"https://maps.google.com/?query_place_id=ChIJexampleplace","totalScore":4.6,"reviewsCount":12}]}'
```

Mỗi dòng trong `results` là `added` (kèm `leadId`), `duplicate` (kèm `leadId`, `matchedOn`, `field`) hoặc `error` (kèm `reason`). Post hashtag cùng một `ownerUsername` gộp một lead; lead đó trùng handle với profile scraper.

Bot `reporter` (scope `reports:read`) chỉ gọi `GET /reports?from=2026-12-01&to=2026-12-02`. Response không có số điện thoại hay email.

Local không qua Cloudflare thì bỏ hai header `CF-Access-*`.

### Endpoint chính

| Method | Endpoint | Role | Scope (bắt buộc với bot) |
| --- | --- | --- | --- |
| `POST` | `/auth/login` | public | — |
| `POST` | `/auth/logout` | public | — |
| `GET` | `/auth/me` | đã đăng nhập, kể cả khi phải đổi mật khẩu | — |
| `POST` | `/auth/change-password` | đã đăng nhập, kể cả khi phải đổi mật khẩu | — |
| `POST` | `/users/:id/reset-password` | admin | `users:manage` |
| `GET` | `/leads/check` | admin, lead_finder | `leads:check` |
| `POST` | `/leads` | admin, lead_finder | `leads:create` |
| `GET` | `/leads`, `/leads/:id` | admin, sales_lead, lead_finder, viewer | `leads:read` |
| `GET` | `/leads/follow-ups/today`, `/leads/follow-ups/due` | mọi role trừ reporter | `leads:read` |
| `GET` | `/leads/missing-contact` | admin, sales_lead, lead_finder | `leads:read` |
| `GET` | `/leads/first-contact-limits` | admin, sales_lead | `messages:log` |
| `POST` | `/imports` | admin, lead_finder | `imports:create` |
| `GET` | `/imports`, `/imports/:id`, `/imports/:id/raw` | admin | `imports:read` |
| `POST` | `/imports/:id/reprocess` | admin | `imports:create` |
| `GET` | `/reports` | admin, reporter | `reports:read` |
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

`POST /leads` nhận một lead hoặc `{ "leads": [ ... ] }` đã là hồ sơ lead, không phải JSON Apify. Lô trả `created`, `duplicate`, `invalid`. Một lead bị trùng trả `409` với `matches[].matchedOn` (`phone`, `instagram`, `website`, `placeId`).

`POST /imports` nhận `{ actor, runId?, raw, cost? }`. `raw` là mảng JSON đúng như Apify trả, hoặc file export cũ. `leads` nếu có thì bị bỏ qua. `runId` bỏ trống khi import file tay; server dùng id của bản import. Server map theo actor, rồi chuẩn hóa và chống trùng bằng cùng module với `POST /leads` và `GET /leads/check`.

Google Maps nhận cả output camelCase của `compass/crawler-google-places` và file đổi tên cột (`Title`, `Phone Unformatted`, `url map`). `phone` và `website` có thể `null`. Lead chỉ có `placeId` vẫn được thêm và được coi là trùng khi gặp lại đúng place id. Số không có `+` được parse theo `countryCode` của dòng đó. `categories`, `location`, `openingHours`, `searchString`, `scrapedAt` lưu trên lead; toàn bộ item vẫn nằm trong raw đã lưu.

Sheet đã làm sạch (cột `Title`, `Phone`, `callingCode`, `url map`, ...) dùng actor `sheet:<tên tab>`, ví dụ `sheet:Trang tính1`. `raw` là mảng dòng, hoặc một phần tử bọc `{ rows: [...] }`. `placeId` lấy từ `query_place_id`. Ô `Phone` chỉ có `'` được bỏ; số còn lại ghép với `callingCode` (`1` hoặc `52`) rồi đưa vào cùng bộ chuẩn hóa. `address` dạng `City, State, Country` được tách city/state/country. Street dạng `1830.0` thành `"1830"`. Lead có `domain` (từ website) và `customerType` (`vendor`, `beauty_supply`, `salon`, `other`, suy từ tên danh mục).

Domain của mạng xã hội, link-in-bio, đặt lịch, hoặc danh bạ (instagram, facebook, linktr.ee, booksy, wixsite, ...) không dùng làm khóa trùng. `instagram.com/<handle>` thành Instagram handle. Trang Facebook chỉ trùng khi cùng path. Hai lead đều có `placeId` khác nhau là hai cơ sở, kể cả khi trùng domain chuỗi hoặc số điện thoại trụ sở; import vẫn thêm và ghi `chainDomain` cùng `relatedLeadIds`. Danh sách host nằm ở `be/src/identity/shared-hosts.ts`.

`PATCH /leads/:id/enrich` và `PATCH /leads/by-place/:placeId` (role `lead_finder`, scope `leads:enrich`) thêm Instagram, WhatsApp, email, phone, website. Cùng module chuẩn hóa và chống trùng. Giá trị thuộc lead khác trả `409`. `lead_finder` chỉ sửa khi status là `new` hoặc `qualified`.

`assignedTo` là id hoặc email của user đang hoạt động. `source` nên do bot gửi; nếu bỏ trống thì bot được ghi `bot`, người dùng được ghi `manual`.

Ghi `direction: sent` khi status là `assigned` chuyển lead sang `contacted`. Ghi `direction: reply` khi status là `contacted` chuyển sang `replied`. Các bước khác dùng `PATCH /status`.

Luồng trạng thái: `new → qualified → assigned → contacted → replied → interested → quoted → sample → won`. `lost` cần `lostReason`. `archived` đi được từ mọi trạng thái đang mở. Admin có thể sửa lệch luồng; role khác bị `400` nếu nhảy bước. Lead không hard-delete.

`direction` của tin nhắn là `outbound` hoặc `inbound` (`sent` / `reply` vẫn được nhận). Outbound lần đầu trên WhatsApp hoặc Instagram tính vào hạn mức ngày và bị `429` khi hết slot. Lead `doNotContact` từ chối mọi outbound.

Báo giá: `POST /leads/:id/quotes`. Đơn: `POST /leads/:id/orders` với `lines[].product`, `quantity`, `unitPrice`, `currency`. Tổng do server tính. `orderValue` trên lead là tổng các đơn. Doanh thu trên `/reports` chỉ tính đơn của lead đang `won`.

## Dedupe

Chuẩn hóa trước khi so và trước khi ghi:

- Số điện thoại / WhatsApp: E.164 qua `libphonenumber`. Chỉ khi chuỗi **không** bắt đầu bằng `+` hoặc `00` thì mặc định region `VN`.
- Instagram: chữ thường, bỏ `@`, nếu là URL thì chỉ lấy handle profile (bỏ `/p/`, `/reel/`, …).
- Website: chỉ domain, bỏ `www`.
- `placeId`: đúng chuỗi Google place id. URL Maps cũ có `query_place_id` hoặc `place_id` cũng được nhận khi migration.

Unique index một phần trên `phoneKeys`, `instagramHandle`, `facebookPath`, `websiteDomain`, `placeId`. Index phone và website chỉ gồm lead có `hasPlaceId: false` (MongoDB 7 không nhận `$exists: false` trong partial index). Hai cơ sở khác `placeId` vẫn được trùng số hoặc domain. Lead chỉ có Instagram vẫn hợp lệ. Migration điền `hasPlaceId` cho mọi lead cũ trước khi tạo index, và chạy lại không ghi đè giá trị đã đúng.

Nếu dữ liệu cũ trùng khóa, bản ghi sớm hơn giữ khóa chuẩn. Bản sau giữ nguyên số/URL gốc, bỏ khóa unique và gắn `dedupeConflict: true`. Không xóa lead.

Trạng thái cũ được map khi boot: `drafted` và `approved` → `qualified`, `converted` → `won`.

## Audit

Collection `auditlogs` ghi:

- `user.password_change`, `user.password_reset` (không ghi mật khẩu)
- `lead.status_change` (người và bot; `actorType` phân biệt). Mọi lần đổi trạng thái cũng vào `status_events` để tính thời gian chốt
- `api_key.create`, `api_key.revoke`
- `export` khi `GET /leads/export`
- `import.create`, `import.reprocess`
- `lead.do_not_contact`

Metadata của key chỉ có tên và prefix, không có secret.

## Giao diện

Tối giản, để designer chỉnh sau:

- `/login`
- `/change-password`
- `/` tổng quan
- `/leads` danh sách, trạng thái, người phụ trách, follow-up
- `/follow-ups` việc hôm nay và quá hạn theo `APP_TIMEZONE`
- `/missing-contacts` lead `new`/`qualified` thiếu WhatsApp hoặc Instagram
- `/imports` lịch sử import (admin): actor, run, ngày, số thêm/trùng/lỗi; bấm vào xem raw và từng dòng trùng khớp field nào
- `/reports` số liệu tổng hợp
- `/assets` thư viện, cờ đã đăng (URL, ngày, kênh) và lead đã nhận file
- `/admin` user và API key
- Hồ sơ lead: hội thoại, báo giá/đơn, lịch sử trạng thái

## Automation cũ

Không còn scheduler. Các job đã gỡ:

- 01:00 crawl lead từ Apify (`SchedulesService.crawlLeads`)
- 03:00 chấm điểm lead mới (`scoreLeads`)
- 04:00 tạo message draft (`draftOutreachMessages`)
- 09:00 tạo Reel draft (`generateDailyReel`)
- 10:00 tạo Post draft (`generateInstagramPost`)
- `POST_AUTOMATION_CRON` (mặc định 03:15) tạo Post tự động từ media chưa dùng (`createAutomatedInstagramPosts`)
- mỗi giờ đăng Post/Reel đã duyệt (`publishApprovedContent`)

`ScheduleModule` không còn được đăng ký. Collection `postautomationsettings` và dữ liệu Post/Reel (`scheduledAt`, `createdByAutomation`) được giữ nguyên; không có job nào đọc chúng. Route crawl, score, soạn tin, publish Post/Reel vẫn trả `403` khi `AUTOMATION_ENABLED` khác `true`.

## Giao diện đổi mật khẩu

- `/login` chuyển tới `/change-password` khi hồ sơ có `mustChangePassword`
- `/change-password` đổi mật khẩu của phiên hiện tại
- `/admin` có nút đặt lại mật khẩu tạm cho từng user
