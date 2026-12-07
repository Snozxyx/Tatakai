export type ViewportRect = { left: number; top: number; width: number; height: number };
export type FoldableViewport = {
  axis: 'horizontal' | 'vertical';
  primary: ViewportRect;
  secondary: ViewportRect;
};

type SegmentedWindow = Window & {
  viewport?: { segments?: readonly ViewportRect[] | null };
  devicePosture?: EventTarget;
};

/** Only use two aligned, non-overlapping segments inside the layout viewport. */
export function resolveFoldableViewport(segments: readonly ViewportRect[] | null | undefined, bounds: ViewportRect): FoldableViewport | null {
  if (segments?.length !== 2) return null;
  const rects = segments.map(({ left, top, width, height }) => ({ left, top, width, height }));
  if (rects.some(rect => !Object.values(rect).every(Number.isFinite) || rect.width <= 0 || rect.height <= 0
    || rect.left < bounds.left || rect.top < bounds.top
    || rect.left + rect.width > bounds.left + bounds.width + 1
    || rect.top + rect.height > bounds.top + bounds.height + 1)) return null;
  rects.sort((a, b) => a.top - b.top || a.left - b.left);
  const [primary, secondary] = rects;
  if (primary.top === secondary.top && primary.height === secondary.height && primary.left + primary.width <= secondary.left) {
    return { axis: 'horizontal', primary, secondary };
  }
  if (primary.left === secondary.left && primary.width === secondary.width && primary.top + primary.height <= secondary.top) {
    return { axis: 'vertical', primary, secondary };
  }
  return null;
}

export function readFoldableViewport(): FoldableViewport | null {
  if (typeof window === 'undefined') return null;
  const segments = (window as SegmentedWindow).viewport?.segments
    ?? (window.visualViewport as (VisualViewport & { segments?: readonly ViewportRect[] }) | null)?.segments;
  return resolveFoldableViewport(segments, { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight });
}

/** Clip fullscreen media to a visible segment, including keyboard/zoom offsets. */
export function usableViewportRect(visible: ViewportRect, foldable: FoldableViewport | null): ViewportRect {
  if (!foldable) return visible;
  for (const segment of [foldable.primary, foldable.secondary]) {
    const left = Math.max(visible.left, segment.left), top = Math.max(visible.top, segment.top);
    const width = Math.min(visible.left + visible.width, segment.left + segment.width) - left;
    const height = Math.min(visible.top + visible.height, segment.top + segment.height) - top;
    if (width > 0 && height > 0) return { left, top, width, height };
  }
  return visible;
}

/** Portal-based reader sheets need viewport coordinates rather than parent sizing. */
export function foldableSheetBounds(foldable: FoldableViewport | null) {
  if (!foldable) return undefined;
  const { primary } = foldable;
  const width = `calc(${primary.width}px - max(12px, var(--sal, 0px)) - max(12px, var(--sar, 0px)))`;
  const height = `calc(${primary.height}px - max(12px, var(--sat, 0px)) - max(12px, var(--sab, 0px)))`;
  return {
    left: `calc(${primary.left}px + max(12px, var(--sal, 0px)))`,
    top: `calc(${primary.top}px + max(12px, var(--sat, 0px)))`, right: 'auto', bottom: 'auto',
    width, maxWidth: width, height, maxHeight: height,
  };
}

export function foldableReaderBounds(foldable: FoldableViewport | null) {
  if (!foldable) return undefined;
  const { primary } = foldable;
  return {
    width: primary.width, marginLeft: primary.left, minHeight: primary.height,
    '--reader-segment-left': `${primary.left}px`, '--reader-segment-top': `${primary.top}px`,
    '--reader-segment-width': `${primary.width}px`, '--reader-segment-height': `${primary.height}px`,
  };
}

export function onViewportSegmentsChange(listener: () => void) {
  const viewport = window.visualViewport;
  const posture = (window as SegmentedWindow).devicePosture;
  const queries = ['horizontal', 'vertical'].map(axis => window.matchMedia(`(${axis}-viewport-segments: 2)`));
  window.addEventListener('resize', listener);
  window.addEventListener('orientationchange', listener);
  viewport?.addEventListener('resize', listener);
  posture?.addEventListener('change', listener);
  queries.forEach(query => query.addEventListener('change', listener));
  return () => {
    window.removeEventListener('resize', listener);
    window.removeEventListener('orientationchange', listener);
    viewport?.removeEventListener('resize', listener);
    posture?.removeEventListener('change', listener);
    queries.forEach(query => query.removeEventListener('change', listener));
  };
}
