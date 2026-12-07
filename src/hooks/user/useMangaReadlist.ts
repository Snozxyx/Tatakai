import { mergeReadlistAliases } from '@/lib/reader/readlistDisplay';
import { useEffect } from 'react';
import { queueReadingProgress, acknowledgeReadingProgress, clearReadingProgress, clearedReadingProgress, flushReadingProgress, writeReadingProgress } from '@/lib/reader/progressOutbox';
import uiI18n from '@/lib/uiI18n';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/contexts/AuthContext';
import { toast } from 'sonner';
import { updateMalMangaStatus } from '@/lib/mal';
import { isIncognitoEnabled } from '@/lib/incognito';
import { mapTatakaiMangaStatusToAniList, updateAniListMangaStatus } from '@/lib/externalIntegrations';
import { mangaChaptersQuery } from '@/hooks/api/useMangaData';
import { hasFinishedChapter, nextMangaChapter } from '@/lib/reader/mangaResume';

export type MangaReadlistStatus = 'plan_to_read' | 'reading' | 'completed' | 'on_hold' | 'dropped';

const EXPLICIT_READLIST_STATUSES: MangaReadlistStatus[] = ['plan_to_read', 'reading', 'completed', 'on_hold', 'dropped'];

export interface MangaReadlistItem {
  id: string;
  user_id: string | null;
  manga_id: string;
  manga_title: string;
  manga_poster: string | null;
  mal_id: number | null;
  anilist_id: number | null;
  /** Content format: 'manga' | 'manhwa' | 'comic' | 'unknown'. Drives reading-track ranks. */
  format: string;
  status: MangaReadlistStatus;
  last_chapter_key: string | null;
  last_chapter_number: number | null;
  last_chapter_title: string | null;
  last_provider: string | null;
  last_language: string | null;
  last_page_index: number;
  total_pages: number | null;
  /** Namespace of the runtime extension that served the last page (resume fidelity). */
  last_extension_id: string | null;
  /** Scanlation group of the last-read source, so resume returns to the same group. */
  last_scanlator: string | null;
  /** Opaque page identifier within the chapter (page number as string today). */
  last_page_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface UpsertMangaReadlistInput {
  mangaId: string;
  mangaTitle: string;
  mangaPoster?: string | null;
  malId?: number | null;
  anilistId?: number | null;
  format?: string | null;
  status?: MangaReadlistStatus;
  lastChapterKey?: string | null;
  lastChapterNumber?: number | null;
  lastChapterTitle?: string | null;
  lastProvider?: string | null;
  lastLanguage?: string | null;
  lastPageIndex?: number;
  totalPages?: number | null;
  lastExtensionId?: string | null;
  lastScanlator?: string | null;
  lastPageId?: string | null;
  silentToast?: boolean;
  insertOnly?: boolean;
}

const LOCAL_MANGA_READLIST_KEY = 'tatakai:manga-readlist:v1';

const normalizeStatus = (value: unknown): MangaReadlistStatus => {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'reading') return 'reading';
  if (normalized === 'completed') return 'completed';
  if (normalized === 'on_hold') return 'on_hold';
  if (normalized === 'dropped') return 'dropped';
  return 'plan_to_read';
};

const normalizeStatusList = (statuses?: MangaReadlistStatus[]): MangaReadlistStatus[] => {
  const source = Array.isArray(statuses) && statuses.length > 0 ? statuses : EXPLICIT_READLIST_STATUSES;
  const normalized = Array.from(new Set(source.map((status) => normalizeStatus(status)))) as MangaReadlistStatus[];
  return normalized.length > 0 ? normalized : EXPLICIT_READLIST_STATUSES;
};

const isExplicitReadlistStatus = (status: unknown): boolean => {
  if (!status) return false;
  return EXPLICIT_READLIST_STATUSES.includes(normalizeStatus(status));
};

const normalizeString = (value: unknown) => {
  const normalized = String(value || '').trim();
  return normalized.length > 0 ? normalized : null;
};

const VALID_FORMATS = ['manga', 'manhwa', 'comic', 'novel', 'unknown'] as const;

/** Normalize a stored/incoming format to one of the allowed values (incl. novels). */
const normalizeFormat = (value: unknown): string => {
  const v = String(value || '').trim().toLowerCase();
  return (VALID_FORMATS as readonly string[]).includes(v) ? v : 'unknown';
};

const toPositiveIntOrNull = (value: unknown) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return null;
  const normalized = Math.trunc(numeric);
  return normalized > 0 ? normalized : null;
};

