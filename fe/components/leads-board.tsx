"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { getLeads, runAction, type Lead } from "../lib/api";
import { formatNumber, initials } from "../lib/presentation";
import { AppShell } from "./app-shell";
import { EmptyState, Pagination, SectionTitle, StatusBadge, Toast } from "./ui";

export function LeadsBoard() {
  const [leads, setLeads] = useState<Lead[]>([]);
  const [isDemo, setIsDemo] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [notice, setNotice] = useState("");
  const [demoNoticeDismissed, setDemoNoticeDismissed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [page, setPage] = useState(1);
  const pageSize = 30;
  const load = useCallback(async () => {
    const result = await getLeads();
    setLeads(result.data);
    setIsDemo(result.isDemo);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const filtered = useMemo(
    () =>
      leads
        .filter((lead) => {
          const matchesSearch =
            `${lead.businessName} ${lead.country} ${lead.city} ${lead.type}`
              .toLowerCase()
              .includes(query.toLowerCase());
          return matchesSearch && (status === "all" || lead.status === status);
        })
        .sort((a, b) => (b.score ?? 0) - (a.score ?? 0)),
    [leads, query, status],
  );
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageLeads = filtered.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  async function runCrawl() {
    setBusy(true);
    try {
      const result = await runAction<{ imported: number; existingLeads?: number; totalFound?: number }>("/leads/crawl", "POST", {});
      await load();
      setNotice(
        result.imported
          ? `Crawl thành công: ${result.imported} khách hàng mới, ${result.existingLeads ?? 0} khách hàng đã có.`
          : `Crawl thành công: không có khách hàng mới, ${result.existingLeads ?? result.totalFound ?? 0} kết quả đã có trong hệ thống.`,
      );
    } catch {
      setNotice("Không thể crawl data hãy kiểm tra lại env và các dữ liệu liên quan");
    } finally {
      setBusy(false);
    }
  }
  async function score() {
    const leadIds = pageLeads.filter((lead) => lead.status === "new").map((lead) => lead._id);
    if (!leadIds.length) {
      setNotice("Trang hiện tại không có lead mới để chấm điểm.");
      return;
    }
    setBusy(true);
    try {
      const result = await runAction<{ scored: number }>("/leads/score", "POST", { leadIds });
      setNotice(`Đã chấm điểm ${result.scored} lead mới đang hiển thị.`);
      await load();
    } catch {
      setNotice("Không thể chạy AI scoring.");
    } finally {
      setBusy(false);
    }
  }
  async function sendToOutreach(lead: Lead) {
    setBusy(true);
    try {
      await runAction(`/leads/${lead._id}/send-to-outreach`);
      await load();
      setNotice("Đã dùng AI chấm điểm và đưa khách vào danh sách Nhắn tin thủ công.");
    } catch {
      setNotice("Không thể đưa khách vào Nhắn tin. Hãy kiểm tra API NestJS.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <AppShell
      eyebrow="Khách hàng tiềm năng"
      title="Quản lý lead (Khách hàng tiềm năng)"
    >
      <div className="page-content">
        <Toast message={notice || (isDemo && !demoNoticeDismissed ? "Đang hiển thị dữ liệu mẫu. Nest API chưa phản hồi." : "")} onClose={() => { setNotice(""); setDemoNoticeDismissed(true); }} />
        <section className="panel toolbar-panel">
          <div className="toolbar-copy">
            <span className="eyebrow">KHO DỮ LIỆU</span>
            <strong>
              {formatNumber(leads.length)} doanh nghiệp trong hệ thống
            </strong>
          </div>
          <div className="toolbar-actions">
            <a className="outline-button" href="/crawl-history">Lịch sử crawl</a>
            <button className="outline-button" disabled={busy || !pageLeads.some((lead) => lead.status === "new")} onClick={score}>
              ✦ AI chấm điểm trang này
            </button>
            <button
              className="primary-button"
              disabled={busy}
              onClick={runCrawl}
            >
              {busy ? "Đang xử lý…" : "＋ Tìm lead mới"}
            </button>
          </div>
        </section>
        <section className="panel list-panel">
          <SectionTitle
            title="Danh sách khách hàng"
            hint="Ưu tiên theo điểm AI và mức độ sẵn sàng mua hàng"
          />
          <div className="filters">
            <label className="search-input">
              <span>⌕</span>
              <input
                value={query}
                onChange={(event) => { setQuery(event.target.value); setPage(1); }}
                placeholder="Tìm tên, thành phố, thị trường…"
              />
            </label>
            <select
              value={status}
              onChange={(event) => { setStatus(event.target.value); setPage(1); }}
            >
              <option value="all">Tất cả trạng thái</option>
              <option value="new">Lead mới</option>
              <option value="qualified">Đã chấm điểm</option>
              <option value="drafted">Đã soạn tin</option>
              <option value="approved">Đã duyệt</option>
              <option value="contacted">Đã gửi</option>
              <option value="replied">Đã phản hồi</option>
              <option value="interested">Quan tâm</option>
            </select>
          </div>
          {filtered.length ? (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>STT</th>
                    <th>DOANH NGHIỆP</th>
                    <th>THỊ TRƯỜNG</th>
                    <th>PHÂN LOẠI AI</th>
                    <th>ĐIỂM</th>
                    <th>TRẠNG THÁI</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {pageLeads.map((lead, index) => (
                    <tr key={lead._id}>
                      <td>{(currentPage - 1) * pageSize + index + 1}</td>
                      <td>
                        <span className="lead-name">
                          <span className="avatar lead-avatar">
                            {initials(lead.businessName)}
                          </span>
                          <span>
                            <strong>{lead.businessName}</strong>
                            <small>
                              {lead.phone ||
                                lead.website ||
                                lead.instagramUrl ||
                                "Chưa có liên hệ"}
                            </small>
                          </span>
                        </span>
                      </td>
                      <td>
                        {lead.city ? `${lead.city}, ` : ""}
                        {lead.country || "—"}
                      </td>
                      <td>{lead.type || "Chưa phân loại"}</td>
                      <td>
                        <span className="score">{lead.score ?? 0}</span>
                      </td>
                      <td>
                        <StatusBadge status={lead.status} />
                      </td>
                      <td><div className="lead-row-actions"><a className="row-link" href={`/leads/${encodeURIComponent(lead._id)}`}>Chi tiết</a>{["qualified", "drafted", "approved", "contacted", "replied", "interested", "converted"].includes(lead.status) ? (
                        <a className="row-link" href={`/outreach?leadId=${encodeURIComponent(lead._id)}`}>Nhắn tin</a>
                      ) : (
                        <button className="outline-button" disabled={busy} onClick={() => sendToOutreach(lead)}>
                          {busy ? "Đang xử lý…" : "Đưa sang tin nhắn"}
                        </button>
                      )}</div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              title="Không tìm thấy lead"
              body="Đổi bộ lọc hoặc chạy tìm lead mới từ Google Maps."
            />
          )}
          {filtered.length > 0 && <Pagination page={currentPage} pageSize={pageSize} total={filtered.length} onPageChange={setPage} />}
        </section>
      </div>
    </AppShell>
  );
}
