# Đặc tả hệ thống — TL Hair Outreach (web nội bộ)
Phiên bản 1.6, ngày 25/12/2026 (1.6: làm rõ tự cuộn nội dung dài và thêm lịch Thống kê Seeding theo ngày VN, kèm modal chi tiết tick. Các thay đổi trước: 1.3: **bỏ toàn bộ chức năng nhắc lại (follow-up)**, Không thành chỉ đánh dấu thủ công — anh Bính chốt 05/12/2026. 1.2: bỏ màn Tiếp cận, chỉ giữ màn Khách hàng; nhận khách, ghi DM, đổi trạng thái **chủ yếu do bot sales làm qua API, web vẫn thao tác được**; sửa thông tin do bot tìm kiếm khách hàng làm qua API — mục 1, 5, 6.2, 6.5, 11; anh Bính chốt 05/12/2026. 1.1: thêm quy tắc chuẩn hóa SĐT, mục 3.1; Admin không bị giới hạn KPI, mục 6.3; thứ tự xếp lead Mới, mục 6.6; xử lý trùng trong dữ liệu cũ, mục 4). Người viết: Business Analyst. Người duyệt: anh Bính.
Web hiện tại: https://app.tlhairvietnam.com/ (mã nguồn tham chiếu: /workspace/tlhair/repo)
UI: theo /workspace/tlhair/design/style-guide/STYLE_GUIDE.md (Product designer). Chữ thân dùng Arial, tiêu đề dùng Georgia.

## 0. Nguyên tắc
- Web là **nơi lưu trữ trung tâm**. Bot (tìm kiếm khách hàng, sales...) đọc/ghi qua API, không phải tự nhớ.
- Mọi hành động quan trọng đều ghi lại ai làm, lúc nào (audit).
- Dữ liệu luôn lưu theo từng user, kể cả khi báo cáo đang hiển thị tổng hệ thống.
- Toàn bộ chữ trên giao diện là tiếng Việt. Không hiển thị số giả (ví dụ +18%, 12%), không lộ lệnh docker/npm hay tên biến môi trường.

### Kiểm tra VPN — `GET /api/vpn-check`
- Yêu cầu đăng nhập phiên hoặc API key còn hiệu lực; không cần scope riêng. Khi sales tạm dừng, endpoint này vẫn hoạt động.
- Backend chỉ đọc IP khách từ header `CF-Connecting-IP`; thiếu hoặc sai định dạng trả `vpn: false`. Header này chỉ đáng tin với request đi qua Cloudflare.
- Phản hồi có `vpn` (boolean), `checkedAt` (ISO), `client` và `server` (mỗi bên gồm `ip`, `hostname`, `org`, `city`, `region`, `country`, trường chi tiết có thể là `null`). `reason` chỉ có khi `vpn` là false: `missing_client_ip`, `invalid_client_ip`, `server_ip_unavailable`, `ip_mismatch`, `internal_error`.
- IP công khai của server và thông tin tra cứu theo IP được cache trong bộ nhớ 5 phút; lỗi xác định IP server không được cache. Mỗi lần kiểm tra ghi vào `vpnchecklogs`, tự xóa sau 90 ngày.
- Thanh trên của web nội bộ tự kiểm tra VPN sau khi đăng nhập; nút **Kiểm tra VPN** cho phép kiểm tra lại bằng phiên `tl_session` của trình duyệt, không cần API key.

## 1. Vai trò
| Vai trò | Quyền |
|---|---|
| Admin | Toàn quyền, gồm Cài đặt, cho phép đăng trùng media, mở lại khách, thả khách đang giữ |
| Sales (bot sales, qua API) | Lấy hàng đợi, nhận khách, ghi nhật ký DM, đổi trạng thái khách của mình, đánh dấu đăng media. Làm chủ yếu qua API; người có vai trò Sales vẫn thao tác được trên web (v1.2) |
| Bot tìm kiếm khách hàng (qua API) | Đẩy dữ liệu crawl, tìm thêm thông tin khách trên web và điền vào lead (v1.2) |
| Chỉ xem | Chỉ đọc mọi màn, trừ Cài đặt |
| Bot (API key) | Theo phạm vi (scope) cấp cho từng key, xem mục 11 |

