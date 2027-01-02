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
const displayValue = (key: string, value: any) => {
  if (value == null || value === "") return "—";
  if (key.toLowerCase().includes("cents")) return `$${(Number(value) / 100).toFixed(2)}`;
  if (key === "vnd") return `${new Intl.NumberFormat("vi-VN").format(Number(value))} ₫`;
  if (key === "valueBasisPoints") return `${(Number(value) / 100).toLocaleString("vi-VN", { maximumFractionDigits: 2 })}%`;
  if (key === "collection") return collections[String(value)] || "Thông tin giá";
  if (key === "table") return `Bảng ${value}`;
  if (key === "type") return ({ percent: "Phần trăm", fixed: "Số tiền cố định" } as Record<string, string>)[String(value)] || "Loại voucher";
  if (key === "product") return ({ bulk: "Tóc Bulk", closure: "Closure", frontal: "Frontal", weft: "Tóc Weft" } as Record<string, string>)[String(value)] || String(value).replace(/^closure_/, "Closure ").replace(/^frontal_/, "Frontal ").replaceAll("_", " × ");
  if (["startsAt", "endsAt", "at", "createdAt", "updatedAt"].includes(key)) return key === "at" || String(value).includes("T") ? formatDate(String(value)) : formatDateOnly(String(value).slice(0, 10));
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return Object.entries(value).map(([k, v]) => `${k}: ${String(v)}`).join(" · ");
  if (key === "selectOneGroup") return ({ color: "Màu", texture: "Kiểu tóc", length: "Độ dài" } as Record<string, string>)[String(value)] || String(value);
  if (key === "sourceVnd") return `${new Intl.NumberFormat("vi-VN").format(Number(value))} ₫`;
  if (key === "fuelIncluded") return value ? "Đã gồm phụ phí nhiên liệu" : "Chưa gồm phụ phí nhiên liệu";
  return String(value);
};
const displayHistoryValue = (key: string, value: any) => {
  if (!value || typeof value !== "object" || Array.isArray(value)) return displayValue(key, value);
  return Object.entries(value).map(([field, fieldValue]) => `${fieldLabel(field)}: ${displayValue(field, fieldValue)}`).join(" · ") || "—";
};
const fieldLabel = (key: string) => ({ lengthInch: "Độ dài (inch)", lengthCm: "Độ dài (cm)", grade: "Hạng", amountCents: "Giá", countries: "Quốc gia", defaultForUnlisted: "Mặc định cho nước chưa liệt kê", table: "Bảng áp dụng", product: "Sản phẩm", unit: "Đơn vị", carrier: "Hãng vận chuyển", zone: "Khu vực", weightKg: "Cân nặng (kg)", vnd: "Cước (VND)", sourceVnd: "Cước nguồn (VND)", code: "Mã", type: "Loại giảm giá", valueBasisPoints: "Mức giảm", amount: "Giá trị", startsAt: "Ngày bắt đầu", endsAt: "Ngày kết thúc", active: "Trạng thái", enabled: "Trạng thái", key: "Thông số", value: "Giá trị", priceTable: "Bảng giá áp dụng", exchangeRateVndUsd: "Tỷ giá (VND/USD)", selectOneGroup: "Nhóm lựa chọn", fuelIncluded: "Phụ phí nhiên liệu", name: "Tên", nameVi: "Tên tiếng Việt", createdAt: "Ngày tạo", updatedAt: "Cập nhật lúc", at: "Thời gian thay đổi", oldValue: "Giá trị cũ", newValue: "Giá trị mới", collection: "Danh mục", actorId: "Người thực hiện", actorLabel: "Người thực hiện", title: "Tên bảng", scope: "Phạm vi", market: "Thị trường", quoteValidityDays: "Thời hạn báo giá (ngày)", packagingKgPerParcel: "Bao bì cơ bản (kg/kiện)", packagingPercent: "Bao bì theo cân (%)", closureWeightKg: "Cân Closure (kg/cái)", frontalWeightKg: "Cân Frontal (kg/cái)", volumetricDivisor: "Hệ số thể tích", roundUpStepKg: "Bước làm tròn cân (kg)", safetyMarginPercent: "Biên an toàn cước (%)", luxuryPercent: "Phụ phí Luxury (%)" } as Record<string, string>)[key] || "Thông tin";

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
    if (tab === "Lịch sử thay đổi") return `${row.actorLabel || "Người dùng"} · ${collections[row.collection] || "Thay đổi giá"}`;
    return row.nameVi || row.name || row.code || row.carrier || row.key || (tab === "Tham khảo" ? row.title : "") || `${tab} ${index + 1}`;
  }
  function fieldsFor(row: any) {
    if (tab === "Bảng giá sản phẩm") return ["grade", "amountCents"].filter((key) => key in row);
    if (tab === "Lịch sử thay đổi") return ["at"].filter((key) => key in row);
    return Object.keys(row).filter((key) => !["_id", "__v", "createdAt", "updatedAt", "url", "imageUrl", "title", "name", "nameVi", "tableLabel", "priceTable", ...(tab === "Thông số" ? ["key"] : [])].includes(key) && !key.toLowerCase().includes("password"));
  }
  const allRows = tab === "Thông số" ? rows.map((row) => ({ ...row, name: row.name || fieldLabel(String(row.key || "")) })) : rows;
  const priceGroups = orderMarketPriceGroups([...new Map(rows.map((row) => [`${row.table}|${row.product}`, { table: Number(row.table), product: row.product }])).values()]);
  const currentPriceGroup = priceGroups.find((group: any) => `${group.table}|${group.product}` === priceSelection) || priceGroups[0];
  const currentPriceRows = rows.filter((row) => Number(row.table) === Number(currentPriceGroup?.table) && row.product === currentPriceGroup?.product);
  const priceLengths = [...new Map(currentPriceRows.map((row) => [Number(row.lengthInch), { inch: Number(row.lengthInch), cm: row.lengthCm }])).values()].sort((a: any, b: any) => a.inch - b.inch);
  return <AppShell title="Cài đặt giá"><main className="page-content pricing-readonly">
    <div className="pricing-readonly__mobile-heading"><Link href="/them" aria-label="Quay lại">←</Link><strong>Chỉ xem</strong></div>
    <div className="pricing-readonly__intro"><p className="pricing-readonly__notice">Chỉnh sửa bảng giá chỉ thực hiện trên máy tính (≥ 1024px)</p><Link className="pricing-readonly__open" href="/bao-gia">Mở Báo giá</Link></div>
    <nav ref={tabsRef} className="pricing-readonly__tabs" aria-label="Danh mục giá">{tabs.map((name) => <button key={name} className={tab === name ? "is-active" : ""} onClick={() => choose(name)}>{name}</button>)}</nav>
    <section aria-label={tab} className="pricing-readonly__content"><h2>{tab}</h2>{loading ? <p className="muted">Đang tải…</p> : !allRows.length ? <p className="muted">Chưa có dữ liệu để hiển thị.</p> : tab === "Bảng giá sản phẩm" ? <><div className="pricing-readonly__price-tabs">{priceGroups.map((group: any) => <button key={`${group.table}|${group.product}`} className={group === currentPriceGroup ? "is-active" : ""} onClick={() => setPriceSelection(`${group.table}|${group.product}`)}>{marketTableButtonLabel(group, group.product, groups)}</button>)}</div><div className="pricing-readonly__list">{priceLengths.map((length: any) => <article className="pricing-readonly__card" key={length.inch}><strong>{length.inch}&quot; · {length.cm ?? "—"} cm</strong><p><span>Bảng áp dụng</span>{" "}<b>{marketTableButtonLabel(currentPriceGroup, currentPriceGroup.product, groups)}</b></p>{[...new Set(currentPriceRows.map((row) => row.grade || "—"))].map((grade) => { const row = currentPriceRows.find((item) => (item.grade || "—") === grade && Number(item.lengthInch) === length.inch); return <p key={grade}><span>{grade === "Super Double" ? "SD" : grade === "Double Drawn" ? "DD" : grade}</span>{" "}<b>{currentPriceGroup.table === 1 && grade === "Double Drawn" ? "N/A — chỉ dùng SD" : row ? displayValue("amountCents", row.amountCents) : "N/A"}</b></p>; })}{currentPriceGroup.table === 1 && !currentPriceRows.some((row) => row.grade === "Double Drawn") && <p><span>DD</span>{" "}<b>N/A — chỉ dùng SD</b></p>}</article>)}</div></> : <div className="pricing-readonly__list">{allRows.slice(0, 100).map((row, index) => <article className="pricing-readonly__card" key={row._id || row.key || row.url || `${tab}-${index}`}>
      {tab === "Tham khảo" && (row.url || row.imageUrl) && <button type="button" className="pricing-readonly__image-button" aria-label={`Phóng to ${row.title || "bảng giá tham khảo"}`} onClick={() => setLightboxUrl((row.url || row.imageUrl).startsWith("/api/") ? `/backend${row.url || row.imageUrl}` : row.url || row.imageUrl)}><img className="pricing-readonly__image" src={(row.url || row.imageUrl).startsWith("/api/") ? `/backend${row.url || row.imageUrl}` : row.url || row.imageUrl} alt={row.title || "Bảng giá tham khảo"} /></button>}
      <strong>{cardTitle(row, index)}</strong>
      {tab === "Lịch sử thay đổi" && <p><span>Trường: {fieldLabel(row.key)}</span>{" "}<b>{displayHistoryValue(row.key, row.oldValue)} → {displayHistoryValue(row.key, row.newValue)}</b></p>}
      {fieldsFor(row).filter((key) => !(tab === "Phụ phí" && key === "table")).map((key) => <p key={key}><span>{fieldLabel(key)}</span>{" "}<b>{displayValue(key, row[key])}</b></p>)}
      {tab === "Nhóm thị trường" && <p><span>Bảng áp dụng</span>{" "}<b>{row.tableLabel || row.priceTable || row.key || "—"}</b></p>}
      {tab === "Phụ phí" && <p><span>Bảng áp dụng</span>{" "}<b>{row.table === 2 ? "Bảng 2" : `${groups.find((group) => group.key === (Number(row.table) === 3 ? "B" : "A"))?.name || `Nhóm ${Number(row.table) === 3 ? "B" : "A"}`} ${Number(row.table) === 3 ? "Weft" : "Bulk"}`}</b></p>}
    </article>)}</div>}{lightboxUrl && <div className="pricing-readonly__lightbox" role="dialog" aria-modal="true" aria-label="Ảnh tham khảo phóng to" onMouseDown={(event) => { if (event.target === event.currentTarget) setLightboxUrl(""); }}><button type="button" aria-label="Đóng ảnh" onClick={() => setLightboxUrl("")}>Đóng</button><img src={lightboxUrl} alt="Bảng giá tham khảo phóng to" /></div>}</section>
  </main></AppShell>;
}

function ResponsivePricingSettings() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => { const media = window.matchMedia("(max-width: 1023px)"); const update = () => setMobile(media.matches); update(); media.addEventListener("change", update); return () => media.removeEventListener("change", update); }, []);
  return mobile ? <MobilePriceReadOnly /> : <PricingSettingsScreen />;
}
export default function PricingSettingsPage() { return <Suspense fallback={<AppShell title="Cài đặt giá"><div className="page-body">Đang tải cài đặt…</div></AppShell>}><ResponsivePricingSettings /></Suspense>; }