const normalizeSyncStatusWithProgress = (
  status: MangaReadlistStatus,
  chapterProgress?: number,
): MangaReadlistStatus => {
  if (chapterProgress && chapterProgress > 0 && status === 'plan_to_read') {
    return 'reading';
  }
  return status;
};

const extractExternalIdsFromMangaId = (mangaId: string): { malId: number | null; anilistId: number | null } => {
  const value = String(mangaId || '').trim();
  if (!value) return { malId: null, anilistId: null };

  const malMatch = value.match(/^mal:(\d+)$/i);
  if (malMatch?.[1]) {
    return { malId: toPositiveIntOrNull(malMatch[1]), anilistId: null };
  }

  const aniMatch = value.match(/^anilist:(\d+)$/i);
  if (aniMatch?.[1]) {
    return { malId: null, anilistId: toPositiveIntOrNull(aniMatch[1]) };
  }

  if (/^\d+$/.test(value)) {
    return { malId: null, anilistId: toPositiveIntOrNull(value) };
  }

  return { malId: null, anilistId: null };
};

const clampPageIndex = (value: unknown) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.trunc(numeric));
};

const safeNow = () => new Date().toISOString();

const isMissingTableError = (error: any): boolean => {
  const message = String(error?.message || '').toLowerCase();
  const details = String(error?.details || '').toLowerCase();
  return (
    error?.code === '42P01' ||
    message.includes('manga_readlist') ||
    details.includes('manga_readlist') ||
    message.includes('could not find the table')
  );
};

const getLocalMangaReadlist = (): MangaReadlistItem[] => {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(LOCAL_MANGA_READLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];

    return parsed
      .map((row: any) => ({
        id: String(row?.id || `local-${String(row?.manga_id || '').trim()}`),
        user_id: null,
        manga_id: String(row?.manga_id || '').trim(),
        manga_title: String(row?.manga_title || '').trim(),
        manga_poster: normalizeString(row?.manga_poster),
        mal_id: toPositiveIntOrNull(row?.mal_id),
        anilist_id: toPositiveIntOrNull(row?.anilist_id),
        format: normalizeFormat(row?.format),
        status: normalizeStatus(row?.status),
        last_chapter_key: normalizeString(row?.last_chapter_key),
        last_chapter_number: row?.last_chapter_number != null && Number.isFinite(Number(row.last_chapter_number))
          ? Number(row.last_chapter_number)
          : null,
        last_chapter_title: normalizeString(row?.last_chapter_title),
        last_provider: normalizeString(row?.last_provider),
        last_language: normalizeString(row?.last_language),
        last_page_index: clampPageIndex(row?.last_page_index),
        total_pages: row?.total_pages != null && Number.isFinite(Number(row.total_pages)) ? Number(row.total_pages) : null,
        last_extension_id: normalizeString(row?.last_extension_id),
        last_scanlator: normalizeString(row?.last_scanlator),
        last_page_id: normalizeString(row?.last_page_id),
        created_at: String(row?.created_at || safeNow()),
        updated_at: String(row?.updated_at || safeNow()),
      }))
      .filter((row: MangaReadlistItem) => row.manga_id && row.manga_title)
      .sort((a: MangaReadlistItem, b: MangaReadlistItem) =>
        new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
      );
  } catch {
    return [];
  }
};

const saveLocalMangaReadlist = (rows: MangaReadlistItem[]) => {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(LOCAL_MANGA_READLIST_KEY, JSON.stringify(rows));
};

