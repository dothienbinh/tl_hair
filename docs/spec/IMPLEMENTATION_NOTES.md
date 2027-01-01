# Ghi chú triển khai

## Mobile v1 — 01/01/2027

- `AppShell` dùng thanh tab 5 mục ở ≤720px; `/them` tổng hợp liên kết theo quyền và có Đổi mật khẩu/Đăng xuất. Sales đang tạm dừng có Báo giá, Mẫu tin, Thêm.
- Danh sách khách có thẻ mobile với nút Nhận khách/Mở. Chi tiết khách có thanh thao tác cố định và sheet đổi trạng thái; sheet Bỏ qua dùng đủ bốn lý do, yêu cầu ghi chú với Khác.
- `/cai-dat-gia` ở ≤1023px hiển thị dữ liệu chỉ đọc qua bốn tab và liên kết Mở Báo giá; màn cấu hình desktop được giữ nguyên. Không thay đổi API hay schema.
- CSS responsive chung xử lý font nhập 16px, vùng chạm, safe area, nav/dialog z-index, bảng/card, và bố cục dashboard/quote/settings trên mobile.
- Báo giá đã lưu định dạng ngày qua `formatDateOnly` để luôn có dd/mm/yyyy.
- Backend `skipped → skipped` là no-op; giữ toàn bộ metadata Bỏ qua và không tạo `status_event` mới.
- Kiểm tra: 386 test BE và 115 test FE; build BE/FE thành công. Playwright Chromium đã quét 16 route, 2 vai trò mẫu và 5 viewport (360/390/430/768/1280px), tạo 160 ảnh; bộ quét không ghi nhận lỗi. API được stub với dữ liệu tổng hợp để không dùng dữ liệu production. Đã kiểm tra tràn ngang, input dưới 16px, nav mobile, nút thao tác chi tiết khách, filter/status sheet và quyền chỉ đọc của bảng giá dưới 1024px.
- Sandbox từ chối ghi `/home/dothienbinh/tlhair/screenshots-mobile/` vì thư mục nằm ngoài vùng ghi; ảnh được lưu tại `/tmp/screenshots-mobile/`.

## Thứ tự danh sách Mới và nhãn bản trùng

- Mọi hàng đợi Mới dùng `potentialScore` (fallback `score`) giảm dần, `createdAt` mới nhất trước, `reviewsCount` giảm dần (thiếu/null đứng cuối), rồi `businessName` tăng dần với MongoDB collation `locale: 'vi'`. Aggregation tính khóa điểm và số đánh giá để giữ đúng fallback/null-last; index bổ trợ `lead_new_queue_sort` trên `{ status, potentialScore, createdAt, reviewsCount, businessName }`.
- `rating` và `reviewsCount` chỉ được ghi từ dữ liệu mới của crawl/bot; dữ liệu hiện hữu không được backfill.
- `npm run hide-duplicate-leads` chỉ lập kế hoạch và in JSON. Thêm `--apply` để gắn `hiddenAsDuplicate`/`duplicateOf` cho các cụm `LeadDuplicateLink`; script không xóa hay gộp lead. Chạy `npm run build` trước khi gọi script.

## Backend

### Task C — giờ tin nhắn và API hồ sơ đầy đủ

- Hai đường ghi nhật ký (`POST /leads/:id/messages` cho web và `POST /api/leads/:id/conversations` cho bot) nhận `occurredAt` ISO tùy chọn. Thiếu trường này thì dùng giờ hiện tại. Từ chối giờ quá 2 phút trong tương lai (`400`, `Thời điểm tin nhắn không được ở tương lai`) và giờ trước ngày tạo lead hoặc quá một năm (`400`). Mỗi dòng lưu `occurredAt`, `loggedAt` (giờ máy chủ), `loggedBy` (user đã liên kết nếu dùng key), `loggedByKeyId` (nếu ghi qua key) cùng actor hiện hữu. Danh sách sắp theo `occurredAt`; giao diện hiện “ghi lúc …” khi chênh trên một phút.
- Ngày liên hệ từ tin nhắn, `contacted_at` và thống kê/sales-tracking theo ngày dùng `occurredAt`. Hạn mức liên hệ lần đầu theo ngày Việt Nam dùng `loggedAt` để không thể đổi ngày quota bằng cách ghi bù; bản ghi cũ thiếu `loggedAt` dùng `occurredAt` làm tương thích. Giữ lượt đang nhận khách vẫn tính theo `holdClaimedAt`.
- `GET /api/leads/:id/full` trả `{ lead, messages, orders, quotes, statusHistory }`. Quyền xem lead giống `GET /api/leads/:id`; Sales chỉ xem lead của mình/đang giữ/đã liên hệ hoặc trong hàng đợi cá nhân; quote lọc theo chủ sở hữu. Bot cần đồng thời `outreach:write`, `leads:read`, `quotes:read`; phiên người dùng cần vai trò Admin hoặc Sales. Không thêm quyền sửa dữ liệu.

### Điều chỉnh giao diện

- Header chi tiết lead xếp nút quay lại và badge VPN thành hai hàng riêng. Menu bên trái cuộn trong viewport trên mobile; màn Cài đặt có nút Đăng xuất dùng API logout hiện có.

### Bot Sales — thay đổi Tasks A–C

