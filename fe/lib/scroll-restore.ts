const LIST_SCROLL_PREFIX = "leads-scroll:";

export function getListScrollElement(): HTMLElement | null {
  if (typeof document === "undefined") return null;
  const dedicated = document.querySelector<HTMLElement>(".list-scroll-region[data-scroll=list]");
  if (dedicated) return dedicated;
  const main = document.querySelector<HTMLElement>(".main");
  if (main && ["auto", "scroll"].includes(getComputedStyle(main).overflowY)) {
    return main;
  }
  return document.scrollingElement as HTMLElement | null;
}

export function saveListScroll(url: string, element: HTMLElement | null): void {
  if (typeof window === "undefined" || !element) return;
  window.sessionStorage.setItem(`${LIST_SCROLL_PREFIX}${url}`, String(element.scrollTop));
}

export function readListScroll(url: string): number {
  if (typeof window === "undefined") return 0;
  const stored = window.sessionStorage.getItem(`${LIST_SCROLL_PREFIX}${url}`);
  if (stored === null) return 0;
  const value = Number(stored);
  return Number.isFinite(value) && value >= 0 ? value : 0;
}

export function restoreListScroll(
  url: string,
  element: HTMLElement | null,
  expectedMinHeight?: number,
): boolean {
  if (typeof window === "undefined" || !element) return false;
  const stored = window.sessionStorage.getItem(`${LIST_SCROLL_PREFIX}${url}`);
  if (stored === null) return false;
  const value = Number(stored);
  const position = Number.isFinite(value) && value >= 0 ? value : 0;
  element.scrollTop = position;
  const minHeight = expectedMinHeight ?? position + element.clientHeight;
  return element.scrollHeight >= minHeight;
}