const upsertLocalMangaReadlist = (input: UpsertMangaReadlistInput): MangaReadlistItem => {
  const now = safeNow();
  const list = getLocalMangaReadlist();
  const index = list.findIndex((row) => row.manga_id === input.mangaId);
  const existing = index >= 0 ? list[index] : null;
  const inferredIds = extractExternalIdsFromMangaId(input.mangaId);
  const nextMalId = toPositiveIntOrNull(input.malId ?? existing?.mal_id ?? inferredIds.malId);
  const nextAniListId = toPositiveIntOrNull(input.anilistId ?? existing?.anilist_id ?? inferredIds.anilistId);

  const next: MangaReadlistItem = {
    id: existing?.id || `local-${input.mangaId}`,
    user_id: null,
    manga_id: input.mangaId,
    manga_title: input.mangaTitle,
    manga_poster: normalizeString(input.mangaPoster) || existing?.manga_poster || null,
    mal_id: nextMalId,
    anilist_id: nextAniListId,
    format: normalizeFormat(input.format ?? existing?.format),
    status: normalizeStatus(input.status || existing?.status || 'plan_to_read'),
    last_chapter_key: normalizeString(input.lastChapterKey ?? existing?.last_chapter_key),
    last_chapter_number:
      Number.isFinite(Number(input.lastChapterNumber))
        ? Number(input.lastChapterNumber)
        : existing?.last_chapter_number ?? null,
    last_chapter_title: normalizeString(input.lastChapterTitle ?? existing?.last_chapter_title),
    last_provider: normalizeString(input.lastProvider ?? existing?.last_provider),
    last_language: normalizeString(input.lastLanguage ?? existing?.last_language),
    last_page_index:
      input.lastPageIndex !== undefined
        ? clampPageIndex(input.lastPageIndex)
        : existing?.last_page_index ?? 0,
    total_pages:
      input.totalPages !== undefined && Number.isFinite(Number(input.totalPages))
        ? Number(input.totalPages)
        : existing?.total_pages ?? null,
    last_extension_id: normalizeString(input.lastExtensionId ?? existing?.last_extension_id),
    last_scanlator: normalizeString(input.lastScanlator ?? existing?.last_scanlator),
    last_page_id: normalizeString(input.lastPageId ?? existing?.last_page_id),
    created_at: existing?.created_at || now,
    updated_at: now,
  };

  if (index >= 0) {
    list.splice(index, 1);
  }

  list.unshift(next);
  saveLocalMangaReadlist(list.slice(0, 500));
  return next;
};

const removeLocalMangaReadlist = (mangaId: string) => {
  const next = getLocalMangaReadlist().filter((row) => row.manga_id !== mangaId);
  saveLocalMangaReadlist(next);
};

async function fetchAllReadingRows(userId: string, statuses?: MangaReadlistStatus[], includeNovels = false) {
  const rows: MangaReadlistItem[] = [];
  for (let offset = 0; ; offset += 1000) {
    let request = supabase.from('manga_readlist').select('*').eq('user_id', userId);
    if (!includeNovels) request = request.or('format.is.null,format.neq.novel');
    if (statuses) request = request.in('status', statuses);
    const { data, error } = await request.order('id').range(offset, offset + 999);
    if (error) return { data: null, error };
    rows.push(...(data || []) as MangaReadlistItem[]);
    if (!data || data.length < 1000) return { data: rows.sort((a,b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)), error: null };
  }
}

export function useMangaReadlist(statuses: MangaReadlistStatus[] = EXPLICIT_READLIST_STATUSES) {
  useUiTranslation();
  const { user } = useAuth();
  const statusFilter = normalizeStatusList(statuses);
  const statusKey = statusFilter.join('|');

  return useQuery({
    queryKey: ['manga-readlist', user?.id || 'guest', statusKey],
    queryFn: async () => {
      if (!user) return [];

      const { data, error } = await fetchAllReadingRows(user.id, statusFilter);

      if (error) {
        if (isMissingTableError(error)) {
          return getLocalMangaReadlist().filter((row) => row.format !== 'novel' && statusFilter.includes(normalizeStatus(row.status)));
        }
        throw error;
      }

      return (data || []) as MangaReadlistItem[];
    },
  });
}