- `GET /api/queue` trả hàng đợi, quota, `recommendedChannel` và `previouslyContacted`; `POST /api/leads/:id/claim` nhận lead trong hàng đợi; `POST /api/leads/:id/release` thả lead đang giữ. Key cần `outreach:write`.
- `GET /api/leads/:id` đọc hồ sơ; `GET /api/leads/:id/conversations` đọc nhật ký; `GET /api/leads/:id/full` trả hồ sơ, nhật ký, đơn (có cờ `cancelled`), báo giá được phép xem và lịch sử trạng thái. Full cần `outreach:write`, `leads:read`, `quotes:read` cùng vai trò Sales/Admin. Lead ngoài phạm vi trả `403` (lead không tồn tại trả `404`); thiếu xác thực trả `401`.
- `POST /api/leads/:id/conversations` nhận `direction`, `channel`, nội dung qua `content`/`body`/`text`, `template_id`/`templateId`, và `occurredAt` ISO tùy chọn. Đây chỉ là ghi DB, không gửi DM hay gọi tích hợp ngoài. `400` cho thời gian sai/quá cũ, `400` cho nội dung trống, `403` nếu không có quyền/lead bị Không liên hệ, `409` nếu gửi trên lead Không thành hoặc vượt quy tắc trạng thái. Thời gian tương lai quá 2 phút trả `400` với thông báo nêu trên.
- Các thay đổi Task A/B giữ nguyên các luồng bot liên quan: quote chỉ tạo một đơn (`409` nếu đã tạo), đơn yêu cầu đơn giá dương và hủy đơn chỉ Admin; báo giá lọc theo danh tính Sales đã liên kết; Sales khác không đọc được lead. Các lỗi xác thực DTO là `400`, thiếu/không đủ scope là `401`/`403`.

### API hiện có cho hệ thống và bot

Các endpoint bot dùng tiền tố `/api`. Bot gửi `Authorization: Bearer <key>`; key chỉ lưu dạng hash, chỉ trả chuỗi bí mật khi tạo. Mỗi lần xác thực key cập nhật `lastUsedAt` và ghi `api_key.use` vào AuditLog.

| Endpoint | Scope | Mô tả |
| --- | --- | --- |
| `POST /api/crawl-runs` | `crawl:write` | Nhận danh sách raw JSON và tiêu chí tự do; lưu lượt crawl, raw, số liệu và bản ghi trùng. |
| `GET /api/crawl-runs` | `leads:read` | Danh sách lượt crawl, không trả raw trong danh sách. |
| `GET /api/crawl-runs/:id/raw` | `leads:read` | Lấy dữ liệu raw đã lưu. |
| `GET /api/crawl-runs/:id/duplicates` | `leads:read` | Danh sách bản ghi bị bỏ qua vì trùng. |
| `GET /api/leads?missing=ig,phone` | `leads:read` | Lọc khách đang thiếu một trong các trường yêu cầu. |
| `PATCH /api/leads/:id/contacts` | `leads:enrich` | Bổ sung thông tin liên hệ. |
| `GET /api/system-notes` | `notes:read` | Đọc ghi chú hệ thống đang hoạt động. |

Admin có thể tạo key với các scope bot trên tại `POST /api-keys`; tạo key chỉ hiện secret một lần. `POST /api-keys/:id/regenerate` thu hồi key cũ và tạo key mới có cùng scope. API key bị thu hồi không xác thực được. Admin quản lý ghi chú qua `POST /api/system-notes`.

### API nghiệp vụ liên quan

- `POST /leads/:id/claim`: Sales nhận giữ khách Mới; `POST /leads/:id/release-hold`: Admin thả giữ.
- `POST /leads/:id/messages`: ghi tin gửi/nhận thủ công; hệ thống không gửi tin cho khách.
- `PATCH /leads/:id/status`: đổi trạng thái; chuyển sang `lost` cần lý do, chỉ Admin mở lại về `new`.
- `skipped` (`Bỏ qua`) lưu `skipReason`, `skipReasonNote`, `skippedBy`, `skippedAt`, và status history lưu cùng lý do. Dùng `PATCH /api/leads/{id}/status` với một trong các lý do `IG không tồn tại`, `Whatsapp không tồn tại`, `IG và Whatsapp không tồn tại`, hoặc `Khác` (lý do `Khác` cần `skipReasonNote`). Thiếu/sai lý do hoặc ghi chú Khác trắng trả 400 tiếng Việt; sales ngoài quyền lead trả 403. Cho phép nguồn `new`, `contacted`, `replied`, `interested`; không từ `won` hoặc `lost`. Chỉ Admin được mở lại về `new`; mọi lần Admin chuyển lead đang `skipped` sang trạng thái khác cũng xóa lý do và metadata Bỏ qua hiện tại. Danh tính Sales bỏ qua được giữ riêng để không làm mất quyền xem lead. Theo yêu cầu cập nhật của Bính ngày 26/12/2026, Mới → Bỏ qua được tính là đã tiếp cận từ `skippedAt` (ngày Asia/Ho_Chi_Minh), gán `contacted_at`, `contacted_by`, `contacted_by_label` và `firstContactAt` cho Sales bấm bỏ qua. Nếu đã có first-contact attribution thì giữ ngày/người cũ và không tính trùng. Mỗi lead Mới → Bỏ qua tiêu một lượt quota, lưu bằng `skipQuotaAt`, `skipQuotaBy`; mở lại về Mới không hoàn lượt và giữ sự kiện lịch sử. Bỏ qua thả hold và không tạo `droppedBeforeMessage`. Hai thay đổi về tính contacted và không hoàn quota khác với spec v1.7 mục 6.1b.
- `PATCH /leads/:id/do-not-contact`: đặt cờ kèm lý do; chỉ Admin gỡ cờ.
- `GET /reports?from=YYYY-MM-DD&to=YYYY-MM-DD`: báo cáo theo khoảng ngày.
- `GET /api/settings` và `PATCH /api/settings/:key`: đọc/cập nhật các giá trị cài đặt; cập nhật chỉ Admin.
- `GET/POST/PATCH /api/message-templates`: thư viện mẫu tin; thao tác tạo và sửa chỉ Admin, usage/reply count được ghi theo nhật ký tin.
- `PATCH /assets/allow-repost`: Admin bật/tắt quyền đăng lại cho media; mỗi Sales chỉ được ghi một lượt đăng cho cùng media.

