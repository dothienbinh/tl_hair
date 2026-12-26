"use client";
import { useEffect, useId, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { formatReportDate, maskReportDate, parseReportDate } from "../lib/report-date";
import { sharedPopupCoordinator } from "../lib/shared-popup-state.mjs";

type CalendarMonth = { year: number; month: number };

export function SharedCalendar({ value, month, onMonthChange, onSelect, min, max }: {
  value?: string;
  month: CalendarMonth;
  onMonthChange: (month: CalendarMonth) => void;
  onSelect: (value: string) => void;
  min?: string;
  max?: string;
}) {
  const first = new Date(Date.UTC(month.year, month.month, 1));
  const offset = (first.getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(month.year, month.month + 1, 0)).getUTCDate();
  const cells = Array.from({ length: offset + count }, (_, index) => index < offset ? null : index - offset + 1);
  const shift = (delta: number) => {
    const next = new Date(Date.UTC(month.year, month.month + delta, 1));
    onMonthChange({ year: next.getUTCFullYear(), month: next.getUTCMonth() });
  };
  return <>
    <div className="report-calendar__header">
      <button type="button" aria-label="Tháng trước" onClick={() => shift(-1)}><ChevronLeft size={16} /></button>
      <strong>{new Intl.DateTimeFormat("vi-VN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(month.year, month.month, 1)))}</strong>
      <button type="button" aria-label="Tháng sau" onClick={() => shift(1)}><ChevronRight size={16} /></button>
    </div>
    <div className="report-calendar__grid">
      {["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((day) => <span className="report-calendar__weekday" key={day}>{day}</span>)}
      {cells.map((day, index) => {
        if (day === null) return <span key={`blank-${index}`} />;
        const iso = `${month.year}-${String(month.month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const disabled = Boolean((min && iso < min) || (max && iso > max));
        return <button type="button" key={day} disabled={disabled} aria-pressed={value === iso} onClick={() => onSelect(iso)}>{day}</button>;
      })}
    </div>
  </>;
}

export function SharedDatePicker({ label, value, onChange, min, max }: { label: string; value: string; onChange: (value: string) => void; min?: string; max?: string }) {
  const pickerId = useId();
  const rootRef = useRef<HTMLSpanElement>(null);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState<CalendarMonth>(() => {
    const initial = value ? new Date(`${value}T00:00:00Z`) : new Date();
    return { year: initial.getUTCFullYear(), month: initial.getUTCMonth() };
  });
  const [draft, setDraft] = useState(formatReportDate(value));
  useEffect(() => { setDraft(formatReportDate(value)); }, [value]);
  useEffect(() => sharedPopupCoordinator.subscribe((activeId) => {
    if (activeId !== pickerId) setOpen(false);
  }), [pickerId]);
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        sharedPopupCoordinator.close(pickerId);
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        sharedPopupCoordinator.close(pickerId);
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, pickerId]);
  const choose = (iso: string) => {
    if ((min && iso < min) || (max && iso > max)) return;
    onChange(iso);
    setDraft(formatReportDate(iso));
    sharedPopupCoordinator.close(pickerId);
    setOpen(false);
  };
  return <label className="report-date-field">{label}<span className="report-date-control" ref={rootRef}>
    <input aria-label={label} inputMode="numeric" placeholder="dd/mm/yyyy" value={draft || formatReportDate(value)} onChange={(event) => {
      const next = maskReportDate(event.target.value); setDraft(next);
      const parsed = parseReportDate(next);
      if (parsed && (!min || parsed >= min) && (!max || parsed <= max)) onChange(parsed);
    }} />
    <button className="report-calendar-toggle" type="button" aria-label={`Mở lịch ${label.toLowerCase()}`} aria-expanded={open} onClick={() => {
      const nextOpen = !open;
      if (nextOpen) {
        const selected = parseReportDate(draft) || value;
        const date = selected ? new Date(`${selected}T00:00:00Z`) : new Date();
        setMonth({ year: date.getUTCFullYear(), month: date.getUTCMonth() });
      }
      if (nextOpen) sharedPopupCoordinator.open(pickerId);
      else sharedPopupCoordinator.close(pickerId);
      setOpen(nextOpen);
    }}><CalendarDays size={16} /></button>
    {open && <div className="report-calendar" role="dialog" aria-label={`Lịch ${label.toLowerCase()}`}><SharedCalendar value={value} month={month} onMonthChange={setMonth} onSelect={choose} min={min} max={max} /></div>}
  </span></label>;
}
