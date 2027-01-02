"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AppShell } from "../../components/app-shell";
import { useSession } from "../../components/session-context";
import { request } from "../../lib/api";
import { categoryLabel } from "../../lib/presentation";
import { todayInVietnam } from "../../lib/sales-tracking";
import { SalesControls } from "../../components/sales-controls";
import { SharedDatePicker } from "../../components/shared-date-picker";
import { isLatestSalesTrackingRequest } from "../../lib/shared-popup-state.mjs";

type Stat = {
  userId: string;
  name: string;
  keyDisabled?: boolean;
  allKeysDisabled?: boolean;
  quotaUsed: number;
  quotaLimit: number;
  holding: number;
  contacted: number;
  outbound: number;
  customersReplied: number;
  replyRate: number | null;
  interested: number;
  won: number;
  wonValue: number;
  wonValueByCurrency?: Record<string, number>;
  lost: number;
  skipped: number;
  droppedBeforeMessage: number;
  caring: number;
};

type Payload = {
  items?: Record<string, any>[];
  total?: number;
  page?: number;
  pageSize?: number;
  startIndex?: number;
  current?: Record<string, any>[];
  held?: Record<string, any>[];
  queues?: {
    userId: string;
    name: string;
    remaining?: number;
    limit?: number;
    leads: Record<string, any>[];
  }[];
  note?: string;
};

type Tab = "upcoming" | "queue" | "contacted" | "controls";
type DataTab = Exclude<Tab, "controls">;
type TabCounts = Record<DataTab, number>;

const STATUSES: Record<string, string> = {
  new: "Mới",
  contacted: "Đã liên hệ",
  replied: "Đã phản hồi",
  interested: "Quan tâm",
  won: "Thành công",
  lost: "Không thành",
  skipped: "Bỏ qua",
};

