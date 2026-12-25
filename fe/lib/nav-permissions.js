// Keep page access aligned with backend @Roles decorators:
// /reports: be/src/reports/reports.controller.ts ReportsController;
// /crawl-history: be/src/system-record/system-record.controller.ts listCrawls;
// /assets: be/src/assets/assets.controller.ts AssetsController;
// /settings: admin-only endpoints in be/src/auth/users.controller.ts and
// be/src/auth/api-keys.controller.ts used by the settings screen.
const NAV_ROLE_PERMISSIONS = {
  "/": ["admin", "sales_lead", "lead_finder", "viewer"],
  "/leads": ["admin", "sales_lead", "lead_finder", "viewer"],
  "/bao-gia": ["admin", "sales_lead", "viewer"],
  "/mau-tin": ["admin", "sales_lead", "viewer"],
  "/crawl-history": ["admin", "sales_lead", "lead_finder", "viewer"],
  "/assets": ["admin", "sales_lead", "viewer"],
  "/reports": ["admin", "reporter"],
  "/theo-doi-sales": ["admin", "viewer", "sales_lead"],
  "/settings": ["admin", "sales_lead", "viewer"],
  "/cai-dat-gia": ["admin"],
};

function canAccessNav(role, href) {
  return Boolean(role && NAV_ROLE_PERMISSIONS[href]?.includes(role));
}

module.exports = { NAV_ROLE_PERMISSIONS, canAccessNav };
