"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import { runMutation, type MutationToastOptions, type ToastNotice } from "../lib/toast-feedback";
import { Toast } from "./ui";

type ToastContextValue = {
  notify: (message: string, kind?: ToastNotice["kind"]) => void;
  runMutation: <T>(mutation: () => Promise<T>, options: MutationToastOptions<T>) => Promise<T>;
};
const ToastContext = createContext<ToastContextValue | null>(null);
let nextId = 0;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [notices, setNotices] = useState<ToastNotice[]>([]);
  const notify = useCallback((message: string, kind: ToastNotice["kind"] = "success") => {
    const id = ++nextId;
    setNotices((current) => [...current, { id, message, kind }].slice(-3));
  }, []);
  useEffect(() => {
    const onToast = (event: Event) => {
      const detail = (event as CustomEvent<{ message?: unknown; kind?: unknown }>).detail;
      if (typeof detail?.message === "string" && (detail.kind === "success" || detail.kind === "error")) notify(detail.message, detail.kind);
    };
    window.addEventListener("tlhair:toast", onToast);
    return () => window.removeEventListener("tlhair:toast", onToast);
  }, [notify]);
  const run = useCallback(<T,>(mutation: () => Promise<T>, options: MutationToastOptions<T>) =>
    runMutation(mutation, options, ({ message, kind }) => notify(message, kind)), [notify]);
  const value = useMemo(() => ({ notify, runMutation: run }), [notify, run]);
  return <ToastContext.Provider value={value}>
    {children}
    <div className="toast-stack" aria-label="Thông báo" aria-relevant="additions">
      {notices.map((notice) => <ToastItem key={notice.id} notice={notice} onClose={() => setNotices((items) => items.filter((item) => item.id !== notice.id))} />)}
    </div>
  </ToastContext.Provider>;
}

function ToastItem({ notice, onClose }: { notice: ToastNotice; onClose: () => void }) {
  return <Toast message={notice.message} variant={notice.kind === "error" ? "red" : "green"} duration={notice.kind === "error" ? 6000 : 3000} onClose={onClose} />;
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be used inside ToastProvider");
  return context;
}