export function useMangaContinueReading(limit: number = 6) {
  useUiTranslation();
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const historyLimit = Math.max(limit, 30);

  const history = useQuery({
    queryKey: ['manga-continue-reading', user?.id || 'guest', limit],
    networkMode: 'always',
    queryFn: async () => {
      // Merge the local mirror (written on every page turn, survives offline)
      // with Supabase rows newest-wins per manga — same shape as Continue
      // Watching, so a chapter finished on mobile appears on desktop.
      const byManga = new Map<string, MangaReadlistItem>();
      try {
        for (const row of getLocalMangaReadlist()) {
          if (!row.last_chapter_key || row.format === 'novel') continue;
          byManga.set(row.manga_id, row);
        }
      } catch {
        /* ignore */
      }

      if (!user) {
        return Array.from(byManga.values())
          .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
          .slice(0, historyLimit);
      }

      try {
        const { data, error } = await supabase
          .from('manga_readlist')
          .select('*')
          .eq('user_id', user.id)
          .or('format.is.null,format.neq.novel')
          .not('last_chapter_key', 'is', null)
          .order('updated_at', { ascending: false })
          .limit(historyLimit);

        if (error) throw error;
        for (const row of (data || []) as MangaReadlistItem[]) {
          if ((row as any)?.format === 'novel') continue;
          const existing = byManga.get(row.manga_id);
          if (!existing || new Date(row.updated_at).getTime() >= new Date(existing.updated_at).getTime()) {
            byManga.set(row.manga_id, row);
          }
        }
      } catch (error) {
        if (!isMissingTableError(error) && byManga.size === 0) throw error;
        // Missing table / offline: fall through with the local rows.
      }

      return Array.from(byManga.values())
        .sort((a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime())
        .slice(0, historyLimit);
    },
  });

  const rows = history.data ?? [];
  let ready = 0;
  const end = rows.findIndex(row => !hasFinishedChapter(row) && ++ready === limit);
  const candidates = end < 0 ? rows : rows.slice(0, end + 1);
  const completed = candidates.filter(hasFinishedChapter);
  const catalogs = useQueries({ queries: completed.map(row => mangaChaptersQuery(queryClient, row.manga_id)) });
  const nextByManga = new Map(completed.map((row, index) => [
    row.manga_id, nextMangaChapter(row, catalogs[index].data?.mappedChapters ?? []),
  ]));
  const data = candidates.flatMap(item => {
    const next = nextByManga.get(item.manga_id) ?? null;
    return next || !hasFinishedChapter(item) ? [{ item, next }] : [];
  }).slice(0, limit);

  return { data, isLoading: history.isLoading || (data.length === 0 && catalogs.some(query => query.isLoading)) };
}

export function useRemoveReadingHistory(kind: 'manga' | 'novel') {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const userId = user?.id;

  return useMutation({
    networkMode: 'always',
    mutationFn: async (titleId: string) => {
      const mirror = kind === 'manga' ? getLocalMangaReadlist().find(row => row.manga_id === titleId && row.format !== 'novel') : undefined;
      if (userId) await clearReadingProgress(userId, titleId, kind);
      if (mirror) {
        saveLocalMangaReadlist(getLocalMangaReadlist().map(row => (
          row.manga_id === titleId && row.format !== 'novel' && row.updated_at === mirror.updated_at
            ? { ...row, ...clearedReadingProgress }
            : row
        )));
      }
    },
    onSettled: async (_data, _error, titleId) => {
      const listOwner = kind === 'manga' ? userId || 'guest' : userId;
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: [kind === 'novel' ? 'novel-readlist' : 'manga-readlist', listOwner] }),
        queryClient.invalidateQueries({ queryKey: [kind === 'novel' ? 'novel-readlist-item' : 'manga-readlist-item', listOwner, titleId] }),
        queryClient.invalidateQueries({ queryKey: ['manga-continue-reading', userId || 'guest'] }),
        queryClient.invalidateQueries({ queryKey: ['reading-track-totals', userId || 'guest'] }),
      ]);
    },
  });
}

export function useMangaReadlistItem(mangaId: string | undefined) {
  useUiTranslation();
  const { user } = useAuth();

  return useQuery({
    queryKey: ['manga-readlist-item', user?.id || 'guest', mangaId],
    queryFn: async () => {
      if (!mangaId) return null;
      if (!user) return null;

      const { data, error } = await supabase
        .from('manga_readlist')
        .select('*')
        .eq('user_id', user.id)
        .eq('manga_id', mangaId)
        .or('format.is.null,format.neq.novel')
        .maybeSingle();

      if (error) {
        if (isMissingTableError(error)) {
          return getLocalMangaReadlist().find((row) => row.manga_id === mangaId && row.format !== 'novel') || null;
        }
        throw error;
      }

      return (data as MangaReadlistItem | null) || null;
    },
    enabled: !!mangaId,
  });
}

