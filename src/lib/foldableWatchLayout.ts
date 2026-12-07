import type { FoldableViewport, ViewportRect } from './viewportSegments';

/** Account for the actual sidebar, page padding, and centered content bounds. */
export function foldableWatchColumns(foldable: FoldableViewport | null, content: ViewportRect) {
  if (foldable?.axis !== 'horizontal') return null;
  const { primary, secondary } = foldable;
  const firstEnd = primary.left + primary.width - 12;
  const secondStart = secondary.left + 12;
  const first = firstEnd - content.left;
  const second = Math.min(content.left + content.width, secondary.left + secondary.width) - secondStart;
  if (first < 280 || second < 280) return null;
  return { first, second, gap: secondStart - firstEnd };
}
