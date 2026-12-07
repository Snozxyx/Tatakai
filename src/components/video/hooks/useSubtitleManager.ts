import uiI18n from '@/lib/uiI18n';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
import { uploadSubtitleSelection, requestSubtitleFrameRate, fetchSubtitle, decodeSubtitle } from '@/core/player/subtitle-service';
import { useCallback, useEffect, useRef, useMemo } from "react";
import { toast } from "sonner";
import i18n from "@/lib/i18n";
import { mediaLanguageLabel, normalizeMediaLanguage, preferredSubtitleTrack } from '@/lib/mediaLanguage';
import { resolveSubtitleSelection, uniqueSubtitleTracks } from '@/core/player/subtitle-selection';
import { fetchViaChain } from "@/core/network/proxyChain";
import {
  buildSubtitleFetchCandidates,
  getSubtitleSelectionKey,
  isBrowserReadyVttUrl,
  normalizeSubtitleToVtt,
  parseVttCues,
} from "@/core/player/subtitle-utils";
import { getProxiedSubtitleUrl } from "@/lib/api";
import type {
  UseSubtitleManagerParams,
  ExternalSubtitle,
  CustomSubtitle,
  InternalSubtitleTrack,
} from "../VideoPlayer.types";

// ---------------------------------------------------------------------------
// Language normalization helpers (extracted from VideoPlayer.tsx)
// ---------------------------------------------------------------------------

export function normalizeTrackLanguage(lang?: string): string {
  return normalizeMediaLanguage(lang) || 'und';
}

function getLanguageDisplayName(lang?: string): string {
  const code = normalizeTrackLanguage(lang);
  return code === 'und' ? 'Unknown' : mediaLanguageLabel(code, i18n.language);
}

function isGenericTrackTitle(title: string): boolean {
  const normalized = String(title || "").trim().toLowerCase();
  return (
    !normalized ||
    normalized === "default" ||
    normalized === "unknown" ||
    normalized === "und" ||
    normalized === "cr" ||
    /^((audio|subtitle|video)\s+track\s+\d+)$/i.test(normalized)
  );
}

export function formatMediaTrackLabel(track: { language?: string; title?: string }): string {
  const langName = getLanguageDisplayName(track.language);
  const rawTitle = String(track.title || "").trim();
  const normalizedTitle = rawTitle.toLowerCase();
  const normalizedLang = String(track.language || "").trim().toLowerCase();

  if (
    isGenericTrackTitle(rawTitle) ||
    normalizedTitle === normalizedLang ||
    normalizedTitle === langName.toLowerCase()
  ) {
    return langName;
  }

  return uiI18n.t('app.i18n_value_0_i18n_value_1_8568f691', { value0: langName, value1: rawTitle });
}

export function toTrackLanguageCode(lang?: string): string {
  return normalizeMediaLanguage(lang) || 'en';
}

function getSubtitleDisplayKey(track: { lang?: string; label?: string }): string {
  const langKey = normalizeTrackLanguage(track.lang || track.label || "");
  const label = String(track.label || getLanguageDisplayName(langKey)).trim().toLowerCase().replace(/\s+/g, " ");
  return `${langKey}|${label}`;
}

export function dedupeInternalSubtitleTracks(
  tracks: Array<{ id: number; label: string; lang: string; default?: boolean }>,
) {
  const seen = new Set<string>();
  const deduped: Array<{ id: number; label: string; lang: string; default?: boolean }> = [];

  for (const track of tracks) {
    const key = getSubtitleDisplayKey(track);
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(track);
  }
  return deduped;
}

