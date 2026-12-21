"use client";

import { useEffect, useState } from "react";
import { getSalesActive, updateSalesActive } from "../lib/api";

export function SalesControls() {
  const [salesActive, setSalesActive] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [salesActiveSaving, setSalesActiveSaving] = useState(false);
  const [turnOffConfirm, setTurnOffConfirm] = useState(false);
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
    if (salesActive) {
      setTurnOffConfirm(true);
      return;
    }
    saveSalesActive(true);
  }

  function saveSalesActive(next: boolean) {
    setSalesActiveSaving(true);
    updateSalesActive(next)
      .then(({ salesActive: current, releasedCount }) => {
        setSalesActive(current);
        setMessage(next ? "" : `Đã tắt Sales và thu hồi ${releasedCount ?? 0} khách về kho chung.`);
      })
      .catch(() => setMessage("Không cập nhật được trạng thái Sales."))
      .finally(() => {
        setSalesActiveSaving(false);
        setTurnOffConfirm(false);
      });
  }

  return (
    <div className="sales-controls">
      {message && <p className="notice" role="status">{message}</p>}
      <section className="screen-card sales-active-setting">
        <div>
          <h2>Sales hoạt động</h2>
          <p>{salesActive ? "Đang bật — sales làm việc bình thường. Tắt Sales sẽ thu hồi khách sales đang giữ/được giao về kho chung." : "Đang tắt — sales đang tạm dừng. Khách sales đang giữ/được giao đã được thu hồi về kho chung."}</p>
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
      {turnOffConfirm && (
        <div className="confirm-overlay" role="presentation">
          <section className="confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="release-sales-title">
            <h2 id="release-sales-title">Tắt Sales?</h2>
            <p>Tắt sales sẽ thu hồi toàn bộ khách sales đang giữ/được giao về kho chung</p>
            <div className="confirm-actions">
              <button type="button" className="outline-button" onClick={() => setTurnOffConfirm(false)}>Hủy</button>
              <button type="button" className="danger-button" disabled={salesActiveSaving} onClick={() => saveSalesActive(false)}>Xác nhận tắt Sales</button>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
