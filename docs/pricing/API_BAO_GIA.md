# API Báo giá đơn hàng

Các controller hiện mount trực tiếp dưới `/api`; ví dụ `GET /api/pricing/catalog`. API dùng cơ chế Bearer token hiện có. Không có prefix toàn cục bổ sung.

## Quyền

- Người dùng `admin` có toàn quyền; `sales_lead` được tính, lưu và đọc báo giá của chính mình; `viewer` chỉ đọc báo giá đã lưu.
- API key sales cần `quotes:write` để tính/lưu báo giá; cần `quotes:read` hoặc `quotes:write` để đọc danh mục và báo giá đã lưu. Khi gắn lead, key chỉ dùng được lead có `ownerId` bằng ID của key.
- API key admin cần `pricing:write` để đọc/ghi bảng giá, phụ phí, nhóm thị trường, cước, voucher và thông số. Scope này được thêm vào whitelist tạo key; `pricing:write` không được cấp cho role key sales.
- Tạo đơn từ báo giá cần `quotes:write` và `orders:write`; backend gọi `LeadsService.addCommercial` để dùng lại kiểm tra chủ lead và logic lưu đơn.
- Quy tắc bắt buộc đổi mật khẩu, giới hạn đăng nhập và kiểm tra quyền hiện có vẫn do auth guard xử lý.

## Báo giá

### `GET /api/pricing/catalog`

Trả nhóm giá, danh mục hợp lệ theo nhóm, hạng, mốc inch/cm, phụ phí và phạm vi min/max/default của phụ phí màu. `countries[]` có `iso2`, tên nước và `regions: [{key,label}]`; frontend và bot dùng danh sách vùng này cho trường `region` tùy chọn. Các vùng hiện có: ES (`canary-islands`, `ceuta-melilla`), PT (`azores-madeira`), IT (`livigno-lake-lugano`), NO (`helgeland`), CN (`south`, `other`), MP (`saipan-tinian-rota`). Weft nhóm A dùng giá Bulk bảng 1 và tự cộng WEFT 70/kg; catalog không đưa ra lựa chọn kiểu hàng khác hoặc option WEFT cho dòng này. Texture/màu vẫn khả dụng. Luxury là grade cho Bulk và Weft nhóm A (định giá từ bảng 1), không phải option/phụ phí; Weft bảng 3 nhóm B không nhận Luxury. Legacy `luxury` surcharge rows are deactivated at startup and omitted from the catalog. Bulk nhóm B dùng bảng USD/kg; closure/frontal dùng chung.

### `GET /api/pricing/reference`

Trả danh sách 3 ảnh gốc ở `/pricing-reference/` để frontend hiển thị. Quản trị viên có thể thay thế hoặc thêm ảnh bằng `POST /api/pricing/reference` (multipart `file`, `title`, tối đa 15 MB; JPG, PNG, WebP; role admin và `pricing:write`). Tệp tải lên được đọc qua `GET /api/pricing/reference-files/{filename}`, yêu cầu đăng nhập có `quotes:read`, `quotes:write` hoặc `pricing:write`; đường dẫn uploads công khai bị chặn cho thư mục tham khảo.

### `POST /api/quotes/calculate`

Tính thuần, không ghi DB; trả HTTP 200.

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

