export const LAST_LEADS_LIST_URL_KEY = "tlhair:leads-list-url";
export const LAST_LEADS_LIST_URL_EVENT = "tlhair:leads-list-url-change";
export const DEFAULT_LEADS_LIST_URL = "/leads";

function normalizeListUrl(value?: string | null) {
  if (!value || (value !== "/leads" && !value.startsWith("/leads?"))) {
    return DEFAULT_LEADS_LIST_URL;
  }
  return value;
}

export function readLastLeadsListUrl() {
  if (typeof window === "undefined") return DEFAULT_LEADS_LIST_URL;
  return normalizeListUrl(window.sessionStorage.getItem(LAST_LEADS_LIST_URL_KEY));
}

export function saveLastLeadsListUrl(value: string) {
  const url = normalizeListUrl(value);
  if (typeof window === "undefined") return url;
  window.sessionStorage.setItem(LAST_LEADS_LIST_URL_KEY, url);
  window.dispatchEvent(new Event(LAST_LEADS_LIST_URL_EVENT));
  return url;
}

export function subscribeToLastLeadsListUrl(callback: () => void) {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener(LAST_LEADS_LIST_URL_EVENT, callback);
  window.addEventListener("storage", callback);
  return () => {
    window.removeEventListener(LAST_LEADS_LIST_URL_EVENT, callback);
    window.removeEventListener("storage", callback);
  };
}