**Phân vai giao diện (v1.2, anh Bính chốt 05/12/2026):** web chỉ còn **màn Khách hàng** (bỏ màn Tiếp cận) để tìm, lọc, xem điểm, lịch sử DM và trạng thái. Nhận khách, ghi DM, đổi trạng thái **chủ yếu do bot sales làm qua API**, nhưng **web vẫn thao tác được** (anh Bính chốt 05/12/2026): Sales làm được trên web với khách của mình, Admin làm được tất cả. Sửa thông tin khách do bot tìm kiếm khách hàng làm qua API; trên web Admin sửa tay được. Web và API dùng chung một bộ quy tắc ở backend (KPI, giữ 24h, chủ lead, Không liên hệ, chỉ nhận lead trong hàng đợi). Mỗi lead ghi rõ ai cập nhật lần cuối (bot tìm kiếm, bot sales, người dùng) và lúc nào; lịch sử hiện điểm cũ → điểm mới khi điểm đổi.

## 2. Mô hình dữ liệu (tối thiểu)
- **Lead**: id, tên, loại khách, thị trường, nguồn, địa chỉ, website/domain, placeId, SĐT, WhatsApp, IG, Facebook, email, điểm tiềm năng, trạng thái, kênh đã DM (ig, whatsapp), `owner_id`, `hold_by`, `hold_until`, `do_not_contact` (bool) + `dnc_reason` + `dnc_by` + `dnc_at`, `lost_reason`, `crawl_run_id`, thời điểm tạo/cập nhật.
- **LeadContact** (liên hệ phụ): lead_id, loại (phone/ig/...), giá trị, nguồn (bot/user), thời điểm.
- **CrawlRun**: id, bot, thời điểm, tiêu chí (JSON, có thể rỗng), file raw, số nhận, số thêm mới, số trùng bỏ qua, số lỗi dữ liệu.
- **CrawlDuplicate**: crawl_run_id, bản ghi raw, lead trùng (id hoặc "trùng trong cùng lô"), danh sách tiêu chí khớp.
- **LeadDuplicateLink**: lead_a, lead_b, tiêu chí khớp (dùng cho cột Trùng).
- **Conversation** (nhật ký trao đổi): lead_id, user_id, kênh (IG/WhatsApp/khác), chiều (gửi/nhận), nội dung, template_id (nếu có), thời điểm, là lần liên hệ đầu (bool).
- ~~FollowUp~~: bỏ (v1.3).
- **MessageTemplate**: tên, kênh, nội dung, đang dùng (bool), số lần dùng, số lần được phản hồi.
- **Media**: thư viện (social | gui_khach), file, mô tả, `allow_repost` (bool), người tải lên.
- **MediaPost**: media_id, user_id, thời điểm, link bài (tùy chọn).
- **Setting**, **ApiKey** (tên bot, hash key, scope, lần dùng cuối, thu hồi), **SystemNote** (ghi chú hệ thống cho bot), **User**, **AuditLog**.

## 3. Luồng 1 — Tìm khách (crawl)
1. Bot "tìm kiếm khách hàng" gọi `POST /api/crawl-runs` với dữ liệu raw Apify (JSON hoặc file) và tiêu chí đã dùng.
2. Web lưu nguyên file raw vào CrawlRun.
3. Làm sạch từng bản ghi: trim, chuẩn hóa SĐT về dạng E.164, IG về username thường (bỏ @, bỏ URL), domain về dạng gốc (bỏ http, www, đường dẫn), tên viết thường bỏ dấu cách thừa để so sánh.
4. Kiểm tra trùng (mục 4) với lead đã có **và** với các bản ghi trước đó trong cùng lô.
5. Không trùng: tạo Lead trạng thái Mới, tính điểm tiềm năng. Trùng: **bỏ qua, không gộp**, ghi CrawlDuplicate kèm tiêu chí khớp.
6. Trả về: số nhận, thêm mới, trùng bỏ qua, lỗi, **kèm kết quả từng dòng** (thêm mới → id lead; trùng → id lead bị trùng + tiêu chí khớp; lỗi → lý do) (bổ sung 06/12/2026 sau test).
7. Đọc dữ liệu thô linh hoạt (06/12/2026): nhận cả tên cột gốc khi xuất từ Apify/Sheet (Title, Phone, Country Code, url...) lẫn camelCase; tự tách `placeId` từ link Google Maps nếu không có trường placeId; dùng `callingCode` để suy mã quốc gia khi thiếu countryCode. Bản ghi rác (null, số, chuỗi) tính là lỗi, không làm hỏng cả lô.
- Tiêu chí tìm kiếm và lịch chạy: **chưa chốt**, để trống/tự do.

