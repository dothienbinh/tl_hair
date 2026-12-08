# API Báo giá đơn hàng

Các controller hiện mount trực tiếp dưới `/api`; ví dụ `GET /api/pricing/catalog`. API dùng cơ chế Bearer token hiện có. Không có prefix toàn cục bổ sung.

## Quyền

- Người dùng `admin` có toàn quyền; `sales_lead` được tính, lưu và đọc báo giá của chính mình; `viewer` chỉ đọc báo giá đã lưu.
- API key sales cần `quotes:write` để tính/lưu/đọc báo giá của mình. Khi gắn lead, key chỉ dùng được lead có `ownerId` bằng ID của key.
- API key admin cần `pricing:write` để đọc/ghi bảng giá, phụ phí, nhóm thị trường, cước, voucher và thông số. Scope này được thêm vào whitelist tạo key; `pricing:write` không được cấp cho role key sales.
- Tạo đơn từ báo giá cần `quotes:write` và `orders:write`; backend gọi `LeadsService.addCommercial` để dùng lại kiểm tra chủ lead và logic lưu đơn.
- Quy tắc bắt buộc đổi mật khẩu, giới hạn đăng nhập và kiểm tra quyền hiện có vẫn do auth guard xử lý.

## Báo giá

### `GET /api/pricing/catalog`

Trả nhóm giá, danh mục hợp lệ theo nhóm, hạng, mốc inch/cm, phụ phí và phạm vi min/max/default của phụ phí màu. Weft nhóm A dùng giá Bulk + option `bulk-weft`; Bulk nhóm B dùng bảng USD/kg; closure/frontal dùng chung.

### `GET /api/pricing/reference`

Trả danh sách 3 ảnh gốc ở `/pricing-reference/` để frontend hiển thị. Quản trị viên có thể thay thế hoặc thêm ảnh bằng `POST /api/pricing/reference` (multipart `file`, `title`, tối đa 15 MB; JPG, PNG, WebP). Tệp tải lên được đọc qua `GET /api/pricing/reference-files/{filename}`, yêu cầu đăng nhập có quyền báo giá hoặc giá; đường dẫn uploads công khai bị chặn cho thư mục tham khảo.

### `POST /api/quotes/calculate`

Tính thuần, không ghi DB.

Request mẫu:

```json
{
  "country": "US",
  "items": [{
    "table": 1,
    "product": "bulk",
    "grade": "Double Drawn",
    "lengthInch": 20,
    "quantity": 1,
    "unit": "kg",
    "options": ["bulk-tape", "bulk-curly"]
  }],
  "chargeableWeightKg": 15
}
```

`unit` là `g`, `kg` hoặc `pcs`. Có thể gửi `priceGroup: "A"|"B"` kèm `reason` khi đổi nhóm; gửi `voucherCode` để áp mã; hoặc `noVoucher: true` và `noVoucherReason` để bỏ voucher. Phụ phí màu theo khoảng mặc định lấy mức thấp tới ngưỡng 20 inch, mức cao trên ngưỡng. Mỗi dòng có thể gửi `surchargeAmountsCents`, ví dụ `{ "bulk-color-2-18": 6300 }`; giá trị ngoài khoảng trả 400.

Response rút gọn:

```json
{
  "priceGroup": "A",
  "subtotal": 708,
  "discount": 0,
  "shipping": [{
    "carrier": "DHL VN",
    "zone": "Vùng 7",
    "weightKg": 15,
    "vnd": 8253050,
    "usd": 331,
    "cheapest": true,
    "fuelIncluded": null,
    "warning": "phụ phí nhiên liệu chưa rõ"
  }],
  "selectedCarrier": "DHL VN",
  "total": 1039,
  "warnings": ["Cước ước tính, chưa gồm thuế/phí nhập khẩu nước đến"]
}
```

USD dùng cents nguyên khi tính dòng hàng và voucher; từng dòng làm tròn half-up. Giá cước VND là đồng nguyên; đổi sang USD bằng cách làm tròn lên theo tỷ giá rồi cộng biên an toàn. Kết quả cước luôn ghi rõ thuế/phí nhập khẩu chưa gồm; DHL thêm cảnh báo phụ phí nhiên liệu chưa rõ.

### `POST /api/quotes`

Nhận cùng payload calculate, thêm `leadId?`; trả số báo giá `BG-YYYYMMDD-####`, ngày hết hạn và snapshot đầy đủ tại thời điểm lưu. Nếu country vắng mặt nhưng có lead, backend dùng country của lead. Sales chỉ đọc báo giá của mình; Admin và Viewer đọc được mọi báo giá.