`unit` là `g`, `kg` hoặc `pcs`. Có thể gửi `priceGroup: "A"|"B"` kèm `reason` để đổi nhóm giá. Chỉ Admin được đổi: request của Sales hoặc API key không có role `admin` trả 403 với `Chỉ Admin được đổi nhóm giá`, kể cả khi setting legacy `allowSalesChangePriceGroup` đang là `true`. Nếu `priceGroup` bằng nhóm tự động theo nước thì được xem như không có override và không cần lý do. Override thực sự của Admin yêu cầu `reason` sau khi trim dài ít nhất 5 ký tự; nếu ngắn hơn trả 400 với `Lý do đổi nhóm giá phải có ít nhất 5 ký tự`. Kết quả tính có `priceGroupOverride` (nhóm gốc, nhóm mới, lý do và actor); khi lưu, phần này nằm trong snapshot và audit `quote.price_group_override`. Gửi `voucherCode` để áp mã; hoặc `noVoucher: true` và `noVoucherReason` để bỏ voucher. Các trường tùy chọn khác: `chargeableWeightKg`, `boxCm: {length,width,height}`, `carrier`; khi lưu báo giá có thêm `leadId`. Mỗi item nhận `table`, `product`, `grade?`, `lengthInch`, `quantity`, `unit`, `options[]?` và `surchargeAmountsCents?`. Luxury chỉ hợp lệ ở `grade`; gửi `options: ["luxury"]` trả HTTP 400 với `Luxury là hạng (grade), hãy chọn grade = Luxury`. Phụ phí màu theo khoảng mặc định lấy mức thấp tới ngưỡng 20 inch, mức cao trên ngưỡng. Mỗi dòng có thể gửi `surchargeAmountsCents`, ví dụ `{ "bulk-color-2-18": 6300 }`; giá trị ngoài khoảng trả 400.

`region` là tùy chọn và dùng chung cho mọi quốc gia có vùng trong catalog. ES `canary-islands` chọn zone đảo; các vùng PT/IT/NO/MP chọn zone riêng khi bảng cước có zone tương ứng. CN giữ tương thích với key `south` / `other`: UPS `10` / `3`, FedEx `K` / `W`, DHL VN `Vùng 2` / `Vùng 5`; DHL SIN dùng `Zone 11` cho cả hai. Do CN không có dòng chính rõ ràng, khi không gửi vùng API chọn giá cao hơn theo từng hãng và thêm cảnh báo `Chưa chọn vùng Trung Quốc: dùng giá vùng cao hơn cho từng hãng`. Vùng không được khai báo cho nước đó trả 400 tiếng Việt. Mã quốc gia không có trong catalog trả 400 `Mã quốc gia không hợp lệ`; alias thường gặp được gợi ý (ví dụ UK → GB, EL → GR). Điều chỉnh quản trị trong `shippingZoneOverrides` được ưu tiên theo hãng, quốc gia và vùng.

Response gồm `country`, `priceGroup`, `priceGroupOverride` (object `{from,to,reason,changedBy,changedByRole}` hoặc `null`), `lines[]`, tổng tiền hàng, voucher, các phương án ship, hãng được chọn, tổng và cảnh báo. Mỗi `lines[]` có `table`, `pricedFromTable`, `product`, `grade`, `lengthInch`, `quantity`, `unit`, `quantityBase`, `basePrice`/`basePriceCents`, `unitPrice`/`unitPriceCents`, `surcharges[]` (key, tên, số tiền, khoảng min/max, mặc định và đơn vị), `lineTotal`/`lineTotalCents`, `explanation` (một dòng giải thích từ máy chủ) và `warning`. Weft nhóm A dùng `table: 3`, `product: "weft"`; không gửi option construction vì WEFT được cộng tự động. Request construction option với Weft nhóm A trả HTTP 400 tiếng Việt.

Các trường cấp response còn lại: `subtotal`/`subtotalCents`, `goodsAfterDiscount`/`goodsAfterDiscountCents`, `voucher` (`code`, `name`, `discount`, hoặc null), `discount`, `selectedCarrier`, `shippingUsd`, `total`, `chargeableWeightKg`, `weightDetails` (`goodsWeightKg`, `packagingKg`, `volumetricWeightKg`, `manuallySet`), `exchangeRateVndUsd`, `warnings[]` và `snapshot` cấu hình giá đã dùng. Mỗi `shipping[]` gồm `carrier`, `zone`, `weightKg`, `vnd`, `usd`, `estimated: true`, `fuelIncluded`, `warning`, `cheapest`; mọi cước đều là ước tính. `warnings[]` chứa cảnh báo dòng/cước và voucher. Nếu `voucherCode` không hợp lệ, hết hạn hoặc không đúng phạm vi/đơn tối thiểu, API thêm cảnh báo `Mã voucher không hợp lệ hoặc không áp dụng cho đơn này` rồi tự chọn voucher đủ điều kiện giảm nhiều nhất. Nếu mã hợp lệ, mã đó được dùng.

