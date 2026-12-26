export type PopupId = string;
export type PopupListener = (activeId: PopupId | null) => void;
export function createPopupCoordinator(): {
  activeId(): PopupId | null;
  open(id: PopupId): void;
  close(id: PopupId): void;
  subscribe(listener: PopupListener): () => void;
};
export const sharedPopupCoordinator: ReturnType<typeof createPopupCoordinator>;
export function isLatestSalesTrackingRequest(requestId: number, currentRequestId: number): boolean;
