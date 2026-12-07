export type MorpherCollectionLayout = 'grid' | 'shelf';

/** Keep sparse shelves at the usual card size and distribute longer grids
 * across even rows instead of leaving a mostly empty final row. */
export function morpherCollectionColumns(count: number, width: number, cardWidth: number, gap: number, layout: MorpherCollectionLayout): number {
  if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(cardWidth) || cardWidth <= 0) return 1;
  const spacing = Number.isFinite(gap) ? Math.max(0, gap) : 16;
  const capacity = Math.max(1, Math.floor((width + spacing) / (cardWidth + spacing)));
  const items = Number.isFinite(count) ? Math.max(0, Math.floor(count)) : 0;
  if (layout === 'shelf' || items <= capacity) return capacity;
  return Math.ceil(items / Math.ceil(items / capacity));
}

/** Center an incomplete final row without stretching its cards. */
export function morpherLastRowStart(count: number, columns: number): { index: number; column: number } | undefined {
  const remaining = count % columns;
  if (count <= columns || !remaining) return undefined;
  return { index: count - remaining, column: columns - remaining + 1 };
}