**Màn Lịch sử crawl**: mỗi lần chạy hiển thị thẻ Nhận / Thêm mới / Trùng bỏ qua; nút "Tải raw" và "Xem khách trùng" (bảng: tên khách, lead bị trùng, tiêu chí khớp).

### 3.1 Chuẩn hóa số điện thoại (bổ sung v1.1, anh Bính duyệt 02/12/2026)
- Luôn giữ số gốc (`phone_raw`). Số chuẩn hóa E.164 lưu riêng (`phone_e164`) và chỉ dùng để lọc trùng và bổ sung liên hệ.
- Số thiếu mã quốc gia: suy mã từ thị trường hoặc địa chỉ (quốc gia) của lead. Ví dụ lead ở Mỹ có số "(559) 431-7394" được chuẩn hóa thành +15594317394.
- Không suy ra được quốc gia, hoặc số không hợp lệ: gắn nhãn "SĐT cần kiểm tra", vẫn hiển thị nhưng không dùng để so trùng. Sales hoặc bot sửa tay; sửa xong thì chạy lại kiểm tra trùng và tính lại điểm.
- Áp dụng khi import, khi bổ sung liên hệ và một lần cho dữ liệu cũ (hiện 271 lead).
- Màn Khách hàng có bộ lọc "SĐT cần kiểm tra"; báo cáo Nguồn khách đếm số lead mang nhãn này.

## 4. Luồng 2 — Quy tắc trùng
- Tiêu chí: tên, SĐT, IG, placeId, domain (bật/tắt được trong Cài đặt).
- **Bổ sung 06/12/2026:** bản ghi chỉ có tên (không có SĐT hợp lệ, IG, placeId, domain) thì so theo **tên + thành phố** (đều đã chuẩn hóa); khớp cả hai ⇒ **vẫn thêm lead nhưng gắn nhãn "Nghi trùng"** để Admin xem (không tự bỏ qua). Không áp quy tắc này khi bản ghi có SĐT/IG/placeId/domain, để không gộp nhầm các chi nhánh cùng tên.
- Chỉ xét các tiêu chí **cả hai bản ghi đều có dữ liệu** (gọi là N).
- Trùng khi số tiêu chí khớp **> N/2** và **≥ 2** (ngưỡng chỉnh được trong Cài đặt).
- Ví dụ: hai bản ghi cùng có tên, SĐT, IG; khớp tên + SĐT ⇒ 2/3 > 1.5 ⇒ trùng. Chỉ có tên + domain, khớp cả hai ⇒ 2/2 ⇒ trùng. Chỉ khớp tên ⇒ không trùng.
- Áp dụng cho cả crawl (luồng 1) và bổ sung liên hệ (luồng 3).
- **Trùng trong dữ liệu đã có** (ví dụ cặp "Hair Extensions By Rachel" lộ ra sau khi chuẩn hóa SĐT): giữ bản đã có lịch sử nhắn tin; nếu cả hai chưa có thì giữ bản nhiều thông tin hơn. Bản còn lại gắn nhãn trùng, ẩn khỏi danh sách Mới, **không xóa, không gộp**; Admin có thể bỏ nhãn.
- **Màn Khách hàng**: thêm cột "Trùng" hiển thị số lead trùng và tiêu chí khớp; bấm vào mở danh sách lead trùng.

