import uiI18n from '@/lib/uiI18n';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
/**
 * src/hooks/user/useIntegrationSync.ts
 *
 * A unified hook that exposes sync state and actions for both
 * MyAnimeList and AniList integrations.
 *
 * Design goals:
 *  - Surfaces last-sync timestamp from localStorage (no DB needed)
 *  - Calls the TatakaiAPI /sync/preview endpoint to build an approval diff
 *  - Exposes an apply() function that calls /sync/apply with user-confirmed items
 *  - Designed to support the manual approval flow (always queue for approval)
 */

import { useState, useCallback } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { TATAKAI_API_URL } from '@/lib/api/api-client';
import { isIncognitoEnabled } from '@/lib/incognito';

export type Integration = 'mal' | 'anilist' | 'mangabaka';
export type MediaType = 'anime' | 'manga' | 'novel';

export interface SyncProposalItem {
  id: string;
  mediaId: string | number;
  localMediaIds?: string[];
  malId?: number | null;
  anilistId?: number | null;
  mangabakaId?: number | null;
  title: string;
  poster: string | null;
  type: MediaType;
  direction: 'import' | 'export' | 'conflict';
  localStatus?: string | null;
  localProgress?: number | null;
  remoteStatus?: string | null;
  remoteProgress?: number | null;
  localVolumes?: number | null;
  remoteVolumes?: number | null;
  localScore?: number | null;
  remoteScore?: number | null;
  unresolved?: boolean;
  format?: string;
  actionText: string;
}

export interface SyncState {
  isLoadingPreview: boolean;
  isApplying: boolean;
  previewItems: SyncProposalItem[];
  lastSyncedAt: string | null;
  error: string | null;
}

const LAST_SYNC_KEY = (integration: string, mediaType: string) =>
  `tatakai:sync:lastAt:${integration}:${mediaType}`;

/** Build Authorization header from the current Supabase session. */
async function getBearerHeader(): Promise<Record<string, string>> {
  if (isIncognitoEnabled()) throw new Error(uiI18n.t('privacy.integrationsPaused'));
  const { data: { session } } = await supabase.auth.getSession();
  if (isIncognitoEnabled()) throw new Error(uiI18n.t('privacy.integrationsPaused'));
  const token = session?.access_token;
  if (!token) throw new Error(uiI18n.t('app.not_authenticated_0c91acba'));
  return { Authorization: `Bearer ${token}` };
}

