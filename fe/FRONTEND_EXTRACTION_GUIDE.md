# TL Hair Sales Console — Tổng quan & hướng dẫn tách Frontend

Tài liệu này mô tả frontend Next.js của **TL Hair Outreach MVP** và cách tách nó thành một source/repository độc lập. Luồng trong tài liệu bám theo source hiện tại; gửi outreach tự động chưa được triển khai.

## 1. Mục đích hệ thống

TL Hair Sales Console là giao diện vận hành sale cho team TL Hair. Frontend hiển thị dữ liệu từ NestJS API, hỗ trợ team theo dõi và thao tác trên các luồng:

```text
Apify / import thủ công
        ↓
      Lead MongoDB
        ↓
   AI scoring + AI draft
        ↓
  Hồ sơ khách hàng / chỉnh sửa liên hệ
        ↓
  Outreach: soạn → duyệt → gửi thủ công bên ngoài → đánh dấu đã gửi

AI content → Post/Reel → Duyệt → Instagram publish
```

Hiện tại, frontend là **sales operation console**; toàn bộ business logic, database, cron và API key vẫn nằm ở backend NestJS.

## 2. Cấu trúc source hiện tại

```text
tool_hair/                         # Workspace hiện tại
├── be/                             # Backend NestJS repository
│   ├── src/                         # NestJS API + MongoDB + cron jobs
│   ├── .env.example
│   └── README.md
├── fe/                             # Frontend có thể tách độc lập
│   ├── app/
│   │   ├── page.tsx                # Dashboard
│   │   ├── leads/page.tsx          # Quản lý lead
│   │   ├── crawl-history/page.tsx  # Lịch sử crawl Apify
│   │   ├── outreach/page.tsx       # Hàng đợi outreach
│   │   ├── content/page.tsx        # Post và Reels
│   │   ├── assets/page.tsx         # Khu lưu trữ ảnh/video
│   │   ├── settings/page.tsx       # Cấu hình hệ thống
│   │   └── globals.css             # Style responsive
│   ├── components/
│   │   ├── app-shell.tsx           # Sidebar, topbar, app layout
│   │   ├── dashboard.tsx
│   │   ├── leads-board.tsx
│   │   ├── outreach-board.tsx
│   │   ├── content-hub.tsx
│   │   └── ui.tsx                  # UI dùng chung
│   ├── lib/
│   │   ├── api.ts                  # API client + TypeScript models
│   │   └── presentation.ts         # Nhãn trạng thái, format dữ liệu
│   ├── package.json
│   └── next.config.ts
└── FRONTEND_EXTRACTION_GUIDE.md
```

Thư mục cần tách nguyên vẹn là `fe/`.

## 3. Công nghệ frontend

| Hạng mục | Công nghệ |
| --- | --- |
| Framework | Next.js 15, App Router |
| Ngôn ngữ | TypeScript |
| UI | React 19, CSS thuần responsive |
| Data fetching | Browser `fetch` qua `lib/api.ts` |
| Port mặc định | `3001` |
| Backend API mặc định | `http://localhost:3000` |

Frontend không chứa database, API key của OpenAI/Apify/Meta, hay logic cron.

## 4. Các màn hình

### Dashboard — `/`

- KPI tổng số lead, lead chất lượng, số lead đã gửi và tỷ lệ quan tâm.
- Phễu trạng thái `new → qualified → drafted → approved → contacted → replied → interested → converted`.
- Nút chạy thủ công: crawl lead, AI scoring, tạo hàng đợi outreach.
- Bảng lead ưu tiên theo điểm AI.
- Tóm tắt content trong ngày.

### Lead management — `/leads`

- Danh sách lead và tìm kiếm/lọc theo trạng thái.
- Chạy crawl Apify.
- Chạy AI scoring cho lead mới.
- Hiển thị thông tin thị trường, phân loại, score và outreach angle.
- Mở hồ sơ lead và thêm/cập nhật số điện thoại, Instagram.

### Lịch sử crawl — `/crawl-history`

