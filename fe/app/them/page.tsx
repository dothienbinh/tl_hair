"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { AppShell } from "../../components/app-shell";
import { useSession } from "../../components/session-context";
import { logout } from "../../lib/api";
import { canAccessNav, type NavHref } from "../../lib/nav-permissions";

const items: { href: string; label: string; note?: string }[] = [
  { href: "/reports", label: "Báo cáo" },
  { href: "/mau-tin", label: "Mẫu tin" },
  { href: "/assets", label: "Khu lưu trữ" },
  { href: "/crawl-history", label: "Lịch sử crawl" },
  { href: "/settings", label: "Cài đặt" },
  { href: "/cai-dat-gia", label: "Cài đặt giá", note: "Dùng trên máy tính" },
];

export default function MorePage() {
  const session = useSession();
  const router = useRouter();
  const visible = items.filter((item) => canAccessNav(session?.role ?? "", item.href as NavHref));
  return <AppShell title="Thêm"><div className="page-content more-screen">
    {visible.map((item) => <Link className="more-screen__item" href={item.href} key={item.href}><span>{item.label}</span>{item.note && <small>{item.note}</small>}<b aria-hidden="true">›</b></Link>)}
    <Link className="more-screen__item" href="/change-password"><span>Đổi mật khẩu</span><b aria-hidden="true">›</b></Link>
    <button className="more-screen__logout" onClick={async () => { await logout().catch(() => undefined); router.replace("/login"); }}>Đăng xuất</button>
  </div></AppShell>;
}