### Cài đặt

Các giá trị được lưu trong collection `settings` theo key/value. Mặc định áp dụng khi key chưa tồn tại:

| Key | Mặc định | Ý nghĩa |
| --- | ---: | --- |
| `firstContactLimit` | 50 | Số lead Mới được liên hệ lần đầu mỗi Sales mỗi ngày Việt Nam. |
| `holdHours` | 24 | Thời gian giữ khách trước khi tự nhả nếu chưa liên hệ. |
| `duplicateRules` | name, phone, instagram, placeId, domain bật; tối thiểu 2 | Các tiêu chí và ngưỡng trùng. |
| `scoreWeights` | phone/WhatsApp 30, IG 25, website 15, email 10, address 10, Facebook 5, loại khách phù hợp 5 | Trọng số Điểm tiềm năng. |

Không có cron, scheduler hoặc worker định kỳ. Hold hết hạn được rà soát idempotent khi đọc/ghi nghiệp vụ liên quan.

### Trạng thái chuyển đổi khi migrate

Chạy `npm run build` rồi `npm run migrate-system-record` để xem trước. Script chỉ ghi dữ liệu khi có `--apply`; không tự kết nối hoặc ghi lên cơ sở dữ liệu thật trong quá trình khởi động ứng dụng. Script có thể chạy lại an toàn và tạo `LeadDuplicateLink` theo cặp khóa ổn định.

| Trạng thái cũ | Trạng thái mới |
| --- | --- |
| `new`, `qualified`, `assigned`, `drafted`, `approved`, rỗng/không rõ | `new` |
| `contacted` | `contacted` |
| `replied` | `replied` |
| `interested`, `quoted`, `sample` | `interested` |
| `won`, `converted` | `won` |
| `lost`, `archived` | `lost` |

Lead không có `createdAt` dùng timestamp từ ObjectId khi có thể; nếu không có thì dùng thời điểm chạy migrate. Script chuẩn hóa số điện thoại, Instagram, domain, placeId, tên so khớp; tính lại điểm và tạo liên kết trùng. Script không xóa hay gộp Lead.

## Frontend (Phase 2)

- Replaced the main dashboard, customer list/detail, outreach, crawl history, media library, reports, and settings routes with Vietnamese system-record screens using the backend API. The older login and forced password-change routes remain in place.
- Updated app navigation for Khách hàng and Lịch sử crawl, keep Tiếp cận and Nội dung & Reels out of the sidebar, and preserve applicable route redirects. `/outreach` redirects to Khách hàng and `/content` redirects to Khu lưu trữ.
- Added the style guide colors, Georgia headings, Arial body text, six status badges, channel indicators, score squares, hold pills, cards, tables, and the two permitted gradient banners. Removed the Google font dependency.
- Settings has tabs for users, bot keys, duplicate rules, potential score, care rules (hold duration only), catalogs/message templates, KPI, and system notes. Bot scopes match the backend-supported scope list; key secrets appear only in the one-time create/regenerate response.
- Added UI helpers for status labels, hold-hour display, and KPI lock text, with built-in Node test coverage.
- API dependencies to close: the current assets list does not return a `library` field, so legacy media appears in Đăng mạng xã hội and Gửi khách stays empty until the backend persists/exposes the library assignment. Lead reads expose related IDs but not `LeadDuplicateLink.matchedOn`; the UI links available related leads and shows match criteria only when the API supplies them.

Checks: `npm run build`, `npm run lint` (TypeScript static check; the repository has no ESLint configuration), and `npm test`.
# Số điện thoại (§3.1, spec v1.1)

Giữ nguyên số nhập ở `phone`/`whatsapp`; chỉ `phoneE164`/`whatsappE164` và `phoneKeys` dùng để so trùng hoặc bổ sung liên hệ. Số nội địa suy quốc gia từ country/countryCode, market, callingCode hoặc địa chỉ; không có quốc gia phù hợp thì không tự chọn vùng. `phoneNeedsReview: true` đánh dấu số cần kiểm tra. Khi chuẩn hóa thành công, cờ được xóa, trùng được kiểm tra lại và điểm tiềm năng được tính lại.

Chạy backfill từ `be/` sau khi cấu hình `MONGO_URI`: `npm run build && npm run backfill-phone-e164` để xem kế hoạch khô; thêm `-- --apply` để ghi thay đổi. Script chỉ kết nối URI trong `MONGO_URI`, không gộp/xóa lead và có thể chạy lặp lại an toàn.
# Hiệu năng danh sách (Task D)

- Danh sách khách phân trang bằng `limit`/`skip`; mặc định 100 dòng và giới hạn tối đa 200 dòng mỗi lần gọi. Giao diện tải tối đa 100 dòng đầu, giữ nguyên dạng mảng API và có thể yêu cầu trang kế tiếp bằng `skip`.
- Truy vấn danh sách dùng projection cho các trường hiển thị, `.lean()`, sắp xếp và giới hạn ở MongoDB. Liên kết trùng được lấy theo lô cho cả trang thay vì truy vấn riêng từng khách.
- Thêm compound indexes cho trạng thái/điểm, cờ Không liên hệ, chủ sở hữu/giữ khách, SĐT cần kiểm tra, thị trường và ngày tạo. Ứng dụng gọi `createIndexes()` khi khởi động để bổ sung index đã khai báo mà không tự xóa index do vận hành quản lý.

