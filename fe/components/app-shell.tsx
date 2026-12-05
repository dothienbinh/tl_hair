"use client";

import {
  ChevronsUpDown,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Settings,
  Users,
  Send,
  History,
  BarChart3 as ChartIcon,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { getFollowUpsDue, logout } from "../lib/api";
import { APP_TZ, initials } from "../lib/presentation";
import { readLastLeadsListUrl, subscribeToLastLeadsListUrl } from "../lib/leads-list-url";
import { useSession } from "./session-context";

type PageHeader = { title: string; actions?: ReactNode; heading?: ReactNode; eyebrow?: string };
type ShellContextValue = { setHeader: (header: PageHeader) => void };
const ShellContext = createContext<ShellContextValue | null>(null);

const nav = [
  {
    href: "/",
    icon: LayoutDashboard,
    label: "Tổng quan",
    roles: ["admin", "sales_lead", "lead_finder", "viewer"],
  },
  {
    href: "/leads",
    icon: Users,
    label: "Khách hàng",
    roles: ["admin", "sales_lead", "lead_finder", "viewer"],
  },
  {
    href: "/outreach",
    icon: Send,
    label: "Tiếp cận",
    roles: ["admin", "sales_lead", "viewer"],
    count: true,
  },
  {
    href: "/crawl-history",
    icon: History,
    label: "Lịch sử crawl",
    roles: ["admin", "sales_lead", "lead_finder", "viewer"],
  },
  {
    href: "/assets",
    icon: ImageIcon,
    label: "Khu lưu trữ",
    roles: ["admin", "sales_lead", "viewer"],
  },
  {
    href: "/reports",
    icon: ChartIcon,
    label: "Báo cáo",
    roles: ["admin", "reporter", "sales_lead", "viewer"],
  },
  { href: "/settings", icon: Settings, label: "Cài đặt", roles: ["admin"] },
];

const roleLabels: Record<string, string> = {
  admin: "Quản trị",
  sales_lead: "Sales & CSKH",
  lead_finder: "Tìm khách",
  viewer: "Chỉ xem",
  reporter: "Báo cáo",
};

export function AppShell({
  title,
  actions,
  children,
  heading,
  eyebrow,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  backHref?: string;
  actions?: ReactNode;
  eyebrow?: string;
  heading?: ReactNode;
}) {
  const shellContext = useContext(ShellContext);
  if (shellContext) {
    return <NestedAppShell context={shellContext} title={title} actions={actions} heading={heading} eyebrow={eyebrow}>{children}</NestedAppShell>;
  }
  return <ShellFrame title={title} actions={actions} heading={heading} eyebrow={eyebrow}>{children}</ShellFrame>;
}

function NestedAppShell({
  context,
  title,
  actions,
  heading,
  eyebrow,
  children,
}: PageHeader & { context: ShellContextValue; children: ReactNode }) {
  useLayoutEffect(() => {
    context.setHeader({ title, actions, heading, eyebrow });
  }, [context, title, actions, heading, eyebrow]);
  return <>{children}</>;
}

function ShellFrame({
  title: initialTitle,
  actions: initialActions,
  heading: initialHeading,
  eyebrow: initialEyebrow,
  children,
}: PageHeader & { children: ReactNode }) {
  const pathname = usePathname();
  const session = useSession();
  const [pageHeader, setPageHeader] = useState<PageHeader>({
    title: initialTitle,
    actions: initialActions,
    heading: initialHeading,
    eyebrow: initialEyebrow,
  });
  const [menuOpen, setMenuOpen] = useState(false);
  const [pendingHref, setPendingHref] = useState<string | null>(null);
  const [dueCount, setDueCount] = useState<number>();
  const [leadsListUrl, setLeadsListUrl] = useState("/leads");
  const menuRef = useRef<HTMLDivElement>(null);
  const links = nav.filter(
    (item) => !session || item.roles.includes(session.role),
  );
  const shellContext = useMemo(() => ({ setHeader: setPageHeader }), []);

  useEffect(() => {
    if (pendingHref && (pathname === pendingHref || pathname.startsWith(`${pendingHref}/`))) {
      setPendingHref(null);
    }
  }, [pathname, pendingHref]);
  useEffect(() => {
    const update = () => setLeadsListUrl(readLastLeadsListUrl());
    update();
    return subscribeToLastLeadsListUrl(update);
  }, []);
  const todayLabel = new Intl.DateTimeFormat("vi-VN", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    timeZone: APP_TZ,
  }).format(new Date());

  useEffect(() => {
    if (!session || session.role === "reporter") return;
    void getFollowUpsDue()
      .then((result) =>
        setDueCount(result.today.length + result.overdue.length),
      )
      .catch(() => setDueCount(0));
  }, [session]);

  useEffect(() => {
    if (!menuOpen) return;
    function onPointer(event: MouseEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") setMenuOpen(false);
    }
    window.addEventListener("mousedown", onPointer);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onPointer);
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

  async function signOut() {
    await logout().catch(() => undefined);
    window.location.assign("/login");
  }

  function active(href: string) {
    if (pendingHref) return pendingHref.split("?")[0] === href.split("?")[0];
    if (href === "/") return pathname === "/";
    if (href.startsWith("/leads"))
      return pathname.startsWith("/leads") || pathname.startsWith("/imports");
    return pathname === href || pathname.startsWith(`${href}/`);
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <Link className="sidebar__brand" href="/">
          <img src="/logo-icon.svg" alt="" />
          <b>TL HAIR</b>
        </Link>
        <nav className="sidebar__nav">
          {links.map((item) => {
            const Icon = item.icon;
            const href = item.label === "Khách hàng" ? leadsListUrl : item.href;
            return (
              <Link
                className={`nav-item ${active(item.href) ? "is-active" : ""}`}
                href={href}
                scroll={item.label === "Khách hàng" ? false : undefined}
                prefetch
                onClick={() => setPendingHref(item.href)}
                key={item.label}
              >
                <Icon size={18} strokeWidth={1.75} />
                <span>{item.label}</span>
                {item.count && dueCount !== undefined && dueCount > 0 && (
                  <em className="nav-item__count">{dueCount}</em>
                )}
              </Link>
            );
          })}
        </nav>
        <div className="sidebar__footer" ref={menuRef}>
          {menuOpen && (
            <div className="menu" role="menu">
              <button
                className="menu__item"
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  window.location.assign("/change-password");
                }}
              >
                Đổi mật khẩu
              </button>
              <button
                className="menu__item menu__item--danger"
                type="button"
                role="menuitem"
                onClick={() => void signOut()}
              >
                <LogOut size={16} /> Đăng xuất
              </button>
            </div>
          )}
          <button
            className="user-btn"
            type="button"
            aria-expanded={menuOpen}
            aria-haspopup="menu"
            onClick={() => setMenuOpen((open) => !open)}
          >
            <span className="avatar avatar--gold">
              {initials(session?.name ?? "TL")}
            </span>
            <div>
              {session?.name ?? "TL Hair"}
              <small>{roleLabels[session?.role ?? ""] ?? session?.email}</small>
            </div>
            <ChevronsUpDown size={16} />
          </button>
        </div>
      </aside>
      <main className="main" data-scroll="page">
        <header
          className="page-header"
          style={
            pageHeader.heading
              ? { flexDirection: "column", alignItems: "stretch", gap: 4 }
              : undefined
          }
        >
          {pageHeader.heading ?? (
            <>
              <h1 className="page-title">{pageHeader.title}</h1>
              {pathname === "/" && (
                <span className="page-subtitle">{todayLabel}</span>
              )}
              <span className="spacer" />
              {pageHeader.actions}
            </>
          )}
        </header>
        <ShellContext.Provider value={shellContext}>{children}</ShellContext.Provider>
      </main>
    </div>
  );
}
