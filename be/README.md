# TL Hair Outreach MVP

Ứng dụng gồm NestJS API + MongoDB ở `be/` và sales console Next.js ở `fe/`. Tài liệu này mô tả luồng đang có trong source. Bản thiết kế ban đầu nằm ở [tl_hair_outreach_mvp_full_architecture_guide.md](./tl_hair_outreach_mvp_full_architecture_guide.md); những phần chưa triển khai được ghi rõ là roadmap.

## Luồng hiện tại

### Khách hàng và hồ sơ liên hệ

1. Lead được crawl từ Apify Google Maps hoặc import qua `POST /leads`. Khi crawl, hệ thống chuẩn hóa Google Maps URL, domain website, Instagram và số điện thoại/WhatsApp để chỉ thêm lead chưa có; mỗi lần crawl lưu tổng kết quả, số lead mới và số lead đã có.
2. AI chấm điểm lead mới và lưu phân loại, điểm, hướng tiếp cận cùng ghi chú.
3. Trong danh sách khách hàng, mở **Chi tiết** để xem hồ sơ.
4. Mục **Thông tin liên hệ** cho phép thêm hoặc cập nhật số điện thoại và Instagram. Có thể nhập số điện thoại có mã quốc gia và tên tài khoản hoặc URL Instagram.

### Outreach: soạn và gửi thủ công

1. Chuyển lead sang hàng đợi outreach.
2. Soạn tin bằng AI hoặc nhập nội dung, sau đó lưu và duyệt.
3. Nhân viên gửi tin thủ công qua Instagram/WhatsApp.
4. Sau khi gửi bên ngoài ứng dụng, chọn **Đánh dấu đã gửi** để cập nhật trạng thái `contacted` và bộ đếm tối đa 50 tin/ngày.

Ứng dụng **không tự gửi DM/tin WhatsApp**. Endpoint `mark-sent` chỉ ghi nhận trạng thái, không gửi tin. Gửi tự động cần tích hợp API nhắn tin chính thức và cấu hình quyền/tài khoản phù hợp.

### Nội dung Instagram và Khu lưu trữ

Màn **Nội dung & Reels** (`/content`) mặc định hiển thị Post và Reel được tạo trong ngày hiện tại; có thể chuyển bộ lọc sang ngày cụ thể hoặc cả tháng. Cho phép tạo bản nháp từ ảnh/video đã tải lên, duyệt nội dung, publish các mục đã duyệt và xóa bản nháp. Xóa cần xác nhận; chỉ các trạng thái nháp, chờ duyệt hoặc lỗi (Reel còn cho phép `rendered`) mới được xóa. Việc xóa nội dung không xóa tài nguyên trong Khu lưu trữ.

Nút chọn media mở thư viện dạng lưới, có thể lọc theo loại ảnh/video. Tài nguyên đã được tham chiếu trong Post/Reel được đánh dấu **Đã dùng** cả trong thư viện chọn và trang **Khu lưu trữ** (`/assets`). Trên thẻ Post/Reel, bấm thumbnail để xem ảnh lớn hoặc mở video với điều khiển phát; đóng bằng nút ×, Escape hoặc bấm ra ngoài.

Post có hai chế độ. **Thủ công** giữ luồng chọn một media, chọn lịch và tạo bản chờ duyệt. **Tự động** lấy các ảnh/video chưa được dùng trong bất kỳ Post hoặc Reel nào từ Khu lưu trữ, tạo caption, tự duyệt và phân bổ lịch đều nhất có thể vào các giờ còn lại trong ngày. Chế độ tự động chạy mỗi ngày theo `POST_AUTOMATION_CRON` (mặc định `15 3 * * *`, tức 03:15 theo `APP_TIMEZONE`); bật chế độ chỉ kích hoạt cấu hình, lượt quét tiếp theo chạy theo lịch. Post tự động có cờ `createdByAutomation` và nhãn **Tự động** trên thẻ nội dung. Tắt chế độ chỉ dừng tạo Post tự động mới; các Post đã xếp lịch vẫn được publish. Reel tiếp tục hoạt động thủ công.

Nội dung đã duyệt được đăng tự động tại `scheduledAt`; nếu không chọn giờ, lịch mặc định là 19:00 kế tiếp theo `APP_TIMEZONE`. Cron kiểm tra hàng chờ mỗi giờ. Video từ Khu lưu trữ được upload binary từ backend lên Meta; Post ảnh vẫn cần URL ảnh công khai. Khi Meta credentials thiếu hoặc API từ chối đăng, trạng thái chuyển thành `failed` và có thể đưa lại vào hàng chờ từ giao diện.

## Chạy local

```bash
cd be
cp .env.example .env
npm install
docker compose up -d
npm run start:dev
```

API mặc định: `http://localhost:3000`.

Chạy frontend trong terminal khác:

```bash
cd fe
npm install
npm run dev
```

Sales console mặc định: `http://localhost:3001`. Frontend gọi `http://localhost:3000`; có thể đổi bằng `NEXT_PUBLIC_API_URL` trong `fe/.env.local`. Backend bật CORS theo `FRONTEND_ORIGIN`.

## Lịch tự động hiện có

Múi giờ lấy từ `APP_TIMEZONE` (mặc định `Asia/Ho_Chi_Minh`).