export function useUpsertMangaReadlist() {
  useUiTranslation();
  const queryClient = useQueryClient();
  const { user, profile } = useAuth();

  return useMutation({
    mutationFn: async (input: UpsertMangaReadlistInput) => {
      const mangaId = String(input.mangaId || '').trim();
      const mangaTitle = String(input.mangaTitle || '').trim();

      if (!mangaId) throw new Error(uiI18n.t('app.missing_manga_id_9db3e13a'));
      if (!mangaTitle) throw new Error(uiI18n.t('app.missing_manga_title_97baa3da'));
      if (!user) throw new Error(uiI18n.t('app.please_sign_in_to_manage_your_manga_readlist_25d9084d'));

      const inferredIds = extractExternalIdsFromMangaId(mangaId);
      const malId = toPositiveIntOrNull(input.malId ?? inferredIds.malId);
      const anilistId = toPositiveIntOrNull(input.anilistId ?? inferredIds.anilistId);

      const payload: any = {
        user_id: user.id,
        manga_id: mangaId,
        manga_title: mangaTitle,
        // Don't null a stored cover on an upsert that arrives without one (see the
        // matching guard in useSaveMangaReadingProgress).
        ...(normalizeString(input.mangaPoster) ? { manga_poster: normalizeString(input.mangaPoster) } : {}),
        mal_id: malId,
        anilist_id: anilistId,
        // Only send format when explicitly provided, so we never overwrite a known
        // classification with 'unknown' on a progress upsert. DB default is 'unknown'.
        ...(input.format != null ? { format: normalizeFormat(input.format) } : {}),
        status: normalizeStatus(input.status || 'plan_to_read'),
        last_chapter_key: normalizeString(input.lastChapterKey),
        last_chapter_number:
          input.lastChapterNumber !== undefined && Number.isFinite(Number(input.lastChapterNumber))
            ? Number(input.lastChapterNumber)
            : null,
        last_chapter_title: normalizeString(input.lastChapterTitle),
        last_provider: normalizeString(input.lastProvider),
        last_language: normalizeString(input.lastLanguage),
        last_page_index: clampPageIndex(input.lastPageIndex ?? 0),
        total_pages:
          input.totalPages !== undefined && Number.isFinite(Number(input.totalPages))
            ? Number(input.totalPages)
            : null,
        last_extension_id: normalizeString(input.lastExtensionId),
        last_scanlator: normalizeString(input.lastScanlator),
        last_page_id: normalizeString(input.lastPageId),
        updated_at: safeNow(),
      };

      // Status-only changes must preserve the current chapter, page and source.
      const optionalFields: Record<string, keyof UpsertMangaReadlistInput> = {
        last_chapter_key:'lastChapterKey', last_chapter_number:'lastChapterNumber', last_chapter_title:'lastChapterTitle',
        last_provider:'lastProvider', last_language:'lastLanguage', last_page_index:'lastPageIndex', total_pages:'totalPages',
        last_extension_id:'lastExtensionId', last_scanlator:'lastScanlator', last_page_id:'lastPageId',
      };
      for (const [column, field] of Object.entries(optionalFields)) if (input[field] === undefined) delete payload[column];
      if (!malId) delete payload.mal_id;
      if (!anilistId) delete payload.anilist_id;
      const write = supabase
        .from('manga_readlist')
        .upsert(payload, { onConflict: 'user_id,manga_id', ignoreDuplicates: input.insertOnly })
        .select();
      const { data, error } = await (input.insertOnly ? write.maybeSingle() : write.single());

      if (error) {
        if (!input.insertOnly && isMissingTableError(error)) {
          return upsertLocalMangaReadlist({ ...input, mangaId, mangaTitle });
        }
        throw error;
      }

      return data as MangaReadlistItem | null;
    },
    onSuccess: (data, variables) => {
      if (!data) return;
      queryClient.invalidateQueries({ predicate: q => /reading-track|reading-history|profile|stats/.test(String(q.queryKey[0])) });
      queryClient.invalidateQueries({ queryKey: ['manga-readlist'] });
      queryClient.invalidateQueries({ queryKey: ['manga-readlist-item'] });
      queryClient.invalidateQueries({ queryKey: ['manga-continue-reading'] });

      const chapterProgress = toPositiveIntOrNull(data?.last_chapter_number) ?? undefined;
      const statusForSync = normalizeSyncStatusWithProgress(normalizeStatus(data?.status), chapterProgress);

      // Both helpers below POST to TatakaiAPI single-sync, which now also fans
      // out to MangaBaka server-side — so a MangaBaka-only push is needed only
      // when neither of them fires.
      let singleSyncPosted = false;

      if (profile?.mal_access_token) {
        const targetMalId = toPositiveIntOrNull(data?.mal_id ?? variables?.malId);
        if (targetMalId) {
          singleSyncPosted = true;
          updateMalMangaStatus(targetMalId, statusForSync, undefined, chapterProgress)
            .catch((error) => console.error('[useMangaReadlist] MAL auto-sync failed:', error));
        }
      }

      if (profile?.anilist_access_token) {
        const targetAniListId = toPositiveIntOrNull(data?.anilist_id ?? variables?.anilistId);
        if (targetAniListId) {
          singleSyncPosted = true;
          updateAniListMangaStatus(
            profile.anilist_access_token,
            targetAniListId,
            mapTatakaiMangaStatusToAniList(statusForSync),
            chapterProgress,
          ).catch((error) => console.error('[useMangaReadlist] AniList auto-sync failed:', error));
        }
      }

      // MangaBaka-only users: hit single-sync directly (server resolves the
      // series id and pushes with the stored OAuth token). Skipped when a
      // POST above already covered it, and no-ops server-side when unlinked.
      if (!singleSyncPosted) {
        void import('@/lib/mangabaka').then(({ pushMangaProgressViaServer }) => {
          pushMangaProgressViaServer({
            anilistId: toPositiveIntOrNull(data?.anilist_id ?? variables?.anilistId),
            malId: toPositiveIntOrNull(data?.mal_id ?? variables?.malId),
            status: statusForSync,
            chapter: chapterProgress ?? null,
          }).catch((error) => console.error('[useMangaReadlist] MangaBaka auto-sync failed:', error));
        }).catch((error) => console.error('[useMangaReadlist] MangaBaka auto-sync failed:', error));
      }

      if (!variables.silentToast) {
        const action = data.status === 'plan_to_read' ? 'Added to readlist' : 'Updated readlist';
        toast.success(action);
      }
    },
    onError: (error: any, input) => {
      if (!input.insertOnly) toast.error(uiI18n.t('app.failed_to_update_readlist_i18n_value_0_940376bc', { value0: error?.message || 'Unknown error' }));
    },
  });
}