## v1.2

Implemented the shared backend queue and claim checks for web and sales API keys, including Vietnam-time first-contact quota reservations, queue flags on lead list/detail results, 24-hour lazy hold release, inbound customer messages, and actor-aware last-update and score-history fields. Added bot endpoints for queue, tasks, claim/release, conversations, status, and templates; crawl, enrichment, notes, stats, and media endpoints use per-key scopes. `/api/stats` returns aggregate funnel, quota, and score distribution only. Contact edits remain Admin-only on web; a bot key with `leads:enrich` can enrich contacts.

The web sidebar no longer shows Tiếp cận; `/outreach` redirects to Khách hàng, and its four KPI cards are on Tổng quan. Khách hàng uses backend claimability and the specified score ordering, and detail supports starting an inbound conversation. Added a dry-run rescore utility at `be/scripts/rescore-leads.ts`, runnable after build as `npm run rescore-leads` (pass `--apply` to write scores and score events).

Decision: Admin claims are not quota- or queue-limited, but a lead held by another actor still cannot be claimed; Admin can release the hold. Inbound records bypass queue and quota, assign an unowned lead to the actor, and are blocked by DNC or another active owner/holder. Website values that point to Instagram (including `instagr.am`) or Facebook (`facebook.com`, `fb.com`, `fb.me`) populate that social identity and score only in that channel; link-in-bio and booking pages, plus other website URLs, count as website contacts. Existing normalized Instagram/Facebook identities remain authoritative. The rescore script reports affected social website links in dry-run; `--apply` updates scores only, and contact-derived fields require `--apply --apply-derived`.


## v1.3 — Bỏ nhắc lại

- Gỡ toàn bộ luồng follow-up khỏi nghiệp vụ: không đọc/ghi model hoặc collection FollowUp, không tự tạo reminder khi ghi tin gửi, không còn API đặt/hoàn tất/bỏ qua follow-up, và `GET /api/my-tasks` chỉ trả nhóm khách đã nhắn đến đang chờ trả lời. Schema FollowUp cũ được giữ lại nhưng không đăng ký trong module; collection và dữ liệu Mongo hiện có không bị đụng tới, không migration.
- Không còn tự chuyển lead sang Không thành sau số lần nhắn. Trạng thái này chỉ do người dùng chuyển thủ công và vẫn bắt buộc lý do hợp lệ; DNC không hủy reminder vì không còn reminder để hủy và vẫn chặn mọi thao tác nhắn.
- Gỡ bộ lọc/nhóm nhắc lại, trang nhắc lại, metric backlog báo cáo và các cài đặt số lần nhắc/khoảng cách nhắc. Giá trị setting cũ có thể còn trong Mongo nhưng ứng dụng bỏ qua.

## P2 queue, quote and contact display rules

- `countryInfo` is the normalized display value `{ code, name }`, derived from `countryCode` first and then `country`. The existing `country` string remains for compatibility. Country filters use the ISO-2 code when available and render the Vietnamese country name.
- `recommendedChannel` prefers Instagram when an Instagram handle or URL exists, then WhatsApp, then phone, email and website; otherwise it is `null`. `previouslyContacted` is true when any message log exists, a contact timestamp exists, or the lead is no longer in status `new`.
- The display label `Đã gửi báo giá, chờ khách` is derived from the latest quote with `sentAt`. It is shown only while there is no non-cancelled order created at or after that timestamp and no inbound/reply message logged after it. It is a display field, not a lead status or task group.
- Marking a quote sent only writes quote metadata and an outbound message-log row; it never sends externally. An API caller may select a channel; otherwise it uses the recommended channel. The action passes through the normal outbound checks, including lost-lead blocking, current ownership, first-contact quota and DNC. The daily first-contact fallback is 50; existing stored settings are left intact.
- Orders created from quotes keep the quote's item rows and quantity/unit prices. The voucher reduction is stored in the order's `discount` field, so the order total remains the post-voucher quote total.
- Dashboard giữ tin cần trả lời, số khách đang giữ và KPI liên hệ lần đầu X/50.

## SE-fix-1 — UI audit fixes

