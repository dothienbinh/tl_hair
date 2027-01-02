"use client";

import Link from "next/link";
import { Info, RefreshCw } from "lucide-react";
import { useParams } from "next/navigation";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { currentVietnamMonth } from "../lib/seeding-statistics";
import {
  ApiError,
  claimLead,
  cancelOrder,
  clearDuplicateLabel,
  addCommercial,
  createApiKey,
  createSeedingAccount,
  createSeedingNetwork,
  addSeedingPost,
  deleteSeedingAccount,
  deleteSeedingPost,
  deleteSeedingNetwork,
  patchSeedingAccount,
  patchSeedingPost,
  restoreSeedingAccount,
  disableApiKey,
  enableApiKey,
  getSeedingAccounts,
  getSeedingNetworks,
  getSeedingPosts,
  getSeedingPeople,
  getSeedingTicks,
  getSeedingSummary,
  getSeedingMonthStatistics,
  getSeedingDayStatistics,
  logout,
  tickSeeding,
  updateSeedingNetwork,
  type SeedingAccount,
  type SeedingNetwork,
  type SeedingPost,
  createOrderFromQuote,
  createMessageTemplate,
  createSystemNote,
  createUser,
  getApiKeys,
  getAssets,
  getAllLeads,
  getCrawlDuplicates,
  getCrawlRaw,
  getCrawlRecords,
  getFirstContactLimits,
  getLead,
  getGeoReport,
  getLeadMessages,
  getScoreHistory,
  getOrders,
  getLeadQuotes,
  getLeads,
  getMessageTemplates,
  getReport,
  getStatusHistory,
  getSystemNotes,
  getSystemSettings,
  updateContactInfo,
  updateLeadContactDetails,
  updateLeadNote,
  getUsers,
  logLeadMessage,
  markAssetPosted,
  markQuoteSent,
  regenerateApiKey,
  releaseLeadHold,
  revokeApiKey,
  setAllowRepost,
  setDoNotContact,
  updateUser,
  uploadAsset,
  updateLeadStatus,
  updateOrder,
  updateMessageTemplate,
  updateSystemSetting,
  type ApiKeySummary,
  type CrawlRecord,
  type CommercialDoc,
  type Lead,
  type LeadMessage,
  type ScoreEvent,
  type MessageTemplate,
  type Report,
  type GeoReport,
  type StoredAsset,
} from "../lib/api";
import {
  holdHoursRemaining,
  kpiCounterText,
  statusLabel,
} from "../lib/system-ui.mjs";
import { categoryLabel, countryName, filterStatusHistory, formatDate, formatDateOnly, formatMoney, formatNumber, remainingQuotaText, scopeLabel, sourceLabel } from "../lib/presentation";
import { AppShell } from "./app-shell";
import { useSession } from "./auth-gate";
import { ResetPasswordDialog } from "./reset-password-dialog";
import { LostReasonDialog } from "./lost-reason-dialog";
import { SkippedReasonDialog } from "./skipped-reason-dialog";
import { SharedDatePicker } from "./shared-date-picker";
import { cachedRequest, invalidateCache, invalidateCachePrefix, readCache, writeCache } from "../lib/data-cache.mjs";
import { readLastLeadsListUrl, saveLastLeadsListUrl } from "../lib/leads-list-url";
import { notifyToast, runGlobalMutation } from "../lib/toast-feedback";
import { getListScrollElement, readListScroll, restoreListScroll, saveListScroll } from "../lib/scroll-restore";
import { conversationActorLabel, disabledContactReason, websiteDomain } from "../lib/lead-detail-helpers.mjs";
import { canAccessNav } from "../lib/nav-permissions";
import { canViewFirstContactQuota, loadOptionalGeo, loadOptionalQuota } from "../lib/dashboard-helpers";
import { formatReportDate, parseReportDate, quickReportRange } from "../lib/report-date";
import { waitedLabel } from "../lib/waited-days";
import { duplicatesFromSearchParams, writeDuplicatesParam, type DuplicateMode } from "../lib/duplicate-mode";
import { activeLeadFilterCount } from "../lib/lead-filter-count";

import { Pagination, useListPagination } from "./ui";

const STATUSES = ["new", "contacted", "replied", "interested", "won", "lost", "skipped"];
const SALES_TRANSITIONS: Record<string, string[]> = {
  new: ["lost", "skipped"],
  contacted: ["replied", "interested", "won", "lost"],
  replied: ["interested", "won", "lost"],
  interested: ["won", "lost"],
  won: [],
  lost: [],
  skipped: ["new"],
};
const statusClass = (value: string) => `status-pill status-${value}`;
const leadSortFromUrl = (value: string | null) => value === "oldest" ? "createdAt_asc" : value === "newest" || value === "created" ? "createdAt_desc" : value === "score" || value === "name" || !value ? "score_desc" : value;
const scoreValue = (lead: Lead) => Number(lead.potentialScore ?? lead.score ?? 0);
const compareNewQueue = (a: Lead, b: Lead) => scoreValue(b) - scoreValue(a)
  || Date.parse(b.createdAt ?? '') - Date.parse(a.createdAt ?? '')
  || (b.reviewsCount ?? b.reviewCount ?? -1) - (a.reviewsCount ?? a.reviewCount ?? -1)
  || new Intl.Collator('vi').compare(a.businessName, b.businessName);
const hoursText = (until?: string) => `${holdHoursRemaining(until ?? "")}h`;
const dateText = (value?: string | null) => value ? formatDate(value) : "—";
const displayActorLabel = (value?: string) => value?.includes("@") ? value.split("@")[0] : value || "Người dùng";
function messageErrorText(cause: unknown) {
  if (cause instanceof ApiError && cause.status === 403) return "Bạn chưa có quyền ghi tin nhắn này. Nhận khách trước khi nhắn hoặc kiểm tra cờ Không liên hệ.";
  if (cause instanceof ApiError && cause.status === 429) return "Đã hết hạn mức DM hôm nay. Vui lòng thử lại ngày mai.";
  return "Không ghi được tin nhắn. Hãy kiểm tra quyền giữ khách và cờ Không liên hệ.";
}

function ChannelDots({ lead }: { lead: Lead }) {
  const channels = lead.contactedChannels ?? [];
  const instagram = Boolean(lead.instagramUrl || lead.instagramHandle);
  const whatsapp = Boolean(lead.phoneE164 || lead.whatsappE164);
  return (
    <span>
      {instagram && (
        <span
          className={`channel-dot ${channels.includes("instagram") ? "channel-dot--instagram" : "channel-dot--available"}`}
          title={
            channels.includes("instagram")
              ? "Đã DM Instagram"
              : "Có Instagram, chưa DM"
          }
        />
      )}
      {whatsapp && (
        <span
          className={`channel-dot ${channels.includes("whatsapp") ? "channel-dot--whatsapp" : "channel-dot--available"}`}
          title={
            channels.includes("whatsapp")
              ? "Đã DM WhatsApp"
              : "Có WhatsApp, chưa DM"
          }
        />
      )}
    </span>
  );
}

function StatusBadge({ lead }: { lead: Lead }) {
  return (
    <span className={statusClass(lead.status)} title={lead.status === "skipped" ? `${lead.skipReason ?? "Bỏ qua"}${lead.skipReasonNote ? `: ${lead.skipReasonNote}` : ""}` : undefined}>
      {statusLabel(lead.status)}
      {lead.status === "contacted" && <ChannelDots lead={lead} />}
    </span>
  );
}

function Score({ lead }: { lead: Lead }) {
  const value = scoreValue(lead);
  return (
    <span
      className="score-square"
      title="Điểm tiềm năng"
    >
      {value}
    </span>
  );
}

function LeadListScore({ lead }: { lead: Lead }) {
  const value = scoreValue(lead);
  return (
    <span
      className={`score-square score-list ${value >= 70 ? "high" : value >= 40 ? "medium" : ""}`}
      title="Điểm tiềm năng"
    >
      {value}
    </span>
  );
}

export function SystemDashboard() {
  const session = useSession();
  const overviewCache = readCache<{ leads: Lead[]; limits?: { used: number; limit: number }; statusCounts: { statuses: Record<string, number>; total: number; held: number; replied: number } }>("overview")?.value;
  const [leads, setLeads] = useState<Lead[]>(overviewCache?.leads ?? []);
  const [limits, setLimits] = useState<{ used: number; limit: number } | undefined>(overviewCache?.limits);
  const [countsByStatus, setCountsByStatus] = useState(overviewCache?.statusCounts ?? null);
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(Boolean(overviewCache));
  const [geo, setGeo] = useState<GeoReport | undefined>();
  const [geoLoaded, setGeoLoaded] = useState(false);
  const [geoError, setGeoError] = useState(false);
  const [showAllCountries, setShowAllCountries] = useState(false);
  const [showAllCities, setShowAllCities] = useState(false);
  useEffect(() => {
    void cachedRequest("overview", () => Promise.all([
      getLeads(), getLeads(false, { status: "new" }), import("../lib/api").then((api) => api.getLeadCounts()),
      canViewFirstContactQuota(session?.role) ? loadOptionalQuota(getFirstContactLimits) : Promise.resolve(undefined),
    ]).then(([all, newQueue, statusCounts, counter]) => ({ leads: [...all.data, ...newQueue.data], limits: counter?.channels[0], statusCounts })), {
      onValue: (data) => { setLeads(data.leads); setLimits(data.limits); setCountsByStatus(data.statusCounts); setLoaded(true); },
    })
      .catch(() => setError("Không tải được số liệu."));
  }, []);
  useEffect(() => {
    let active = true;
    void loadOptionalGeo(getGeoReport).then((result) => {
      if (!active) return;
      setGeo(result);
      setGeoError(!result);
      setGeoLoaded(true);
    });
    return () => { active = false; };
  }, []);
  const counts = countsByStatus?.statuses ?? {};
  const tasks = [...new Map([
    ...leads.filter((lead) => lead.status === "replied" && !lead.doNotContact),
  ].map((lead) => [lead._id, lead])).values()];
  return (
    <AppShell title="Tổng quan">
      <div className="page-body dashboard-page">
        {error && <p className="notice">{error}</p>}
        <div className="screen-stats">
          <Stat label="Tổng khách hàng" value={countsByStatus ? countsByStatus.total : <SkeletonBlock />} />
          <Stat label="Khách mới" value={loaded ? counts.new ?? 0 : <SkeletonBlock />} />
          <Stat label="Đã phản hồi" value={loaded ? counts.replied ?? 0 : <SkeletonBlock />} />
          <Stat label="Thành công" value={loaded ? counts.won ?? 0 : <SkeletonBlock />} />
        </div>
        <div className="screen-stats">
          {canViewFirstContactQuota(session?.role) && <Stat label={session?.role === "admin" ? "Admin không giới hạn" : "Liên hệ lần đầu hôm nay"} value={session?.role === "admin" ? "∞" : limits ? `${limits.used}/${limits.limit}` : <SkeletonBlock />} />}
          <Stat label="Đang giữ" value={countsByStatus ? countsByStatus.held : <SkeletonBlock />} />
          <Stat label="Cần trả lời" value={countsByStatus ? countsByStatus.replied : <SkeletonBlock />} />
          <Stat label="Quan tâm" value={loaded ? counts.interested ?? 0 : <SkeletonBlock />} />
        </div>
        <div className="screen-grid cols-2">
          <section className="screen-card">
            <h2>Khách theo quốc gia</h2>
            {!geoLoaded ? <p className="muted">Đang tải số liệu…</p> : geoError ? <p className="muted">Chưa tải được số liệu địa lý.</p> : geo?.byCountry.length ? <>
              <ul className="list">
                {(showAllCountries ? geo.byCountry : geo.byCountry.slice(0, 8)).map((row) => <li className="list__item" key={row.countryCode ?? row.country}><span>{countryName(row.countryCode || row.country)}</span><b>{formatNumber(row.count)}</b></li>)}
              </ul>
              {geo.byCountry.length > 8 && <button className="outline-button" type="button" onClick={() => setShowAllCountries((value) => !value)}>{showAllCountries ? "Thu gọn" : "Xem thêm"}</button>}
            </> : <p className="muted">Chưa có dữ liệu</p>}
          </section>
          <section className="screen-card">
            <h2>Khách theo thành phố</h2>
            {!geoLoaded ? <p className="muted">Đang tải số liệu…</p> : geoError ? <p className="muted">Chưa tải được số liệu địa lý.</p> : geo?.byCity.length ? <>
              <ul className="list">
                {(showAllCities ? geo.byCity : geo.byCity.slice(0, 8)).map((row) => { const code = row.countryCode || row.country; const name = String(code).toUpperCase() === "US" ? "Hoa Kỳ" : countryName(code); return <li className="list__item" key={`${row.countryCode ?? row.country}-${row.city}`}><span>{row.city}<small className="muted">{name ? `, ${name}` : ""}</small>{" "}</span><b>{formatNumber(row.count)}</b></li>; })}
              </ul>
              {geo.byCity.length > 8 && <button className="outline-button" type="button" onClick={() => setShowAllCities((value) => !value)}>{showAllCities ? "Thu gọn" : "Xem thêm"}</button>}
            </> : <p className="muted">Chưa có dữ liệu</p>}
          </section>
        </div>
        <div className="screen-grid cols-2">
          <section className="screen-card">
            <h2>Hành trình khách hàng</h2>
            {STATUSES.map((s) => (
              <div key={s} className="funnel-row">
                <span className={statusClass(s)}>{statusLabel(s)}</span>
                <div className="funnel-track">
                  <span
                    style={{
                      width: `${countsByStatus?.total ? (Number(counts[s] ?? 0) / countsByStatus.total) * 100 : 0}%`,
                    }}
                  />
                </div>
                <b>{countsByStatus ? counts[s] ?? 0 : <SkeletonBlock />}</b>
              </div>
            ))}
          </section>
          <section className="screen-card">
            <h2>Việc hôm nay</h2>
            <p className="muted">Liên hệ lần đầu hôm nay</p>
            <p className="kpi-big">
              {limits ? session?.role === "admin" ? limits.used : `${limits.used}/${limits.limit}` : <SkeletonBlock />}
            </p>
            <p className="subtle">
              {countsByStatus ? `Khách đang giữ: ${countsByStatus.held} · Cần trả lời: ${countsByStatus.replied}` : <SkeletonBlock />}
            </p>
            <div className="divider" />
            {tasks.slice(0, 6).map((lead) => (
              <Link
                className="task-row"
                href={`/leads/${lead._id}`}
                key={lead._id}
              >
                <div className="task-row-main">
                  <strong>{lead.businessName}</strong>
                  <small>{lead.city || lead.country || "—"}</small>
                </div>
                <StatusBadge lead={lead} />
              </Link>
            ))}
            {!loaded && <DetailSkeleton />}
            {loaded && tasks.length === 0 && (
              <p className="subtle">Chưa có việc cần làm.</p>
            )}
          </section>
        </div>
      </div>
    </AppShell>
  );
}

function SkeletonBlock() { return <span className="skeleton skeleton--value" aria-label="Đang tải" />; }
function DetailSkeleton() { return <section className="screen-card detail-skeleton"><SkeletonBlock /><div className="skeleton skeleton--line" /><div className="skeleton skeleton--line" /><div className="skeleton skeleton--line" /></section>; }

function Stat({ label, value }: { label: ReactNode; value: ReactNode }) {
  return (
    <article className="screen-stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </article>
  );
}

