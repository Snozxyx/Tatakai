export interface LightboxRect { left: number; top: number; width: number; height: number }
export interface LightboxTransform { x: number; y: number; scale: number }

export function isVideoMedia(item: { url: string; kind?: string } | undefined): boolean {
  if (!item) return false;
  if (item.kind === 'video') return true;
  try { return /\.(?:mp4|webm|m4v)$/i.test(new URL(item.url, 'https://tatakai.app').pathname); }
  catch { return false; }
}

export function fitLightboxMedia(bounds: Pick<LightboxRect, 'width' | 'height'>, width?: number, height?: number) {
  const availableWidth = Math.max(1, bounds.width);
  const availableHeight = Math.max(1, bounds.height);
  const ratio = width && height && Number.isFinite(width) && Number.isFinite(height) && width > 0 && height > 0 ? width / height : availableWidth / availableHeight;
  const fittedWidth = Math.min(availableWidth, availableHeight * ratio);
  return { width: fittedWidth, height: fittedWidth / ratio };
}

/** A fitted image moves from its actual thumbnail without touching its pan transform. */
export function lightboxOriginTransform(origin: LightboxRect | null | undefined, bounds: LightboxRect, fitted: { width: number; height: number }) {
  if (!origin || origin.width <= 0 || origin.height <= 0 || origin.left + origin.width <= 0 || origin.top + origin.height <= 0
    || origin.left >= bounds.left + bounds.width || origin.top >= bounds.top + bounds.height) {
    return { x: 0, y: 0, scaleX: .98, scaleY: .98, opacity: 0 };
  }
  return {
    x: origin.left + origin.width / 2 - bounds.left - bounds.width / 2,
    y: origin.top + origin.height / 2 - bounds.top - bounds.height / 2,
    scaleX: origin.width / fitted.width,
    scaleY: origin.height / fitted.height,
    opacity: 0,
  };
}

/** Wheel and pinch zoom keep the chosen content point under the pointer. */
export function zoomLightbox(transform: LightboxTransform, factor: number, cx = 0, cy = 0): LightboxTransform {
  const scale = Math.min(8, Math.max(1, transform.scale * factor));
  if (scale === 1) return { x: 0, y: 0, scale: 1 };
  const ratio = scale / transform.scale;
  return { scale, x: cx - ratio * (cx - transform.x), y: cy - ratio * (cy - transform.y) };
}

export function lightboxSwipeAction(dx: number, dy: number, scale: number, multiple: boolean): 'previous' | 'next' | 'close' | null {
  if (scale > 1) return null;
  if (Math.abs(dx) > Math.abs(dy)) return multiple && Math.abs(dx) >= 48 ? dx < 0 ? 'next' : 'previous' : null;
  return Math.abs(dy) >= 80 ? 'close' : null;
}