- Khách hàng: chuyển Lead mới/Của tôi/Cần trả lời thành chip bật/tắt có `aria-pressed`, giữ tham số `quick` trong URL và kết hợp chúng với các bộ lọc hiện có. Bộ lọc `country` ghi “Tất cả quốc gia”; bộ lọc `market` vẫn ghi “Tất cả thị trường” theo đúng hai trường dữ liệu riêng. Làm mới danh sách dùng nút phụ; cột Điểm không đổi.
- Loại khách: mở rộng `categoryLabel` cho nhãn tiếng Anh và kiểu chuẩn hóa trong dữ liệu nhập; nhãn không biết được định dạng dễ đọc và dữ liệu lưu không bị đổi. Báo cáo dùng “Không rõ” cho unknown, ngày dùng dd/mm/yyyy (kèm HH:mm ở chỗ có giờ), và hai thẻ Hiệu quả mẫu tin/Lý do Không thành có empty state. Các thẻ báo cáo dùng lưới hai cột cân bằng, về một cột trên màn hình hẹp.
- Lead detail: thêm nút ghi nhận Khách nhắn đến, bộ chọn/sao chép mẫu tin, nút mở luồng Đánh dấu đã DM và thông báo tiếng Việt cho lỗi 403/429. Cả ghi nhận đến và gửi đi dùng `POST /leads/:id/messages`; endpoint API sales `/api/leads/:id/conversations` cũng gọi cùng `LeadsService.logMessage`. Luồng dịch vụ giữ nguyên kiểm tra `assertOwner`, DNC và quota first-contact: outbound đầu trên lead Mới vẫn chịu quota sales, admin được miễn quota, inbound không tiêu quota và có thể nhận lead chưa có chủ.
- Lead detail history: GET messages tiếp tục trả actor metadata; các nhãn actor user cũ được phân giải từ `actorId` sang tên hồ sơ khi đọc. Ghi trao đổi mới và lastUpdatedBy lưu tên hiển thị; score event mới lưu tên, điểm cũ/mới và actor. UI hiện timeline actor, lần cập nhật gần nhất và thẻ Lịch sử điểm; dữ liệu trống hiện “Chưa có lịch sử điểm”.
- Root cause #6: trong build được kiểm tra, trang chi tiết chỉ render một ô soạn trao đổi tổng quát theo quyền `admin`/`sales_lead`; ba điều khiển riêng Khách nhắn đến, Sao chép mẫu tin và Đánh dấu đã DM chưa tồn tại. Vì vậy admin qua được role gate của ô soạn tin nhưng không thể thấy các thao tác mà designer tìm. Thêm các điều khiển riêng; nút nhận khách là chính khi `canClaim`, thao tác inbound là nút phụ và các thao tác gửi bị vô hiệu hóa kèm lý do theo quyền/claim/holder/DNC.
- Root cause #7: backend đã lưu `lastUpdatedBy`, score event `oldScore`/`newScore`/actor và actor metadata trên conversation; GET messages trả lại các trường này. UI trước đó đã vẽ actor conversation nhưng không tải/làm mới GET score-history, không có thẻ lịch sử điểm và không hiển thị `lastUpdatedBy`. Actor session cũ dùng email làm nhãn nên message/history cũng không hiện tên. Bản sửa hiển thị đủ các vùng lịch sử và phân giải user name từ actor ID; không sửa dữ liệu lịch sử trực tiếp.
- Khu lưu trữ: giảm khoảng đệm ảnh, giữ pill đăng gọn; API ghi tên người đăng từ user record khi có, giao diện dùng phần trước `@` làm fallback cho nhãn email. Cài đặt dùng nhãn vai trò Kinh doanh nhất quán.
- Component mapping sau rà soát route: `/leads/[id]` render `SystemLeadDetail` từ `fe/components/system-screens.tsx`; toàn bộ sửa đổi lead detail của SE-fix-1 phải nằm tại đây. `fe/components/lead-detail.tsx` hiện không được route nào import và được giữ nguyên. `/leads`, `/`, `/reports`, `/assets`, `/settings` lần lượt render `SystemLeads`, `SystemDashboard`, `SystemReports`, `SystemAssets`, `SystemSettings` cũng từ `system-screens.tsx`; phần cài đặt users dùng `SystemSettings` tab Người dùng & vai trò. `fe/components/reports-view.tsx` cũng không được route nào import; empty states báo cáo đã được thêm vào `SystemReports`. `/admin` vẫn render `AdminPanel`. Các thay đổi SE-fix-1 ở các trang này được xác nhận trên component route đang dùng.
- Kiểm tra: backend `npm run build && npm test -- --runInBand` (31 suites, 147 tests); frontend `npm run build && npm test` (14 tests); `cd fe && npm run test:sidebar` (3 Playwright tests: sidebar bền vững, vùng cuộn danh sách cố định, và lead detail live). Screenshot sau sửa lưu tại `/home/dothienbinh/tlhair-codex-logs/se-fix-1-shots/`.
# SE-11 — API bot theo đặc tả v1.3 (06/12/2026)

Các endpoint dưới đây dùng prefix `/api`. Bot xác thực bằng `Authorization: Bearer <key>`.

| Bot | Method / path | Scope | Request | Response |
|---|---|---|---|---|
| Tìm khách | `POST /api/crawl-runs` | `crawl:write` | `{records: object[], criteria?, rawFile?}`; nhận header Sheet gốc hoặc camelCase | `{id, received, added, addedClean, duplicates, suspected, errors, results:[{row,status,leadId?,matchedLeadId?,criteria?,reason?}]}`; trạng thái từng dòng: `added`, `duplicate`, `suspected_duplicate`, `error` |
| Tìm khách | `GET /api/leads?missing=ig,phone&page=1&limit=50&search=...&status=new` | `leads:enrich` | Query phân trang; limit tối đa 100 | `{items, total, page, limit}`; thông tin lead gồm `placeId`, city, country, website, `secondaryContacts:[{type,value,source,createdAt}]` và trường hiện có |
| Tìm khách | `GET /api/leads/{id}` | `leads:enrich` hoặc `outreach:write` | — | Chi tiết lead; `secondaryContacts:[{type,value,source,createdAt}]`; scope tìm khách được đọc, không có quyền đọc hội thoại |
| Tìm khách | `PATCH /api/leads/{id}/contacts` | `leads:enrich` | Một hoặc nhiều trường liên hệ | Lead đã cập nhật, `conflicts:[{field,existing,incoming}]`, `warnings` |
| Tìm khách | `PATCH /api/leads/by-place/{placeId}/contacts` | `leads:enrich` | Như endpoint enrich theo id | Như endpoint enrich theo id |
| Grok Bot | `GET /api/stats?from=YYYY-MM-DD&to=YYYY-MM-DD` | `stats:read` | Ngày theo `Asia/Ho_Chi_Minh`; mặc định hôm nay | Báo cáo tổng hợp gồm funnel snapshot 6 trạng thái, `funnelInRange`, tin theo kênh, reply rate, lost reasons, doanh thu, leads/imports/crawl theo ngày, phân bố điểm, quota và `bySales`; không trả dữ liệu liên hệ hoặc tên khách |
| Grok Bot | `GET /api/reports?from=YYYY-MM-DD&to=YYYY-MM-DD` | `stats:read` | Như `/api/stats` | Cùng payload `/api/stats` |
| Sales | `GET /api/queue` | `outreach:write` | `limit?` | `{leads, quota, remaining, limit, used}`; lead có `rating`, `reviewsCount` |
| Sales | `GET /api/my-tasks` | `outreach:write` | — | `{awaitingReply: Lead[]}` |
| Sales | `POST /api/leads/{id}/claim`, `POST /api/leads/{id}/release` | `outreach:write` | — | Lead đã nhận hoặc thả; claim ngoài queue trả 409 |
| Sales | `GET /api/leads/{id}` | `outreach:write` | — | Chi tiết lead nếu thuộc sở hữu/đang giữ hoặc còn trong queue; trường hợp khác trả 403 |
| Sales | `GET /api/leads/{id}/conversations` | `outreach:write` | — | Hội thoại với cùng điều kiện quyền như chi tiết lead |
| Sales | `POST /api/leads/{id}/conversations` | `outreach:write` | `{direction,channel,content,template_id?}` | Tin nhắn, lead và trạng thái tính KPI |
| Sales | `PATCH /api/leads/{id}/status` | `outreach:write` | `{status,lostReason?,lostReasonNote?,skipReason?,skipReasonNote?}` | Lead đã chuyển trạng thái; `skipped` cần `skipReason` một trong `IG không tồn tại`, `Whatsapp không tồn tại`, `IG và Whatsapp không tồn tại`, `Khác`; `Khác` cần `skipReasonNote` |

