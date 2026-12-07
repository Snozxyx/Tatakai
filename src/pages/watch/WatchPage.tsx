import { usePublishSocialActivity } from '@/hooks/community/useSocialActivity';
import { mediaLanguageLabel, mediaLanguageScore, preferredAudioTrack } from '@/lib/mediaLanguage';
import { watchSourceAudioLanguage } from '@/lib/languageUtils';
import { useAppThemePresentation } from '@/hooks/ui/useAppThemePresentation';
import { CinemaWatchPage, CinemaWatchEpisodes } from '@/themes/cinema/CinemaWatchPage';
import { WATCH_GRID_CLASS, watchPlayerColumnClass, watchPlayerFrameClass, WATCH_EPISODE_PANEL_CLASS } from "@/components/watch/watchLayout";
import { FoldableWatchLayout } from '@/components/watch/FoldableWatchLayout';
import uiI18n from '@/lib/uiI18n';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
import { TorrentPreloadController } from '@/core/player/TorrentPreloadController';
import { useDeveloperMode } from '@/hooks/ui/useDeveloperMode';
import { SourceDebug } from '@/components/extensions/SourceDebug';
import { ExtensionRequired } from '@/components/extensions/ExtensionRequired';
import { Link, useParams, useNavigate, useLocation } from "react-router-dom";
import { Capacitor } from "@capacitor/core";
import {
  useEpisodeServers,
  useEpisodes,
  useAnimeInfo,
} from "@/hooks/api/useAnimeData";
import { useCombinedSourcesWithRefetch } from "@/hooks/media/useCombinedSources";
import { resolveExtensionApiBase } from "@/hooks/media/useExtensionSourceStream";
import type { EpisodeServer, Subtitle } from "@/types/anime";
import { Background } from "@/components/layout/Background";
import { Sidebar } from "@/components/layout/Sidebar";
import { MobileNav } from "@/components/layout/MobileNav";
import { GlassPanel } from "@/components/ui/GlassPanel";
import { Skeleton } from "@/components/ui/skeleton-custom";
import { VideoPlayer } from "@/components/video/VideoPlayer";
import { MobileVideoPlayer } from "@/components/video/MobileVideoPlayer";
import { NativeTorrentPlayer } from "@/components/video/NativeTorrentPlayer";
import { isTV } from '@/core/tv/device';
import { TVWatchView } from '@/pages/tv/TVWatchView';
import { DownloadButton as TVDownloadButton } from '@/components/video/controls/DownloadButton';
import { EmbedPlayer } from "@/components/video/EmbedPlayer";
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Volume2,
  Subtitles,
  Server,
  ListVideo,
  Eye,
  Globe,
  Star,
  Clock,
  RefreshCw,
  AlertCircle,
  Flag,
  Share2,
  Users,
  CircleCheck,
  Download,
  Upload,
  HardDrive,
  Wifi,
  LockKeyhole,
} from "lucide-react";
import { useVideoSettings } from "@/hooks/media/useVideoSettings";
import { useIsNativeApp, useIsDesktopApp, useIsMobileApp } from "@/hooks/ui/useIsNativeApp";
import { useIsMobile } from "@/hooks/ui/use-mobile";
import { hasTorrentService } from "@/lib/platform/platform";
import { debridOrchestrator } from "@/core/providers/debrid-orchestrator";
import { buildUniqueSimpleNameMap, getFriendlyServerName, getSimpleServerDisplayName } from "@/lib/serverNames";
import { updateLocalContinueWatching, getLocalContinueWatching, getLocalContinueWatchingForAnime } from "@/lib/localStorage";
import { hasFinishedEpisode } from "@/lib/continueWatching";
import { isIncognitoEnabled } from '@/lib/incognito';
import { getLocalTorrentSessionHistory, updateLocalTorrentSessionHistory, upsertLocalTorrentSessionHistory } from "@/lib/localStorage";
import { useAuth } from "@/contexts/AuthContext";
import { useUpdateWatchHistory } from '@/hooks/user/useWatchHistory';
import { useViewTracker, useAnimeViewCount, formatViewCount } from '@/hooks/user/useViews';
import { useWatchTracking } from '@/hooks/api/useAnalytics';
import { getProxiedVideoUrl } from "@/lib/api";
import { isAnyProxyUrl } from "@/core/extensions/mobile/mobileProxy";
import { cn } from "@/lib/utils";
import { clearDiscordRpc } from "@/lib/discordRpc";
import { ReportModal } from "@/components/ui/ReportModal";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { EpisodeComments } from "@/components/video/EpisodeComments";
import { TorrentSwitchDialog } from "@/components/watch/TorrentSwitchDialog";
import { TorrentSourcePanel } from "@/components/watch/TorrentSourcePanel";
import { TorrentSessionPanel } from "@/components/watch/TorrentSessionPanel";
import { ReviewPopup } from "@/components/ui/ReviewPopup";
import { OpenInAppButton } from "@/components/common/OpenInAppButton";
import { Button } from "@/components/ui/button";
import { SourceLanguageTabs } from "@/components/watch/SourceLanguageTabs";
import { SourceTypeBadge } from "@/components/watch/SourceTypeBadge";
import { normalizeWatchLanguageKey } from "@/lib/languageUtils";
import { toast } from "sonner";
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { trackEvent } from "@/lib/api";
import { fetchCombinedSources, isEpisodeUnaired } from "@/lib/api/api-client";
import { markProviderSourcesExpired } from "@/core/content/provider-orchestrator";
import {
  buildDubSubtitles,
  clearCachedCombinedSourcesByEpisodeAndCategory,
  clearSourceFailure,
  comboFailureKey,
  getPreferredServer,
  getSourceFailureCount,
  getSourceHealthScore,
  getRefererVariants,
  logPlaybackTelemetry,
  preflightSourceUrl,
  recordProviderQualityOutcome,
  recordSourceFailure,
  recordSourceHealth,
  selectSourceForServer,
  setPreferredServer,
  shouldAutoSkipSource,
  sortServersByHealth,
  DubQualityProfile,
} from "@/lib/watch/sourceIntelligence";

