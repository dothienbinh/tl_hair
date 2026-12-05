# Kiểm tra nghiệm thu — TL Hair Outreach

Ngày kiểm tra: 02/12/2026. Đối chiếu theo DAC_TA_HE_THONG.md v1.3 và STYLE_GUIDE.md.

## Tiêu chí nghiệm thu chính (§12)

| # | Tiêu chí | Trạng thái | Bằng chứng kiểm thử | Hành vi trên giao diện |
|---|---|---|---|---|
| 1 | Gửi lại cùng dữ liệu crawl không tạo lead mới; bản ghi lặp có tiêu chí khớp. | Đạt | be/src/system-record/crawl-acceptance.mongo.spec.ts — stores the first raw crawl and skips its repeat as a duplicate with matching criteria | Lịch sử crawl hiển thị lượt nhận/thêm mới/trùng; xem được tên lead và tiêu chí khớp, tải được raw JSON. |
| 2 | Sales khác không được nhận hoặc nhắn lead đang được giữ/sở hữu; API trả 403. | Đạt | be/src/leads/workflow.spec.ts — rejects messages from another sales user while a lead is held | Hiện pill người giữ, ẩn nút Nhận khách và khóa ghi nhật ký đối với sales khác. |
| 3 | Chặn liên hệ lần đầu vượt KPI; tin tiếp theo không dùng suất mới. | Đạt | be/src/leads/first-contact-usage.spec.ts — reserves claims made during the Vietnam calendar day, does not count the current lead reservation again when recording its first message; be/src/leads/workflow.spec.ts — rejects the first message when the daily cap is exhausted | Bộ đếm X/20 tính cả lead đã nhận; khi hết suất, nút Nhận khách và Đánh dấu đã DM bị khóa ở danh sách, Tiếp cận và chi tiết lead. |
| 4 | Không liên hệ chặn mọi thao tác nhắn. | Đạt | be/src/leads/workflow.spec.ts — blocks outbound messages for a do-not-contact lead and sets the flag without reminder writes | Badge đỏ Không liên hệ; khóa mọi thao tác nhắn. Chỉ Admin gỡ cờ. |
| 5 | Không thể chuyển Không thành nếu thiếu lý do. | Đạt | be/src/leads/workflow.spec.ts — requires a lost reason before changing status; be/src/system-record/rules.spec.ts — enforces status transitions and a reason for lost leads | Chọn lý do trong danh mục; chọn Khác yêu cầu ghi chú trước khi lưu. |
| 6 | Hết thời gian giữ thì lead chưa liên hệ trở về trạng thái Mới; Không thành chỉ do người dùng chuyển thủ công. | Đạt | be/src/leads/workflow.spec.ts — uses the supplied current time when the lazy hold sweep expires a claim, logs a sent DM without creating reminders or automatically marking the lead lost; be/src/system-record/rules.spec.ts — expires an uncontacted hold at the configured instant | Mỗi lần tải danh sách/hồ sơ hoặc thao tác liên quan chạy sweep giữ khách lặp an toàn; chuyển Không thành yêu cầu lý do hợp lệ. |
| 7 | Tin gửi đổi trạng thái sang Đã liên hệ và ghi chấm kênh; tin nhận đổi sang Đã phản hồi. | Đạt | be/src/leads/workflow.spec.ts — logs a first Instagram message, moves the lead to contacted, and records its channel dot; moves a lead to replied when an inbound customer message is logged | Badge Đã liên hệ kèm chấm Instagram/WhatsApp; nhật ký ghi chiều, kênh, nội dung và thời gian. |
| 8 | Media đã đăng không đăng lại, trừ khi Admin cho phép và sales đó chưa đăng media. | Đạt | be/src/assets/assets.service.spec.ts — blocks an already posted item until Admin allows reposting, allows one repost per sales user after Admin enables reposting | Hai tab Đăng mạng xã hội/Gửi khách; badge người đăng/ngày và số lần đăng khi cho phép đăng trùng; nút chỉ mở cho sales chưa đăng. |

## Checklist theo phần (§1–§11)

| Phần | Trạng thái | Ghi chú |
|---|---|---|
| §1 Vai trò | Đạt | Admin, Sales, Chỉ xem; API key tách riêng theo role và scope. Quản lý người dùng cho phép đổi vai trò và bật/tắt tài khoản. |
| §2 Mô hình dữ liệu | Đạt | Có Lead, LeadContact, CrawlRun/CrawlDuplicate, LeadDuplicateLink, nhật ký trao đổi, MessageTemplate, media, MediaPost, Setting, ApiKey, SystemNote, User và AuditLog. Schema FollowUp cũ để lại nhưng không dùng; collection và dữ liệu hiện có không bị sửa. |
| §3 Crawl | Đạt | Endpoint nhận records JSON hoặc tệp raw JSON; criteria có thể rỗng/tự do; không có lịch chạy. CrawlDuplicate giữ raw record và tiêu chí khớp. |
| §4 Quy tắc trùng | Đạt | So sánh tiêu chí có ở cả hai bản ghi, ngưỡng tối thiểu 2 và hơn một nửa; bật/tắt từng tiêu chí trong Cài đặt. LeadDuplicateLink được hiển thị trong danh sách và chi tiết. |
| §5 Bổ sung liên hệ | Đạt | Giữ giá trị chính đã có, lưu giá trị mới khác vào LeadContact, cập nhật khóa trùng và tính lại điểm. |
| §6 Tiếp cận | Đạt | Sáu trạng thái; giữ khách 24h; KPI theo ngày Việt Nam; DNC; nhật ký; mẫu tin; Không thành thủ công với lý do bắt buộc; điểm tiềm năng có trọng số cài đặt được. Không có follow-up. |
| §7 Media | Đạt | Có hai thư viện, người đăng, dấu thời gian và quyền đăng trùng theo từng sales. Nội dung & Reels không nằm trong sidebar. |
| §8 Báo cáo | Đạt | Bộ lọc ngày; nguồn/crawl, chất lượng và phân bố điểm; trạng thái, phản hồi theo kênh/mẫu, doanh thu, DNC; tổng media theo thư viện. Không còn metric tồn đọng follow-up. |
| §9 Tổng quan | Đạt | Phễu sáu trạng thái và Việc hôm nay dùng số thực; không còn số tăng trưởng minh họa hoặc khối automation. |
| §10 Cài đặt | Đạt | Quản lý người dùng, key bot, trùng, trọng số, thời gian giữ khách, KPI, danh mục và ghi chú dùng chung. |
| §11 API bot | Đạt | Bearer key lưu hash; scope crawl:write, leads:enrich, notes:read; mỗi request cập nhật lần dùng cuối và ghi audit. |

## Còn mở / câu hỏi

- Cần Bính/BA xác minh 14 lead chưa rõ nguồn trong bộ dữ liệu cũ (708 lead so với 694 dòng import từ phone.xlsx). Migration vẫn ở chế độ dry-run mặc định và chưa được chạy trên cơ sở dữ liệu thật.
- Tệp raw JSON crawl được giới hạn 14 MiB để còn nằm trong giới hạn một tài liệu MongoDB; nếu cần lưu file lớn hơn, cần quyết định dùng lưu trữ ngoài/GridFS.
