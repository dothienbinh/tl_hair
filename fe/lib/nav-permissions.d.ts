export type AppRole = "admin" | "sales_lead" | "lead_finder" | "viewer" | "reporter";
export type NavHref = "/" | "/leads" | "/bao-gia" | "/crawl-history" | "/assets" | "/reports" | "/settings" | "/cai-dat-gia";
export const NAV_ROLE_PERMISSIONS: Record<NavHref, readonly AppRole[]>;
export function canAccessNav(role: string | undefined, href: NavHref): boolean;