function toLocalFileUrl(filePath?: string): string {
  if (!filePath) return '';
  if (/^(https?:|blob:|data:)/i.test(filePath)) return filePath;
  // Already a tatakai-media:// URL — return as-is
  if (filePath.startsWith('tatakai-media://')) return filePath;
  // Already a file:// URL — convert to tatakai-media:// for Electron renderer safety
  if (filePath.startsWith('file://')) {
    const isElectron = typeof window !== 'undefined' && !!(window as any).electron;
    if (!isElectron) return filePath;
    // Extract path from file:// and rebuild as tatakai-media://
    const rawPath = filePath.replace(/^file:\/\/\//i, '').replace(/^file:\/\//i, '');
    const decoded = rawPath.replace(/ /g, '%20');
    return `tatakai-media:///${decoded}`;
  }
  // Raw Windows/Unix absolute path
  const normalized = filePath.replace(/\\/g, '/');
  const encoded = normalized.replace(/ /g, '%20');
  const isElectron = typeof window !== 'undefined' && !!(window as any).electron;
  if (isElectron) {
    // Use tatakai-media:// protocol which bypasses webSecurity for local files
    return /^[A-Za-z]:\//.test(normalized)
      ? `tatakai-media:///${encoded}`
      : `tatakai-media://${encoded}`;
  }
  return /^[A-Za-z]:\//.test(normalized)
    ? `file:///${encoded}`
    : normalized.startsWith('/') ? `file://${encoded}` : `file:///${encoded}`;
}

function joinLocalPath(root: string, child?: string): string {
  if (!child) return root;
  const separator = root.includes('\\') ? '\\' : '/';
  return `${root.replace(/[\\/]+$/g, '')}${separator}${String(child).replace(/^[\\/]+/g, '')}`;
}

/** Registry/provider key for the primary stream provider (displayed as "Nebula"). */
const NEBULA_KEY = "nebula";

/**
 * Identifies Nebula sources. Not an ordering hook — which server plays first is
 * the extension's call, expressed as `providerPriority` (see `availableServers`).
 * This is only used where Nebula's sources genuinely behave differently: it may
 * draw from the whole source pool rather than a provider-scoped slice, and it is
 * not an "official" source for attribution purposes.
 *
 * It sets `providerKey: 'nebula'` explicitly, so the key is the bare name — but
 * its `server` field names the player and audio track instead
 * (`nebula-megaplay-sub`, `nebula-megaplay-dub`), and other providers
 * (animeya, reanime, animelok) leave `providerKey` to fall back to that compound
 * form. Accept both shapes so a caller passing either field matches, and so a
 * source still in the host's 10-minute cache under the old `justanime-*` names
 * is still recognised.
 */
function isNebulaServer(serverName?: string | null): boolean {
  const name = String(serverName || '').trim().toLowerCase();
  return (
    name === NEBULA_KEY ||
    name.startsWith(`${NEBULA_KEY}-`) ||
    name === 'justanime' ||
    name.startsWith('justanime-')
  );
}

export default function WatchPage() {
  useUiTranslation();
  const cinema = useAppThemePresentation() === 'cinema';
  const { episodeId } = useParams<{ episodeId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  // Parse this before the debrid/torrent hooks below. Keeping it near the data
  // queries used to put early effects in the temporal dead zone when they
  // needed to cancel an in-flight debrid resolve on episode changes.
  const decodedEpisodeId = useMemo(() => {
    if (!episodeId) return "";
    const decoded = decodeURIComponent(episodeId);
    if (decoded.includes("?ep=")) {
      const [animeSlug, queryPart] = decoded.split("?ep=");
      return `${animeSlug}?ep=${queryPart}`;
    }
    return decoded;
  }, [episodeId]);
  const { user } = useAuth();
  const { settings } = useVideoSettings();
  const isNative = useIsNativeApp();
  const isDesktop = useIsDesktopApp(); // Only Electron/Tauri
  const isMobileApp = useIsMobileApp(); // Only Capacitor
  const isMobileViewport = useIsMobile();
  const torrentServiceAvailable = hasTorrentService();
  const queryClient = useQueryClient();
  const { enabled: isDeveloperMode } = useDeveloperMode();

  const isOfflineMode = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get('offline') === 'true';
  }, [location.search]);

  const offlinePath = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get('path') || '';
  }, [location.search]);

  const mobileOfflinePath = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get('mobilePath') || '';
  }, [location.search]);

  const mobileOfflineMetadata = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return {
      title: params.get('title') || 'Downloaded anime',
      episodeTitle: params.get('episodeTitle') || '',
      episodeNumber: Number(params.get('episode') || 0),
      poster: params.get('poster') || '',
    };
  }, [location.search]);

  const initialSeekSeconds = useMemo(() => {
    try {
      const params = new URLSearchParams(location.search);
      const t = params.get('t');
      if (!t) return undefined;
      const n = Number(t);
      return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined;
    } catch {
      return undefined;
    }
  }, [location.search]);

  const torrentSessionId = useMemo(() => {
    const params = new URLSearchParams(location.search);
    return params.get('sessionId') || '';
  }, [location.search]);

  const optimizeTorrentStorage = useMemo(() => {
    try {
      const raw = localStorage.getItem('tatakai_optimize_torrent_storage_v1');
      return raw == null ? true : raw === 'true';
    } catch {
      return true;
    }
  }, []);

  /**
   * The torrent the user clicked, held until they confirm the switch.
   *
   * Joining a swarm is not the same kind of act as loading a hosted stream — it
   * publishes the user's IP to every peer, uploads back to them, and writes the
   * whole release to disk — so it does not happen as a side effect of clicking a
   * source button. `TorrentSwitchDialog` states what changes and only then is
   * `playTorrentSource` allowed to run.
   */
  const [pendingTorrentSource, setPendingTorrentSource] = useState<any | null>(null);
  /** Where the engine writes, read from the runtime so the dialog shows the real path. */
  const [torrentDownloadPath, setTorrentDownloadPath] = useState<string>('');

  // Resolved when the confirmation is first needed rather than on mount — most
  // sessions never open a torrent, and this is an IPC round-trip.
  useEffect(() => {
    if (!pendingTorrentSource || torrentDownloadPath) return;
    let cancelled = false;
    void (async () => {
      try {
        const paths = await (window as any).tatakaiRuntime?.getTorrentStoragePaths?.();
        const resolved = String(paths?.torrentPath || paths?.cachePath || '').trim();
        if (!cancelled && resolved) setTorrentDownloadPath(resolved);
      } catch {
        // Non-fatal: the dialog just omits the path line.
      }
    })();
    return () => { cancelled = true; };
  }, [pendingTorrentSource, torrentDownloadPath]);

  const [torrentPlaybackSource, setTorrentPlaybackSource] = useState<null | {
    id: string;
    url: string;
    mode: 'torrent';
    quality?: string;
    sourceType?: string;
    providerName?: string;
    providerKey?: string;
    isEmbed?: boolean;
    isM3U8?: boolean;
  }>(null);
  const [debridPlaybackSource, setDebridPlaybackSource] = useState<null | {
    id: string;
    url: string;
    mode: 'debrid';
    quality?: string;
    sourceType: 'debrid';
    providerName: string;
    providerKey: string;
    isEmbed: false;
    isM3U8: boolean;
    filenameHint?: string;
    episodeNumber?: number;
  }>(null);
  const [debridPlaybackLoading, setDebridPlaybackLoading] = useState(false);
  const [torrentPlaybackLoading, setTorrentPlaybackLoading] = useState(false);
  const [torrentPlaybackError, setTorrentPlaybackError] = useState<string | null>(null);
  const [torrentLiveStats, setTorrentLiveStats] = useState<any | null>(null);
  const [torrentRetryTrigger, setTorrentRetryTrigger] = useState(0);
  const [autoRepairCount, setAutoRepairCount] = useState(0);
  const torrentCompletionHandledRef = useRef(false);
  const lastPlaybackTimeRef = useRef(0);
  const [startedPlaybackEpisode, setStartedPlaybackEpisode] = useState<string | null>(null);
  const debridResolveGenerationRef = useRef(0);

  const leaveDebridPlayback = useCallback(() => {
    // The provider calls themselves cannot be aborted on every transport, so a
    // generation guard prevents a late result from replacing a newer source.
    debridResolveGenerationRef.current += 1;
    setDebridPlaybackSource(null);
    setDebridPlaybackLoading(false);
  }, []);

  useEffect(() => {
    leaveDebridPlayback();
  }, [decodedEpisodeId, leaveDebridPlayback]);

  useEffect(() => () => {
    debridResolveGenerationRef.current += 1;
  }, []);

  const formatTorrentRate = useCallback((value?: number) => {
    if (!Number.isFinite(value || 0) || (value || 0) <= 0) return '0 KB/s';
    const kb = (value || 0) / 1024;
    if (kb < 1024) return `${kb.toFixed(kb >= 100 ? 0 : 1)} KB/s`;
    const mb = kb / 1024;
    return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB/s`;
  }, []);

  const formatTorrentBytes = useCallback((value?: number) => {
    const bytes = Number(value || 0);
    if (!Number.isFinite(bytes) || bytes <= 0) return '0 MB';
    const mb = bytes / 1024 / 1024;
    if (mb < 1024) return `${mb.toFixed(mb >= 100 ? 0 : 1)} MB`;
    const gb = mb / 1024;
    return `${gb.toFixed(gb >= 100 ? 0 : 1)} GB`;
  }, []);

  const torrentProgressPercent = useMemo(() => {
    const raw = Number(torrentLiveStats?.progress ?? 0);
    if (!Number.isFinite(raw)) return 0;
    return Math.max(0, Math.min(100, raw));
  }, [torrentLiveStats?.progress]);

  /**
   * Leave the live torrent session and hand playback back to the hosted streams.
   *
   * The `?sessionId=` param is the single source of truth for "a torrent is
   * playing" — the stream-url effect, the timeline lock and the takeover flag all
   * key off it. Stopping the engine without stripping it left the page in a state
   * where the torrent branch still won every decision, so the user could not get
   * back to a normal source without a reload. Both actions belong together.
   */
  const leaveTorrentSession = useCallback(() => {
    const runtime = (window as any).tatakaiRuntime;

    if (torrentSessionId && typeof runtime?.stopTorrentSession === 'function') {
      // Same policy as finishing an episode: a completed file is worth keeping,
      // a partial one under storage optimization is not.
      const keepCompletedFile = Boolean(torrentLiveStats?.done || torrentProgressPercent >= 100);
      const destroyStore = Boolean(optimizeTorrentStorage && !keepCompletedFile);
      void runtime.stopTorrentSession(torrentSessionId, { destroyStore }).catch(() => { });
    }

    setTorrentPlaybackSource(null);
    setTorrentPlaybackLoading(false);
    setTorrentPlaybackError(null);
    setTorrentLiveStats(null);

    const params = new URLSearchParams(location.search);
    if (params.has('sessionId')) {
      params.delete('sessionId');
      const query = params.toString();
      navigate(query ? `${location.pathname}?${query}` : location.pathname, { replace: true });
    }
  }, [
    torrentSessionId,
    torrentLiveStats?.done,
    torrentProgressPercent,
    optimizeTorrentStorage,
    location.search,
    location.pathname,
    navigate,
  ]);

  /**
   * Play a torrent source that the user clicked in the server list.
   *
   * Torrent sources are excluded from `playbackSources` on purpose — a magnet URI
   * is not something a media element can load — and until now that meant
   * clicking one did nothing visible at all: it was selected, then silently
   * dropped. The torrent engine is what turns a magnet into a playable URL, and
   * everything downstream of a live session already works, keyed off the
   * `?sessionId=` search param. So all this has to do is start the session and
   * put its id in the URL; the effect above takes it from there.
   */
  const playTorrentSource = useCallback(async (source: any) => {
    const magnet = String(source?.magnetLink || source?.url || '');
    if (!/^magnet:/i.test(magnet)) {
      setTorrentPlaybackError('This torrent has no magnet link to start from.');
      return;
    }

    const debridProvider = debridOrchestrator.getActiveProviderName();
    if (debridProvider) {
      const generation = ++debridResolveGenerationRef.current;
      leaveTorrentSession();
      pendingPlaybackCommitRef.current = true;
      setCommittedPlaybackSource(null);
      setCommittedPlaybackHeaders(null);
      setLockedSourceUrl(null);
      setDebridPlaybackSource(null);
      setDebridPlaybackLoading(true);
      setTorrentPlaybackError(null);

      const filenameHint = String(source?.torrentTitle || source?.title || source?.name || '');
      const episodeNumber = Number(source?.episodeNumber) || undefined;

      try {
        // Resolve once here, before choosing desktop or mobile playback. Both
        // players now receive the same concrete HTTP URL and never race by
        // creating the provider torrent twice (plus the orchestrator's
        // 10min magnet cache dedupes re-mounts).
        const aborter = new AbortController();
        const genAtStart = generation;
        const onAbort = () => aborter.abort();
        // Store aborter so unmount/navigation cancels polling instead of
        // hammering the API in the background.
        (debridResolveGenerationRef as { currentAbort?: AbortController }).currentAbort?.abort();
        (debridResolveGenerationRef as { currentAbort?: AbortController }).currentAbort = aborter;
        const resolvedUrl = await debridOrchestrator.resolveMagnetToStream(magnet, {
          episodeNumber,
          filenameHint,
          signal: aborter.signal,
          onProgress: (state, progress) => {
            if (genAtStart !== debridResolveGenerationRef.current) return;
            const pct = typeof progress === 'number' && Number.isFinite(progress) && progress > 0
              ? ` ${Math.round(progress)}%`
              : '';
            // Uncached torrents prepare for minutes — surface state so the
            // spinner reads as progress, not a hang.
            setTorrentPlaybackError(`Preparing via ${debridProvider === 'torbox' ? 'TorBox' : 'Real-Debrid'} (${state}${pct})…`);
          },
        });
        if (generation !== debridResolveGenerationRef.current) return;

        setTorrentPlaybackError(null);
        setDebridPlaybackSource({
          id: magnet,
          url: resolvedUrl,
          mode: 'debrid',
          quality: source?.quality,
          sourceType: 'debrid',
          providerName: debridProvider === 'torbox' ? 'TorBox' : 'Real-Debrid',
          providerKey: debridProvider,
          isEmbed: false,
          isM3U8: /\.m3u8(?:$|[?#/])/i.test(resolvedUrl),
          filenameHint,
          episodeNumber,
        });
      } catch (error: any) {
        if (generation !== debridResolveGenerationRef.current) return;
        const message = error?.message || uiI18n.t('app.could_not_resolve_this_release_with_the_selected_f8b49fce');
        toast.error(message);
      } finally {
        if (generation === debridResolveGenerationRef.current) {
          setDebridPlaybackLoading(false);
        }
      }
      return;
    }

    leaveDebridPlayback();
    const runtime = (window as any).tatakaiRuntime;
    if (!torrentServiceAvailable || typeof runtime?.startTorrentSession !== 'function') {
      setTorrentPlaybackError('Torrent playback is unavailable in this app build.');
      return;
    }

    setTorrentPlaybackLoading(true);
    setTorrentPlaybackError(
      // Indexer seeder counts are frequently stale, so a 0 is worth trying and
      // worth warning about rather than refusing outright.
      Number(source?.seeders ?? 0) === 0
        ? 'No seeders reported for this release — trying anyway...'
        : 'Starting torrent...'
    );
    setAutoRepairCount(0);

    // Tear the previous stream down *before* the await, not after.
    //
    // `committedPlaybackSource` is deliberately sticky so the player does not
    // churn while sources are still resolving, which meant the source the user
    // was watching stayed committed for the whole "session starting" window and
    // kept playing underneath the torrent. An embed was the worst case: the
    // iframe stayed mounted and audible. Clearing it here — and re-arming the
    // commit flag so the torrent URL is allowed to take its place — is what
    // actually stops the old stream.
    //
    // These live in the body only. They are declared further down the component,
    // so naming them in this callback's dependency array would be a TDZ error.
    pendingPlaybackCommitRef.current = true;
    setCommittedPlaybackSource(null);
    setCommittedPlaybackHeaders(null);
    setLockedSourceUrl(null);
    setTorrentPlaybackSource(null);
    setTorrentLiveStats(null);

    try {
      // The session manager accepts a magnet in place of an info hash and pulls
      // the hash out itself. `autoSelectLargest` is what makes season packs work
      // as well as single-episode releases.
      const started = await runtime.startTorrentSession(magnet, {
        magnet,
        fileIndex: source.fileIndex,
        autoSelectLargest: source.fileIndex == null,
        optimizeStorage: optimizeTorrentStorage,
      });

      if (started?.sessionId) {
        const params = new URLSearchParams(location.search);
        params.set('sessionId', started.sessionId);
        navigate(`${location.pathname}?${params.toString()}`, { replace: true });
        return;
      }

      setTorrentPlaybackLoading(false);
      setTorrentPlaybackError(String(started?.error || 'Could not start this torrent.'));
    } catch (err: any) {
      setTorrentPlaybackLoading(false);
      setTorrentPlaybackError(err?.message || 'Could not start this torrent.');
    }
  }, [torrentServiceAvailable, optimizeTorrentStorage, location.search, location.pathname, navigate, leaveTorrentSession, leaveDebridPlayback]);

  const torrentVerified = Boolean(torrentSessionId && torrentLiveStats?.done === true && torrentLiveStats?.verified !== false);
  const torrentTimelineLocked = Boolean(torrentSessionId && !torrentVerified);

  /**
   * True from the moment a torrent is confirmed until the session is left.
   *
   * While it holds, no hosted stream may be handed to the player at all. Without
   * it the previous source kept playing after a torrent was selected: for the
   * whole window between "session starting" and "stream URL resolved",
   * `torrentPlaybackSource` is still null, so the playback candidate fell back to
   * `resolvedSelectedSource` and `playbackSources` still listed every direct
   * stream — and VideoPlayer plays `sources[0]` on auto.
   */
  const torrentTakeoverActive = Boolean(
    torrentSessionId || torrentPlaybackLoading || torrentPlaybackSource,
  );
  const debridTakeoverActive = debridPlaybackLoading || Boolean(debridPlaybackSource);
  const playbackTakeoverActive = torrentTakeoverActive || debridTakeoverActive;

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      if (!torrentServiceAvailable || !torrentSessionId || !(window as any).tatakaiRuntime?.getTorrentStreamUrl) {
        setTorrentPlaybackSource(null);
        setTorrentPlaybackLoading(false);
        setTorrentPlaybackError(null);
        setTorrentLiveStats(null);
        return;
      }

      setTorrentPlaybackLoading(true);
      setTorrentPlaybackError(null);

      try {
        const stream = await (window as any).tatakaiRuntime.getTorrentStreamUrl(torrentSessionId);
        if (cancelled) return;

        if (!stream?.success || !stream.url) {
          // If metadata is still resolving, we don't set a hard error yet
          if (stream?.error === 'metadata_not_ready') {
            setTorrentPlaybackError('Resolving torrent metadata...');
            setTimeout(() => {
              if (!cancelled) setTorrentRetryTrigger(prev => prev + 1);
            }, 2000);
          } else if (stream?.error === 'session_not_found') {
            // Session might be lost (app restart), try to recover from history
            const history = getLocalTorrentSessionHistory();
            const session = history.find(s => s.sessionId === torrentSessionId);
            const sessionStopped = Boolean(session && session.status !== 'active');

            if (sessionStopped) {
              setTorrentPlaybackError('Torrent session stopped.');
              return;
            }

            if (session?.infoHash && (window as any).tatakaiRuntime?.startTorrentSession) {
              setTorrentPlaybackError('Reconnecting to torrent session...');
              try {
                const restart = await (window as any).tatakaiRuntime.startTorrentSession(session.infoHash, {
                  fileIndex: session.fileIndex,
                  autoSelectLargest: session.fileIndex == null
                });
                if (restart?.sessionId && restart.sessionId !== torrentSessionId) {
                  const params = new URLSearchParams(location.search);
                  params.set('sessionId', restart.sessionId);
                  navigate(`${location.pathname}?${params.toString()}`, { replace: true });
                }

                if (restart?.success) {
                  setTorrentRetryTrigger(prev => prev + 1);
                  return;
                }

                if (
                  restart?.retryable ||
                  restart?.error === 'metadata_timeout' ||
                  restart?.error === 'metadata_files_pending' ||
                  restart?.error === 'metadata_pending'
                ) {
                  setTorrentPlaybackError('Resolving torrent metadata...');
                  setTimeout(() => {
                    if (!cancelled) setTorrentRetryTrigger(prev => prev + 1);
                  }, 2500);
                  return;
                }
              } catch (e) {
                console.error('Failed to auto-restart torrent session:', e);
              }
            }

            setTorrentPlaybackError('Connecting to torrent session...');
            setTimeout(() => {
              if (!cancelled) setTorrentRetryTrigger(prev => prev + 1);
            }, 1500);
          } else if (stream?.error === 'prebuffer_timeout') {
            // Prebuffer timed out, but we might have SOME data. The bridge handles this 
            // but if it still fails, we show a specific message.
            setTorrentPlaybackError('Buffering taking longer than expected. Please wait...');
            setTimeout(() => {
              if (!cancelled) setTorrentRetryTrigger(prev => prev + 1);
            }, 2000);
          } else if (stream?.error === 'transcode_not_ready') {
            // Stream-bridge polls internally for up to 45s, so this should be rare.
            // If it still appears, wait a bit longer before retrying.
            setTorrentPlaybackError('Preparing video stream...');
            setTimeout(() => {
              if (!cancelled) setTorrentRetryTrigger(prev => prev + 1);
            }, 3000);
          } else if (stream?.error === 'transcode_timeout') {
            // ffmpeg took over 45s to produce a manifest — retry once.
            setTorrentPlaybackError('Stream preparation timed out. Retrying...');
            setTimeout(() => {
              if (!cancelled) setTorrentRetryTrigger(prev => prev + 1);
            }, 3000);
          } else {
            // Generic failure - might be transient (e.g. tracker delay), retry up to 5 times
            if (autoRepairCount < 8) {
              setAutoRepairCount(prev => prev + 1);
              setTorrentPlaybackError(`Stream connection failed (${stream?.error || 'unknown'}). Retrying...`);
              setTimeout(() => {
                if (!cancelled) setTorrentRetryTrigger(prev => prev + 1);
              }, 1500);
              return;
            }
            setTorrentPlaybackError(String(stream?.error || 'Failed to resolve torrent stream'));
          }
          return;
        }

        const streamUrl = String(stream.url);
        if (Number.isFinite(Number(stream.fileIndex))) {
          (window as any).currentFileIndex = Number(stream.fileIndex);
        }
        setTorrentPlaybackSource({
          id: torrentSessionId,
          url: streamUrl,
          mode: 'torrent',
          sourceType: 'torrent',
          providerName: 'Torrent session',
          providerKey: 'torrent-session',
          isEmbed: false,
          // When the runtime returns a remuxed HLS manifest, let the player auto-detect HLS.
          // Mode detection also checks `url.includes('.m3u8')`, but this keeps it explicit.
          isM3U8: Boolean((stream as any).isM3U8),
        });
        setTorrentLiveStats((current: any) => ({
          ...(current || {}),
          sessionId: torrentSessionId,
          name: stream.name || current?.name,
          fileName: stream.name || current?.fileName,
          fileIndex: stream.fileIndex ?? current?.fileIndex,
          infoHash: stream.infoHash || current?.infoHash,
          rawUrl: (stream as any).rawUrl || current?.rawUrl,
        }));
      } catch (err: any) {
        if (!cancelled) {
          // Automatic Auto-Repair attempt for 'Failed to resolve'
          if (autoRepairCount < 3 && (err?.message?.includes('resolve') || err?.message?.includes('timeout'))) {
            setAutoRepairCount(prev => prev + 1);
            setTorrentPlaybackError(`Stream unstable. Auto-repair attempt ${autoRepairCount + 1}/3...`);
            setTimeout(() => {
              if (!cancelled) setTorrentRetryTrigger(prev => prev + 1);
            }, 1500);
            return;
          }

          setTorrentPlaybackError(err?.message || 'Failed to resolve torrent stream');
          setTorrentLiveStats((current: any) => ({
            ...(current || {}),
            sessionId: torrentSessionId,
            error: err?.message || 'Failed to resolve torrent stream',
          }));
        }
      } finally {
        if (!cancelled) {
          setTorrentPlaybackLoading(false);
        }
      }
    };

    void run();

    return () => {
      cancelled = true;
    };
  }, [torrentServiceAvailable, torrentSessionId, torrentRetryTrigger]);

  useEffect(() => {
    if (!torrentServiceAvailable || !torrentSessionId || !(window as any).tatakaiRuntime) {
      return;
    }

    let cancelled = false;
    const runtime = (window as any).tatakaiRuntime;

    // Listen for metadata-ready event to retry stream resolution
    const stopMetadataReady = runtime.onTorrentMetadataReady?.((data: any) => {
      if (data?.sessionId === torrentSessionId) {
        setTorrentRetryTrigger(prev => prev + 1);
        toast.success(uiI18n.t('app.torrent_metadata_resolved_starting_stream_6895291f'));
      }
    });

    const refreshTorrentStats = async () => {
      try {
        const stats = await runtime.getTorrentStats?.(torrentSessionId);
        if (!cancelled && stats?.success) {
          setTorrentLiveStats((current: any) => ({
            ...(current || {}),
            ...stats,
            sessionId: torrentSessionId,
          }));
        }
      } catch {
        // ignore transient polling failures
      }
    };

    const stopProgress = runtime.onTorrentProgress?.((stats: any) => {
      if (cancelled || stats?.sessionId !== torrentSessionId) return;
      setTorrentLiveStats((current: any) => ({
        ...(current || {}),
        ...stats,
        sessionId: torrentSessionId,
      }));

      if (stats?.availability === 'no_peers') {
        setTorrentPlaybackError(stats.availabilityMessage || 'No peers or seeders found. Try another torrent release.');
        return;
      }

      const transcodeStatus = String(stats?.transcode?.status || '').toLowerCase();
      const transcodePercent = stats?.transcode?.percent;
      if (transcodeStatus === 'running') {
        const pctText = Number.isFinite(transcodePercent) ? uiI18n.t('app.i18n_value_0_08b700b3', { value0: Math.max(0, Math.min(99, Math.round(transcodePercent))) }) : '';
        setTorrentPlaybackError(`Preparing multi-audio stream${pctText}...`);
      } else if (transcodeStatus === 'ready') {
        setTorrentPlaybackError((current: string | null) => (
          current && current.toLowerCase().includes('preparing multi-audio stream') ? null : current
        ));
      } else if (transcodeStatus === 'error') {
        setTorrentPlaybackError('Multi-audio stream preparation failed. Retrying...');
      }
    });

    void refreshTorrentStats();
    const interval = window.setInterval(refreshTorrentStats, 5000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      stopProgress?.();
      stopMetadataReady?.();
    };
  }, [torrentServiceAvailable, torrentSessionId]);

  useEffect(() => {
    if (!torrentSessionId) return;

    const handleTorrentServiceRestarted = () => {
      setTorrentPlaybackSource(null);
      setTorrentLiveStats((current: any) => ({
        ...(current || {}),
        done: false,
        verified: false,
      }));
      setTorrentPlaybackError('Torrent service restarted. Reconnecting...');
      setTorrentRetryTrigger(prev => prev + 1);
    };

    window.addEventListener('tatakai-torrent-service-restarted', handleTorrentServiceRestarted);
    return () => window.removeEventListener('tatakai-torrent-service-restarted', handleTorrentServiceRestarted);
  }, [torrentSessionId]);

  // ── Torrent completion → disconnect peers without stopping session ──────
  // When the torrent finishes downloading, we disconnect from the swarm
  // (disconnect peers) to stop upload/download activity. We keep the session
  // alive so the local HTTP stream server can continue serving the file,
  // which avoids Electron webSecurity blocking direct file:// protocol URLs.
  useEffect(() => {
    if (!torrentServiceAvailable || !torrentSessionId) return;
    if (!torrentLiveStats?.done) {
      // Reset the completion flag when torrent is not done (e.g. new session)
      torrentCompletionHandledRef.current = false;
      return;
    }
    if (torrentCompletionHandledRef.current) return;
    torrentCompletionHandledRef.current = true;

    const runtime = (window as any).tatakaiRuntime;

    const handleTorrentCompleted = async () => {
      try {
        console.log('[WatchPage] Torrent complete — disconnecting peers to stop swarm activity');

        // Disconnect all peers from the completed torrent to save bandwidth
        try {
          if (runtime?.disconnectTorrentPeers) {
            await runtime.disconnectTorrentPeers(torrentSessionId);
            console.log('[WatchPage] Torrent peers disconnected after completion.');
          } else {
            console.warn('[WatchPage] disconnectTorrentPeers method not available on runtime.');
          }
        } catch (err: any) {
          console.warn('[WatchPage] Failed to disconnect torrent peers:', err?.message);
        }

        // Clear any torrent error (e.g. buffering messages)
        setTorrentPlaybackError(null);

        // Update session history
        try {
          updateLocalTorrentSessionHistory(torrentSessionId, {
            status: 'completed',
            progress: 100,
            endedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          });
        } catch { /* ignore */ }

        // Re-fetch stream URL so the player switches from HLS to the direct
        // WebTorrent HTTP URL. The direct URL supports range requests, giving
        // the player full native seeking capability without HLS limitations.
        // Small delay to let the session manager recognize the completed state.
        setTimeout(() => {
          setTorrentRetryTrigger(prev => prev + 1);
        }, 500);

        toast.success(uiI18n.t('app.download_complete_playing_from_local_file_78503eb1'));
      } catch (err: any) {
        console.error('[WatchPage] Failed to handle torrent completion:', err);
      }
    };

    void handleTorrentCompleted();
  }, [torrentServiceAvailable, torrentSessionId, torrentLiveStats?.done]);

  // Extract anime ID (everything before ?ep=)
  const animeId = useMemo(() => {
    if (!decodedEpisodeId) return "";
    return decodedEpisodeId.split("?")[0];
  }, [decodedEpisodeId]);

  const [category, setCategory] = useState<"sub" | "dub">(() => {
    // Check if there's a saved preference from continue watching
    const savedHistory = getLocalContinueWatching();
    const saved = savedHistory.find(h => h.episodeId === decodedEpisodeId) ?? getLocalContinueWatchingForAnime(animeId);
    return saved?.category || "sub";
  });
  const [selectedServerIndex, setSelectedServerIndex] = useState(-1); // -1 = not yet initialized
  const [selectedLangCode, setSelectedLangCode] = useState<string | null>(() => {
    // Load saved language preference from continue watching
    const savedHistory = getLocalContinueWatching();
    const saved = savedHistory.find(h => h.episodeId === decodedEpisodeId) ?? getLocalContinueWatchingForAnime(animeId);
    return saved?.languageCode || (settings.audioLanguage === 'auto' ? null : settings.audioLanguage);
  });
  const [selectedProviderServerKey, setSelectedProviderServerKey] = useState<string | null>(null);
  const [preferredServerName, setPreferredServerName] = useState<string | null>(() => {
    const storedPreferred = getPreferredServer(animeId);
    if (storedPreferred) return storedPreferred;
    // Check if there's a saved server preference from continue watching
    const savedHistory = getLocalContinueWatching();
    const saved = savedHistory.find(h => h.episodeId === decodedEpisodeId) ?? getLocalContinueWatchingForAnime(animeId);
    return saved?.serverName || null;
  });
  const [failedServers, setFailedServers] = useState<Set<string>>(new Set());
  const [showReviewPopup, setShowReviewPopup] = useState(false);
  const [isReportModalOpen, setIsReportModalOpen] = useState(false);
  const [offlineSources, setOfflineSources] = useState<any[]>([]);
  const [offlineManifest, setOfflineManifest] = useState<any>(null);
  const [offlineSubtitles, setOfflineSubtitles] = useState<Array<{ lang: string; url: string; label?: string }>>([]);
  const [dubProfile, setDubProfile] = useState<DubQualityProfile>(() => {
    try {
      return (localStorage.getItem("watch-dub-quality-profile") as DubQualityProfile) || "balanced";
    } catch {
      return "balanced";
    }
  });
  const [showSourceDebug, setShowSourceDebug] = useState(false);
  const [activeSourceLanguage, setActiveSourceLanguage] = useState("all");
  const [refererRetryIndex, setRefererRetryIndex] = useState(0);
  const [sourceReady, setSourceReady] = useState(true);
  const [sourcePreflightError, setSourcePreflightError] = useState<string | null>(null);
  const [newProviderCount, setNewProviderCount] = useState(0);
  const [providerFeedUpdatedAt, setProviderFeedUpdatedAt] = useState<number | null>(null);
  const [lockedSourceUrl, setLockedSourceUrl] = useState<string | null>(null);
  // Exact source picked from the language-grouped list. `(langCode, providerName)`
  // is not unique — one provider can return a dozen sources for the same episode,
  // so keying selection on it highlighted (and played) all of them at once.
  const [preferredSourceUrl, setPreferredSourceUrl] = useState<string | null>(null);
  const [blockedSourceUrls, setBlockedSourceUrls] = useState<Record<string, number>>({});
  const [committedPlaybackSource, setCommittedPlaybackSource] = useState<any | null>(null);
  const [committedPlaybackHeaders, setCommittedPlaybackHeaders] = useState<{ Referer?: string; "User-Agent"?: string;[key: string]: string | undefined } | null>(null);
  const previousProviderCountRef = useRef<number | null>(null);
  const selectedServerNameRef = useRef<string | null>(null);
  const pendingPlaybackCommitRef = useRef(true);
  const failoverTimeoutRef = useRef<number | null>(null);

  // Arm the app-level ad/popunder blocker for the lifetime of this page only.
  // Third-party embeds are the sole place the app renders untrusted markup, so
  // filtering the rest of the app can only produce false positives. Fans out
  // to desktop (`ad-blocker.cjs`) and Android (`SecurityState`) alike.
  useEffect(() => {
    let active = true;
    void import('@/core/mobile/securityBridge').then(({ setWatchActiveBridge }) => {
      if (active) setWatchActiveBridge(true);
    }).catch(() => undefined);
    return () => {
      active = false;
      void import('@/core/mobile/securityBridge').then(({ setWatchActiveBridge }) => {
        setWatchActiveBridge(false);
      }).catch(() => undefined);
    };
  }, []);

  useEffect(() => {
    if (!isDeveloperMode && showSourceDebug) {
      setShowSourceDebug(false);
    }
  }, [isDeveloperMode, showSourceDebug]);

  const { data: serversData, isLoading: loadingServers } =
    useEpisodeServers(isOfflineMode ? '' : decodedEpisodeId);
  const isGenericTorrent = animeId.startsWith('torrent-') || animeId.startsWith('generic-');
  // Also skip API calls for offline/imported local episode IDs
  const isLocalOfflineEpisode = isOfflineMode || animeId.startsWith('local-') || animeId.startsWith('auto-') || animeId.startsWith('imported-');
  const skipApiCalls = isGenericTorrent || isLocalOfflineEpisode;

  // Load data - skip if it's a generic torrent or local offline episode to avoid unnecessary API calls
  const { data: animeData } = useAnimeInfo(!skipApiCalls ? animeId : '');
  const { data: episodesData } = useEpisodes(!skipApiCalls ? animeId : '');
  usePublishSocialActivity(animeData?.info?.name ? { kind: 'watching', title: animeData.info.name, href: `/anime/${encodeURIComponent(animeId)}`, image: animeData.info.poster } : null);

  // Update torrent session history
  useEffect(() => {
    if (torrentSessionId && torrentLiveStats?.name) {
      const history = getLocalTorrentSessionHistory();
      const existing = history.find((entry) => entry.sessionId === torrentSessionId);
      const infoHash = torrentLiveStats.infoHash || existing?.infoHash;

      const payload = {
        infoHash,
        torrentName: torrentLiveStats.name,
        animeId,
        animeName: animeData?.info?.name,
        animePoster: animeData?.info?.poster,
        episodeId: decodedEpisodeId,
        fileName: torrentLiveStats.fileName || torrentLiveStats.name,
        fileIndex: torrentLiveStats.fileIndex,
        status: 'active' as const,
        progress: torrentLiveStats.progress,
        seeders: torrentLiveStats.seeders,
        leechers: torrentLiveStats.leechers,
      };

      if (existing) {
        updateLocalTorrentSessionHistory(torrentSessionId, payload);
      } else {
        upsertLocalTorrentSessionHistory({
          sessionId: torrentSessionId,
          ...payload,
        });
      }
    }
  }, [torrentSessionId, torrentLiveStats, animeData, animeId, decodedEpisodeId]);

  // View tracking
  const { data: viewCount } = useAnimeViewCount(animeId);
  useViewTracker(animeId, decodedEpisodeId);

  // Reset offline state when path or episode changes
  useEffect(() => {
    if (isOfflineMode) {
      // Reset states to prevent stale data from previous navigation
      setOfflineSources([]);
      setOfflineManifest(null);
      setOfflineSubtitles([]);
    }
  }, [isOfflineMode, offlinePath, mobileOfflinePath, decodedEpisodeId]);

  useEffect(() => {
    if (isOfflineMode && (offlinePath || mobileOfflinePath)) {
      const loadOfflineContent = async () => {
        try {
          if (mobileOfflinePath) {
            const nativeOffline = mobileOfflinePath.startsWith('native-offline://')
              ? await (await import('@/core/download/mobile/nativeDownloads')).resolveNativeOfflineEpisode(decodedEpisodeId, mobileOfflinePath)
              : null;
            const manifest = {
              animeName: mobileOfflineMetadata.title,
              poster: mobileOfflineMetadata.poster || undefined,
              episodes: [{
                id: decodedEpisodeId,
                number: mobileOfflineMetadata.episodeNumber || undefined,
                title: mobileOfflineMetadata.episodeTitle || `Episode ${mobileOfflineMetadata.episodeNumber}`,
                file: mobileOfflinePath,
              }],
            };
            setOfflineManifest(manifest);
            setOfflineSubtitles(nativeOffline?.subtitles || []);

            // Torrent downloads are reattached by the existing session effect.
            // Direct files and downloaded HLS playlists can go straight to the
            // native player. Convert raw paths saved by older app versions.
            if (/^torrent-session:\/\//i.test(mobileOfflinePath)) {
              setOfflineSources([]);
              return;
            }
            const sourceUrl = nativeOffline?.url || (/^(https?:|blob:|data:)/i.test(mobileOfflinePath)
              ? mobileOfflinePath
              : Capacitor.convertFileSrc(mobileOfflinePath));
            setOfflineSources([{
              url: sourceUrl,
              isM3U8: /\.m3u8(?:$|[?#])/i.test(sourceUrl),
              quality: 'Downloaded',
            }]);
            return;
          }

          let manifest: any = null;
          const electronBridge = (window as any).electron;
          if (electronBridge?.getOfflineLibrary) {
            const library = await electronBridge.getOfflineLibrary();
            const entry = Array.isArray(library)
              ? library.find((item: any) => String(item.path || '') === offlinePath)
              : null;
            if (entry) {
              manifest = {
                animeName: entry.name,
                poster: entry.poster,
                episodes: Array.isArray(entry.episodes) ? entry.episodes : [],
              };
            }
          }

          if (!manifest) {
            const manifestUrl = toLocalFileUrl(joinLocalPath(offlinePath, 'manifest.json'));
            const response = await fetch(manifestUrl);
            manifest = await response.json();
          }
          setOfflineManifest(manifest);

          // Try to find episode by ID first
          let ep = manifest.episodes.find((e: any) => e.id === decodedEpisodeId);

          // If not found by ID, try to find by episode number (fallback for older downloads)
          if (!ep && manifest.episodes.length > 0) {
            // Extract episode number from ID if possible (e.g., "anime-ep-1" -> 1)
            const epNumMatch = decodedEpisodeId.match(/ep[_-]?(\d+)/i) || decodedEpisodeId.match(/(\d+)$/);
            const epNum = epNumMatch ? parseInt(epNumMatch[1]) : null;

            if (epNum !== null) {
              ep = manifest.episodes.find((e: any) => e.number === epNum);
            }

            // Last resort: use first episode if this is the first navigation
            if (!ep) {
              console.warn(`Episode ID "${decodedEpisodeId}" not found in manifest. Using first episode.`);
              ep = manifest.episodes[0];
            }
          }

          if (ep) {
            console.log(`Loading offline episode: ${ep.id || ep.number} from ${offlinePath}/${ep.file}`);

            // For Electron: convert local file path to HTTP stream URL via IPC.
            // This enables Chromium to play MKV/AVI files with proper range request support.
            let sourceUrl = toLocalFileUrl(joinLocalPath(offlinePath, ep.file));
            const electronBridge = (window as any).electron;
            if (electronBridge?.streamLocalFile) {
              try {
                const result = await electronBridge.streamLocalFile(sourceUrl);
                if (result?.success && result.url) {
                  sourceUrl = result.url;
                  console.log(`[WatchPage] Streaming via HTTP: ${sourceUrl}`);
                }
              } catch (streamErr) {
                console.warn('[WatchPage] streamLocalFile failed, falling back to direct URL:', streamErr);
              }
            }

            setOfflineSources([{
              url: sourceUrl,
              isM3U8: false,
              quality: 'Downloaded'
            }]);

            // Load subtitles if available in manifest
            if (ep.subtitles && Array.isArray(ep.subtitles)) {
              const subs = await Promise.all(ep.subtitles.map(async (sub: any) => {
                const localSubPath = toLocalFileUrl(joinLocalPath(offlinePath, sub.file || sub.url));
                let subUrl = localSubPath;

                // For Electron: read subtitle file as data: URL via IPC
                // data: URLs work reliably with <track> elements (no CORS issues)
                const electronBridge = (window as any).electron;
                const readLocalFile = (window as any).tatakaiRuntime?.readLocalFile;
                if (typeof readLocalFile === 'function') {
                  try {
                    const result = await readLocalFile(localSubPath);
                    if (result?.success && result.url) {
                      subUrl = result.url;
                    }
                  } catch {
                    // Fall back to HTTP stream URL
                    if (electronBridge?.streamLocalFile) {
                      try {
                        const streamResult = await electronBridge.streamLocalFile(localSubPath);
                        if (streamResult?.success && streamResult.url) subUrl = streamResult.url;
                      } catch { /* keep original */ }
                    }
                  }
                }
                return { lang: sub.lang, label: sub.label || sub.lang, url: subUrl };
              }));
              setOfflineSubtitles(subs.filter((sub: any) => sub.url));
              console.log('Loaded offline subtitles:', subs.length);
            } else {
              setOfflineSubtitles([]);
            }
          } else {
            console.error('No episodes found in offline manifest');
            setOfflineSources([]);
            setOfflineSubtitles([]);
          }
        } catch (err) {
          console.error('Failed to load offline manifest:', err);
          setOfflineSources([]);
          setOfflineManifest(null);
          setOfflineSubtitles([]);
        }
      };
      loadOfflineContent();
    }
  }, [isOfflineMode, offlinePath, mobileOfflinePath, mobileOfflineMetadata, decodedEpisodeId]);

  useEffect(() => {
    try {
      localStorage.setItem("watch-dub-quality-profile", dubProfile);
    } catch {
      // Ignore storage errors.
    }
  }, [dubProfile]);

  // Watch time analytics tracking
  const watchMetadata = useMemo(() => ({
    animeName: animeData?.info.name,
    animePoster: animeData?.info.poster,
    genres: animeData?.moreInfo.genres,
  }), [animeData]);

  useWatchTracking(animeId, decodedEpisodeId, watchMetadata);

  const [pendingRedirect, setPendingRedirect] = useState<string | null>(null);

  // Block navigations to other origins (best-effort).
  useEffect(() => {
    const allowedOrigin = window.location.origin;
    const isAllowed = (url: string | URL | null | undefined) => {
      if (!url) return true;
      try {
        const resolved = new URL(url.toString(), window.location.href);
        return resolved.origin === allowedOrigin;
      } catch {
        return false;
      }
    };

    const clickHandler = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      const anchor = target.closest<HTMLAnchorElement>("a[href]");
      if (!anchor) return;
      if (!isAllowed(anchor.href)) {
        event.preventDefault();
        event.stopPropagation();
        setPendingRedirect(anchor.href);
      }
    };

    const originalOpen = window.open;
    const guardedOpen: typeof window.open = (url: string | URL | undefined, target?: string, features?: string) => {
      if (url && !isAllowed(url)) {
        setPendingRedirect(url.toString());
        return null;
      }
      return originalOpen.call(window, url, target, features);
    };

    document.addEventListener("click", clickHandler, true);
    window.open = guardedOpen;

    return () => {
      document.removeEventListener("click", clickHandler, true);
      window.open = originalOpen;
    };
  }, []);

  const [refreshTrigger, setRefreshCounter] = useState(0);

  const handleManualRefresh = useCallback(() => {
    setFailedServers(new Set());
    setRefreshCounter(prev => prev + 1);
    setTorrentRetryTrigger(prev => prev + 1);
    queryClient.invalidateQueries({ queryKey: ["servers", decodedEpisodeId] });
    queryClient.invalidateQueries({ queryKey: ["sources", decodedEpisodeId] });
    toast.success(uiI18n.t('app.refreshing_sources_5d2c90da'));
  }, [decodedEpisodeId, queryClient]);

  const availableServers = useMemo(() => {
    const rawServers = (category === "sub" ? serversData?.sub : serversData?.dub) || [];
    const dedupedServers = rawServers.filter((server, index, array) => {
      const normalized = String(server.serverName || "").trim().toLowerCase();
      if (!normalized) return false;
      return index === array.findIndex((candidate) => String(candidate.serverName || "").trim().toLowerCase() === normalized);
    });

    const sorted = sortServersByHealth(dedupedServers);

    /**
     * Server order is the extension's decision, not the app's.
     *
     * `providerPriority` is the rank the extension stamps on every source from
     * its own provider registry (`providerPriorityOf` in
     * `extension/toko/src/providers/registry.ts`); the host relays it untouched
     * and `mapRawSourcesToStreamingData` carries it onto each server. Sorting on
     * it here is not a second policy — the numbers are the extension's, this
     * only re-applies them after the dedupe above loses the array order.
     *
     * This replaces a hardcoded "pin Nebula first" pass, which needed an app
     * release to change the preferred provider and — because it ran *after* the
     * saved-preference pin below — silently overrode whichever server the user
     * had explicitly chosen.
     *
     * Stable within a rank, so a provider's own quality/seeder ordering
     * survives, and unranked servers (the central-dispatch fallback, which
     * knows nothing about extension providers) keep their relative order at the
     * end.
     */
    const ranked = sorted
      .map((server, idx) => ({ server, idx }))
      .sort((a, b) => {
        const pa = Number.isFinite(a.server?.providerPriority)
          ? Number(a.server.providerPriority)
          : Number.MAX_SAFE_INTEGER;
        const pb = Number.isFinite(b.server?.providerPriority)
          ? Number(b.server.providerPriority)
          : Number.MAX_SAFE_INTEGER;
        return pa === pb ? a.idx - b.idx : pa - pb;
      })
      .map(({ server }) => server);

    // An explicit user choice outranks the extension's default.
    const savedPref = getPreferredServer(animeId, category);
    if (savedPref) {
      const prefIndex = ranked.findIndex((s) => s.serverName.toLowerCase() === savedPref.toLowerCase());
      if (prefIndex > 0) {
        const pinned = ranked[prefIndex];
        return [pinned, ...ranked.slice(0, prefIndex), ...ranked.slice(prefIndex + 1)];
      }
    }

    return ranked;
  }, [category, serversData, animeId, dubProfile]);

  const availableServersRef = useRef(availableServers);

  useEffect(() => {
    availableServersRef.current = availableServers;
  }, [availableServers]);

  const selectRegularServer = useCallback((nextIndex: number) => {
    const serverList = availableServersRef.current;

    if (nextIndex >= 0 && serverList[nextIndex]) {
      selectedServerNameRef.current = serverList[nextIndex].serverName;
    } else if (nextIndex < 0) {
      selectedServerNameRef.current = null;
    }

    pendingPlaybackCommitRef.current = true;
    // A hosted-source choice explicitly ends the debrid takeover. Without
    // this, the resolved debrid URL continued to win playback selection even
    // though the newly clicked server was highlighted in the UI.
    leaveDebridPlayback();
    setSelectedServerIndex(nextIndex);
  }, [leaveDebridPlayback]);

  // Keep selected server stable when list order changes during progressive discovery.
  useEffect(() => {
    if (selectedServerIndex < 0) return;

    const pinnedServerName = selectedServerNameRef.current;
    if (!pinnedServerName) return;

    const remappedIndex = availableServers.findIndex((server) => server.serverName === pinnedServerName);
    if (remappedIndex === -1) {
      selectRegularServer(-1);
      setSelectedLangCode(null);
      setSelectedProviderServerKey(null);
      setPreferredServerName(null);
      setPreferredSourceUrl(null);
      setFailedServers(new Set());
      return;
    }

    if (remappedIndex !== selectedServerIndex) {
      setSelectedServerIndex(remappedIndex);
    }
  }, [availableServers, selectedServerIndex, selectRegularServer]);

  useEffect(() => {
    if (loadingServers) return;
    if (category !== "dub") return;
    if (availableServers.length > 0) return;

    const shouldFallback = window.confirm("No dub sources available for this episode. Switch to Sub now?");
    if (shouldFallback) {
      setCategory("sub");
      selectRegularServer(-1);
      setSelectedProviderServerKey(null);
      trackEvent("watch_category_switch_failed", {
        animeId,
        episodeId: decodedEpisodeId,
        from: "dub",
        to: "sub",
        reason: "no_dub_servers",
      });
      logPlaybackTelemetry({
        type: "category_switch",
        animeId,
        episodeId: decodedEpisodeId,
        category: "dub",
        ok: false,
        userId: user?.id,
        metadata: { reason: "no_dub_servers" },
      });
    }
  }, [loadingServers, category, availableServers.length, animeId, decodedEpisodeId, user?.id, selectRegularServer]);

  // Auto-select server when servers load: saved server, then the extension's
  // top-ranked provider, then hd-1 (Goku), then first eligible.
  useEffect(() => {
    if (availableServers.length > 0 && selectedServerIndex === -1) {
      const isEligible = (serverName: string) => {
        const key = comboFailureKey(decodedEpisodeId, serverName, category);
        return !shouldAutoSkipSource(key);
      };

      // The saved preference is an explicit user choice, so it is tried before
      // the extension's default rather than after it.
      if (preferredServerName && preferredServerName !== 'hd-1') {
        const savedIndex = availableServers.findIndex(s => s.serverName === preferredServerName);
        if (savedIndex !== -1 && isEligible(availableServers[savedIndex].serverName)) {
          selectRegularServer(savedIndex);
          return;
        }
      }

      // The extension's highest-ranked server, preferring its subbed entry — a
      // dub group is a deliberate choice, not a default. No provider is named
      // here: `availableServers` is already in the extension's `providerPriority`
      // order, so "top-ranked" is simply the first entry that carries a rank.
      // Reordering the extension's registry changes what plays first with no
      // change on this side.
      const isRanked = (s: EpisodeServer) => Number.isFinite(s?.providerPriority);
      const rankedSub = availableServers.findIndex(
        (s) => isRanked(s) && !/-dub$/i.test(String(s.serverName || '')) && isEligible(s.serverName),
      );
      const rankedIndex = rankedSub !== -1
        ? rankedSub
        : availableServers.findIndex((s) => isRanked(s) && isEligible(s.serverName));
      if (rankedIndex !== -1) {
        selectRegularServer(rankedIndex);
        return;
      }

      // Try to find hd-1 (Goku) as default
      const hd1Index = availableServers.findIndex(s => s.serverName === 'hd-1' && isEligible(s.serverName));
      if (hd1Index !== -1) {
        selectRegularServer(hd1Index);
      } else {
        // Fallback to first server
        const firstEligible = availableServers.findIndex((s) => isEligible(s.serverName));
        selectRegularServer(firstEligible === -1 ? 0 : firstEligible);
      }
    }
  }, [availableServers, selectedServerIndex, preferredServerName, animeId, decodedEpisodeId, category, selectRegularServer]);

  const currentServer = useMemo(() => {
    if (selectedServerIndex === -5 && selectedProviderServerKey) {
      return {
        serverId: -5,
        serverName: selectedProviderServerKey,
        providerKey: selectedProviderServerKey,
        providerName: selectedProviderServerKey,
        displayName: selectedProviderServerKey,
        isProviderServer: true,
      };
    }

    // If selectedServerIndex is valid, use it; otherwise try to find a default
    if (selectedServerIndex >= 0 && availableServers[selectedServerIndex]) {
      return availableServers[selectedServerIndex];
    }
    // Fallback to hd-1 if available
    const hd1 = availableServers.find(s => s.serverName === 'hd-1');
    if (hd1) return hd1;
    // Otherwise use first available server
    return availableServers[0] || null;
  }, [availableServers, selectedServerIndex, selectedProviderServerKey]);

  const activeSelectionIdentity = useMemo(() => {
    if (selectedServerIndex >= 0) {
      const pinnedServerName = selectedServerNameRef.current || availableServers[selectedServerIndex]?.serverName || "";
      return [decodedEpisodeId, category, "server", pinnedServerName.toLowerCase()].join("|");
    }

    if (selectedServerIndex === -5) {
      return [decodedEpisodeId, category, "provider", (selectedProviderServerKey || "").toLowerCase()].join("|");
    }

    if (selectedServerIndex === -4) {
      return [decodedEpisodeId, category, "grouped", (selectedLangCode || "").toLowerCase(), (preferredServerName || "").toLowerCase(), preferredSourceUrl || ""].join("|");
    }

    if (selectedServerIndex === -3) {
      return [decodedEpisodeId, category, "m3u8", (selectedLangCode || "").toLowerCase()].join("|");
    }

    if (selectedServerIndex === -2) {
      return [decodedEpisodeId, category, "embed", (selectedLangCode || "").toLowerCase()].join("|");
    }

    return [decodedEpisodeId, category, String(selectedServerIndex)].join("|");
  }, [decodedEpisodeId, category, selectedServerIndex, selectedLangCode, selectedProviderServerKey, preferredServerName, preferredSourceUrl, availableServers]);

  useEffect(() => {
    setLockedSourceUrl(null);
  }, [activeSelectionIdentity]);

  // A pinned source URL belongs to one episode/category only — carrying it over
  // would leave the grouped list with nothing highlighted after a switch.
  useEffect(() => {
    setPreferredSourceUrl(null);
  }, [decodedEpisodeId, category]);

  // Find current episode BEFORE using it in hooks
  const currentEpisodeIndex = useMemo(() => {
    const list = isOfflineMode ? offlineManifest?.episodes : episodesData?.episodes;
    if (!list || list.length === 0) return -1;

    const exact = list.findIndex(
      (ep: any) => (ep.episodeId || ep.id) === decodedEpisodeId
    );
    if (exact >= 0) return exact;

    // The id carries its own episode number (`<baseId>?ep=<n>`), so fall back to
    // that. Without it a link minted from one episode tier goes unrecognised when
    // the list is later rebuilt from another — which is what left the header
    // reading "Episode ?" while the sidebar showed the episode just fine.
    const parsed = Number(/[?&]ep=(\d+)/i.exec(String(decodedEpisodeId || ""))?.[1]);
    if (!Number.isFinite(parsed) || parsed <= 0) return -1;
    return list.findIndex((ep: any) => Number(ep.number) === parsed);
  }, [isOfflineMode, offlineManifest, episodesData, decodedEpisodeId]);

  const currentEpisode = useMemo(() => {
    const list = isOfflineMode ? offlineManifest?.episodes : episodesData?.episodes;
    return list?.[currentEpisodeIndex];
  }, [isOfflineMode, offlineManifest, episodesData, currentEpisodeIndex]);

  // An episode ani.zip dates in the future must never reach the player: with no
  // legitimate streams, resolution can fall back to an unrelated title's
  // sources (reported as another show playing instead of this episode).
  const isCurrentUnaired =
    !isOfflineMode && !isGenericTorrent && isEpisodeUnaired(currentEpisode as any);

  const unairedAirDateText = useMemo(() => {
    const ep: any = currentEpisode;
    const iso = ep?.airDateUtc || ep?.airDate;
    if (!iso) return "Air date hasn't been announced yet";
    const parsed = new Date(iso);
    if (Number.isNaN(parsed.getTime())) return String(ep?.airDate || iso);
    const date = parsed.toLocaleDateString(uiI18n.language, {
      month: "short",
      day: "numeric",
      year: "numeric",
    });
    const days = Math.ceil((parsed.getTime() - Date.now()) / 86400000);
    return days > 0 ? `Airs ${date} · in ${days}d` : `Airs ${date}`;
  }, [currentEpisode]);

  const prevEpisode = useMemo(() => {
    const list = isOfflineMode ? offlineManifest?.episodes : episodesData?.episodes;
    return currentEpisodeIndex > 0 ? list?.[currentEpisodeIndex - 1] : null;
  }, [isOfflineMode, offlineManifest, episodesData, currentEpisodeIndex]);

  const nextEpisode = useMemo(() => {
    const list = isOfflineMode ? offlineManifest?.episodes : episodesData?.episodes;
    return currentEpisodeIndex < (list?.length ?? 0) - 1 ? list?.[currentEpisodeIndex + 1] : null;
  }, [isOfflineMode, offlineManifest, episodesData, currentEpisodeIndex]);

  // Keep combined source query stable so manual server selection doesn't trigger full refetch.
  const combinedSourceServer = "hd-1";

  useEffect(() => {
    if (isOfflineMode || !nextEpisode?.episodeId || isEpisodeUnaired(nextEpisode as any)) return;
    if (isMobileApp && startedPlaybackEpisode !== decodedEpisodeId) return;
    queryClient.prefetchQuery({
      queryKey: [
        "combined-sources",
        nextEpisode.episodeId,
        animeData?.info.name,
        nextEpisode.number,
        combinedSourceServer,
        category,
        user?.id,
        (animeData as any)?.anilistID || animeData?.moreInfo.anilistId || null,
        (animeData as any)?.malID || animeData?.moreInfo.malId || null,
      ],
      queryFn: () =>
        fetchCombinedSources(
          nextEpisode.episodeId,
          animeData?.info.name,
          nextEpisode.number,
          combinedSourceServer,
          category,
          user?.id,
          (animeData as any)?.anilistID || animeData?.moreInfo.anilistId || null,
          (animeData as any)?.malID || animeData?.moreInfo.malId || null
        ),
      staleTime: 2 * 60 * 1000,
    });
    // Mobile: warm the in-WebView extension result cache for the next episode
    // while this one plays, so advancing resolves instantly. Fire-and-forget;
    // the result lands in the shared cache even though nothing consumes it here.
    if (Capacitor.isNativePlatform()) {
      const anilistId =
        (animeData as any)?.anilistID || animeData?.moreInfo.anilistId || null;
      if (anilistId || animeData?.info.name) {
        void import('@/core/extensions/mobile/mobileExtensionHost').then(
          ({ mobileExtensionDispatch }) =>
            (async () => {
              // Warm every mounted extension's in-WebView cache (generic —
              // anything with a sources/stream route), so advancing to the
              // next episode resolves instantly.
              const base = await resolveExtensionApiBase(true).catch(() => null);
              const namespaces = (base?.baseUrl ? base.namespaces || [] : [])
                .filter((ns) => (ns.routes || []).includes('sources') || (ns.routes || []).includes('stream'))
                .map((ns) => ns.namespace);
              for (const namespace of namespaces) {
                mobileExtensionDispatch
                  .resolveSources(namespace, 'sources', {
                    anilistId: anilistId ?? undefined,
                    titles: animeData?.info.name ? [animeData.info.name] : undefined,
                    episode: nextEpisode.number,
                    resolution: '1080p',
                    preferredLanguage: category,
                  })
                  .catch(() => {});
              }
            })().catch(() => {}),
        ).catch(() => {});
      }
    }
  }, [
    animeData?.info.name,
    animeData?.moreInfo.anilistId,
    animeData?.moreInfo.malId,
    category,
    combinedSourceServer,
    isOfflineMode,
    nextEpisode?.episodeId,
    nextEpisode?.number,
    queryClient,
    user?.id,
    isMobileApp,
    startedPlaybackEpisode,
    decodedEpisodeId,
  ]);

  const discordDetails = animeData?.info.name ?? null;

  const {
    data: sourcesData,
    isLoading: loadingSources,
    isFetching: fetchingSources,
    error: sourcesError,
    refetch: refetchSources,
    searchRemainingSources, remainingSourceCount, continuingSources, cancelRemainingSources, continuationError,
    cancelExtensionLookup, extensionLookupRunning,
  } = useCombinedSourcesWithRefetch(
    decodedEpisodeId,
    animeData?.info.name,
    currentEpisode?.number,
    combinedSourceServer,
    category,
    user?.id,
    (animeData as any)?.anilistID || animeData?.moreInfo.anilistId || null,
    (animeData as any)?.malID || animeData?.moreInfo.malId || null
  );

  const { data: fastStartData, isLoading: loadingFastStart } = useQuery({
    queryKey: ["fast-start-source", decodedEpisodeId, currentServer?.serverName, category],
    enabled: !isMobileApp && !isOfflineMode && !!decodedEpisodeId && !!currentServer?.serverName,
    staleTime: 90 * 1000,
    queryFn: async () => {
      const empty = {
        headers: { Referer: "", "User-Agent": "" },
        sources: [],
        subtitles: [],
        tracks: [],
        anilistID: null,
        malID: null,
        intro: null,
        outro: null,
      };
      try {
        return await fetchCombinedSources(
          decodedEpisodeId,
          animeData?.info.name,
          currentEpisode?.number,
          currentServer?.serverName || "hd-1",
          category,
          user?.id,
          (animeData as any)?.anilistID || animeData?.moreInfo.anilistId || null,
          (animeData as any)?.malID || animeData?.moreInfo.malId || null
        );
      } catch {
        return empty;
      }
    },
  });

  const sourceDataForPlayback = useMemo(() => {
    const normalizeForBlocked = (value?: string | null) => {
      const raw = String(value || "").trim();
      if (!raw) return "";

      try {
        const parsed = new URL(raw, window.location.origin);
        const upstream = parsed.searchParams.get("url");
        return String(upstream || parsed.href || raw).trim();
      } catch {
        return raw;
      }
    };

    const countUsableSources = (payload: any): number => {
      const rows = Array.isArray(payload?.sources) ? payload.sources : [];
      const now = Date.now();
      return rows.filter((source: any) => {
        const normalized = normalizeForBlocked(source?.url);
        if (!normalized) return false;
        const expiresAt = blockedSourceUrls[normalized];
        return !(Number.isFinite(expiresAt) && expiresAt > now);
      }).length;
    };

    const usableCombinedCount = countUsableSources(sourcesData);
    const usableFastStartCount = countUsableSources(fastStartData);

    if (usableCombinedCount > 0 && sourcesData?.sources?.length) return sourcesData;
    if (usableFastStartCount > 0 && fastStartData?.sources?.length) return fastStartData;
    if (fastStartData?.sources?.length) return fastStartData;
    if (sourcesData?.sources?.length) return sourcesData;
    return sourcesData || fastStartData;
  }, [sourcesData, fastStartData, blockedSourceUrls]);

  const normalizePlaybackSourceUrl = useCallback((value?: string | null) => {
    const raw = String(value || "").trim();
    if (!raw) return "";

    try {
      const parsed = new URL(raw, window.location.origin);
      const upstream = parsed.searchParams.get("url");
      return String(upstream || parsed.href || raw).trim();
    } catch {
      return raw;
    }
  }, []);

  const isPlaybackSourceBlocked = useCallback(
    (value?: string | null) => {
      const normalized = normalizePlaybackSourceUrl(value);
      if (!normalized) return false;

      const expiresAt = blockedSourceUrls[normalized];
      return Number.isFinite(expiresAt) && expiresAt > Date.now();
    },
    [blockedSourceUrls, normalizePlaybackSourceUrl],
  );

  const blockPlaybackSourceUrl = useCallback(
    (value?: string | null, ttlMs = 2 * 60 * 1000) => {
      const normalized = normalizePlaybackSourceUrl(value);
      if (!normalized) return;

      const expiresAt = Date.now() + Math.max(15000, ttlMs);
      setBlockedSourceUrls((previous) => {
        const next: Record<string, number> = { ...previous, [normalized]: expiresAt };
        const now = Date.now();
        for (const [url, expiry] of Object.entries(next)) {
          if (!Number.isFinite(expiry) || expiry <= now) {
            delete next[url];
          }
        }
        return next;
      });
    },
    [normalizePlaybackSourceUrl],
  );

  const visibleSources = useMemo(() => {
    const rawSources = sourceDataForPlayback?.sources || [];
    const unblockedSources = rawSources.filter((source) => !isPlaybackSourceBlocked(source?.url));
    const seen = new Set<string>();

    return unblockedSources.filter((source) => {
      if (!source?.url) return false;
      const key = [
        String(source.url || '').trim().toLowerCase(),
        String(source.server || source.providerKey || source.providerName || '').trim().toLowerCase(),
        String(source.langCode || source.language || '').trim().toLowerCase(),
        String(source.quality || '').trim().toLowerCase(),
        source.isEmbed ? 'embed' : 'direct',
        source.isM3U8 ? 'm3u8' : 'file',
      ].join('|');

      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [sourceDataForPlayback?.sources, isPlaybackSourceBlocked]);

  // Mobile can receive concrete provider sources before (or without) the
  // central dispatcher's abstract server rows. Select the first playable live
  // result immediately so entering a watch page behaves like desktop and does
  // not require tapping a language-group source first.
  useEffect(() => {
    if (selectedServerIndex !== -1 || availableServers.length > 0 || playbackTakeoverActive) return;

    const playable = visibleSources.filter((source: any) => (
      !!source?.url && source.isTorrent !== true && source.sourceType !== "torrent"
    ));
    if (!playable.length) return;

    const preferred = settings.audioLanguage === 'auto' ? undefined : preferredAudioTrack(
      playable.map(source => ({ source, lang: watchSourceAudioLanguage(source) })), settings.audioLanguage,
    );
    const original = settings.audioLanguage !== 'auto'
      ? playable.find(source => !source.isEmbed && (source.isDub === false || watchSourceAudioLanguage(source) === 'ja'))
      : undefined;
    const candidate = preferred?.source || original || playable.find((source: any) => (
      source.isEmbed !== true && source.sourceType !== "embed"
    )) || playable[0];
    const langCode = String(candidate.langCode || candidate.language || "unknown");

    pendingPlaybackCommitRef.current = true;
    selectRegularServer(-4);
    setSelectedLangCode(langCode);
    setPreferredServerName(candidate.providerName || null);
    setPreferredSourceUrl(candidate.url || null);
    // Auto-playing the best source must not also narrow the visible source
    // list. `langCode` is commonly an ISO code (`ja`) while the display groups
    // are keyed from labels (`Japanese`); using it as the tab filter hid every
    // embed provider even though those sources were still resolved. Keep the
    // picker on "All" until the user explicitly chooses a language tab.
    setActiveSourceLanguage("all");
    setFailedServers(new Set());
  }, [
    availableServers.length,
    selectedServerIndex,
    selectRegularServer,
    playbackTakeoverActive,
    visibleSources,
    settings.audioLanguage,
  ]);

  const hasWatchAnimeWorldAvailable = useMemo(() => {
    return visibleSources.some((s: any) =>
      s.langCode?.startsWith('watchanimeworld') ||
      s.langCode?.startsWith('watchaw') ||
      s.providerKey === 'watchaw' ||
      s.providerName?.toLowerCase().includes('watchaw') ||
      s.providerName?.includes('Goku') ||
      s.providerName?.includes('Luffy') ||
      s.providerName?.includes('Z-Fighter')
    );
  }, [visibleSources]);

  // Get next episode estimates for current source
  const getNextEpisodeEstimate = (source: any): string | null => {
    if (isOfflineMode) return null;
    if (!sourcesData?.nextEpisodeEstimates || !source) return null;

    // Find estimate matching this source's language/server
    const estimate = sourcesData.nextEpisodeEstimates.find(e =>
      (!e.lang || source.language?.toLowerCase().includes(e.lang.toLowerCase())) &&
      (!e.server || source.providerName?.includes(e.server))
    );

    return estimate ? estimate.label : null;
  };

  const getUrlHost = (url?: string) => {
    if (!url) return "unknown";
    try {
      return new URL(url).host || "unknown";
    } catch {
      return "unknown";
    }
  };

  // Source-type / seeder driven button colouring (Extension-API sources):
  //   embed → accent (primary) · hls/mp4 → grey (muted) · torrent → green
  //   torrent with 0 seeders → red. Selected/failed overrides are applied by the
  //   caller on top of this base class.
  const getSourceTypeColorClass = (source: any, opts?: { isProviderServer?: boolean }): string => {
    const s = source || {};
    const type = String(s.sourceType || "").toLowerCase();
    const isTorrent = s.isTorrent === true || type === "torrent";
    if (isTorrent) {
      const seeders = typeof s.seeders === "number" ? s.seeders : undefined;
      if (seeders === 0) return "bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/30";
      return "bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-400 border border-emerald-500/30";
    }
    const isEmbed = s.isEmbed === true || type === "embed";
    if (isEmbed) return "bg-primary/5 hover:bg-primary/10 text-primary border border-primary/15";
    const isDirect = type === "hls" || type === "mp4" || s.isM3U8 === true;
    if (isDirect) return "bg-muted hover:bg-muted/80 text-foreground/80";
    // Indeterminate: preserve the provider-server accent look, else neutral grey.
    return opts?.isProviderServer
      ? "bg-primary/5 hover:bg-primary/10 text-primary border border-primary/15"
      : "bg-muted hover:bg-muted/80";
  };

  // Rich hover metadata rows for a source/server (Extension-API enrichment).
  // Returns [{label, value}] so both button regions render an identical card.
  const buildSourceHoverRows = (
    source: any,
    extra?: { count?: number },
  ): Array<{ label: string; value: string }> => {
    if (!source) return [];
    const rows: Array<{ label: string; value: string }> = [];
    const push = (label: string, value: any) => {
      if (value === undefined || value === null || value === "") return;
      rows.push({ label, value: String(value) });
    };
    const type = String(source.sourceType || "").toLowerCase();
    const isTorrent = source.isTorrent === true || type === "torrent";
    if (extra?.count && extra.count > 0) push("Sources", extra.count);
    push("Extension", source.extensionName || source.extensionId);
    push("Server", source.extensionServerName);
    push("Source", source.sourceName || source.providerName);
    if (Number.isFinite(source.providerPriority)) push("Extension priority", source.providerPriority);
    push("Ecosystem", source.ecosystem);
    push("Type", source.sourceType || (source.isEmbed ? "embed" : source.isM3U8 ? "hls" : undefined));
    push("Quality", source.quality);
    push("Audio", source.languageLabel || source.language);
    if (source.language && source.language !== (source.languageLabel || "")) push("Language", source.language);
    push("Provider", source.providerName);
    push("Format", source.fileFormat);
    push("Size", source.fileSize);
    if (isTorrent) {
      push("Torrent", source.torrentTitle);
      push("Seeders", typeof source.seeders === "number" ? source.seeders : undefined);
      push("Leechers", typeof source.leechers === "number" ? source.leechers : undefined);
      push("Peers", typeof source.peers === "number" ? source.peers : undefined);
    }
    return rows;
  };

  // Fetch subtitles from sub stream in a lightweight way when watching dub.
  // Avoid full combined provider fan-out here to prevent duplicate API bursts.
  const { data: subSourcesData } = useQuery({
    queryKey: ["sub-track-only", decodedEpisodeId, combinedSourceServer],
    enabled: category === "dub" && !isOfflineMode && !!decodedEpisodeId,
    staleTime: 2 * 60 * 1000,
    queryFn: async () => {
      const empty = {
        headers: { Referer: "", "User-Agent": "" },
        sources: [],
        subtitles: [],
        tracks: [],
        anilistID: null,
        malID: null,
        intro: null,
        outro: null,
      };
      try {
        return await fetchCombinedSources(
          decodedEpisodeId,
          animeData?.info.name,
          currentEpisode?.number,
          combinedSourceServer,
          "sub",
          user?.id,
          (animeData as any)?.anilistID || animeData?.moreInfo.anilistId || null,
          (animeData as any)?.malID || animeData?.moreInfo.malId || null
        );
      } catch {
        return empty;
      }
    },
  });

  // Auto-select WatchAnimeWorld language if saved preference exists
  useEffect(() => {
    if (hasWatchAnimeWorldAvailable && selectedLangCode && selectedServerIndex === -1) {
      // Check if the saved language exists in current sources
      const langExists = visibleSources.some(s => s.langCode === selectedLangCode);
      if (langExists) {
        selectRegularServer(-2); // Select WatchAnimeWorld
      }
    }
  }, [hasWatchAnimeWorldAvailable, selectedLangCode, selectedServerIndex, visibleSources, selectRegularServer]);

  // Normalize subtitles - in dub mode, ALWAYS prefer sub source subs since dub rarely has them
  const normalizedSubtitles = useMemo(() => {
    let subs: Subtitle[] = [];

    if (category === "dub") {
      const subTracks = [
        ...(subSourcesData?.subtitles || []),
        ...(subSourcesData?.tracks || []),
      ];
      const dubTracks = [
        ...(sourceDataForPlayback?.subtitles || []),
        ...(sourceDataForPlayback?.tracks || []),
      ];
      subs = buildDubSubtitles(dubTracks, subTracks);
    } else {
      // For sub mode, use current sources
      const allTracks = [
        ...(sourceDataForPlayback?.subtitles || []),
        ...(sourceDataForPlayback?.tracks || [])
      ];
      const seenUrls = new Set<string>();
      subs = allTracks.filter(s => {
        const urlKey = String(s.url || '').trim();
        if (!urlKey) return false;
        if (seenUrls.has(urlKey)) return false;
        seenUrls.add(urlKey);
        return true;
      });
    }

    // Keep every addon track, including same-language releases and signs/songs.
    subs.push(...[...(sourceDataForPlayback?.subtitles || []), ...(subSourcesData?.subtitles || [])].filter(s => (s as any).providerName));
    const languageRank = (sub: { lang?: string; label?: string }) => {
      const value = `${sub.lang || ''} ${sub.label || ''}`.toLowerCase();
      if (value.includes('english') || value.includes('eng') || value.trim() === 'en') return 0;
      if (value.includes('japanese') || value.includes('jpn') || value.trim() === 'ja') return 1;
      if (value.includes('hindi') || value.includes('hin') || value.trim() === 'hi') return 2;
      return 10;
    };

    const seen = new Set<string>();
    return subs
      .map(sub => ({ ...sub, lang: sub.lang || 'und' }))
      .filter(sub =>
        sub.lang.toLowerCase() !== 'thumbnails' &&
        !sub.url?.includes('thumbnails')
      )
      .filter((sub) => {
        const key = String((sub as any).originalUrl || sub.url || '').trim();
        if (!String(sub.url || '').trim() || seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .sort((left, right) => languageRank(left) - languageRank(right));
  }, [sourceDataForPlayback, subSourcesData, category]);

  // Select the appropriate source to play
  const resolvedSelectedSource = useMemo(() => {
    if (!visibleSources.length) return null;

    // Handle grouped sources (index -4)
    if (selectedServerIndex === -4 && selectedLangCode) {
      // Exact URL match first — a provider often returns several sources for the
      // same language, and only the clicked one should play.
      if (preferredSourceUrl) {
        const exact = visibleSources.find((s) => s.url === preferredSourceUrl);
        if (exact) return exact;
      }
      return visibleSources.find(s =>
        s.langCode === selectedLangCode &&
        (preferredServerName ? s.providerName === preferredServerName : true)
      );
    }

    // Handle M3U8 multi-language sources (index -3)
    if (selectedServerIndex === -3 && selectedLangCode) {
      return visibleSources.find(s => s.langCode === selectedLangCode && s.isM3U8 && !s.isEmbed);
    }

    // Handle embed sources (index -2)
    if (selectedServerIndex === -2 && selectedLangCode) {
      return visibleSources.find(s => s.langCode === selectedLangCode && s.isEmbed);
    }

    // Handle Tatakai provider groups (index -5)
    if (selectedServerIndex === -5 && selectedProviderServerKey) {
      return selectSourceForServer(visibleSources, selectedProviderServerKey, category);
    }

    // Handle regular servers
    if (selectedServerIndex >= 0 && availableServers[selectedServerIndex]) {
      const serverName = availableServers[selectedServerIndex].serverName;
      const isNebula = isNebulaServer(serverName);
      const candidatePool = isNebula
        ? visibleSources
        : visibleSources.filter((source) => {
          const providerName = String(source.providerName || "").trim().toLowerCase();
          return !isNebulaServer(source.providerKey) && !providerName.includes("koro");
        });
      const exact = selectSourceForServer(candidatePool, serverName, category);
      if (exact) return exact;

      // Dispatch identifies the extension (`toko`), while progressive results
      // identify concrete providers (`nebula`, `animepahe`, ...). When those
      // keys differ, immediately play the extension-ranked first result just as
      // the desktop host does instead of leaving the player without a source.
      return visibleSources.find((source: any) => !source.isTorrent && !source.isEmbed)
        || visibleSources.find((source: any) => !source.isTorrent)
        || null;
    }

    return null;
  }, [visibleSources, selectedServerIndex, selectedLangCode, selectedProviderServerKey, availableServers, preferredServerName, preferredSourceUrl]);

  const selectedSource = useMemo(() => {
    if (!visibleSources.length) return null;

    if (lockedSourceUrl && !isPlaybackSourceBlocked(lockedSourceUrl)) {
      const locked = visibleSources.find((source) => source.url === lockedSourceUrl);
      if (locked) return locked;
    }

    return resolvedSelectedSource;
  }, [visibleSources, lockedSourceUrl, resolvedSelectedSource, isPlaybackSourceBlocked]);

  useEffect(() => {
    if (!selectedSource?.url) return;
    if (isPlaybackSourceBlocked(selectedSource.url)) return;

    setLockedSourceUrl((current) => {
      if (!current) return selectedSource.url;
      if (current === selectedSource.url) return current;
      if (isPlaybackSourceBlocked(current)) return selectedSource.url;

      const currentStillVisible = visibleSources.some((source) => source.url === current);
      return currentStillVisible ? current : selectedSource.url;
    });
  }, [selectedSource?.url, visibleSources, isPlaybackSourceBlocked]);

  useEffect(() => {
    if (!lockedSourceUrl) return;
    if (!isPlaybackSourceBlocked(lockedSourceUrl)) return;
    setLockedSourceUrl(null);
  }, [lockedSourceUrl, isPlaybackSourceBlocked]);

  const playbackHeaders = useMemo<{ Referer?: string; "User-Agent"?: string;[key: string]: string | undefined }>(() => {
    if (torrentPlaybackSource || debridPlaybackSource) {
      return {};
    }

    const sourceHeaders = ((selectedSource as any)?.headers || {}) as Record<string, string | undefined>;
    const baseHeaders: Record<string, string | undefined> = {
      ...(sourceDataForPlayback?.headers || {}),
      ...sourceHeaders,
    };
    // The extension ships an ordered, per-CDN referer list on the source itself;
    // prefer it over the neutral origin-only guess so the right site is tried first.
    const candidateReferers = (selectedSource as any)?.refererCandidates as string[] | undefined;
    const variants = candidateReferers?.length ? candidateReferers : getRefererVariants(baseHeaders?.Referer || "");
    const chosenReferer = variants[Math.min(refererRetryIndex, Math.max(0, variants.length - 1))];

    return {
      ...baseHeaders,
      Referer: chosenReferer || baseHeaders?.Referer,
      "User-Agent": baseHeaders?.["User-Agent"],
    };
  }, [sourceDataForPlayback?.headers?.Referer, sourceDataForPlayback?.headers?.["User-Agent"], (selectedSource as any)?.headers, (selectedSource as any)?.refererCandidates, refererRetryIndex, torrentPlaybackSource, debridPlaybackSource]);

  const playbackCandidateSource = useMemo(() => {
    if (debridPlaybackSource) return debridPlaybackSource;
    if (torrentPlaybackSource) return torrentPlaybackSource;
    // A torrent has been confirmed but its stream URL is not ready yet. Falling
    // back to the previously selected stream here is what left the old source
    // playing behind the torrent, so the candidate is deliberately empty for the
    // duration of the handover — the player shows its loading state instead.
    if (playbackTakeoverActive) return null;
    return resolvedSelectedSource || null;
  }, [debridPlaybackSource, torrentPlaybackSource, playbackTakeoverActive, resolvedSelectedSource]);

  useEffect(() => {
    if (!playbackCandidateSource) {
      // `pendingPlaybackCommitRef` normally protects the committed source from
      // being dropped while the next one resolves. A torrent takeover is the one
      // case where the old source must go immediately whatever that flag says —
      // it is the source the user just replaced, and keeping it mounted is what
      // kept the previous stream audible.
      if (pendingPlaybackCommitRef.current || playbackTakeoverActive) {
        setCommittedPlaybackSource(null);
        setCommittedPlaybackHeaders(null);
      }
      return;
    }

    if (!committedPlaybackSource || pendingPlaybackCommitRef.current) {
      setCommittedPlaybackSource(playbackCandidateSource);
      setCommittedPlaybackHeaders(playbackHeaders);
      pendingPlaybackCommitRef.current = false;
    } else if (
      committedPlaybackSource.url === playbackCandidateSource.url
      && committedPlaybackSource !== playbackCandidateSource
    ) {
      // Progressive resolution can replace a cache-seeded row with the fresh
      // provider result at the same URL (notably adding Referer/Origin/UA).
      // Refresh the committed object too; otherwise the mounted player keeps
      // the headerless cache snapshot and receives a CDN 403 forever.
      setCommittedPlaybackSource(playbackCandidateSource);
      setCommittedPlaybackHeaders(playbackHeaders);
    }
  }, [playbackCandidateSource, playbackHeaders, committedPlaybackSource, playbackTakeoverActive]);

  const activePlaybackSource = committedPlaybackSource || playbackCandidateSource;
  const sourceAudioLanguage = watchSourceAudioLanguage(activePlaybackSource) || watchSourceAudioLanguage(selectedSource);
  const missingPreferredAudio = settings.audioLanguage !== 'auto' && Boolean(sourceAudioLanguage) &&
    !mediaLanguageScore(sourceAudioLanguage, settings.audioLanguage) &&
    !visibleSources.some(source => mediaLanguageScore(watchSourceAudioLanguage(source), settings.audioLanguage));
  const activePlaybackHeaders = committedPlaybackHeaders || playbackHeaders;
  const playbackLoading = torrentPlaybackLoading || debridPlaybackLoading || !playbackCandidateSource || !sourceReady;

  const playbackSources = useMemo(() => {
    if (debridPlaybackSource) {
      return [debridPlaybackSource];
    }
    if (torrentPlaybackSource) {
      return [torrentPlaybackSource];
    }

    // Mid-handover: the session is starting but has no stream URL yet. The list
    // has to be empty, not "the direct streams minus the torrent" — VideoPlayer
    // takes `sources[0]` on auto quality, so anything left in here is a stream
    // that keeps playing while the torrent spins up.
    if (playbackTakeoverActive) {
      return [];
    }

    // VideoPlayer resolves its own source from this list and, on the default
    // "auto" quality, simply takes `sources[0]`. Handing it the raw
    // `visibleSources` therefore meant it played whichever provider streamed in
    // first — including an embed page URL, which `<video>` rejects with
    // MEDIA_ELEMENT_ERROR (Format error) — no matter which source was selected.
    // So: keep only what a media element can actually decode, and put the
    // active selection first.
    const directOnly = visibleSources.filter((source: any) => {
      if (!source?.url) return false;
      if (source.isEmbed === true) return false;
      if (source.isTorrent === true) return false;
      const type = String(source.sourceType || "");
      if (type === "embed" || type === "torrent") return false;
      return /^(https?:|blob:|file:|mobile-proxy:|\/)/i.test(String(source.url));
    });

    const activeUrl = activePlaybackSource?.url;
    if (!activeUrl) return directOnly;

    const activeIndex = directOnly.findIndex((source: any) => source.url === activeUrl);
    if (activeIndex <= 0) return directOnly;
    return [directOnly[activeIndex], ...directOnly.filter((_, i) => i !== activeIndex)];
  }, [debridPlaybackSource, torrentPlaybackSource, playbackTakeoverActive, visibleSources, activePlaybackSource?.url]);

  useEffect(() => {
    let cancelled = false;

    const runPreflight = async () => {
      if (!activePlaybackSource || isOfflineMode || activePlaybackSource.isEmbed || activePlaybackSource.sourceType === 'torrent' || activePlaybackSource.sourceType === 'debrid' || /^magnet:/i.test(activePlaybackSource.url)) {
        setSourceReady(true);
        setSourcePreflightError(null);
        return;
      }

      // This is an in-process token, not a network URL. The native loader
      // resolves and validates it; browser preflight can only fail and delay
      // first playback by the timeout window.
      if (isMobileApp && isAnyProxyUrl(activePlaybackSource.url)) {
        setSourceReady(true);
        setSourcePreflightError(null);
        return;
      }

      const directUrl = activePlaybackSource.url.startsWith("http")
        ? getProxiedVideoUrl(activePlaybackSource.url, activePlaybackHeaders?.Referer, activePlaybackHeaders?.["User-Agent"])
        : activePlaybackSource.url;

      const result = await preflightSourceUrl(directUrl, 4500);
      if (cancelled) return;

      const categoryType = category as "sub" | "dub";
      const serverName = currentServer?.serverName || activePlaybackSource.server || activePlaybackSource.providerName || "unknown";
      recordSourceHealth(serverName, categoryType, result.ok, result.latencyMs);
      recordProviderQualityOutcome(
        activePlaybackSource.providerName || activePlaybackSource.server || serverName,
        categoryType,
        activePlaybackSource.quality,
        result.ok
      );
      logPlaybackTelemetry({
        type: "source_health",
        animeId,
        episodeId: decodedEpisodeId,
        category,
        serverName,
        ok: result.ok,
        latencyMs: result.latencyMs,
        userId: user?.id,
      });

      if (!result.ok) {
        const isLikelyHls = Boolean(activePlaybackSource?.isM3U8) || /\.m3u8(?:$|[?#])/i.test(activePlaybackSource?.url || "");
        if (isLikelyHls) {
          // HLS preflight can fail on strict CDNs while actual playback succeeds via proxy failover.
          setSourceReady(true);
          setSourcePreflightError("Stream preflight failed. Trying HLS fallback...");
          return;
        }

        setSourceReady(false);
        setSourcePreflightError("Stream preflight failed. Retrying server...");
      } else {
        setSourceReady(true);
        setSourcePreflightError(null);
      }
    };

    runPreflight();

    return () => {
      cancelled = true;
    };
  }, [activePlaybackSource?.url, activePlaybackSource?.providerName, activePlaybackSource?.server, activePlaybackSource?.isEmbed, isOfflineMode, isMobileApp, activePlaybackHeaders?.Referer, activePlaybackHeaders?.["User-Agent"], category, currentServer?.serverName, animeId, decodedEpisodeId, user?.id]);

  const officialServerNameSet = useMemo(() => {
    return new Set(availableServers.map((server) => String(server.serverName || "").trim().toLowerCase()).filter(Boolean));
  }, [availableServers]);

  const isOfficialSource = useCallback((source: any) => {
    if (!source) return false;

    if (isNebulaServer(source.providerKey)) {
      return false;
    }

    const candidates = [
      String(source.server || "").trim().toLowerCase(),
      String(source.providerKey || "").trim().toLowerCase(),
      String(source.providerName || "").trim().toLowerCase(),
    ].filter(Boolean);

    if (candidates.some((value) => /^hd-\d+$/i.test(value))) return true;
    return candidates.some((value) => officialServerNameSet.has(value));
  }, [officialServerNameSet]);

  const providerSourceCount = useMemo(() => {
    return visibleSources.filter((source) =>
      !isOfficialSource(source) &&
      !!source.providerName &&
      source.providerName !== 'TatakaiAPI' &&
      !source.langCode?.startsWith('marketplace-')
    ).length;
  }, [visibleSources, isOfficialSource]);

  useEffect(() => {
    previousProviderCountRef.current = null;
    setNewProviderCount(0);
    setProviderFeedUpdatedAt(null);
    setBlockedSourceUrls({});
  }, [decodedEpisodeId, category]);

  useEffect(() => {
    if (previousProviderCountRef.current === null) {
      previousProviderCountRef.current = providerSourceCount;
      if (providerSourceCount > 0) setProviderFeedUpdatedAt(Date.now());
      return;
    }

    const previousCount = previousProviderCountRef.current;
    if (providerSourceCount > previousCount) {
      setNewProviderCount(providerSourceCount - previousCount);
      setProviderFeedUpdatedAt(Date.now());
    } else if (providerSourceCount !== previousCount) {
      setNewProviderCount(0);
      setProviderFeedUpdatedAt(Date.now());
    }

    previousProviderCountRef.current = providerSourceCount;
  }, [providerSourceCount]);

  useEffect(() => {
    if (!newProviderCount) return;
    const timer = setTimeout(() => setNewProviderCount(0), 7000);
    return () => clearTimeout(timer);
  }, [newProviderCount]);

  /**
   * Every torrent source for this episode, in provider-resolution order.
   *
   * Torrents are pulled out of the language groups entirely: a release is chosen
   * on swarm health and file size, not on language, and a flat button row cannot
   * show either. `TorrentSourcePanel` renders these with those numbers visible
   * and sortable.
   */
  const torrentSources = useMemo(
    () =>
      visibleSources.filter(
        (source: any) => source?.isTorrent === true || source?.sourceType === 'torrent',
      ),
    [visibleSources],
  );

  const isTorrentSource = useCallback(
    (source: any) => source?.isTorrent === true || source?.sourceType === 'torrent',
    [],
  );

  // Group external sources by language (excluding marketplace)
  const languageGroups = useMemo<Record<string, any[]>>(() => {
    if (visibleSources.length === 0) return {};

    return visibleSources.reduce((acc: Record<string, any[]>, source) => {
      // Only group external providers (Animelok, WatchAnimeWorld, Animeya, etc.)
      // AND exclude marketplace sources (they have their own section)
      if (isOfficialSource(source)) return acc;
      if (isTorrentSource(source)) return acc;
      if (!source.providerName || source.providerName === 'TatakaiAPI' || source.langCode?.startsWith('marketplace-')) return acc;

      let lang = source.audioLanguage ? mediaLanguageLabel(watchSourceAudioLanguage(source) || source.audioLanguage) : source.language || "Unknown";

      // Manual overrides & Merging variants
      const lowerLang = lang.toLowerCase();
      const lowerProvider = (source.providerName || "").toLowerCase();

      // Merge German/Deutsch/Filemoon variants into German as requested
      if (
        lowerLang.includes("german") ||
        lowerLang.includes("deutsch") ||
        lowerProvider.includes("filemoon") ||
        lowerProvider.includes("video öffnen")
      ) {
        lang = "German";
      } else if (lowerLang.includes("hindi")) {
        lang = "Hindi";
      } else if (lowerLang.includes("telugu")) {
        lang = "Telugu";
      } else if (lowerLang.includes("tamil")) {
        lang = "Tamil";
      } else if (lowerLang.includes("english") || lowerLang === "eng" || lowerLang === "en") {
        lang = "English";
      } else if (lowerLang.includes("japanese") || lowerLang === "jap" || lowerLang === "jpn") {
        lang = "Japanese";
      }

      if (!acc[lang]) acc[lang] = [];
      acc[lang].push(source);
      return acc;
    }, {});
  }, [visibleSources, isOfficialSource, isTorrentSource]);

  // Button labels. Two rules matter here:
  //  - the *label* must derive from the provider (so the curated aliases in
  //    serverNames.ts apply), never from the language code — keying by langCode
  //    collapsed every Japanese source onto one entry, which is why they all
  //    rendered as the last provider's name ("anikoto 34").
  //  - each individual source still needs its own slot, so identity keys are
  //    `<providerKey>#<nth>` and the numeric suffix is added by
  //    buildUniqueSimpleNameMap only when labels actually collide.
  const uniqueLabelMap = useMemo(() => {
    const keys: string[] = [];
    const fallbackByKey: Record<string, string> = {};
    const identityBySource = new Map<any, string>();
    const occurrences = new Map<string, number>();

    for (const server of availableServers) {
      const key = String(server.serverName);
      keys.push(key);
      fallbackByKey[key] = String(server.displayName || server.providerName || server.serverName);
    }

    Object.values(languageGroups).forEach((sources) => {
      sources.forEach((source: any) => {
        const providerId = String(
          source?.providerKey || source?.server || source?.providerName || "source",
        ).toLowerCase();
        const nth = (occurrences.get(providerId) || 0) + 1;
        occurrences.set(providerId, nth);
        const identityKey = `${providerId}#${nth}`;
        identityBySource.set(source, identityKey);
        keys.push(identityKey);
        fallbackByKey[identityKey] = String(source?.extensionServerName || source?.providerName || providerId);
      });
    });

    return { labels: buildUniqueSimpleNameMap(keys, fallbackByKey), identityBySource };
  }, [availableServers, languageGroups]);

  // Language-tab filter — when activeSourceLanguage is not 'all', only show sources
  // whose normalized language key matches the selected tab. This is a display-only
  // filter and never affects the underlying source selection state.
  const filteredLanguageGroups = useMemo<Record<string, any[]>>(() => {
    if (activeSourceLanguage === "all") return languageGroups;
    const filtered: Record<string, any[]> = {};
    Object.entries(languageGroups).forEach(([lang, sources]) => {
      const filteredSources = sources.filter(
        (src) =>
          normalizeWatchLanguageKey(src.audioLanguage || src.language || "") ===
          activeSourceLanguage,
      );
      if (filteredSources.length > 0) filtered[lang] = filteredSources;
    });
    return filtered;
  }, [languageGroups, activeSourceLanguage]);

  const isVerifiedProvider = (providerKey?: string, serverName?: string) => {
    const key = String(providerKey || '').toLowerCase();
    const name = String(serverName || '').toLowerCase();

    // Strictly limited to official HiAnime/Tatakai servers only
    const verified = ['hianime', 'tatakaiapi'];

    return verified.includes(key);
  };

  const getSimpleSourceLabel = (source: any, fallbackKey: string) => {
    const identityKey = uniqueLabelMap.identityBySource.get(source);
    if (identityKey && uniqueLabelMap.labels[identityKey]) return uniqueLabelMap.labels[identityKey];

    // Sources outside the grouped list (e.g. the currently selected one after a
    // refetch) resolve straight from the provider identity.
    const providerId = String(
      source?.providerKey || source?.server || source?.providerName || fallbackKey,
    );
    return (
      uniqueLabelMap.labels[providerId] ||
      getSimpleServerDisplayName(providerId, String(source?.extensionServerName || source?.providerName || fallbackKey))
    );
  };

  const activeServerDisplayName = useMemo(() => {
    if (isOfflineMode) return "Offline";
    if (selectedSource) {
      return getSimpleSourceLabel(selectedSource, selectedSource?.providerName || "server");
    }
    if (currentServer?.serverName) {
      return getSimpleServerDisplayName(currentServer.serverName, getFriendlyServerName(currentServer.serverName));
    }
    return undefined;
  }, [isOfflineMode, selectedSource, currentServer?.serverName, uniqueLabelMap]);

  const updateWatchHistory = useUpdateWatchHistory();
  const initialSavedRef = useRef<string | null>(null);

  // Save to localStorage for non-logged in users; save to DB for authenticated users
  useEffect(() => {
    if (!animeData || !currentEpisode || isIncognitoEnabled()) return;

    // Prevent re-running for the same episode repeatedly (avoids update loops)
    if (initialSavedRef.current === decodedEpisodeId) return;
    initialSavedRef.current = decodedEpisodeId;

    const timeout = setTimeout(async () => {
      // Only seed the "started watching" row once playback actually began. On
      // slow servers source resolution takes longer than 5s, so this used to
      // write a zero-progress row that then raced — and sometimes beat — the
      // user's real position when another device merged its history.
      if (lastPlaybackTimeRef.current <= 0 || isIncognitoEnabled()) return;
      if (getLocalContinueWatching().some(item => item.episodeId === decodedEpisodeId)) return;
      if (user) {
        try {
          console.debug('[WatchPage] Saving watch history with IDs:', {
            animeId,
            episodeId: decodedEpisodeId,
            malID: sourcesData?.malID || animeData?.moreInfo.malId,
            anilistID: sourcesData?.anilistID || animeData?.moreInfo.anilistId,
          });
          await updateWatchHistory.mutateAsync({
            animeId,
            animeName: animeData?.info.name || 'Unknown Anime',
            animePoster: animeData?.info.poster || '',
            episodeId: decodedEpisodeId,
            episodeNumber: currentEpisode.number,
            progressSeconds: 0,
            durationSeconds: 0,
            malId: sourcesData?.malID || animeData?.moreInfo.malId || null,
            anilistId: sourcesData?.anilistID || animeData?.moreInfo.anilistId || null,
            isLastEpisode: !nextEpisode,
          });
        } catch (e) {
          console.warn('Failed to update watch history in DB:', e);
          initialSavedRef.current = null;
        }
      } else {
        updateLocalContinueWatching({
          animeId,
          animeName: animeData?.info.name || 'Unknown Anime',
          animePoster: animeData?.info.poster || '',
          episodeId: decodedEpisodeId,
          episodeNumber: currentEpisode.number,
          progressSeconds: 0,
          durationSeconds: 0,
          completed: false,
          anilistId: sourcesData?.anilistID || animeData.moreInfo.anilistId,
        });
      }
    }, 5000);

    return () => clearTimeout(timeout);
  }, [user, animeData, currentEpisode, animeId, decodedEpisodeId, updateWatchHistory, sourcesData]);

  // Discord RPC is driven by VideoPlayer (elapsed/status). Clear on leave.
  useEffect(() => {
    return () => {
      if (isNative) clearDiscordRpc();
    };
  }, [isNative]);

  // Auto-switch to next working server on error
  const errorThrottleRef = useRef(0);
  const forceRefreshLockUntilRef = useRef(0);
  const forceRefreshInFlightRef = useRef(false);
  const attemptedFailoverRef = useRef<Set<string>>(new Set());
  const sourceRefreshThrottleRef = useRef(0);
  const sourceRefreshInFlightRef = useRef(false);
  const automaticRefreshCountRef = useRef(0);
  useEffect(() => { automaticRefreshCountRef.current = 0; }, [decodedEpisodeId, category]);
  const sourceRefreshHandlerRef = useRef<null | (() => Promise<void>)>(null);

  const requestSourceRefresh = useCallback((reason: string, options?: { purgeProviderFallback?: boolean }) => {
    const handler = sourceRefreshHandlerRef.current;
    if (!handler) return;

    if (options?.purgeProviderFallback) {
      markProviderSourcesExpired(reason);
    }

    const now = Date.now();
    if (sourceRefreshInFlightRef.current) return;
    if (automaticRefreshCountRef.current >= 1) return;
    if (now - sourceRefreshThrottleRef.current < 15000) return;

    pendingPlaybackCommitRef.current = true;
    sourceRefreshThrottleRef.current = now;
    sourceRefreshInFlightRef.current = true;
    automaticRefreshCountRef.current += 1;
    setSourcePreflightError(`Refreshing stream links (${reason})...`);

    void handler().finally(() => {
      sourceRefreshInFlightRef.current = false;
    });
  }, [setSourcePreflightError]);

  const moveToNextVisibleSource = useCallback((blockedUrl?: string | null): boolean => {
    if (!Array.isArray(visibleSources) || visibleSources.length === 0) return false;

    const blockedNormalized = normalizePlaybackSourceUrl(blockedUrl || activePlaybackSource?.url || "");
    const candidates = visibleSources.filter((source) => !isPlaybackSourceBlocked(source?.url));
    if (candidates.length <= 1) return false;

    const currentIndex = candidates.findIndex((source) => {
      const normalized = normalizePlaybackSourceUrl(source?.url);
      return blockedNormalized
        ? normalized === blockedNormalized
        : normalized === normalizePlaybackSourceUrl(activePlaybackSource?.url || "");
    });

    let nextSource: any | null = null;
    if (currentIndex >= 0) {
      for (let offset = 1; offset < candidates.length; offset += 1) {
        const candidate = candidates[(currentIndex + offset) % candidates.length];
        if (!candidate?.url) continue;
        if (blockedNormalized && normalizePlaybackSourceUrl(candidate.url) === blockedNormalized) continue;
        nextSource = candidate;
        break;
      }
    } else {
      nextSource = candidates[0] || null;
    }

    if (!nextSource?.langCode) return false;

    pendingPlaybackCommitRef.current = true;
    setSelectedProviderServerKey(null);
    selectRegularServer(-4);
    setSelectedLangCode(nextSource.langCode);
    setPreferredServerName(nextSource.providerName || null);
    setPreferredSourceUrl(nextSource.url || null);
    setLockedSourceUrl(nextSource.url || null);
    setRefererRetryIndex(0);
    return true;
  }, [visibleSources, normalizePlaybackSourceUrl, activePlaybackSource?.url, isPlaybackSourceBlocked, selectRegularServer]);

  const handleVideoError = useCallback((context?: { statusCode?: number; reason?: string }) => {
    // Throttle repeated errors to avoid rapid state updates
    const now = Date.now();
    if (now - errorThrottleRef.current < 2000) return;
    errorThrottleRef.current = now;

    if (!currentServer) return;
    if (failoverTimeoutRef.current !== null) return;

    const statusCode = Number(context?.statusCode || 0);
    const reason = String(context?.reason || "").toLowerCase();
    const isExpiredStream = statusCode === 410;
    const isForbiddenStream = statusCode === 403;
    const isMissingStream = statusCode === 404;
    const isManifestFailure = reason.includes("manifest");
    // EmbedPlayer reports `embed-host-502`, `embed-host-unreachable`,
    // `embed-load-timeout`, `embed-iframe-error`. All of them mean the iframe
    // host itself is down, which no retry of ours can change — block the URL and
    // move on rather than leaving a dead frame on screen.
    const isEmbedHostFailure = reason.startsWith("embed-");
    const isCodecBufferFailure =
      reason.includes("codec") ||
      reason.includes("buffer") ||
      reason.includes("stalled") ||
      reason.includes("decoder") ||
      reason.includes("unsupported") ||
      reason.includes("native-decode-error") ||
      reason.includes("native-playback-not-supported") ||
      reason.includes("native-decoder-unsupported-config") ||
      reason.includes("fatal-media-buffer") ||
      reason.includes("hls-buffer-codec-loop");

    const comboKey = comboFailureKey(animeId, decodedEpisodeId, currentServer.serverName, category);
    recordSourceFailure(comboKey);
    recordProviderQualityOutcome(
      activePlaybackSource?.providerName || activePlaybackSource?.server || currentServer.serverName,
      category,
      activePlaybackSource?.quality,
      false
    );
    logPlaybackTelemetry({
      type: "source_failure",
      animeId,
      episodeId: decodedEpisodeId,
      category,
      serverName: currentServer.serverName,
      ok: false,
      userId: user?.id,
      metadata: {
        refererRetryIndex,
        statusCode: context?.statusCode,
        reason: context?.reason,
      },
    });

    // Retry the same server with alternate referers for m3u8 before server switch.
    // Prefer the extension-supplied candidate list; fall back to neutral origins.
    const candidateReferers = (activePlaybackSource as any)?.refererCandidates as string[] | undefined;
    const refererVariants = candidateReferers?.length ? candidateReferers : getRefererVariants(activePlaybackHeaders?.Referer);
    if (!isExpiredStream && !isCodecBufferFailure && (activePlaybackSource?.isM3U8 || activePlaybackSource?.url?.includes(".m3u8")) && refererRetryIndex < refererVariants.length - 1) {
      pendingPlaybackCommitRef.current = true;
      setRefererRetryIndex((v) => v + 1);
      return;
    }

    if (isExpiredStream || isForbiddenStream || isMissingStream || isManifestFailure || isCodecBufferFailure || isEmbedHostFailure) {
      const ttlMs = isExpiredStream
        ? 2 * 60 * 1000
        : isCodecBufferFailure
          ? 3 * 60 * 1000
          : isEmbedHostFailure
            ? 5 * 60 * 1000
            : 90 * 1000;
      blockPlaybackSourceUrl(activePlaybackSource?.url, ttlMs);
      setLockedSourceUrl(null);
      pendingPlaybackCommitRef.current = true;
      setCommittedPlaybackSource(null);
      setCommittedPlaybackHeaders(null);
      setRefererRetryIndex(0);

      const movedToNextSource = moveToNextVisibleSource(activePlaybackSource?.url);
      if (movedToNextSource) {
        if (isCodecBufferFailure || isManifestFailure) {
          requestSourceRefresh("codec/manifest failure", { purgeProviderFallback: false });
        }
        return;
      }

      requestSourceRefresh(
        isExpiredStream
          ? "expired stream (410)"
          : isCodecBufferFailure
            ? "codec decode error"
            : isManifestFailure
              ? "manifest error"
              : isEmbedHostFailure
                ? `embed host down (${reason})`
                : `stream error (${statusCode})`,
        { purgeProviderFallback: isExpiredStream }
      );
    }

    if (shouldAutoSkipSource(comboKey)) {
      setFailedServers((prev) => {
        const copy = new Set(prev);
        copy.add(currentServer.serverName);
        return copy;
      });
    }

    setFailedServers((prev) => {
      const copy = new Set(prev);
      copy.add(currentServer.serverName);
      return copy;
    });

    attemptedFailoverRef.current.add(currentServer.serverName);
    if (availableServers.length === 0) return;

    let nextIndex = -1;
    for (let offset = 1; offset <= availableServers.length; offset += 1) {
      const candidateIndex = (Math.max(0, selectedServerIndex) + offset) % availableServers.length;
      const candidateName = availableServers[candidateIndex]?.serverName;
      if (!candidateName) continue;
      if (attemptedFailoverRef.current.has(candidateName)) continue;
      if (failedServers.has(candidateName)) continue;
      nextIndex = candidateIndex;
      break;
    }

    if (nextIndex === -1) {
      requestSourceRefresh("all servers failed", { purgeProviderFallback: true });
      return;
    }

    if (nextIndex !== -1) {
      failoverTimeoutRef.current = window.setTimeout(() => {
        setSelectedProviderServerKey(null);
        selectRegularServer(nextIndex);
        setRefererRetryIndex(0);
        failoverTimeoutRef.current = null;
      }, 3000);
    }
  }, [currentServer, availableServers, selectedServerIndex, failedServers, animeId, decodedEpisodeId, category, user?.id, refererRetryIndex, activePlaybackHeaders?.Referer, activePlaybackSource?.isM3U8, activePlaybackSource?.url, activePlaybackSource?.providerName, activePlaybackSource?.server, activePlaybackSource?.quality, selectRegularServer, requestSourceRefresh, blockPlaybackSourceUrl, moveToNextVisibleSource]);

  useEffect(() => {
    if (failoverTimeoutRef.current !== null) {
      window.clearTimeout(failoverTimeoutRef.current);
      failoverTimeoutRef.current = null;
    }
  }, [selectedServerIndex]);
  useEffect(() => { attemptedFailoverRef.current.clear(); }, [decodedEpisodeId, category]);

  useEffect(() => {
    return () => {
      if (failoverTimeoutRef.current !== null) {
        window.clearTimeout(failoverTimeoutRef.current);
        failoverTimeoutRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (sourceReady || !activePlaybackSource) return;
    const t = setTimeout(() => {
      handleVideoError();
    }, 200);
    return () => clearTimeout(t);
  }, [sourceReady, activePlaybackSource?.url, handleVideoError]);

  const handleServerSwitch = () => {
    if (failoverTimeoutRef.current !== null) {
      window.clearTimeout(failoverTimeoutRef.current);
      failoverTimeoutRef.current = null;
    }
    const nextIndex = (selectedServerIndex + 1) % availableServers.length;
    selectRegularServer(nextIndex);
    setSelectedProviderServerKey(null);
    if (availableServers[nextIndex]) {
      setPreferredServer(animeId, category, availableServers[nextIndex].serverName);
    }
  };

  const handleRetryCurrentServer = useCallback(() => {
    if (failoverTimeoutRef.current !== null) {
      window.clearTimeout(failoverTimeoutRef.current);
      failoverTimeoutRef.current = null;
    }

    const currentServerName = currentServer?.serverName;
    if (!currentServerName) return;

    attemptedFailoverRef.current.delete(currentServerName);
    setFailedServers((prev) => {
      if (!prev.has(currentServerName)) return prev;
      const copy = new Set(prev);
      copy.delete(currentServerName);
      return copy;
    });
  }, [currentServer?.serverName]);

  const handleForceRefreshSources = useCallback(async () => {
    const now = Date.now();
    if (forceRefreshInFlightRef.current) return;
    if (fetchingSources) return;
    if (now < forceRefreshLockUntilRef.current) return;

    forceRefreshLockUntilRef.current = now + 3000;
    forceRefreshInFlightRef.current = true;

    setFailedServers(new Set());
    setTorrentRetryTrigger(prev => prev + 1);
    toast.success(uiI18n.t('app.refreshing_servers_1b84e332'));

    try {
      clearCachedCombinedSourcesByEpisodeAndCategory(decodedEpisodeId, category);
      await queryClient.invalidateQueries({
        predicate: (query) => {
          const key = query.queryKey as any[];
          return key?.[0] === "combined-sources" && key?.[1] === decodedEpisodeId && key?.[5] === category;
        },
      });
      await refetchSources();
    } finally {
      forceRefreshInFlightRef.current = false;
    }
  }, [decodedEpisodeId, category, queryClient, refetchSources, fetchingSources]);

  useEffect(() => {
    sourceRefreshHandlerRef.current = handleForceRefreshSources;
  }, [handleForceRefreshSources]);

  const handleCategoryChange = useCallback((nextCategory: "sub" | "dub") => {
    if (nextCategory === category) return;

    if (failoverTimeoutRef.current !== null) {
      window.clearTimeout(failoverTimeoutRef.current);
      failoverTimeoutRef.current = null;
    }

    trackEvent("watch_category_switch", {
      animeId,
      episodeId: decodedEpisodeId,
      from: category,
      to: nextCategory,
    });

    logPlaybackTelemetry("category_switch", {
      type: "category_switch",
      animeId,
      episodeId: decodedEpisodeId,
      category: nextCategory,
      ok: true,
      userId: user?.id,
      metadata: { from: category, to: nextCategory },
    });

    setCategory(nextCategory);
    selectRegularServer(-1);
    setSelectedProviderServerKey(null);
    setRefererRetryIndex(0);
    setSourcePreflightError(null);
  }, [animeId, decodedEpisodeId, category, user?.id, selectRegularServer]);

  // Progress update callback for VideoPlayer - must be defined outside JSX
  const nextPreloadRef = useRef(new TorrentPreloadController());
  useEffect(() => () => nextPreloadRef.current.cancel(), [torrentSessionId, decodedEpisodeId]);
  const handleProgressUpdate = useCallback((progressSeconds: number, durationSeconds: number, completed?: boolean) => {
    void nextPreloadRef.current.update(torrentSessionId || undefined, nextEpisode?.number, progressSeconds, durationSeconds, { anilistId: Number((animeData as any)?.anilistID || animeData?.moreInfo.anilistId) || undefined, title: animeData?.info.name });

    // Track playback time for seamless torrent completion source switch
    if (Number.isFinite(progressSeconds) && progressSeconds > 0) {
      lastPlaybackTimeRef.current = progressSeconds;
      setStartedPlaybackEpisode(decodedEpisodeId);
    }
    if (!animeData || !currentEpisode || isIncognitoEnabled()) return;
    const anilistId = sourcesData?.anilistID || animeData.moreInfo.anilistId || null;
    const finished = hasFinishedEpisode(progressSeconds, durationSeconds, completed);
    try {
      if (user) {
        // Use mutateAsync to avoid triggering re-renders during render
        updateWatchHistory.mutateAsync({
          animeId,
          animeName: animeData.info.name,
          animePoster: animeData.info.poster,
          episodeId: decodedEpisodeId,
          episodeNumber: currentEpisode.number,
          progressSeconds: progressSeconds,
          durationSeconds: durationSeconds,
          completed: !!completed,
          malId: sourcesData?.malID || animeData?.moreInfo.malId || null,
          anilistId,
          isLastEpisode: !nextEpisode,
        }).catch(e => console.warn('Failed to save progress to DB:', e));
      }
      // Always save to localStorage (for server preference and as backup)
      updateLocalContinueWatching({
        animeId,
        animeName: animeData.info.name,
        animePoster: animeData?.info.poster || '',
        episodeId: decodedEpisodeId,
        episodeNumber: currentEpisode.number,
        progressSeconds: progressSeconds,
        durationSeconds: durationSeconds || 0,
        completed: finished,
        anilistId,
        serverName: currentServer?.serverName,
        category: category,
        languageCode: selectedLangCode || undefined, // Save WatchAnimeWorld language preference
      });
      if (!user || finished) void queryClient.invalidateQueries({ queryKey: ['continue_watching'] });
    } catch (e) {
      console.warn('Failed to save progress:', e);
    }
  }, [user, animeData, currentEpisode, animeId, decodedEpisodeId, updateWatchHistory, currentServer, category, selectedLangCode, torrentSessionId, nextEpisode, queryClient, sourcesData?.anilistID, sourcesData?.malID]);

  const handleEpisodeChange = (epId: string) => {
    if (failoverTimeoutRef.current !== null) {
      window.clearTimeout(failoverTimeoutRef.current);
      failoverTimeoutRef.current = null;
    }
    setFailedServers(new Set());
    setSelectedProviderServerKey(null);
    if (isOfflineMode) {
      navigate(`/watch/${encodeURIComponent(epId)}?offline=true&path=${encodeURIComponent(offlinePath)}`);
    } else {
      navigate(`/watch/${encodeURIComponent(epId)}`);
    }
  };

  // Background session management
  useEffect(() => {
    if (!torrentSessionId || !torrentServiceAvailable) return;

    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      // If there's an active torrent, prompt the user
      const pref = localStorage.getItem('tatakai_torrent_bg_behavior') || 'prompt';
      if (pref === 'keep') return;
      if (pref === 'stop') {
        (window as any).tatakaiRuntime?.stopTorrentSession?.(torrentSessionId);
        updateLocalTorrentSessionHistory(torrentSessionId, {
          status: 'stopped',
          endedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        return;
      }

      e.preventDefault();
      e.returnValue = 'You have an active torrent session. Do you want to keep it running in the background?';
    };

    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [torrentSessionId, torrentServiceAvailable]);

  // Handle navigation within the app
  useEffect(() => {
    if (!torrentSessionId || !torrentServiceAvailable) return;

    return () => {
      // This runs when the component unmounts (navigation away)
      const pref = localStorage.getItem('tatakai_torrent_bg_behavior') || 'prompt';
      if (pref === 'keep') return;
      if (pref === 'stop') {
        (window as any).tatakaiRuntime?.stopTorrentSession?.(torrentSessionId);
        updateLocalTorrentSessionHistory(torrentSessionId, {
          status: 'stopped',
          endedAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        });
        return;
      }

      // If prompt, we can't easily show a standard confirm here because it's async and navigation is already happening
      // For now, we'll default to 'keep' but notify the user
      toast.info(uiI18n.t('app.torrent_session_is_running_in_the_background_you_122c1bdb'));
    };
  }, [torrentSessionId, torrentServiceAvailable]);

  useEffect(() => {
    setRefererRetryIndex(0);
  }, [selectedSource?.url]);

  useEffect(() => {
    if (!sourceReady || !currentServer) return;
    const comboKey = comboFailureKey(decodedEpisodeId, currentServer.serverName, category);
    clearSourceFailure(comboKey);
  }, [sourceReady, currentServer?.serverName, animeId, decodedEpisodeId, category]);

  /**
   * Native torrent player errors must NOT run the hosted-stream failover.
   *
   * `handleVideoError` blocks the failing URL and commits the next hosted
   * source — for a loopback torrent URL that would silently kill the torrent
   * session the user just started and yank them onto a hosted stream. A
   * native decode failure is surfaced by NativeTorrentPlayer itself (message
   * + retry); this only records telemetry and keeps the session alive.
   */
  const handleTorrentNativeError = useCallback((message?: string) => {
    try {
      logPlaybackTelemetry({
        type: "source_failure",
        animeId,
        episodeId: decodedEpisodeId,
        category,
        serverName: currentServer?.serverName || "torrent-session",
        ok: false,
        userId: user?.id,
        metadata: { reason: message || "native-player-error", torrent: true },
      });
    } catch {
      // Telemetry is best-effort; the on-screen retry matters.
    }
  }, [animeId, decodedEpisodeId, category, currentServer?.serverName, user?.id]);

  const handleEpisodeEnd = () => {
    // Never auto-advance into an unreleased episode — there is nothing
    // legitimate to play there yet.
    if (settings.autoNextEpisode && nextEpisode?.episodeId && !isEpisodeUnaired(nextEpisode as any)) {
      handleEpisodeChange(nextEpisode.episodeId);
      return;
    }

    if (torrentServiceAvailable && torrentSessionId && (window as any).tatakaiRuntime?.stopTorrentSession) {
      const keepCompletedFile = Boolean(torrentLiveStats?.done || torrentProgressPercent >= 100);
      const destroyStore = Boolean(optimizeTorrentStorage && !keepCompletedFile);
      void (window as any).tatakaiRuntime.stopTorrentSession(torrentSessionId, { destroyStore }).catch(() => { });
    }

    if (torrentSessionId) {
      updateLocalTorrentSessionHistory(torrentSessionId, {
        status: 'completed',
        endedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        progress: 100,
      });
    }

    setShowReviewPopup(true);
  };

  const selectTVSource = (index: number) => {
    if (!visibleSources[index]) return;
      const source = visibleSources[index];
      if (source.isTorrent === true || source.sourceType === 'torrent') { setPendingTorrentSource(source); return; }
      if (torrentTakeoverActive) leaveTorrentSession();
      pendingPlaybackCommitRef.current = true; selectRegularServer(-4); setSelectedLangCode(source.langCode); setPreferredServerName(source.providerName || null); setPreferredSourceUrl(source.url || null); setFailedServers(new Set());
  };

  if (isTV()) return <TVWatchView
    title={animeData?.info.name || offlineManifest?.animeName || 'Watch'}
    episodeTitle={currentEpisode ? `Episode ${currentEpisode.number} · ${currentEpisode.title || ''}` : undefined}
    poster={animeData?.info.poster}
    currentEpisodeId={decodedEpisodeId}
    episodes={episodesData?.episodes || []}
    loading={playbackLoading || loadingSources || fetchingSources}
    unavailable={isCurrentUnaired ? `This episode has not aired yet. ${unairedAirDateText}` : undefined}
    onEpisode={handleEpisodeChange}
    onRefresh={handleForceRefreshSources}
    sources={visibleSources.map((source, index) => ({ id: `${source.url}-${index}`, title: getSimpleSourceLabel(source, `Source ${index + 1}`), detail: [source.quality, source.language, source.sourceType, source.providerName].filter(Boolean).join(' · '), selected: activePlaybackSource?.url === source.url }))}
    onSource={selectTVSource}
    player={isOfflineMode && isMobileApp && offlineSources[0]?.url ? <NativeTorrentPlayer mediaId={animeId} episodeId={decodedEpisodeId} url={offlineSources[0].url} streamKind="offline" title={animeData?.info.name || offlineManifest?.animeName} subtitles={offlineSubtitles} initialSeekSeconds={initialSeekSeconds} onProgressUpdate={handleProgressUpdate} onEpisodeEnd={handleEpisodeEnd} onBack={() => navigate(-1)} /> : activePlaybackSource?.url ? activePlaybackSource.isEmbed ? <EmbedPlayer url={activePlaybackSource.url} poster={animeData?.info.poster} onError={handleVideoError} /> : isMobileApp ? <NativeTorrentPlayer
      mimeType={activePlaybackSource.isM3U8 ? "application/x-mpegURL" : undefined} mediaId={animeId} episodeId={decodedEpisodeId} url={activePlaybackSource.url} headers={activePlaybackHeaders}
      streamKind={activePlaybackSource.sourceType === 'debrid' ? 'debrid' : activePlaybackSource.sourceType === 'torrent' ? 'torrent' : isOfflineMode ? 'offline' : 'hls'}
      title={animeData?.info.name} poster={animeData?.info.poster} subtitles={normalizedSubtitles} preferredAudioLanguage={sourceAudioLanguage || undefined}
      initialSeekSeconds={initialSeekSeconds} introWindow={sourceDataForPlayback?.intro || null} outroWindow={sourceDataForPlayback?.outro || null}
      torrentStats={activePlaybackSource.sourceType === 'torrent' ? torrentLiveStats : null} onProgressUpdate={handleProgressUpdate} onEpisodeEnd={handleEpisodeEnd}
      sources={visibleSources.map(source => ({ id: source.url, title: getSimpleSourceLabel(source, 'Server'), detail: [source.quality, source.language, source.sourceType, source.providerName].filter(Boolean).join(' · '), selected: activePlaybackSource?.url === source.url }))}
      onSourceRequest={index => { if (index != null) { selectTVSource(index); return; } const button = document.querySelector<HTMLElement>('[data-tv-source-picker]'); button?.click(); button?.focus(); button?.scrollIntoView({ block: 'center' }); }}
      onQueueRequest={() => { const button = document.querySelector<HTMLElement>('[data-tv-episode-picker]'); button?.click(); button?.focus(); button?.scrollIntoView({ block: 'center' }); }}
      onBack={() => navigate(-1)} onError={handleTorrentNativeError}
    /> : <VideoPlayer sources={playbackSources} subtitles={normalizedSubtitles} headers={activePlaybackHeaders} poster={animeData?.info.poster} onProgressUpdate={handleProgressUpdate} onEpisodeEnd={handleEpisodeEnd} initialSeekSeconds={initialSeekSeconds} /> : undefined}
    downloads={!isOfflineMode && activePlaybackSource?.url ? <TVDownloadButton episodeId={decodedEpisodeId} animeId={animeId} animeName={animeData?.info.name} episodeNumber={currentEpisode?.number} posterUrl={animeData?.info.poster} sourceUrl={activePlaybackSource.url} sourceType={activePlaybackSource.sourceType} headers={activePlaybackHeaders} subtitles={normalizedSubtitles} /> : undefined}
    dialogs={<TorrentSwitchDialog source={pendingTorrentSource} animeTitle={animeData?.info.name} episodeLabel={currentEpisode?.number ? `Episode ${currentEpisode.number}` : undefined} canPlayTorrent={torrentServiceAvailable} optimizeStorage={optimizeTorrentStorage} downloadPath={torrentDownloadPath || undefined} onCancel={() => setPendingTorrentSource(null)} onConfirm={source => { setPendingTorrentSource(null); setSelectedLangCode(source.langCode); setPreferredServerName(source.providerName || null); void playTorrentSource(source); }} />}
  />;

  return (
    <div className={cn('min-h-screen bg-background text-foreground', !cinema && 'overflow-x-hidden')}>
      {!cinema && <><Background /><Sidebar /></>}

      <CinemaWatchPage active={cinema} desktop={isDesktop}
        title={animeData?.info.name || offlineManifest?.animeName || torrentLiveStats?.name}
        onBack={() => isOfflineMode ? navigate('/offline') : animeId ? navigate(`/anime/${encodeURIComponent(animeId)}`) : navigate(-1)}>
        {/* Header */}
        <div data-legacy-watch-header className="flex items-center justify-between gap-2 mb-4 md:mb-6">
          <div className="flex items-center gap-3">
            <button
              onClick={() => isOfflineMode ? navigate('/offline') : navigate(`/anime/${animeId}`)}
              className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors group"
            >
              <ArrowLeft className="w-5 h-5 group-hover:-translate-x-1 transition-transform" />
              <span className="hidden sm:inline">{uiI18n.t('app.back_b52b36b7')}</span>
            </button>
            {/* Web-only: bounce this exact route into the desktop app via tatakai:// */}
            <OpenInAppButton className="hidden sm:inline-flex" />
          </div>

          {animeData && (
            <div className="flex-1 min-w-0 text-right flex flex-col items-end gap-2">
              <span className="font-medium text-foreground text-sm md:text-base truncate block">
                {animeData?.info.name || offlineManifest?.animeName}
              </span>
              <div className="flex items-center gap-4">
                {viewCount !== undefined && viewCount > 0 && (
                  <span className="text-xs text-muted-foreground flex items-center justify-end gap-1">
                    <Eye className="w-3 h-3" />
                    {formatViewCount(viewCount)} {uiI18n.t('app.views_81f33187')}
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Main Content - Stack on mobile, grid on desktop */}
        <FoldableWatchLayout className={cn(
          WATCH_GRID_CLASS,
          cinema && 'cinema-watch-grid',
          !isGenericTorrent && "xl:grid xl:grid-cols-12"
        )}>
          {/* Video Player Column */}
          <div data-cinema-player-column data-full-width={isGenericTorrent || undefined} className={watchPlayerColumnClass(isGenericTorrent)}>
            {/* Live torrent session state renders below the player (TorrentSessionPanel) */}

            <div data-cinema-watch-frame className={watchPlayerFrameClass(isMobileApp)}>

              {/* Unreleased episode: schedule visibility only — never resolve or
                  play, so a fallback can never substitute another show's streams. */}
              {isCurrentUnaired ? (
                <div className="flex flex-col items-center justify-center gap-4 px-6 py-16 md:py-24 text-center">
                  {animeData?.info.poster ? (
                    <img
                      src={animeData.info.poster}
                      alt=""
                      loading="lazy"
                      className="h-36 w-24 rounded-xl object-cover opacity-80"
                    />
                  ) : null}
                  <div>
                    <p className="text-[11px] font-black uppercase tracking-[0.2em] text-primary">
                      {uiI18n.t('app.episode_8669aa56')} {currentEpisode?.number} {uiI18n.t('app.upcoming_a688fdde')}
                    </p>
                    <h2 className="mt-2 font-display text-xl md:text-2xl font-bold">
                      {currentEpisode?.title || uiI18n.t('app.episode_i18n_value_0_f05acda8', { value0: currentEpisode?.number ?? "" })}
                    </h2>
                    <p className="mt-2 flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
                      <Clock className="w-4 h-4" aria-hidden="true" />
                      {unairedAirDateText}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground/70">
                      {uiI18n.t('app.unreleased_episodes_can_apos_t_be_played_yet_che_617488dc')}
                    </p>
                  </div>
                  <button
                    onClick={() => animeId && navigate(`/anime/${encodeURIComponent(animeId)}`)}
                    className="rounded-full border border-white/15 bg-white/5 px-5 py-2 text-xs font-bold uppercase tracking-wider text-foreground transition-colors hover:bg-white/10"
                  >
                    {uiI18n.t('app.back_to_anime_22ccef1b')}
                  </button>
                </div>
              ) : activePlaybackSource?.isEmbed ? (
                <EmbedPlayer
                  url={activePlaybackSource.url}
                  poster={animeData?.info.poster}
                  language={activePlaybackSource.language}
                  referer={activePlaybackHeaders?.Referer}
                  onError={handleVideoError}
                />
              ) : isMobileApp && (
                activePlaybackSource?.sourceType === 'torrent'
                || activePlaybackSource?.sourceType === 'debrid'
                || isTV()
              ) ? (
                <NativeTorrentPlayer
                  headers={activePlaybackHeaders}
                  onSourceRequest={() => { document.querySelector<HTMLElement>('[data-tv-source-picker]')?.focus(); }}
                  onQueueRequest={() => { document.querySelector<HTMLElement>('[data-tv-episode-picker]')?.focus(); }}
                  mediaId={animeId}
                  episodeId={decodedEpisodeId}
                  url={activePlaybackSource.url}
                  streamKind={activePlaybackSource.sourceType === 'debrid' ? 'debrid' : activePlaybackSource.sourceType === 'torrent' ? 'torrent' : 'hls'}
                  title={animeData?.info.name}
                  poster={animeData?.info.poster}
                  subtitles={normalizedSubtitles}
                  preferredAudioLanguage={sourceAudioLanguage || undefined}
                  initialSeekSeconds={initialSeekSeconds}
                  introWindow={sourceDataForPlayback?.intro || null}
                  outroWindow={sourceDataForPlayback?.outro || null}
                  torrentStats={activePlaybackSource.sourceType === 'torrent' ? torrentLiveStats : null}
                  onProgressUpdate={handleProgressUpdate}
                  onEpisodeEnd={handleEpisodeEnd}
                  onBack={() => navigate(-1)}
                  onError={handleTorrentNativeError}
                />
              ) : isMobileApp ? (
                <MobileVideoPlayer
                  sources={isOfflineMode ? offlineSources : playbackSources}
                  subtitles={isOfflineMode ? offlineSubtitles : normalizedSubtitles}
                  headers={activePlaybackHeaders}
                  poster={animeData?.info.poster || (isOfflineMode ? (offlineManifest?.poster || (offlinePath ? toLocalFileUrl(joinLocalPath(offlinePath, 'poster.jpg')) : undefined)) : undefined)}
                  onError={handleVideoError}
                  onServerSwitch={handleServerSwitch}
                  onRetryCurrentServer={handleRetryCurrentServer}
                  isLoading={isOfflineMode ? false : playbackLoading}
                  serverName={activeServerDisplayName}
                  malId={sourcesData?.malID || animeData?.moreInfo.malId}
                  episodeNumber={currentEpisode?.number || (isOfflineMode ? offlineManifest?.episodes.find((e: any) => e.id === decodedEpisodeId)?.number : undefined)}
                  introWindow={sourceDataForPlayback?.intro || null}
                  outroWindow={sourceDataForPlayback?.outro || null}
                  initialSeekSeconds={initialSeekSeconds}
                  onProgressUpdate={handleProgressUpdate}
                  animeId={animeId}
                  animeName={animeData?.info.name || (isOfflineMode ? offlineManifest?.animeName : '')}
                  animePoster={animeData?.info.poster || (isOfflineMode ? (offlineManifest?.poster || (offlinePath ? toLocalFileUrl(joinLocalPath(offlinePath, 'poster.jpg')) : undefined)) : undefined)}
                  episodeTitle={currentEpisode?.title || (isOfflineMode ? offlineManifest?.episodes.find((e: any) => e.id === decodedEpisodeId)?.title : undefined)}
                  episodeId={decodedEpisodeId}
                  onEpisodeEnd={handleEpisodeEnd}
                  onBack={() => navigate(-1)}
                  hideTimelineUi={Boolean(torrentSessionId && !torrentVerified)}
                  isOffline={isOfflineMode}
                  sourceType={(activePlaybackSource as any)?.sourceType}
                  torrentUrl={
                    String((activePlaybackSource as any)?.sourceType || '').toLowerCase() === 'torrent' ||
                    String((activePlaybackSource as any)?.sourceType || '').toLowerCase() === 'debrid' ||
                    String((activePlaybackSource as any)?.url || '').startsWith('magnet:')
                      ? (torrentLiveStats as any)?.rawUrl
                      : undefined
                  }
                />
              ) : (
                <VideoPlayer
                  sources={isOfflineMode ? offlineSources : playbackSources}
                  subtitles={isOfflineMode ? offlineSubtitles : normalizedSubtitles}
                  headers={activePlaybackHeaders}
                  poster={animeData?.info.poster || (isOfflineMode ? (offlineManifest?.poster || (offlinePath ? toLocalFileUrl(joinLocalPath(offlinePath, 'poster.jpg')) : undefined)) : undefined)}
                  onError={handleVideoError}
                  onServerSwitch={handleServerSwitch}
                  onRetryCurrentServer={handleRetryCurrentServer}
                  isLoading={isOfflineMode ? false : playbackLoading}
                  serverName={activeServerDisplayName}
                  malId={sourcesData?.malID || animeData?.moreInfo.malId}
                  episodeNumber={currentEpisode?.number || (isOfflineMode ? offlineManifest?.episodes.find((e: any) => e.id === decodedEpisodeId)?.number : undefined)}
                  introWindow={sourceDataForPlayback?.intro || null}
                  outroWindow={sourceDataForPlayback?.outro || null}
                  initialSeekSeconds={initialSeekSeconds}
                  viewCount={viewCount}
                  onProgressUpdate={handleProgressUpdate}
                  animeId={animeId}
                  animeName={animeData?.info.name || (isOfflineMode ? offlineManifest?.animeName : '')}
                  animePoster={animeData?.info.poster || (isOfflineMode ? (offlineManifest?.poster || (offlinePath ? toLocalFileUrl(joinLocalPath(offlinePath, 'poster.jpg')) : undefined)) : undefined)}
                  episodeTitle={currentEpisode?.title || (isOfflineMode ? offlineManifest?.episodes.find((e: any) => e.id === decodedEpisodeId)?.title : undefined)}
                  episodeId={decodedEpisodeId}
                  onEpisodeEnd={handleEpisodeEnd}
                  nextEpisodeTitle={nextEpisode?.title || undefined}
                  nextEpisodeNumber={nextEpisode?.number ?? undefined}
                  nextEpisodeThumbnail={animeData?.info.poster || undefined}
                  isTimelineLocked={torrentTimelineLocked}
                  timelineLockReason="Torrent seeking unlocks after the file has fully downloaded and verified."
                  hideTimelineUi={Boolean(torrentSessionId && !torrentVerified)}
                  isOffline={isOfflineMode}
                  torrentStats={torrentLiveStats || undefined}
                  torrentSessionId={torrentSessionId || undefined}
                  onTorrentRepair={async () => {
                    try {
                      await (window as any).tatakaiRuntime?.reannounceTorrent?.(torrentSessionId);
                      toast.success(uiI18n.t('app.repair_requested_7faf912e'));
                    } catch (e) {
                      toast.error(uiI18n.t('app.repair_failed_1e8cfc05'));
                    }
                  }}
                  onTorrentStop={async () => {
                    try {
                      // Goes through the shared exit path so `?sessionId=` is
                      // stripped too — otherwise the torrent branch keeps
                      // winning every playback decision after the stop.
                      leaveTorrentSession();
                      toast.success(uiI18n.t('app.torrent_stopped_0da55671'));
                    } catch (e) {
                      toast.error(uiI18n.t('app.failed_to_stop_torrent_51403f48'));
                    }
                  }}
                />
              )}
            </div>

            {/* Live torrent session state — only while one is actually running */}
            {torrentTakeoverActive && (
              <TorrentSessionPanel
                sessionId={torrentSessionId}
                stats={torrentLiveStats}
                progressPercent={torrentProgressPercent}
                verified={torrentVerified}
                loading={torrentPlaybackLoading}
                error={torrentPlaybackError}
                downloadPath={torrentDownloadPath}
                optimizeStorage={optimizeTorrentStorage}
                onRepair={async () => {
                  try {
                    await (window as any).tatakaiRuntime?.reannounceTorrent?.(torrentSessionId);
                    toast.success(uiI18n.t('app.looking_for_more_peers_58424834'));
                  } catch {
                    toast.error(uiI18n.t('app.repair_failed_1e8cfc05'));
                  }
                }}
                onStop={() => {
                  leaveTorrentSession();
                  toast.success(uiI18n.t('app.torrent_stopped_0da55671'));
                }}
              />
            )}

            {/* Episode Info & Navigation */}
            <div data-cinema-watch-details className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div>
                <h1 className="font-display text-lg md:text-2xl font-bold">
                  {isGenericTorrent
                    ? (torrentLiveStats?.name || uiI18n.t('app.torrent_content_839cb364'))
                    : uiI18n.t('app.episode_i18n_value_0_f05acda8', { value0: currentEpisode?.number || (isOfflineMode ? offlineManifest?.episodes.find((e: any) => e.id === decodedEpisodeId)?.number : "?") })
                  }
                </h1>
                {!isGenericTorrent && currentEpisode?.title && (
                  <p className="text-muted-foreground text-sm mt-1 line-clamp-1">
                    {currentEpisode.title}
                  </p>
                )}
              </div>

              {!isGenericTorrent && (
                <div className="flex items-center gap-2 w-full sm:w-auto">
                  {/* Secondary Actions */}
                  <div className="flex items-center gap-1 mr-2 px-2 border-r border-white/10">
                    <button
                      onClick={() => setIsReportModalOpen(true)}
                      className="p-2 rounded-lg hover:bg-destructive/10 text-muted-foreground hover:text-destructive transition-colors"
                      title={uiI18n.t('app.report_issue_6e2c7123')}
                    >
                      <Flag className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="flex items-center gap-2 w-full sm:w-auto">
                    <button
                      onClick={() =>
                        prevEpisode && handleEpisodeChange(prevEpisode.episodeId)
                      }
                      disabled={!prevEpisode || isEpisodeUnaired(prevEpisode as any)}
                      title={prevEpisode && isEpisodeUnaired(prevEpisode as any) ? uiI18n.t('app.previous_episode_hasn_t_aired_yet_389e009f') : undefined}
                      className="flex-1 sm:flex-none h-10 px-3 md:px-4 rounded-xl bg-muted hover:bg-muted/80 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-all text-sm"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span>{uiI18n.t('app.prev_e96fea52')}</span>
                    </button>

                    <button
                      onClick={() =>
                        nextEpisode && handleEpisodeChange(nextEpisode.episodeId)
                      }
                      disabled={!nextEpisode || isEpisodeUnaired(nextEpisode as any)}
                      title={nextEpisode && isEpisodeUnaired(nextEpisode as any) ? uiI18n.t('app.next_episode_hasn_t_aired_yet_87ad61fb') : undefined}
                      className="flex-1 sm:flex-none h-10 px-3 md:px-4 rounded-xl bg-primary hover:bg-primary/80 text-primary-foreground disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 transition-all text-sm"
                    >
                      <span>{uiI18n.t('app.next_bc981983')}</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Server & Category Selection - Hide in offline mode, generic torrent, or unreleased episode */}
            {!isOfflineMode && !isGenericTorrent && !isCurrentUnaired && !fetchingSources && !loadingSources && <ExtensionRequired kind="anime" hasContent={visibleSources.length > 0} />}
            {!isOfflineMode && !isGenericTorrent && !isCurrentUnaired && (
              <GlassPanel data-cinema-source-panel className="p-4 md:p-5">
                <div className="flex flex-col gap-4 md:gap-6">
                  {/* Category Toggle */}
                  <div className="space-y-2" data-tv-source-picker tabIndex={-1}>
                    <div className="flex flex-wrap items-center gap-2 text-xs md:text-sm font-medium text-muted-foreground">
                      <Volume2 className="w-4 h-4" />
                      {uiI18n.t('app.audio_acdac205')}
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => handleCategoryChange("sub")}
                        className={`h-9 md:h-10 px-4 md:px-5 rounded-xl flex items-center gap-2 font-medium transition-all text-sm ${category === "sub"
                          ? "bg-primary text-primary-foreground shadow-lg shadow-primary/25"
                          : "bg-muted hover:bg-muted/80"}`}
                      >
                        <Subtitles className="w-4 h-4" />
                        {uiI18n.t('app.sub_1f3c17ad')}
                      </button>
                      {/*
                        The Dub toggle (and its stability/quality profile select)
                        was removed: dubbed audio now arrives as its own entry in
                        the language groups below — providers label it per source
                        (`nebula-megaplay-dub`, `animeya-vidnest-dub`, …) — so a
                        separate global category only ever fought with that list,
                        refetching every server to land on the same sources the
                        user could already pick directly.
                      */}
                    </div>
                    {sourcePreflightError && (
                      <p className="text-xs text-amber-400 mt-1">{sourcePreflightError}</p>
                    )}
                  </div>

                  {/* Server Selection */}
                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-xs md:text-sm font-medium text-muted-foreground">
                      <Server className="w-4 h-4" />
                      {uiI18n.t('app.server_cb0cb170')}
                      <button
                        onClick={handleForceRefreshSources}
                        title={uiI18n.t('app.fetch_more_servers_351857c3')}
                        className="p-1 hover:bg-muted rounded-md transition-colors"
                      >
                        <RefreshCw className={`w-3.5 h-3.5 ${loadingSources || fetchingSources ? 'animate-spin' : ''}`} />
                      </button>
                      {isDeveloperMode && (
                        <button
                          onClick={() => setShowSourceDebug(v => !v)}
                          title={uiI18n.t('app.toggle_source_debug_46f6d2f5')}
                          className={`p-1 rounded-md transition-colors ${showSourceDebug ? 'bg-primary/20 text-primary' : 'hover:bg-muted text-muted-foreground'}`}
                        >
                          <Eye className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <div className="ml-auto flex min-w-0 flex-wrap items-center gap-2">
                        {extensionLookupRunning && <Button size="sm" variant="ghost" onClick={() => void cancelExtensionLookup()}>Stop extension lookup</Button>}
                        <span className="text-xs bg-muted text-muted-foreground px-2 py-0.5 rounded-full">
                          {providerSourceCount} {uiI18n.t('app.sources_bce16dd0')}
                        </span>
                        {(loadingSources || fetchingSources) && (
                          <span className="text-xs bg-amber-500/15 text-amber-400 px-2 py-0.5 rounded-full">
                            {providerSourceCount > 0 ? uiI18n.t('app.adding_more_servers_0379b08f') : uiI18n.t('app.finding_servers_6f871241')}
                          </span>
                        )}
                        {newProviderCount > 0 && (
                          <span className="text-xs bg-emerald-500/15 text-emerald-400 px-2 py-0.5 rounded-full">
                            +{newProviderCount} {uiI18n.t('app.new_c2a6b03f')}
                          </span>
                        )}
                        {!(loadingSources || fetchingSources) && providerFeedUpdatedAt && (
                          <span className="text-xs bg-primary/10 text-primary px-2 py-0.5 rounded-full">
                            {uiI18n.t('app.updated_f2f8570d')}
                          </span>
                        )}
                        {hasWatchAnimeWorldAvailable && (
                          <span className="flex items-center gap-1 text-xs bg-primary/20 text-primary px-2 py-0.5 rounded-full">
                            <Globe className="w-3 h-3" />
                            {uiI18n.t('app.multi_language_60d39b5b')}
                          </span>
                        )}
                      </div>
                    </div>
                    {loadingServers ? (
                      <div className="flex gap-2">
                        {Array.from({ length: 3 }).map((_, i) => (
                          <Skeleton key={i} className="h-9 w-20 rounded-xl" />
                        ))}
                      </div>
                    ) : (
                      <div className="flex flex-col gap-4">
                        {/* Standard Tatakai Servers */}
                        {availableServers.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {availableServers.map((server, idx) => {
                              // Skip TatakaiAPI if other servers exist to reduce noise
                              const serverLabel = uniqueLabelMap.labels[String(server.serverName)] || getSimpleServerDisplayName(server.serverName, server.displayName || server.providerName || server.serverName);
                              if (!server.isProviderServer && serverLabel === 'TatakaiAPI' && availableServers.length > 1) return null;

                              const serverSource = visibleSources.length
                                ? selectSourceForServer(visibleSources, server.serverName)
                                : null;
                              const nextEstimate = getNextEpisodeEstimate(serverSource);
                              const comboKey = comboFailureKey(decodedEpisodeId, server.serverName, category);
                              const failCount = getSourceFailureCount(comboKey);
                              const healthScore = getSourceHealthScore(server.serverName);
                              const workingState = failCount >= 2 || failedServers.has(server.serverName) ? "Not working" : "Working";
                              const serverDescription = uiI18n.t('app.i18n_value_0_health_i18n_value_1_100_fails_i18n__73fcf62f', { value0: workingState, value1: healthScore, value2: failCount, value3: server.serverName, value4: serverSource?.url ? ` • ${getUrlHost(serverSource.url)}` : "" });
                              const providerSourceCount = (server as any).sourceCount ?? visibleSources.filter((s: any) => String(s.server || s.providerKey || s.providerName || "") === String(server.serverName)).length;
                              const serverHoverRows = buildSourceHoverRows(serverSource || server, { count: providerSourceCount });
                              const serverRealProvider = (serverSource as any)?.providerName || server.providerName || server.serverName;

                              return (
                                <TooltipProvider key={server.serverId}>
                                  <Tooltip>
                                    <TooltipTrigger asChild>
                                      <button
                                        onClick={() => {
                                          selectRegularServer(idx);
                                          setSelectedLangCode(null);
                                          setSelectedProviderServerKey(null);
                                          setPreferredServerName(null);
                                          setPreferredSourceUrl(null);
                                          setFailedServers(new Set());
                                          setPreferredServer(server.serverName);
                                          setRefererRetryIndex(0);
                                        }}
                                        title={[serverSource?.extensionName || server.extensionName, serverDescription].filter(Boolean).join(' · ')}
                                        aria-label={[serverLabel, serverSource?.extensionName || server.extensionName].filter(Boolean).join(' · ')}
                                        className={`h-9 px-3 md:px-4 rounded-xl font-medium transition-all text-sm flex items-center justify-center gap-1.5 ${idx === selectedServerIndex
                                          ? "bg-foreground text-background shadow-lg"
                                          : failedServers.has(server.serverName)
                                            ? "bg-destructive/20 text-destructive"
                                            : getSourceTypeColorClass(serverSource || server, { isProviderServer: server.isProviderServer })}`}
                                      >
                                        {serverLabel}
                                        {isVerifiedProvider(server.providerKey || (server as any).providerName, server.serverName) && (
                                          <CircleCheck className="w-3 h-3 text-primary animate-in zoom-in duration-300" />
                                        )}
                                        {failedServers.has(server.serverName) && " ✗"}
                                      </button>
                                    </TooltipTrigger>
                                    <TooltipContent side="top" className="max-w-xs bg-background/95 backdrop-blur-xl border-white/10 shadow-2xl">
                                      <div className="space-y-1.5 p-1">
                                        <div className="flex items-center justify-between gap-2">
                                          <span className="text-xs font-semibold">{serverLabel}</span>
                                          <span className="text-[10px] text-muted-foreground truncate max-w-[10rem]" title={serverSource?.extensionName || server.extensionName || serverRealProvider}>
                                            {serverSource?.extensionName || server.extensionName || serverRealProvider}
                                          </span>
                                        </div>
                                        {serverHoverRows.length > 0 && (
                                          <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                                            {serverHoverRows.map((row) => (
                                              <div key={row.label} className="flex items-center justify-between gap-2 text-[10px]">
                                                <span className="text-muted-foreground">{row.label}</span>
                                                <span className="font-medium truncate max-w-[8rem]" title={row.value}>{row.value}</span>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                        <div className="text-[10px] text-muted-foreground border-t border-white/10 pt-1">{serverDescription}</div>
                                        {nextEstimate && (
                                          <div className="flex items-center gap-1.5 text-[10px] text-primary">
                                            <Clock className="w-3 h-3" />
                                            <span>{uiI18n.t('app.next_bc981983')} {serverSource?.language || uiI18n.t('app.episode_39ae6b3c')}: {nextEstimate}</span>
                                          </div>
                                        )}
                                      </div>
                                    </TooltipContent>
                                  </Tooltip>
                                </TooltipProvider>
                              );
                            })}
                          </div>
                        )}

                        {/* Torrent releases — sortable on the fields that decide the pick */}
                        <TorrentSourcePanel
                          sources={torrentSources}
                          activeUrl={debridPlaybackSource?.id || torrentPlaybackSource?.url}
                          canPlayTorrent={torrentServiceAvailable || debridOrchestrator.hasActiveProvider()}
                          onSelect={(source) => {
                            const contextualSource = {
                              ...source,
                              episodeNumber: currentEpisode?.number,
                            };
                            if (debridOrchestrator.hasActiveProvider()) {
                              setSelectedLangCode(source.langCode);
                              setPreferredServerName(source.providerName || null);
                              void playTorrentSource(contextualSource);
                              return;
                            }
                            setPendingTorrentSource(contextualSource);
                          }}
                        />

                        {/* Language Groups (Categorized External Sources) */}
                        {missingPreferredAudio && !fetchingSources && !loadingSources && (
                          <p role="status" className="text-xs text-muted-foreground">
                            {uiI18n.t('player.audioLanguageUnavailable', { defaultValue: '{{language}} audio unavailable from the listed sources', language: mediaLanguageLabel(settings.audioLanguage, uiI18n.language) })}
                            {settings.audioLanguage === 'pt-BR' && <Link className="ml-2 text-primary underline" to="/extensions?q=Anitube%20(PT-BR)">
                              {uiI18n.t('player.browsePortugueseDubs', { defaultValue: 'Browse Brazilian Portuguese dubs' })}
                            </Link>}
                          </p>
                        )}
                        <SourceLanguageTabs
                          sources={visibleSources.filter(
                            (src) =>
                              !isOfficialSource(src) &&
                              !isTorrentSource(src) &&
                              !!src.providerName &&
                              src.providerName !== "TatakaiAPI" &&
                              !src.langCode?.startsWith("marketplace-"),
                          )}
                          activeLanguage={activeSourceLanguage}
                          onLanguageChange={setActiveSourceLanguage}
                        />
                        {Object.entries(filteredLanguageGroups).map(([language, sources]) => (
                          <div key={language} className="flex min-w-0 flex-col gap-2">
                            <div className="text-xs text-muted-foreground font-medium flex items-center gap-2">
                              <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                              {language}
                            </div>
                            <div className="flex flex-wrap gap-2">
                              {sources.map((source, sIdx) => {
                                // Match on the exact URL when we have one: a provider can
                                // return many sources for the same episode, so
                                // (langCode, providerName) would light up all of them.
                                const isSelected = selectedServerIndex === -4 && (
                                  preferredSourceUrl
                                    ? preferredSourceUrl === source.url
                                    : selectedLangCode === source.langCode &&
                                      preferredServerName === source.providerName
                                );
                                const nextEstimate = getNextEpisodeEstimate(source);
                                const label = getSimpleSourceLabel(source, `${language}-${sIdx}`);
                                const sourceServerName = source.server || source.providerKey || source.langCode || source.providerName || `source-${sIdx}`;
                                const sourceComboKey = comboFailureKey(decodedEpisodeId, sourceServerName, category);
                                const failCount = getSourceFailureCount(sourceComboKey);
                                const healthScore = getSourceHealthScore(sourceServerName);
                                const workingState = failCount >= 2 ? "Not working" : "Working";
                                const hoverInfo = `${workingState} • Health ${healthScore}/100 • Fails ${failCount} • Source ${source.sourceName || source.providerName || 'Unknown'} • ${getUrlHost(source.url)}`;
                                const sourceHoverRows = buildSourceHoverRows(source);
                                const sourceRealProvider = source.providerName || source.server || sourceServerName;

                                return (
                                  <TooltipProvider key={`${source.langCode}-${source.providerName}-${sIdx}`}>
                                    <Tooltip>
                                      <TooltipTrigger asChild>
                                        <button
                                          onClick={() => {
                                            // A torrent can't be handed to the
                                            // media element — it has to go
                                            // through the torrent engine first,
                                            // and joining a swarm is a big
                                            // enough change to confirm first.
                                            // Selection state is left alone
                                            // until then, so cancelling really
                                            // does nothing.
                                            if (source.isTorrent === true || source.sourceType === "torrent") {
                                              setPendingTorrentSource(source);
                                              return;
                                            }
                                            // Picking a hosted stream is also how
                                            // the user gets *out* of a torrent.
                                            // Without this the session keeps
                                            // seeding and `?sessionId=` keeps the
                                            // torrent branch ahead of whatever
                                            // was just selected.
                                            if (torrentTakeoverActive) {
                                              leaveTorrentSession();
                                            }
                                            pendingPlaybackCommitRef.current = true;
                                            selectRegularServer(-4);
                                            setSelectedLangCode(source.langCode);
                                            setPreferredServerName(source.providerName || null);
                                            setPreferredSourceUrl(source.url || null);
                                            setFailedServers(new Set());
                                          }}
                                          className={`min-h-9 max-w-full px-3 md:px-4 py-2 rounded-xl font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 text-sm flex items-center gap-2 ${isSelected
                                            ? "bg-foreground text-background shadow-lg"
                                            : getSourceTypeColorClass(source)}`}
                                          title={[source.extensionName, source.ecosystem, hoverInfo].filter(Boolean).join(' · ')}
                                          aria-label={[label, source.languageLabel || source.language, source.extensionName].filter(Boolean).join(' · ')}
                                        >
                                          {source.isEmbed ? <Globe className="w-3 h-3" /> : <Server className="w-3 h-3 text-muted-foreground" />}
                                          <span className="truncate">{label}</span>
                                          <span className="text-xs opacity-75 shrink-0">{source.languageLabel || source.language}</span>
                                          <SourceTypeBadge
                                            isM3U8={source.isM3U8}
                                            isEmbed={source.isEmbed}
                                            sourceType={source.sourceType}
                                          />
                                          {isVerifiedProvider(source.providerKey, source.server || source.providerName) && (
                                            <div className="flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-primary/20 text-[9px] font-bold text-primary border border-primary/30 ml-auto animate-in fade-in slide-in-from-right-2">
                                              <CircleCheck className="w-2.5 h-2.5" />
                                              <span>{uiI18n.t('app.verified_597bc3e9')}</span>
                                            </div>
                                          )}
                                        </button>
                                      </TooltipTrigger>
                                      <TooltipContent side="top" className="max-w-xs bg-background/95 backdrop-blur-xl border-white/10 shadow-2xl">
                                        <div className="space-y-1.5 p-1">
                                          {source.server?.startsWith('Shared by') && (
                                            <div className="flex items-center gap-2 text-primary font-bold text-[10px] uppercase tracking-wider bg-primary/10 px-2 py-1 rounded-md mb-1">
                                              <Users className="w-3 h-3" />
                                              {source.server}
                                            </div>
                                          )}
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="text-xs font-semibold">{label}</span>
                                            <span className="text-[10px] text-muted-foreground truncate max-w-[10rem]" title={source.extensionName || sourceRealProvider}>
                                              {source.extensionName || sourceRealProvider}
                                            </span>
                                          </div>
                                          {sourceHoverRows.length > 0 && (
                                            <div className="grid grid-cols-2 gap-x-3 gap-y-0.5">
                                              {sourceHoverRows.map((row) => (
                                                <div key={row.label} className="flex items-center justify-between gap-2 text-[10px]">
                                                  <span className="text-muted-foreground">{row.label}</span>
                                                  <span className="font-medium truncate max-w-[8rem]" title={row.value}>{row.value}</span>
                                                </div>
                                              ))}
                                            </div>
                                          )}
                                          <div className="text-[10px] text-muted-foreground border-t border-white/10 pt-1">{hoverInfo}</div>
                                          {nextEstimate && (
                                            <div className="flex items-center gap-1.5 text-[10px] text-primary">
                                              <Clock className="w-3 h-3" />
                                              <span>{uiI18n.t('app.next_episode_75b387d7')} {nextEstimate}</span>
                                            </div>
                                          )}
                                        </div>
                                      </TooltipContent>
                                    </Tooltip>
                                  </TooltipProvider>
                                );
                              })}
                            </div>
                          </div>
                        ))}

                        {/* No Servers Message */}
                        {!loadingSources && !fetchingSources && availableServers.length === 0 && Object.keys(languageGroups).length === 0 && (
                          <div className="flex flex-col items-center justify-center p-6 text-center bg-muted/20 rounded-2xl border border-dashed border-border/50">
                            <AlertCircle className="w-8 h-8 text-muted-foreground mb-2 opacity-50" />
                            <p className="text-sm text-muted-foreground">
                              {uiI18n.t('app.no_available_servers_found_for_this_episode_0b7c6d5b')}
                            </p>
                            <button
                              onClick={handleForceRefreshSources}
                              className="mt-3 text-xs bg-primary/10 hover:bg-primary/20 text-primary px-3 py-1.5 rounded-lg font-bold transition-all"
                            >
                              {uiI18n.t('app.try_fetching_again_ef4cac75')}
                            </button>
                          </div>
                        )}

                        {(remainingSourceCount > 0 || continuingSources) && <div className="flex flex-wrap items-center gap-2 text-sm">
                          <Button variant="outline" disabled={fetchingSources} onClick={() => void searchRemainingSources()}>
                            {continuingSources ? 'Searching remaining sources…' : `Search remaining sources (${remainingSourceCount})`}
                          </Button>
                          {continuingSources ? <Button variant="ghost" onClick={cancelRemainingSources}>Cancel search</Button> : <span className="text-muted-foreground">Continue with sources that have not been searched yet.</span>}
                        </div>}
                        {continuationError && <p role="alert" className="break-words text-sm text-destructive">{continuationError}</p>}
                        <SourceDebug kind="anime" sources={sourcesData?.sources || []} diagnostics={(sourcesData as any)?.providerStatus || []} />
                        {isDeveloperMode && showSourceDebug && (
                          <div className="rounded-xl border border-white/10 bg-black/30 p-3 text-xs font-mono overflow-auto max-h-64">
                            <div>{uiI18n.t('app.category_39063f1d')} {category}</div>
                            <div>{uiI18n.t('app.serverindex_0f7aa536')} {selectedServerIndex}</div>
                            <div>{uiI18n.t('app.sourceready_0c91a160')} {String(sourceReady)}</div>
                            <div>{uiI18n.t('app.refererretryindex_da95efcc')} {refererRetryIndex}</div>
                            <div>{uiI18n.t('app.currentserver_8140ce2b')} {currentServer?.serverName || uiI18n.t('app.none_71f8e797')}</div>
                            <pre className="mt-2 whitespace-pre-wrap break-all">{JSON.stringify(activePlaybackSource || selectedSource || null, null, 2)}</pre>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </GlassPanel>
            )}
          </div>

          {/* Sidebar - Episode List */}
          {!isGenericTorrent && (cinema ? (
            <CinemaWatchEpisodes
              episodes={(isOfflineMode ? (offlineManifest?.episodes ?? []).map((episode: { id: string; number: number; title?: string }) => ({
                id: episode.id, number: episode.number, title: episode.title,
              })) : (episodesData?.episodes ?? []).map(episode => ({
                ...episode, id: episode.episodeId, unaired: isEpisodeUnaired(episode), filler: episode.isFiller,
              })))}
              selectedId={decodedEpisodeId}
              poster={animeData?.info.poster}
              onSelect={id => {
                if (id === decodedEpisodeId) return;
                if (isOfflineMode) navigate(`/watch/${encodeURIComponent(id)}?offline=true&path=${encodeURIComponent(offlinePath)}`);
                else handleEpisodeChange(id);
              }}
            />
          ) : (
            <div className="foldable-watch-episodes xl:col-span-3">
              <GlassPanel className={WATCH_EPISODE_PANEL_CLASS}>
                <div className="flex items-center gap-3 mb-3 md:mb-4">
                  <ListVideo className="w-5 h-5 text-primary" />
                  <h3 className="font-display text-base md:text-lg font-semibold">{uiI18n.t('app.episodes_49d641ba')}</h3>
                  <span className="ml-auto text-xs md:text-sm text-muted-foreground">
                    {episodesData?.totalEpisodes || 0}
                  </span>
                </div>

                {/* Episode Range Selector for 50+ episodes */}
                {(episodesData?.totalEpisodes || 0) > 50 && (
                  <div className="mb-3 space-y-2">
                    <span data-tv-episode-picker tabIndex={-1} />{/* Episode search */}
                    <div className="relative">
                      <input
                        type="number"
                        placeholder={uiI18n.t('app.jump_to_episode_b5922fd5')}
                        min={1}
                        max={episodesData?.totalEpisodes}
                        className="w-full h-8 px-3 rounded-lg bg-muted/50 border border-border text-sm placeholder:text-muted-foreground focus:outline-none focus:ring-1 focus:ring-primary"
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            const target = e.target as HTMLInputElement;
                            const epNum = parseInt(target.value);
                            if (epNum && episodesData) {
                              const ep = episodesData.episodes.find(ep => ep.number === epNum);
                              if (ep) {
                                handleEpisodeChange(ep.episodeId);
                                target.value = '';
                              }
                            }
                          }
                        }}
                      />
                    </div>
                    {/* Range buttons */}
                    <div className="flex flex-wrap gap-1">
                      {Array.from({ length: Math.ceil((episodesData?.totalEpisodes || 0) / 50) }).map((_, idx) => {
                        const start = idx * 50 + 1;
                        const end = Math.min((idx + 1) * 50, episodesData?.totalEpisodes || 0);
                        const currentEp = currentEpisode?.number || 1;
                        const isActive = currentEp >= start && currentEp <= end;
                        return (
                          <button
                            key={idx}
                            onClick={() => {
                              // Scroll to range
                              const container = document.getElementById('episode-list-container');
                              const firstEpInRange = episodesData?.episodes.find(ep => ep.number === start);
                              if (container && firstEpInRange) {
                                const epEl = document.getElementById(`ep-${firstEpInRange.episodeId}`);
                                epEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                              }
                            }}
                            className={`px-2 py-1 text-xs rounded ${isActive
                              ? 'bg-primary text-primary-foreground'
                              : 'bg-muted/50 hover:bg-muted'}`}
                          >
                            {start}-{end}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div id="episode-list-container" className="flex-1 overflow-y-auto space-y-1.5 md:space-y-2 pr-2 scrollbar-thin">
                  {(isOfflineMode ? offlineManifest?.episodes : episodesData?.episodes)?.map((ep: any) => {
                    const unaired = !isOfflineMode && isEpisodeUnaired(ep);
                    const isCurrent = (ep.episodeId || ep.id) === decodedEpisodeId;
                    return (
                    <button
                      key={ep.episodeId || ep.id}
                      id={`ep-${ep.episodeId || ep.id}`}
                      disabled={unaired}
                      aria-disabled={unaired}
                      title={unaired ? uiI18n.t('app.episode_i18n_value_0_not_yet_airedi18n_value_1_fee4b531', { value0: ep.number, value1: ep.airDate ? ` (${ep.airDate})` : "" }) : undefined}
                      onClick={() => {
                        if (unaired) return;
                        if (isOfflineMode) {
                          navigate(`/watch/${encodeURIComponent(ep.id)}?offline=true&path=${encodeURIComponent(offlinePath)}`);
                        } else {
                          handleEpisodeChange(ep.episodeId);
                        }
                      }}
                      className={`w-full text-left p-2.5 md:p-3 rounded-xl transition-all text-sm disabled:cursor-not-allowed ${isCurrent
                        ? "bg-primary text-primary-foreground"
                        : unaired
                          ? "border border-dashed border-white/15 bg-muted/30 opacity-70"
                          : ep.isFiller
                            ? "bg-orange/10 border border-orange/30 hover:bg-orange/20"
                            : "bg-muted/50 hover:bg-muted"}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{uiI18n.t('app.ep_00c1bff9')} {ep.number}</span>
                        {unaired ? (
                          <span className="text-[10px] font-bold uppercase tracking-wider px-1.5 py-0.5 rounded-full bg-primary/20 text-primary">
                            {uiI18n.t('app.upcoming_523baab9')}{ep.airDate ? uiI18n.t('app.i18n_value_0_92e4cd32', { value0: ep.airDate }) : ""}
                          </span>
                        ) : (
                          ep.isFiller && (
                            <span className="text-xs px-1.5 py-0.5 rounded-full bg-orange/20 text-orange">
                              {uiI18n.t('app.filler_e0a62127')}
                            </span>
                          )
                        )}
                        {isCurrent && !unaired && (
                          <span className="text-xs">▶</span>
                        )}
                      </div>
                      {(ep.title || ep.name) && (
                        <p className="text-xs mt-1 opacity-80 line-clamp-1">
                          {ep.title || ep.name}
                        </p>
                      )}
                    </button>
                    );
                  })}
                </div>
              </GlassPanel>
            </div>
          ))}

          {/* Episode Comments - aligned with video column */}
          <div data-cinema-watch-comments className="xl:col-span-9">
            <EpisodeComments
              animeId={animeId}
              episodeId={decodedEpisodeId}
              animeName={animeData?.info.name}
            />
          </div>
        </FoldableWatchLayout>

      </CinemaWatchPage>

      {!cinema && !isDesktop && <MobileNav />}

      {
        animeData && (
          <ReviewPopup
            isOpen={showReviewPopup}
            onClose={() => setShowReviewPopup(false)}
            animeId={animeId}
            animeName={animeData?.info.name || (isOfflineMode ? offlineManifest?.animeName : '')}
            userId={user?.id}
          />
        )
      }

      <ReportModal
        isOpen={isReportModalOpen}
        onClose={() => setIsReportModalOpen(false)}
        targetType="server"
        targetId={decodedEpisodeId || animeId || "unknown"}
        targetName={`${animeData?.info.name || (isOfflineMode ? offlineManifest?.animeName : '')}`}
      />

      {/* Gate on the swarm switch — see `pendingTorrentSource`. */}
      <TorrentSwitchDialog
        source={pendingTorrentSource}
        animeTitle={animeData?.info.name || (isOfflineMode ? offlineManifest?.animeName : '') || undefined}
        episodeLabel={currentEpisode?.number ? `Episode ${currentEpisode.number}` : undefined}
        canPlayTorrent={torrentServiceAvailable}
        optimizeStorage={optimizeTorrentStorage}
        downloadPath={torrentDownloadPath || undefined}
        onCancel={() => setPendingTorrentSource(null)}
        onConfirm={(source) => {
          setPendingTorrentSource(null);
          setSelectedLangCode(source.langCode);
          setPreferredServerName(source.providerName || null);
          void playTorrentSource(source);
        }}
      />

      {/* Redirect Warning Popup */}
      {
        pendingRedirect && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm animate-in fade-in">
            <div className="bg-card border border-white/10 p-6 rounded-2xl max-w-md w-full shadow-2xl space-y-4 m-4">
              <div className="flex items-center gap-3 text-yellow-500">
                <AlertCircle className="w-6 h-6" />
                <h3 className="font-bold text-lg">{uiI18n.t('app.external_link_warning_61cf31f2')}</h3>
              </div>
              <p className="text-muted-foreground">
                {uiI18n.t('app.this_content_is_trying_to_open_an_external_link_0d561043')}
              </p>
              <div className="p-3 bg-black/30 rounded-lg border border-white/5 text-xs font-mono break-all text-white/70 max-h-24 overflow-y-auto">
                {pendingRedirect}
              </div>
              <p className="text-xs text-muted-foreground">
                {uiI18n.t('app.external_sites_may_contain_ads_or_trackers_proce_c18d47a0')}
              </p>
              <div className="flex justify-end gap-3 pt-2">
                <Button variant="ghost" onClick={() => setPendingRedirect(null)}>{uiI18n.t('app.cancel_77dfd213')}</Button>
                <Button variant="destructive" onClick={() => {
                  const url = pendingRedirect;
                  setPendingRedirect(null);
                  window.open(url, '_blank');
                }}>
                  {uiI18n.t('app.open_link_b3bd5077')}
                </Button>
              </div>
            </div>
          </div>
        )
      }
    </div >
  );
}