- Xem từng lần crawl Apify, từ khóa, trạng thái, tổng kết quả, số khách hàng mới và số khách hàng đã có.
- Lead được nhận diện theo Google Maps URL, website, Instagram, số điện thoại/WhatsApp; tên và địa chỉ chỉ là lớp dự phòng để giảm tạo trùng lặp khi thiếu thông tin liên hệ.

### Outreach queue — `/outreach`

- Danh sách lead có thể tiếp cận.
- Tạo AI message draft theo từng lead.
- Sửa và lưu nội dung message draft.
- Duyệt message.
- Sau khi gửi thủ công qua Instagram/WhatsApp, đánh dấu đã gửi để ghi nhận trạng thái và bộ đếm ngày.
- Không tự gửi tin. `mark-sent` chỉ cập nhật dữ liệu trong backend.

### Content & Reels — `/content`

- Mặc định hiển thị Post/Reel được tạo trong ngày hiện tại. Có thể chọn một ngày cụ thể hoặc chọn tháng để xem toàn bộ nội dung được tạo trong tháng đó.
- Tạo Post ảnh/video hoặc Reel từ media trong Khu lưu trữ. Nút chọn media mở thư viện dạng lưới theo loại.
- Post hỗ trợ chế độ **Thủ công** (chọn media và lịch, sau đó chờ duyệt) và **Tự động** (backend chỉ lấy media chưa được dùng trong Post hoặc Reel, tự tạo, tự duyệt và chia lịch đều vào các giờ còn lại trong ngày). Chế độ tự động được lưu ở backend, chạy hàng ngày theo `POST_AUTOMATION_CRON` (mặc định 03:15 theo `APP_TIMEZONE`); Post tự động có cờ `createdByAutomation` và nhãn riêng trên thẻ. Reel vẫn tạo thủ công.
- Có thể nhập giờ đăng theo giờ tròn theo `APP_TIMEZONE`. Bỏ trống thì mặc định 19:00 kế tiếp.
- Cờ **Đã dùng** được hiển thị nếu URL tài nguyên đã được tham chiếu bởi một Post hoặc Reel.
- Bấm thumbnail trên thẻ Post/Reel để xem ảnh hoặc video trong modal; video có điều khiển phát. Modal đóng bằng nút ×, Escape hoặc bấm ngoài vùng xem.
- Duyệt nội dung để đưa vào hàng chờ tự động đăng theo lịch. Cron backend kiểm tra mỗi giờ; nội dung lỗi có nút đăng lại để xếp vào giờ tròn kế tiếp.
- Xóa bản nháp có modal xác nhận. Backend chỉ cho xóa các trạng thái nháp được hỗ trợ; xóa bản nháp không xóa file trong Khu lưu trữ.
- Video Post/Reel được backend upload trực tiếp từ Khu lưu trữ lên Meta. Post ảnh cần URL ảnh công khai.

### Khu lưu trữ — `/assets`

- Upload và duyệt ảnh/video theo thư mục năm/tháng/ngày; lọc loại media và ngày lưu.
- Xem thumbnail ảnh/video, cờ tài nguyên đã được dùng và xóa file với modal xác nhận.
- Tệp nằm trên filesystem backend ở `uploads/YYYY/MM/DD`; MongoDB giữ URL tham chiếu trong Post/Reel chứ không chứa bytes của file.

### Settings — `/settings`

- Hướng dẫn chạy local server.
- Lịch automation.
- Danh sách external integration cần cấu hình ở backend.

## 5. Cấu hình frontend

Tạo `fe/.env.local` (file này không có sẵn trong source):

```env
NEXT_PUBLIC_API_URL=http://localhost:3000
NEXT_PUBLIC_APP_TIMEZONE=Asia/Ho_Chi_Minh
```

Khi deploy frontend và backend ở hai domain khác nhau, dùng URL public của backend:

```env
NEXT_PUBLIC_API_URL=https://api.example.com
NEXT_PUBLIC_APP_TIMEZONE=Asia/Ho_Chi_Minh
```

`NEXT_PUBLIC_*` được nhúng vào bundle browser khi build. Không đặt secret vào file này.

## 6. API contract frontend đang sử dụng

Frontend gọi các endpoint NestJS sau. Khi tách backend hoặc refactor API, cần duy trì contract này hoặc sửa `lib/api.ts` và các components gọi action.

