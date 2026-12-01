# Tổng quan dự án TL Hair Outreach

> Hướng hiện tại: đây là **system of record**, không còn là công cụ tự crawl hay tự đăng bài. Bot ghi dữ liệu qua API; người dùng xem và điều khiển trên web. `AUTOMATION_ENABLED` mặc định `false`, nên Apify / Meta không chạy và không cần API key của họ. Chi tiết endpoint, header Cloudflare Access và biến môi trường nằm ở `be/README.md`. Phần dưới mô tả kiến trúc cũ và vẫn hữu ích khi đọc mã automation được giữ lại.

## 1. Giới thiệu

**TL Hair Outreach** là công cụ nội bộ hỗ trợ đội ngũ kinh doanh TL Hair tìm kiếm, đánh giá và chăm sóc khách hàng doanh nghiệp trong ngành tóc nối. Dự án kết hợp dữ liệu khách hàng tiềm năng, trợ lý AI, quy trình duyệt nội dung và lịch đăng Instagram trong một sales console.

Hệ thống hiện có hai phần chính:

- **Backend API (`be/`)**: xử lý nghiệp vụ, tích hợp dịch vụ ngoài, lưu dữ liệu MongoDB và chạy các tác vụ theo lịch.
- **Sales console (`fe/`)**: giao diện để nhân viên kinh doanh và quản trị viên theo dõi lead, xử lý outreach, quản lý media và vận hành nội dung.

Luồng tổng quát:

```text
Apify / nhập lead thủ công
          ↓
Chuẩn hóa, loại trùng và lưu lead
          ↓
AI đánh giá lead, gợi ý cách tiếp cận và soạn bản nháp
          ↓
Nhân viên xem hồ sơ, chỉnh sửa và duyệt
          ↓
Gửi tin thủ công qua Instagram hoặc WhatsApp
          ↓
Ghi nhận kết quả trong sales console

Media → tạo Post/Reel → duyệt hoặc tự động duyệt theo cấu hình
      → xếp lịch → backend đăng lên Instagram
```

## 2. Mục đích dự án

### Dành cho end user

End user chính là nhân viên sale, người phụ trách phát triển khách hàng và quản trị viên nội dung của TL Hair. Công cụ giúp họ:

1. **Tìm khách hàng tiềm năng có hệ thống**: lấy danh sách salon, nhà cung cấp và cơ sở kinh doanh tóc từ Google Maps thông qua Apify, hoặc nhập lead bằng API.
2. **Ưu tiên khách hàng cần liên hệ**: xem điểm chất lượng, loại hình kinh doanh, thị trường và gợi ý hướng tiếp cận do AI tạo; khi không cấu hình OpenAI, hệ thống có quy tắc chấm điểm dự phòng.
3. **Chuẩn bị outreach nhanh hơn**: tạo bản nháp tin nhắn theo hồ sơ lead, lưu, chỉnh sửa và duyệt trước khi gửi.
4. **Theo dõi tiến trình làm việc**: quản lý trạng thái lead từ mới đến đủ điều kiện, đã soạn, đã duyệt, đã liên hệ, đã phản hồi, quan tâm và chuyển đổi.
5. **Quản lý nội dung Instagram tập trung**: đưa ảnh/video vào thư viện, tạo Post hoặc Reel, xem trước, duyệt và theo dõi lịch đăng/trạng thái đăng.
6. **Giảm thao tác lặp**: các tác vụ crawl, scoring, tạo bản nháp nội dung và kiểm tra lịch đăng có thể chạy theo lịch cấu hình.

Mục tiêu kinh doanh là giúp đội ngũ dành nhiều thời gian hơn cho lead phù hợp và phản hồi thực tế, đồng thời duy trì nguồn nội dung giới thiệu sản phẩm và năng lực cung ứng của TL Hair.

### Đối tượng khách hàng mà hoạt động hướng tới

- Salon và chuyên viên nối tóc.
- Nhà cung cấp hoặc nhà bán sỉ sản phẩm tóc nối.
- Các doanh nghiệp trong ngành làm đẹp có nhu cầu mua tóc người và sản phẩm liên quan.

Tài liệu kiến trúc ban đầu đề cập các thị trường Mỹ, Anh, EU và Canada, cùng cách báo giá theo kg cho những thị trường này. Đây là định hướng nghiệp vụ; cách phân loại thực tế phụ thuộc dữ liệu lead và kết quả AI.

## 3. Công nghệ đang sử dụng