export function SystemLeads() {
  const session = useSession();
  const router = useRouter();
  const searchParams = useSearchParams();
  const filterUrl = `/leads${searchParams.toString() ? `?${searchParams}` : ""}`;
  const filterParamsRef = useRef(new URLSearchParams(searchParams.toString()));
  const [leads, setLeads] = useState<Lead[]>(() => readCache<{ leads: Lead[] }>("leads")?.value?.leads ?? []);
  const [query, setQuery] = useState(searchParams.get("q") ?? "");
  const [status, setStatus] = useState(searchParams.get("status") ?? "all");
  const [country, setCountry] = useState(searchParams.get("country") ?? "all");
  const [market, setMarket] = useState(searchParams.get("market") ?? "all");
  const [phoneReview, setPhoneReview] = useState(searchParams.get("phoneReview") === "1");
  const [duplicates, setDuplicates] = useState<DuplicateMode>(() => duplicatesFromSearchParams(searchParams));
  const [quickFilter, setQuickFilter] = useState(searchParams.get("quick") ?? "all");
  const [channelFilter, setChannelFilter] = useState(searchParams.get("channel") ?? "all");
  const [sort, setSort] = useState(leadSortFromUrl(searchParams.get("sort")));
  const [notMessaged, setNotMessaged] = useState(searchParams.get("notMessaged") === "true");
  const [includeDoNotContact, setIncludeDoNotContact] = useState(searchParams.get("includeDoNotContact") === "true");
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [mobileViewport, setMobileViewport] = useState(false);
  useEffect(() => {
    const media = window.matchMedia('(max-width: 720px)');
    const update = () => setMobileViewport(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  const previousSortRef = useRef<string | null>(null);
  const [loaded, setLoaded] = useState(Boolean(readCache("leads")));
  const [error, setError] = useState("");
  const [limits, setLimits] = useState<{ used: number; limit: number } | undefined>(() => readCache<{ leads: Lead[]; counter: { channels: Array<{ used: number; limit: number }> } }>("leads")?.value?.counter.channels[0]);
  const restoredScrollKey = useRef<string | null>(null);
  const updateFilterParam = (key: string, value: string) => {
    const next = new URLSearchParams(filterParamsRef.current);
    if (value) next.set(key, value); else next.delete(key);
    filterParamsRef.current = next;
    const nextUrl = `/leads${next.size ? `?${next}` : ""}`;
    saveLastLeadsListUrl(nextUrl);
    router.replace(nextUrl, { scroll: false });
  };
  const updateFilterParams = (patches: Record<string, string>) => {
    let next = new URLSearchParams(filterParamsRef.current);
    if (patches.duplicates !== undefined) next = writeDuplicatesParam(next, (patches.duplicates || "hide") as DuplicateMode);
    for (const [key, value] of Object.entries(patches)) if (value) next.set(key, value); else next.delete(key);
    if (patches.duplicates !== undefined) {
      next.delete("duplicate");
      next.delete("includeDuplicates");
      if (!patches.duplicates) next.delete("duplicates");
    }
    filterParamsRef.current = next;
    const nextUrl = `/leads${next.size ? `?${next}` : ""}`;
    saveLastLeadsListUrl(nextUrl);
    router.replace(nextUrl, { scroll: false });
  };
  const load = () =>
    cachedRequest("leads", () => Promise.all([getAllLeads(false, {
      status: status === "all" ? undefined : status, sort: sort as "score_desc" | "createdAt_asc" | "createdAt_desc",
      notMessaged, includeDoNotContact, duplicates,
    }), getFirstContactLimits()]).then(([r, counter]) => ({ leads: r.data, counter })), {
      onValue: ({ leads: rows, counter }) => {
        setLeads(rows);
        setLoaded(true);
        const first = counter.channels[0];
        if (first) setLimits({ used: first.used, limit: first.limit });
      },
    })
      .catch(() => setError("Không tải được danh sách khách hàng."));
  useEffect(() => {
    void load();
  }, [status, sort, notMessaged, includeDoNotContact, duplicates]);
  useEffect(() => {
    filterParamsRef.current = new URLSearchParams(searchParams.toString());
    setQuery(searchParams.get("q") ?? "");
    setStatus(searchParams.get("status") ?? "all");
    setCountry(searchParams.get("country") ?? "all");
    setMarket(searchParams.get("market") ?? "all");
    setPhoneReview(searchParams.get("phoneReview") === "1");
    setDuplicates(duplicatesFromSearchParams(searchParams));
    setQuickFilter(searchParams.get("quick") ?? "all");
    setChannelFilter(searchParams.get("channel") ?? "all");
    setSort(leadSortFromUrl(searchParams.get("sort")));
    setNotMessaged(searchParams.get("notMessaged") === "true");
    setIncludeDoNotContact(searchParams.get("includeDoNotContact") === "true");
  }, [searchParams]);
  useEffect(() => {
    if (!filterPanelOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setFilterPanelOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [filterPanelOpen]);
  useEffect(() => {
    saveLastLeadsListUrl(filterUrl);
  }, [filterUrl]);
  useEffect(() => {
    const element = getListScrollElement();
    if (!element) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let lastSave = 0;
    const saveNow = () => {
      if (timer) clearTimeout(timer);
      timer = undefined;
      saveListScroll(filterUrl, element);
      lastSave = Date.now();
    };
    const onScroll = () => {
      if (timer) return;
      const delay = Math.max(0, 100 - (Date.now() - lastSave));
      timer = setTimeout(saveNow, delay);
    };
    const onInternalPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const anchor = target.closest("a[href]");
      if (!anchor) return;
      const destination = new URL(anchor.getAttribute("href") ?? "", window.location.href);
      if (destination.origin === window.location.origin) saveNow();
    };
    element.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("pagehide", saveNow);
    document.addEventListener("pointerdown", onInternalPointerDown, true);
    return () => {
      saveNow();
      element.removeEventListener("scroll", onScroll);
      window.removeEventListener("pagehide", saveNow);
      document.removeEventListener("pointerdown", onInternalPointerDown, true);
    };
  }, [filterUrl]);
  useLayoutEffect(() => {
    if (!loaded || restoredScrollKey.current === filterUrl) return;
    const element = getListScrollElement();
    if (!element) return;
    let attempts = 0;
    let frame = 0;
    const retryCap = 12;
    const restore = () => {
      const position = readListScroll(filterUrl);
      const expectedHeight = position === 0 ? 0 : position + element.clientHeight;
      if (restoreListScroll(filterUrl, element, expectedHeight)) {
        restoredScrollKey.current = filterUrl;
        return;
      }
      attempts += 1;
      if (attempts < retryCap) frame = requestAnimationFrame(restore);
      // Leave the key unmarked on cap so a later leads.length change can retry.
    };
    restore();
    return () => cancelAnimationFrame(frame);
  }, [filterUrl, loaded, leads.length]);
  const countries = [...new Set(leads.map((lead) => lead.countryInfo?.code).filter(Boolean))] as string[];
  const markets = [...new Set(leads.map((lead) => lead.market).filter(Boolean))] as string[];
  const filtered = leads
    .filter(
      (lead) =>
        (status === "all" || lead.status === status) &&
        (country === "all" || lead.countryInfo?.code === country) &&
        (market === "all" || lead.market === market) &&
        (!phoneReview || lead.phoneNeedsReview) &&
        (duplicates !== "only" || lead.hiddenAsDuplicate || lead.suspectedDuplicate) &&
        (quickFilter === "all" || (quickFilter === "new" && lead.status === "new") || (quickFilter === "mine" && (lead.ownerId === session?.id || lead.holdBy === session?.id)) || (quickFilter === "reply" && lead.status === "replied")) &&
        (channelFilter === "all" || (channelFilter === "ig" && Boolean(lead.instagramUrl || lead.instagramHandle)) || (channelFilter === "phone" && Boolean(lead.phoneE164 || lead.phone || lead.whatsappE164 || lead.whatsapp))) &&
        `${lead.businessName} ${lead.city ?? ""} ${lead.phone ?? ""} ${lead.instagramHandle ?? ""}`
          .toLowerCase()
          .includes(query.toLowerCase()),
    );
  const pagination = useListPagination(filtered);
  const [mobileVisibleCount, setMobileVisibleCount] = useState(30);
  const activeFilterCount = activeLeadFilterCount({ status, country, market, channel: channelFilter, duplicates, includeDoNotContact, phoneReview });
  useEffect(() => { pagination.setPage(1); }, [filterUrl]);
  useEffect(() => { setMobileVisibleCount(30); }, [filterUrl, query]);
  const canClaim = session?.role === "admin" || session?.role === "sales_lead";
  async function claim(lead: Lead) {
    try {
      await claimLead(lead._id);
      notifyToast("Đã nhận khách.");
      invalidateCache("leads"); invalidateCache("overview"); invalidateCache("outreach"); invalidateCache(`lead:${lead._id}`);
      await load();
      setError("");
    } catch (cause) {
      setError(
        cause instanceof ApiError && cause.status === 429
          ? "Đã đạt giới hạn liên hệ lần đầu hôm nay."
          : "Không thể nhận khách này. Vui lòng tải lại để kiểm tra quyền giữ.",
      );
    }
  }
  return (
    <AppShell
      title="Khách hàng"
      actions={
        <button className="btn btn--secondary" onClick={() => void load()} aria-label="Làm mới danh sách">
          {mobileViewport && <RefreshCw size={16} />}Làm mới danh sách
        </button>
      }
    >
      <div className="page-body list-page leads-page">
        {error && <p className="notice">{error}</p>}
        <p className="outreach-quota-line leads-quota-line">{session?.role === "admin" ? "Admin không giới hạn" : limits ? `Đã nhận ${limits.used}/${limits.limit} hôm nay` : <SkeletonBlock />}</p>
        <div className="toolbar">
          <input
            aria-label="Tìm theo tên, thành phố, số điện thoại…"
            placeholder="Tìm khách…"
            value={query}
            onChange={(e) => { setQuery(e.target.value); updateFilterParam("q", e.target.value); }}
          />
          {mobileViewport && <button className="leads-filter-toggle" type="button" aria-expanded={filterPanelOpen} aria-controls="leads-filter-panel" onClick={() => setFilterPanelOpen((open) => !open)}>
            Bộ lọc{activeFilterCount ? ` (${activeFilterCount})` : ""}
          </button>}
          <div id="leads-filter-panel" className={`leads-filter-panel${filterPanelOpen ? " is-open" : ""}`} role={filterPanelOpen ? "dialog" : undefined} aria-modal={filterPanelOpen ? true : undefined} aria-labelledby="leads-filter-title">
            {mobileViewport && <header className="leads-filter-header"><h2 id="leads-filter-title">Bộ lọc ({activeFilterCount})</h2><button className="leads-filter-close" type="button" aria-label="Đóng" onClick={() => setFilterPanelOpen(false)}>✕</button></header>}
          <select value={status} onChange={(e) => { setStatus(e.target.value); updateFilterParam("status", e.target.value === "all" ? "" : e.target.value); }}>
            <option value="all">Tất cả trạng thái</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>
                {statusLabel(s)}
              </option>
            ))}
          </select>
          <select value={country} onChange={(e) => { setCountry(e.target.value); updateFilterParam("country", e.target.value === "all" ? "" : e.target.value); }}>
            <option value="all">Tất cả quốc gia</option>
            {countries.map((c) => (
              <option key={c} value={c}>{countryName(c)}</option>
            ))}
          </select>
          <select value={market} onChange={(e) => { setMarket(e.target.value); updateFilterParam("market", e.target.value === "all" ? "" : e.target.value); }}><option value="all">Tất cả thị trường</option>{markets.map((item) => <option key={item}>{item}</option>)}</select>
          <select value={channelFilter} onChange={(event) => { setChannelFilter(event.target.value); updateFilterParam("channel", event.target.value === "all" ? "" : event.target.value); }} aria-label="Lọc kênh"><option value="all">Mọi kênh</option><option value="ig">Có IG</option><option value="phone">Có SĐT</option></select>
          <div className="leads-sort-duplicate-cluster">
          <select value={notMessaged && sort === "createdAt_asc" ? "notMessagedOldest" : sort} onChange={(event) => {
            const selected = event.target.value;
            if (selected === "notMessagedOldest") {
              if (!notMessaged) previousSortRef.current = sort;
              setNotMessaged(true); setSort("createdAt_asc");
              updateFilterParams({ notMessaged: "true", sort: "oldest" });
            } else {
              setNotMessaged(false); setSort(selected); setIncludeDoNotContact(false);
              updateFilterParams({ notMessaged: "", sort: selected === "score_desc" ? "" : selected, includeDoNotContact: "" });
            }
          }} aria-label="Sắp xếp khách hàng">
            <option value="score_desc">Điểm tiềm năng (mặc định)</option>
            <option value="notMessagedOldest">Chờ lâu nhất chưa DM</option>
            <option value="createdAt_asc">Vào hệ thống: cũ nhất trước</option>
            <option value="createdAt_desc">Vào hệ thống: mới nhất trước</option>
          </select>
          <label className="filter-select-label">Bản trùng <select aria-label="Bản trùng" value={duplicates} onChange={(event) => { const mode = event.target.value as DuplicateMode; setDuplicates(mode); updateFilterParams({ duplicates: mode === "hide" ? "" : mode }); }}><option value="hide">Ẩn</option><option value="include">Hiện kèm</option><option value="only">Chỉ bản trùng</option></select></label>
          </div>
          <label className="filter-check"><input type="checkbox" checked={phoneReview} onChange={(event) => { setPhoneReview(event.target.checked); updateFilterParam("phoneReview", event.target.checked ? "1" : ""); }} /> SĐT cần kiểm tra</label>
          {notMessaged && <label className="filter-check"><input type="checkbox" checked={includeDoNotContact} onChange={(event) => { setIncludeDoNotContact(event.target.checked); updateFilterParam("includeDoNotContact", event.target.checked ? "true" : ""); }} /> Bao gồm Không liên hệ</label>}
          {loaded ? <span className="subtle">{filtered.length} khách</span> : <SkeletonBlock />}
          {mobileViewport && <footer className="leads-filter-footer"><button type="button" className="outline-button" onClick={() => { setStatus("all"); setCountry("all"); setMarket("all"); setChannelFilter("all"); setNotMessaged(false); setPhoneReview(false); setIncludeDoNotContact(false); setDuplicates("hide"); setSort("score_desc"); setQuickFilter("all"); updateFilterParams({ status:"", country:"", market:"", channel:"", notMessaged:"", phoneReview:"", includeDoNotContact:"", duplicates:"", sort:"", quick:"" }); }}>Xoá lọc</button><button type="button" className="primary-button" onClick={() => setFilterPanelOpen(false)}>Xem {filtered.length} khách</button></footer>}
          </div>
        <div className="quick-filter-chips" role="group" aria-label="Lọc nhanh">
          {([["new", "Khách mới"], ["mine", "Của tôi"], ["reply", "Cần trả lời"]] as const).map(([value, label]) => <button key={value} className={`filter-chip ${quickFilter === value ? "is-active" : ""}`} type="button" aria-pressed={quickFilter === value} onClick={() => { const next = quickFilter === value ? "all" : value; setQuickFilter(next); updateFilterParam("quick", next === "all" ? "" : next); }}>{label}</button>)}
          <button className={`filter-chip ${notMessaged ? "is-active" : ""}`} type="button" aria-pressed={notMessaged} onClick={() => {
            if (!notMessaged) {
              previousSortRef.current = sort;
              setNotMessaged(true); setSort("createdAt_asc");
              updateFilterParams({ notMessaged: "true", sort: "oldest" });
            } else {
              const restored = previousSortRef.current ?? "score_desc";
              setNotMessaged(false); setSort(restored); setIncludeDoNotContact(false);
              updateFilterParams({ notMessaged: "", sort: restored === "score_desc" ? "" : restored, includeDoNotContact: "" });
            }
          }}>Chưa DM</button>
        </div>
        </div>
        <div className="table-wrap list-scroll-region" data-scroll="list">
          <table className="data-table leads-table">
            <colgroup>
              <col />
              <col />
              <col />
              <col />
              <col />
              <col />
              <col />
              <col />
            </colgroup>
            <thead>
              <tr>
                <th>Khách hàng</th>
                <th>Thị trường</th>
                <th>Điểm</th>
                <th><button type="button" className="wait-sort-button" onClick={() => {
                  const next = sort === "createdAt_asc" ? "createdAt_desc" : "createdAt_asc";
                  setSort(next);
                  updateFilterParams({ sort: notMessaged && next === "createdAt_asc" ? "oldest" : notMessaged && next === "createdAt_desc" ? "newest" : next });
                }} aria-label="Sắp xếp cột Đã chờ" title="Đảo chiều thời gian chờ">Đã chờ {sort === "createdAt_asc" ? "↑" : sort === "createdAt_desc" ? "↓" : "↕"}</button></th>
                <th>Trùng</th>
                <th>Trạng thái</th>
                <th>Người giữ</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {!loaded && Array.from({ length: 6 }, (_, index) => <tr key={`loading-${index}`} className="skeleton-row">{[35,14,7,8,12,12,12].map((width, cell) => <td key={cell}><span className="skeleton skeleton--line" style={{ width: `${Math.max(width * 1.5, 52)}px` }} /></td>)}</tr>)}
              {pagination.pageItems.map((lead) => (
                <tr key={lead._id}>
                  <td>
                    <Link
                      className="lead-name-link"
                      href={`/leads/${lead._id}`}
                      scroll={false}
                      title={lead.businessName}
                    >
                    {lead.businessName} {session?.role === 'admin' && lead.suspectedDuplicate && <span className="badge badge--muted">Nghi trùng</span>}
                    </Link>
                    <div className="subtle">
                      {categoryLabel(lead.type || lead.customerType) || "—"}
                    </div>
                    {lead.hiddenAsDuplicate && lead.duplicateOf && <Link className="link" href={`/leads/${lead.duplicateOf}`}>Khách chính</Link>}
                  </td>
                  <td title={[lead.city, lead.countryInfo?.name || countryName(lead.countryCode || lead.country)].filter(Boolean).join(", ") || "—"}>
                    {[lead.city, lead.countryInfo?.name || countryName(lead.countryCode || lead.country)].filter(Boolean).join(", ") || "—"}
                  </td>
                  <td>
                    <LeadListScore lead={lead} />
                  </td>
                  <td className="waited-cell">{waitedLabel(lead.createdAt)}</td>
                  <td>
                    {lead.duplicateMatches?.length ? (
                      <details>
                        <summary className="link">
                          {lead.duplicateMatches.length} khách trùng
                        </summary>
                        {lead.duplicateMatches?.map((m) => <p key={m.id}><Link className="link" href={`/leads/${m.id}`}>{m.businessName}</Link> · {m.matchedOn.join(", ")}</p>)}
                      </details>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td>
                    <div className="lead-status-stack">
                      <StatusBadge lead={lead} />
                      {lead.awaitingQuoteReply && <span className="status-pill status-quoted">Đã gửi báo giá, chờ khách</span>}
                    </div>
                    {session?.role === 'admin' && lead.suspectedDuplicate && <span className="badge badge--muted">Nghi trùng</span>}
                    {lead.hiddenAsDuplicate && <span className="badge badge--muted">Bản trùng</span>}
                    {lead.doNotContact && (
                      <span className="dnc-badge">Không liên hệ</span>
                    )}
                  </td>
                  <td>
                    {lead.ownerLabel || lead.holdByLabel || "—"}
                    {lead.holdBy && lead.holdUntil && (
                      <div className="hold-pill">
                        Đang giữ · {lead.holdByLabel} · còn{" "}
                        {hoursText(lead.holdUntil)}
                      </div>
                    )}
                  </td>
                  <td>
                    {lead.status === "new" &&
                    !lead.doNotContact &&
                    canClaim && lead.canClaim ? (
                      <button
                        className="outline-button"
                        disabled={session?.role !== "admin" && Boolean(limits && limits.used >= limits.limit)}
                        onClick={() => void claim(lead)}
                        title={session?.role !== "admin" && limits && limits.used >= limits.limit ? kpiCounterText(limits.used, limits.limit) : undefined}>
                        Nhận khách
                      </button>
                    ) : (
                      <span className="subtle">
                        {lead.doNotContact ? "Đang chặn liên hệ" : "—"}
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {loaded && filtered.length === 0 && (
            <p className="screen-card subtle">Không có khách phù hợp bộ lọc.</p>
          )}
        </div>
        <div className="leads-mobile-cards">
          {filtered.slice(0, mobileVisibleCount).map((lead) => {
            const place = [lead.city, lead.countryInfo?.name || countryName(lead.countryCode || lead.country)].filter(Boolean).join(" · ");
            const mayClaim = lead.status === "new" && !lead.doNotContact && canClaim && lead.canClaim;
            return <article className="leads-mobile-card" key={lead._id}>
              <header><Link href={`/leads/${lead._id}`} scroll={false}>{lead.businessName}</Link><LeadListScore lead={lead} /></header>
              <p>{categoryLabel(lead.type || lead.customerType) || "Khách hàng"}{place ? ` · ${place}` : ""}</p>
              <div className="leads-mobile-card__meta"><StatusBadge lead={lead} />{lead.awaitingQuoteReply && <span className="status-pill status-quoted">Chờ khách</span>}{lead.hiddenAsDuplicate && <span className="badge badge--muted">Bản trùng</span>}</div>
              <small>{lead.holdBy ? `Đang giữ · ${lead.holdByLabel || "Sales"} · còn ${hoursText(lead.holdUntil)}` : lead.ownerLabel ? `Đang giữ · ${lead.ownerLabel}` : "Chưa ai giữ"}</small>
              <footer>{mayClaim ? <button className="primary-button" type="button" disabled={session?.role !== "admin" && Boolean(limits && limits.used >= limits.limit)} onClick={() => void claim(lead)}>Nhận khách</button> : <Link className="outline-button" href={`/leads/${lead._id}`} scroll={false}>Mở</Link>}</footer>
            </article>;
          })}
        </div>
        {filtered.length > mobileVisibleCount && <button className="leads-mobile-more" type="button" onClick={() => setMobileVisibleCount((count) => count + 30)}>Xem thêm 30 khách</button>}
        {filtered.length > 0 && <Pagination page={pagination.currentPage} pageSize={pagination.pageSize} total={filtered.length} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />}
      </div>
    </AppShell>
  );
}

export function SystemLeadDetail() {
  const params = useParams<{ id: string }>();
  const id = params.id;
  const session = useSession();
  const [leadsListUrl, setLeadsListUrl] = useState("/leads");
  useEffect(() => setLeadsListUrl(readLastLeadsListUrl()), []);
  const [lead, setLead] = useState<Lead | null>(() => readCache<{ lead: Lead }>(`lead:${id}`)?.value?.lead ?? null);
  const detailCache = readCache<{ lead: Lead; messages: LeadMessage[]; history: Array<{ from?: string; to: string; at: string; actorLabel?: string; lostReason?: string; skipReason?: string; skipReasonNote?: string }>; orders: CommercialDoc[]; quotes?: CommercialDoc[] }>(`lead:${id}`)?.value;
  const [messages, setMessages] = useState<LeadMessage[]>(detailCache?.messages ?? []);
  const [scoreHistory, setScoreHistory] = useState<ScoreEvent[]>([]);
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [selectedTemplateId, setSelectedTemplateId] = useState("");
  const [history, setHistory] = useState<
    Array<{
      from?: string;
      to: string;
      at: string;
      actorLabel?: string;
      lostReason?: string;
      skipReason?: string;
      skipReasonNote?: string;
    }>
  >(() => detailCache?.history ?? []);
  const [orders, setOrders] = useState<CommercialDoc[]>(detailCache?.orders ?? []);
  const [quotes, setQuotes] = useState<CommercialDoc[]>(detailCache?.quotes ?? []);
  const [quoteMessageBody, setQuoteMessageBody] = useState("");
  const [orderProduct, setOrderProduct] = useState("");
  const [orderTotal, setOrderTotal] = useState("");
  const [orderCurrency, setOrderCurrency] = useState("USD");
  const [lostDialogOpen, setLostDialogOpen] = useState(false);
  const [skippedDialogOpen, setSkippedDialogOpen] = useState(false);
  const [mobileStatusOpen, setMobileStatusOpen] = useState(false);
  const [mobileStatusTarget, setMobileStatusTarget] = useState<string | null>(null);
  const [mobileComposerOpen, setMobileComposerOpen] = useState(false);
  const [mobileDetailTab, setMobileDetailTab] = useState<"overview" | "exchange" | "quotes" | "orders" | "notes">("overview");
  const [dncReasons, setDncReasons] = useState(["Khách yêu cầu không liên hệ", "Thông tin không phù hợp", "Khác"]);
  const [error, setError] = useState("");
  const [dncReason, setDncReason] = useState("");
  const [dncNote, setDncNote] = useState("");
  const [entryDirection, setEntryDirection] = useState<"outbound" | "inbound">(
    "inbound",
  );
  const [entryChannel, setEntryChannel] = useState<
    "instagram" | "whatsapp" | "other"
  >("instagram");
  const entryChannelManuallyChanged = useRef(false);
  const [entryText, setEntryText] = useState("");
  const [entryOccurredAt, setEntryOccurredAt] = useState("");
  const [limits, setLimits] = useState<{ used: number; limit: number }>();
  const [contactEditorOpen, setContactEditorOpen] = useState(false);
  const [contactSaving, setContactSaving] = useState(false);
  const [contactDraft, setContactDraft] = useState({ phone: "", whatsapp: "", instagramUrl: "", email: "", website: "", facebook: "", address: "", street: "" });
  const [noteDraft, setNoteDraft] = useState(() => lead?.note ?? "");
  const [noteSaving, setNoteSaving] = useState(false);
  const [noteSaveState, setNoteSaveState] = useState<"saved" | "error" | "">("");
  const load = () =>
    cachedRequest(`lead:${id}`, () => Promise.all([getLead(id), getLeadMessages(id), getStatusHistory(id), getFirstContactLimits(), getSystemSettings(), getOrders(id), getLeadQuotes(id), getScoreHistory(id), getMessageTemplates()])
      .then(([l, m, h, counter, settings, orderRows, quoteRows, scoreRows, templateRows]) => ({ lead: l.data, messages: m, history: filterStatusHistory(h), counter, settings, orders: orderRows, quotes: quoteRows, scoreHistory: scoreRows, templates: templateRows })), {
      onValue: ({ lead: leadData, messages: messageRows, history: historyRows, counter, settings, orders: orderRows, quotes: quoteRows, scoreHistory: scoreRows, templates: templateRows }) => {
        setLead(leadData);
        if (!entryChannelManuallyChanged.current && leadData.recommendedChannel) {
          setEntryChannel(leadData.recommendedChannel === "instagram" ? "instagram" : leadData.recommendedChannel === "whatsapp" ? "whatsapp" : "other");
        }
        setNoteDraft(leadData.note ?? "");
        setNoteSaveState("");
        setMessages(messageRows);
        setHistory(historyRows);
        setOrders(orderRows);
        setQuotes(quoteRows);
        setScoreHistory(scoreRows);
        setTemplates(templateRows.filter((template) => template.active));
        setDncReasons((settings.dncReasons?.items as string[] | undefined) ?? ["Khách yêu cầu không liên hệ", "Thông tin không phù hợp", "Khác"]);
        const first = counter.channels[0];
        if (first) setLimits({ used: first.used, limit: first.limit });
      },
    })
      .catch((cause) => setError(cause instanceof ApiError && cause.status === 403 ? "Bạn không có quyền xem khách này." : "Không tải được hồ sơ khách hàng."));
  useEffect(() => {
    entryChannelManuallyChanged.current = false;
    void load();
  }, [id]);
  useEffect(() => {
    if (!mobileStatusOpen && !mobileComposerOpen && !skippedDialogOpen && !lostDialogOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (mobileComposerOpen) setMobileComposerOpen(false);
      else if (mobileStatusOpen) setMobileStatusOpen(false);
      else if (skippedDialogOpen) setSkippedDialogOpen(false);
      else if (lostDialogOpen) setLostDialogOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [mobileStatusOpen, mobileComposerOpen, skippedDialogOpen, lostDialogOpen]);
  const admin = session?.role === "admin";
  const canSell = admin || session?.role === "sales_lead";
  const ownsLead = Boolean(lead?.ownerId && lead.ownerId === session?.id);
  const canSkipLead = Boolean(admin || (lead?.status === "new" && SALES_TRANSITIONS[lead.status]?.includes("skipped")));
  const inboundAvailable = Boolean(lead && !lead.doNotContact && canSell && (admin || ownsLead || (!lead.ownerId && (!lead.holdBy || lead.holdBy === session?.id))));
  const canSendOutbound = Boolean(lead && !lead.doNotContact && !["lost", "skipped"].includes(lead.status) && (admin || (canSell && (lead.ownerId ?? lead.holdBy) === session?.id)));
  useEffect(() => {
    if (entryDirection === "inbound" && !inboundAvailable && canSendOutbound) setEntryDirection("outbound");
    else if (entryDirection === "outbound" && !canSendOutbound && inboundAvailable) setEntryDirection("inbound");
  }, [entryDirection, inboundAvailable, canSendOutbound]);
  if (!lead)
    return (
      <AppShell title="Chi tiết khách">
        <div className="page-body">{error || <DetailSkeleton />}</div>
      </AppShell>
    );
  async function changeStatus(next: string) {
    if (!lead) return;
    if (next === "lost" && lead.status !== "lost") { setLostDialogOpen(true); return; }
    if (next === "skipped" && lead.status !== "skipped") { setSkippedDialogOpen(true); return; }
    try {
      await updateLeadStatus(id, { status: next });
      notifyToast("Đã cập nhật trạng thái.");
      invalidateCache(`lead:${id}`); invalidateCache("leads"); invalidateCache("overview"); invalidateCache("outreach"); invalidateCachePrefix("reports:");
      setError("");
      await load();
    } catch {
      setError("Không thể cập nhật trạng thái.");
    }
  }
  async function saveContactDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setContactSaving(true);
    try {
      const updated = await updateLeadContactDetails(id, contactDraft);
      notifyToast("Đã lưu thông tin liên hệ.");
      setLead(updated);
      invalidateCache(`lead:${id}`); invalidateCache("leads"); invalidateCache("overview"); invalidateCache("outreach");
      setContactEditorOpen(false);
      setError("");
    } catch {
      setError("Không lưu được thông tin liên hệ.");
    } finally {
      setContactSaving(false);
    }
  }
  async function saveLeadNote(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!lead || readonly || noteSaving) return;
    const note = noteDraft.trim();
    if (note === (lead.note ?? "")) return;
    setNoteSaving(true);
    setNoteSaveState("");
    try {
      const updated = await updateLeadNote(id, note);
      notifyToast("Đã lưu ghi chú.");
      setLead(updated);
      setNoteDraft(updated.note ?? "");
      invalidateCache(`lead:${id}`);
      setNoteSaveState("saved");
    } catch {
      setNoteSaveState("error");
    } finally {
      setNoteSaving(false);
    }
  }
  async function saveLost(reason: string, note?: string) {
    await updateLeadStatus(id, { status: "lost", lostReason: reason, lostReasonNote: note });
    notifyToast("Đã cập nhật trạng thái.");
    invalidateCache(`lead:${id}`); invalidateCache("leads"); invalidateCache("overview"); invalidateCache("outreach"); invalidateCachePrefix("reports:");
    setLostDialogOpen(false);
    setError("");
    await load();
  }
  async function saveSkipped(reason: string, note?: string) {
    await updateLeadStatus(id, { status: "skipped", skipReason: reason, skipReasonNote: note });
    notifyToast("Đã cập nhật trạng thái.");
    invalidateCache(`lead:${id}`); invalidateCache("leads"); invalidateCache("overview"); invalidateCache("outreach"); invalidateCachePrefix("reports:");
    setSkippedDialogOpen(false); setError(""); await load();
  }
  async function toggleDnc() {
    try {
      await setDoNotContact(id, !lead!.doNotContact, dncReason, dncNote);
      notifyToast(lead!.doNotContact ? "Đã bỏ cờ Không liên hệ." : "Đã cập nhật cờ Không liên hệ.");
      invalidateCache(`lead:${id}`); invalidateCache("leads"); invalidateCache("overview"); invalidateCache("outreach"); invalidateCachePrefix("reports:");
      setDncReason("");
      setDncNote("");
      await load();
    } catch {
      setError("Không thể cập nhật cờ Không liên hệ.");
    }
  }
  async function claim() {
    try {
      await claimLead(id);
      notifyToast("Đã nhận khách.");
      invalidateCache(`lead:${id}`); invalidateCache("leads"); invalidateCache("overview"); invalidateCache("outreach"); invalidateCachePrefix("reports:");
      await load();
    } catch {
      setError("Không thể nhận khách này.");
    }
  }
  async function logExchange() {
    if (!entryText.trim()) return false;
    try {
      const result = await logLeadMessage(id, {
        direction: entryDirection,
        channel: entryChannel,
        text: entryText.trim(),
        ...(entryOccurredAt ? { occurredAt: new Date(entryOccurredAt).toISOString() } : {}),
      });
      notifyToast(result.warning ?? "Đã ghi nhận trao đổi.");
      invalidateCache(`lead:${id}`); invalidateCache("leads"); invalidateCache("overview"); invalidateCache("outreach"); invalidateCachePrefix("reports:");
      setEntryText("");
      setEntryOccurredAt("");
      setError("");
      await load();
      return true;
    } catch (cause) {
      setError(messageErrorText(cause));
      return false;
    }
  }
  async function copyTemplate() {
    const template = templates.find((item) => item._id === selectedTemplateId);
    if (!template) return;
    try {
      await navigator.clipboard.writeText(template.renderedBody ?? template.body);
      setError("Đã sao chép mẫu tin.");
    } catch {
      setError("Không thể sao chép mẫu tin trên trình duyệt này.");
    }
  }
  async function markDirectMessage() {
    const template = templates.find((item) => item._id === selectedTemplateId);
    if (!template) {
      setError("Vui lòng chọn mẫu tin trước khi đánh dấu đã DM.");
      return;
    }
    try {
      await logLeadMessage(id, { direction: "outbound", channel: template.channel, text: template.renderedBody ?? template.body, templateId: template._id });
      notifyToast("Đã đánh dấu đã DM.");
      invalidateCache(`lead:${id}`); invalidateCache("leads"); invalidateCache("overview"); invalidateCache("outreach"); invalidateCachePrefix("reports:");
      setError("");
      await load();
    } catch (cause) {
      setError(messageErrorText(cause));
    }
  }
  async function saveOrder() {
    const total = Number(orderTotal);
    if (!orderProduct.trim() || !Number.isFinite(total) || total <= 0) return;
    try {
      await addCommercial(id, "order", { currency: orderCurrency, lines: [{ product: orderProduct.trim(), quantity: 1, unitPrice: total }] });
      notifyToast("Đã ghi nhận đơn.");
      setOrderProduct("");
      setOrderTotal("");
      await load();
    } catch {
      setError("Không lưu được đơn hàng.");
    }
  }
  async function cancelLeadOrder(order: CommercialDoc) {
    const reason = window.prompt("Lý do hủy đơn:")?.trim();
    if (!reason) return;
    try {
      await cancelOrder(id, order._id, reason);
      notifyToast("Đã hủy đơn.");
      invalidateCache(`lead:${id}`); invalidateCache("leads"); invalidateCachePrefix("reports:");
      await load();
    } catch { setError("Không hủy được đơn hàng."); }
  }
  async function editLeadOrder(order: CommercialDoc) {
    const amount = window.prompt("Giá trị đơn hàng:", String(order.total));
    if (amount === null) return;
    const total = Number(amount);
    if (!Number.isFinite(total) || total <= 0) { setError("Đơn giá phải lớn hơn 0"); return; }
    try {
      await updateOrder(id, order._id, { currency: order.currency, lines: order.lines.map((line, index) => ({ ...line, unitPrice: index === 0 ? total : line.unitPrice })) });
      notifyToast("Đã sửa đơn.");
      invalidateCache(`lead:${id}`); invalidateCache("leads"); invalidateCachePrefix("reports:");
      await load();
    } catch { setError("Không sửa được đơn hàng."); }
  }
  const currentHolder = lead.ownerId ?? lead.holdBy;
  const heldByOther = Boolean(currentHolder && currentHolder !== session?.id);
  const readonly = !canSell;
  const outboundDisabledReason = disabledContactReason({ doNotContact: lead.doNotContact, canSell: !readonly, heldByOther, holderLabel: lead.ownerLabel || lead.holdByLabel });
  const firstContactLocked = Boolean(!admin && lead.status === "new" && entryDirection === "outbound" && limits && limits.used >= limits.limit);
  const hasRecordPermission = entryDirection === "inbound" ? inboundAvailable : canSendOutbound;
  const anyDirectionAllowed = inboundAvailable || canSendOutbound;
  const canLog = hasRecordPermission && !firstContactLocked;
  return (
    <AppShell title="" heading={<div className="detail-page-header"><Link href={leadsListUrl} scroll={false} className="outline-button back-button" aria-label="Quay lại khách hàng">← Quay lại</Link><span className="detail-page-header__name">{lead.businessName}</span></div>}>
      <div className="page-body detail-page">
        {error && <p className="notice">{error}</p>}
        {(lead.hiddenAsDuplicate || lead.suspectedDuplicate) && <section className="screen-card duplicate-label"><strong>{lead.suspectedDuplicate ? 'Nghi trùng' : 'Bản trùng'}</strong><p>{lead.suspectedDuplicate ? `Tiêu chí: ${(lead.suspectedDuplicateCriteria ?? ['name', 'city']).join(', ')}` : `Khách chính: ${lead.duplicateMatches?.find((item) => item.id === lead.duplicateOf)?.businessName ?? lead.duplicateOf}`}</p>{lead.duplicateOf && <Link className="link" href={`/leads/${lead.duplicateOf}`}>Mở khách chính</Link>}{admin && <button className="outline-button" type="button" onClick={() => void clearDuplicateLabel(lead._id).then((updated) => { setLead(updated); notifyToast("Đã bỏ nhãn trùng."); invalidateCache('leads'); invalidateCache('outreach'); invalidateCache('overview'); }).catch(() => setError('Không bỏ được nhãn trùng.'))}>Bỏ nhãn trùng</button>}</section>}
        <section className="screen-card detail-header">
          <div>
            <p className="page-eyebrow">HỒ SƠ KHÁCH HÀNG</p>
            <h1>{lead.businessName} {admin && lead.suspectedDuplicate && <span className="badge badge--muted">Nghi trùng</span>}</h1>
            <p className="muted">
              {categoryLabel(lead.type || lead.customerType) || "Chưa phân loại"} ·{" "}
              {[lead.city, countryName(lead.country)].filter(Boolean).join(", ") ||
                "Chưa có địa chỉ"}
            </p>
            <div className="action-row">
              <StatusBadge lead={lead} />
              {lead.doNotContact && (
                <span className="dnc-badge" title={lead.doNotContactReason}>
                  Không liên hệ
                </span>
              )}
              <Score lead={lead} />
              {lead.awaitingQuoteReply && <span className="status-pill status-quoted">Đã gửi báo giá, chờ khách</span>}
              {lead.recommendedChannel && <small className="muted">Kênh nên dùng: {lead.recommendedChannel === "instagram" ? "Instagram" : lead.recommendedChannel === "whatsapp" ? "WhatsApp" : lead.recommendedChannel === "phone" ? "Điện thoại" : lead.recommendedChannel === "email" ? "Email" : "Website"}</small>}
              {canSell && <Link className="outline-button" href={`/bao-gia?lead=${encodeURIComponent(lead._id)}`}>Tạo báo giá</Link>}
            </div>
            <div className="detail-mobile-contact-links">
              {(lead.instagramUrl || lead.instagramHandle) && <a className="outline-button" href={lead.instagramUrl || `https://www.instagram.com/${String(lead.instagramHandle).replace(/^@/, "")}/`} target="_blank" rel="noreferrer">Mở Instagram</a>}
              {(lead.whatsapp || lead.phoneE164 || lead.phone) && <a className="outline-button" href={`https://wa.me/${String(lead.phoneE164 || lead.whatsapp || lead.phone).replace(/[^\d]/g, "")}`} target="_blank" rel="noreferrer">Mở WhatsApp</a>}
              {admin && <details className="detail-mobile-menu"><summary aria-label="Tuỳ chọn khách">⋯</summary><div><button className="outline-button" type="button" onClick={() => { setContactDraft({ phone: lead.phone ?? "", whatsapp: lead.whatsapp ?? "", instagramUrl: lead.instagramUrl ?? lead.instagramHandle ?? "", email: lead.email ?? "", website: lead.website ?? "", facebook: lead.facebook ?? "", address: lead.address ?? "", street: lead.street ?? "" }); setContactEditorOpen(true); }}>Chỉnh sửa</button></div></details>}
            </div>
            {lead.lastUpdatedBy && <p className="lead-last-updated">Cập nhật lần cuối bởi {lead.lastUpdatedBy.actorLabel || conversationActorLabel(lead.lastUpdatedBy.actorType)} · {dateText(lead.lastUpdatedBy.at)}</p>}
          </div>
          {lead.holdBy ? (
            <span className="hold-pill">
              Đang giữ · {lead.holdByLabel} · còn {hoursText(lead.holdUntil)}
            </span>
          ) : (
            canSell && (lead.canClaim || lead.inQueue) &&
            lead.status === "new" &&
            !lead.doNotContact && (
              <button className="primary-button" disabled={session?.role !== "admin" && Boolean(limits && limits.used >= limits.limit)} title={session?.role !== "admin" && limits && limits.used >= limits.limit ? kpiCounterText(limits.used, limits.limit) : undefined} onClick={() => void claim()}>
                Nhận khách
              </button>
            )
          )}
          {inboundAvailable && <button className="outline-button" type="button" onClick={() => { setEntryDirection("inbound"); document.getElementById("lead-conversation-entry")?.scrollIntoView({ behavior: "smooth", block: "center" }); }}>Khách nhắn đến</button>}
          <div className="action-row lead-message-actions">
            <select aria-label="Chọn mẫu tin" value={selectedTemplateId} onChange={(event) => setSelectedTemplateId(event.target.value)}>
              <option value="">Chọn mẫu tin</option>
              {templates.map((template) => <option key={template._id} value={template._id}>{template.name}</option>)}
            </select>
            <button className="outline-button" type="button" disabled={!canSendOutbound || !selectedTemplateId} title={!canSendOutbound ? outboundDisabledReason : !selectedTemplateId ? "Chọn mẫu tin trước" : undefined} onClick={() => void copyTemplate()}>Sao chép mẫu tin</button>
            <button className="outline-button" type="button" disabled={!canSendOutbound || !selectedTemplateId || firstContactLocked} title={!canSendOutbound ? outboundDisabledReason : firstContactLocked ? kpiCounterText(limits?.used ?? 0, limits?.limit ?? 20) : !selectedTemplateId ? "Chọn mẫu tin trước" : undefined} onClick={() => void markDirectMessage()}>Đánh dấu đã DM</button>
          </div>
        </section>
        <nav className="lead-detail-tabs" aria-label="Chi tiết khách">
          {([['overview', 'Tổng quan'], ['exchange', `Trao đổi (${messages.length})`], ['quotes', `Báo giá (${quotes.length})`], ['orders', 'Đơn hàng'], ['notes', 'Ghi chú']] as const).map(([key, label]) => <button key={key} type="button" className={mobileDetailTab === key ? "is-active" : ""} aria-current={mobileDetailTab === key ? "page" : undefined} onClick={() => setMobileDetailTab(key)}>{label}</button>)}
        </nav>
        <div className="screen-grid cols-2 lead-detail-sections" data-mobile-tab={mobileDetailTab}>
          <section className="screen-card" data-detail-tab="overview">
            <div className="contact-section-heading">
              <h2>Liên hệ</h2>
              {admin && !contactEditorOpen && <button className="outline-button" type="button" onClick={() => { setContactDraft({ phone: lead.phone ?? "", whatsapp: lead.whatsapp ?? "", instagramUrl: lead.instagramUrl ?? lead.instagramHandle ?? "", email: lead.email ?? "", website: lead.website ?? "", facebook: lead.facebook ?? "", address: lead.address ?? "", street: lead.street ?? "" }); setContactEditorOpen(true); }}>Chỉnh sửa</button>}
            </div>
            {contactEditorOpen && admin && <form className="lead-contact-edit" onSubmit={(event) => void saveContactDetails(event)}>
              {([["phone", "Số điện thoại"], ["whatsapp", "WhatsApp"], ["instagramUrl", "Instagram"], ["email", "Email"], ["website", "Website"], ["facebook", "Facebook"], ["address", "Địa chỉ"], ["street", "Đường"]] as const).map(([key, label]) => <label key={key}><span>{label}</span><input value={contactDraft[key]} onChange={(event) => setContactDraft((draft) => ({ ...draft, [key]: event.target.value }))} /></label>)}
              <div className="contact-edit-actions"><button className="primary-button" type="submit" disabled={contactSaving}>{contactSaving ? "Đang lưu…" : "Lưu thay đổi"}</button><button className="outline-button" type="button" disabled={contactSaving} onClick={() => setContactEditorOpen(false)}>Hủy</button></div>
            </form>}
            <Contact
              label="Instagram"
              value={lead.instagramUrl || lead.instagramHandle}
              linkKind="instagram"
            />
            <Contact
              label="WhatsApp / Điện thoại"
              value={lead.whatsapp || lead.phone}
              international={lead.phoneE164 || lead.whatsappE164}
              phoneNeedsReview={lead.phoneNeedsReview}
            />
            <Contact label="Email" value={lead.email} />
            <Contact label="Website" value={lead.website} linkKind="website" />
            <Contact label="Facebook" value={lead.facebook} />
            <Contact label="Địa chỉ" value={lead.address || lead.street} />
            <Contact label="Quốc gia" value={lead.countryInfo?.name || countryName(lead.countryCode || lead.country)} />
            {(lead.rating != null || lead.reviewsCount != null || lead.reviewCount != null) && <Contact label="Đánh giá Google Maps" value={`${lead.rating ?? '—'}${(lead.reviewsCount ?? lead.reviewCount) != null ? ` · ${lead.reviewsCount ?? lead.reviewCount} đánh giá` : ''}`} />}
            {lead.secondaryContacts?.map((c, i) => (
              <Contact
                key={`${c.kind}-${i}`}
                label={`Liên hệ phụ · ${c.kind}`}
                value={c.value}
              />
            ))}
          </section>
          <section className="screen-card" data-detail-tab="overview">
            <h2>Trạng thái và quyền liên hệ</h2>
            <label className="subtle">Cập nhật trạng thái</label>
            <div className="action-row">
              {STATUSES.filter(
                (s) => s !== "new" || ["lost", "skipped"].includes(lead.status),
              ).map((s) => (
                <button
                  key={s}
                  className="outline-button"
                  disabled={!canSell || (!admin && !SALES_TRANSITIONS[lead.status]?.includes(s)) || s === lead.status || (s === "new" && ["lost", "skipped"].includes(lead.status) && !admin)}
                  title={!admin && !SALES_TRANSITIONS[lead.status]?.includes(s) ? "Trạng thái này chưa thể chọn ở bước hiện tại." : undefined}
                  onClick={() => void changeStatus(s)}
                >
                  {s === "new" ? "Mở lại về Mới" : statusLabel(s)}
                </button>
              ))}
            </div>
            {lead.status === "skipped" && <p className="disabled-reason">Lý do Bỏ qua: {lead.skipReason}{lead.skipReasonNote ? ` · ${lead.skipReasonNote}` : ""} · {lead.skippedByLabel || lead.skippedBy || "Không rõ"} · {lead.skippedAt ? dateText(lead.skippedAt) : "—"}</p>}
            {!admin && lead.status === "lost" && (
              <small className="disabled-reason">
                Chỉ Admin được mở lại khách Không thành.
              </small>
            )}
            <div className="reason-form">
              <select
                value={dncReason}
                onChange={(e) => setDncReason(e.target.value)}
                aria-label="Lý do Không liên hệ"
              ><option value="">Chọn lý do Không liên hệ</option>{["Khách yêu cầu không liên hệ", "Thông tin không phù hợp", "Khác"].map((item) => <option key={item} value={item}>{item}</option>)}</select>
              {dncReason === "Khác" && <input aria-label="Ghi chú lý do khác" value={dncNote} onChange={(event) => setDncNote(event.target.value)} placeholder="Ghi chú lý do" />}
              <button
                className="outline-button"
                disabled={
                  lead.doNotContact ? !admin : !canSell || !dncReason.trim() || (dncReason === "Khác" && !dncNote.trim())
                }
                onClick={() => void toggleDnc()}
              >
                {lead.doNotContact ? "Gỡ cờ (Admin)" : "Đánh dấu Không liên hệ"}
              </button>
            </div>
            {admin && lead.holdBy && (
              <button
                className="outline-button"
                onClick={() => void releaseLeadHold(id).then(() => { notifyToast("Đã bỏ giữ khách."); return load(); }).catch(() => setError("Không thể bỏ giữ khách."))}
              >
                Thả giữ khách
              </button>
            )}
          </section>
          <section className="screen-card" data-detail-tab="exchange">
            <h2>Nhật ký trao đổi</h2>
            {messages.map((m) => (
              <div className="history-row" key={m._id}>
                <span className="channel-chip">
                  {m.channel === "instagram"
                    ? "IG"
                    : m.channel === "whatsapp"
                      ? "WA"
                      : "Khác"}
                </span>
                <div>
                  <div className="history-row-title">
                  <strong>
                    {m.direction === "inbound" || m.direction === "reply"
                      ? "Khách đã trả lời"
                      : "Đã liên hệ"}
                  </strong>
                  {(m.direction === "outbound" || m.direction === "sent") && (
                    <span className="reply-state-pill">
                      {messages.some(
                        (reply) =>
                          (reply.direction === "inbound" ||
                            reply.direction === "reply") &&
                          new Date(reply.occurredAt) > new Date(m.occurredAt),
                      )
                        ? "Khách đã trả lời"
                        : "Chưa trả lời"}
                    </span>
                  )}
                  </div>
                  <p>{m.body || m.summary || "—"}</p>
                  <small>
                    {dateText(m.occurredAt)} · {conversationActorLabel(m.actorType, m.actorLabel)}
                    {m.loggedAt && Math.abs(new Date(m.loggedAt).getTime() - new Date(m.occurredAt).getTime()) > 60_000 && <> · ghi lúc {dateText(m.loggedAt)}</>}
                  </small>
                </div>
              </div>
            ))}
            {messages.length === 0 && (
              <p className="subtle">Chưa có trao đổi được ghi lại.</p>
            )}
            <div className="exchange-form" id="lead-conversation-entry">
              <div className="action-row">
                <select
                  value={entryDirection}
                  disabled={!anyDirectionAllowed}
                  onChange={(e) =>
                    setEntryDirection(e.target.value as "outbound" | "inbound")
                  }
                  aria-label="Chiều trao đổi"
                >
                  <option value="inbound">Khách đã nhắn</option>
                  <option value="outbound" disabled={lead.status === "lost"}>Đã nhắn khách</option>
                </select>
                <select
                  value={entryChannel}
                  disabled={!canLog}
                  onChange={(e) => {
                    entryChannelManuallyChanged.current = true;
                    setEntryChannel(e.target.value as "instagram" | "whatsapp" | "other");
                  }}
                  aria-label="Kênh trao đổi"
                >
                  <option value="instagram">Instagram</option>
                  <option value="whatsapp">WhatsApp</option>
                  <option value="other">Khác</option>
                </select>
                {lead.status === "lost" && <small className="disabled-reason">Khách đã Không thành, chỉ ghi được tin khách nhắn hoặc ghi chú.</small>}
              </div>
              <textarea
                value={entryText}
                disabled={!canLog}
                onChange={(e) => setEntryText(e.target.value)}
                placeholder="Ghi nội dung trao đổi đã diễn ra"
              />
              {entryText.match(/\[[^\]]+\]/) && <small className="disabled-reason">Nội dung còn chỗ giữ trong ngoặc vuông; hãy thay bằng thông tin khách trước khi gửi.</small>}
              <label className="field-label" htmlFor="message-occurred-at">Thời điểm thực tế</label>
              <div className="lead-datetime-control"><SharedDatePicker label="Ngày thực tế" value={entryOccurredAt.slice(0, 10)} onChange={(day) => setEntryOccurredAt(`${day}${entryOccurredAt.slice(10) || "T12:00"}`)} /><label className="field-label" htmlFor="message-occurred-time">Giờ<input id="message-occurred-time" type="time" value={entryOccurredAt.slice(11, 16)} disabled={!canLog} onChange={(e) => setEntryOccurredAt(`${entryOccurredAt.slice(0, 10)}T${e.target.value}`)} /></label></div>
              <button
                className="outline-button"
                disabled={!canLog || !entryText.trim()}
                onClick={() => void logExchange()}
              >
                Ghi nhật ký trao đổi
              </button>
              {!canLog && (
                <small className="disabled-reason">
                  {lead.doNotContact
                    ? "Khách đã được đánh dấu Không liên hệ."
                    : firstContactLocked
                      ? kpiCounterText(limits?.used ?? 0, limits?.limit ?? 20)
                    : !canSell
                      ? "Vai trò Chỉ xem không thể ghi thay đổi."
                      : "Nhận khách trước khi ghi nhật ký trao đổi."}
                </small>
              )}
            </div>
          </section>
          <section className="screen-card" data-detail-tab="exchange">
            <h2>Lịch sử điểm</h2>
            {scoreHistory.length === 0 && <p className="subtle">Chưa có lịch sử điểm</p>}
            {scoreHistory.map((event, index) => <p className="history-line" key={`${event.at}-${index}`}>{event.oldScore} → {event.newScore} · {conversationActorLabel(event.actorType, event.actorLabel)} · {dateText(event.at)}</p>)}
          </section>
          <section className="screen-card" data-detail-tab="quotes">
            <h2>Báo giá</h2>
            {quotes.map((quote) => <div className="history-row" key={quote._id}>
              <div><strong>{quote.quoteNumber ?? quote.lines.map((line) => line.product).join(", ") ?? "Báo giá"}</strong> · {formatMoney(quote.total, quote.currency)} · {dateText(quote.createdAt)} · Hạn {dateText(quote.validUntil)} · {quote.orderCreated ? "Đã tạo đơn" : "Chưa tạo đơn"}{quote.sentAt && <small className="history-line"> · Đã gửi {dateText(quote.sentAt)}</small>}</div>
              {quote.customerText && <details><summary>Xem nội dung báo giá</summary><pre className="quote-copy-preview">{quote.customerText}</pre></details>}
              {!quote.sentAt && canSell && <details open><summary>Thêm nội dung tin báo giá (không bắt buộc)</summary><textarea aria-label={`Nội dung gửi ${quote.quoteNumber}`} value={quoteMessageBody} onChange={(event) => setQuoteMessageBody(event.target.value)} placeholder="Nhập lời nhắn gửi kèm báo giá" maxLength={4000} />{quoteMessageBody.match(/\[[^\]]+\]/) && <small className="disabled-reason">Nội dung còn chỗ giữ trong ngoặc vuông; hãy thay bằng thông tin khách.</small>}</details>}
              <div className="action-row">
                <button className="outline-button" type="button" onClick={() => void navigator.clipboard.writeText(quote.customerText ?? "").then(() => notifyToast("Đã sao chép nội dung báo giá.")).catch(() => setError("Không thể sao chép nội dung báo giá."))} disabled={!quote.customerText}>Sao chép nội dung báo giá</button>
                {canSell && <button className="outline-button" type="button" disabled={Boolean(quote.orderCreated)} onClick={() => void createOrderFromQuote(quote._id).then(() => { notifyToast("Đã tạo đơn từ báo giá."); invalidateCache(`lead:${id}`); return load(); }).catch((cause) => setError(messageErrorText(cause)))}>Tạo đơn từ báo giá</button>}
                {canSell && <button className="outline-button" type="button" disabled={Boolean(quote.sentAt || quote.orderCreated)} onClick={() => void markQuoteSent(id, quote._id, { body: quoteMessageBody.trim() || undefined }).then(() => { setQuoteMessageBody(""); notifyToast(`Đã ghi nhận gửi ${quote.quoteNumber}.`); invalidateCache(`lead:${id}`); invalidateCache("leads"); return load(); }).catch((cause) => setError(messageErrorText(cause)))}>Đánh dấu đã gửi</button>}
              </div>
            </div>)}
            {quotes.length === 0 && <p className="subtle">Chưa có báo giá.</p>}
          </section>
          <section className="screen-card" data-detail-tab="orders">
            <h2>Đơn hàng</h2>
            {orders.map((order) => <div className="history-row" key={order._id}><span style={order.cancelled ? { textDecoration: "line-through", opacity: 0.65 } : undefined}>{order.lines.map((line) => `${line.product} · ${line.quantity} ${line.unit ?? ""} × ${formatMoney(line.unitPrice, order.currency)} = ${formatMoney(line.lineTotal ?? line.quantity * line.unitPrice, order.currency)}`).join("; ")} · {order.discount ? `Giảm giá ${formatMoney(order.discount, order.currency)} · ` : ""}{formatMoney(order.total, order.currency)} · {dateText(order.createdAt)}</span>{order.cancelled ? <> · <strong>Đã hủy</strong>{order.cancelReason ? `: ${order.cancelReason}` : ""}</> : admin && <><button className="outline-button" type="button" onClick={() => void editLeadOrder(order)}>Sửa đơn</button> <button className="outline-button" type="button" onClick={() => void cancelLeadOrder(order)}>Hủy đơn</button></>}</div>)}
            {orders.length === 0 && <p className="subtle">Chưa ghi nhận đơn hàng.</p>}
            {canSell && <div className="reason-form">
              <input value={orderProduct} onChange={(event) => setOrderProduct(event.target.value)} placeholder="Sản phẩm / đơn hàng" aria-label="Sản phẩm trong đơn" />
              <input type="number" min="0.01" step="0.01" value={orderTotal} onChange={(event) => setOrderTotal(event.target.value)} placeholder="Giá trị đơn" aria-label="Giá trị đơn hàng" />
              <select value={orderCurrency} onChange={(event) => setOrderCurrency(event.target.value)} aria-label="Đơn vị tiền tệ"><option>USD</option><option>EUR</option><option>GBP</option><option>CAD</option><option>VND</option></select>
              <button className="outline-button" disabled={!orderProduct.trim() || !orderTotal || Number(orderTotal) <= 0} onClick={() => void saveOrder()}>Ghi nhận đơn</button>
            </div>}
          </section>
          <section className="screen-card" data-detail-tab="exchange">
            <h2>Thay đổi trạng thái</h2>
            {history.length === 0 && <p className="subtle">Chưa có thay đổi trạng thái</p>}
            {history.map((event, i) => (
              <p className="history-line" key={`${event.at}-${i}`}>
                {statusLabel(event.from || "new")} →{" "}
                <b>{statusLabel(event.to)}</b> · {dateText(event.at)} ·{" "}
                {event.actorLabel || "—"}
                {event.lostReason ? ` · ${event.lostReason}` : ""}{event.skipReason ? ` · ${event.skipReason}${event.skipReasonNote ? `: ${event.skipReasonNote}` : ""}` : ""}
              </p>
            ))}
          </section>
          {lead.duplicateMatches?.length ? (
            <section className="screen-card">
              <h2>Khách trùng</h2>
              {lead.duplicateMatches?.map((m) => (
                <p key={m.id}>
                  <Link href={`/leads/${m.id}`} className="link">
                    {m.businessName}
                  </Link>{" "}
                  · {m.matchedOn.join(", ")}
                </p>
              ))}
            </section>
          ) : null}
        <section className="screen-card lead-note-card lead-note-card-mobile" data-detail-tab="notes">
          <form onSubmit={(event) => void saveLeadNote(event)}>
            <label htmlFor="lead-note"><h2>Ghi chú</h2></label>
            <textarea id="lead-note" value={noteDraft} maxLength={5000} rows={5} disabled={readonly || noteSaving} onChange={(event) => { setNoteDraft(event.target.value); setNoteSaveState(""); }} />
            <div className="lead-note-actions">
              <span className="muted" aria-live="polite">{noteDraft.length}/5000 ký tự{noteSaveState === "saved" ? " · Đã lưu" : ""}{noteSaveState === "error" ? " · Không lưu được ghi chú. Vui lòng thử lại." : ""}</span>
              {!readonly && <button className="primary-button" type="submit" disabled={noteSaving || noteDraft.trim() === (lead.note ?? "")}>{noteSaving ? "Đang lưu…" : "Lưu"}</button>}
            </div>
          </form>
        </section>
        </div>
        <section className="screen-card lead-note-card lead-note-card-desktop">
          <form onSubmit={(event) => void saveLeadNote(event)}>
            <label htmlFor="lead-note-desktop"><h2>Ghi chú</h2></label>
            <textarea id="lead-note-desktop" value={noteDraft} maxLength={5000} rows={5} disabled={readonly || noteSaving} onChange={(event) => { setNoteDraft(event.target.value); setNoteSaveState(""); }} />
            <div className="lead-note-actions">
              <span className="muted" aria-live="polite">{noteDraft.length}/5000 ký tự{noteSaveState === "saved" ? " · Đã lưu" : ""}{noteSaveState === "error" ? " · Không lưu được ghi chú. Vui lòng thử lại." : ""}</span>
              {!readonly && <button className="primary-button" type="submit" disabled={noteSaving || noteDraft.trim() === (lead.note ?? "")}>{noteSaving ? "Đang lưu…" : "Lưu"}</button>}
            </div>
          </form>
        </section>
      </div>
      {canSell && <div className="lead-mobile-actions" aria-label="Thao tác khách hàng">{(lead.canClaim || lead.inQueue) && !lead.ownerId && !lead.holdBy ? <button className="lead-mobile-actions__claim" type="button" onClick={() => void claim()}>Nhận khách</button> : <><button type="button" onClick={() => { setEntryDirection(canSendOutbound ? "outbound" : "inbound"); setMobileComposerOpen(true); }}>Ghi tin</button><Link href={`/bao-gia?leadId=${encodeURIComponent(lead._id)}`}>Tạo báo giá</Link><button type="button" disabled={!canSkipLead} aria-disabled={!canSkipLead} onClick={() => { if (canSkipLead) setSkippedDialogOpen(true); }}>Bỏ qua</button><button className="lead-mobile-actions__primary" type="button" onClick={() => setMobileStatusOpen(true)}>Đổi trạng thái</button></>}</div>}
      {mobileComposerOpen && <div className="lost-dialog-backdrop mobile-composer-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setMobileComposerOpen(false); }}><form className="lost-dialog lead-compose-sheet" role="dialog" aria-modal="true" aria-labelledby="lead-compose-title" onSubmit={(event) => { event.preventDefault(); void logExchange().then((saved) => { if (saved) setMobileComposerOpen(false); }); }}><header><h2 id="lead-compose-title">Ghi tin</h2><button type="button" aria-label="Đóng" className="sheet-close" onClick={() => setMobileComposerOpen(false)}>×</button></header><div className="lead-compose-directions"><button type="button" className={entryDirection === "outbound" ? "is-active" : ""} disabled={!canSendOutbound} onClick={() => setEntryDirection("outbound")}>Mình đã gửi</button><button type="button" className={entryDirection === "inbound" ? "is-active" : ""} disabled={!inboundAvailable} onClick={() => setEntryDirection("inbound")}>Khách nhắn</button></div><label className="field-label">Kênh<select value={entryChannel} disabled={!canLog} onChange={(event) => setEntryChannel(event.target.value as "instagram" | "whatsapp" | "other")}><option value="instagram">Instagram</option><option value="whatsapp">WhatsApp</option><option value="other">Khác</option></select></label><label className="field-label">Nội dung<textarea value={entryText} disabled={!canLog} onChange={(event) => setEntryText(event.target.value)} placeholder="Ghi nội dung trao đổi đã diễn ra" /></label><div className="lead-datetime-control"><SharedDatePicker label="Ngày thực tế" value={entryOccurredAt.slice(0, 10)} onChange={(day) => setEntryOccurredAt(`${day}${entryOccurredAt.slice(10) || "T12:00"}`)} /><label className="field-label" htmlFor="mobile-message-occurred-time">Giờ<input id="mobile-message-occurred-time" type="time" value={entryOccurredAt.slice(11, 16)} disabled={!canLog} onChange={(event) => setEntryOccurredAt(`${entryOccurredAt.slice(0, 10)}T${event.target.value}`)} /></label></div><small className="muted">Để trống = bây giờ</small><footer><button className="outline-button" type="button" onClick={() => setMobileComposerOpen(false)}>Hủy</button><button className="primary-button" type="submit" disabled={!canLog || !entryText.trim()}>Ghi nhật ký</button></footer></form></div>}
      {mobileStatusOpen && <div className="lost-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) { setMobileStatusOpen(false); setMobileStatusTarget(null); } }}><section className="lost-dialog lead-status-sheet" role="dialog" aria-modal="true" aria-labelledby="mobile-lead-status-title"><header className="lead-status-sheet__header"><h2 id="mobile-lead-status-title">{mobileStatusTarget ? "Xác nhận đổi trạng thái" : "Đổi trạng thái"}</h2><button type="button" aria-label="Đóng" onClick={() => { setMobileStatusOpen(false); setMobileStatusTarget(null); }}>×</button></header>{mobileStatusTarget ? <><p>Chuyển khách sang trạng thái “{statusLabel(mobileStatusTarget)}”?</p><div className="lost-dialog__actions"><button className="outline-button" type="button" onClick={() => setMobileStatusTarget(null)}>Quay lại</button><button className="primary-button" type="button" onClick={() => { const next = mobileStatusTarget; setMobileStatusOpen(false); setMobileStatusTarget(null); void changeStatus(next); }}>Xác nhận</button></div></> : <>{STATUSES.filter((status) => status !== "new" || ["lost", "skipped"].includes(lead.status)).map((status) => { const disabled = !canSell || (!admin && !SALES_TRANSITIONS[lead.status]?.includes(status)) || status === lead.status || (status === "new" && !admin); return <div className="lead-status-sheet__item" key={status}><button className="lead-status-sheet__option" type="button" disabled={disabled} onClick={() => setMobileStatusTarget(status)}>{statusLabel(status)}{status === lead.status && <small> (hiện tại)</small>}</button>{status === "skipped" && !admin && !canSkipLead && <small className="lead-status-sheet__reason">Chỉ Bỏ qua khách ở trạng thái Mới.</small>}</div>; })}<button className="lost-dialog__cancel" type="button" onClick={() => { setMobileStatusOpen(false); setMobileStatusTarget(null); }}>Hủy</button></>}</section></div>}
      {lostDialogOpen && <LostReasonDialog noOutbound={!messages.some((message) => ['outbound', 'sent'].includes(message.direction))} onClose={() => setLostDialogOpen(false)} onConfirm={saveLost} />}
      {skippedDialogOpen && <SkippedReasonDialog onClose={() => setSkippedDialogOpen(false)} onConfirm={saveSkipped} />}
    </AppShell>
  );
}
function Contact({ label, value, international, phoneNeedsReview, linkKind }: { label: string; value?: string; international?: string; phoneNeedsReview?: boolean; linkKind?: "website" | "instagram" }) {
  const isLink = Boolean(value && linkKind);
  let href = value || "";
  let display = value || "Chưa có";
  if (value && linkKind) {
    if (linkKind === "website") {
      href = /^[a-z][a-z\d+.-]*:\/\//i.test(value) ? value : `https://${value}`;
      display = websiteDomain(value);
    } else {
      href = /^https?:\/\//i.test(value) ? value : `https://www.instagram.com/${value.replace(/^@/, "")}/`;
      try {
        const url = new URL(href);
        display = `${url.hostname.replace(/^www\./i, "")}${url.pathname.replace(/\/$/, "")}`;
        if (display.length > 36) display = `${display.slice(0, 33)}…`;
      } catch { display = value; }
    }
  }
  return (
    <div className="contact-line">
      <span>{label}</span>
      <strong>{isLink ? <a href={href} target="_blank" rel="noopener noreferrer" title={value}>{display}</a> : display}{international && <small className="muted" style={{ display: 'block' }}>WhatsApp: {international}</small>}{phoneNeedsReview && <span className="badge badge--interested" style={{ marginLeft: 6 }}>SĐT cần kiểm tra</span>}</strong>
    </div>
  );
}

export function SystemOutreach() {
  const session = useSession();
  const outreachCache = readCache<{ leads: Lead[]; templates: MessageTemplate[]; limits?: { used: number; limit: number }; counts: { statuses: Record<string, number>; total: number; held: number; replied: number } }>("outreach")?.value;
  const [leads, setLeads] = useState<Lead[]>(outreachCache?.leads ?? []);
  const [templates, setTemplates] = useState<MessageTemplate[]>(outreachCache?.templates ?? []);
  const [limits, setLimits] = useState<{ used: number; limit: number } | undefined>(outreachCache?.limits);
  const [leadCounts, setLeadCounts] = useState(outreachCache?.counts ?? null);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(Boolean(outreachCache));
  const load = () =>
    cachedRequest("outreach", () => Promise.all([
      getAllLeads(),
      getMessageTemplates(),
      getFirstContactLimits(),
      import("../lib/api").then((a) => a.getLeadCounts()),
    ]).then(([l, t, k, counts]) => ({ leads: l.data, templates: t, limits: k.channels[0], counts })), {
      onValue: ({ leads: leadRows, templates: templateRows, limits: x, counts }) => {
        setLeads(leadRows);
        setTemplates(templateRows);
        setLoaded(true);
        setLeadCounts(counts);
        if (x) setLimits({ used: x.used, limit: x.limit });
      },
    })
      .catch(() => setError("Không tải được danh sách Tiếp cận."));
  useEffect(() => {
    void load();
  }, []);
  const newLeads = leads
    .filter((l) => l.status === "new" && !l.doNotContact && !l.hiddenAsDuplicate)
    .sort(compareNewQueue);
  const noReply = leads.filter(
    (l) => l.status === "replied" && !l.doNotContact,
  );
  const locked = session?.role !== "admin" && (!limits || limits.used >= limits.limit);
  const quotaLockText = limits ? kpiCounterText(limits.used, limits.limit) : "Đang tải hạn mức liên hệ.";
  async function mark(lead: Lead) {
    const t = templates.find((x) => x._id === selected[lead._id]);
    if (!t) {
      setError("Chọn mẫu tin trước khi đánh dấu đã DM.");
      return;
    }
    try {
      await logLeadMessage(lead._id, {
        direction: "outbound",
        channel: t.channel,
        text: t.body,
        templateId: t._id,
      });
      notifyToast("Đã đánh dấu đã DM.");
      invalidateCache("outreach"); invalidateCache("leads"); invalidateCache("overview"); invalidateCachePrefix("reports:"); invalidateCache(`lead:${lead._id}`);
      await load();
      setError("");
    } catch {
      setError(
        "Không ghi nhận được tin đã gửi. Kiểm tra quyền giữ khách và trạng thái Không liên hệ.",
      );
    }
  }
  return (
    <AppShell title="Tiếp cận">
      <div className="page-body list-page">
        <p className="outreach-quota-line">{limits ? remainingQuotaText(limits.used, limits.limit) : <SkeletonBlock />}</p>
        {error && <p className="notice">{error}</p>}
        <div className="screen-stats">
          <Stat
            label="Mới DM hôm nay / KPI"
            value={limits ? `${limits.used}/${limits.limit}` : <SkeletonBlock />}
          />
          <Stat
            label="Đã phản hồi"
            value={leadCounts ? leadCounts.replied : <SkeletonBlock />}
          />
          <Stat
            label="Quan tâm"
            value={leadCounts ? leadCounts.statuses.interested ?? 0 : <SkeletonBlock />}
          />
          <Stat
            label="Đang giữ"
            value={leadCounts ? leadCounts.held : <SkeletonBlock />}
          />
        </div>
        <TaskGroup
          title="Cần DM mới (KPI)"
          rows={newLeads}
          templates={templates}
          selected={selected}
          setSelected={setSelected}
          locked={locked}
          readOnly={session?.role === "viewer"}
          onMark={mark}
          onClaim={
            session?.role === "viewer"
              ? undefined
              : async (l) => {
                  try {
                    await claimLead(l._id);
                    notifyToast("Đã nhận khách.");
                    await load();
                  } catch {
                    setError("Không thể nhận khách này.");
                  }
                }
          }
          lockText={quotaLockText}
          currentUserId={session?.id}
          newLeadQueue
          loaded={loaded}
        />
        <TaskGroup
          title="Cần trả lời"
          rows={noReply}
          templates={templates}
          selected={selected}
          setSelected={setSelected}
          locked={false}
          readOnly={session?.role === "viewer"}
          onMark={mark}
          currentUserId={session?.id}
          loaded={loaded}
        />
      </div>
    </AppShell>
  );
}
function TaskGroup({
  title,
  rows,
  templates,
  selected,
  setSelected,
  locked,
  readOnly,
  onMark,
  onClaim,
  lockText,
  currentUserId,
  newLeadQueue = false,
  loaded = true,
}: {
  title: string;
  rows: Lead[];
  templates: MessageTemplate[];
  selected: Record<string, string>;
  setSelected: (
    fn: (v: Record<string, string>) => Record<string, string>,
  ) => void;
  locked: boolean;
  readOnly?: boolean;
  onMark: (l: Lead) => void;
  onClaim?: (l: Lead) => void;
  lockText?: string;
  currentUserId?: string;
  newLeadQueue?: boolean;
  loaded?: boolean;
}) {
  const pagination = useListPagination(rows);
  return (
    <section className="screen-card task-group">
      <h2>{title}</h2>
      {locked && lockText && <p className="disabled-reason">{lockText}</p>}
      {!loaded && <div className="task-skeleton"><div className="skeleton skeleton--line" /><div className="skeleton skeleton--line" /></div>}
      {loaded && rows.length === 0 && (
        <p className="subtle">Chưa có khách trong nhóm này.</p>
      )}
      <div className="list-scroll-region">
      {pagination.pageItems.map((lead) => {
        const ownedByAnother = Boolean((lead.ownerId && lead.ownerId !== currentUserId) || (lead.holdBy && lead.holdBy !== currentUserId));
        const actionsDisabled = readOnly || ownedByAnother;
        return (
        <div className="task-row" key={lead._id}>
          <div className="task-row-main">
            <Link href={`/leads/${lead._id}`} className="lead-name-link">
              {lead.businessName}
            </Link>
            <small>
              {lead.city || lead.country || "—"} · Điểm {scoreValue(lead)}{lead.rating != null ? ` · ${lead.rating}` : ''}{(lead.reviewsCount ?? lead.reviewCount) != null ? ` · ${lead.reviewsCount ?? lead.reviewCount} đánh giá` : ''}
            </small>
          </div>
          {newLeadQueue && lead.holdBy && lead.holdBy !== currentUserId && (
            <span className="hold-pill">Đang giữ · {lead.holdByLabel} · còn {hoursText(lead.holdUntil)}</span>
          )}
          {newLeadQueue && lead.canClaim && onClaim && (
            <button className="primary-button" disabled={locked || lead.doNotContact} title={locked ? lockText : undefined} onClick={() => onClaim(lead)}>
              Nhận khách
            </button>
          )}
          {(!newLeadQueue || Boolean(currentUserId && (lead.ownerId === currentUserId || lead.holdBy === currentUserId))) && <>
          <select
            disabled={actionsDisabled || lead.doNotContact}
            aria-label={`Mẫu tin cho ${lead.businessName}`}
            value={selected[lead._id] || ""}
            onChange={(e) =>
              setSelected((v) => ({ ...v, [lead._id]: e.target.value }))
            }
          >
            <option value="">Chọn mẫu tin</option>
            {templates.map((t) => (
              <option key={t._id} value={t._id}>
                {t.name} ·{" "}
                {t.channel === "instagram" ? "Instagram" : "WhatsApp"}
              </option>
            ))}
          </select>
          <button
            className="outline-button"
            disabled={actionsDisabled || lead.doNotContact || !selected[lead._id]}
            title={
              lead.doNotContact
                ? "Khách đã được đánh dấu Không liên hệ"
                : undefined
            }
            onClick={() => {
              const t = templates.find((x) => x._id === selected[lead._id]);
              if (t) void navigator.clipboard.writeText(t.body);
            }}
          >
            Sao chép
          </button>
          <button
            className="outline-button"
            disabled={
              actionsDisabled || !selected[lead._id] || locked || lead.doNotContact
            }
            title={
              lead.doNotContact
                ? "Khách đã được đánh dấu Không liên hệ"
                : locked
                  ? lockText
                  : undefined
            }
            onClick={() => onMark(lead)}
          >
            Đánh dấu đã DM
          </button>
          </>}
        </div>
        );
      })}
      </div>
      <Pagination page={pagination.currentPage} pageSize={pagination.pageSize} total={rows.length} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />
    </section>
  );
}

export function SystemCrawlHistory() {
  const [runs, setRuns] = useState<CrawlRecord[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [selected, setSelected] = useState<CrawlRecord | null>(null);
  const [dups, setDups] = useState<
    Array<{
      rawRecord: Record<string, unknown>;
      leadId?: string;
      leadName?: string;
      matchedOn: string[];
      sameBatch: boolean;
    }>
  >([]);
  const [error, setError] = useState("");
  const pagination = useListPagination(runs);
  const duplicatePagination = useListPagination(dups);
  useEffect(() => {
    void getCrawlRecords()
      .then((rows) => { setRuns(rows); setLoaded(true); })
      .catch(() => { setError("Không tải được lịch sử crawl."); setLoaded(true); });
  }, []);
  async function showDuplicates(run: CrawlRecord) {
    setSelected(run);
    try {
      setDups(await getCrawlDuplicates(run._id));
    } catch {
      setError("Không tải được danh sách khách trùng.");
    }
  }
  async function downloadRaw(run: CrawlRecord) {
    try {
      const raw = await getCrawlRaw(run._id);
      const blob = new Blob([JSON.stringify(raw, null, 2)], {
        type: "application/json",
      });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `crawl-${run._id}.json`;
      a.click();
      URL.revokeObjectURL(url);
      notifyToast("Đã tải dữ liệu gốc.");
    } catch {
      setError("Không tải được dữ liệu gốc.");
    }
  }
  const sums = runs.reduce(
    (a, r) => ({
      received: a.received + r.received,
      added: a.added + r.added,
      duplicates: a.duplicates + r.duplicates,
    }),
    { received: 0, added: 0, duplicates: 0 },
  );
  return (
    <AppShell title="Lịch sử crawl">
      <div className="page-body list-page">
        {error && <p className="notice">{error}</p>}
        <div className="screen-stats">
          <Stat label="Số lần chạy" value={loaded ? runs.length : <SkeletonBlock />} />
          <Stat label="Đã nhận" value={loaded ? sums.received : <SkeletonBlock />} />
          <Stat label="Thêm mới" value={loaded ? sums.added : <SkeletonBlock />} />
          <Stat label="Trùng bỏ qua" value={loaded ? sums.duplicates : <SkeletonBlock />} />
        </div>
        <div className="table-wrap list-scroll-region">
          <table className="data-table">
            <thead>
              <tr>
                <th>Thời gian</th>
                <th>Nguồn / tiêu chí</th>
                <th>Đã nhận</th>
                <th>Thêm mới</th>
                <th>Trùng</th>
                <th>Lỗi</th>
                <th>Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {!loaded && Array.from({ length: 5 }, (_, index) => <tr key={`crawl-loading-${index}`} className="skeleton-row">{[7,15,8,8,8,8,12].map((width, cell) => <td key={cell}><span className="skeleton skeleton--line" style={{ width: `${width * 5}px` }} /></td>)}</tr>)}
              {pagination.pageItems.map((run) => (
                <tr key={run._id}>
                  <td>{dateText(run.createdAt)}</td>
                  <td>
                    {run.bot || JSON.stringify(run.criteria || {}) || "—"}
                  </td>
                  <td>{run.received}</td>
                  <td>{run.added}</td>
                  <td>{run.duplicates}</td>
                  <td>{run.errorCount}</td>
                  <td className="action-row">
                    <button
                      className="text-button"
                      onClick={() => void downloadRaw(run)}
                    >
                      Tải raw
                    </button>
                    <button
                      className="text-button"
                      onClick={() => void showDuplicates(run)}
                    >
                      Xem khách trùng
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {loaded && runs.length === 0 && (
            <p className="screen-card subtle">Chưa có lượt crawl.</p>
          )}
        </div>
        <Pagination page={pagination.currentPage} pageSize={pagination.pageSize} total={runs.length} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />
        {selected && (
          <div
            className="modal-backdrop"
            role="presentation"
            onClick={() => setSelected(null)}
          >
            <section
              className="screen-card modal-card"
              role="dialog"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="section-title">
                <h2>Khách trùng · {dateText(selected.createdAt)}</h2>
                <button
                  className="outline-button"
                  onClick={() => setSelected(null)}
                >
                  Đóng
                </button>
              </div>
              <div className="list-scroll-region modal-list-region">
              {duplicatePagination.pageItems.map((d, i) => (
                <div className="history-row" key={`${d.leadId}-${i}`}>
                  <div>
                    <strong>
                      {String(
                        d.rawRecord.businessName ||
                          d.rawRecord.name ||
                          "Bản ghi chưa có tên",
                      )}
                    </strong>
                    <p>
                      {d.leadId
                        ? `Khớp với khách ${d.leadName || d.leadId}`
                        : d.sameBatch
                          ? "Trùng trong cùng lượt"
                          : "Chưa liên kết khách"}
                    </p>
                    <small>
                      Tiêu chí khớp: {d.matchedOn.map((field) => ({ name: "Tên", phone: "Số điện thoại", instagram: "Instagram", placeId: "Mã địa điểm", domain: "Tên miền website" } as Record<string, string>)[field] ?? field).join(", ") || "—"}
                    </small>
                  </div>
                </div>
              ))}
              {dups.length === 0 && (
                <p className="subtle">Không có bản ghi trùng.</p>
              )}
              </div>
              <Pagination page={duplicatePagination.currentPage} pageSize={duplicatePagination.pageSize} total={dups.length} onPageChange={duplicatePagination.setPage} onPageSizeChange={duplicatePagination.setPageSize} />
            </section>
          </div>
        )}
      </div>
    </AppShell>
  );
}

export function SystemAssets() {
  const session = useSession();
  const [assets, setAssets] = useState<StoredAsset[]>([]);
  const [tab, setTab] = useState<"social" | "customer">("social");
  const [lightbox, setLightbox] = useState<StoredAsset | null>(null);
  const [repost, setRepost] = useState<Record<string, boolean>>({});
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(false);
  const canUpload = session?.role === "admin" || session?.role === "sales_lead";
  const load = () =>
    getAssets()
      .then((r) => {
        setAssets(r.assets);
        setRepost(Object.fromEntries(r.assets.map((asset) => [asset.filename, Boolean(asset.allowRepost)])));
        setLoaded(true);
      })
      .catch(() => { setError("Không tải được thư viện media."); setLoaded(true); });
  useEffect(() => {
    void load();
  }, []);
  async function mark(asset: StoredAsset) {
    try {
      await markAssetPosted(asset, true, { channel: "instagram" });
      notifyToast("Đã cập nhật trạng thái media.");
      await load();
    } catch {
      setError("Không thể ghi nhận đăng media này.");
    }
  }
  async function allowRepost(asset: StoredAsset, value: boolean) {
    try {
      await setAllowRepost(asset, value);
      notifyToast("Đã cập nhật quyền đăng lại.");
      setRepost((v) => ({ ...v, [asset.filename]: value }));
    } catch {
      setError("Không thể cập nhật quyền đăng lại cho media này.");
    }
  }
  const admin = session?.role === "admin";
  const visibleAssets = assets.filter((a) => tab === "social" ? !a.library || a.library === "social" : a.library === "gui_khach");
  const pagination = useListPagination(visibleAssets);
  return (
    <AppShell title="Khu lưu trữ">
      <div className="page-body list-page">
        <div className="gradient-banner storage">
          <h2>Thư viện media</h2>
          {canUpload && (
            <label className="primary-button upload-button">
              Tải media lên
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file)
                    void uploadAsset(file, tab === "social" ? "social" : "gui_khach")
                      .then(() => { notifyToast("Đã tải lên media."); return load(); })
                      .catch(() => setError("Không tải lên được media."));
                  e.currentTarget.value = "";
                }}
              />
            </label>
          )}
        </div>
        {error && <p className="notice">{error}</p>}
        <div className="tabs">
          <button
            className={tab === "social" ? "is-active" : ""}
            onClick={() => { setTab("social"); pagination.setPage(1); }}
          >
            Đăng mạng xã hội
          </button>
          <button
            className={tab === "customer" ? "is-active" : ""}
            onClick={() => { setTab("customer"); pagination.setPage(1); }}
          >
            Gửi khách
          </button>
        </div>
        <div className="media-square-grid archive-media-grid list-scroll-region">
          {!loaded && Array.from({ length: 6 }, (_, index) => <div key={`media-loading-${index}`} className="skeleton media-square" />)}
          {pagination.pageItems.map((a) => (
              <article className="media-card" key={a.filename}>
                <div className="media-square" onClick={() => setLightbox(a)}>
                  {a.kind === "image" ? (
                    <img src={a.url} alt={a.originalName} />
                  ) : (
                    <video src={a.url} />
                  )}
                </div>
                <strong title={a.originalName}>{a.originalName}</strong>
                {tab === "social" && a.posted && (
                  <>
                    <div className="archive-media-statuses" aria-label="Trạng thái đăng">
                      <span className="status-pill status-won">Đã đăng</span>
                      {a.allowRepost && <span className="status-pill status-won archive-media-count">{a.postCount ?? 0} lần</span>}
                    </div>
                    <p className="archive-media-meta">{displayActorLabel(a.postedByLabel)} · {dateText(a.postedAt)}</p>
                  </>
                )}
                {tab === "social" && (!a.posted || (a.allowRepost && !a.postedByUserIds?.includes(session?.id ?? ""))) && (session?.role === "sales_lead" || admin) ? (
                  <button
                    className="outline-button"
                    onClick={() => void mark(a)}
                  >
                    Đánh dấu đã đăng
                  </button>
                ) : null}
                {tab === "social" && admin && (
                  <label className="subtle">
                    <input
                      type="checkbox"
                      checked={Boolean(repost[a.filename])}
                      onChange={(e) => void allowRepost(a, e.target.checked)}
                    />{" "}
                    Cho phép đăng trùng
                  </label>
                )}
              </article>
            ))}
        </div>
        <Pagination page={pagination.currentPage} pageSize={pagination.pageSize} total={visibleAssets.length} onPageChange={pagination.setPage} onPageSizeChange={pagination.setPageSize} />
        {loaded && assets.filter((a) => tab === "social" ? !a.library || a.library === "social" : a.library === "gui_khach").length === 0 && (
          <section className="screen-card subtle">
            {tab === "social" ? "Thư viện chưa có media." : "Chưa có media trong thư viện Gửi khách."}
          </section>
        )}
        {lightbox && (
          <div className="lightbox" onClick={() => setLightbox(null)}>
            {lightbox.kind === "image" ? (
              <img src={lightbox.url} alt={lightbox.originalName} />
            ) : (
              <video src={lightbox.url} controls autoPlay />
            )}
          </div>
        )}
      </div>
    </AppShell>
  );
}

export function SystemReports() {
  const session = useSession();
  const [report, setReport] = useState<Report | null>(() => readCache<Report>("reports:")?.value ?? null);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [error, setError] = useState("");
  const [loaded, setLoaded] = useState(Boolean(readCache<Report>("reports:")));
  useEffect(() => {
    if (!canAccessNav(session?.role, "/reports")) return;
    void cachedRequest("reports:", () => getReport(), { onValue: (value) => { setReport(value); setLoaded(true); } })
      .catch(() => setError("Không tải được báo cáo."));
  }, [session?.role]);
  async function applyRange(rangeFrom = from, rangeTo = to) {
    if (!canAccessNav(session?.role, "/reports")) return;
    try {
      const key = `reports:${rangeFrom}:${rangeTo}`;
      await cachedRequest(key, () => getReport({ from: rangeFrom, to: rangeTo }), { onValue: (value) => { setReport(value); setLoaded(true); } });
      setError("");
    } catch {
      setError("Không tải được báo cáo trong khoảng ngày này.");
    }
  }
  function apply() {
    const parsedFrom = fromDraft ? parseReportDate(fromDraft) : "";
    const parsedTo = toDraft ? parseReportDate(toDraft) : "";
    if ((fromDraft && !parsedFrom) || (toDraft && !parsedTo)) {
      setError("Ngày không hợp lệ. Vui lòng nhập theo định dạng dd/mm/yyyy.");
      return;
    }
    if (parsedFrom && parsedTo && parsedFrom > parsedTo) {
      setError("Từ ngày phải trước hoặc bằng đến ngày.");
      return;
    }
    const rangeFrom = parsedFrom || "";
    const rangeTo = parsedTo || "";
    setFrom(rangeFrom); setTo(rangeTo);
    void applyRange(rangeFrom, rangeTo);
  }
  const [fromDraft, setFromDraft] = useState("");
  const [toDraft, setToDraft] = useState("");
  const chooseQuickRange = (preset: "today" | "7" | "30" | "month") => {
    const range = quickReportRange(preset);
    setFrom(range.from); setTo(range.to);
    setFromDraft(formatReportDate(range.from)); setToDraft(formatReportDate(range.to));
    void applyRange(range.from, range.to);
  };
  return (
    <AppShell title="Báo cáo">
      <div className="page-body reports-page">
        {!canAccessNav(session?.role, "/reports") ? (
          <section className="screen-card">
            <h2>Bạn không có quyền xem Báo cáo</h2>
            <p className="subtle"><Link className="link" href="/">Quay lại Tổng quan</Link></p>
          </section>
        ) : <>
        {error && <p className="notice">{error}</p>}
        <div className="toolbar">
          <SharedDatePicker label="Từ ngày" value={from} onChange={(value) => { setFrom(value); setFromDraft(formatReportDate(value)); }} />
          <SharedDatePicker label="Đến ngày" value={to} onChange={(value) => { setTo(value); setToDraft(formatReportDate(value)); }} />
          <div className="report-quick-ranges" aria-label="Khoảng ngày nhanh">
            {([["today", "Hôm nay"], ["7", "7 ngày"], ["30", "30 ngày"], ["month", "Tháng này"]] as const).map(([preset, label]) => (
              <button className="outline-button" type="button" key={preset} onClick={() => chooseQuickRange(preset)}>{label}</button>
            ))}
          </div>
          <button className="primary-button" onClick={() => void apply()}>
            Xem báo cáo
          </button>
        </div>
        {!report && !loaded && <div className="screen-grid cols-2"><DetailSkeleton /><DetailSkeleton /></div>}
        {report && (
          <>
          <div className="report-stat-grid">
            <Stat label="Lượt crawl" value={report.crawl.runs} />
            <Stat label="Khách đã nhận" value={report.crawl.received} />
            <Stat label="Tin đã gửi" value={report.messagesSent} />
            <Stat label={<span className="report-reply-label">Tỷ lệ phản hồi <button className="report-info" type="button" aria-label="Số khách đã trả lời / số khách đã nhắn lần đầu trong kỳ" title="Số khách đã trả lời / số khách đã nhắn lần đầu trong kỳ"><Info size={15} /></button></span>} value={report.replyRate === null ? "—" : `${Math.round(report.replyRate * 100)}%`} />
          </div>
          <div className="screen-grid cols-2 reports-grid">
            <section className="screen-card">
              <h2>Nguồn khách</h2>
              <p className="history-line">Thêm mới · {report.crawl.added}</p>
              <p className="history-line">Trùng bỏ qua · {report.crawl.duplicates}</p>
              <p className="history-line">Lỗi dữ liệu · {report.crawl.errors}</p>
              <p className="history-line">Tỷ lệ trùng · {report.crawl.received ? `${Math.round(report.crawl.duplicates / report.crawl.received * 100)}%` : "—"}</p>
              <p className="history-line">Thiếu liên hệ · {report.contactQuality.missing}</p>
              <p className="history-line">SĐT cần kiểm tra · {report.contactQuality.phoneNeedsReview}</p>
              <h3 className="report-subheading">Khách mới theo nguồn và thị trường</h3>
              {report.leadsByDay.map((row) => <p className="history-line" key={`${row.date}-${row.source}-${row.country}`}>{formatDateOnly(row.date)} · {sourceLabel(row.source)} · {countryName(row.country)} · {row.count}</p>)}
              <h3 className="report-subheading">Phân bố điểm tiềm năng</h3>
              {(report.scoreDistributionInRange ?? report.scoreDistribution ?? []).map((row) => <p className="history-line" key={row.range}>{row.range} · {row.count}</p>)}
            </section>
            <div className="reports-right-column">
            <section className="screen-card">
              <h2>Hiệu quả tiếp cận</h2>
              <h3 className="report-subheading report-subheading--first">Trong kỳ</h3>
              <p className="history-line">Khách đã phản hồi · {report.repliedLeads ?? 0}</p>
              <p className="history-line">Tin nhận về · {report.replies}</p>
              {report.revenue.map((row) => <p className="history-line" key={row.currency}>Giá trị đơn hàng · {formatMoney(row.total, row.currency)} · {row.orders} đơn</p>)}
              <h3 className="report-subheading">Trạng thái hiện tại</h3>
              {STATUSES.map((status) => <p className="history-line" key={status}>{statusLabel(status)} · {report.statusCounts.find((r) => r.status === status)?.count ?? 0}</p>)}
              {report.doNotContact > 0 && <p className="history-line">Không liên hệ · {report.doNotContact}</p>}
              <h3 className="report-subheading">Đã liên hệ theo kênh</h3>
              {report.contactChannels.map((row) => <p className="history-line" key={row.channel}>{row.channel === "instagram" ? "Instagram" : row.channel === "whatsapp" ? "WhatsApp" : row.channel} · {row.count}</p>)}
              <h3 className="report-subheading">Lý do Không thành</h3>
              {report.lostReasons.length === 0 && <p className="subtle">Chưa có dữ liệu</p>}
              {report.lostReasons.map((row) => <p className="history-line" key={row.reason}>{row.reason.toLowerCase() === "unknown" ? "Không rõ" : row.reason} · {row.count}</p>)}
              <h3 className="report-subheading">Hiệu quả mẫu tin</h3>
              {report.templatePerformance.length === 0 && <p className="subtle">Chưa có dữ liệu</p>}
              {report.templatePerformance.map((row) => <p className="history-line" key={row.id}>{row.name} · Dùng {row.used} · Phản hồi {row.replies} · {row.replyRate === null ? "—" : `${Math.round(row.replyRate * 100)}%`}</p>)}
            </section>
            <section className="screen-card">
              <h2>Media</h2>
              <p className="history-line">Đã đăng · {report.mediaPosted}</p>
              {report.mediaLibraries.map((row) => <p className="history-line" key={row.library}>{row.library === "social" ? "Đăng mạng xã hội" : "Gửi khách"} · Tổng {row.total} · Đã đăng {row.posted} · Chưa đăng {row.unposted}</p>)}
            </section>
            </div>
          </div>
          </>
        )}
        </>}
      </div>
    </AppShell>
  );
}

const SETTING_TABS = [
  ["users", "Người dùng & vai trò"],
  ["keys", "Key cho bot"],
  ["duplicates", "Lọc trùng"],
  ["scores", "Điểm tiềm năng"],
  ["care", "Chăm sóc"],
  ["catalog", "Danh mục"],
  ["contact", "Thông tin liên hệ"],
  ["seeding", "Seeding"],
  ["kpi", "KPI"],
  ["notes", "Ghi chú hệ thống"],
] as const;
export function SystemSettings() {
  const session = useSession();
  const isAdmin = session?.role === "admin";
  const isSeedingOnly = Boolean(session && !isAdmin);
  const [tab, setTab] = useState<string>("users");
  const [mobileSettingOpen, setMobileSettingOpen] = useState(false);
  useEffect(() => {
    if (isSeedingOnly) {
      setTab("seeding");
      setMobileSettingOpen(true);
    }
  }, [isSeedingOnly]);
  const [users, setUsers] = useState<
    Array<{
      _id: string;
      name: string;
      email: string;
      role: string;
      active: boolean;
    }>
  >([]);
  const [keys, setKeys] = useState<ApiKeySummary[]>([]);
  const [settings, setSettings] = useState<
    Record<string, Record<string, unknown>>
  >({});
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [notes, setNotes] = useState<
    Array<{ _id: string; body: string; updatedBy: string }>
  >([]);
  const [error, setError] = useState("");
  const [secret, setSecret] = useState("");
  const [keyAction, setKeyAction] = useState<{ key: ApiKeySummary; enabling: boolean } | null>(null);
  const [keyReason, setKeyReason] = useState("");
  const [loaded, setLoaded] = useState(false);
  const load = () => {
    if (isSeedingOnly) { setLoaded(true); return Promise.resolve(); }
    return Promise.all([
      getUsers(),
      getApiKeys(),
      getSystemSettings(),
      getMessageTemplates(true),
      getSystemNotes(),
    ])
      .then(([u, k, s, t, n]) => {
        setUsers(u);
        setKeys(k);
        setSettings(s);
        setTemplates(t);
        setNotes(n);
        setLoaded(true);
      })
      .catch(() => { setError("Không tải được dữ liệu cài đặt."); setLoaded(true); });
  };
  useEffect(() => {
    if (canAccessNav(session?.role, "/settings")) void load();
  }, [session?.role]);
  if (!canAccessNav(session?.role, "/settings"))
    return (
      <AppShell title="Cài đặt">
        <div className="page-body">
          <section className="screen-card">
            <h2>Bạn không có quyền xem Cài đặt</h2>
            <p className="subtle"><Link className="link" href="/">Quay lại Tổng quan</Link></p>
          </section>
        </div>
      </AppShell>
    );
  const save = async (key: string, value: Record<string, unknown>) => {
    try {
      await updateSystemSetting(key, value);
      notifyToast("Đã lưu cài đặt.");
      setSettings((v) => ({ ...v, [key]: value }));
    } catch {
      setError("Không lưu được cài đặt.");
    }
  };
  return (
    <AppShell title="Cài đặt">
      <div className={`page-body list-page settings-page${tab === "catalog" ? " settings-page--catalog" : ""}${isSeedingOnly ? " settings-page--sales" : ""}${mobileSettingOpen ? " is-mobile-detail" : ""}`}>
        {error && <p className="notice">{error}</p>}
        {!isSeedingOnly && !mobileSettingOpen && <nav className="settings-mobile-list" aria-label="Mục cài đặt">{SETTING_TABS.filter(([id]) => isAdmin || id === "seeding").map(([id, label]) => <button key={id} type="button" onClick={() => { setTab(id); setMobileSettingOpen(true); }}>{label}<span aria-hidden="true">›</span></button>)}</nav>}
        {mobileSettingOpen && <button className="settings-mobile-back outline-button" type="button" onClick={() => setMobileSettingOpen(false)}>← Quay lại Cài đặt</button>}
        <div className="tabs settings-tabs">
          {SETTING_TABS.filter(([id]) => isAdmin || id === "seeding").map(([id, label]) => (
            <button
              key={id}
              className={tab === id ? "is-active" : ""}
              onClick={() => { setTab(id); setMobileSettingOpen(true); }}
            >
              {label}
            </button>
          ))}
        </div>
        {!loaded && <DetailSkeleton />}
        {loaded && <>
        {tab === "seeding" && <SeedingSettings admin={isAdmin} role={session?.role ?? "viewer"} />}
        {tab === "users" && <UsersSettings users={users} refresh={load} isAdmin={isAdmin} />}
        {tab === "keys" && (
          <section className="screen-card list-card">
            <h2>Key cho bot</h2>
            <ApiKeyForm
              onCreated={async (value) => {
                setSecret(value.apiKey);
                await load();
              }}
            />
            {secret && (
              <div className="secret-banner">
                Key chỉ hiển thị một lần. Hãy sao chép và lưu ở nơi an toàn.
                <code>{secret}</code>
                <button
                  className="outline-button"
                  onClick={() => void navigator.clipboard.writeText(secret)}
                >
                  Sao chép key
                </button>
                <button
                  className="outline-button"
                  onClick={() => setSecret("")}
                >
                  Ẩn key
                </button>
              </div>
            )}
            <div className="list-scroll-region settings-row-list">{keys.map((key) => (
              <div className="settings-row" key={key.id}>
                <div>
                  <strong>{key.name}</strong>
                  <small>
                    {key.revokedAt ? "Đã thu hồi" : key.disabledAt ? "Đã tắt" : "Đang hoạt động"} · {key.prefix} · {key.scopes.map(scopeLabel).join(", ")} · Dùng gần nhất:{" "}
                    {dateText(key.lastUsedAt)}
                  </small>
                </div>
                <div className="action-row">
                  {!key.revokedAt && <button className="outline-button" onClick={() => { setKeyReason(""); setKeyAction({ key, enabling: Boolean(key.disabledAt) }); }}>{key.disabledAt ? "Bật key" : "Tắt key"}</button>}
                  <button
                    className="outline-button"
                    disabled={Boolean(key.revokedAt)}
                    onClick={() =>
                      void regenerateApiKey(key.id)
                        .then((r) => {
                          setSecret(r.apiKey);
                          notifyToast("Đã tạo lại khóa.");
                          void load();
                        })
                        .catch(() => setError("Không tạo lại được key."))
                    }
                  >
                    Tạo lại
                  </button>
                  <button
                    className="outline-button danger-button"
                    disabled={Boolean(key.revokedAt)}
                    onClick={() => void revokeApiKey(key.id).then(() => { notifyToast("Đã thu hồi khóa."); return load(); }).catch(() => setError("Không thu hồi được khóa."))}
                  >
                    Thu hồi
                  </button>
                </div>
              </div>
            ))}</div>
          </section>
        )}
        {keyAction && <div className="confirm-overlay"><section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="api-key-action-title"><h2 id="api-key-action-title">{keyAction.enabling ? `Bật lại key ${keyAction.key.name}?` : `Tắt key ${keyAction.key.name}?`}</h2>{!keyAction.enabling && <><p>Bot dùng key này sẽ bị từ chối cho đến khi bật lại. Key không bị thu hồi.</p><label>Lý do (không bắt buộc)<textarea maxLength={200} value={keyReason} onChange={(e) => setKeyReason(e.target.value)} /><small>{keyReason.length}/200</small></label></>}<div className="confirm-actions"><button type="button" className="outline-button" onClick={() => setKeyAction(null)}>Hủy</button><button type="button" className={keyAction.enabling ? "primary-button" : "danger-button"} onClick={() => { const action = keyAction.enabling ? enableApiKey(keyAction.key.id) : disableApiKey(keyAction.key.id, keyReason.trim() || undefined); void action.then(() => { setKeyAction(null); return load(); }).catch(() => setError("Không đổi được trạng thái key.")); }}>{keyAction.enabling ? "Bật key" : "Tắt key"}</button></div></section></div>}
        {tab === "duplicates" && (
          <SettingEditor
            title="Quy tắc lọc trùng"
            settingKey="duplicateRules"
            value={
              settings.duplicateRules || {
                enabled: {
                  name: true,
                  phone: true,
                  instagram: true,
                  placeId: true,
                  domain: true,
                },
                minimumMatches: 2,
              }
            }
            onSave={save}
            fields={["enabled.name", "enabled.phone", "enabled.instagram", "enabled.placeId", "enabled.domain", "minimumMatches"]}
          />
        )}
        {tab === "scores" && (
          <SettingEditor
            title="Trọng số điểm tiềm năng"
            settingKey="scoreWeights"
            value={
              settings.scoreWeights || {
                phoneWhatsapp: 30,
                instagram: 25,
                website: 15,
                email: 10,
                address: 10,
                facebook: 5,
                suitableCustomerType: 5,
              }
            }
            onSave={save}
            fields={[
              "phoneWhatsapp",
              "instagram",
              "website",
              "email",
              "address",
              "facebook",
              "suitableCustomerType",
            ]}
          />
        )}
        {tab === "care" && <CareSettings settings={settings} onSave={save} />}
        {tab === "kpi" && (
          <SettingEditor
            title="Giới hạn liên hệ lần đầu"
            settingKey="firstContactLimit"
            value={settings.firstContactLimit || { value: 50 }}
            onSave={save}
            fields={["value"]}
          />
        )}
        {tab === "catalog" && (
          <>
            <TemplateSettings templates={templates} refresh={load} />
            <CatalogSettings settings={settings} onSave={save} />
          </>
        )}
        {tab === "contact" && <ContactInfoSettings
          value={(settings.contactInfo as { websiteUrl?: string; instagramUrl?: string; whatsappNumber?: string } | undefined) ?? {}}
          canEdit={session?.role === "admin"}
          onSave={async (value) => {
            try {
              const saved = await updateContactInfo(value);
              setSettings((current) => ({ ...current, contactInfo: saved }));
              setError("");
              notifyToast("Đã lưu thông tin liên hệ.");
            } catch {
              setError("Không lưu được thông tin liên hệ.");
            }
          }}
        />}
        {tab === "notes" && (
          <section className="screen-card">
            <h2>Ghi chú hệ thống dùng chung</h2>
            <NoteForm
              onSave={async (body) => {
                await runGlobalMutation(() => createSystemNote(body), { success: "Đã lưu ghi chú hệ thống." });
                await load();
              }}
            />
            {notes.map((n) => (
              <p className="note-row" key={n._id}>
                {n.body}
                <small>{n.updatedBy}</small>
              </p>
            ))}
          </section>
        )}
        <div className="settings-logout">
          <button type="button" className="outline-button danger-button" onClick={async () => {
            await logout().catch(() => undefined);
            window.location.assign("/login");
          }}>Đăng xuất</button>
        </div>
        </>}
      </div>
    </AppShell>
  );
}
function CareSettings({
  settings,
  onSave,
}: {
  settings: Record<string, Record<string, unknown>>;
  onSave: (key: string, value: Record<string, unknown>) => Promise<void>;
}) {
  const value = Object.fromEntries(
    [
      "holdHours",
    ].map((key) => [
      key,
      (settings[key]?.value as number | undefined) ??
        {
          holdHours: 24,
        }[
          key as
            | "holdHours"
        ],
    ]),
  );
  return (
    <SettingEditor
      title="Quy tắc chăm sóc"
      settingKey="careRules"
      value={value}
      fields={[
        "holdHours",
      ]}
      onSave={async (_key, next) => {
        await Promise.all(
          Object.entries(next).map(([key, v]) =>
            onSave(key, { value: Number(v) }),
          ),
        );
      }}
    />
  );
}
function UsersSettings({
  users,
  refresh,
  isAdmin,
}: {
  users: Array<{
    _id: string;
    name: string;
    email: string;
    role: string;
    active: boolean;
  }>;
  refresh: () => void;
  isAdmin: boolean;
}) {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("sales_lead");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [mobileInvite, setMobileInvite] = useState<boolean | null>(null);
  useEffect(() => { const media = window.matchMedia("(max-width: 720px)"); const update = () => setMobileInvite(media.matches); update(); media.addEventListener("change", update); return () => media.removeEventListener("change", update); }, []);
  useEffect(() => { if (!inviteOpen) return; const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") setInviteOpen(false); }; window.addEventListener("keydown", closeOnEscape); return () => window.removeEventListener("keydown", closeOnEscape); }, [inviteOpen]);
  const [resetUser, setResetUser] = useState<{ _id: string; email: string } | null>(null);
  return (
    <section className="screen-card list-card">
      {mobileInvite === false ? <h2>Người dùng & vai trò</h2> : <header className="section-title"><h2>Người dùng & vai trò</h2>{isAdmin && <button className="primary-button user-invite-open" type="button" onClick={() => setInviteOpen(true)}>+ Thêm</button>}</header>}
      {mobileInvite === false && <form className="toolbar user-invite-inline" onSubmit={(e) => { e.preventDefault(); void runGlobalMutation(() => createUser({ name, email, password, role }), { success: "Đã tạo người dùng." }).then(() => { setName(""); setEmail(""); setPassword(""); refresh(); }).catch(() => undefined); }}>
        <input placeholder="Họ tên" value={name} onChange={(e) => setName(e.target.value)} required />
        <input placeholder="Email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <input placeholder="Mật khẩu tạm thời" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        <select value={role} onChange={(e) => setRole(e.target.value)}><option value="sales_lead">Kinh doanh</option><option value="viewer">Chỉ xem</option><option value="admin">Quản trị</option></select>
        <button className="primary-button">Thêm người dùng</button>
      </form>}
      {mobileInvite === true && inviteOpen && <div className="overlay user-invite-overlay-mobile" onMouseDown={(event) => { if (event.target === event.currentTarget) setInviteOpen(false); }}><form
        className="card dialog user-invite-sheet"
        onSubmit={(e) => {
          e.preventDefault();
          void runGlobalMutation(() => createUser({ name, email, password, role }), { success: "Đã tạo người dùng." }).then(() => {
            setName("");
            setEmail("");
            setPassword("");
            setInviteOpen(false);
            refresh();
          }).catch(() => undefined);
        }}
      >
        <input
          placeholder="Họ tên"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <input
          placeholder="Email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          placeholder="Mật khẩu tạm thời"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <select value={role} onChange={(e) => setRole(e.target.value)}>
          <option value="sales_lead">Kinh doanh</option>
          <option value="viewer">Chỉ xem</option>
          <option value="admin">Quản trị</option>
        </select>
        <div className="action-row"><button className="outline-button" type="button" onClick={() => setInviteOpen(false)}>Huỷ</button><button className="primary-button">Thêm người dùng</button></div>
      </form></div>}
      <div className="list-scroll-region settings-row-list">{users.map((u) => (
        <div className="settings-row" key={u._id}>
          <div>
            <strong>{u.name}</strong>
            <small>
              {u.email} · {({ admin: "Quản trị", sales_lead: "Kinh doanh", viewer: "Chỉ xem", lead_finder: "Tìm khách", reporter: "Báo cáo" } as Record<string, string>)[u.role] ?? "Vai trò khác"}
            </small>
          </div>
          <div className="action-row">
          {isAdmin && <button className="outline-button" type="button" onClick={() => setResetUser({ _id: u._id, email: u.email })}>Đặt lại mật khẩu</button>}
          <select aria-label={`Vai trò của ${u.name}`} value={u.role} onChange={(e) => void runGlobalMutation(() => updateUser(u._id, { role: e.target.value }), { success: "Đã cập nhật vai trò." }).then(refresh).catch(() => undefined)}>
            <option value="admin">Quản trị</option><option value="sales_lead">Kinh doanh</option><option value="viewer">Chỉ xem</option>
          </select>
          <button className="outline-button" type="button" onClick={() => void runGlobalMutation(() => updateUser(u._id, { active: !u.active }), { success: "Đã cập nhật người dùng." }).then(refresh).catch(() => undefined)}>{u.active ? "Tắt tài khoản" : "Bật tài khoản"}</button>
          <span
            className={
              u.active ? "status-pill status-won" : "status-pill status-lost"
            }
          >
            {u.active ? "Đang hoạt động" : "Đã tắt"}
          </span>
          </div>
        </div>
      ))}</div>
      {isAdmin && resetUser && <ResetPasswordDialog user={resetUser} onClose={() => setResetUser(null)} onSuccess={refresh} />}
    </section>
  );
}
function SeedingSettings({ admin, role }: { admin: boolean; role: string }) {
  const [networks, setNetworks] = useState<SeedingNetwork[]>([]);
  const [accounts, setAccounts] = useState<SeedingAccount[]>([]);
  const [selected, setSelected] = useState<SeedingAccount | null>(null);
  const [posts, setPosts] = useState<SeedingPost[]>([]);
  const [ticks, setTicks] = useState<Array<{ userId: string; userName: string; day: string; tickedAt: string }>>([]);
  const [summary, setSummary] = useState<Array<{ userId: string; name: string; tickedAccounts: number; posts: number }>>([]);
  const [people, setPeople] = useState<Array<{ userId: string; name: string }>>([]);
  const [activityUser, setActivityUser] = useState("");
  const [activityFrom, setActivityFrom] = useState("");
  const [activityTo, setActivityTo] = useState("");
  const [error, setError] = useState("");
  const [q, setQ] = useState("");
  const [filterNetwork, setFilterNetwork] = useState("");
  const [showDeleted, setShowDeleted] = useState(false);
  const [page, setPage] = useState(1);
  const [accountTotal, setAccountTotal] = useState(0);
  const [accountEditor, setAccountEditor] = useState(false);
  const [editingAccount, setEditingAccount] = useState<string | null>(null);
  const [accountForm, setAccountForm] = useState({ networkId: "", handle: "", profileUrl: "", displayName: "", note: "", active: true });
  const [accountFieldErrors, setAccountFieldErrors] = useState<{ handle?: string; profileUrl?: string }>({});
  const [networkEditor, setNetworkEditor] = useState<{ id?: string; name: string } | null>(null);
  const [postUrl, setPostUrl] = useState("");
  const [postNote, setPostNote] = useState("");
  const [postDay, setPostDay] = useState("");
  const [editingPost, setEditingPost] = useState<string | null>(null);
  const [adminTickUser, setAdminTickUser] = useState("");
  const [adminTickDay, setAdminTickDay] = useState("");
  const [adminTicked, setAdminTicked] = useState(true);
  const [statisticsOpen, setStatisticsOpen] = useState(false);
  const [statisticsMonth, setStatisticsMonth] = useState(() => currentVietnamMonth());
  const [statisticsDays, setStatisticsDays] = useState<Array<{ day: string; count: number }>>([]);
  const [statisticsDay, setStatisticsDay] = useState<string | null>(null);
  const [statisticsDetails, setStatisticsDetails] = useState<Array<{ accountId: string; handle: string; userId: string; userName: string; tickedAt: string; postLinks: string[] }>>([]);
  const [statisticsLoading, setStatisticsLoading] = useState(false);
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  const writeAllowed = role === "admin" || role === "sales_lead";
  const activityPeople = people.map((person) => [person.userId, person.name] as const);
  const reload = async () => {
    try {
      const [n, a, sums, p] = await Promise.all([getSeedingNetworks(), getSeedingAccounts(new URLSearchParams({ q, page: String(page), limit: "30", ...(filterNetwork ? { networkId: filterNetwork } : {}), ...(showDeleted && admin ? { deleted: "true" } : "") }).toString()), admin ? getSeedingSummary() : Promise.resolve([]), getSeedingPeople()]);
      setNetworks(n); setAccounts(a.items); setAccountTotal(a.total); setSummary(sums); setPeople(p);
      if (!accountForm.networkId && n[0]) setAccountForm((v) => ({ ...v, networkId: n[0]._id }));
    } catch { setError("Không tải được dữ liệu Seeding."); }
  };
  useEffect(() => { void reload(); }, [q, filterNetwork, showDeleted, page]);
  useEffect(() => {
    if (!statisticsOpen) return;
    let active = true;
    void getSeedingMonthStatistics(statisticsMonth).then((result) => { if (active) setStatisticsDays(result.days); }).catch(() => { if (active) setError("Không tải được thống kê Seeding."); });
    return () => { active = false; };
  }, [statisticsOpen, statisticsMonth]);
  const openStatisticsDay = async (day: string) => {
    setStatisticsDay(day); setStatisticsLoading(true);
    try { setStatisticsDetails(await getSeedingDayStatistics(day)); }
    catch { setError("Không tải được chi tiết ngày."); setStatisticsDetails([]); }
    finally { setStatisticsLoading(false); }
  };
  const shiftStatisticsMonth = (amount: number) => {
    const [year, month] = statisticsMonth.split("-").map(Number);
    setStatisticsMonth(new Date(Date.UTC(year, month - 1 + amount, 1)).toISOString().slice(0, 7));
  };
  const openStatistics = () => {
    setStatisticsMonth(currentVietnamMonth());
    setStatisticsDay(null);
    setStatisticsOpen(true);
  };
  const monthParts = statisticsMonth.split("-").map(Number);
  const monthDays = new Date(Date.UTC(monthParts[0], monthParts[1], 0)).getUTCDate();
  const monthOffset = (new Date(Date.UTC(monthParts[0], monthParts[1] - 1, 1)).getUTCDay() + 6) % 7;
  const countsByDay = new Map(statisticsDays.map((row) => [row.day, row.count]));
  const loadActivity = async (id: string, filters = { userId: activityUser, from: activityFrom, to: activityTo }) => {
    const query = new URLSearchParams({ ...(filters.userId ? { userId: filters.userId } : {}), ...(filters.from ? { from: filters.from } : {}), ...(filters.to ? { to: filters.to } : {}) }).toString();
    try { const [p, t] = await Promise.all([getSeedingPosts(id, query), getSeedingTicks(id, query)]); setPosts(p); setTicks(t); }
    catch { setError("Không tải được hoạt động."); }
  };
  const open = async (account: SeedingAccount) => { setSelected(account); setActivityUser(""); setActivityFrom(""); setActivityTo(""); const [p, t] = await Promise.all([getSeedingPosts(account._id), getSeedingTicks(account._id)]); setPosts(p); setTicks(t); };
  const beginEditAccount = (account: SeedingAccount) => { setEditingAccount(account._id); setAccountForm({ networkId: account.networkId, handle: account.handle, profileUrl: account.profileUrl ?? "", displayName: account.displayName ?? "", note: account.note ?? "", active: account.active }); setAccountEditor(true); };
  const submitAccount = async (event: React.FormEvent) => { event.preventDefault(); setAccountFieldErrors({}); try { if (editingAccount) await patchSeedingAccount(editingAccount, accountForm); else await createSeedingAccount(accountForm); setAccountEditor(false); setEditingAccount(null); setError(""); await reload(); } catch (e) { if (e instanceof ApiError && e.code === "SEEDING_DUPLICATE" && Array.isArray(e.details)) { const fieldErrors: { handle?: string; profileUrl?: string } = {}; for (const duplicate of e.details as Array<{ field?: string; account?: { handle?: string; deleted?: boolean } }>) { const account = duplicate.account; const restoreHint = account?.deleted ? ` Tài khoản @${account.handle ?? ""} đã bị xóa mềm; hãy nhờ Admin khôi phục tài khoản đó rồi thử lại.` : ""; const label = duplicate.field === "handle" ? `Handle đã được dùng ở tài khoản @${account?.handle ?? ""}.${restoreHint}` : `Link trang cá nhân đã được dùng ở tài khoản @${account?.handle ?? ""}.${restoreHint}`; if (duplicate.field === "handle") fieldErrors.handle = label; if (duplicate.field === "profileUrl") fieldErrors.profileUrl = label; } setAccountFieldErrors(fieldErrors); setError(e.message); } else setError(e instanceof ApiError && e.status === 409 ? e.message : "Không lưu được tài khoản. Kiểm tra handle và link trang cá nhân."); } };
  const savePost = async (event: React.FormEvent) => { event.preventDefault(); if (!selected) return; const day = postDay || today; try { if (editingPost) await patchSeedingPost(editingPost, { url: postUrl, note: postNote, day }); else await addSeedingPost(selected._id, { url: postUrl, note: postNote, day }); setEditingPost(null); setPostUrl(""); setPostNote(""); setPostDay(today); await loadActivity(selected._id); } catch { setError("Không lưu được bài viết. Kiểm tra link, ngày không tương lai và bản ghi trùng."); } };
  return <section className="screen-card seeding-panel">
    <div className="section-title"><div><h2>Seeding</h2><p className="subtle">Tài khoản và hoạt động seeding theo từng sales.</p></div><div className="action-row"><button className="outline-button" onClick={openStatistics}>Thống kê</button>{admin && <><button className="outline-button" onClick={() => setNetworkEditor({ name: "" })}>Thêm phân loại</button><button className="primary-button" onClick={() => { setEditingAccount(null); setAccountForm({ networkId: networks.find((n) => n.active)?._id ?? "", handle: "", profileUrl: "", displayName: "", note: "", active: true }); setAccountEditor(true); }}>Thêm tài khoản</button></>}</div></div>
    {error && <p className="notice" role="alert">{error}</p>}
    <div className="seeding-tools"><select aria-label="Lọc mạng xã hội" value={filterNetwork} onChange={(e) => { setFilterNetwork(e.target.value); setPage(1); }}><option value="">Mọi mạng xã hội</option>{networks.map((n) => <option key={n._id} value={n._id}>{n.name}{n.active ? "" : " · Ngừng dùng"}</option>)}</select><input aria-label="Tìm tài khoản seeding" placeholder="Tìm handle hoặc tên…" value={q} onChange={(e) => { setQ(e.target.value); setPage(1); }} />{admin && <label><input type="checkbox" checked={showDeleted} onChange={(e) => { setShowDeleted(e.target.checked); setPage(1); }} /> Đã xóa</label>}</div>
    {admin && <div className="seeding-networks">{networks.map((n) => <span key={n._id}>{n.name} · {n.active ? "Đang dùng" : "Ngừng dùng"} <button onClick={() => setNetworkEditor({ id: n._id, name: n.name })}>Đổi tên</button><button onClick={() => void updateSeedingNetwork(n._id, { active: !n.active }).then(reload).catch(() => setError("Không đổi được trạng thái phân loại."))}>{n.active ? "Tắt" : "Bật"}</button><button className="danger-button" onClick={() => void deleteSeedingNetwork(n._id).then(reload).catch(() => setError("Không xóa được phân loại đang có hoặc đã từng có tài khoản."))}>Xóa</button></span>)}</div>}
    {admin && <div className="seeding-summary">{summary.map((row) => <article key={row.userId}><strong>{row.name}</strong><span>{row.tickedAccounts} lượt tick · {row.posts} bài viết</span></article>)}</div>}
    {statisticsOpen && <div className="seeding-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setStatisticsOpen(false); }}><section className="seeding-modal seeding-statistics-modal" role="dialog" aria-modal="true" aria-label="Thống kê Seeding"><header><div><h2>Thống kê Seeding</h2><p>Số lượt tick theo ngày · múi giờ Việt Nam</p></div><button className="outline-button" onClick={() => setStatisticsOpen(false)}>Đóng</button></header><div className="seeding-modal-body"><div className="seeding-calendar-nav"><button className="outline-button" aria-label="Tháng trước" onClick={() => shiftStatisticsMonth(-1)}>‹</button><strong>{new Intl.DateTimeFormat("vi-VN", { month: "long", year: "numeric", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(`${statisticsMonth}-01T00:00:00+07:00`))}</strong><button className="outline-button" aria-label="Tháng sau" onClick={() => shiftStatisticsMonth(1)}>›</button></div><div className="seeding-calendar-grid" role="grid" aria-label={`Lịch ${statisticsMonth}`}><div className="seeding-calendar-weekdays">{["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((day) => <span key={day}>{day}</span>)}</div><div className="seeding-calendar-days">{Array.from({ length: monthOffset }, (_, index) => <span className="seeding-calendar-blank" key={`blank-${index}`} />)}{Array.from({ length: monthDays }, (_, index) => { const day = `${statisticsMonth}-${String(index + 1).padStart(2, "0")}`; const count = countsByDay.get(day) ?? 0; return <button type="button" role="gridcell" aria-label={`${index + 1}, ${count} lượt tick`} className={`seeding-calendar-day${count ? " has-ticks" : ""}`} key={day} onClick={() => void openStatisticsDay(day)}><span>{index + 1}</span><small>{count}</small></button>; })}</div></div></div></section></div>}
    {statisticsDay && <div className="seeding-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setStatisticsDay(null); }}><section className="seeding-modal seeding-statistics-modal seeding-statistics-detail" role="dialog" aria-modal="true" aria-label={`Tick ngày ${statisticsDay}`}><header><div><h2>Ngày {statisticsDay}</h2><p>{statisticsDetails.length} lượt tick</p></div><button className="outline-button" onClick={() => setStatisticsDay(null)}>Đóng</button></header><div className="seeding-modal-body">{statisticsLoading ? <p>Đang tải…</p> : statisticsDetails.length ? statisticsDetails.map((row) => <article className="seeding-statistics-row" key={`${row.accountId}-${row.userId}`}><strong>@{row.handle}</strong><span>{row.userName} · {new Intl.DateTimeFormat("vi-VN", { hour: "2-digit", minute: "2-digit", second: "2-digit", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(row.tickedAt))}</span>{row.postLinks.map((url) => <a href={url} key={url} target="_blank" rel="noopener noreferrer">{url}</a>)}</article>) : <p>Không có lượt tick ngày này.</p>}</div></section></div>}
    <div className="seeding-account-grid">{accounts.map((account) => { const network = networks.find((n) => n._id === account.networkId); return <article className="seeding-account-card" key={account._id}><button className="seeding-account-open" onClick={() => { if (!showDeleted) void open(account); }}><strong>{network?.name} · @{account.handle}</strong><span>{account.displayName || ""}</span>{account.note && <small>{account.note}</small>}<small>Hôm nay: {account.tickedToday ? "Đã tương tác" : "Chưa tick"}</small>{(!account.active || !network?.active) && <em>Ngừng dùng</em>}</button>{admin && (showDeleted ? <button className="outline-button" onClick={() => void restoreSeedingAccount(account._id).then(reload).catch(() => setError("Không khôi phục được tài khoản."))}>Khôi phục</button> : <div className="action-row"><button className="outline-button" onClick={() => beginEditAccount(account)}>Sửa</button><button className="outline-button" onClick={() => void patchSeedingAccount(account._id, { active: !account.active }).then(reload)}>{account.active ? "Tắt" : "Bật"}</button><button className="outline-button danger-button" onClick={() => void deleteSeedingAccount(account._id).then(reload).catch(() => setError("Không xóa được tài khoản."))}>Xóa</button></div>)}</article>; })}</div>
    {accountTotal > 30 && <div className="action-row"><button className="outline-button" disabled={page <= 1} onClick={() => setPage((v) => Math.max(1, v - 1))}>Trang trước</button><span>Trang {page} / {Math.ceil(accountTotal / 30)}</span><button className="outline-button" disabled={page >= Math.ceil(accountTotal / 30)} onClick={() => setPage((v) => v + 1)}>Trang sau</button></div>}
    {networkEditor && <div className="seeding-modal-backdrop"><section className="seeding-modal seeding-form-modal" role="dialog" aria-modal="true"><header><h2>{networkEditor.id ? "Đổi tên phân loại" : "Thêm phân loại"}</h2><button className="outline-button" onClick={() => setNetworkEditor(null)}>Hủy</button></header><form className="seeding-modal-body" onSubmit={(e) => { e.preventDefault(); const action = networkEditor.id ? updateSeedingNetwork(networkEditor.id, { name: networkEditor.name }) : createSeedingNetwork(networkEditor.name); void action.then(() => { setNetworkEditor(null); return reload(); }).catch(() => setError("Tên phân loại không hợp lệ hoặc đã tồn tại.")); }}><label>Tên phân loại<input required maxLength={80} value={networkEditor.name} onChange={(e) => setNetworkEditor({ ...networkEditor, name: e.target.value })} /></label><div className="action-row"><button type="button" className="outline-button" onClick={() => setNetworkEditor(null)}>Hủy</button><button className="primary-button">Lưu</button></div></form></section></div>}
    {accountEditor && <div className="seeding-modal-backdrop"><section className="seeding-modal seeding-form-modal" role="dialog" aria-modal="true"><header><h2>{editingAccount ? "Sửa tài khoản seeding" : "Thêm tài khoản seeding"}</h2><button className="outline-button" onClick={() => setAccountEditor(false)}>Đóng</button></header><form className="seeding-modal-body" onSubmit={submitAccount}><label>Mạng xã hội<select required value={accountForm.networkId} onChange={(e) => setAccountForm({ ...accountForm, networkId: e.target.value })}>{networks.map((n) => <option key={n._id} value={n._id} disabled={!n.active && n._id !== accountForm.networkId}>{n.name}{n.active ? "" : " · Ngừng dùng"}</option>)}</select></label><label>Handle<input required value={accountForm.handle} onChange={(e) => setAccountForm({ ...accountForm, handle: e.target.value })} placeholder="@ten_tai_khoan" /></label>{accountFieldErrors.handle && <small role="alert">{accountFieldErrors.handle}</small>}<label>Link trang cá nhân<input type="url" value={accountForm.profileUrl} onChange={(e) => setAccountForm({ ...accountForm, profileUrl: e.target.value })} /></label>{accountFieldErrors.profileUrl && <small role="alert">{accountFieldErrors.profileUrl}</small>}<label>Tên hiển thị<input value={accountForm.displayName} onChange={(e) => setAccountForm({ ...accountForm, displayName: e.target.value })} /></label><label>Ghi chú<textarea value={accountForm.note} onChange={(e) => setAccountForm({ ...accountForm, note: e.target.value })} /></label><label className="seeding-checkbox-label"><input type="checkbox" checked={accountForm.active} onChange={(e) => setAccountForm({ ...accountForm, active: e.target.checked })} /> Đang dùng</label><div className="action-row"><button type="button" className="outline-button" onClick={() => setAccountEditor(false)}>Hủy</button><button className="primary-button">Lưu tài khoản</button></div></form></section></div>}
    {selected && <div className="seeding-modal-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setSelected(null); }}><section className="seeding-modal" role="dialog" aria-modal="true" aria-label={`Seeding @${selected.handle}`}><header><div><h2>@{selected.handle}</h2><p>{networks.find((n) => n._id === selected.networkId)?.name} · {selected.displayName}</p></div><button className="outline-button" onClick={() => setSelected(null)}>Đóng</button></header><div className="seeding-modal-body"><p>{selected.note}</p>{selected.profileUrl && <a href={selected.profileUrl} target="_blank" rel="noopener noreferrer">Mở trang cá nhân ↗</a>}
      {(admin || role === "viewer") && <div className="seeding-activity-filters"><label>Sales<select aria-label="Lọc theo sales" value={activityUser} onChange={(e) => { const userId = e.target.value; setActivityUser(userId); void loadActivity(selected._id, { userId, from: activityFrom, to: activityTo }); }}><option value="">Mọi sales và key</option>{activityPeople.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select></label><SharedDatePicker label="Từ ngày" value={activityFrom} onChange={(from) => { setActivityFrom(from); void loadActivity(selected._id, { userId: activityUser, from, to: activityTo }); }} /><SharedDatePicker label="Đến ngày" value={activityTo} onChange={(to) => { setActivityTo(to); void loadActivity(selected._id, { userId: activityUser, from: activityFrom, to }); }} /></div>}
      <h3>Lịch sử tick</h3>{ticks.map((tick) => <article className="seeding-post" key={`${tick.userId}-${tick.day}`}><strong>{tick.day}</strong><small>{tick.userName}</small>{admin && <button className="outline-button danger-button" onClick={() => void tickSeeding(selected._id, tick.day, false, tick.userId).then(() => loadActivity(selected._id))}>Bỏ tick</button>}</article>)}
      {admin && <div className="action-row"><select aria-label="Sales để chỉnh tick" value={adminTickUser} onChange={(e) => setAdminTickUser(e.target.value)}><option value="">Chọn sales</option>{activityPeople.map(([id, name]) => <option key={id} value={id}>{name}</option>)}</select><SharedDatePicker label="Ngày tick cần chỉnh" value={adminTickDay} onChange={setAdminTickDay} /><label className="seeding-checkbox-label"><input type="checkbox" checked={adminTicked} onChange={(e) => setAdminTicked(e.target.checked)} /> Đã tương tác</label><button className="outline-button" disabled={!adminTickUser || !adminTickDay} onClick={() => void tickSeeding(selected._id, adminTickDay, adminTicked, adminTickUser).then(() => loadActivity(selected._id)).catch(() => setError("Không cập nhật được tick."))}>Lưu tick</button></div>}
      <label className="seeding-tick"><input type="checkbox" checked={Boolean(selected.tickedToday)} disabled={!writeAllowed} onChange={(e) => { const checked = e.currentTarget.checked; const accountId = selected._id; void tickSeeding(accountId, today, checked).then(() => { setSelected((current) => current?._id === accountId ? { ...current, tickedToday: checked } : current); void reload(); void loadActivity(accountId); }).catch(() => setError("Không lưu được tick.")); }} /> Hôm nay tôi đã tương tác</label>
      <h3>Bài viết tương tác</h3>{posts.map((post) => <article className="seeding-post" key={post._id}><a href={post.url} target="_blank" rel="noopener noreferrer">{post.url}</a><small>{post.day} · {post.userName}{post.note ? ` · ${post.note}` : ""}</small>{writeAllowed && <div className="action-row"><button className="outline-button" onClick={() => { setEditingPost(post._id); setPostUrl(post.url); setPostNote(post.note ?? ""); setPostDay(post.day); }}>Sửa</button><button className="outline-button danger-button" onClick={() => void deleteSeedingPost(post._id).then(() => loadActivity(selected._id)).catch(() => setError("Không xóa được bài viết."))}>Xóa</button></div>}</article>)}
      {writeAllowed && <form className="seeding-post-form" onSubmit={savePost}><input required type="url" maxLength={500} placeholder="Link bài viết http/https" value={postUrl} onChange={(e) => setPostUrl(e.target.value)} /><SharedDatePicker label="Ngày tương tác" value={postDay || today} max={today} onChange={setPostDay} /><input maxLength={500} placeholder="Ghi chú (không bắt buộc)" value={postNote} onChange={(e) => setPostNote(e.target.value)} /><button className="primary-button">{editingPost ? "Lưu chỉnh sửa" : "Lưu bài viết"}</button>{editingPost && <button type="button" className="outline-button" onClick={() => { setEditingPost(null); setPostUrl(""); setPostNote(""); setPostDay(today); }}>Hủy sửa</button>}</form>}</div></section></div>}
  </section>;
}

function ApiKeyForm({
  onCreated,
}: {
  onCreated: (key: ApiKeySummary & { apiKey: string }) => void;
}) {
  const [name, setName] = useState("");
  const [role, setRole] = useState("lead_finder");
  const [scopes, setScopes] = useState<string[]>(["crawl:write", "leads:read", "leads:enrich", "notes:read"]);
  const available = role === "sales_lead" ? ["outreach:write", "notes:read", "media:write", "leads:enrich", "quotes:write", "orders:write", "seeding:read", "seeding:write"] : role === "reporter" ? ["stats:read"] : role === "lead_finder" ? ["crawl:write", "leads:read", "leads:enrich", "notes:read", "seeding:read"] : ["crawl:write", "leads:read", "leads:enrich", "notes:read", "quotes:write", "pricing:write"];
  return (
    <form
      className="key-form"
      onSubmit={(e) => {
        e.preventDefault();
        void runGlobalMutation(() => createApiKey({ name, role, scopes }), {}).then(
          onCreated,
        ).catch(() => undefined);
      }}
    >
      <input
        placeholder="Tên bot"
        value={name}
        onChange={(e) => setName(e.target.value)}
        required
      />
      <select value={role} onChange={(event) => { const nextRole = event.target.value; setRole(nextRole); setScopes(nextRole === "sales_lead" ? ["quotes:write", "orders:write", "seeding:read", "seeding:write"] : nextRole === "reporter" ? ["stats:read"] : nextRole === "admin" ? ["quotes:write", "pricing:write", "orders:write"] : ["crawl:write", "leads:read", "leads:enrich", "notes:read"]); }} aria-label="Vai trò API key"><option value="lead_finder">Bot tìm khách</option><option value="sales_lead">Bot kinh doanh</option><option value="admin">Bot quản trị</option><option value="reporter">Bot thống kê</option></select>
      <div className="scope-list">
        {available.map((scope) => (
          <label key={scope}>
            <input
              type="checkbox"
              checked={scopes.includes(scope)}
              onChange={(e) =>
                setScopes((v) =>
                  e.target.checked
                    ? [...v, scope]
                    : v.filter((x) => x !== scope),
                )
              }
            />
            {scopeLabel(scope)}
          </label>
        ))}
      </div>
      <button className="primary-button">Tạo key</button>
    </form>
  );
}
function SettingEditor({
  title,
  settingKey,
  value,
  onSave,
  fields,
}: {
  title: string;
  settingKey: string;
  value: Record<string, unknown>;
  onSave: (k: string, v: Record<string, unknown>) => void;
  fields: string[];
}) {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  const labels: Record<string, string> = {
    "enabled.name": "Tên khách",
    "enabled.phone": "Số điện thoại",
    "enabled.instagram": "Instagram",
    "enabled.placeId": "Mã địa điểm",
    "enabled.domain": "Tên miền website",
    minimumMatches: "Số tiêu chí khớp tối thiểu",
    phoneWhatsapp: "Số điện thoại / WhatsApp",
    instagram: "Instagram",
    website: "Website",
    email: "Email",
    address: "Địa chỉ",
    facebook: "Facebook",
    suitableCustomerType: "Loại khách phù hợp",
    value: "Số khách liên hệ lần đầu mỗi ngày",
    holdHours: "Thời gian giữ khách (giờ)",
  };
  const paths = fields.map((field) => field.includes(".") ? field.split(".") : [field]);
  const getValue = (path: string[]) => path.reduce<unknown>((current, key) => (current as Record<string, unknown> | undefined)?.[key], draft);
  const setValue = (path: string[], next: unknown) => setDraft((current) => {
    const updated = { ...current };
    let target: Record<string, unknown> = updated;
    for (const key of path.slice(0, -1)) {
      target[key] = { ...(target[key] as Record<string, unknown> ?? {}) };
      target = target[key] as Record<string, unknown>;
    }
    target[path[path.length - 1]] = next;
    return updated;
  });
  return (
    <section className="screen-card">
      <h2>{title}</h2>
      <div className="settings-fields">
        {paths.map((path) => {
          const current = getValue(path);
          const label = labels[path.join(".")] ?? labels[path[path.length - 1]] ?? "Giá trị";
          return <label className="settings-field" key={path.join(".")}>
            <span>{label}</span>
            {typeof current === "boolean" ? <input type="checkbox" checked={current} onChange={(event) => setValue(path, event.target.checked)} /> :
              <input type="number" min={path[path.length - 1] === "minimumMatches" ? 2 : 0} value={typeof current === "number" ? current : 0} onChange={(event) => setValue(path, Number(event.target.value))} />}
          </label>;
        })}
      </div>
      <button
        className="primary-button"
        onClick={() => {
          void onSave(settingKey, draft);
        }}
      >
        Lưu cài đặt
      </button>
    </section>
  );
}
function TemplateSettings({
  templates,
  refresh,
}: {
  templates: MessageTemplate[];
  refresh: () => void;
}) {
  const [name, setName] = useState("");
  const [channel, setChannel] = useState<"instagram" | "whatsapp">("instagram");
  const [body, setBody] = useState("");
  const [bodyVi, setBodyVi] = useState("");
  const [preview, setPreview] = useState<MessageTemplate | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState({ name: "", channel: "instagram" as "instagram" | "whatsapp", body: "", bodyVi: "" });
  useEffect(() => {
    if (!preview) return;
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") setPreview(null); };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [preview]);
  return (
    <section className="screen-card template-settings-card">
      <h2>Danh mục · Mẫu tin</h2>
      <form
        className="template-form"
        onSubmit={(e) => {
          e.preventDefault();
          void runGlobalMutation(() => createMessageTemplate({ name, channel, body, ...(bodyVi.trim() ? { bodyVi } : {}) }), { success: "Đã tạo mẫu tin." }).then(() => {
            setName("");
            setBody("");
            setBodyVi("");
            refresh();
          }).catch(() => undefined);
        }}
      >
        <input
          placeholder="Tên mẫu"
          value={name}
          onChange={(e) => setName(e.target.value)}
          required
        />
        <select
          value={channel}
          onChange={(e) =>
            setChannel(e.target.value as "instagram" | "whatsapp")
          }
        >
          <option value="instagram">Instagram</option>
          <option value="whatsapp">WhatsApp</option>
        </select>
        <textarea
          placeholder="Nội dung mẫu"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          required
        />
        <textarea placeholder="Bản dịch tiếng Việt (chỉ admin)" value={bodyVi} maxLength={4000} onChange={(e) => setBodyVi(e.target.value)} />
        <button className="primary-button">Thêm mẫu</button>
      </form>
      {templates.map((t) => (
        <div className="settings-row" key={t._id}>
          {editing === t._id ? <form className="template-edit-form" onSubmit={(event) => {
            event.preventDefault();
            void runGlobalMutation(() => updateMessageTemplate(t._id, { ...editDraft, bodyVi: editDraft.bodyVi }), { success: "Đã cập nhật mẫu tin." }).then(() => { setEditing(null); refresh(); }).catch(() => undefined);
          }}>
            <input aria-label="Tên mẫu sửa" value={editDraft.name} onChange={(event) => setEditDraft({ ...editDraft, name: event.target.value })} required />
            <select aria-label="Kênh mẫu sửa" value={editDraft.channel} onChange={(event) => setEditDraft({ ...editDraft, channel: event.target.value as "instagram" | "whatsapp" })}><option value="instagram">Instagram</option><option value="whatsapp">WhatsApp</option></select>
            <textarea aria-label="Nội dung mẫu sửa" value={editDraft.body} onChange={(event) => setEditDraft({ ...editDraft, body: event.target.value })} required />
            <textarea aria-label="Bản dịch tiếng Việt sửa (chỉ admin)" value={editDraft.bodyVi} maxLength={4000} onChange={(event) => setEditDraft({ ...editDraft, bodyVi: event.target.value })} />
            <div><button className="primary-button">Lưu sửa</button><button type="button" className="outline-button" onClick={() => setEditing(null)}>Hủy</button></div>
          </form> : <div>
            <strong>
              {t.name} · {t.channel === "instagram" ? "Instagram" : "WhatsApp"}
            </strong>
            <small>
              {t.body} · Dùng {t.usageCount} · Phản hồi {t.replyCount}
            </small>
          </div>}
          <div className="template-row-actions">
            <button className="outline-button" onClick={() => setPreview(t)}>Xem</button>
            <button className="outline-button" onClick={() => { setEditing(t._id); setEditDraft({ name: t.name, channel: t.channel, body: t.body, bodyVi: t.bodyVi ?? "" }); }}>Sửa</button>
          <button
            className="outline-button"
            onClick={() =>
              void runGlobalMutation(() => updateMessageTemplate(t._id, { active: !t.active }), { success: "Đã cập nhật mẫu tin." }).then(
                refresh,
              ).catch(() => undefined)
            }
          >
            {t.active ? "Tắt mẫu" : "Bật mẫu"}
          </button>
          </div>
        </div>
      ))}
      {preview && <div className="template-preview-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setPreview(null); }}>
        <section className="template-preview-modal" role="dialog" aria-modal="true" aria-labelledby="template-preview-title">
          <header className="template-preview-header"><div><h2 id="template-preview-title">{preview.name}</h2><p>{preview.channel === "instagram" ? "Instagram" : "WhatsApp"} · {preview.active ? "Đang bật" : "Đang tắt"}</p></div><button type="button" className="outline-button" onClick={() => setPreview(null)}>Đóng</button></header>
          <div className="template-preview-content"><h3>Nội dung tiếng Anh</h3><p>{preview.renderedBody ?? preview.body}</p><h3>Bản dịch tiếng Việt (chỉ admin)</h3><p>{preview.bodyVi?.trim() || "Chưa có bản dịch"}</p></div>
        </section>
      </div>}
    </section>
  );
}

function ContactInfoSettings({ value, canEdit, onSave }: {
  value: { websiteUrl?: string; instagramUrl?: string; whatsappNumber?: string };
  canEdit: boolean;
  onSave: (value: { websiteUrl: string; instagramUrl: string; whatsappNumber: string }) => Promise<void>;
}) {
  const [draft, setDraft] = useState({ websiteUrl: value.websiteUrl ?? "", instagramUrl: value.instagramUrl ?? "", whatsappNumber: value.whatsappNumber ?? "" });
  useEffect(() => setDraft({ websiteUrl: value.websiteUrl ?? "", instagramUrl: value.instagramUrl ?? "", whatsappNumber: value.whatsappNumber ?? "" }), [value.websiteUrl, value.instagramUrl, value.whatsappNumber]);
  return <section className="screen-card contact-info-settings">
    <h2>Thông tin liên hệ</h2>
    <p className="subtle">Thông tin này tự gắn vào cuối nội dung tiếng Anh của mọi mẫu tin.</p>
    <form className="contact-info-form" onSubmit={(event) => { event.preventDefault(); void onSave({ websiteUrl: draft.websiteUrl.trim(), instagramUrl: draft.instagramUrl.trim(), whatsappNumber: draft.whatsappNumber.trim() }); }}>
      <label>Website<input type="url" value={draft.websiteUrl} readOnly={!canEdit} maxLength={500} placeholder="https://example.com" onChange={(event) => setDraft({ ...draft, websiteUrl: event.target.value })} /></label>
      <label>Instagram<input type="url" value={draft.instagramUrl} readOnly={!canEdit} maxLength={500} placeholder="https://instagram.com/yourbrand" onChange={(event) => setDraft({ ...draft, instagramUrl: event.target.value })} /></label>
      <label>WhatsApp<input type="tel" value={draft.whatsappNumber} readOnly={!canEdit} maxLength={40} placeholder="+1 555 123 4567" onChange={(event) => setDraft({ ...draft, whatsappNumber: event.target.value })} /></label>
      {canEdit ? <button className="primary-button" type="submit">Lưu</button> : <p className="subtle">Chỉ admin được chỉnh sửa.</p>}
    </form>
  </section>;
}

function CatalogSettings({
  settings,
  onSave,
}: {
  settings: Record<string, Record<string, unknown>>;
  onSave: (key: string, value: Record<string, unknown>) => Promise<void>;
}) {
  const catalogs = [
    { key: "markets", title: "Thị trường", defaults: [] },
    { key: "sources", title: "Nguồn khách", defaults: [] },
    { key: "customerTypes", title: "Loại khách", defaults: ["Salon", "Nhà cung cấp", "Thợ nối tóc", "Khác"] },
    { key: "lostReasons", title: "Lý do Không thành", defaults: ["Không phản hồi", "Không có nhu cầu", "Giá không phù hợp", "Đã có nhà cung cấp", "Sai đối tượng", "Khác"] },
    { key: "dncReasons", title: "Lý do Không liên hệ", defaults: ["Khách yêu cầu không liên hệ", "Thông tin không phù hợp", "Khác"] },
  ];
  return <section className="screen-card catalog-settings">
    <div className="catalog-settings__intro">
      <h2>Danh mục dùng trong quy trình</h2>
      <p>Quản lý các lựa chọn dùng trong hồ sơ khách hàng và quy trình chăm sóc. Mỗi dòng là một mục riêng.</p>
    </div>
    <div className="catalog-editors">
      {catalogs.map(({ key, title, defaults }) => <CatalogEditor key={key} settingKey={key} title={title} initial={(settings[key]?.items as string[] | undefined) ?? defaults} onSave={onSave} />)}
    </div>
  </section>;
}

function CatalogEditor({
  settingKey,
  title,
  initial,
  onSave,
}: {
  settingKey: string;
  title: string;
  initial: string[];
  onSave: (key: string, value: Record<string, unknown>) => Promise<void>;
}) {
  const [text, setText] = useState(initial.join("\n"));
  useEffect(() => setText(initial.join("\n")), [initial]);
  return <label className="catalog-editor">
    <span className="catalog-editor__title">{title}</span>
    <textarea rows={7} value={text} onChange={(event) => setText(event.target.value)} aria-label={title} />
    <small>Mỗi mục trên một dòng. Các mục trùng sẽ được gộp khi lưu.</small>
    <button type="button" className="outline-button" onClick={() => void onSave(settingKey, { items: [...new Set(text.split("\n").map((item) => item.trim()).filter(Boolean))] })}>Lưu danh mục</button>
  </label>;
}

function NoteForm({ onSave }: { onSave: (body: string) => Promise<void> }) {
  const [body, setBody] = useState("");
  return (
    <form
      className="note-form"
      onSubmit={(e) => {
        e.preventDefault();
        void onSave(body).then(() => setBody("")).catch(() => undefined);
      }}
    >
      <textarea
        placeholder="Ghi chú dùng chung cho bot"
        value={body}
        onChange={(e) => setBody(e.target.value)}
        required
      />
      <button className="primary-button">Lưu ghi chú</button>
    </form>
  );
}