| Giờ | Công việc |
| --- | --- |
| 01:00 | Crawl lead từ Apify |
| 03:00 | Chấm điểm tối đa 50 lead mới |
| 04:00 | Soạn bản nháp outreach cho tối đa 50 lead đủ điều kiện |
| 09:00 | Tạo Reel draft |
| 10:00 | Tạo Instagram post draft nếu đang ở chế độ thủ công |
| Mỗi ngày, mặc định 03:15 | Ở chế độ tự động: tạo và tự duyệt Post từ media chưa dùng; lịch có thể đổi bằng `POST_AUTOMATION_CRON` |
| Mỗi giờ đúng giờ tròn | Publish nội dung đã duyệt có lịch đến hạn |

Không có cron tự gửi outreach. Danh sách outreach có thể được xem và thao tác trong sales console.

## API chính

### Leads

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| `POST` | `/leads` | Import danh sách lead |
| `GET` | `/leads` | Danh sách lead |
| `GET` | `/leads/:id` | Hồ sơ lead |
| `PATCH` | `/leads/:id/contact` | Cập nhật `phone` và `instagramUrl` |
| `POST` | `/leads/crawl` | Crawl Apify |
| `GET` | `/leads/crawl-history` | Lịch sử crawl, số lead mới và lead đã có |
| `POST` | `/leads/score` | Chấm điểm lead mới |
| `GET/PATCH` | `/leads/crawl-settings` | Đọc/cập nhật từ khóa crawl |

### Outreach

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| `GET` | `/outreach/daily-send-count` | Số tin đã ghi nhận trong ngày và giới hạn |
| `POST` | `/outreach/generate-daily-list` | Tạo danh sách outreach từ lead đủ điều kiện |
| `POST` | `/outreach/generate-message/:leadId` | Tạo bản nháp bằng AI |
| `PATCH` | `/outreach/:id/message-draft` | Lưu/sửa bản nháp |
| `PATCH` | `/outreach/:id/approve` | Duyệt lead/message |
| `PATCH` | `/outreach/:id/mark-sent` | Ghi nhận đã gửi thủ công |

### Content

Posts và Reels có endpoint tạo draft, duyệt, xóa bản nháp, xem nội dung theo ngày/tháng, retry đăng thất bại và publish các mục đã duyệt có lịch đến hạn. `GET /posts` và `GET /reels` nhận `date=YYYY-MM-DD` hoặc `month=YYYY-MM`; nếu không truyền tham số, API trả nội dung hôm nay theo `APP_TIMEZONE`. `POST /posts/generate-daily` nhận `imageUrl` hoặc `videoUrl` cùng `scheduledAt` tùy chọn; Reel nhận `inputVideoUrl` và `scheduledAt`. `GET /posts/automation` đọc chế độ Post; `PATCH /posts/automation` với `{ "enabled": true|false }` bật/tắt; `POST /posts/automation/run` chạy ngay nếu chế độ đang bật. Giờ đăng phải tròn giờ; bỏ trống sẽ mặc định 19:00 kế tiếp. `PATCH /posts/:id/retry` và `PATCH /reels/:id/retry` đưa nội dung lỗi về trạng thái đã duyệt và hẹn lần thử kế tiếp ở giờ tròn gần nhất. Chỉ nội dung `approved` mới được xử lý đăng. Xem controller trong `src/posts/` và `src/reels/` để biết contract chi tiết.

### Khu lưu trữ ảnh và video

Frontend có trang `/assets` để tải nhiều ảnh/video lên backend, xem và xóa file bằng modal xác nhận. File được lưu trên filesystem tại `be/uploads/YYYY/MM/DD/` theo `APP_TIMEZONE`, không lưu nội dung nhị phân trong MongoDB. Màn hình liệt kê trực tiếp các thư mục trên đĩa; bản nháp Post/Reel chỉ lưu URL tham chiếu đến media. Danh sách trả về cờ `isUsed`/`usedIn`, được tính từ các URL đã lưu trong Post và Reel. File được phục vụ qua `/uploads/...` và có thể lọc thư mục theo năm/tháng/ngày. API:

- `POST /assets/upload` — multipart field `file`; hỗ trợ JPG, PNG, WebP, MP4, MOV; tối đa 512 MB/tệp.
- `GET /assets?year=YYYY&month=MM&day=DD` — danh sách tài nguyên và cây thư mục.
- `DELETE /assets?folder=YYYY%2FMM%2FDD&filename=...` — xóa file khỏi filesystem backend.

Đặt `PUBLIC_API_URL` thành URL backend có thể truy cập từ Internet để đăng Post ảnh qua Instagram API. Video được upload trực tiếp từ ổ đĩa backend lên Meta, không cần URL media công khai. `META_GRAPH_API_VERSION` mặc định `v27.0`; credentials cần có quyền publish Instagram và tương thích với resumable upload. Có thể đổi thư mục lưu bằng `UPLOAD_DIR` (mặc định `uploads`). Sao lưu thư mục uploads cùng dữ liệu MongoDB.

## Tài liệu liên quan

- [Hướng dẫn frontend và API contract](../fe/FRONTEND_EXTRACTION_GUIDE.md)
- [Kiến trúc/roadmap ban đầu](./tl_hair_outreach_mvp_full_architecture_guide.md)
