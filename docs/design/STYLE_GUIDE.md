# TL Hair Outreach – Hướng dẫn giao diện (phong cách "Sales command center")
Phiên bản 1.0, 01/12/2026. Mã màu lấy ước lượng từ ảnh chụp, dev đối chiếu với CSS hiện có và giữ giá trị trong code nếu lệch ít.

## 1. Màu (CSS variables)
--sidebar-bg: #163333 (xanh rêu đậm, theo bản live, hợp logo)    --sidebar-text: #CBD5E1    --sidebar-active-bg: #1F4040
--logo-bg: #F5B82E (ô vuông vàng, chữ T navy)
--page-bg: #F4F6F9    --card-bg: #FFFFFF    --border: #E5E8EE
--text: #0F172A    --text-2: #475569 (mô tả)    --text-3: #64748B (nhãn nhỏ)
--primary: #2F6FDE    --primary-hover: #2558B8    --danger: #DC2626
Viền trên thẻ số liệu (3px): xanh #3B6FE0, tím #7C4DDB, cam #F08A24, xanh lá #1FA672. Mỗi màu gắn 1 ý nghĩa cố định, không đổi theo trang.
Banner gradient (135deg): navy #1E3A6E→#3A5BA8 (Tiếp cận), xanh ngọc #1E4E6E→#2E7A8A (Khu lưu trữ), tím #4A2A6E→#8A4FA0 (Nội dung).

## 2. Font và cỡ chữ
Nội dung: Arial, sans-serif. Tiêu đề: Georgia, serif. Không dùng font thứ ba.
- Tiêu đề trang: Georgia 28px/1.2, 700.
- Nhãn trên tiêu đề (eyebrow): Arial 11px, 600, viết hoa, letter-spacing .08em, --text-3.
- Tiêu đề card: Georgia 18px, 700.
- Số liệu lớn: Georgia 32px, 700.
- Nội dung, ô bảng: Arial 14px/1.5. Mô tả phụ: 13px. Nhãn cột bảng: 11px viết hoa, --text-3. Không có chữ nào nhỏ hơn 11px.

## 3. Khoảng cách và bố cục
Thang 4px: 4, 8, 12, 16, 24, 32. Lề nội dung trang 32px, khoảng giữa các card 24px, padding card 24px, hàng bảng cao 52px.
Sidebar rộng 240px, cố định. Header trang: eyebrow + tiêu đề bên trái, nút hành động bên phải.

## 4. Card
Nền trắng, bo góc 12px, viền 1px --border, bóng 0 1px 3px rgba(15,23,42,.06). Thẻ số liệu thêm viền trên 3px màu theo mục 1.

## 5. Nút
- Chính: nền --primary, chữ trắng, cao 36px, bo 8px, 14px 600. Mỗi màn chỉ 1 nút chính.
- Phụ: nền trắng, viền --border, chữ --text.
- Chữ (link): "Chi tiết", "Nhắn tin", màu --primary, không viền.
- Nguy hiểm: viền và chữ --danger (Xóa).
- Nút Quay lại (viền, mũi tên trái) chỉ xuất hiện ở màn chi tiết, không đặt ở các trang chính trong sidebar.

