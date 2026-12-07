export type RelatedTitleKind = 'anime' | 'manga' | 'novel';

export interface RelatedTitle {
  kind: RelatedTitleKind;
  ids: string[];
  names: string[];
  includeNsfw: boolean;
}

export function createRelatedTitle({
  kind,
  ids = [],
  anilistId,
  names,
  includeNsfw = false,
}: {
  kind: RelatedTitleKind;
  ids?: (string | number | null | undefined)[];
  anilistId?: string | number | null;
  names: (string | null | undefined)[];
  includeNsfw?: boolean;
}): RelatedTitle {
  const resolvedIds = new Set(ids.map(id => String(id ?? '').trim()).filter(id => id && id !== '0'));
  const numericId = Number(anilistId);
  if (Number.isSafeInteger(numericId) && numericId > 0) {
    resolvedIds.add(String(numericId));
    resolvedIds.add('anilist:' + numericId);
  }

  const resolvedNames = new Map<string, string>();
  for (const rawName of names) {
    const name = rawName?.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (key !== 'untitled' && !resolvedNames.has(key)) resolvedNames.set(key, name);
  }

  return { kind, ids: [...resolvedIds].sort(), names: [...resolvedNames.values()].sort(), includeNsfw };
}

export function relatedCollectionRefs(title: RelatedTitle): string[] {
  // Collection writers store raw anime ids and qualify manga and novel ids.
  return title.kind === 'anime' ? title.ids : title.ids.map(id => title.kind + ':' + id);
}
