"use client";

import { useEffect, useState } from "react";
import { getSalesActive, releaseAllSalesLeads, updateSalesActive } from "../lib/api";

export function SalesControls() {
  const [salesActive, setSalesActive] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [salesActiveSaving, setSalesActiveSaving] = useState(false);
  const [releaseConfirm, setReleaseConfirm] = useState(false);
  const [releaseSaving, setReleaseSaving] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    getSalesActive()
      .then(({ salesActive: current }) => {
        setSalesActive(current);
        setLoaded(true);
      })
      .catch(() => setMessage("Không tải được trạng thái Sales."))
  }, []);

  function toggleSales() {
    const next = !salesActive;
    setSalesActiveSaving(true);
    updateSalesActive(next)
      .then(({ salesActive: current }) => {
        setSalesActive(current);
        setMessage("");
      })
      .catch(() => setMessage("Không cập nhật được trạng thái Sales."))
      .finally(() => setSalesActiveSaving(false));
  }

  function releaseSalesLeads() {
    setReleaseSaving(true);
    releaseAllSalesLeads()
      .then(({ releasedCount }) => setMessage(`Đã thu hồi ${releasedCount} khách về kho chung.`))
      .catch(() => setMessage("Không thu hồi được khách Sales."))
      .finally(() => {
        setReleaseSaving(false);
        setReleaseConfirm(false);
      });
  }

  return (
    <div className="sales-controls">
      {message && <p className="notice" role="status">{message}</p>}
      <section className="screen-card sales-active-setting">
        <div>
          <h2>Sales hoạt động</h2>
          <p>{salesActive ? "Đang bật — sales làm việc bình thường" : "Đang tắt — sales đang tạm dừng"}</p>
        </div>
        <button
          type="button"
          className={`sales-active-toggle${salesActive ? " is-on" : ""}`}
          role="switch"
          aria-checked={salesActive}
          aria-label="Sales hoạt động"
          disabled={!loaded || salesActiveSaving}
          onClick={toggleSales}
        >
          <span />{salesActive ? "Bật" : "Tắt"}
        </button>
      </section>
      <section className="screen-card sales-active-setting">
        <div>
          <h2>Thu hồi hết khách của sales</h2>
          <p>Trả khách được giao hoặc đang giữ về kho chung. Không đổi trạng thái hay lịch sử.</p>
        </div>
        <button type="button" className="outline-button" disabled={!loaded || releaseSaving} onClick={() => setReleaseConfirm(true)}>
          Thu hồi khách
        </button>
      </section>
      {releaseConfirm && (
        <div className="confirm-overlay" role="presentation">
          <section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="release-sales-title">
            <h2 id="release-sales-title">Thu hồi hết khách của sales?</h2>
            <p>Mọi khách đang được giao hoặc giữ bởi Sales sẽ về kho chung.</p>
            <div className="confirm-actions">
              <button type="button" className="outline-button" onClick={() => setReleaseConfirm(false)}>Hủy</button>
              <button type="button" className="danger-button" disabled={releaseSaving} onClick={releaseSalesLeads}>Xác nhận thu hồi</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