export function useRemoveFromMangaReadlist() {
  useUiTranslation();
  const queryClient = useQueryClient();
  const { user } = useAuth();

  return useMutation({
    mutationFn: async ({ mangaId, silentToast = false }: { mangaId: string; silentToast?: boolean }) => {
      if (!mangaId) throw new Error(uiI18n.t('app.missing_manga_id_9db3e13a'));
      if (!user) throw new Error(uiI18n.t('app.please_sign_in_to_manage_your_manga_readlist_25d9084d'));

      const { error } = await supabase
        .from('manga_readlist')
        .delete()
        .eq('user_id', user.id)
        .eq('manga_id', mangaId);

      if (error) {
        if (isMissingTableError(error)) {
          removeLocalMangaReadlist(mangaId);
          return { mangaId, silentToast };
        }
        throw error;
      }

      return { mangaId, silentToast };
    },
    onSuccess: (_result, variables) => {
      queryClient.invalidateQueries({ queryKey: ['manga-readlist'] });
      queryClient.invalidateQueries({ queryKey: ['manga-readlist-item'] });
      queryClient.invalidateQueries({ queryKey: ['manga-continue-reading'] });
      if (!variables.silentToast) {
        toast.success(uiI18n.t('app.removed_from_readlist_1f9d4cd1'));
      }
    },
    onError: (error: any) => {
      toast.error(uiI18n.t('app.failed_to_remove_from_readlist_i18n_value_0_d376f393', { value0: error?.message || 'Unknown error' }));
    },
  });
}