## 5. Luồng 3 — Bổ sung liên hệ
- Bot gọi `PATCH /api/leads/{id}/contacts` với IG/SĐT tìm được (từ website khách...).
- Trường đang trống ⇒ ghi thẳng vào lead. Trường đã có và khác giá trị ⇒ **giữ giá trị cũ**, lưu giá trị mới vào LeadContact (liên hệ phụ) và **trả về `conflicts`** (trường, giá trị cũ, giá trị mới) cho bot (06/12/2026).
- Link gửi vào bất kỳ ô nào đều phân loại theo nội dung (mục 6.6): link Facebook gửi vào ô instagram được ghi vào Facebook, không trả 400. SĐT/WhatsApp không hợp lệ ⇒ lưu và gắn nhãn "SĐT cần kiểm tra".
- Id sai định dạng ⇒ 400, không tồn tại ⇒ 404 (không được 500).
- Sau khi ghi: chuẩn hóa SĐT (mục 3.1), chạy lại kiểm tra trùng (mục 4) và cập nhật LeadDuplicateLink, **tự tính lại điểm tiềm năng ngay** để hàng đợi của bot sales xếp lại.
- Bot tìm kiếm khách hàng chủ động lấy lead thiếu thông tin (`GET /api/leads?missing=...`), ưu tiên lead Mới, tìm trên web (website, IG, Google Maps...) rồi điền. Ghi nguồn tìm được vào LeadContact/audit. Đây là đường **duy nhất** sửa thông tin khách ngoài Admin (v1.2).