export function getPreferredInternalSubtitleTrack<T extends { id: number; lang: string; label?: string; default?: boolean }>(
  tracks: T[], subtitlePreference: string,
): T | null {
  return preferredSubtitleTrack(tracks, subtitlePreference, i18n.language || 'en') ?? null;
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------

export function useSubtitleManager({
  videoRef,
  subtitles,
  customSubtitles,
  internalSubtitles,
  currentSubtitle,
  subtitleBlobs,
  isOffline,
  headers,
  sourceKey,
  settings,
  setCurrentSubtitle,
  onManualSubtitle,
  setCustomSubtitles,
  setSubtitleBlobs,
}: UseSubtitleManagerParams) {
  useUiTranslation();
  const disposeUploads = useRef<Array<() => void>>([]);
  useEffect(() => () => { disposeUploads.current.forEach(dispose => dispose()); }, []);
  const allRenderedSubtitles = useMemo(
    () => uniqueSubtitleTracks([...subtitles, ...customSubtitles]),
    [subtitles, customSubtitles],
  );

  const visibleSubtitleOptions = useMemo(() => {
    const seen = new Set<string>();
    return allRenderedSubtitles.map((sub, index) => ({ sub, index })).filter(({ sub }) => {
      if ((sub as { internalTrackId?: number }).internalTrackId != null) return false;
      const key = String(sub.originalUrl || sub.url || '').trim();
      if (!key || seen.has(key)) return false;
      seen.add(key); return true;
    });
  }, [allRenderedSubtitles]);

  const currentInternalSubtitleTrackId = useMemo(() => {
    if (currentSubtitle.startsWith("internal:")) return Number(currentSubtitle.slice(9));
    const index = allRenderedSubtitles.findIndex(
      (sub, subtitleIndex) => getSubtitleSelectionKey(sub, subtitleIndex) === currentSubtitle,
    );
    const internalTrackId =
      index >= 0
        ? (allRenderedSubtitles[index] as { internalTrackId?: number } | undefined)?.internalTrackId
        : undefined;
    return typeof internalTrackId === "number" ? internalTrackId : null;
  }, [allRenderedSubtitles, currentSubtitle]);

  const subtitleReferer = headers?.Referer || "";
  const subtitleUserAgent = headers?.["User-Agent"] || "";

  const appLanguage = i18n.language || 'en';
  const handleSubtitleChange = useCallback(
    (choice: string) => setCurrentSubtitle(resolveSubtitleSelection(allRenderedSubtitles, choice, settings.subtitleLanguage, appLanguage)),
    [allRenderedSubtitles, settings.subtitleLanguage, appLanguage, setCurrentSubtitle],
  );

  const handleCustomSubtitleUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = Array.from(e.currentTarget.files || []);
      e.currentTarget.value = '';
      if (!files.length) return;

      let prepared;
      try {
        prepared = await uploadSubtitleSelection(files, { requestFrameRate: () => requestSubtitleFrameRate(videoRef.current) });
      } catch (error) { toast.error(error instanceof Error ? error.message : uiI18n.t('app.could_not_read_subtitle_e6558cb0')); return; }
      if (!prepared) return;
      const url = prepared.url;
      disposeUploads.current.push(prepared.dispose);
      const newSub: CustomSubtitle = {
        lang: prepared.lang,
        url: url,
        label: prepared.label,
        assContent: prepared.assContent,
        bitmap: prepared.bitmap,
      };

      setCustomSubtitles((prev) => {
        const next = [...prev, newSub];
        const selection = getSubtitleSelectionKey(newSub, subtitles.length + next.length - 1);
        onManualSubtitle(selection);
        setCurrentSubtitle(selection);
        return next;
      });

      // Also add to blobs map immediately so it renders
      if (!prepared.bitmap) setSubtitleBlobs((prev) => ({ ...prev, [url]: url }));

      toast.success(i18n.t('player.subtitleLoadedFile', { name: prepared.label }));
    },
    [subtitles.length, setCustomSubtitles, onManualSubtitle, setCurrentSubtitle, setSubtitleBlobs],
  );

  // Prefetch subtitles and normalize to VTT
  useEffect(() => {
    const allSubs = [...subtitles, ...customSubtitles];
    if (allSubs.length === 0) {
      setSubtitleBlobs({});
      return;
    }

    let mounted = true;
    const createdBlobUrls: string[] = [];

    setSubtitleBlobs((prev) => {
      const wanted = new Set(allSubs.map((s) => String(s.url || "").trim()).filter(Boolean));
      let changed = false;
      const next: Record<string, string> = {};
      for (const [key, value] of Object.entries(prev)) {
        if (wanted.has(key)) next[key] = value;
        else changed = true;
      }
      return changed ? next : prev;
    });

    let nextSubtitle = 0;
    const loadSubtitles = async () => {
      while (nextSubtitle < allSubs.length) {
        const sub = allSubs[nextSubtitle++];
        if (!mounted) break;

        try {
          const subtitleSourceUrl = String(sub.url || "").trim();
          if (!subtitleSourceUrl || sub.bitmap || /\.(sup|idx)(?:[?#]|$)/i.test(sub.originalUrl || subtitleSourceUrl)) continue;

          if (isBrowserReadyVttUrl(subtitleSourceUrl)) {
            if (mounted) {
              setSubtitleBlobs((prev) =>
                prev[subtitleSourceUrl] === subtitleSourceUrl
                  ? prev
                  : { ...prev, [subtitleSourceUrl]: subtitleSourceUrl },
              );
            }
            continue;
          }

          if (subtitleSourceUrl.startsWith("file://")) {
            try {
              const fileResult = await (window as any).tatakaiRuntime?.readLocalFile?.(
                subtitleSourceUrl,
              );
              if (fileResult?.success && fileResult?.url) {
                if (mounted) {
                  setSubtitleBlobs((prev) => ({
                    ...prev,
                    [subtitleSourceUrl]: fileResult.url,
                  }));
                }
                continue;
              }
            } catch (err) {
              console.warn("Failed to read local subtitle file:", subtitleSourceUrl, err);
            }
          }

          const fetchCandidates = buildSubtitleFetchCandidates(
            subtitleSourceUrl,
            subtitleReferer,
            Boolean(isOffline),
            (url, referer) => getProxiedSubtitleUrl(url, referer),
          );

          let normalizedText = "";
          for (const candidateUrl of fetchCandidates) {
            try {
              const response = await fetchViaChain(candidateUrl, {
                headers: { Accept: "text/vtt, text/plain, */*" },
                signal: AbortSignal.timeout(10000),
              });

              if (!response.ok) continue;

              normalizedText = await fetchSubtitle(candidateUrl, { read: async () => decodeSubtitle(await response.arrayBuffer()) });
              if (normalizedText) break;
            } catch {
              // Continue trying the next candidate URL.
            }
          }

          if (normalizedText) {
            if (!mounted) continue;
            const blob = new Blob([normalizedText], { type: "text/vtt" });
            const blobUrl = URL.createObjectURL(blob);
            createdBlobUrls.push(blobUrl);

            if (mounted) {
              setSubtitleBlobs((prev) => ({ ...prev, [subtitleSourceUrl]: blobUrl }));
            }
          } else {
            console.warn("Failed to fetch subtitle:", sub.lang, subtitleSourceUrl);
          }
        } catch (e) {
          console.warn("Error prefetching subtitle", sub.lang, e);
        }
      }
    };
    void Promise.all(Array.from({ length: Math.min(4, allSubs.length) }, loadSubtitles));

    return () => {
      mounted = false;
      createdBlobUrls.forEach((blobUrl) => URL.revokeObjectURL(blobUrl));
    };
  }, [
    subtitles,
    customSubtitles,
    subtitleReferer,
    subtitleUserAgent,
    isOffline,
    setSubtitleBlobs,
  ]);

  return {
    handleSubtitleChange,
    handleCustomSubtitleUpload,
    visibleSubtitleOptions,
    currentInternalSubtitleTrackId,
    allRenderedSubtitles,
  };
}