export function useIntegrationSync() {
  useUiTranslation();
  const queryClient = useQueryClient();
  const [state, setState] = useState<SyncState>({
    isLoadingPreview: false,
    isApplying: false,
    previewItems: [],
    lastSyncedAt: null,
    error: null,
  });

  /** Load the last sync timestamp for a given integration + mediaType combo. */
  const getLastSyncedAt = useCallback((integration: Integration, mediaType: MediaType): string | null => {
    try {
      return localStorage.getItem(LAST_SYNC_KEY(integration, mediaType));
    } catch {
      return null;
    }
  }, []);

  /**
   * Call /sync/preview and return the diff.
   * Results are stored in state.previewItems for the approval modal to consume.
   */
  const loadPreview = useCallback(async (
    integration: Integration,
    mediaType: MediaType,
  ): Promise<SyncProposalItem[]> => {
    setState(s => ({ ...s, isLoadingPreview: true, error: null, previewItems: [] }));
    try {
      const headers = await getBearerHeader();
      const res = await fetch(`${TATAKAI_API_URL}/sync/preview`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ integration, mediaType }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ get message() { return uiI18n.t('app.preview_failed_d7f2768c'); } }));
        throw new Error(err.message || err.error || 'Preview failed');
      }

      const json = await res.json();
      const items: SyncProposalItem[] = json.data ?? [];
      setState(s => ({ ...s, isLoadingPreview: false, previewItems: items }));
      return items;
    } catch (err: any) {
      setState(s => ({ ...s, isLoadingPreview: false, error: err.message }));
      return [];
    }
  }, []);

  /**
   * Unified preview: both anime AND manga for one integration in a single modal.
   * Backs the single "Sync" button.
   */
  const loadUnifiedPreview = useCallback(async (
    integration: Integration,
  ): Promise<SyncProposalItem[]> => {
    setState(s => ({ ...s, isLoadingPreview: true, error: null, previewItems: [] }));
    try {
      const headers = await getBearerHeader();
      const res = await fetch(`${TATAKAI_API_URL}/sync/preview`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ integration, mediaType: 'all' }),
      });

      if (!res.ok) {
        const err = await res.json().catch(() => ({ get message() { return uiI18n.t('app.preview_failed_d7f2768c'); } }));
        throw new Error(err.message || err.error || 'Preview failed');
      }

      const json = await res.json();
      const items: SyncProposalItem[] = json.data ?? [];
      setState(s => ({ ...s, isLoadingPreview: false, previewItems: items }));
      return items;
    } catch (err: any) {
      setState(s => ({ ...s, isLoadingPreview: false, error: err.message }));
      return [];
    }
  }, []);

  /**
   * Apply a set of user-confirmed sync actions.
   * Always called AFTER user approves via the SyncPreviewModal.
   */
  const applySync = useCallback(async (
    integration: Integration,
    actions: SyncProposalItem[],
  ): Promise<{ success: boolean; error?: string }> => {
    setState(s => ({ ...s, isApplying: true, error: null }));
    try {
      const headers = await getBearerHeader();
      const res = await fetch(`${TATAKAI_API_URL}/sync/apply`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({ integration, actions }),
      });

      const result = await res.json().catch(() => null);
      if (!result || (!res.ok && !result?.data?.failures?.length)) throw new Error(result?.message || result?.error || 'Apply failed');
      const failures: { id: string; message: string }[] = result.data?.failures || [];
      await queryClient.invalidateQueries({ predicate: query => /watch|history|readlist|stats|reading|rating|profile/i.test(String(query.queryKey[0])) });
      if (failures.length) {
        const failedIds = new Set(failures.map(f => f.id));
        const message = failures.map(f => f.message).join('; ');
        setState(s => ({ ...s, isApplying: false, previewItems: actions.filter(a => failedIds.has(a.id)), error: message }));
        return { success: false, error: message };
      }
      // Record last sync time locally
      await queryClient.invalidateQueries({ predicate: query => /watch|history|readlist|stats/i.test(String(query.queryKey[0])) });
      const mediaTypes = [...new Set(actions.map(a => a.type))] as MediaType[];
      for (const mt of mediaTypes) {
        try {
          localStorage.setItem(LAST_SYNC_KEY(integration, mt), new Date().toISOString());
        } catch {
          // storage error, ignore
        }
      }

      setState(s => ({
        ...s,
        isApplying: false,
        previewItems: [],
        lastSyncedAt: new Date().toISOString(),
      }));
      return { success: true };
    } catch (err: any) {
      setState(s => ({ ...s, isApplying: false, error: err.message }));
      return { success: false, error: err.message };
    }
  }, [queryClient]);

  /**
   * Sends a single-item realtime sync (e.g. after episode completion).
   * This is the "smart auto-sync" path — bypasses the preview modal.
   */
  const singleItemSync = useCallback(async (params: {
    type: 'anime' | 'manga';
    malId?: number | null;
    anilistId?: number | null;
    status: string;
    progress: number;
    score?: number;
  }): Promise<void> => {
    try {
      const headers = await getBearerHeader();
      await fetch(`${TATAKAI_API_URL}/sync/single-sync`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
    } catch (err) {
      console.warn('[useIntegrationSync] Single item sync failed:', err);
    }
  }, []);

  return {
    ...state,
    getLastSyncedAt,
    loadPreview,
    loadUnifiedPreview,
    applySync,
    singleItemSync,
  };
}