### Leads

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| `GET` | `/leads?limit=0` | Danh sách lead không giới hạn |
| `GET` | `/leads/:id` | Chi tiết hồ sơ lead |
| `PATCH` | `/leads/:id/contact` | Cập nhật số điện thoại và Instagram |
| `POST` | `/leads/crawl` | Crawl lead từ Apify |
| `GET` | `/leads/crawl-history?limit=100` | Lịch sử crawl cùng số lead mới/đã có |
| `POST` | `/leads/score` | AI scoring lead mới |

### Outreach

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| `POST` | `/outreach/generate-daily-list` | Tạo daily outreach queue |
| `POST` | `/outreach/generate-message/:leadId` | Tạo AI message draft |
| `PATCH` | `/outreach/:id/message-draft` | Lưu/sửa message draft |
| `PATCH` | `/outreach/:id/approve` | Duyệt lead/message |
| `PATCH` | `/outreach/:id/mark-sent` | Ghi nhận tin đã gửi thủ công |
| `GET` | `/outreach/daily-send-count` | Bộ đếm đã gửi và giới hạn ngày |

### Content

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| `GET` | `/posts/today` | Danh sách post hôm nay |
| `GET` | `/posts?date=YYYY-MM-DD` hoặc `/posts?month=YYYY-MM` | Danh sách post theo ngày hoặc tháng; bỏ tham số để lấy hôm nay |
| `POST` | `/posts/generate-daily` | Tạo post draft |
| `GET` | `/posts/automation` | Đọc chế độ tạo Post tự động |
| `PATCH` | `/posts/automation` | Bật/tắt chế độ Post tự động |
| `POST` | `/posts/automation/run` | Chạy ngay luồng tạo/tự duyệt Post khi chế độ tự động đang bật |
| `PATCH` | `/posts/:id/retry` | Đưa post lỗi vào hàng chờ đăng ở giờ tròn kế tiếp |
| `PATCH` | `/posts/:id/approve` | Duyệt post |
| `DELETE` | `/posts/:id` | Xóa post đang là bản nháp |
| `POST` | `/posts/publish-approved` | Xử lý post đã duyệt và đến giờ đăng |
| `GET` | `/reels/today` | Danh sách Reel hôm nay |
| `GET` | `/reels?date=YYYY-MM-DD` hoặc `/reels?month=YYYY-MM` | Danh sách Reel theo ngày hoặc tháng; bỏ tham số để lấy hôm nay |
| `POST` | `/reels/generate-daily` | Tạo Reel draft |
| `PATCH` | `/reels/:id/retry` | Đưa Reel lỗi vào hàng chờ đăng ở giờ tròn kế tiếp |
| `POST` | `/reels/render/:id` | Render video Reel từ file input local và track nhạc local |
| `PATCH` | `/reels/:id/approve` | Duyệt Reel |
| `DELETE` | `/reels/:id` | Xóa Reel đang là bản nháp |
| `POST` | `/reels/publish-approved` | Xử lý Reel đã duyệt và đến giờ đăng |

### Khu lưu trữ

| Method | Endpoint | Chức năng |
| --- | --- | --- |
| `GET` | `/assets?year=YYYY&month=MM&day=DD` | Duyệt thư mục và lấy URL tài nguyên |
| `POST` | `/assets/upload` | Upload multipart file ảnh/video |
| `DELETE` | `/assets?folder=YYYY%2FMM%2FDD&filename=...` | Xóa tệp khỏi filesystem |

Asset được lưu ở backend trong `uploads/YYYY/MM/DD`. API danh sách tính `isUsed` và `usedIn` từ các URL được Post/Reel tham chiếu. `PUBLIC_API_URL` cần cho đăng Post ảnh; video được gửi dạng binary trực tiếp từ filesystem backend tới Meta. Màn Nội dung & Reels lấy asset từ thư viện để gắn ảnh/video vào draft.

TypeScript models hiện đặt trong `fe/lib/api.ts`:

```ts
type Lead = {
  _id: string;
  businessName: string;
  country?: string;
  city?: string;
  type?: string;
  score?: number;
  status: string;
  phone?: string;
  instagramUrl?: string;
  messageDraft?: string;
  outreachAngle?: string;
};
```

