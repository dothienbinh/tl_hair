"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { AppShell } from "../../components/app-shell";
import { PricingSettingsScreen } from "../../components/pricing-screens";
import { request } from "../../lib/api";
import { formatDate, formatDateOnly } from "../../lib/presentation";
import { marketTableButtonLabel, orderMarketPriceGroups } from "../../lib/market-pricing.mjs";

const tabs = ["Bảng giá sản phẩm", "Phụ phí", "Cước ship", "Voucher", "Nhóm thị trường", "Thông số", "Lịch sử thay đổi", "Tham khảo"] as const;
const endpoints: Record<string, string> = { "Bảng giá sản phẩm": "prices", "Phụ phí": "surcharges", "Cước ship": "shipping-rates", "Voucher": "vouchers", "Nhóm thị trường": "market-groups", "Thông số": "settings", "Lịch sử thay đổi": "history?limit=50&page=1", "Tham khảo": "reference" };
const collections: Record<string, string> = { prices: "Bảng giá sản phẩm", surcharges: "Phụ phí", marketGroups: "Nhóm thị trường", shippingRates: "Cước ship", vouchers: "Voucher", settings: "Thông số" };
const knownLabels: Record<string, string> = {
  key: "Mã", value: "Giá trị", name: "Tên", nameVi: "Tên tiếng Việt", title: "Tên bảng", table: "Bảng áp dụng", tableLabel: "Tên bảng", product: "Sản phẩm", productName: "Tên sản phẩm", grade: "Hạng", lengthInch: "Độ dài (inch)", lengthCm: "Độ dài (cm)", cm: "Độ dài (cm)", amountCents: "Số tiền (USD)", minAmountCents: "Mức thấp (USD)", maxAmountCents: "Mức cao (USD)", minOrderCents: "Đơn tối thiểu (USD)", amount: "Giá trị", unit: "Đơn vị", active: "Trạng thái", enabled: "Trạng thái", selectOne: "Chỉ chọn một", selectOneGroup: "Nhóm lựa chọn một", countries: "Quốc gia", country: "Quốc gia", zones: "Khu vực", defaultForUnlisted: "Mặc định cho nước chưa liệt kê", carrier: "Hãng vận chuyển", zone: "Khu vực", weightKg: "Cân nặng (kg)", vnd: "Cước (VND)", sourceVnd: "Cước nguồn (VND)", isDecreasingCell: "Ô giá giảm theo cân nặng", warning: "Cảnh báo", warnings: "Cảnh báo", code: "Mã voucher", type: "Loại giảm giá", valueBasisPoints: "Mức giảm (%)", scope: "Phạm vi", startsAt: "Ngày bắt đầu", endsAt: "Ngày kết thúc", at: "Thời gian thay đổi", oldValue: "Giá trị cũ", newValue: "Giá trị mới", collection: "Danh mục", actorId: "Người thực hiện", actorLabel: "Người thực hiện", createdAt: "Ngày tạo", updatedAt: "Cập nhật lúc", market: "Nhóm thị trường", priceTable: "Bảng giá áp dụng", groupsA: "Nhóm A", groupsB: "Nhóm B", exchangeRateVndUsd: "Tỷ giá (VND/USD)", packagingKgPerParcel: "Bao bì cơ bản mỗi kiện", packagingPercent: "Bao bì theo tỷ lệ cân hàng (%)", closureWeightKg: "Cân nặng mỗi Closure (kg/cái)", frontalWeightKg: "Cân nặng mỗi Frontal (kg/cái)", volumetricDivisor: "Hệ số quy đổi cân thể tích", quoteValidityDays: "Thời hạn hiệu lực báo giá (ngày)", luxuryPercent: "Phụ phí Luxury (%)", safetyMarginPercent: "Biên an toàn cước ship (%)", roundUpStepKg: "Bước làm tròn cân tính cước (kg)", colorRangeThresholdInch: "Mốc độ dài chọn phụ phí màu (inch)", bulkGroupBPriceTable: "Bảng giá Bulk áp dụng cho nhóm B", shippingDuplicateZoneCountries: "Các nước có nhiều vùng vận chuyển", uploadedReferences: "Ảnh tham khảo đã tải lên", fuelIncluded: "Phụ phí nhiên liệu", status: "Trạng thái", reason: "Lý do", actor: "Người thực hiện", changes: "Nội dung thay đổi", option: "Tùy chọn", imageUrl: "Ảnh tham khảo", url: "Đường dẫn"
};
const keyValueLabels: Record<string, string> = {
  color: "Màu sắc", texture: "Kiểu tóc", length: "Độ dài", quality: "Chất lượng", construction: "Kiểu nối",
  "bulk-tape": "Tóc nối Tape", "bulk-weft": "Tóc may thành mành", "bulk-curly": "Xoăn", "bulk-wavy": "Gợn sóng", "bulk-u": "Tóc nối chữ U", "bulk-i": "Tóc nối chữ I", "bulk-v": "Tóc nối chữ V", "bulk-flat-tip": "Tóc nối đầu dẹt", "bulk-clip-in": "Tóc kẹp", "bulk-ponytail": "Tóc đuôi ngựa", "bulk-color-2-18": "Màu #2–#18", "bulk-color-light": "Màu sáng #24, #613, #60",
  "closure-texture-wave": "Gợn sóng", "closure-texture-curly": "Xoăn", "closure-texture-bone-straight": "Thẳng", "closure-dark-color": "Màu tối", "closure-light-color": "Màu sáng", "frontal-texture-wave": "Gợn sóng", "frontal-texture-curly": "Xoăn", "frontal-texture-bone-straight": "Thẳng", "frontal-dark-color": "Màu tối", "frontal-light-color": "Màu sáng", "weft-curly": "Xoăn", "weft-wavy": "Gợn sóng", "weft-bone-straight": "Thẳng", "weft-color-2-18": "Màu #2–#18", "weft-color-light": "Màu sáng #24, #613, #60", "weft-color-fashion": "Màu nhuộm thời trang",
  "closure_4x4": "Closure 4 × 4", "closure_5x5": "Closure 5 × 5", "closure_6x6": "Closure 6 × 6", "frontal_13x4": "Frontal 13 × 4", "frontal_13x6": "Frontal 13 × 6", "bulkGroupBPriceTable": "Bảng giá Bulk áp dụng cho nhóm B", "prices": "Bảng giá sản phẩm", "surcharges": "Phụ phí", "shippingRates": "Cước ship", "marketGroups": "Nhóm thị trường", "vouchers": "Voucher", "settings": "Thông số"
};
const humanizeCode = (value: string) => value;
const fixedValueLabels: Record<string, string> = { Market: "Thị trường", market: "Thị trường", "Groups A": "Nhóm A", "Groups B": "Nhóm B", "Country: US · Zones: A, B": "Quốc gia: Hoa Kỳ · Khu vực: A, B", US: "Hoa Kỳ", GB: "Vương quốc Anh", "Thông số Groups A": "Nhóm A", "20 inch": "20 inch", color: "Màu sắc", "bulk-tape": "Tóc nối Tape", bulk: "Tóc Bulk", closure: "Closure", frontal: "Frontal", weft: "Tóc Weft", percent: "Phần trăm", fixed: "Số tiền cố định" };
const labelsByTab: Record<string, Record<string, string>> = {
  "Bảng giá sản phẩm": { grade: "Hạng", amountCents: "Giá (USD)" },
  "Phụ phí": { key: "Mã", name: "Tên", nameVi: "Tên tiếng Việt", product: "Sản phẩm", selectOneGroup: "Nhóm lựa chọn một", minAmountCents: "Mức thấp (USD)", maxAmountCents: "Mức cao (USD)", amountCents: "Số tiền (USD)", unit: "Đơn vị", active: "Trạng thái" },
  "Cước ship": { carrier: "Hãng vận chuyển", zone: "Khu vực", weightKg: "Cân nặng (kg)", vnd: "Cước (VND)", sourceVnd: "Cước nguồn (VND)", fuelIncluded: "Phụ phí nhiên liệu", warning: "Cảnh báo", isDecreasingCell: "Ô giá giảm theo cân nặng" },
  Voucher: { code: "Mã voucher", type: "Loại giảm giá", valueBasisPoints: "Mức giảm (%)", amountCents: "Số tiền (USD)", scope: "Phạm vi", startsAt: "Ngày bắt đầu", endsAt: "Ngày kết thúc", active: "Trạng thái" },
  "Nhóm thị trường": { key: "Mã nhóm", name: "Tên nhóm", nameVi: "Tên nhóm", market: "Nhóm thị trường", countries: "Quốc gia", country: "Quốc gia", zones: "Khu vực", table: "Bảng áp dụng", tableLabel: "Tên bảng", priceTable: "Bảng giá áp dụng", defaultForUnlisted: "Mặc định cho nước chưa liệt kê", selectOne: "Chỉ chọn một" },
  "Thông số": { key: "Mã", value: "Giá trị", bulkGroupBPriceTable: "Bảng giá Bulk áp dụng cho nhóm B", exchangeRateVndUsd: "Tỷ giá (VND/USD)", packagingKgPerParcel: "Bao bì cơ bản mỗi kiện", packagingPercent: "Bao bì theo tỷ lệ cân hàng (%)", closureWeightKg: "Cân nặng mỗi Closure (kg/cái)", frontalWeightKg: "Cân nặng mỗi Frontal (kg/cái)", volumetricDivisor: "Hệ số quy đổi cân thể tích", quoteValidityDays: "Thời hạn hiệu lực báo giá (ngày)", luxuryPercent: "Phụ phí Luxury (%)", safetyMarginPercent: "Biên an toàn cước ship (%)", roundUpStepKg: "Bước làm tròn cân tính cước (kg)", colorRangeThresholdInch: "Mốc độ dài chọn phụ phí màu (inch)" },
  "Lịch sử thay đổi": { at: "Thời gian thay đổi", collection: "Danh mục", actorId: "Người thực hiện", actorLabel: "Người thực hiện", key: "Trường", bulkGroupBPriceTable: "Bảng giá Bulk áp dụng cho nhóm B", value: "Giá trị", oldValue: "Giá trị cũ", newValue: "Giá trị mới", reason: "Lý do", changes: "Nội dung thay đổi" },
  "Tham khảo": { title: "Tên bảng", url: "Đường dẫn", imageUrl: "Ảnh tham khảo" }
};
const valueLabelsByKey: Record<string, Record<string, string>> = {
  table: { "1": "Nhóm A Bulk / Bảng 1", "2": "Bảng 2", "3": "Nhóm B Weft / Bảng 3" },
  bulkGroupBPriceTable: { "1": "Nhóm A Bulk / Bảng 1", "2": "Bảng 2", "3": "Nhóm B Weft / Bảng 3" },
  value: { "1": "Nhóm A Bulk / Bảng 1", "2": "Bảng 2", "3": "Nhóm B Weft / Bảng 3" },
  product: { bulk: "Tóc Bulk", closure: "Closure", frontal: "Frontal", weft: "Tóc Weft" },
  type: { percent: "Phần trăm", fixed: "Số tiền cố định" },
  selectOneGroup: { color: "Màu sắc", texture: "Kiểu tóc", length: "Độ dài" }
};
const displayValue = (key: string, value: any): string => {
  if (value == null || value === "") return "—";
  if (key.toLowerCase().includes("cents")) return `$${(Number(value) / 100).toFixed(2)}`;
  if (key === "vnd") return `${new Intl.NumberFormat("vi-VN").format(Number(value))} ₫`;
  if (key === "valueBasisPoints") return `${(Number(value) / 100).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%`;
  if (key === "collection") return collections[String(value)] || keyValueLabels[String(value)] || `Danh mục ${humanizeCode(String(value))}`;
  if (key === "bulkGroupBPriceTable") {
    const table = Number(value);
    return table === 3 ? "Nhóm B Weft / Bảng 3" : table === 2 ? "Bảng 2" : table === 1 ? "Nhóm A Bulk / Bảng 1" : String(value);
  }
  if (valueLabelsByKey[key]?.[String(value)]) return valueLabelsByKey[key][String(value)];
  if (fixedValueLabels[String(value)]) return fixedValueLabels[String(value)];
  if (valueLabelsByKey[key]?.[String(value)]) return valueLabelsByKey[key][String(value)];
  if (["startsAt", "endsAt", "at", "createdAt", "updatedAt"].includes(key)) return key === "at" || String(value).includes("T") ? formatDate(String(value)) : formatDateOnly(String(value).slice(0, 10));
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (Array.isArray(value)) return value.map((item) => typeof item === "object" && item !== null ? displayValue(key, item) : displayValue(key, item)).join(", ");
  if (typeof value === "object") return Object.entries(value).filter(([k]) => fieldLabel(k, "Lịch sử thay đổi")).map(([k, v]) => `${fieldLabel(k, "Lịch sử thay đổi")}: ${displayValue(k, v)}`).join(" · ") || "—";
  if (typeof value === "string" && keyValueLabels[value]) return keyValueLabels[value];
  if (key === "key") return keyValueLabels[String(value)] || knownLabels[String(value)] || humanizeCode(String(value));
  if (key === "selectOneGroup") return ({ color: "Màu", texture: "Kiểu tóc", length: "Độ dài" } as Record<string, string>)[String(value)] || keyValueLabels[String(value)] || humanizeCode(String(value));
  if (key === "sourceVnd") return `${new Intl.NumberFormat("vi-VN").format(Number(value))} ₫`;
  if (key === "fuelIncluded") return value ? "Đã gồm phụ phí nhiên liệu" : "Chưa gồm phụ phí nhiên liệu";
  return fixedValueLabels[String(value)] || (/^[\d., $%₫-]+$/.test(String(value)) ? String(value) : "—");
};
const displayHistoryValue = (key: string, value: any) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return displayValue(key, value);
  return Object.entries(value).filter(([field]) => fieldLabel(field, "Lịch sử thay đổi")).map(([field, fieldValue]) => `${fieldLabel(field, "Lịch sử thay đổi")}: ${displayValue(field, fieldValue)}`).join(" · ") || "—";
};
const fieldLabel = (key: string, tab = "") => labelsByTab[tab]?.[key] || "";