export function useSaveMangaReadingProgress() {
  useUiTranslation();
  const { user, profile } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!user) return;
    const flush = () => { void flushReadingProgress(user.id).then(() => queryClient.invalidateQueries({ predicate: q => /reading|readlist|stats/.test(String(q.queryKey[0])) })).catch(() => undefined); };
    flush(); window.addEventListener('online', flush);
    return () => window.removeEventListener('online', flush);
  }, [user?.id, queryClient]);
  return useMutation({
    mutationFn: async (input: Omit<UpsertMangaReadlistInput, 'status' | 'silentToast'>) => {
      if (isIncognitoEnabled()) return null;
      const mangaId = String(input.mangaId || '').trim();
      const mangaTitle = String(input.mangaTitle || '').trim();

      if (!mangaId || !mangaTitle) {
        throw new Error(uiI18n.t('app.missing_manga_progress_context_87215873'));
      }

      // Offline/guest writes were dropped (`return null`), so progress made on
      // a phone with no signal never reached the desktop. Mirror the anime
      // path: persist locally first, then Supabase — the rail merges both.
      if (!user) {
        return upsertLocalMangaReadlist({
          ...input,
          mangaId,
          mangaTitle,
          status: 'reading',
          silentToast: true,
        });
      }

      const cachedEntry = queryClient.getQueryData<MangaReadlistItem | null>([
        'manga-readlist-item',
        user.id,
        mangaId,
      ]);
      const existingStatus = normalizeStatus(cachedEntry?.status);
      const chapterProgress = toPositiveIntOrNull(input.lastChapterNumber);
      const statusToPersist: MangaReadlistStatus = existingStatus === 'completed'
        ? 'completed'
        : chapterProgress
          ? 'reading'
          : (isExplicitReadlistStatus(existingStatus) ? existingStatus : 'reading');
      const inferredIds = extractExternalIdsFromMangaId(mangaId);
      const malIdToPersist = toPositiveIntOrNull(cachedEntry?.mal_id ?? inferredIds.malId);
      const anilistIdToPersist = toPositiveIntOrNull(cachedEntry?.anilist_id ?? inferredIds.anilistId);

      const payload: any = {
        user_id: user.id,
        manga_id: mangaId,
        manga_title: mangaTitle,
        // Only overwrite the cover when we actually have one. The debounced page
        // tracker in the reader upserts progress before `useMangaDetail` resolves,
        // so an unguarded `manga_poster: null` here wiped the poster an earlier
        // save had stored — that's why Continue Reading showed placeholder icons.
        // Same "don't clobber a known value with a blank" rule as `format` above.
        ...(normalizeString(input.mangaPoster) ? { manga_poster: normalizeString(input.mangaPoster) } : {}),
        mal_id: malIdToPersist,
        anilist_id: anilistIdToPersist,
        ...(input.format != null ? { format: normalizeFormat(input.format) } : {}),
        status: statusToPersist,
        last_chapter_key: normalizeString(input.lastChapterKey),
        last_chapter_number:
          input.lastChapterNumber !== undefined && Number.isFinite(Number(input.lastChapterNumber))
            ? Number(input.lastChapterNumber)
            : null,
        last_chapter_title: normalizeString(input.lastChapterTitle),
        last_provider: normalizeString(input.lastProvider),
        last_language: normalizeString(input.lastLanguage),
        last_page_index: clampPageIndex(input.lastPageIndex ?? 0),
        total_pages:
          input.totalPages !== undefined && Number.isFinite(Number(input.totalPages))
            ? Number(input.totalPages)
            : null,
        last_extension_id: normalizeString(input.lastExtensionId),
        last_scanlator: normalizeString(input.lastScanlator),
        last_page_id: normalizeString(input.lastPageId),
        updated_at: safeNow(),
      };

      // Local mirror first: survives kill/offline and feeds Continue Reading
      // on this device even when the Supabase write is still in flight.
      let localEntry: MangaReadlistItem | undefined;
      try {
        localEntry = upsertLocalMangaReadlist({
          ...input,
          mangaId,
          mangaTitle,
          status: statusToPersist,
          silentToast: true,
        });
      } catch {
        /* local mirror best-effort */
      }

      queueReadingProgress(payload);
      try {
        const { data, error } = await writeReadingProgress(payload);

        if (error) throw error;
        acknowledgeReadingProgress(payload);
        return data as MangaReadlistItem;
      } catch (error) {
        // Offline / transient failure: keep the local row so the position is
        // not lost; it reconciles on the next foreground refresh / sign-in.
        // Missing-table (fresh backend) uses the same path.
        return localEntry ?? upsertLocalMangaReadlist({
          ...input,
          mangaId,
          mangaTitle,
          status: statusToPersist,
          silentToast: true,
        });
      }
    },
    onSuccess: (data) => {
      if (!data) return;
      queryClient.setQueryData(['manga-readlist-item', user?.id || 'guest', data.manga_id], data);
      queryClient.invalidateQueries({ predicate: q => /reading-track|reading-history|profile|stats/.test(String(q.queryKey[0])) });
      queryClient.invalidateQueries({ queryKey: ['manga-readlist'] });
      queryClient.invalidateQueries({ queryKey: ['manga-continue-reading'] });

      const chapterProgress = toPositiveIntOrNull(data.last_chapter_number) ?? undefined;
      const statusForSync = normalizeSyncStatusWithProgress(normalizeStatus(data.status), chapterProgress);

      let singleSyncPosted = false;

      if (profile?.mal_access_token) {
        const targetMalId = toPositiveIntOrNull(data.mal_id);
        if (targetMalId) {
          singleSyncPosted = true;
          updateMalMangaStatus(targetMalId, statusForSync, undefined, chapterProgress)
            .catch((error) => console.error('[useMangaReadlist] MAL progress sync failed:', error));
        }
      }

      if (profile?.anilist_access_token) {
        const targetAniListId = toPositiveIntOrNull(data.anilist_id);
        if (targetAniListId) {
          singleSyncPosted = true;
          updateAniListMangaStatus(
            profile.anilist_access_token,
            targetAniListId,
            mapTatakaiMangaStatusToAniList(statusForSync),
            chapterProgress,
          ).catch((error) => console.error('[useMangaReadlist] AniList progress sync failed:', error));
        }
      }

      // MangaBaka-only users: hit single-sync directly (no-op when unlinked).
      if (!singleSyncPosted) {
        void import('@/lib/mangabaka').then(({ pushMangaProgressViaServer }) => {
          pushMangaProgressViaServer({
            anilistId: toPositiveIntOrNull(data.anilist_id),
            malId: toPositiveIntOrNull(data.mal_id),
            status: statusForSync,
            chapter: chapterProgress ?? null,
          }).catch((error) => console.error('[useMangaReadlist] MangaBaka progress sync failed:', error));
        }).catch((error) => console.error('[useMangaReadlist] MangaBaka progress sync failed:', error));
      }
    },
  });
}