## 7. Những thay đổi backend phải giữ sau khi tách FE

Khi frontend trở thành repository khác, backend vẫn cần giữ các thay đổi sau:

### CORS

`src/main.ts` đã bật CORS và đọc biến `FRONTEND_ORIGIN`.

```env
# Backend .env
FRONTEND_ORIGIN=http://localhost:3001
```

Khi frontend deploy ở domain mới:

```env
FRONTEND_ORIGIN=https://sales.example.com
```

Nếu có nhiều origin, phân tách bằng dấu phẩy:

```env
FRONTEND_ORIGIN=https://sales.example.com,http://localhost:3001
```

### Cron automation

`src/schedules/schedules.service.ts` đang chạy theo `APP_TIMEZONE`:

| Giờ | Công việc |
| --- | --- |
| 01:00 | Crawl lead từ Apify |
| 03:00 | AI score lead mới |
| 04:00 | Tạo outreach message draft |
| 09:00 | Tạo Reel draft |
| 10:00 | Tạo Instagram post draft |
| Mỗi giờ đúng giờ tròn | Đăng nội dung đã duyệt, đến lịch |

Không có lịch gửi outreach tự động. Cron 04:00 chỉ tạo bản nháp; nhân viên cần gửi thủ công và sau đó ghi nhận trong console.

```env
APP_TIMEZONE=Asia/Ho_Chi_Minh
```

## 8. Các bước tách sang repository mới

1. Tạo repository mới, ví dụ `tl-hair-sales-console`.
2. Copy toàn bộ nội dung thư mục `fe/` sang root repository mới.
3. Tạo `.env.local` với `NEXT_PUBLIC_API_URL` trỏ tới backend.
4. Cài dependencies và kiểm tra build:

```bash
npm install
# Tạo .env.local theo hướng dẫn ở mục 5
npm run build
npm run dev
```

5. Cập nhật backend `FRONTEND_ORIGIN` sang URL frontend mới.
6. Cập nhật `NEXT_PUBLIC_API_URL` sang URL backend tương ứng.
7. Không copy `.next/`, `node_modules/`, `.env.local` hoặc API keys vào repository mới.

Sau khi xác nhận repository frontend hoạt động độc lập, có thể xóa thư mục `fe/` khỏi repository backend. Chỉ làm bước đó sau khi đã có backup/commit ở repository frontend.

## 9. Chạy trên một máy tính làm server

Trong môi trường local, cần chạy ba tiến trình/dịch vụ:

```text
MongoDB + Redis       docker compose up -d
NestJS API            npm run start:dev       # cổng 3000
Next.js Sales Console cd <frontend> && npm run start  # cổng 3001
```

Build production frontend:

```bash
npm install
npm run build
npm run start
```

Để chạy bền vững sau khi restart máy, nên dùng process manager như PM2 hoặc systemd và reverse proxy Nginx/Caddy. Khi mở từ Internet, cần HTTPS, authentication cho dashboard và firewall; không nên expose trực tiếp các endpoint publish/crawl công khai.

## 10. Các giới hạn cần xử lý ở phase tiếp theo

- Gửi tin tự động thật chưa được kết nối: cần WhatsApp Cloud API hoặc Instagram Messaging API với quyền hợp lệ, opt-in và rate limits.
- Dashboard hiện tổng hợp từ danh sách lead phía client. Khi dữ liệu lớn, nên bổ sung endpoint backend `GET /reports/dashboard` để trả KPI đã aggregate.
- Chưa có authentication/role-based access. Cần thêm trước khi đưa lên mạng công khai.
- Instagram Post cần `imageUrl` công khai; Reel cần `outputVideoUrl` công khai. Local path không thể được Meta fetch trực tiếp.
- Cần thêm tests cho frontend và backend API contract.
- Cron cần distributed lock/BullMQ trước khi chạy nhiều backend instances.

## 11. Lệnh build trước khi tách

Trong frontend repository:

```bash
npm run build
```

Trong backend repository:

```bash
npm run typecheck
npm run build
```
