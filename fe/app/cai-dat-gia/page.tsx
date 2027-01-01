"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import { AppShell } from "../../components/app-shell";
import { PricingSettingsScreen } from "../../components/pricing-screens";
import { request } from "../../lib/api";
import { formatDateOnly } from "../../lib/presentation";
import { marketTableButtonLabel, orderMarketPriceGroups } from "../../lib/market-pricing.mjs";

const tabs = ["Bảng giá sản phẩm", "Phụ phí", "Cước ship", "Voucher", "Nhóm thị trường", "Thông số", "Lịch sử thay đổi", "Tham khảo"] as const;
const endpoints: Record<string, string> = { "Bảng giá sản phẩm": "prices", "Phụ phí": "surcharges", "Cước ship": "shipping-rates", "Voucher": "vouchers", "Nhóm thị trường": "market-groups", "Thông số": "settings", "Lịch sử thay đổi": "history?limit=50&page=1", "Tham khảo": "reference" };
const displayValue = (key: string, value: any) => {
  if (value == null || value === "") return "—";
  if (key.toLowerCase().includes("cents")) return `$${(Number(value) / 100).toFixed(2)}`;
  if (key === "vnd") return `${new Intl.NumberFormat("vi-VN").format(Number(value))} ₫`;
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if (Array.isArray(value)) return value.join(", ");
  if (typeof value === "object") return Object.entries(value).map(([k, v]) => `${k}: ${String(v)}`).join(" · ");
  return String(value);
};
const fieldLabel = (key: string) => ({ lengthInch: "Độ dài", lengthCm: "Độ dài (cm)", grade: "Hạng", amountCents: "Giá", countries: "Quốc gia", defaultForUnlisted: "Mặc định", table: "Bảng áp dụng", product: "Sản phẩm", unit: "Đơn vị", carrier: "Hãng vận chuyển", zone: "Khu vực", weightKg: "Cân nặng (kg)", vnd: "Cước", code: "Mã", type: "Loại", valueBasisPoints: "Giảm giá", amount: "Giá trị", startsAt: "Từ ngày", endsAt: "Đến ngày", active: "Trạng thái", enabled: "Trạng thái", key: "Mã thông số", value: "Giá trị", exchangeRateVndUsd: "Tỷ giá VND/USD", name: "Tên" } as Record<string, string>)[key] || key;