export function usePublicMangaReadlist(
  userId: string | undefined,
  isPublic: boolean,
  showWatchlist: boolean = true,
  statuses: MangaReadlistStatus[] = EXPLICIT_READLIST_STATUSES,
) {
  useUiTranslation();
  const statusFilter = normalizeStatusList(statuses);
  const statusKey = statusFilter.join('|');

  return useQuery({
    queryKey: ['public-manga-readlist', userId, statusKey],
    queryFn: async () => {
      if (!userId) return [];

      const { data, error } = await fetchAllReadingRows(userId, statusFilter, true);

      if (error) {
        if (isMissingTableError(error)) return [];
        throw error;
      }

      return (data || []) as MangaReadlistItem[];
    },
    enabled: !!userId && isPublic && showWatchlist,
  });
}

/**
 * Chapter-sum proxy per reading track, for rank computation.
 *
 * There is no cumulative "chapters read" log — the only per-manga signal is
 * `last_chapter_number` (the furthest chapter reached). We SUM that grouped by
 * `format` as a proxy for reading volume. This UNDER-COUNTS: re-reads, dropped
 * series, and multi-arc manga read out of order aren't reflected, and a row with
 * a null/zero `last_chapter_number` contributes nothing. Format='unknown' rows
 * are excluded (they can't be attributed to a track).
 *
 * Classification is by the stored `format` column ONLY — never by chapter/volume
 * counts (manga/anime ids collide across types; project memory
 * `tatakai-manga-mapping-cross-type-id-collisions`).
 */
export interface ReadingTrackTotals {
  manga: number;
  manhwa: number;
  comic: number;
  novel: number;
}

const EMPTY_READING_TOTALS: ReadingTrackTotals = { manga: 0, manhwa: 0, comic: 0, novel: 0 };

function sumChaptersByFormat(rows: MangaReadlistItem[]): ReadingTrackTotals {
  const totals: ReadingTrackTotals = { manga: 0, manhwa: 0, comic: 0, novel: 0 };
  for (const row of mergeReadlistAliases(rows)) {
    const fmt = normalizeFormat(row.format);
    if (fmt === 'manga' || fmt === 'manhwa' || fmt === 'comic' || fmt === 'novel') {
      const n = Number(row.last_chapter_number);
      if (Number.isFinite(n) && n > 0) totals[fmt] += n;
    }
  }
  return totals;
}

/** Reading-track chapter totals for the signed-in user (all statuses). */
export function useReadingTrackTotals() {
  useUiTranslation();
  const { user } = useAuth();

  return useQuery({
    queryKey: ['reading-track-totals', user?.id || 'guest'],
    queryFn: async (): Promise<ReadingTrackTotals> => {
      if (!user) return { ...EMPTY_READING_TOTALS };

      const { data, error } = await fetchAllReadingRows(user.id, undefined, true);

      if (error) {
        if (isMissingTableError(error)) {
          return sumChaptersByFormat(getLocalMangaReadlist());
        }
        throw error;
      }

      return sumChaptersByFormat((data || []) as MangaReadlistItem[]);
    },
    enabled: !!user,
  });
}

/** Reading-track chapter totals for another (public) profile. */
export function usePublicReadingTrackTotals(
  userId: string | undefined,
  isPublic: boolean,
  showWatchlist: boolean = true,
) {
  useUiTranslation();
  return useQuery({
    queryKey: ['public-reading-track-totals', userId],
    queryFn: async (): Promise<ReadingTrackTotals> => {
      if (!userId) return { ...EMPTY_READING_TOTALS };

      const { data, error } = await fetchAllReadingRows(userId, undefined, true);

      if (error) {
        if (isMissingTableError(error)) return { ...EMPTY_READING_TOTALS };
        throw error;
      }

      return sumChaptersByFormat((data || []) as MangaReadlistItem[]);
    },
    enabled: !!userId && isPublic && showWatchlist,
  });
}