### `GET /api/quotes?leadId=` và `GET /api/quotes/{id}`

Trả báo giá đã lưu theo quyền sở hữu ở trên. Snapshot không bị thay đổi khi bảng giá hiện hành được sửa.

### `POST /api/quotes/{id}/order`

Chỉ dùng cho quote đã gắn lead. Tạo Commercial order thông qua logic sẵn có của Leads; giá trị đơn là tiền hàng sau voucher, phí ship nằm trong trường `shipping` riêng (hãng, VND, USD) và được nhắc trong note.

## Cài đặt giá (role/key có `pricing:write`)

Các danh sách dùng `{ "rows": [...] }` hoặc mảng trực tiếp; PUT upsert theo key, ghi `price-change history` (actor, lúc, giá cũ/mới) và audit log.

- `GET/PUT /api/pricing/prices` — hàng giá keyed theo table/product/grade/length; `amountCents` là USD cents nguyên.
- `GET/PUT /api/pricing/surcharges` — phụ phí keyed theo option, có `selectOneGroup`; range dùng `minAmountCents` / `maxAmountCents`.
- `GET/PUT /api/pricing/market-groups` — danh sách ISO-2; mặc định A là Bắc Mỹ, EU-27, GB, CH, NO; mặc định còn lại là B.
- `GET/PUT /api/pricing/shipping-rates` — GET trả các dòng đã chuẩn hóa; PUT nhận root JSON cùng dạng với `be/src/pricing/seed/shipping.json` (trường `services`, `rates`, `zone_countries`, `per_kg_tiers`). Import thay toàn bộ bảng cước, áp lại quy tắc giá không giảm khi nặng hơn, trả `decreasingCells`.
- `GET /api/pricing/shipping-anomalies` — các ô đầu vào giảm so với bậc nhẹ liền trước, cùng giá đầu vào và giá floor đang sử dụng.
- `GET/PUT /api/pricing/vouchers` — mã, loại (`percent` với `valueBasisPoints`, hoặc fixed với `amountCents`), countries/groups, minimum, ngày hiệu lực, active.
- `GET/PUT /api/pricing/settings` — key/value. Bao gồm tỷ giá (`updatedAt` tự cập nhật), bao bì, cân closure/frontal, divisor, bước làm tròn, biên an toàn, hạn báo giá, Luxury, ngưỡng phụ phí màu và bảng Bulk nhóm B.
- `allowSalesChangePriceGroup` — cho phép Sales đổi nhóm giá trên báo giá (mặc định `true`); Admin luôn được phép. Calculate và save kiểm tra cài đặt này và yêu cầu lý do khi đổi nhóm.

## Seed và giả định

- `be/src/pricing/seed/products.json` và `shipping.json` là bản sao của seed đã được đối chiếu; `be/scripts/generate-pricing-seed.py` tạo `verified-seed.ts` để build không phụ thuộc đọc file runtime.
- Startup chỉ seed từng collection mới nếu collection đó rỗng; không ghi đè chỉnh sửa của Admin. Index chỉ nằm trên các collection mới và có tên riêng.
- Đã dùng các mặc định mục 9: Bulk nhóm B dùng USD/kg; màu lấy low ở ≤20 inch/high ở >20 inch và Sales được nhập mức trong khoảng; nhóm A là Bắc Mỹ + EU-27 + GB + CH + NO, loại AU/NZ; voucher không cộng dồn và chỉ giảm tiền hàng; Luxury chỉ bảng Bulk; Ponytail tính theo cân; DHL fuel coi như đã gồm nhưng hiển thị chưa rõ.
- Các giá bảng sản phẩm lấy trực tiếp từ `products.json`; dữ liệu đó thắng bảng chép tay nếu khác.
- `exchangeRateVndUsd` ban đầu là 25.000 vì spec chưa đưa tỷ giá khởi tạo; Admin cần cập nhật tỷ giá thực trước khi dùng báo giá ship. Closure/frontal 0,05/0,08 kg, bao bì 0,3 kg + 5%, divisor 5000, step 0,5 kg, validity 7 ngày, Luxury 15%, biên an toàn 0% là các mặc định trong spec.
- FedEx 21+ kg lấy max(đơn giá/kg × số kg nguyên làm tròn lên, giá lô 20,5 kg). Shipping JSON có 2.920 ô đã xác minh; dữ liệu khác thường được liệt kê tại [THDE_UNMAPPED.md](./THDE_UNMAPPED.md).
- Chưa có xác nhận từ THDE về nhiên liệu DHL, cân bì thực tế, tỷ giá khởi tạo, và các điều khoản thuế/nhập khẩu; cước vẫn là ước tính.