function MobilePriceReadOnly() {
  const search = useSearchParams(); const router = useRouter();
  const initial = search.get("tab");
  const [tab, setTab] = useState<string>(tabs.includes(initial as any) ? initial! : tabs[0]);
  const [rows, setRows] = useState<any[]>([]); const [groups, setGroups] = useState<any[]>([]); const [loading, setLoading] = useState(false);
  const [priceSelection, setPriceSelection] = useState("");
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
    if (tab === "Bảng giá sản phẩm") return `${row.lengthInch ?? "—"}\" · ${row.lengthCm ?? "—"} cm · ${row.productName || row.product || "Sản phẩm"}`;
    if (tab === "Lịch sử thay đổi") return `${row.actorLabel || row.actorId || "Người dùng"} · ${row.collection || "Thay đổi giá"}`;
    return row.nameVi || row.name || row.code || row.carrier || row.key || (tab === "Tham khảo" ? row.title : "") || `${tab} ${index + 1}`;
  }
  function fieldsFor(row: any) {
    if (tab === "Bảng giá sản phẩm") return ["grade", "amountCents", "table"].filter((key) => key in row);
    if (tab === "Lịch sử thay đổi") return ["at", "createdAt", "key", "oldValue", "newValue"].filter((key) => key in row);
    return Object.keys(row).filter((key) => !["_id", "__v", "createdAt", "updatedAt", "url", "imageUrl", "title", "name", "nameVi"].includes(key) && !key.toLowerCase().includes("password"));
  }
  const allRows = tab === "Thông số" ? rows.map((row) => ({ ...row, name: row.name || row.key })) : rows;
  const priceGroups = orderMarketPriceGroups([...new Map(rows.map((row) => [`${row.table}|${row.product}`, { table: Number(row.table), product: row.product }])).values()]);
  const currentPriceGroup = priceGroups.find((group: any) => `${group.table}|${group.product}` === priceSelection) || priceGroups[0];
  const currentPriceRows = rows.filter((row) => Number(row.table) === Number(currentPriceGroup?.table) && row.product === currentPriceGroup?.product);
  const priceLengths = [...new Map(currentPriceRows.map((row) => [Number(row.lengthInch), { inch: Number(row.lengthInch), cm: row.lengthCm }])).values()].sort((a: any, b: any) => a.inch - b.inch);
  return <AppShell title="Cài đặt giá"><main className="page-content pricing-readonly">
    <div className="pricing-readonly__intro"><p className="pricing-readonly__notice">Chỉnh sửa bảng giá chỉ thực hiện trên máy tính (≥ 1024px)</p><Link className="pricing-readonly__open" href="/bao-gia">Mở Báo giá</Link></div>
    <nav ref={tabsRef} className="pricing-readonly__tabs" aria-label="Danh mục giá">{tabs.map((name) => <button key={name} className={tab === name ? "is-active" : ""} onClick={() => choose(name)}>{name}</button>)}</nav>
    <section aria-label={tab} className="pricing-readonly__content"><h2>{tab}</h2>{loading ? <p className="muted">Đang tải…</p> : !allRows.length ? <p className="muted">Chưa có dữ liệu để hiển thị.</p> : tab === "Bảng giá sản phẩm" ? <><div className="pricing-readonly__price-tabs">{priceGroups.map((group: any) => <button key={`${group.table}|${group.product}`} className={group === currentPriceGroup ? "is-active" : ""} onClick={() => setPriceSelection(`${group.table}|${group.product}`)}>{marketTableButtonLabel(group, group.product, groups)}</button>)}</div><div className="pricing-readonly__list">{priceLengths.map((length: any) => <article className="pricing-readonly__card" key={length.inch}><strong>{length.inch}&quot; · {length.cm ?? "—"} cm</strong><p><span>Bảng áp dụng</span><b>{marketTableButtonLabel(currentPriceGroup, currentPriceGroup.product, groups)}</b></p>{[...new Set(currentPriceRows.map((row) => row.grade || "—"))].map((grade) => { const row = currentPriceRows.find((item) => (item.grade || "—") === grade && Number(item.lengthInch) === length.inch); return <p key={grade}><span>{grade === "Super Double" ? "SD" : grade === "Double Drawn" ? "DD" : grade}</span><b>{currentPriceGroup.table === 1 && grade === "Double Drawn" ? "N/A — chỉ dùng SD" : row ? displayValue("amountCents", row.amountCents) : "N/A"}</b></p>; })}{currentPriceGroup.table === 1 && !currentPriceRows.some((row) => row.grade === "Double Drawn") && <p><span>DD</span><b>N/A — chỉ dùng SD</b></p>}</article>)}</div></> : <div className="pricing-readonly__list">{allRows.slice(0, 100).map((row, index) => <article className="pricing-readonly__card" key={row._id || row.key || row.url || `${tab}-${index}`}>
      {tab === "Tham khảo" && (row.url || row.imageUrl) && <img className="pricing-readonly__image" src={(row.url || row.imageUrl).startsWith("/api/") ? `/backend${row.url || row.imageUrl}` : row.url || row.imageUrl} alt={row.title || "Bảng giá tham khảo"} />}
      <strong>{cardTitle(row, index)}</strong>
      {fieldsFor(row).map((key) => <p key={key}><span>{fieldLabel(key)}</span><b>{key === "at" || key === "createdAt" ? `${formatDateOnly(String(row[key]).slice(0, 10))} ${String(row[key]).slice(11, 16)}` : displayValue(key, row[key])}</b></p>)}
      {tab === "Nhóm thị trường" && <p><span>Bảng áp dụng</span><b>{row.tableLabel || row.priceTable || row.key || "—"}</b></p>}
      {tab === "Phụ phí" && <p><span>Bảng áp dụng</span><b>{row.table === 2 ? "Bảng 2" : `${groups.find((group) => group.key === (Number(row.table) === 3 ? "B" : "A"))?.name || `Nhóm ${Number(row.table) === 3 ? "B" : "A"}`} ${Number(row.table) === 3 ? "Weft" : "Bulk"}`}</b></p>}
    </article>)}</div>}</section>
  </main></AppShell>;
}

function ResponsivePricingSettings() {
  const [mobile, setMobile] = useState(false);
  useEffect(() => { const media = window.matchMedia("(max-width: 1023px)"); const update = () => setMobile(media.matches); update(); media.addEventListener("change", update); return () => media.removeEventListener("change", update); }, []);
  return mobile ? <MobilePriceReadOnly /> : <PricingSettingsScreen />;
}
export default function PricingSettingsPage() { return <Suspense fallback={<AppShell title="Cài đặt giá"><div className="page-body">Đang tải cài đặt…</div></AppShell>}><ResponsivePricingSettings /></Suspense>; }