Response ví dụ:

```json
{
  "priceGroup": "A",
  "lines": [{
    "table": 3, "pricedFromTable": 1, "product": "weft", "grade": "Double Drawn",
    "lengthInch": 20, "quantity": 1, "unit": "kg", "quantityBase": 1000,
    "basePrice": 578, "basePriceCents": 57800, "unitPrice": 648,
    "unitPriceCents": 64800,
    "surcharges": [{ "key": "bulk-weft", "name": "WEFT", "amount": 70, "amountCents": 7000, "unit": "USD/kg" }],
    "lineTotal": 648, "lineTotalCents": 64800,
    "explanation": "$578.00 + $70.00 (WEFT) = $648.00/kg × 1 kg = $648.00",
    "warning": null
  }],
  "subtotal": 648,
  "discount": 0,
  "shipping": [{
    "carrier": "DHL VN",
    "zone": "Vùng 7",
    "weightKg": 15,
    "vnd": 8253050,
    "usd": 331,
    "estimated": true,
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

### `GET /api/quotes?leadId=` và `GET /api/quotes/{id}` (`quotes:read` hoặc `quotes:write`)

Trả báo giá đã lưu theo quyền sở hữu ở trên. Snapshot không bị thay đổi khi bảng giá hiện hành được sửa.

### `GET /api/pricing/history?collection=&page=&limit=`

Admin/key `pricing:write` đọc lịch sử chỉnh giá theo collection, trang và giới hạn; kết quả ghi actor, thời gian, giá trị cũ/mới.

### `POST /api/quotes/{id}/order`

Chỉ dùng cho quote đã gắn lead. Tạo Commercial order thông qua logic sẵn có của Leads; giá trị đơn là tiền hàng sau voucher, phí ship nằm trong trường `shipping` riêng (hãng, VND, USD) và được nhắc trong note.

## Cài đặt giá (role/key có `pricing:write`)

Các danh sách dùng `{ "rows": [...] }` hoặc mảng trực tiếp; PUT upsert theo key, ghi `price-change history` (actor, lúc, giá cũ/mới) và audit log.

- `GET/PUT /api/pricing/prices` — hàng giá keyed theo table/product/grade/length; `amountCents` là USD cents nguyên.
- `GET/PUT /api/pricing/surcharges` — phụ phí keyed theo option, có `selectOneGroup`; range dùng `minAmountCents` / `maxAmountCents`.
- `GET/PUT /api/pricing/market-groups` — danh sách ISO-2; mặc định A là Bắc Mỹ, EU-27, GB, CH, NO; mặc định còn lại là B.
- `GET/PUT /api/pricing/shipping-rates` — GET trả các dòng đã chuẩn hóa; PUT nhận root JSON cùng dạng với `be/src/pricing/seed/shipping.json` (trường `services`, `rates`, `zone_countries`, `per_kg_tiers`) hoặc danh sách dòng. Import thay toàn bộ bảng cước, giữ nguyên giá nguồn trong `vnd` và `sourceVnd`; quy tắc giá không giảm khi nặng hơn chỉ áp dụng lúc tính báo giá. FedEx từ 21 kg tiếp tục lấy mức lớn hơn giữa giá/kg và lô 20,5 kg. Chuẩn hóa ISO trùng về zone nước chính. `decreasingCells` luôn được tính từ giá nguồn khi nhập/khởi động, không tin cờ gửi từ client.
- `GET/PUT /api/pricing/shipping-zones` — Admin với `pricing:write` xem điều chỉnh lưu và đổi zone riêng mà không nhập lại toàn bảng. PUT nhận `{carrier,countryCode,region?,zone,reason}`; `region` có thể là `null` cho mặc định của quốc gia. Hãng và zone phải có trong bảng cước, quốc gia phải có trong catalog, vùng phải hợp lệ; `reason` sau khi trim cần ít nhất 5 ký tự. Điều chỉnh được lưu trong `pricing_settings.shippingZoneOverrides`, ghi lịch sử `shippingZones` và audit.
- `GET /api/pricing/shipping-anomalies` — trả `{decreasingCells, duplicateZoneCountries}`; ô giảm được suy ra từ giá nguồn (giá áp dụng là mức cao nhất ở các bậc nhẹ hơn) và gồm mọi ISO bị trùng dòng zone.
- `GET/PUT /api/pricing/vouchers` — voucher chỉ nhận các trường `code`, `name`, `type`, `valueBasisPoints`, `amountCents`, `scope`, `countries`, `groups`, `minOrderCents`, `startsAt`, `endsAt`, `active`. `type` là `percent` (dùng `valueBasisPoints`) hoặc `fixed` (dùng `amountCents`); `scope` mô tả phạm vi; `countries` và `groups` là các danh sách tùy chọn. Trường lạ trả 400 và liệt kê tên trường.
- `DELETE /api/pricing/vouchers/:code` — xóa voucher theo mã; yêu cầu Admin và `pricing:write`, ghi history/audit; mã không tồn tại trả 404 tiếng Việt.
- `GET/PUT /api/pricing/settings` — key/value. Bao gồm tỷ giá (`updatedAt` tự cập nhật), bao bì, cân closure/frontal, divisor, bước làm tròn, biên an toàn, hạn báo giá, Luxury, ngưỡng phụ phí màu và bảng Bulk nhóm B. Key cũ `allowSalesChangePriceGroup` bị bỏ qua và không còn xuất hiện trong UI/API settings; bản ghi sẵn có không cần migration và không ảnh hưởng quyền.

## Seed và giả định

- `be/src/pricing/seed/products.json` và `shipping.json` là bản sao của seed đã được đối chiếu; `be/scripts/generate-pricing-seed.py` tạo `verified-seed.ts` để build không phụ thuộc đọc file runtime.
- Startup chỉ seed từng collection mới nếu collection đó rỗng; không ghi đè chỉnh sửa của Admin. Index chỉ nằm trên các collection mới và có tên riêng.
- Đã dùng các mặc định mục 9: Bulk nhóm B dùng USD/kg; màu lấy low ở ≤20 inch/high ở >20 inch và Sales được nhập mức trong khoảng; nhóm A là Bắc Mỹ + EU-27 + GB + CH + NO, loại AU/NZ; voucher không cộng dồn và chỉ giảm tiền hàng; Luxury tính trên bảng 1 (bao gồm Weft nhóm A vì được định giá từ bảng 1); Ponytail tính theo cân; DHL fuel coi như đã gồm nhưng hiển thị chưa rõ.
- Các giá bảng sản phẩm lấy trực tiếp từ `products.json`; dữ liệu đó thắng bảng chép tay nếu khác.
- `exchangeRateVndUsd` ban đầu là 25.000 vì spec chưa đưa tỷ giá khởi tạo; Admin cần cập nhật tỷ giá thực trước khi dùng báo giá ship. Closure/frontal 0,05/0,08 kg, bao bì 0,3 kg + 5%, divisor 5000, step 0,5 kg, validity 7 ngày, Luxury 15%, biên an toàn 0% là các mặc định trong spec.
- FedEx 21+ kg lấy max(đơn giá/kg × số kg nguyên làm tròn lên, giá lô 20,5 kg). Shipping JSON có 2.920 ô đã xác minh; dữ liệu khác thường được liệt kê tại [THDE_UNMAPPED.md](./THDE_UNMAPPED.md).
- Chưa có xác nhận từ THDE về nhiên liệu DHL, cân bì thực tế, tỷ giá khởi tạo, và các điều khoản thuế/nhập khẩu; cước vẫn là ước tính.
