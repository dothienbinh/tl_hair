export const MIN_REFERENCE_ZOOM: number;
export const MAX_REFERENCE_ZOOM: number;
export function clampReferenceZoom(zoom: number): number;
export function boundReferencePan(
  pan: { x: number; y: number },
  zoom: number,
  imageSize: { width: number; height: number },
  frameSize: { width: number; height: number },
): { x: number; y: number };
export function referencePanAfterZoom(
  pan: { x: number; y: number },
  currentZoom: number,
  nextZoom: number,
  anchor: { x: number; y: number },
  frame: { left: number; top: number; width: number; height: number },
): { x: number; y: number };