function MobilePriceReadOnly() {
  const search = useSearchParams(); const router = useRouter();
  const initial = search.get("tab");
  const [tab, setTab] = useState<string>(tabs.includes(initial as any) ? initial! : tabs[0]);
  const [rows, setRows] = useState<any[]>([]); const [groups, setGroups] = useState<any[]>([]); const [loading, setLoading] = useState(false);
  const [priceSelection, setPriceSelection] = useState("");
  const [lightboxUrl, setLightboxUrl] = useState("");
  useEffect(() => { if (!lightboxUrl) return; const close = (event: KeyboardEvent) => { if (event.key === "Escape") setLightboxUrl(""); }; window.addEventListener("keydown", close); return () => window.removeEventListener("keydown", close); }, [lightboxUrl]);
  const tabsRef = useRef<HTMLElement>(null);
  useEffect(() => { const active = tabsRef.current?.querySelector<HTMLElement>(".is-active"); active?.scrollIntoView({ inline: "center", block: "nearest" }); }, [tab]);
  useEffect(() => {
    let alive = true; setLoading(true);
    const endpoint = endpoints[tab];
    Promise.all([request<any>(`/api/pricing/${endpoint}`).catch(() => null), request<any>("/api/pricing/market-groups").catch(() => null)]).then(([data, groupData]) => {
      if (!alive) return;
      const list = Array.isArray(data) ? data : data?.rows ?? data?.references ?? [];
      setRows(Array.isArray(list) ? list : []);
      const marketGroups = Array.isArray(groupData) ? groupData : groupData?.rows ?? [];
      setGroups(Array.isArray(marketGroups) ? marketGroups : []);
    }).finally(() => alive && setLoading(false));
    return () => { alive = false; };
  }, [tab]);
  function choose(name: string) { setTab(name); router.replace(`/cai-dat-gia?tab=${encodeURIComponent(name)}`, { scroll: false }); }
  function cardTitle(row: any, index: number) {
    if (tab === "Bảng giá sản phẩm") return `${row.lengthInch ?? "—"}\" · ${row.lengthCm ?? "—"} cm · ${row.productName || displayValue("product", row.product || "")}`;
    if (tab === "Lịch sử thay đổi") return `${row.actorLabel || "Người dùng"} · ${collections[row.collection] || keyValueLabels[row.collection] || "Thay đổi giá"}`;
    if (tab === "Bảng giá sản phẩm") return `${row.lengthInch ?? "—"}\" · ${row.lengthCm ?? "—"} cm`;
    const known = row.nameVi || keyValueLabels[row.name] || fixedValueLabels[String(row.name)] || fixedValueLabels[String(row.key)] || (row.name && /[^\x00-\x7F]/.test(row.name) ? row.name : "") || row.carrier || (tab === "Tham khảo" ? row.title : "");
    return known || `${tab} ${index + 1}`;
  }
  function fieldsFor(row: any) {
    if (tab === "Bảng giá sản phẩm") return ["grade", "amountCents"].filter((key) => key in row);
    if (tab === "Lịch sử thay đổi") return ["at"].filter((key) => key in row);
    return Object.keys(row).filter((key) => fieldLabel(key, tab) && !["_id", "__v", "createdAt", "updatedAt", "url", "imageUrl", "title", "name", "nameVi", "tableLabel", "priceTable", ...(tab === "Thông số" ? ["key"] : [])].includes(key) && !key.toLowerCase().includes("password"));
  }
  const allRows = tab === "Thông số" ? rows.map((row) => ({ ...row, name: row.name || fieldLabel(String(row.key || ""), tab) })) : rows;
  const priceGroups = orderMarketPriceGroups([...new Map(rows.map((row) => [`${row.table}|${row.product}`, { table: Number(row.table), product: row.product }])).values()]);
  const currentPriceGroup = priceGroups.find((group: any) => `${group.table}|${group.product}` === priceSelection) || priceGroups[0];
  const currentPriceRows = rows.filter((row) => Number(row.table) === Number(currentPriceGroup?.table) && row.product === currentPriceGroup?.product);
  const priceLengths = [...new Map(currentPriceRows.map((row) => [Number(row.lengthInch), { inch: Number(row.lengthInch), cm: row.lengthCm }])).values()].sort((a: any, b: any) => a.inch - b.inch);
  return <AppShell title="Cài đặt giá"><main className="page-content pricing-readonly">
    <div className="pricing-readonly__mobile-heading"><Link href="/them" aria-label="Quay lại">←</Link><strong>Chỉ xem</strong></div>
    <div className="pricing-readonly__intro"><p className="pricing-readonly__notice">Chỉnh sửa bảng giá chỉ thực hiện trên máy tính</p><Link className="pricing-readonly__open" href="/bao-gia">Mở Báo giá</Link></div>
    <nav ref={tabsRef} className="pricing-readonly__tabs" aria-label="Danh mục giá">{tabs.map((name) => <button key={name} className={tab === name ? "is-active" : ""} onClick={() => choose(name)}>{name}</button>)}</nav>
    <section aria-label={tab} className="pricing-readonly__content"><h2>{tab}</h2>{loading ? <p className="muted">Đang tải…</p> : !allRows.length ? <p className="muted">Chưa có dữ liệu để hiển thị.</p> : tab === "Bảng giá sản phẩm" ? <><div className="pricing-readonly__price-tabs">{priceGroups.map((group: any) => <button key={`${group.table}|${group.product}`} className={group === currentPriceGroup ? "is-active" : ""} onClick={() => setPriceSelection(`${group.table}|${group.product}`)}>{marketTableButtonLabel(group, group.product, groups)}</button>)}</div><div className="pricing-readonly__list">{priceLengths.map((length: any) => <article className="pricing-readonly__card" key={length.inch}><strong>{length.inch}&quot; · {length.cm ?? "—"} cm</strong><p><span>Bảng áp dụng</span>{" "}<b>{marketTableButtonLabel(currentPriceGroup, currentPriceGroup.product, groups)}</b></p>{[...new Set(currentPriceRows.map((row) => row.grade || "—"))].map((grade) => { const row = currentPriceRows.find((item) => (item.grade || "—") === grade && Number(item.lengthInch) === length.inch); return <p key={grade}><span>{grade === "Super Double" ? "SD" : grade === "Double Drawn" ? "DD" : grade}</span>{" "}<b>{currentPriceGroup.table === 1 && grade === "Double Drawn" ? "N/A — chỉ dùng SD" : row ? displayValue("amountCents", row.amountCents) : "N/A"}</b></p>; })}{currentPriceGroup.table === 1 && !currentPriceRows.some((row) => row.grade === "Double Drawn") && <p><span>DD</span>{" "}<b>N/A — chỉ dùng SD</b></p>}</article>)}</div></> : <div className="pricing-readonly__list">{allRows.slice(0, 100).map((row, index) => <article className="pricing-readonly__card" key={row._id || row.key || row.url || `${tab}-${index}`}>
      {tab === "Tham khảo" && (row.url || row.imageUrl) && <button type="button" className="pricing-readonly__image-button" aria-label={`Phóng to ${row.title || "bảng giá tham khảo"}`} onClick={() => setLightboxUrl((row.url || row.imageUrl).startsWith("/api/") ? `/backend${row.url || row.imageUrl}` : row.url || row.imageUrl)}><img className="pricing-readonly__image" src={(row.url || row.imageUrl).startsWith("/api/") ? `/backend${row.url || row.imageUrl}` : row.url || row.imageUrl} alt={row.title || "Bảng giá tham khảo"} /></button>}
      <strong>{cardTitle(row, index)}</strong>
      {tab === "Lịch sử thay đổi" && fieldLabel(row.key, tab) && <p><span>Trường: {fieldLabel(row.key, tab)}</span>{" "}<b>{displayHistoryValue(row.key, row.oldValue)} → {displayHistoryValue(row.key, row.newValue)}</b></p>}
      {fieldsFor(row).filter((key) => !(tab === "Phụ phí" && key === "table")).map((key) => <p key={key}><span>{fieldLabel(key, tab)}</span>{" "}<b>{displayValue(key, row[key])}</b></p>)}
      {tab === "Nhóm thị trường" && <p><span>Bảng áp dụng</span>{" "}<b>{displayValue("table", row.tableLabel || row.priceTable || row.table)}</b></p>}
      {tab === "Phụ phí" && <p><span>Bảng áp dụng</span>{" "}<b>{row.table === 2 ? "Bảng 2" : `${groups.find((group) => group.key === (Number(row.table) === 3 ? "B" : "A"))?.name || `Nhóm ${Number(row.table) === 3 ? "B" : "A"}`} ${Number(row.table) === 3 ? "Weft" : "Bulk"}`}</b></p>}
    </article>)}</div>}{lightboxUrl && <div className="pricing-readonly__lightbox" role="dialog" aria-modal="true" aria-label="Ảnh tham khảo phóng to" onMouseDown={(event) => { if (event.target === event.currentTarget) setLightboxUrl(""); }}><button type="button" aria-label="Đóng ảnh" onClick={() => setLightboxUrl("")}>Đóng</button><img src={lightboxUrl} alt="Bảng giá tham khảo phóng to" /></div>}</section>
  </main></AppShell>;
}

function ResponsivePricingSettings() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => { const media = window.matchMedia("(max-width: 720px)"); const update = () => setMobile(media.matches); update(); media.addEventListener("change", update); return () => media.removeEventListener("change", update); }, []);
  return mobile ? <MobilePriceReadOnly /> : <PricingSettingsScreen />;
}
export default function PricingSettingsPage() { return <Suspense fallback={<AppShell title="Cài đặt giá"><div className="page-body">Đang tải cài đặt…</div></AppShell>}><ResponsivePricingSettings /></Suspense>; }