Web UI uses `PATCH /leads/{id}/status`; Sales Bot uses `PATCH /api/leads/{id}/status` with scope `outreach:write`. Both accept the same payload below.

Sales API status example (use a key with `outreach:write` and a lead assigned to/held by that sales identity):

```sh
curl -X PATCH 'https://YOUR_HOST/api/leads/LEAD_ID/status' \
  -H 'Authorization: Bearer YOUR_API_KEY_HERE' -H 'Content-Type: application/json' \
  -d '{"status":"skipped","skipReason":"Khác","skipReasonNote":"Instagram profile does not exist"}'
```

Missing reason returns `400` (`Cần chọn lý do Bỏ qua`); a value outside the four allowed reasons returns `400` (`Lý do Bỏ qua không hợp lệ`); blank `skipReasonNote` for `Khác` returns `400` (`Vui lòng ghi chú khi chọn lý do Khác`); a lead outside the caller's ownership/hold scope returns `403`, and an unknown lead returns `404`. `skipped` is accepted from `new`, `contacted`, `replied`, or `interested`; `won` and `lost` are rejected. Admin can mark eligible leads; the owning sales user can mark, but only Admin can reopen to `new`.
| Sales | `POST /api/leads/{id}/orders` | `outreach:write` | `{currency,lines:[{product,quantity,unitPrice}],note?}` | Đơn hàng đã ghi; cần ghi đơn trước khi chuyển `won` |
| Sales | `PATCH /api/leads/{id}/do-not-contact` | `outreach:write` | `{doNotContact:true,reason}`; chỉ Admin được gửi `false` | Lead có cờ Không liên hệ; trước outbound sẽ giải phóng lượt giữ và ghi `droppedBeforeMessage` |
| Sales | `GET /api/system-notes`, `GET /api/templates` | `notes:read`, `outreach:write` | — | Ghi chú đang hoạt động; mẫu hoạt động `{id,name,channel,body}` |
| Sales | `GET /api/assets`, `PATCH /api/assets/posted` | `media:write` | Bộ lọc ngày; hoặc `{folder,filename,posted,postUrl?,postedAt?,channel?}` | Danh sách media; hoặc kết quả đánh dấu đã đăng. Alias giữ nguyên `/assets` |

**Báo cáo:** `funnel` là snapshot trạng thái hiện tại của toàn bộ lead; `funnelInRange` đếm sự kiện trạng thái phát sinh trong khoảng ngày được yêu cầu. `bySales` chỉ mang id và tên hiển thị nhân sự/khóa sales cùng số liệu tổng hợp. “Bỏ trước khi nhắn” được lưu theo actor và thời điểm, không bao gồm hội thoại hay định danh khách.

**Đếm crawl:** `suspected` là tập con của `added`: dòng `suspected_duplicate` vẫn tạo lead mới và nằm trong `added`; `addedClean = added - suspected` chỉ đếm lead mới không bị đánh dấu nghi trùng.

### Product designer v8

- Báo cáo định dạng ngày nguồn bằng helper dùng chung thành `dd/mm/yyyy`; chuỗi ngày thuần `YYYY-MM-DD` được giữ đúng ngày lịch, không bị lệch theo múi giờ. Bốn chỉ số tổng hợp nằm trên một hàng gọn, chuyển thành lưới 2×2 ở màn hình hẹp; phần nguồn khách và cột hiệu quả/media được kéo giãn cân bằng.
- Khu lưu trữ giảm đệm dọc trong thẻ ảnh. Nhãn đăng chỉ còn pill “Đã đăng”; người đăng và thời gian nằm dưới ở cỡ 13px, màu `#5B6475`, cho phép xuống dòng. Số lượt đăng lại vẫn là pill riêng khi bật `allowRepost`.
- Nhật ký trao đổi tách “Khách đã trả lời”/“Chưa trả lời” thành pill có khoảng cách riêng với tiêu đề mục.
- Dòng cập nhật gần nhất và nhãn kênh trong chi tiết khách dùng chữ 13px màu `#5B6475`.
- Frontend unit test kiểm tra `2026-11-07` hiển thị thành `07/11/2026`.