| Thành phần | Công nghệ | Vai trò |
| --- | --- | --- |
| Backend | Node.js, TypeScript, NestJS 11 | REST API và các module nghiệp vụ |
| Database | MongoDB, Mongoose 8 | Lưu lead, lịch sử crawl, bản nháp outreach, Post/Reel và thiết lập automation |
| Lập lịch | `@nestjs/schedule`, cron | Chạy crawl, chấm điểm, tạo bản nháp và publish nội dung đến hạn |
| AI | OpenAI Node SDK, Chat Completions API | Phân loại/chấm điểm lead, tạo message và caption, nhận diện vibe mẫu xu hướng |
| Thu thập dữ liệu | Apify Client | Gọi Actor Google Maps và lấy kết quả từ dataset |
| Gọi API ngoài | Axios | Kết nối Meta Graph API và dịch vụ bên ngoài |
| Lưu media | Filesystem backend | Lưu ảnh/video theo thư mục ngày; MongoDB giữ URL tham chiếu từ nội dung |
| Frontend | Next.js 15 App Router, React 19, TypeScript | Giao diện sales console chạy trên trình duyệt |
| Giao tiếp frontend/backend | `fetch` qua `fe/lib/api.ts`, JSON và multipart upload | Đọc dữ liệu, thao tác nghiệp vụ và tải media lên API |
| Môi trường local | Docker Compose, MongoDB 7, Redis 7 | Khởi chạy dịch vụ phụ trợ khi phát triển |

**Lưu ý về Redis/BullMQ:** package backend và Docker Compose có khai báo BullMQ, ioredis và Redis, nhưng luồng nghiệp vụ hiện tại chủ yếu dựa trên NestJS cron và xử lý trực tiếp. Không nên xem Redis/BullMQ là thành phần bắt buộc của các luồng đang chạy nếu chưa xác nhận việc tích hợp trong source.

## 4. Kiến trúc và ranh giới trách nhiệm

```text
Trình duyệt
  └─ Next.js / React sales console (fe, mặc định cổng 3001)
       └─ REST API qua NEXT_PUBLIC_API_URL
            └─ NestJS (be, mặc định cổng 3000)
                 ├─ MongoDB: dữ liệu nghiệp vụ
                 ├─ uploads/: media lưu trên filesystem
                 ├─ Apify: tìm lead Google Maps
                 ├─ OpenAI: AI qualification và nội dung
                 └─ Meta Graph API: đăng Instagram
```

- Frontend tập trung hiển thị dữ liệu và gửi yêu cầu thao tác. Business logic, lịch chạy, khóa tích hợp và truy cập cơ sở dữ liệu nằm ở backend.
- Backend chia module theo miền nghiệp vụ như `leads`, `outreach`, `posts`, `reels`, `assets`, `ai`, `apify` và `schedules`.
- MongoDB là nơi lưu dữ liệu nghiệp vụ. File media nằm ngoài MongoDB trong thư mục upload của backend.
- Các biến `NEXT_PUBLIC_*` thuộc frontend và được đóng gói cho trình duyệt; không đặt API key hoặc secret trong cấu hình frontend.

## 5. Luồng nghiệp vụ chi tiết

### 5.1. Thu thập và quản lý lead

1. Backend gọi Apify Google Maps theo từ khóa crawl đã cấu hình, hoặc tiếp nhận danh sách lead được nhập qua endpoint.
2. Dữ liệu được chuẩn hóa các trường như tên doanh nghiệp, quốc gia, thành phố, website, Instagram, điện thoại/WhatsApp và Google Maps URL.
3. Backend dùng các định danh có sẵn như Google Maps URL, website, Instagram và số điện thoại để phát hiện lead trùng; tên/địa chỉ có thể được dùng làm phương án dự phòng.
4. Mỗi lần crawl được ghi lịch sử với trạng thái và số kết quả tổng, số lead mới, đã có hoặc bị bỏ qua.
5. Nhân viên xem danh sách và hồ sơ lead trên `/leads`, cập nhật thông tin liên hệ khi cần.

### 5.2. Đánh giá lead bằng AI

1. Tác vụ scoring lấy các lead mới, tối đa 50 lead trong lịch chạy mặc định.
2. Khi có `OPENAI_API_KEY`, backend gửi thông tin lead tới OpenAI để nhận loại hình kinh doanh, điểm 1–100, thị trường có khả năng phù hợp, hướng tiếp cận và loại giá.
3. Nếu không có API key, hệ thống dùng quy tắc dự phòng cục bộ dựa trên thông tin như số điện thoại, website và từ khóa salon/nhà cung cấp.
4. Kết quả được lưu cùng lead để hiển thị, sắp xếp và phục vụ bước tạo danh sách outreach.

