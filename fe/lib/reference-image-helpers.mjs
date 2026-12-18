export const MIN_REFERENCE_ZOOM = 0.5;
export const MAX_REFERENCE_ZOOM = 4;

export function clampReferenceZoom(zoom) {
  return Math.max(MIN_REFERENCE_ZOOM, Math.min(MAX_REFERENCE_ZOOM, Number(zoom) || 1));
}

export function boundReferencePan(pan, zoom, imageSize, frameSize) {
  const scale = clampReferenceZoom(zoom);
  const maxX = Math.max(0, (imageSize.width * scale - frameSize.width) / 2);
  const maxY = Math.max(0, (imageSize.height * scale - frameSize.height) / 2);
  return {
    x: Math.max(-maxX, Math.min(maxX, pan.x)),
    y: Math.max(-maxY, Math.min(maxY, pan.y)),
  };
}

export function referencePanAfterZoom(pan, currentZoom, nextZoom, anchor, frame) {
  const next = clampReferenceZoom(nextZoom);
  const current = clampReferenceZoom(currentZoom);
  const dx = anchor.x - frame.left - frame.width / 2 - pan.x;
  const dy = anchor.y - frame.top - frame.height / 2 - pan.y;
  const ratio = next / current;
  return { x: pan.x + dx * (1 - ratio), y: pan.y + dy * (1 - ratio) };
}
