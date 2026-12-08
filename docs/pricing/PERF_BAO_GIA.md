# Hiệu năng báo giá đơn hàng

## Kết quả kiểm tra

- Độ trễ đã đo bên ngoài: `GET /pricing/catalog` trung vị khoảng 495 ms, `POST /quotes/calculate` khoảng 940 ms. Gọi trực tiếp backend trên máy: khoảng 50 ms và 49 ms. Backend tính toán không giải thích được 5–15 giây người dùng thấy trên giao diện.
- Frontend gọi `/backend/...` qua một Next rewrite thẳng tới API URL; không có route handler trung gian hay middleware báo giá. `catalog` đã gom danh mục, quốc gia/vùng và dữ liệu cần thiết vào một request; voucher, vùng và cài đặt không bị tải lại trong mỗi lần tính.
- Effect tính giá đã debounce 300 ms và hủy request cũ khi payload đổi; mã request ngăn kết quả cũ ghi đè kết quả mới. Trước sửa, phản hồi đầu tiên đặt hãng vận chuyển được chọn vào state, làm payload đổi và phát thêm request tính giá. Một lần tính ban đầu vì vậy có thể tạo 2 POST; sau sửa chỉ còn 1 POST cho mỗi payload ổn định. Thay đổi nhanh trong 300 ms được gộp, request đang chạy bị hủy.
- Catalog và các GET trong Cài đặt giá được cache trong bộ nhớ trình duyệt 30 giây và gộp các tải đồng thời. Ghi giá sẽ xóa cache để lần đọc kế tiếp thấy dữ liệu mới.
- API key không chạy Argon2; backend tra key theo SHA-256 nhưng trước đây vẫn ghi `lastUsedAt` và audit cho mọi request. Actor hợp lệ giờ được cache bằng SHA-256 của key tối đa 60 giây; cache bị xóa ngay khi revoke/regenerate trong tiến trình. Session đăng nhập vẫn kiểm tra session và người dùng ở mỗi request để nhận biết thu hồi session, khóa tài khoản và đổi quyền ngay.

## Số request theo thao tác

| Thao tác | Trước | Sau |
|---|---:|---:|
| Mở Báo giá không có dòng hàng | 1 GET danh mục | 1 GET danh mục; lần mở lại trong 30 giây dùng cache |
| Tính lần đầu sau khi có dòng hàng | Tối đa 2 POST calculate do chọn hãng tự động | 1 POST calculate |
| Thay đổi payload nhanh liên tiếp | Có thể gửi kết quả cũ và request mới | Một POST sau 300 ms yên lặng; request cũ được hủy |
| Tính lại khi đổi cân, quốc gia, voucher hoặc dòng hàng | 1 POST mỗi payload; không tải lại catalog | 1 POST mỗi payload; không tải lại catalog |
| Mở lại một mục Cài đặt giá trong 30 giây | GET cho mục đó mỗi lần vào | Tối đa 1 GET trong hạn cache |

Các con số request trước/sau là từ luồng React và dependency của effect trong mã; chưa có trace trình duyệt production mới sau thay đổi. Tốc độ mạng/proxy Cloudflare vẫn có thể chiếm phần lớn thời gian còn lại. Không thêm cache dữ liệu giá trong tiến trình backend: phép tính hiện khoảng 49 ms, còn invalidate đồng bộ giá sau mọi đường ghi và giữa nhiều instance phức tạp hơn lợi ích đo được.