Điểm AI là gợi ý hỗ trợ ưu tiên, không thay thế việc nhân viên kiểm tra hồ sơ trước khi liên hệ.

### 5.3. Soạn, duyệt và gửi outreach

1. Nhân viên chọn lead đủ điều kiện hoặc tạo danh sách outreach từ lead phù hợp.
2. Backend tạo bản nháp theo kênh dự kiến (Instagram hoặc WhatsApp). Bản nháp có thể được tạo bằng OpenAI hoặc nội dung dự phòng.
3. Nhân viên kiểm tra thông tin, chỉnh sửa và lưu bản nháp trong hàng đợi.
4. Sau khi duyệt, nhân viên tự gửi tin từ tài khoản Instagram/WhatsApp của mình.
5. Nhân viên chọn **Đánh dấu đã gửi** để cập nhật trạng thái và bộ đếm gửi trong ngày.

**Giới hạn chức năng hiện tại:** ứng dụng không tự gửi DM Instagram hoặc tin WhatsApp. Thao tác `mark-sent` chỉ ghi nhận việc gửi đã thực hiện bên ngoài hệ thống; không thực hiện gửi tin. Tài liệu kiến trúc có đề cập tích hợp nhắn tin tự động trong tương lai, nhưng đây không phải luồng đang triển khai.

### 5.4. Quản lý media

1. Người dùng tải ảnh/video lên trang `/assets`.
2. Backend lưu file trên filesystem, theo cấu trúc mặc định `uploads/YYYY/MM/DD/` dựa trên múi giờ ứng dụng.
3. Trang thư viện cho phép lọc theo ngày/loại file, xem trước và xóa file.
4. API xác định media đã dùng hay chưa bằng cách dò URL được Post/Reel tham chiếu trong MongoDB.
5. Xóa một bản nháp Post/Reel không tự xóa file media. Xóa media khỏi thư viện không đồng nghĩa xóa bản ghi Post/Reel đang tham chiếu.

### 5.5. Tạo và đăng Post/Reel Instagram

**Post thủ công:** nhân viên chọn media, nhập/chỉnh sửa nội dung và giờ đăng, sau đó tạo bản nháp chờ duyệt.

**Post tự động:** khi bật cấu hình và tác vụ tự động đến lịch, backend lấy ảnh/video chưa được Post hoặc Reel sử dụng, tạo caption, tự duyệt Post và phân bổ lịch vào những khung giờ còn lại trong ngày. Tắt cấu hình sẽ ngăn các lượt tạo tự động tiếp theo; nội dung đã xếp lịch vẫn được xử lý theo lịch.

**Reel:** có thể tạo bản nháp, gắn media và duyệt qua giao diện. Trong source có module music/trend và endpoint render, nhưng tài liệu hiện hành không mô tả thu thập xu hướng hoặc tạo nhạc tự động như một pipeline hoàn chỉnh.

**Xuất bản:** backend kiểm tra mỗi giờ nội dung đã duyệt và đến hạn, sau đó gọi Meta Graph API. Video được tải dạng binary từ backend lên Meta; ảnh Post cần URL công khai. Nếu thiếu thông tin xác thực hoặc Meta trả lỗi, trạng thái nội dung được ghi là lỗi để người dùng xem và thử lại từ giao diện.

## 6. Lịch tác vụ hiện tại

Múi giờ lấy từ `APP_TIMEZONE`, mặc định `Asia/Ho_Chi_Minh`.

| Thời gian | Tác vụ |
| --- | --- |
| 01:00 mỗi ngày | Crawl lead từ Apify |
| 03:00 mỗi ngày | Chấm điểm tối đa 50 lead mới |
| 04:00 mỗi ngày | Tạo message draft cho tối đa 50 lead đủ điều kiện |
| 09:00 mỗi ngày | Tạo Reel draft |
| 10:00 mỗi ngày | Tạo Post draft theo chế độ thủ công |
| 03:15 mỗi ngày, mặc định | Chạy tạo Post tự động nếu đang bật; có thể thay đổi bằng `POST_AUTOMATION_CRON` |
| Mỗi giờ đúng giờ tròn | Đăng Post/Reel đã duyệt và đến lịch |

Không có tác vụ cron gửi outreach tự động.

## 7. Các màn hình dành cho người dùng