### SE-fix-2

- Điều hướng áp dụng chung mapping role theo quyền backend: Tổng quan và Khách hàng (`admin`, `sales_lead`, `lead_finder`, `viewer`); Lịch sử crawl (`admin`, `sales_lead`, `lead_finder`, `viewer`, theo `GET /api/crawl-runs`); Khu lưu trữ (`admin`, `sales_lead`, `viewer`, theo `GET /assets`); Báo cáo (`admin`, `reporter`, theo `GET /reports` trong `ReportsController`); Cài đặt (`admin`, do màn hình gọi API quản trị người dùng, API keys và ghi chú admin-only). Mapping nằm trong `fe/lib/nav-permissions.js` và có unit test.
- `/reports` kiểm tra cùng quyền phía client trước khi gọi API; các role không được phép nhận thẻ “Bạn không có quyền xem Báo cáo” cùng liên kết về Tổng quan.
- Thẻ ảnh khu lưu trữ dùng cột flex, khoảng cách 8px, đệm 12px và căn hàng lưới từ đầu; tên tệp một dòng có ellipsis và hiện đầy đủ qua `title` khi hover.
- `replyRate` là số lead có ít nhất một tin đến/chia cho số lead có ít nhất một tin gửi đầu tiên trong khoảng ngày; mỗi lead chỉ tính một lần, rate bằng 0 khi không có lead được liên hệ và luôn nằm trong 0..1. Top-level, từng `bySales` và màn hình Báo cáo dùng cùng cách tính.
- `scoreDistributionInRange` đếm lead được tạo trong khoảng ngày theo dải điểm tiềm năng. `scoreDistribution` giữ cùng dữ liệu như alias tương thích đã deprecated; cả hai đi kèm `scoreDistributionDefinition` giải thích phạm vi và trạng thái alias.
- Retest bot: chi tiết lead và các mục `GET /api/leads?missing=...` trả `secondaryContacts` từ LeadContact; danh sách dùng một truy vấn theo tập lead. Crawl dùng chung parser địa chỉ của sheet mapper, suy quốc gia từ `callingCode` hoặc địa chỉ khi thiếu Country Code. Thông báo class-validator mặc định được dịch sang tiếng Việt toàn cục, giữ nguyên cấu trúc 400; luật xác thực và đăng nhập không đổi.

### SE-fix-3

- `/api/stats` và `/api/reports` luôn trả đủ ba dải điểm tiềm năng theo thứ tự `0-39`, `40-69`, `70-100`; dải rỗng có count 0 và alias deprecated `scoreDistribution` giống hệt `scoreDistributionInRange`. Báo cáo web hiển thị cùng thứ tự.
- Thẻ tỷ lệ phản hồi bỏ dòng định nghĩa kỹ thuật; biểu tượng thông tin có tooltip truy cập được bằng tiêu đề, nhãn trợ năng và focus bàn phím.
- “Hiệu quả tiếp cận” tách số liệu theo kỳ khỏi snapshot trạng thái hiện tại. Số khách phản hồi và số tin nhận về dùng hai nhãn riêng; mỗi trạng thái chỉ hiện một lần.
- Các tiêu đề mục con trong thẻ Báo cáo có khoảng cách 24px phía trên và 8px tới dòng đầu tiên, trừ nhóm đầu tiên sát tiêu đề thẻ.
- Bộ lọc ngày nhập/hiển thị `dd/mm/yyyy`, kiểm tra ngày lịch hợp lệ bằng tiếng Việt, có lịch popover và các khoảng nhanh Hôm nay/7 ngày/30 ngày/Tháng này theo `Asia/Ho_Chi_Minh`. API tiếp tục nhận ngày ISO.
- Kiểm thử: unit test thứ tự dải điểm, parse/format ngày và khoảng nhanh sát nửa đêm UTC; Playwright kiểm tra tooltip, nhãn trạng thái, bỏ chữ `replyRate` khỏi trang và ngày định dạng sau khi chọn 7 ngày.
- Crawl parses a two-part address as city and region when `Country Code` is absent, infers country from `callingCode` when available, and skips a street-like first part containing digits; existing three-or-more-part parsing remains covered.

### SE-fix-4 (6.5b) — Lead chưa DM và thời gian chờ

- `GET /api/leads` nhận `sort=score_desc` (mặc định), `createdAt_asc`/`oldest`, `createdAt_desc`/`newest`; các kiểu sắp xếp ngày dùng `_id` làm khóa phụ ổn định qua các trang. Tham số không hợp lệ trả 400 tiếng Việt. `page`, `limit` hoặc `skip` phân trang; các bộ lọc `market`, `source`, `type`, `search`, `missing`, `phoneReview`, `status` kết hợp được với `notMessaged=true`.
- `notMessaged=true` chỉ lấy `status=new`, kể cả lead đang được giữ, và dùng anti-join với message `outbound`/`sent`; `inbound`/`reply` không tính là đã DM. Mặc định loại Không liên hệ, bản trùng và Nghi trùng; `includeDoNotContact=true` và `includeDuplicates=true` cho phép đưa lại. Danh sách web lưu `notMessaged`/`sort` trên URL, chip Chưa DM chọn oldest-first và bỏ chip khôi phục sort trước đó.
- Cột Đã chờ dùng ngày lịch `Asia/Ho_Chi_Minh` từ `createdAt` tới hôm nay; 0 ngày hiện “Hôm nay”. Tiêu đề cột đổi giữa cũ nhất và mới nhất. Điểm vẫn ở vị trí và màu hiện có. Đây chỉ là thứ tự hiển thị; `GET /api/queue` giữ thứ tự mục 6.6.
- `/api/stats` và `/api/reports` có `notMessagedByWait: {lt7,d7to30,gt30,total}` và `notMessagedByWaitDefinition`. Snapshot độc lập `from`/`to`, chỉ trả số đếm; tuổi ngày tính theo giờ Việt Nam và nhóm 7–30 bao gồm cả hai đầu.
- Index `lead_status_created_asc` trên `{status, createdAt, _id}` hỗ trợ lọc Mới và sắp xếp cũ nhất; `message_lead_direction` trên `{leadId,direction}` hỗ trợ anti-join outbound. Production đặt `autoIndex: false`, nên `LeadsService.onModuleInit()` gọi `createIndexes()` idempotent cho Lead và MessageLog: index có trong schema và được tạo lại khi khởi động sau restore, không cần script một lần.
- Kiểm thử: sort alias/khóa phân trang, query filter kết hợp và exclusions, queue order regression; MongoMemoryServer kiểm tra outbound/inbound và biên 6/7/30/31 ngày; stats kiểm tra cấu trúc count-only. Frontend kiểm tra ngày tại ranh giới nửa đêm UTC+7 và Playwright thao tác chip, URL, cột chờ, đảo chiều và sidebar.

