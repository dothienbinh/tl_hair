"use client";

import {
  ChevronsUpDown,
  Image as ImageIcon,
  LayoutDashboard,
  LogOut,
  Settings,
  Users,
  History,
  BarChart3 as ChartIcon,
  Activity,
  Calculator,
  Tag,
  MessageSquareText,
  MoreHorizontal,
} from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { logout } from "../lib/api";
import { APP_TZ, initials } from "../lib/presentation";
import { readLastLeadsListUrl, subscribeToLastLeadsListUrl } from "../lib/leads-list-url";
import { useSession } from "./session-context";
import { VpnStatusControl } from "./vpn-status-control";
import { canAccessNav, type NavHref } from "../lib/nav-permissions";

type PageHeader = { title: string; actions?: ReactNode; heading?: ReactNode; eyebrow?: string };
type ShellContextValue = { setHeader: (header: PageHeader) => void };
const ShellContext = createContext<ShellContextValue | null>(null);

const nav = [
  {
    href: "/",
    icon: LayoutDashboard,
    label: "Tổng quan",
  },
  {
    href: "/leads",
    icon: Users,
    label: "Khách hàng",
  },
  { href: "/theo-doi-sales", icon: Activity, label: "Theo dõi Sales" },
  { href: "/bao-gia", icon: Calculator, label: "Báo giá" },
  { href: "/mau-tin", icon: MessageSquareText, label: "Mẫu tin" },
  {
    href: "/crawl-history",
    icon: History,
    label: "Lịch sử crawl",
  },
  {
    href: "/assets",
    icon: ImageIcon,
    label: "Khu lưu trữ",
  },
  {
    href: "/reports",
    icon: ChartIcon,
    label: "Báo cáo",
  },
  { href: "/settings", icon: Settings, label: "Cài đặt" },
  { href: "/cai-dat-gia", icon: Tag, label: "Cài đặt giá" },
];

const roleLabels: Record<string, string> = {
  admin: "Quản trị",
  sales_lead: "Kinh doanh",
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
  salesTraining,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  backHref?: string;
  actions?: ReactNode;
  eyebrow?: string;
  heading?: ReactNode;
  salesTraining?: boolean;
}) {
  const shellContext = useContext(ShellContext);
  if (shellContext) {
    return <NestedAppShell context={shellContext} title={title} actions={actions} heading={heading} eyebrow={eyebrow}>{children}</NestedAppShell>;
  }
  return <ShellFrame title={title} actions={actions} heading={heading} eyebrow={eyebrow} salesTraining={salesTraining}>{children}</ShellFrame>;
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
  salesTraining = false,
  children,
}: PageHeader & { children: ReactNode; salesTraining?: boolean }) {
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
  const [leadsListUrl, setLeadsListUrl] = useState("/leads");
  const menuRef = useRef<HTMLDivElement>(null);
  const links = nav.filter((item) => salesTraining
    ? ["/bao-gia", "/mau-tin"].includes(item.href)
    : !session || canAccessNav(session.role, item.href as NavHref));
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
          className={`page-header${pageHeader.heading ? " page-header--detail" : ""}`}
          style={
            pageHeader.heading
              ? { flexDirection: "column", alignItems: "stretch", gap: 4 }
              : undefined
          }
        >
          {pageHeader.heading ?? (
            <>
              <div className="page-header__title-group">
                {pageHeader.eyebrow && <span className="page-header__eyebrow">{pageHeader.eyebrow}</span>}
                <h1 className="page-title">{pageHeader.title}</h1>
              </div>
              {pathname === "/" && (
                <span className="page-subtitle">{todayLabel}</span>
              )}
              <span className="spacer" />
              {pageHeader.actions}
            </>
          )}
          {session && <VpnStatusControl />}
        </header>
        <ShellContext.Provider value={shellContext}>{children}</ShellContext.Provider>
      </main>
      <nav className="mobile-tabbar" aria-label="Điều hướng chính">
        {(salesTraining ? [
          { href: "/bao-gia", label: "Báo giá", icon: Calculator },
          { href: "/mau-tin", label: "Mẫu tin", icon: MessageSquareText },
          { href: "/them", label: "Thêm", icon: MoreHorizontal },
        ] : session?.role === "admin" ? [
          { href: "/", label: "Tổng quan", icon: LayoutDashboard },
          { href: "/theo-doi-sales", label: "Theo dõi", icon: Activity },
          { href: "/reports", label: "Báo cáo", icon: ChartIcon },
          { href: leadsListUrl, activeHref: "/leads", label: "Khách hàng", icon: Users },
          { href: "/them", label: "Thêm", icon: MoreHorizontal },
        ] : [
          { href: "/", label: "Tổng quan", icon: LayoutDashboard },
          { href: leadsListUrl, activeHref: "/leads", label: "Khách hàng", icon: Users },
          { href: "/bao-gia", label: "Báo giá", icon: Calculator },
          { href: "/theo-doi-sales", label: "Theo dõi", icon: Activity },
          { href: "/them", label: "Thêm", icon: MoreHorizontal },
        ]).filter((item) => salesTraining || item.href === "/them" || canAccessNav(session?.role ?? "", (item.activeHref ?? item.href) as NavHref)).map((item) => {
          const Icon = item.icon;
          const isActive = item.href === "/them" ? pathname === "/them" || pathname === "/change-password" || links.some((link) => link.href !== "/" && pathname.startsWith(link.href)) && !["/leads", "/bao-gia", "/theo-doi-sales"].some((href) => pathname.startsWith(href)) : active(item.activeHref ?? item.href);
          return <Link key={item.label} href={item.href} className={`mobile-tabbar__item${isActive ? " is-active" : ""}`} aria-current={isActive ? "page" : undefined}><Icon size={22} strokeWidth={1.8}/><span>{item.label}</span></Link>;
        })}
      </nav>
    </div>
  );
}