- **Tổng quan (`/`)**: KPI, phễu trạng thái lead, lead ưu tiên và tóm tắt nội dung.
- **Khách hàng tiềm năng (`/leads`)**: tìm kiếm, lọc, crawl, scoring và mở hồ sơ lead.
- **Chi tiết lead (`/leads/:id`)**: thông tin doanh nghiệp và cập nhật Instagram/điện thoại.
- **Lịch sử crawl (`/crawl-history`)**: xem từ khóa, trạng thái và số liệu từng lượt crawl.
- **Hàng đợi outreach (`/outreach`)**: tạo/sửa/duyệt message draft, ghi nhận tin đã gửi.
- **Nội dung & Reels (`/content`)**: tạo và xem Post/Reel, duyệt, xếp lịch, retry nội dung lỗi.
- **Khu lưu trữ (`/assets`)**: tải lên, lọc, xem trước và xóa media.
- **Cài đặt (`/settings`)**: hướng dẫn vận hành và thông tin cấu hình liên quan.

## 8. Các trạng thái nghiệp vụ quan trọng

Lead có thể đi qua các trạng thái `new → qualified → drafted → approved → contacted → replied → interested → converted`. Các trạng thái này biểu thị tiến trình sale; một số bước như phản hồi, quan tâm và chuyển đổi cần được người dùng cập nhật theo kết quả thực tế.

Post/Reel đi qua các trạng thái như bản nháp/chờ duyệt, đã duyệt, đang đăng, đã đăng hoặc lỗi. Chỉ nội dung `approved` có thời gian đăng đến hạn mới được tác vụ publish xử lý.

## 9. Cấu hình và chạy môi trường phát triển

### Backend

Tạo `be/.env` dựa trên `be/.env.example`, sau đó thiết lập các biến cần thiết. Tên biến thường dùng:

- `PORT`: cổng API, mặc định `3000`.
- `MONGO_URI`: kết nối MongoDB.
- `OPENAI_API_KEY`, `OPENAI_MODEL`: tích hợp và lựa chọn model OpenAI.
- `APIFY_TOKEN`, `APIFY_GOOGLE_MAPS_ACTOR_ID`: tích hợp crawl.
- `INSTAGRAM_BUSINESS_ACCOUNT_ID`, `META_ACCESS_TOKEN`, `META_GRAPH_API_VERSION`: tích hợp đăng Instagram.
- `PUBLIC_API_URL`: URL public của backend để Meta truy cập ảnh.
- `APP_TIMEZONE`, `POST_AUTOMATION_CRON`: múi giờ và lịch tạo Post tự động.
- `FRONTEND_ORIGIN`: origin frontend được phép gọi API.
- `UPLOAD_DIR`: thư mục media, mặc định `uploads`.

Lệnh khởi chạy theo README backend:

```bash
cd be
cp .env.example .env
npm install
docker compose up -d
npm run start:dev
```

### Frontend

Trong terminal khác:

```bash
cd fe
npm install
npm run dev
```

Console mặc định ở `http://localhost:3001`; API mặc định ở `http://localhost:3000`. Có thể đặt `NEXT_PUBLIC_API_URL` trong `fe/.env.local` nếu backend ở địa chỉ khác.

## 10. Dữ liệu, bảo trì và giới hạn cần biết

- Sao lưu MongoDB và thư mục media `uploads/`; hai nơi này chứa các phần bổ sung của dữ liệu dự án.
- Cấu hình quyền truy cập đúng cho MongoDB, khóa OpenAI, Apify và Meta trong môi trường triển khai; không đưa secret vào frontend.
- Muốn đăng ảnh qua Instagram Graph API, `PUBLIC_API_URL` phải truy cập được từ Internet và Meta phải truy cập được URL ảnh. Video thư viện được backend gửi trực tiếp lên Meta.
- Việc đăng phụ thuộc quyền, token, tài khoản Instagram phù hợp và giới hạn của Meta API.
- Dữ liệu từ nguồn crawl và kết quả AI cần được nhân viên rà soát trước khi sử dụng trong giao tiếp khách hàng.
- Tài liệu kiến trúc cũ (`be/tl_hair_outreach_mvp_full_architecture_guide.md`) có các ý tưởng roadmap như tự động gửi DM/WhatsApp, follow-up, chatbot, phân tích xu hướng và dựng Reel bằng nhạc. Cần xem đó là định hướng tham khảo; README backend và source hiện tại mới phản ánh hành vi đang có.

## 11. Vị trí mã nguồn và tài liệu liên quan

- Backend API: `be/src/`
- Frontend sales console: `fe/app/`, `fe/components/`, `fe/lib/`
- Hướng dẫn backend, API và luồng vận hành: `be/README.md`
- Hướng dẫn frontend và API contract: `fe/FRONTEND_EXTRACTION_GUIDE.md`
- Tài liệu kiến trúc/roadmap ban đầu: `be/tl_hair_outreach_mvp_full_architecture_guide.md`

