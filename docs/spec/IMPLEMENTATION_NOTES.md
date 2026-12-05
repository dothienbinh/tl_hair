# Ghi chú triển khai

## Thứ tự danh sách Mới và nhãn bản trùng

- Mọi hàng đợi Mới dùng `potentialScore` (fallback `score`) giảm dần, `createdAt` mới nhất trước, `reviewsCount` giảm dần (thiếu/null đứng cuối), rồi `businessName` tăng dần với MongoDB collation `locale: 'vi'`. Aggregation tính khóa điểm và số đánh giá để giữ đúng fallback/null-last; index bổ trợ `lead_new_queue_sort` trên `{ status, potentialScore, createdAt, reviewsCount, businessName }`.
- `rating` và `reviewsCount` chỉ được ghi từ dữ liệu mới của crawl/bot; dữ liệu hiện hữu không được backfill.
- `npm run hide-duplicate-leads` chỉ lập kế hoạch và in JSON. Thêm `--apply` để gắn `hiddenAsDuplicate`/`duplicateOf` cho các cụm `LeadDuplicateLink`; script không xóa hay gộp lead. Chạy `npm run build` trước khi gọi script.

## Backend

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
- `PATCH /leads/:id/do-not-contact`: đặt cờ kèm lý do; chỉ Admin gỡ cờ.
- `PATCH /leads/:id/follow-up`: tạo hoặc hủy nhắc lại.
- `GET /reports?from=YYYY-MM-DD&to=YYYY-MM-DD`: báo cáo theo khoảng ngày.
- `GET /api/settings` và `PATCH /api/settings/:key`: đọc/cập nhật các giá trị cài đặt; cập nhật chỉ Admin.
- `GET/POST/PATCH /api/message-templates`: thư viện mẫu tin; thao tác tạo và sửa chỉ Admin, usage/reply count được ghi theo nhật ký tin.
- `PATCH /assets/allow-repost`: Admin bật/tắt quyền đăng lại cho media; mỗi Sales chỉ được ghi một lượt đăng cho cùng media.

### Cài đặt

Các giá trị được lưu trong collection `settings` theo key/value. Mặc định áp dụng khi key chưa tồn tại:

| Key | Mặc định | Ý nghĩa |
| --- | ---: | --- |
| `firstContactLimit` | 20 | Số lead Mới được liên hệ lần đầu mỗi Sales mỗi ngày Việt Nam. |
| `holdHours` | 24 | Thời gian giữ khách trước khi tự nhả nếu chưa liên hệ. |
| `maxReminders` | 3 | Số lần nhắc tối đa trước khi chuyển Không thành. |
| `reminderWindowDays` | 30 | Cửa sổ tính số lần nhắc. |
| `followUpIntervalDays` | 3 | Khoảng mặc định trước lần nhắc tiếp theo. |
| `duplicateRules` | name, phone, instagram, placeId, domain bật; tối thiểu 2 | Các tiêu chí và ngưỡng trùng. |
| `scoreWeights` | phone/WhatsApp 30, IG 25, website 15, email 10, address 10, Facebook 5, loại khách phù hợp 5 | Trọng số Điểm tiềm năng. |

Không có cron hoặc worker định kỳ. Hold hết hạn và nhắc đến hạn được rà soát idempotent khi đọc/ghi nghiệp vụ liên quan.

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
- Updated app navigation to show Tiếp cận and Lịch sử crawl, keep Nội dung & Reels out of the sidebar, and preserve earlier route redirects. `/follow-ups` now redirects to Tiếp cận and `/content` redirects to Khu lưu trữ.
- Added the style guide colors, Georgia headings, Arial body text, six status badges, channel indicators, score squares, hold pills, cards, tables, and the two permitted gradient banners. Removed the Google font dependency.
- Settings has tabs for users, bot keys, duplicate rules, potential score, care rules, catalogs/message templates, KPI, and system notes. Bot scopes match the backend-supported scope list; key secrets appear only in the one-time create/regenerate response.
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
