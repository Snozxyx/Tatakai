export const RELATED_COLLECTION_PAGE_SIZE = 6;

export interface RelatedCollectionCursor {
  id: string;
  createdAt: string | null;
}

export interface RelatedCollectionPage<T> {
  items: T[];
  nextCursor?: RelatedCollectionCursor;
}

export function relatedCollectionCursorFilter({ id, createdAt }: RelatedCollectionCursor): string {
  // Legacy playlists can have null creation dates. They follow the dated rows.
  if (createdAt === null) return 'and(created_at.is.null,id.lt.' + id + ')';
  return 'created_at.lt.' + createdAt + ',and(created_at.eq.' + createdAt + ',id.lt.' + id + '),created_at.is.null';
}

export function relatedCollectionPage<T extends { id: string; created_at: string | null }>(rows: T[]): RelatedCollectionPage<T> {
  const items = rows.slice(0, RELATED_COLLECTION_PAGE_SIZE);
  const last = items.at(-1);
  const nextCursor = rows.length > RELATED_COLLECTION_PAGE_SIZE && last
    ? { id: last.id, createdAt: last.created_at }
    : undefined;
  return { items, nextCursor };
}