function dayOffset(day: string, offset: number) {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function formatDate(value?: string | Date, withTime = false) {
  if (!value) return "—";
  const parts = new Intl.DateTimeFormat("vi-VN", {
    timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric",
    ...(withTime ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" as const } : {}),
  }).formatToParts(new Date(value));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const date = `${get("day")}/${get("month")}/${get("year")}`;
  return withTime ? `${date} ${get("hour")}:${get("minute")}` : date;
}

function contactingSales(row: Record<string, any>) {
  if (row.contacted_by_label === "Admin" || row.contacted_by === "admin") {
    return "Admin";
  }
  if (row.contacted_by_unknown || (!row.contacted_by && row.contacted_at)) {
    return "Không rõ";
  }
  return row.contacted_by_label ?? row.contacted_by ?? "—";
}

function toInputDate(value: string) {
  const [year, month, day] = value.split("-");
  return `${day}/${month}/${year}`;
}

function fromInputDate(value: string) {
  const match = value.trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!match) return "";
  const [, day, month, year] = match;
  const candidate = new Date(
    Date.UTC(Number(year), Number(month) - 1, Number(day)),
  );
  if (
    candidate.getUTCDate() !== Number(day) ||
    candidate.getUTCMonth() + 1 !== Number(month)
  )
    return "";
  return `${year}-${month}-${day}`;
}

function dateInputError(value: string) {
  return !value.trim() || !fromInputDate(value) ? "Ngày không hợp lệ. Dùng dd/mm/yyyy." : "";
}

function combinedStats(stats: Stat[]): Stat {
  const sum = (key: keyof Stat) =>
    stats.reduce((total, item) => total + Number(item[key] || 0), 0);
  const contacted = sum("contacted");
  const replies = sum("customersReplied");
  return {
    userId: "",
    name: "Tất cả sales",
    quotaUsed: sum("quotaUsed"),
    quotaLimit: sum("quotaLimit"),
    holding: sum("holding"),
    contacted,
    outbound: sum("outbound"),
    customersReplied: replies,
    replyRate: contacted ? Math.round((replies * 100) / contacted) : null,
    interested: sum("interested"),
    won: sum("won"),
    wonValue: sum("wonValue"),
    wonValueByCurrency: stats.reduce<Record<string, number>>((totals, stat) => {
      for (const [currency, value] of Object.entries(stat.wonValueByCurrency ?? { USD: stat.wonValue })) {
        totals[currency] = (totals[currency] ?? 0) + value;
      }
      return totals;
    }, {}),
    lost: sum("lost"),
    skipped: sum("skipped"),
    droppedBeforeMessage: sum("droppedBeforeMessage"),
    caring: sum("caring"),
  };
}

export default function SalesTrackingPage() {
  const session = useSession();
  const isSales = session?.role === "sales_lead";
  const isAdmin = session?.role === "admin";
  const canChooseSales = !isSales;
  const today = todayInVietnam();
  const [tab, setTab] = useState<Tab>("upcoming");
  const [stats, setStats] = useState<Stat[]>([]);
  const [selected, setSelected] = useState("");
  const [contactedSales, setContactedSales] = useState("");
  const [rows, setRows] = useState<Payload>({ items: [] });
  const [tabCounts, setTabCounts] = useState<TabCounts>({
    upcoming: 0,
    queue: 0,
    contacted: 0,
  });
  const [queueUser, setQueueUser] = useState("");
  const [from, setFrom] = useState(dayOffset(today, -6));
  const [to, setTo] = useState(today);
  const [fromText, setFromText] = useState(toInputDate(dayOffset(today, -6)));
  const [toText, setToText] = useState(toInputDate(today));
  const [status, setStatus] = useState("");
  const [channel, setChannel] = useState("");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [error, setError] = useState("");
  const [updatedAt, setUpdatedAt] = useState(new Date());
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [statsLoading, setStatsLoading] = useState(true);
  const loadRequestId = useRef(0);
  const [, setMinute] = useState(0);
  const dateError = dateInputError(fromText) || dateInputError(toText);
  const draftFrom = fromInputDate(fromText);
  const draftTo = fromInputDate(toText);
  const spanDays = draftFrom && draftTo ? (Date.parse(`${draftTo}T00:00:00Z`) - Date.parse(`${draftFrom}T00:00:00Z`)) / 86400000 + 1 : 0;
  const invalidRange = Boolean(!dateError && (draftFrom > draftTo || spanDays > 366));
  const rangeErrorText = draftFrom > draftTo ? "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc." : spanDays > 366 ? "Khoảng thời gian tối đa 366 ngày." : "";
  const queueLeads = useMemo(
    () => [
      ...new Map(
        (rows.queues ?? [])
          .flatMap((queue) => queue.leads)
          .map((lead) => [String(lead._id), lead]),
      ).values(),
    ],
    [rows.queues],
  );

  const query = useMemo(
    () =>
      new URLSearchParams({
        from,
        to,
        ...(selected || contactedSales
          ? { userId: selected || contactedSales }
          : {}),
        ...(status ? { status } : {}),
        ...(channel ? { channel } : {}),
        ...(search.trim() ? { q: search.trim() } : {}),
        page: String(page),
      }).toString(),
    [from, to, selected, contactedSales, status, channel, search, page],
  );

  const load = useCallback(async () => {
    const requestId = ++loadRequestId.current;
    if (tab === "controls") return;
    if (dateError || invalidRange) {
      setStatsLoading(false);
      setError(dateError || "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc.");
      return;
    }
    setStatsLoading(true);
    setError("");
    try {
      const summaryQuery = new URLSearchParams({ from, to });
      const queueUserId = queueUser || selected;
      const queueCountRequest = request<Payload>(
        `/api/sales-tracking/queue${queueUserId ? `?userId=${encodeURIComponent(queueUserId)}` : ""}`,
      );
      const contactedCountQuery = new URLSearchParams(query);
      contactedCountQuery.set("page", "1");
      contactedCountQuery.set("pageSize", "1");
      const [summary, upcomingCount, queueCount, contactedCount, result] =
        await Promise.all([
          request<{ items?: Stat[] }>(
            `/api/sales-tracking/summary?${summaryQuery}`,
          ),
          request<Payload>("/api/sales-tracking/upcoming?page=1&pageSize=1"),
          queueCountRequest,
          request<Payload>(
            `/api/sales-tracking/contacted?${contactedCountQuery}`,
          ),
          tab === "upcoming"
            ? request<Payload>(`/api/sales-tracking/upcoming?page=${page}`)
            : tab === "queue"
              ? queueCountRequest
              : request<Payload>(`/api/sales-tracking/contacted?${query}`),
        ]);
      if (!isLatestSalesTrackingRequest(requestId, loadRequestId.current)) return;
      setStats(summary.items ?? []);
      setStatsLoading(false);
      setTabCounts({
        upcoming: upcomingCount.total ?? 0,
        queue:
          (queueCount.held?.length ?? 0) + (queueCount.current?.length ?? 0),
        contacted: contactedCount.total ?? 0,
      });
      setRows(result);
      setUpdatedAt(new Date());
    } catch {
      if (isLatestSalesTrackingRequest(requestId, loadRequestId.current)) {
        setError("Không tải được dữ liệu · Kiểm tra kết nối rồi thử lại.");
        setStatsLoading(false);
      }
    }
  }, [from, to, fromText, toText, dateError, selected, tab, page, queueUser, query, invalidRange]);

  useEffect(() => {
    void load();
  }, [load]);
  useEffect(() => {
    const timer = window.setInterval(
      () => setMinute((value) => value + 1),
      60_000,
    );
    return () => window.clearInterval(timer);
  }, []);

  function chooseRange(
    range: "today" | "yesterday" | "week" | "month" | "thisMonth",
  ) {
    let start = today;
    let end = today;
    if (range === "yesterday") start = end = dayOffset(today, -1);
    if (range === "week") start = dayOffset(today, -6);
    if (range === "month") start = dayOffset(today, -29);
    if (range === "thisMonth") start = `${today.slice(0, 7)}-01`;
    setFrom(start);
    setTo(end);
    setFromText(toInputDate(start));
    setToText(toInputDate(end));
    setPage(1);
  }

  function syncDate(which: "from" | "to", value: string) {
    const nextFromText = which === "from" ? value : fromText;
    const nextToText = which === "to" ? value : toText;
    setFromText(nextFromText);
    setToText(nextToText);
    const nextFrom = fromInputDate(nextFromText);
    const nextTo = fromInputDate(nextToText);
    if (nextFrom && nextTo && nextFrom <= nextTo && (Date.parse(`${nextTo}T00:00:00Z`) - Date.parse(`${nextFrom}T00:00:00Z`)) / 86400000 + 1 <= 366) {
      setFrom(nextFrom);
      setTo(nextTo);
    }
    setPage(1);
    const days = nextFrom && nextTo ? (Date.parse(`${nextTo}T00:00:00Z`) - Date.parse(`${nextFrom}T00:00:00Z`)) / 86400000 + 1 : 0;
    const rangeError = nextFrom && nextTo && nextFrom > nextTo ? "Ngày bắt đầu phải trước hoặc bằng ngày kết thúc." : days > 366 ? "Khoảng thời gian tối đa 366 ngày." : "";
    setError(dateInputError(nextFromText) || dateInputError(nextToText) || rangeError);
  }

  async function exportCsv() {
    const response = await fetch(
      `/backend/api/sales-tracking/contacted.csv?${query}`,
      { credentials: "include" },
    );
    if (!response.ok) return;
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sales-tracking_${from.replaceAll("-", "")}_${to.replaceAll("-", "")}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  const cardStats = canChooseSales ? [combinedStats(stats), ...stats] : stats;
  return (
    <AppShell
      title="Theo dõi Sales"
      heading={
        <div className="sales-tracking__header">
          <div>
            <p className="sales-tracking__eyebrow">THEO DÕI TIẾP CẬN</p>
            <h1>Theo dõi Sales</h1>
            <p className="sales-tracking__subtitle">
              Chỉ để xem. Nhận khách, nhắn tin và đổi trạng thái vẫn làm ở màn
              Khách hàng.
            </p>
          </div>
          <div className="sales-tracking__refresh">
            <span>Cập nhật lúc {formatDate(updatedAt, true)}</span>
            <button type="button" onClick={() => void load()}>
              ⟳ Làm mới
            </button>
          </div>
        </div>
      }
    >
      <main className="sales-tracking">
        <section
          className="sales-tracking__stats"
          aria-label="Thống kê theo sales"
        >
          <div className="sales-tracking__section-heading">
            <h2>Thống kê theo sales</h2>
            <span>
              Hạn mức, đang giữ: hôm nay · Số khác: {formatDate(from)} –{" "}
              {formatDate(to)} · giờ VN
            </span>
            {canChooseSales && (
              <small>Bấm vào thẻ để lọc 3 tab theo sales đó</small>
            )}
          </div>
          <div className="sales-tracking__shared-datebar">
            <strong>Khoảng thống kê · giờ VN</strong>
            <div className="sales-tracking__quick">{([ ["today", "Hôm nay"], ["yesterday", "Hôm qua"], ["week", "7 ngày"], ["month", "30 ngày"], ["thisMonth", "Tháng này"] ] as const).map(([value, label]) => <button type="button" key={value} onClick={() => chooseRange(value)}>{label}</button>)}</div>
            <SharedDatePicker label="Từ ngày" value={draftFrom} onChange={(iso) => syncDate("from", toInputDate(iso))} />
            <SharedDatePicker label="Đến ngày" value={draftTo} onChange={(iso) => syncDate("to", toInputDate(iso))} />
            {(dateError || invalidRange) && <p className="sales-tracking__date-error">{dateError || rangeErrorText}</p>}
          </div>
          <div className="sales-tracking__cards">
            {statsLoading ? <p role="status">Đang cập nhật thống kê…</p> : cardStats.map((stat) => (
              <StatCard
                key={stat.userId || "all"}
                stat={stat}
                selected={Boolean(stat.userId) && selected === stat.userId}
                interactive={canChooseSales}
                onClick={() => {
                  setSelected(stat.userId);
                  setContactedSales("");
                  setQueueUser(stat.userId);
                  setPage(1);
                }}
              />
            ))}
          </div>
          <div className="sales-tracking__selection">
            {selected ? (
              <>
                Đang lọc theo:{" "}
                <strong>
                  {stats.find((item) => item.userId === selected)?.name ??
                    "Sales"}
                </strong>{" "}
                <button
                  onClick={() => {
                    setSelected("");
                    setContactedSales("");
                    setQueueUser("");
                  }}
                >
                  ×
                </button>{" "}
                <button
                  onClick={() => {
                    setSelected("");
                    setContactedSales("");
                    setQueueUser("");
                  }}
                >
                  Tất cả sales
                </button>
              </>
            ) : (
              <>
                Đang xem:{" "}
                <strong>
                  {isSales
                    ? (stats[0]?.name ?? "Sales của tôi")
                    : "Tất cả sales"}
                </strong>
              </>
            )}
            {tab === "upcoming" && selected && (
              <span>Tab 1 là danh sách chung: không đổi theo sales</span>
            )}
          </div>
        </section>

        <nav className="sales-tracking__tabs" aria-label="Các tab Theo dõi Sales">
          {(
            [
              ["upcoming", "Sắp vào hàng đợi"],
              ["queue", "Trong hàng đợi"],
              ["contacted", "Sales đã tiếp cận"],
            ] as const
          ).map(([key, label]) => (
            <button
              type="button"
              key={key}
              className={tab === key ? "active" : ""}
              onClick={() => {
                setTab(key);
                setPage(1);
              }}
            >
              <span className="sales-tracking__tab-label">{label}</span>
              <span>{tabCounts[key]}</span>
            </button>
          ))}
          {isAdmin && (
            <button
              type="button"
              key="controls"
              className={tab === "controls" ? "active" : ""}
              aria-current={tab === "controls" ? "page" : undefined}
              onClick={() => setTab("controls")}
            >
              <span className="sales-tracking__tab-label">Bật/tắt Sales</span>
            </button>
          )}
        </nav>

        {isAdmin && tab === "controls" && <SalesControls />}

        {tab !== "controls" && tab === "contacted" && (
          <>
            <div className="sales-tracking__shared-datebar" aria-label="Khoảng thống kê tab 3">
              <strong>Khoảng thống kê · giờ VN</strong>
              <div className="sales-tracking__quick">{([ ["today", "Hôm nay"], ["yesterday", "Hôm qua"], ["week", "7 ngày"], ["month", "30 ngày"], ["thisMonth", "Tháng này"] ] as const).map(([value, label]) => <button type="button" key={value} onClick={() => chooseRange(value)}>{label}</button>)}</div>
              <SharedDatePicker label="Từ ngày" value={draftFrom} onChange={(iso) => syncDate("from", toInputDate(iso))} />
              <SharedDatePicker label="Đến ngày" value={draftTo} onChange={(iso) => syncDate("to", toInputDate(iso))} />
              {(dateError || invalidRange) && <p className="sales-tracking__date-error">{dateError || rangeErrorText}</p>}
            </div>
            <div className="sales-tracking__datebar">
              <label className="sales-tracking__search">
                Tìm tên khách
                <input
                  value={search}
                  onChange={(event) => {
                    setSearch(event.target.value);
                    setPage(1);
                  }}
                  placeholder="Tìm tên khách…"
                />
              </label>
              <button
                type="button"
                className="sales-tracking__filter-toggle"
                onClick={() => setFiltersOpen(!filtersOpen)}
              >
                Bộ lọc ({Number(Boolean(status)) + Number(Boolean(channel))})
              </button>
            </div>

            <div
              className={`sales-tracking__filters ${filtersOpen ? "is-open" : ""}`}
            >
              {canChooseSales && (
                <label>
                  Sales tiếp cận
                  <select
                    value={selected || contactedSales}
                    disabled={Boolean(selected)}
                    onChange={(event) => {
                      setContactedSales(event.target.value);
                      setPage(1);
                    }}
                  >
                    <option value="">Tất cả sales</option>
                    <option value="admin">Admin</option>
                    {stats.map((stat) => (
                      <option key={stat.userId} value={stat.userId}>
                        {stat.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <label>
                Trạng thái hiện tại
                <select
                  value={status}
                  onChange={(event) => {
                    setStatus(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Mọi trạng thái</option>
                  {Object.entries(STATUSES)
                    .filter(([key]) => key !== "new")
                    .map(([key, label]) => (
                      <option key={key} value={key}>
                        {label}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Kênh
                <select
                  value={channel}
                  onChange={(event) => {
                    setChannel(event.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Mọi kênh</option>
                  <option value="instagram">Instagram</option>
                  <option value="whatsapp">WhatsApp</option>
                </select>
              </label>
              {isAdmin && (
                <button type="button" onClick={() => void exportCsv()}>
                  ⇩ Xuất CSV
                </button>
              )}
            </div>
            <p className="sales-tracking__note">
              Lead được tính là sales đã tiếp cận khi sales đổi trạng thái lead
              khỏi Mới lần đầu. Lọc theo ngày tiếp cận trong khoảng {toInputDate(from)} –{" "}
              {toInputDate(to)} (giờ VN); đổi tiếp sang trạng thái khác không làm đổi
              ngày tiếp cận. Admin đổi trạng thái thì Sales tiếp cận hiện Admin
              và lead không tính vào thẻ sales nào.
            </p>
          </>
        )}

        {tab === "queue" && (
          <div className="sales-tracking__queue-heading">
            <h2>
              Đang giữ (chuẩn bị nhắn){" "}
              <small>{rows.held?.length ?? 0} khách</small>
            </h2>
          </div>
        )}

        {tab !== "controls" && error && (
          <div className="sales-tracking__error" role="alert">
            {error}{" "}
            <button type="button" onClick={() => void load()}>
              Thử lại
            </button>
          </div>
        )}
        {tab !== "controls" && tab === "upcoming" && (
          <>
            <p className="sales-tracking__note">
              {rows.note ??
                "Ngày dự kiến là ước tính; thứ hạng tính trên danh sách đủ điều kiện."}
            </p>
            <Rows rows={rows.items ?? []} kind="upcoming" />
          </>
        )}
        {tab !== "controls" && tab === "queue" && (
          <>
            <Rows rows={rows.held ?? []} kind="held" />
            <div className="sales-tracking__queue-heading">
              <h2 className="sales-tracking__queue-title">Hàng đợi hiện tại</h2>
              {!isSales && (
                <label>
                  Chọn sales
                  <select
                    aria-label="Chọn sales cho hàng đợi"
                    value={queueUser || selected}
                    onChange={(event) => setQueueUser(event.target.value)}
                  >
                    <option value="">Tất cả sales</option>
                    {stats.map((stat) => (
                      <option key={stat.userId} value={stat.userId}>
                        {stat.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>
            <p className="sales-tracking__note">
              Danh sách lấy trực tiếp từ cùng hàng đợi hiện tại của từng Sales;
              chế độ Tất cả sales gộp và bỏ khách trùng.
            </p>
            <Rows rows={queueLeads} kind="queue" />
          </>
        )}
        {tab === "contacted" && (
          <Rows rows={rows.items ?? []} kind="contacted" />
        )}
        {tab !== "controls" && tab !== "queue" && (
          <div className="sales-tracking__pagination">
            <span>
              Hiển thị{" "}
              {rows.items?.length ? (rows.startIndex ?? (page - 1) * (rows.pageSize ?? 30)) + 1 : 0}–
              {(rows.startIndex ?? (page - 1) * (rows.pageSize ?? 30)) + (rows.items?.length ?? 0)} /{" "}
              {rows.total ?? 0}
            </span>
            <button disabled={page <= 1} onClick={() => setPage(page - 1)}>
              Trước
            </button>
            <span>Trang {page}</span>
            <button
              disabled={page * (rows.pageSize ?? 30) >= (rows.total ?? 0)}
              onClick={() => setPage(page + 1)}
            >
              {tab === "upcoming" ? "Xem thêm" : "Tiếp"}
            </button>
          </div>
        )}
        {tab !== "controls" && tab !== "queue" && (rows.items?.length ?? 0) === 0 && !error && (
          <div className="sales-tracking__empty">
            {tab === "upcoming"
              ? "Không có lead sắp vào hàng đợi."
              : "Không có khách nào khớp bộ lọc. Thử mở rộng khoảng ngày hoặc bỏ bớt bộ lọc."}
          </div>
        )}
      </main>
    </AppShell>
  );
}

function formatWonValue(stat: Stat) {
  const totals = stat.wonValueByCurrency ?? { USD: stat.wonValue };
  return Object.entries(totals)
    .filter(([, value]) => value !== 0)
    .map(([currency, value]) => {
      const amount = Number(value).toLocaleString("en-US", {
        minimumFractionDigits: Number.isInteger(Number(value)) ? 0 : 2,
        maximumFractionDigits: 2,
      });
      return currency.toUpperCase() === "USD" ? `$${amount}` : `${amount} ${currency.toUpperCase()}`;
    })
    .join(" · ") || "$0";
}

function StatCard({
  stat,
  selected,
  interactive,
  onClick,
}: {
  stat: Stat;
  selected: boolean;
  interactive: boolean;
  onClick: () => void;
}) {
  const Tag = interactive ? "button" : "article";
  return (
    <Tag
      type={interactive ? "button" : undefined}
      className={`sales-tracking__card ${selected ? "is-selected" : ""} ${stat.keyDisabled ? "is-key-disabled" : ""}`}
      onClick={interactive ? onClick : undefined}
    >
      <b>{stat.name}</b>
      <div className="sales-tracking__quota">
        <span>Hạn mức hôm nay</span>
        <strong>{stat.keyDisabled ? "—" : <>{stat.quotaUsed}<small>/{stat.quotaLimit}</small></>}</strong>
      </div>
      {stat.keyDisabled && <span className="sales-tracking__disabled-badge">Đã tắt</span>}
      {stat.allKeysDisabled && <span className="sales-tracking__disabled-note">Key bot đã tắt</span>}
      <div className="sales-tracking__quota-track" aria-hidden="true">
        <span
          style={{
            width: `${Math.min(100, (stat.quotaUsed / Math.max(1, stat.quotaLimit)) * 100)}%`,
          }}
        />
      </div>
      <div className="sales-tracking__stat-grid">
        <StatValue label="Đang giữ" value={stat.holding} />
        <StatValue label="Nhắn lần đầu" value={stat.contacted} />
        <StatValue label="Tổng tin gửi" value={stat.outbound} />
        <StatValue label="Khách đã phản hồi" value={stat.customersReplied} />
        <StatValue
          label="Tỷ lệ phản hồi"
          value={stat.replyRate === null ? "—" : `${stat.replyRate}%`}
        />
        <StatValue label="Quan tâm" value={stat.interested} />
        <StatValue
          label="Thành công"
          value={`${stat.won} · ${formatWonValue(stat)}`}
        />
        <StatValue label="Không thành" value={stat.lost} />
        <StatValue label="Bỏ qua" value={stat.skipped} />
      </div>
      <footer>
        <span>
          Bỏ trước khi nhắn: <strong>{stat.droppedBeforeMessage}</strong>
        </span>
        <span>
          Đang chăm sóc: <strong>{stat.caring}</strong>
        </span>
      </footer>
      {selected && (
        <small className="sales-tracking__selected-label">✓ Đang lọc</small>
      )}
    </Tag>
  );
}

function StatValue({
  label,
  value,
}: {
  label: string;
  value: string | number;
}) {
  return (
    <div>
      <small>{label}</small>
      <strong>{value}</strong>
    </div>
  );
}

function Rows({
  rows,
  kind,
}: {
  rows: Record<string, any>[];
  kind: "upcoming" | "held" | "queue" | "contacted";
}) {
  const contacted = kind === "contacted";
  const upcoming = kind === "upcoming";
  const held = kind === "held";
  const labels = contacted
    ? [
        "Khách hàng",
        "Điểm",
        "Kênh",
        "Tin gửi/nhận",
        "Giá trị đơn",
        "Sales tiếp cận",
        "Sales phụ trách hiện tại",
        "Ngày tiếp cận",
        "Trạng thái hiện tại",
        "Hoạt động gần nhất",
      ]
    : upcoming
      ? [
          "Thứ hạng",
          "Khách hàng",
          "Điểm",
          "Thị trường",
          "Kênh có",
          "Ngày vào hệ thống",
          "Dự kiến vào hàng đợi",
        ]
      : held
        ? [
            "Khách hàng",
            "Điểm",
            "Thị trường",
            "Sales giữ",
            "Nhận lúc",
            "Tình trạng",
            "Còn lại trước khi tự nhả",
          ]
        : [
            "Vị trí",
            "Khách hàng",
            "Điểm",
            "Thị trường",
            "Kênh có",
            "Ngày vào hệ thống",
            "Tình trạng",
          ];

  return (
    <>
      <MobileRows rows={rows} kind={kind} />
      <div
        className={`sales-tracking__table-wrap${contacted ? " is-contacted" : ""}`}
      >
        <table className={`sales-tracking__table is-${kind}`}>
          <thead>
            <tr>
              {labels.map((label) => (
                <th key={label}>{label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const remaining = row.holdUntil
                ? Math.max(0, new Date(row.holdUntil).getTime() - Date.now())
                : 0;
              return (
                <tr
                  key={row._id}
                  onClick={() => {
                    window.location.assign(`/leads/${row._id}`);
                  }}
                >
                  {upcoming && <td data-label="Thứ hạng">{row.rank}</td>}
                  {kind === "queue" && (
                    <td data-label="Vị trí">{rows.indexOf(row) + 1}</td>
                  )}
                  <td data-label="Khách hàng">
                    <Link
                      href={`/leads/${row._id}`}
                      onClick={(event) => event.stopPropagation()}
                    >
                      {row.businessName}
                    </Link>
                    {(row.customerType || row.type) && (
                      <small>
                        {categoryLabel(row.type || row.customerType)}
                      </small>
                    )}
                  </td>
                  {contacted && (
                    <>
                      <td data-label="Điểm">
                        {row.potentialScore ?? row.score ?? "—"}
                      </td>
                      <td data-label="Kênh">
                        {(row.contactedChannels ?? [])
                          .map((channel: string) =>
                            channel === "instagram"
                              ? "IG"
                              : channel === "whatsapp"
                                ? "WhatsApp"
                                : channel,
                          )
                          .join(" · ") || "—"}
                      </td>
                      <td data-label="Tin gửi/nhận">
                        {row.messageCounts?.outbound ?? 0} /{" "}
                        {row.messageCounts?.inbound ?? 0}
                      </td>
                      <td data-label="Giá trị đơn">
                        {row.status === "won" && row.orderValue != null
                          ? formatOrderValue(row.orderValue, row.orderCurrency)
                          : "—"}
                      </td>
                      <td data-label="Sales tiếp cận">
                        {row.contacted_by_label === "Admin" ||
                        row.contacted_by === "admin" ? (
                          <span className="sales-tracking__admin">
                            AD · Admin
                          </span>
                        ) : (
                          contactingSales(row)
                        )}
                      </td>
                      <td data-label="Sales phụ trách hiện tại">
                        {row.ownerLabel ??
                          (row.ownerId ? row.ownerId : "— Chưa có")}
                      </td>
                      <td data-label="Ngày tiếp cận">
                        {formatDate(row.contacted_at, true)}
                      </td>
                      <td data-label="Trạng thái hiện tại">
                        <span
                          className={`sales-tracking__status status-${row.status}`}
                        >
                          {STATUSES[row.status] ?? row.status}
                        </span>
                      </td>
                      <td data-label="Hoạt động gần nhất">
                        {formatDate(row.lastActivityAt, true)}
                      </td>
                    </>
                  )}
                  {upcoming && (
                    <>
                      <td data-label="Điểm">
                        {row.potentialScore ?? row.score ?? "—"}
                      </td>
                      <td data-label="Thị trường">
                        {[row.city, row.market ?? row.country]
                          .filter(Boolean)
                          .join(", ") || "—"}
                      </td>
                      <td data-label="Kênh có">
                        {[
                          row.instagramUrl ? "IG" : "",
                          row.whatsapp || row.whatsappE164 ? "WhatsApp" : "",
                          row.phone ? "SĐT" : "",
                          row.website ? "Website" : "",
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </td>
                      <td data-label="Ngày vào hệ thống">
                        {formatDate(row.createdAt)}
                        <small>Đã chờ {row.waitingDays ?? 0} ngày</small>
                      </td>
                      <td data-label="Dự kiến vào hàng đợi">
                        {formatDate(row.projectedAt)}
                        <small>Ước tính</small>
                      </td>
                    </>
                  )}
                  {(held || kind === "queue") && (
                    <>
                      <td data-label="Điểm">
                        {row.potentialScore ?? row.score ?? "—"}
                      </td>
                      <td data-label="Thị trường">
                        {[row.city, row.market ?? row.country]
                          .filter(Boolean)
                          .join(", ") || "—"}
                      </td>
                    </>
                  )}
                  {held && (
                    <>
                      <td data-label="Sales giữ">{row.holdByLabel ?? "—"}</td>
                      <td data-label="Nhận lúc">
                        {formatDate(row.holdClaimedAt, true)}
                      </td>
                      <td data-label="Tình trạng">
                        <span className="sales-tracking__status status-contacted">
                          Đang giữ · chuẩn bị nhắn
                        </span>
                      </td>
                      <td
                        data-label="Còn lại trước khi tự nhả"
                        className={remaining < 7200000 ? "urgent" : ""}
                      >
                        còn {Math.floor(remaining / 3600000)}h{" "}
                        {Math.floor((remaining % 3600000) / 60000)}p
                        {remaining < 7200000 && (
                          <small>Sắp tự nhả về Mới</small>
                        )}
                      </td>
                    </>
                  )}
                  {kind === "queue" && (
                    <>
                      <td data-label="Kênh có">
                        {[
                          row.instagramUrl ? "IG" : "",
                          row.whatsapp || row.whatsappE164 ? "WhatsApp" : "",
                          row.phone ? "SĐT" : "",
                          row.website ? "Website" : "",
                        ]
                          .filter(Boolean)
                          .join(" · ") || "—"}
                      </td>
                      <td data-label="Ngày vào hệ thống">
                        {formatDate(row.createdAt)}
                        <small>Đã chờ {row.waitingDays ?? 0} ngày</small>
                      </td>
                      <td data-label="Tình trạng">
                        <span className="sales-tracking__status status-new">
                          Mới · chưa ai giữ
                        </span>
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

function MobileRows({ rows, kind }: { rows: Record<string, any>[]; kind: string }) {
  const channels = (values: string[] = []) => values.map((value) => value === "instagram" ? "IG" : value === "whatsapp" ? "WhatsApp" : value).join(" · ") || "—";
  return (
    <div className="sales-tracking__contacted-cards">
      {rows.map((row, index) => {
        const fields: [string, any][] = [];
        const holdRemaining = row.holdUntil
          ? Math.max(0, new Date(row.holdUntil).getTime() - Date.now())
          : 0;
        if (kind === "contacted") {
          fields.push(
            ["Sales tiếp cận", contactingSales(row)],
            ["Sales phụ trách", row.ownerLabel ?? row.ownerId ?? "— Chưa có"],
            ["Ngày tiếp cận", formatDate(row.contacted_at, true)],
            ["Trạng thái", STATUSES[row.status] ?? row.status],
            ["Hoạt động gần nhất", formatDate(row.lastActivityAt, true)],
            ["Điểm", row.potentialScore ?? row.score ?? "—"],
            ["Kênh", channels(row.contactedChannels)],
            ["Tin gửi/nhận", `${row.messageCounts?.outbound ?? 0} / ${row.messageCounts?.inbound ?? 0}`],
            [
              "Giá trị đơn",
              row.status === "won" && row.orderValue != null
                ? formatOrderValue(row.orderValue, row.orderCurrency)
                : "—",
            ],
          );
        } else {
          if (kind === "upcoming") fields.push(["Thứ hạng", row.rank]);
          if (kind === "queue") fields.push(["Vị trí", index + 1]);
          fields.push(
            ["Điểm", row.potentialScore ?? row.score ?? "—"],
            ["Thị trường", [row.city, row.market ?? row.country].filter(Boolean).join(", ") || "—"],
            ["Kênh có", [row.instagramUrl && "IG", (row.whatsapp || row.whatsappE164) && "WhatsApp", row.phone && "SĐT", row.website && "Website"].filter(Boolean).join(" · ") || "—"],
          );
          if (kind !== "held") {
            fields.push(["Ngày vào hệ thống", `${formatDate(row.createdAt)} · Đã chờ ${row.waitingDays ?? 0} ngày`]);
          }
          if (kind === "upcoming") {
            fields.push(["Dự kiến vào hàng đợi", `${formatDate(row.projectedAt)} · Ước tính`]);
          } else if (kind === "queue") {
            fields.push(["Tình trạng", "Mới · chưa ai giữ"]);
          } else {
            fields.push(
              ["Sales giữ", row.holdByLabel ?? "—"],
              ["Nhận lúc", formatDate(row.holdClaimedAt, true)],
              ["Tình trạng", "Đang giữ · chuẩn bị nhắn"],
              [
                "Còn lại trước khi tự nhả",
                <span className={holdRemaining < 7200000 ? "urgent" : ""}>
                  còn {Math.floor(holdRemaining / 3600000)}h {Math.floor((holdRemaining % 3600000) / 60000)}p
                  {holdRemaining < 7200000 && <small>Sắp tự nhả về Mới</small>}
                </span>,
              ],
            );
          }
        }
        return (
          <Link className="sales-tracking__contacted-card" href={`/leads/${row._id}`} key={row._id}>
            <strong>{row.businessName}</strong>
            {(row.customerType || row.type) && <small className="sales-tracking__contacted-type">{categoryLabel(row.type || row.customerType)}</small>}
            {fields.map(([label, value]) => <span key={label}><b>{label}</b><span>{value}</span></span>)}
          </Link>
        );
      })}
    </div>
  );
}

function formatOrderValue(value: number, currency?: string) {
  const amount = Number(value).toLocaleString("en-US", {
    minimumFractionDigits: Number.isInteger(Number(value)) ? 0 : 2,
    maximumFractionDigits: 2,
  });
  return !currency || currency.toUpperCase() === "USD" ? `$${amount}` : `${amount} ${currency.toUpperCase()}`;
}
