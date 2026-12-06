export type AppRole = "admin" | "sales_lead" | "lead_finder" | "viewer" | "reporter";
export type NavHref = "/" | "/leads" | "/crawl-history" | "/assets" | "/reports" | "/settings";
export const NAV_ROLE_PERMISSIONS: Record<NavHref, readonly AppRole[]>;
export function canAccessNav(role: string | undefined, href: NavHref): boolean;
