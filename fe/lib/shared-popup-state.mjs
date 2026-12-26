export function createPopupCoordinator() {
  let activeId = null;
  const listeners = new Set();
  const publish = () => listeners.forEach((listener) => listener(activeId));
  return {
    activeId: () => activeId,
    open(id) { activeId = id; publish(); },
    close(id) { if (activeId === id) { activeId = null; publish(); } },
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
  };
}

export const sharedPopupCoordinator = createPopupCoordinator();
export const isLatestSalesTrackingRequest = (requestId, currentRequestId) => requestId === currentRequestId;