### SE-fix-5 — Bộ lọc bản trùng và bảng Khách hàng hẹp

- API `GET /api/leads` nhận `duplicates=hide|include|only`, mặc định hide; invalid trả 400 tiếng Việt. Chế độ only gồm cả `hiddenAsDuplicate` và `suspectedDuplicate`. Alias cũ `duplicate=1` ánh xạ only, `includeDuplicates=true` ánh xạ include; `duplicates` có ưu tiên khi truyền cùng alias. Chế độ include không loại bản ghi nào.
- `duplicates=hide` (mặc định/Ẩn) loại `hiddenAsDuplicate` và `suspectedDuplicate` ở mọi trạng thái và danh sách. Bản ghi đang được giữ hoặc sở hữu bởi người gọi (`holdBy`/`ownerId`) vẫn hiện với chính người đó. `include`, `only`, alias cũ, thống kê nhóm tuổi chờ và hàng đợi giữ nguyên hành vi.
- Khách hàng có một select “Bản trùng” (Ẩn, Hiện kèm, Chỉ bản trùng) cạnh menu sắp xếp. URL lưu `duplicates=include|only`, bỏ tham số ở Ẩn; URL alias cũ được khôi phục. Không còn hai checkbox bản trùng; checkbox Không liên hệ vẫn giữ nguyên.
- Bảng giữ vùng cuộn cố định và header dính khi cuộn cả hai chiều. Cột Đã chờ, Điểm, Thao tác có bề rộng ổn định; Thị trường có thể ellipsis trước, nút Nhận khách không bị cắt. Trường Điểm giữ nguyên vị trí và màu.
- Kiểm thử: backend hide/include/only, alias, ưu tiên, lỗi 400 và kết hợp notMessaged/sort; frontend unit test ánh xạ URL; Playwright chọn only, kiểm tra URL/reload, bảng ở 820px/390px, không tràn ngang trang và sidebar ổn định.

### SE-fix-5b

- Bảng Khách hàng dùng chiều rộng khung ở 1440px với vùng dự phòng cuộn ngang từ 1080px trở xuống; Thị trường và tên khách nhận phần chiều rộng co lại, tên và thị trường có `title`, các cột điểm/chờ/trùng/trạng thái/người giữ/thao tác giữ bề rộng đủ dùng. Nút Nhận khách có khoảng đệm phải tối thiểu 12px.
- Menu sắp xếp và bộ lọc Bản trùng nằm trong một cụm không tách dòng ở 1440px/820px; cụm xếp dọc ở màn hình tới 480px.
- Playwright kiểm tra độ khít bảng và cụm bộ lọc bằng dữ liệu mock có tên/thị trường dài, gồm thời gian chờ 120 ngày.
- Tại breakpoint 480px trở xuống, màn Khách hàng chỉ để lộ ô tìm kiếm, chip lọc nhanh và nút `Bộ lọc (n)`; n đếm các bộ lọc đang bật trong panel, không tính sắp xếp. Panel có `aria-expanded`/`aria-controls`, đóng bằng Escape hoặc nút Đóng bộ lọc; thay đổi cập nhật URL ngay như trước. Ở 820px và desktop, bố cục menu không đổi.
- Kiểm thử bổ sung bộ đếm filter và Playwright tại 390×900 cho panel đóng/mở, lựa chọn trạng thái, ít nhất bốn hàng nhìn thấy, không tràn ngang trang và sidebar ổn định.

### SE-fix-5d

- Ở màn hình ≤480px, hàng tìm kiếm và nút Bộ lọc nằm cùng hàng, chip lọc nhanh nằm phía dưới; hàng tìm kiếm canh hai mép theo khung bảng để giảm chiều cao trước bảng.
- Các select trong panel dùng đủ chiều rộng content box, nhãn Bản trùng nằm phía trên select, và checkbox chiếm toàn hàng. Playwright kiểm tra độ thẳng hàng, chiều rộng đồng nhất và không tràn panel tại 390×900.

### SE-fix-5e

- Ô tìm kiếm Khách hàng dùng placeholder “Tìm khách…” và giữ nhãn truy cập mô tả các trường tìm kiếm. Ở ≤480px, chip lọc nhanh nằm một hàng cuộn ngang giữa hàng tìm kiếm/nút Bộ lọc và panel; kiểm tra Playwright xác nhận thứ tự, không tràn trang, cùng bố cục 1440/820px hiện có.