## 6. Luồng 4 — Tiếp cận khách (outreach)
### 6.1 Trạng thái (6)
| Trạng thái | Tiêu chí vào |
|---|---|
| Mới | Vừa được tạo, chưa ai nhắn |
| Đã liên hệ | Có ít nhất 1 tin gửi đi. Chấm hồng (#E1306C) = đã DM IG, chấm xanh (#25D366) = đã DM WhatsApp |
| Đã phản hồi | Có ít nhất 1 tin nhận từ khách |
| Quan tâm | Sales đánh dấu khi khách hỏi giá/mẫu/có nhu cầu rõ |
| Thành công | Có đơn; nhập giá trị đơn |
| Không thành | Sales đánh dấu thủ công (không có tự chuyển, v1.3). **Bắt buộc có lý do** |
- Ghi nhật ký tin gửi ⇒ Mới tự lên Đã liên hệ và bật chấm theo kênh. Ghi tin nhận ⇒ tự lên Đã phản hồi (nếu đang thấp hơn).
- Lý do Không thành chọn từ danh mục (Không phản hồi, Không có nhu cầu, Giá không phù hợp, Đã có nhà cung cấp, Sai đối tượng, Khác + ghi chú).

### 6.2 Nhận khách
- Danh sách lead Mới sắp xếp theo điểm tiềm năng giảm dần. Không có bước phân công.
- Bot sales lấy hàng đợi qua `GET /api/queue` (lead Mới chưa ai giữ, không Không liên hệ, không phải bản trùng, xếp theo mục 6.6, trả đúng số lượt KPI còn lại). `POST /api/leads/{id}/claim` **chỉ chấp nhận lead nằm trong hàng đợi hiện tại** của key đó, ngoài ra trả 409. Trên web, nút Nhận khách ở màn Khách hàng và trang chi tiết chỉ hiện với lead nằm trong hàng đợi hiện tại của người đó (v1.2). **Admin** nhận được lead ngoài hàng đợi và không tính hạn mức, nhưng vẫn không nhận được lead người khác đang giữ (ghi nhận theo bản deploy `b5cc026`, 05/12/2026). Trang chi tiết có thêm nút "Khách nhắn đến" (ghi tin nhận, lead thuộc người đó, không tính KPI). Nhận khách khóa lead cho sales đó trong **24h** (chỉnh được). Pill "Đang giữ · tên · còn Xh".
- Hết 24h mà chưa có tin gửi đi ⇒ tự nhả về Mới. Admin có thể nhả sớm.
- Khi đã có tin gửi đi, lead thuộc sales đó (`owner_id`). Sales khác **không** được nhắn hay ghi nhật ký lead đó (nút bị khóa, API trả 403).

### 6.3 KPI liên hệ lần đầu (quy tắc bắt buộc)
- Mỗi sales được **liên hệ lần đầu tối đa 50 khách Mới mỗi ngày** (mặc định 50, chỉnh trong Cài đặt). Ngày tính theo giờ Việt Nam (UTC+7), reset 00:00.
- Giới hạn chỉ áp cho vai trò Sales; **Admin không bị giới hạn** (anh Bính chốt 02/12/2026).
- Chỉ đếm tin gửi đầu tiên tới lead Mới. Nhắn tiếp / trả lời khách cũ **không** tính.
- Giới hạn tính theo từng API key sales (mỗi key tương đương một sales). Đạt giới hạn ⇒ API nhận khách / ghi tin gửi đầu tiên trả 403 "Đã đạt 50/50 hôm nay"; hàng đợi trả rỗng. Bộ đếm X/50 hiện ở Tổng quan.
- **Khách tự nhắn đến trước**: bot sales ghi tin nhận qua API ⇒ lead thuộc sales đó, lên Đã phản hồi, **không tính KPI**.
- Lead đang giữ nhưng chưa nhắn cũng tính vào giới hạn khi nhận (không cho nhận vượt số còn lại).
- Lead đã nhận nhưng chuyển Không thành (hoặc bị gắn Không liên hệ) **khi chưa có tin gửi đi** ⇒ trả lại lượt cho hạn mức trong ngày, vì chưa liên hệ thật (chốt 06/12/2026). Để tránh nhận rồi bỏ: khi chưa có tin gửi đi chỉ được chọn lý do **"Sai đối tượng"** (hoặc "Khác" + ghi chú); "Không phản hồi" bị chặn. Không thành là trạng thái cuối, chỉ Admin mở lại. Báo cáo đếm số lead "bỏ trước khi nhắn" theo từng sales.

### 6.4 Không liên hệ (quy tắc bắt buộc)
- Cờ "Không liên hệ" độc lập với trạng thái, đặt được ở bất kỳ trạng thái nào; bắt buộc nhập lý do; ghi người và thời điểm.
- Khi bật: chặn mọi thao tác nhắn (Nhận khách, Copy mẫu, Đánh dấu đã DM; API trả 403), ẩn khỏi danh sách Mới và Việc hôm nay. Hiển thị badge đỏ "Không liên hệ".
- Chỉ Admin được gỡ cờ. Bot crawl gặp lead trùng có cờ này vẫn bỏ qua như thường.

### 6.5 Nhật ký trao đổi & màn Tiếp cận
- Mỗi lead có Nhật ký trao đổi: kênh, chiều, nội dung, mẫu đã dùng, thời điểm, khách đã phản hồi chưa.
- **Bỏ màn Tiếp cận (v1.2, anh Bính chốt 05/12/2026).** Danh sách việc trong ngày chuyển thành API cho bot sales (`GET /api/queue`, `GET /api/my-tasks`): (1) khách đã nhắn chưa trả lời, (2) lead Mới gợi ý theo điểm (trong giới hạn KPI).
- **Hàng đợi lead Mới** (làm rõ 05/12/2026): chỉ trả số lead đúng bằng số lượt KPI còn lại trong ngày (ví dụ còn 20 thì hiện 20), xếp theo thứ tự mục 6.6. Màn Khách hàng mặc định xếp theo thứ tự này, mỗi dòng hiện: **Điểm tiềm năng** (giữ dạng cột và màu như bản đang chạy — anh Bính yêu cầu 23:47 05/12/2026; không chia ngưỡng Cao/Vừa/Thấp — anh Bính chốt 05/12/2026), kèm nhãn "Có SĐT · Có IG · Có website", loại khách, thị trường, các kênh liên hệ đang có (biểu tượng IG/WhatsApp/SĐT/website) và số đánh giá Google Maps nếu có. Bộ lọc nhanh: thị trường, kênh (có IG, có SĐT).
- Bot sales lấy mẫu tin qua API, nhắn trên IG/WhatsApp của xưởng rồi ghi tin đã gửi (kênh, nội dung, template_id) qua API. Không có bước Approve.
- **Không có chức năng nhắc lại** (v1.3): không tự tạo lịch nhắc, không tự chuyển Không thành.
- Thư viện mẫu tin mở đầu: tạo/sửa/tắt mẫu, theo dõi số lần dùng và tỷ lệ phản hồi mỗi mẫu.

### 6.5b Xem lead chờ lâu chưa DM (anh Bính yêu cầu 06/12/2026)
- Màn Khách hàng thêm lựa chọn sắp xếp **"Chờ lâu nhất chưa DM"**: chỉ lấy lead chưa có tin gửi đi nào (trạng thái Mới, kể cả đang được giữ), xếp theo thời gian vào hệ thống **cũ nhất trước**. Mặc định ẩn lead Không liên hệ và bản trùng (bật lại được bằng bộ lọc).
- Cách hiển thị (theo Product designer): nút lọc nhanh **"Chưa DM"**; bấm vào tự chuyển sang sắp xếp "Vào hệ thống: cũ nhất trước". Mặc định danh sách vẫn xếp theo điểm.
- Thêm cột **"Đã chờ"** (ví dụ "12 ngày") = số ngày từ lúc vào hệ thống đến hôm nay (giờ VN); bấm tiêu đề cột để đảo chiều.
- Chỉ để xem, **không đổi thứ tự hàng đợi** của bot sales (hàng đợi vẫn theo mục 6.6).
- API: `GET /api/leads?notMessaged=true&sort=oldest` (phân trang) cho Admin và Grok Bot (stats:read chỉ nhận số đếm theo nhóm tuổi: <7, 7–30, >30 ngày).

### 6.6 Điểm tiềm năng
- **Thứ tự danh sách Mới** (anh Bính chốt 02/12/2026): điểm tiềm năng giảm dần → thời gian tạo mới hơn trước → số đánh giá Google Maps nhiều hơn trước (lead không có số liệu xếp sau) → tên A–Z.
- Từ lần crawl tới, bot tìm kiếm khách hàng gửi thêm `reviewsCount` và `rating` từ Apify Google Maps; web lưu vào lead. **Dữ liệu cũ giữ nguyên, không crawl lại.**
- Đổi tên "Điểm AI" thành "Điểm tiềm năng", 0–100, tính theo độ đầy đủ thông tin, trọng số chỉnh trong Cài đặt.
- **Trọng số mặc định**: SĐT/WhatsApp 30, IG 25, website 15, email 10, địa chỉ 10, Facebook 5, loại khách phù hợp 5. Thứ tự link **Instagram > website > Facebook** (anh Bính chốt 05/12/2026). Tính lại khi lead thay đổi.
- Phân loại link theo nội dung, không theo ô nhập: link instagram.com tính là IG, link facebook.com tính là Facebook, các link khác (Linktree, trang đặt lịch...) tính là website.

### 6.9 Cài đặt → Seeding: thống kê tick và cuộn nội dung
- Trang, modal và bảng có nội dung cao hơn màn hình phải cuộn dọc được trên desktop và mobile 390px; tránh thanh cuộn lồng nhau và giữ sticky header. Danh sách dài có thể cuộn riêng trong vùng được thiết kế.
- Nút **Thống kê** mở lịch theo tháng, hiển thị số tick “Hôm nay tôi đã tương tác” từng ngày; có nút tháng trước/sau. Ngày là khóa lịch `YYYY-MM-DD` theo `Asia/Ho_Chi_Minh`.
- `GET /api/seeding/statistics/month?month=YYYY-MM` trả tổng số tick từng ngày; `GET /api/seeding/statistics/day?day=YYYY-MM-DD` trả handle, link bài viết trong ngày, thời điểm tick và người tick. Giờ hiển thị theo giờ Việt Nam. Cả hai endpoint chỉ đọc, yêu cầu vai trò đọc Seeding và scope `seeding:read` cho key.
- Giữ phạm vi dữ liệu của tab Seeding: Sales chỉ thấy tick của mình và tài khoản đang dùng; Admin, Chỉ xem và Lead Finder thấy tick trên tài khoản chưa xóa mềm. Account xóa mềm không hiện trong thống kê.

## 7. Luồng 5 — Media
- Hai thư viện (2 tab): **Đăng mạng xã hội** và **Gửi khách** (Gửi khách chỉ lưu trữ, chưa làm chức năng gửi).
- Nút "Đã đăng" ⇒ tạo MediaPost, hiện badge "Đã đăng · tên · ngày".
- Mặc định media đã có người đăng thì không ai đăng lại. Admin bật "Cho phép đăng trùng" ⇒ mỗi sales **chưa** đăng media đó được đăng 1 lần.
- Màn Nội dung & Reels: **ẩn khỏi sidebar**, bàn sau.

## 8. Luồng 6 — Báo cáo (lọc theo khoảng thời gian)
1. **Nguồn khách**: số lần crawl, nhận/thêm mới/trùng, tỷ lệ trùng, lead mới theo ngày, theo nguồn, theo thị trường, chất lượng dữ liệu (thiếu liên hệ), phân bố điểm tiềm năng.
2. **Tiếp cận**: phễu 6 trạng thái, số đã liên hệ (IG và WhatsApp tách riêng), tỷ lệ phản hồi (= Đã phản hồi / Đã liên hệ), Quan tâm, Thành công + giá trị đơn, tỷ lệ phản hồi theo mẫu tin và theo kênh, lý do Không thành, số lead Không liên hệ.
3. **Media**: số media mỗi thư viện, số đã đăng, chưa đăng.
- Hiện chỉ có 1 sales ⇒ hiển thị số tổng hệ thống, không so sánh giữa người. Dữ liệu vẫn lưu theo user.
- "Thiếu liên hệ" = không có SĐT, WhatsApp, IG hay website (chỉ có Facebook/linktree vẫn tính là thiếu).
- (Bổ sung sau test 06/12) Tỷ lệ phản hồi tính theo **số khách**, luôn trong 0–1. Màn Báo cáo chia 2 nhóm: "Trong kỳ" (theo khoảng ngày) và "Trạng thái hiện tại" (phễu 6 trạng thái toàn bộ dữ liệu). Ô ngày cố định dd/mm/yyyy, có nút nhanh Hôm nay / 7 ngày / 30 ngày / Tháng này. API: `scoreDistributionInRange` (theo khoảng ngày, mức điểm xếp tăng dần); `scoreDistribution` giữ làm alias.
- (Bổ sung sau test 06/12) Import: `suspected` (Nghi trùng) là một phần của `added`; `addedClean` = dòng thêm mới không nghi trùng. `GET /leads/{id}` trả `secondaryContacts` (liên hệ phụ lưu khi enrich xung đột). Lead bị gắn Không liên hệ kiểm tra cờ trước mọi thao tác khác. Mục Báo cáo ẩn với vai trò không có quyền.

## 9. Tổng quan
- Bỏ khối automation, thay bằng "Việc hôm nay" (tin chưa trả lời, KPI X/50).
- Thẻ số liệu lấy số thật, không số giả.

## 10. Cài đặt
1. Người dùng & vai trò (Admin, Sales, Chỉ xem).
2. API key cho từng bot: scope, lần dùng cuối, thu hồi, tạo lại (chỉ hiện key 1 lần lúc tạo; lưu hash).
3. Quy tắc trùng: bật/tắt tiêu chí, ngưỡng.
4. Trọng số điểm tiềm năng.
5. Quy tắc tiếp cận: thời gian giữ khách (24h), **giới hạn liên hệ lần đầu/ngày (mặc định 50)**.
6. Danh mục: mẫu tin, thị trường, nguồn, loại khách, lý do Không thành, lý do Không liên hệ.
7. Ghi chú hệ thống (ghi chú dùng chung cho bot, bot đọc qua API).

## 11. API cho bot (tối thiểu)
- `POST /api/crawl-runs` (scope crawl:write)
- `GET /api/leads?missing=ig,phone` (có phân trang `page`, `limit`, trả tổng số) và `PATCH /api/leads/{id}/contacts` (scope leads:enrich)
- `GET /api/system-notes` (scope notes:read)
- Bot sales (scope outreach:write, kèm notes:read, media:write):
  - `GET /api/queue` — hàng đợi lead Mới (mục 6.2, 6.5)
  - `GET /api/my-tasks` — khách đã nhắn chưa trả lời
  - `POST /api/leads/{id}/claim`, `POST /api/leads/{id}/release`
  - `POST /api/leads/{id}/conversations` (chiều gửi/nhận, kênh, nội dung, template_id)
  - `PATCH /api/leads/{id}/status` (Không thành bắt buộc lý do)
  - `GET /api/leads/{id}`, `GET /api/leads/{id}/conversations` (chỉ lead của mình hoặc lead trong hàng đợi)
  - `POST /api/leads/{id}/orders` (giá trị đơn, bắt buộc trước khi chuyển Thành công)
  - `PATCH /api/leads/{id}/do-not-contact` (chỉ **bật** cờ, bắt buộc lý do; gỡ cờ chỉ Admin)
  - `GET /api/templates`; media (`/api/assets`): lấy media chưa đăng, đánh dấu Đã đăng
  - Không có quyền sửa thông tin liên hệ của lead (trừ khi Admin cấp thêm leads:enrich).
- Grok Bot (scope stats:read): `/api/stats` (và `/api/reports`) nhận `from`/`to`, trả đủ số liệu mục 8 (phễu đủ 6 trạng thái kể cả 0, tin theo kênh, tỷ lệ phản hồi, lý do Không thành, giá trị đơn, lead mới theo ngày, `bySales` chỉ tên nhân sự, quota kèm ngày và múi giờ). Chỉ số liệu tổng hợp cho báo cáo, **không** trả SĐT/IG/email/tên khách.
- Mọi quy tắc (KPI, giữ 24h, chủ lead, Không liên hệ, trùng) áp ở backend cho API giống như cho người.
- Xác thực bằng header `Authorization: Bearer <key>`; mọi lời gọi ghi lần dùng cuối và audit.

## 12. Tiêu chí nghiệm thu chính
- Import cùng một file raw 2 lần ⇒ lần 2 thêm mới 0, toàn bộ vào Trùng bỏ qua kèm tiêu chí khớp.
- Lead đang được sales A giữ hoặc sở hữu ⇒ sales B không nhắn/nhận được (UI khóa, API 403).
- Sales liên hệ lần đầu khách thứ 21 trong ngày ⇒ bị chặn; nhắn tiếp khách cũ vẫn được.
- Lead có cờ Không liên hệ ⇒ mọi thao tác nhắn bị chặn.
- Chuyển Không thành không có lý do ⇒ bị chặn.
- Giữ khách quá 24h không nhắn ⇒ tự về Mới.
- Ghi tin gửi IG ⇒ Đã liên hệ + chấm hồng; ghi tin nhận ⇒ Đã phản hồi.
- Bot sales nhận lead không nằm trong hàng đợi hiện tại ⇒ 409. Bot tìm kiếm khách hàng điền IG/SĐT ⇒ điểm tự tính lại và thứ tự hàng đợi đổi theo.
- Trên web, Sales chỉ thấy nút Nhận khách ở lead trong hàng đợi của mình; không sửa được thông tin liên hệ (chỉ Admin). Thao tác trên web và qua API cho cùng kết quả.
- Media đã đăng không đăng lại được, trừ khi Admin bật cho phép đăng trùng và người đăng chưa từng đăng.

## 13. Điểm còn mở (chờ anh Bính chốt, dev dùng giá trị mặc định trước)
- Khách Không thành có được mở lại không (mặc định: chỉ Admin mở lại về Mới).
- 14 lead không rõ nguồn (708 lead so với 694 dòng import từ phone.xlsx) cần kiểm tra khi migrate.
- Tiêu chí và lịch crawl.
- Màn Nội dung & Reels.