## 6. Badge trạng thái (pill, cao 22px, bo 999px, 12px 600)
Mới: nền #EEF0F4 chữ #475569
Đã liên hệ: nền #E6EEFC chữ #2558B8 (kèm chấm kênh, xem mục 7)
Đã phản hồi: nền #F1EAFB chữ #6B3FC6
Quan tâm: nền #FDF0E1 chữ #B45F06
Thành công: nền #E3F5EC chữ #157A4F
Không thành: nền #FBE9E9 chữ #B42318
Điểm tiềm năng: ô vuông 32px bo 6px đặt đầu dòng, một màu chung (nền #E6EEFC, chữ #2558B8, 14px 700). Không chia ngưỡng; danh sách xếp điểm từ cao xuống (anh Bính chốt 05/12).
Khóa khách: pill viền --border, icon ổ khóa, "Đang giữ · Tên · còn 18 giờ".

## 7. Chấm kênh
Chấm tròn 8px đặt sau badge Đã liên hệ. Hồng #E1306C = đã DM Instagram, xanh #25D366 = đã DM WhatsApp. Chấm xám rỗng = kênh có nhưng chưa DM. Luôn có tooltip ("Đã DM Instagram 01/12, 15:10").

## 8. Những điểm trong ảnh cũ cần đổi
Toàn app
- Trạng thái cũ (Đã chấm điểm, Đã soạn tin, Đã duyệt, Đã gửi) thay bằng 6 trạng thái mới ở mục 6.
- "Điểm AI" đổi thành "Điểm tiềm năng" (tính theo trọng số trong Cài đặt).
- Việt hóa chữ tiếng Anh: "Sales command center", "Hàng đợi outreach" thành "Tiếp cận", loại hình "Hair extension technician" thành "Thợ nối tóc", "US" ở cột thị trường thành "Mỹ" (địa chỉ gốc giữ nguyên).
- Bỏ khối "Automation đang hoạt động" ở sidebar.
- Bỏ nút Quay lại ở các trang chính.
Tổng quan
- Phễu thay bằng 6 trạng thái mới. Bỏ các số chưa có dữ liệu thật như "+18%", "12% so với tuần trước".
- Thẻ "Lead chất lượng – Điểm > 70" đổi thành "Khách tiềm năng cao", ngưỡng lấy từ Cài đặt.
- Khối "Điều khiển automation" (Chạy crawl, Chấm bằng AI) thay bằng "Việc hôm nay": số khách Mới đã DM / KPI ngày (ví dụ 12/50), số khách đang giữ, số tin cần trả lời.
Khách hàng (anh Bính chốt 05/12: bỏ màn Tiếp cận, chỉ giữ màn này; bot sales làm qua API, web vẫn thao tác được)
- Xếp mặc định theo điểm tiềm năng giảm dần, ô điểm ở đầu dòng.
- Đầu màn: dòng hạn mức "Đã nhận x/20 hôm nay" (sales), Admin không giới hạn.
- Lọc nhanh: Lead mới, Của tôi, Cần trả lời.
- Thêm cột Trùng: "2 · SĐT, tên", bấm mở danh sách khách trùng.
- Cột Trạng thái dùng badge mới và chấm kênh. Nút Nhận khách chỉ hiện ở lead nằm trong số lượt còn lại theo thứ tự điểm (cùng quy tắc với API của bot), lead đã có người nhận hiện pill Đang giữ.
- Bỏ nút "AI chấm điểm trang này".
Chi tiết khách
- Đầu trang: tên, loại hình, thành phố, badge trạng thái, điểm tiềm năng. Nút chính: Nhận khách (nếu lead trong hàng đợi), hoặc "Khách nhắn đến".
- Mẫu tin, Sao chép, Đánh dấu đã DM, đổi trạng thái đặt trong trang này.
- Card Nhật ký trao đổi: icon kênh, nội dung, thời gian, nhãn "Khách đã trả lời"/"Chưa trả lời", và người thực hiện (bot sales, bot tìm kiếm, admin).
- Lịch sử điểm: khi bot tìm kiếm điền thêm thông tin, hiện điểm cũ và điểm mới.
- Card Liên hệ có chấm kênh. Thêm card "Khách trùng" khi có.
- 4 thẻ số liệu của Tiếp cận cũ chuyển sang Tổng quan.
Lịch sử crawl
- 4 thẻ đổi thành Số lần chạy, Đã nhận, Thêm mới, Trùng bỏ qua.
- Bảng các lần chạy: thời gian, nguồn hoặc từ khóa, nhận, thêm mới, trùng, nút "Tải raw" và "Xem khách trùng" (danh sách kèm trường trùng).
Khu lưu trữ (Media)
- Tách 2 tab: Đăng mạng xã hội và Gửi khách. Tab Gửi khách chỉ lưu trữ, không có trạng thái đăng.
- Badge "Đã dùng · Post" đổi thành "Đã đăng · Tên người · ngày". Khi admin bật Cho phép đăng trùng thì hiện thêm số lần đăng.
- Lưới ảnh cắt vuông, bấm vào ảnh thì mở bản xem lớn.
Nội dung & Reels
- Anh Bính đã chốt 02/12: ẩn khỏi sidebar, bàn sau.
Báo cáo
- 3 phần: Nguồn khách, Hiệu quả tiếp cận (chỉ số toàn hệ thống), Media.
Cài đặt
- Bỏ khỏi giao diện các lệnh docker/npm và tên biến môi trường (APIFY_TOKEN...). Đây là thông tin cho dev, không dành cho người dùng.
- Chia tab: Người dùng & vai trò, Key cho bot, Lọc trùng, Điểm tiềm năng, Chăm sóc, Danh mục, KPI, Ghi chú hệ thống.

## 9. Banner gradient
Giữ ở Khu lưu trữ: 1 câu tiêu đề và 1 nút chính, cao tối đa 120px. Không thêm đoạn mô tả dài trong banner.
