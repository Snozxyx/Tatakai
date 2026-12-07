import {useNavigate} from 'react-router-dom';
import uiI18n from '@/lib/uiI18n';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
import { installRemoteExtension, listRemoteExtensions, removeRemoteExtension } from "@/core/extensions/remote/installed";
import { addonConfiguration } from '@/core/extensions/remote/configuration';
import { migrateExtensionStorage } from "@/core/extensions/ecosystems";
migrateExtensionStorage();
/**
 * Query and install hooks for the extension store (docs/Plans.md §3).
 *
 * The store renders two sources as one catalogue: the extension service, and
 * whatever the user has sideloaded on this machine. Rather than teach the UI about
 * both shapes, everything is projected onto `StoreExtension` here — the service's
 * shape, since it is the richer of the two — and the pages only ever see that.
 *
 * There is deliberately no third source. A curated array of "official" extensions
 * used to be merged in ahead of the service's rows, which meant the one extension
 * published to the service was displayed from the hardcoded copy instead: a frozen
 * description, no versions, no readme, no counts, and an install URL pinned to a
 * branch tip. The service is the only place any of that is current.
 *
 * Install state lives in `localStorage` because it is a property of *this*
 * install of the desktop app, not of the account: the same user on two machines
 * has two different sets of loaded extensions. The keys are the ones the runtime
 * and `useExtensions` already read, so nothing here is a second source of truth.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { useDebounce } from '@/hooks/ui/useDebounce';
import { useContentSafetySettings } from '@/hooks/user/useContentSafetySettings';
import { isExplicitExtensionContent } from '@/lib/contentSafety';
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { downloadExtensionKai } from "@/core/extensions/marketplace-client";
import { isCapacitor, isNative } from "@/lib/platform/platform";
import {
  extensionAliases,
  fetchStoreExtension,
  fetchStoreExtensions,
  fetchStoreTags,
  isExtensionStoreConfigured,
  resolveInstallUrl,
  searchStoreExtensions,
  type StoreExtension,
  type StoreExtensionType,
  type StoreVersion,
} from "@/core/extensions/store-api";
import type { ExtensionManifest } from "@/pages/base/ExtensionHubPage";

const INSTALLED_KEY = "tatakai_installed_extensions";
const SIDELOADED_KEY = "tatakai_extension_manifests";

/**
 * Alias groups: `[[serviceUuid, publisherId, manifestId], ...]`, lowercased.
 *
 * One extension has three ids (see `extensionAliases`), and only the install
 * flow ever sees all three at once — the runtime reports the `.kai` manifest id,
 * which nothing in the service payload contains. Persisting the grouping is what
 * lets the catalogue collapse the sideloaded copy into the published row on the
 * next load, instead of rendering the same extension twice with one of the two
 * rows stuck on "Get".
 */
const ALIASES_KEY = "tatakai_extension_aliases";

/** Fired by the sideload modal and by `install` below; `useExtensions` listens. */
const SIDELOAD_EVENT = "tatakai:extension-installed";

/** localStorage changes in this window need an explicit React subscription. */
function useLocalCatalogueRevision() {
  useUiTranslation();
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const changed = () => setRevision(value => value + 1);
    window.addEventListener(SIDELOAD_EVENT, changed);
    window.addEventListener('storage', changed);
    return () => {
      window.removeEventListener(SIDELOAD_EVENT, changed);
      window.removeEventListener('storage', changed);
    };
  }, []);
  return revision;
}

function readJson<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function writeJson(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* quota or private mode — install still succeeded in the runtime */
  }
}

/**
 * A sideloaded manifest as a store row. The counts the service tracks do not
 * exist locally, so they stay at zero rather than being invented; `downloads` is
 * the one figure a manifest does carry.
 */
export function manifestToStoreExtension(
  manifest: ExtensionManifest
): StoreExtension {
  const version = manifest.version || "1.0.0";
  return {
    id: manifest.id,
    slug: manifest.id,
    name: manifest.name,
    ecosystem: manifest.ecosystem, manifestUrl: manifest.manifestUrl,
    description: manifest.description ?? "",
    author: manifest.author || "Unknown",
    type: (manifest.type ?? "custom") as StoreExtensionType,
    status: manifest.status ?? (manifest.isApproved ? "approved" : "pending"),
    icon: manifest.icon,
    banner: manifest.banner,
    categories: manifest.categories ?? [],
    capabilities: [],
    permissions: manifest.permissions ?? [],
    tags: [],
    githubRepoUrl: undefined,
    healthScore: undefined,
    isFeatured: Boolean(manifest.categories?.includes("official")),
    views: 0,
    downloads: manifest.downloads ?? 0,
    installs: Number.NaN,
    updatedAt: manifest.updatedAt,
    readme: "",
    versions: [],
    latestVersion: undefined,
    version,
  };
}
/** The inverse, for the sideload list the runtime and `useExtensions` read. */
function storeToManifest(extension: StoreExtension): ExtensionManifest {
  return {
    id: extension.slug || extension.id,
    name: extension.name,
    ecosystem: extension.ecosystem, manifestUrl: extension.manifestUrl,
    description: extension.description,
    version: extension.version,
    author: extension.author,
    icon: extension.icon,
    banner: extension.banner,
    categories: extension.categories,
    permissions: extension.permissions,
    isApproved: extension.status === "approved",
    downloads: extension.downloads,
    updatedAt: extension.updatedAt,
    type: extension.type,
    status: extension.status as ExtensionManifest["status"],
  };
}

function localExtensions(): StoreExtension[] {
  const sideloaded = readJson<ExtensionManifest[]>(SIDELOADED_KEY, []);
  const byId = new Map<string, StoreExtension>();
  sideloaded.forEach((item) => {
    if (item?.id) byId.set(item.id, manifestToStoreExtension(item));
  });
  return Array.from(byId.values());
}

/** Persisted alias groups, normalised and with empties dropped. */
function readAliasGroups(): string[][] {
  return readJson<string[][]>(ALIASES_KEY, [])
    .filter(Array.isArray)
    .map((group) =>
      Array.from(
        new Set(
          group
            .map((id) =>
              String(id ?? "")
                .trim()
                .toLowerCase()
            )
            .filter(Boolean)
        )
      )
    )
    .filter((group) => group.length > 1);
}

export function registeredExtensionAliases(id: string): string[] {
  const normalized = id.trim().toLowerCase();
  return [...new Set([normalized, ...readAliasGroups().filter(group => group.includes(normalized)).flat()])];
}

/**
 * Record that these ids name the same extension, folding the new ids into any
 * group they already overlap rather than appending a competing one.
 */
function rememberAliases(ids: string[]): string[] {
  const incoming = Array.from(
    new Set(
      ids
        .map((id) =>
          String(id ?? "")
            .trim()
            .toLowerCase()
        )
        .filter(Boolean)
    )
  );
  if (incoming.length < 2) return incoming;

  const groups = readAliasGroups();
  const merged = new Set(incoming);
  const rest: string[][] = [];

  groups.forEach((group) => {
    if (group.some((id) => merged.has(id)))
      group.forEach((id) => merged.add(id));
    else rest.push(group);
  });

  writeJson(ALIASES_KEY, [...rest, Array.from(merged)]);
  return Array.from(merged);
}

/** Drop every group that mentions any of `ids` — used when uninstalling. */
function forgetAliases(ids: string[]) {
  const lowered = new Set(
    ids
      .map((id) =>
        String(id ?? "")
          .trim()
          .toLowerCase()
      )
      .filter(Boolean)
  );
  writeJson(
    ALIASES_KEY,
    readAliasGroups().filter((group) => !group.some((id) => lowered.has(id)))
  );
}

/**
 * Resolves any of an extension's ids to one stable key, so the same extension
 * reaching the store from two sources collapses to a single row.
 */
function makeAliasResolver() {
  const canonical = new Map<string, string>();
  readAliasGroups().forEach((group) => {
    const [head] = group;
    group.forEach((id) => canonical.set(id, head));
  });

  return (extension: StoreExtension): string => {
    const aliases = extensionAliases(extension);
    for (const alias of aliases) {
      const known = canonical.get(alias);
      if (known) return known;
    }
    // Unknown extension: adopt its first alias as the key, and register the rest
    // so its other ids land on the same row within this pass.
    const [head] = aliases;
    aliases.forEach((alias) => canonical.set(alias, head));
    return head;
  };
}

export interface StoreCatalogueOptions {
  /** Free text; routed to `/extension/search/:search` when non-empty. */
  search?: string;
  type?: StoreExtensionType | "all";
  limit?: number; ecosystem?: string; compatibility?: string; language?: string;
}

export interface StoreCatalogue {
  items: StoreExtension[];
  featured: StoreExtension[];
  isLoading: boolean;
  isFetching: boolean;
  /** The service failed or is unconfigured — the list is local-only. */
  serviceError: Error | null;
  isServiceConfigured: boolean;
}

/**
 * The store's main list. Sideloaded extensions go in first and the service's rows
 * overwrite them: an extension that is both published and sideloaded is one entry,
 * and the service's copy wins because it is the one carrying counts, tags,
 * versions and a readme.
 *
 * The key is the alias group rather than the slug. Installing writes the `.kai`
 * manifest id into the sideload list, which is frequently neither the service
 * uuid nor the publisher id, so a slug-keyed merge left the local copy and the
 * published row side by side — the duplicate the store was rendering.
 */
export function useStoreCatalogue({
  search = "",
  type = "all",
  limit = 100, ecosystem = "all", compatibility = "all", language = "all",
}: StoreCatalogueOptions = {}): StoreCatalogue {
  useUiTranslation();
  const needle = useDebounce(search.trim(), 250);
  const { settings: safety } = useContentSafetySettings();
  const localRevision = useLocalCatalogueRevision();

  const query = useQuery({
    queryKey: ["extension-store", "catalogue", needle, type, limit, ecosystem, compatibility, language],
    queryFn: async ({ signal }) => {
      const first = await fetchStoreExtensions({ type, limit, ecosystem, compatibility, language, search: needle }, signal);
      for (let offset = first.items.length; offset < first.count; offset = first.items.length) {
        const page = await fetchStoreExtensions({ type, limit, offset, ecosystem, compatibility, language, search: needle }, signal);
        if (!page.items.length) break;
        first.items.push(...page.items);
      }
      return first;
    },
    enabled: isExtensionStoreConfigured,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const items = useMemo(() => {
    const merged = new Map<string, StoreExtension>();
    const keyFor = makeAliasResolver();

    localExtensions().forEach((item) => merged.set(keyFor(item), item));
    (query.data?.items ?? []).forEach((item) => merged.set(keyFor(item), item));

    let list = Array.from(merged.values());

    if (!safety.showAdultEverywhere) list = list.filter(item => !isExplicitExtensionContent(item));
    if (language !== "all") list = list.filter(item => item.languages?.some(code => code.toLowerCase() === language.toLowerCase()));
    if (type !== "all") list = list.filter((item) => item.type === type);
    if (needle) {
      const lowered = needle.toLowerCase();
      list = list.filter((item) =>
        `${item.name} ${item.description} ${item.author} ${item.categories.join(
          " "
        )} ${item.tags.join(" ")}`
          .toLowerCase()
          .includes(lowered)
      );
    }

    // Featured first, then the most-installed — the store's own ordering.
    return list.sort((left, right) => {
      if (left.isFeatured !== right.isFeatured) return left.isFeatured ? -1 : 1;
      return (
        (Number.isFinite(right.installs) ? right.installs : 0) + right.downloads - ((Number.isFinite(left.installs) ? left.installs : 0) + left.downloads)
      );
    });
  }, [query.data, needle, type, localRevision, safety.showAdultEverywhere, language]);

  const featured = useMemo(
    () =>
      items.filter(
        (item) => item.isFeatured || item.categories.includes("official")
      ),
    [items]
  );

  return {
    items,
    featured: featured.length > 0 ? featured : items.slice(0, 3),
    isLoading: query.isLoading && isExtensionStoreConfigured && items.length === 0,
    isFetching: query.isFetching,
    serviceError: (query.error as Error) ?? null,
    isServiceConfigured: isExtensionStoreConfigured,
  };
}

/** `GET /api/extension/tags`, for the store's tag rail. */
export function useStoreTags() {
  useUiTranslation();
  return useQuery({
    queryKey: ["extension-store", "tags"],
    queryFn: ({ signal }) => fetchStoreTags(signal),
    enabled: isExtensionStoreConfigured,
    staleTime: 30 * 60 * 1000,
  });
}

/**
 * One extension's full record. The service bumps `view_count` on every hit, so
 * this never retries and never refetches on focus — a detail page left open
 * should not inflate the number it is displaying.
 */
export function useStoreExtensionDetail(idOrSlug?: string) {
  useUiTranslation();
  const client = useQueryClient();
  const localRevision = useLocalCatalogueRevision();
  const query = useQuery<StoreExtension | null>({
    queryKey: ["extension-store", "detail", idOrSlug],
    queryFn: ({ signal }) => fetchStoreExtension(idOrSlug!, signal),
    enabled: Boolean(idOrSlug) && isExtensionStoreConfigured,
    staleTime: 10 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
    placeholderData: () => client.getQueriesData<{ items: StoreExtension[] }>({ queryKey: ['extension-store', 'catalogue'] })
      .flatMap(([, data]) => data?.items ?? []).find(item => extensionAliases(item).includes((idOrSlug || '').toLowerCase())),
  });

  /** A sideloaded bundle is not in the service at all. */
  const local = useMemo(() => {
    if (!idOrSlug) return undefined;
    const lowered = idOrSlug.trim().toLowerCase();
    // The route carries the slug, the sideload list is keyed by the manifest id,
    // so the alias group is what connects the two.
    const group = readAliasGroups().find((ids) => ids.includes(lowered)) ?? [
      lowered,
    ];
    return localExtensions().find((item) =>
      extensionAliases(item).some((alias) => group.includes(alias))
    );
  }, [idOrSlug, localRevision]);

  return {
    extension: query.data ?? local ?? null,
    /** True while the service is the only place the id could resolve. */
    isLoading: query.isLoading && !local,
    error: local ? null : (query.error as Error) ?? null,
    isFromService: Boolean(query.data),
  };
}

export type InstallState = "idle" | "installing" | "installed" | "not_loaded";

/**
 * Install / uninstall, shared by the store grid and the detail page so both
 * report the same state for the same extension.
 *
 * The runtime load is best-effort by design: the download and the bookkeeping
 * succeed in a browser, and `not_loaded` is the honest outcome there — the
 * bundle is on disk but no sandbox picked it up. That is why the health poll
 * ends in a distinct state rather than in a failure.
 */
export function useExtensionInstaller() {
  const navigate=useNavigate();
  useUiTranslation();
  const queryClient = useQueryClient();
  const [installedIds, setInstalledIds] = useState<string[]>(() =>
    readJson<string[]>(INSTALLED_KEY, [])
  );
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [notLoadedIds, setNotLoadedIds] = useState<string[]>([]);
  /** Bumped after every install/uninstall so the alias groups are re-read. */
  const [aliasEpoch, setAliasEpoch] = useState(0);

  useEffect(() => {
    const sync = () => {
      setInstalledIds(readJson<string[]>(INSTALLED_KEY, []));
      setAliasEpoch((value) => value + 1);
    };
    window.addEventListener("storage", sync);
    window.addEventListener(SIDELOAD_EVENT, sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener(SIDELOAD_EVENT, sync);
    };
  }, []);

  /**
   * Every id this extension is known by, including the ones only the install
   * flow ever saw. Without the persisted group, the service row (uuid + slug)
   * and the installed id (the `.kai` manifest id) never intersect, which is why
   * a freshly installed extension kept reading "Get".
   */
  const aliasGroups = useMemo(() => {
    // Install and storage events invalidate this snapshot, never individual cards.
    void aliasEpoch;
    return readAliasGroups();
  }, [aliasEpoch]);
  const installedSet = useMemo(() => new Set(installedIds.map(id => String(id ?? "").toLowerCase())), [installedIds]);

  const aliasesOf = useCallback(
    (extension: Pick<StoreExtension, "id" | "slug">): string[] => {
      const own = extensionAliases(extension);
      const expanded = new Set(own);
      aliasGroups.forEach((group) => {
        if (group.some((id) => expanded.has(id)))
          group.forEach((id) => expanded.add(id));
      });
      return Array.from(expanded);
    },
    [aliasGroups]
  );

  const isInstalled = useCallback(
    (extension: Pick<StoreExtension, "id" | "slug">) => {
      const aliases = aliasesOf(extension);
      return aliases.some(id => installedSet.has(id));
    },
    [aliasesOf, installedSet]
  );

  const stateFor = useCallback(
    (extension: Pick<StoreExtension, "id" | "slug">): InstallState => {
      const aliases = aliasesOf(extension);
      if (pendingId && aliases.includes(pendingId.toLowerCase()))
        return "installing";
      if (
        notLoadedIds.some((id) =>
          aliases.includes(String(id ?? "").toLowerCase())
        )
      ) {
        return "not_loaded";
      }
      return isInstalled(extension) ? "installed" : "idle";
    },
    [aliasesOf, isInstalled, notLoadedIds, pendingId]
  );

  /**
   * Waits for the sandbox to report the bundle. Resolves false after 5s rather
   * than rejecting: a timeout here means "installed but not loaded", not
   * "install failed".
   *
   * Takes every id the extension answers to, because the registry keys on the
   * `.kai` manifest id — polling for the store's slug matched nothing and every
   * install ended in `not_loaded`.
   */
  const waitForRuntime = useCallback(async (ids: string[]) => {
    const runtime = (window as any).tatakaiRuntime;
    if (!runtime?.health) return false;

    const needles = ids
      .map((id) =>
        String(id ?? "")
          .trim()
          .toLowerCase()
      )
      .filter(Boolean);
    if (needles.length === 0) return false;

    for (let attempt = 0; attempt < 10; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 500));
      try {
        const health = await runtime.health();
        const loaded: string[] = Array.isArray(health?.loadedExtensions)
          ? health.loadedExtensions
          : [];
        if (
          loaded.some((id) =>
            needles.includes(
              String(id ?? "")
                .trim()
                .toLowerCase()
            )
          )
        ) {
          return true;
        }
      } catch {
        /* runtime not up yet */
      }
    }
    return false;
  }, []);

  const install = useMutation({
    mutationFn: async ({
      extension,
      version,
    }: {
      extension: StoreExtension;
      version?: StoreVersion;
    }) => {
      // A catalogue row may be stale or omit server metadata. Resolve the same
      // authoritative detail used by the detail page before choosing a deep link.
      if (!isNative() || extension.capabilities?.includes('extension-server')) {
        const detail = await fetchStoreExtension(extension.id);
        if (!detail) throw new Error('Extension details are unavailable. Please retry.');
        extension = detail;
      }
      const targetId = extension.slug || extension.id;
      if(extension.capabilities?.includes('extension-server')) {
        const url=new URL(extension.sourceUrl||'');
        if(url.protocol!=='https:'||url.username||url.password||url.search||url.hash||url.pathname!=='/')throw Error('Invalid community server address');
        const path='/extensionserver/'+encodeURIComponent(url.origin);
        navigate(path);
        return {targetId,loaded:false,openedInApp:true};
      }

      if (!isNative()) {
        window.location.href = `tatakai://extensions/${encodeURIComponent(extension.id)}?install=1`;
        return {targetId,loaded:false,openedInApp:true};
      }
      setPendingId(targetId);
      const known = aliasesOf(extension);
      setNotLoadedIds((prev) =>
        prev.filter((id) => !known.includes(String(id ?? "").toLowerCase()))
      );

      if (extension.ecosystem && extension.ecosystem !== 'tatakai') {
        if (!['stremio', 'seanime'].includes(extension.ecosystem) || ['external', 'unavailable'].includes(extension.compatibility || '')) {
          throw new Error(uiI18n.t('app.this_extension_requires_its_original_application_1e26c48f'));
        }
        const endpoint = version?.manifestUrl || extension.manifestUrl || extension.latestVersion?.manifestUrl;
        if (!endpoint) throw new Error(uiI18n.t('app.extension_manifest_url_unavailable_8c0cf80d'));
        let remoteManifest = await (await import('@/core/extensions/remote/transport')).fetchExtensionJson(endpoint);
        let configuredEndpoint = endpoint;
        if (extension.ecosystem === 'stremio' && remoteManifest.behaviorHints?.configurationRequired) {
          const configured = await addonConfiguration.start({ manifestUrl: endpoint, expectedAddonId: remoteManifest.id });
          if (!configured) return { targetId, loaded: false, cancelled: true };
          remoteManifest = configured.manifest;
          configuredEndpoint = configured.manifestUrl;
        }
        const remote = await installRemoteExtension(remoteManifest, configuredEndpoint);
        rememberAliases([extension.id, extension.slug, remote.id]);
        const next = [...readJson<string[]>(INSTALLED_KEY, []).filter(id => !known.includes(id.toLowerCase())), remote.id];
        writeJson(INSTALLED_KEY, next); setInstalledIds(next); setAliasEpoch(value => value + 1);
        return { targetId: remote.id, loaded: true };
      }
      const url = resolveInstallUrl(extension, version);
      const buffer = await downloadExtensionKai(url);

      const runtime = (window as any).tatakaiRuntime;
      // The runtime is authoritative about the id: it registers the extension
      // under the manifest's own id, and that is the only id `runtime:health`
      // and `unloadExtension` recognise.
      let canonicalId = targetId;
      let loadedOnMobile = false;
      if (isCapacitor()) {
        // Bootstrap runs asynchronously so the store can be usable one render
        // before `window.tatakaiRuntime` is attached. Do not treat that tiny
        // window as a failed install: the mobile installer owns the same
        // registry and persists the bundle for the next launch.
        const { installMobileKaiExtension } = await import(
          "@/core/extensions/mobile/mobileExtensionInstaller"
        );
        const result = await installMobileKaiExtension(buffer);
        if (!result.success) {
          throw new Error(
            "error" in result ? result.error : "Runtime rejected the bundle"
          );
        }
        canonicalId = result.extensionId;
        loadedOnMobile = true;
      } else if (runtime?.loadKaiExtension) {
        const result = await runtime.loadKaiExtension(buffer, true);
        if (!result?.success)
          throw new Error(result?.error ?? "Runtime rejected the bundle");
        canonicalId = String(result.extensionId ?? "").trim() || targetId;
      }

      // Tie all three ids together before anything reads them back, so the
      // catalogue merge and `isInstalled` can see past whichever one they hold.
      const aliases = rememberAliases([
        extension.id,
        extension.slug,
        canonicalId,
      ]);

      const sideloaded = readJson<ExtensionManifest[]>(
        SIDELOADED_KEY,
        []
      ).filter(
        (item) => !aliases.includes(String(item?.id ?? "").toLowerCase())
      );
      writeJson(SIDELOADED_KEY, [
        storeToManifest({ ...extension, id: canonicalId, slug: canonicalId }),
        ...sideloaded,
      ]);

      const installed = readJson<string[]>(INSTALLED_KEY, []).filter(
        (id) => !aliases.includes(String(id ?? "").toLowerCase())
      );
      const nextInstalled = [...installed, canonicalId];
      writeJson(INSTALLED_KEY, nextInstalled);
      setInstalledIds(nextInstalled);
      setAliasEpoch((value) => value + 1);

      const loaded =
        loadedOnMobile ||
        (await waitForRuntime(aliases.length > 0 ? aliases : [canonicalId]));
      return { targetId: canonicalId, loaded };
    },
    onSuccess: (result) => {
      if ("openedInApp" in result && result.openedInApp) return;
      if ('cancelled' in result && result.cancelled) return;
      const {targetId,loaded}=result;
      if (!loaded)
        setNotLoadedIds((prev) => Array.from(new Set([...prev, targetId])));
      window.dispatchEvent(
        new CustomEvent(SIDELOAD_EVENT, { detail: targetId })
      );
      queryClient.invalidateQueries({ queryKey: ["extensions"] });
      // The catalogue merges on alias groups that only just gained the manifest
      // id, so it has to be rebuilt or the duplicate row stays on screen.
      queryClient.invalidateQueries({ queryKey: ["extension-store"] });
      toast.success(
        loaded
          ? uiI18n.t('app.extension_installed_f2a980fc')
          : uiI18n.t('app.installed_waiting_for_the_runtime_to_load_it_aedf7527')
      );
    },
    onError: (error: unknown) => {
      const message = error instanceof Error ? error.message : uiI18n.t('app.install_failed_50c51c74');
      toast.error(message);
    },
    onSettled: () => setPendingId(null),
  });

  const uninstall = useMutation({
    mutationFn: async (extension: StoreExtension) => {
      const targetId = extension.slug || extension.id;
      setPendingId(targetId);

      // Remove by alias, not by one field: the installed id is the manifest id,
      // which the store row does not carry.
      const aliases = aliasesOf(extension);
      const matches = (value: unknown) =>
        aliases.includes(String(value ?? "").toLowerCase());

      const installed = readJson<string[]>(INSTALLED_KEY, []).filter(
        (id) => !matches(id)
      );
      writeJson(INSTALLED_KEY, installed);
      setInstalledIds(installed);

      const sideloaded = readJson<ExtensionManifest[]>(
        SIDELOADED_KEY,
        []
      ).filter((item) => !matches(item?.id));
      writeJson(SIDELOADED_KEY, sideloaded);

      setNotLoadedIds((prev) => prev.filter((id) => !matches(id)));

      // Unload every id the runtime might have registered it under, then drop
      // the grouping so a reinstall re-derives it from the runtime.
      const remoteRows = await listRemoteExtensions();
      await Promise.all(remoteRows.filter(row => matches(row.id)).map(row => removeRemoteExtension(row.id)));
      const unload = (window as any).tatakaiRuntime?.unloadExtension;
      if (isCapacitor()) {
        const { uninstallMobileExtension } = await import(
          "@/core/extensions/mobile/mobileExtensionInstaller"
        );
        await Promise.all(aliases.map((id) => uninstallMobileExtension(id)));
      } else if (unload) {
        await Promise.all(
          aliases.map((id) =>
            Promise.resolve(unload(id)).catch(() => undefined)
          )
        );
      }
      forgetAliases(aliases);
      setAliasEpoch((value) => value + 1);
      return targetId;
    },
    onSuccess: () => {
      window.dispatchEvent(new CustomEvent(SIDELOAD_EVENT));
      queryClient.invalidateQueries({ queryKey: ["extensions"] });
      queryClient.invalidateQueries({ queryKey: ["extension-store"] });
      toast.success(uiI18n.t('app.extension_removed_537fd833'));
    },
    onError: (error: unknown) => {
      const message =
        error instanceof Error
          ? error.message
          : uiI18n.t('app.could_not_remove_the_extension_43bb962a');
      toast.error(message);
    },
    onSettled: () => setPendingId(null),
  });

  const toggle = useCallback(
    (extension: StoreExtension, version?: StoreVersion) => {
      if(extension.capabilities?.includes('extension-server')){install.mutate({extension});return;}
      if (['external', 'unavailable'].includes(extension.compatibility || '') || (extension.ecosystem && !['tatakai','stremio','seanime'].includes(extension.ecosystem))) {
        window.open(extension.latestVersion?.downloadUrl || extension.manifestUrl || extension.githubRepoUrl, '_blank', 'noopener,noreferrer'); return;
      }
      if (isInstalled(extension)) uninstall.mutate(extension);
      else install.mutate({ extension, version });
    },
    [install, isInstalled, uninstall]
  );

  return { installedIds, isInstalled, stateFor, install, uninstall, toggle };
}

// ── Update detection ───────────────────────────────────────────────────────────

const DISMISSED_UPDATES_KEY = "tatakai_dismissed_ext_updates";

/**
 * Semver-ish comparison that sorts `1.10.0` above `1.2.0` (a plain string
 * compare does not). Numeric segments compare numerically, anything else
 * lexically; a leading `v` and `-pre`/`.pre` suffixes are tolerated. Returns
 * >0 when `a` is newer than `b`.
 */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) =>
    String(v).trim().replace(/^v/i, "").split(/[.+-]/);
  const pa = parts(a);
  const pb = parts(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i += 1) {
    const sa = pa[i] ?? "0";
    const sb = pb[i] ?? "0";
    const na = Number(sa);
    const nb = Number(sb);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) {
      if (na !== nb) return na > nb ? 1 : -1;
    } else if (sa !== sb) {
      return sa > sb ? 1 : -1;
    }
  }
  return 0;
}

export interface ExtensionUpdate {
  /** The published catalogue row carrying the latest version + changelog. */
  extension: StoreExtension;
  installedVersion: string;
  latestVersion: string;
  /** The latest build, when the service sent one — used for the changelog. */
  latestStoreVersion?: StoreVersion;
}

/**
 * Which installed extensions have a newer version published.
 *
 * Installed versions come from wherever this shell records them: the
 * `localStorage` sideload list on desktop/web (and Hub installs on mobile), plus
 * the Dexie bundle cache on mobile (which also holds auto-refreshed curated
 * extensions). The latest version is the service catalogue's, matched to the
 * installed id through the same alias groups the catalogue merge uses — so a Hub
 * install, whose `.kai` manifest id differs from the service uuid/slug, still
 * lines up with its published row.
 *
 * Dismissals are remembered per id+version: once the user defers `1.3.0` it stays
 * quiet until an even newer build appears.
 */
export function useExtensionUpdates() {
  useUiTranslation();
  const [dismissed, setDismissed] = useState<Record<string, string>>(() =>
    readJson<Record<string, string>>(DISMISSED_UPDATES_KEY, {})
  );

  const installedQuery = useQuery({
    queryKey: ["extension-store", "installed-versions"],
    queryFn: async (): Promise<Record<string, string>> => {
      const map: Record<string, string> = {};
      for (const manifest of readJson<ExtensionManifest[]>(
        SIDELOADED_KEY,
        []
      )) {
        const id = String(manifest?.id ?? "")
          .trim()
          .toLowerCase();
        if (id && manifest?.version) map[id] = String(manifest.version);
      }
      if (isCapacitor()) {
        try {
          const { db } = await import("@/core/db/tatakai-db");
          const rows = await db.mobileExtensionBundles.toArray();
          for (const row of rows) {
            const id = String(row?.id ?? "")
              .trim()
              .toLowerCase();
            if (id && row?.version) map[id] = String(row.version);
          }
        } catch {
          /* durable cache unreadable — fall back to the sideload list */
        }
      }
      return map;
    },
    staleTime: 60 * 1000,
  });

  const catalogueQuery = useQuery({
    queryKey: ["extension-store", "updates-catalogue"],
    queryFn: ({ signal }) =>
      fetchStoreExtensions({ type: "all", limit: 200 }, signal),
    enabled: isExtensionStoreConfigured,
    staleTime: 5 * 60 * 1000,
    retry: 1,
  });

  const updates = useMemo<ExtensionUpdate[]>(() => {
    const installed = installedQuery.data ?? {};
    const items = catalogueQuery.data?.items ?? [];
    if (Object.keys(installed).length === 0 || items.length === 0) return [];

    const groups = readAliasGroups();
    const out: ExtensionUpdate[] = [];
    const matched = new Set<string>();

    for (const extension of items) {
      const aliases = new Set(extensionAliases(extension));
      groups.forEach((group) => {
        if (group.some((id) => aliases.has(id)))
          group.forEach((id) => aliases.add(id));
      });

      let installedId: string | undefined;
      for (const id of Object.keys(installed)) {
        if (aliases.has(id)) {
          installedId = id;
          break;
        }
      }
      if (!installedId || matched.has(installedId)) continue;

      const installedVersion = installed[installedId];
      const latestVersion =
        extension.latestVersion?.version || extension.version;
      if (!installedVersion || !latestVersion) continue;
      if (compareVersions(latestVersion, installedVersion) <= 0) continue;

      matched.add(installedId);
      out.push({
        extension,
        installedVersion,
        latestVersion,
        latestStoreVersion: extension.latestVersion,
      });
    }
    return out;
  }, [installedQuery.data, catalogueQuery.data]);

  /** Updates the user has not already deferred at this exact version. */
  const pendingUpdates = useMemo(
    () =>
      updates.filter((update) => {
        const key = String(
          update.extension.slug || update.extension.id
        ).toLowerCase();
        return dismissed[key] !== update.latestVersion;
      }),
    [updates, dismissed]
  );

  const dismiss = useCallback((targets: ExtensionUpdate[]) => {
    setDismissed((prev) => {
      const next = { ...prev };
      for (const update of targets) {
        const key = String(
          update.extension.slug || update.extension.id
        ).toLowerCase();
        next[key] = update.latestVersion;
      }
      writeJson(DISMISSED_UPDATES_KEY, next);
      return next;
    });
  }, []);

  return {
    updates,
    pendingUpdates,
    dismiss,
    isLoading: catalogueQuery.isLoading || installedQuery.isLoading,
  };
}

// ── Remote (Stremio / Seanime) update detection ──────────────────────────────

const DISMISSED_REMOTE_UPDATES_KEY = "tatakai_dismissed_remote_ext_updates";

/** Bound a single manifest re-fetch: a hung host must not stall app launch. */
const REMOTE_MANIFEST_TIMEOUT_MS = 15_000;

export interface RemoteExtensionUpdate {
  /** The installed Dexie row (id, ecosystem, preferences preserved on update). */
  row: import("@/core/extensions/remote/installed").RemoteExtension;
  installedVersion: string;
  latestVersion: string;
  /** The freshly fetched manifest — passed straight back into the installer. */
  latestManifest: Record<string, unknown>;
}

/**
 * Which installed remote extensions (Stremio add-ons, Seanime providers —
 * Dexie `TatakaiRemoteExtensions`, both desktop and mobile) have a newer
 * `version` at their `manifestUrl`.
 *
 * Runs once on mount (the sheet mounts at the app root, so this is the
 * app-load check), never retries — a failed re-fetch means offline or a dead
 * host, and the correct behaviour is silence, not a nag. Failures resolve to
 * "no update" per row.
 */
export function useRemoteExtensionUpdates() {
  useUiTranslation();
  const queryClient = useQueryClient();

  const [dismissed, setDismissed] = useState<Record<string, string>>(() =>
    readJson<Record<string, string>>(DISMISSED_REMOTE_UPDATES_KEY, {})
  );

  const checkQuery = useQuery({
    queryKey: ["extension-store", "remote-updates"],
    queryFn: async (): Promise<RemoteExtensionUpdate[]> => {
      const { listRemoteExtensions } = await import(
        "@/core/extensions/remote/installed"
      );
      const { fetchExtensionJson } = await import(
        "@/core/extensions/remote/transport"
      );
      const rows = await listRemoteExtensions();
      const settled = await Promise.allSettled(
        rows.map(async (row): Promise<RemoteExtensionUpdate | null> => {
          if (!row?.manifestUrl) return null;
          const fresh = (await Promise.race([
            fetchExtensionJson(row.manifestUrl),
            new Promise<never>((_, reject) =>
              window.setTimeout(
                () => reject(new Error(uiI18n.t('app.manifest_check_timed_out_4d34554b'))),
                REMOTE_MANIFEST_TIMEOUT_MS
              )
            ),
          ])) as Record<string, unknown>;
          const installedVersion = String(
            (row.manifest as Record<string, unknown>)?.version ?? ""
          );
          const latestVersion = String(fresh?.version ?? "");
          if (!installedVersion || !latestVersion) return null;
          if (compareVersions(latestVersion, installedVersion) <= 0)
            return null;
          return { row, installedVersion, latestVersion, latestManifest: fresh };
        })
      );
      const out: RemoteExtensionUpdate[] = [];
      for (const s of settled) {
        if (s.status === "fulfilled" && s.value) out.push(s.value);
      }
      return out;
    },
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
    retry: false,
    refetchOnWindowFocus: false,
  });

  const pendingRemote = useMemo(
    () =>
      (checkQuery.data ?? []).filter((update) => {
        const key = `${update.row.id}::${update.latestVersion}`.toLowerCase();
        return dismissed[key] !== update.latestVersion;
      }),
    [checkQuery.data, dismissed]
  );

  const dismissRemote = useCallback((targets: RemoteExtensionUpdate[]) => {
    setDismissed((prev) => {
      const next = { ...prev };
      for (const update of targets) {
        const key = `${update.row.id}::${update.latestVersion}`.toLowerCase();
        next[key] = update.latestVersion;
      }
      writeJson(DISMISSED_REMOTE_UPDATES_KEY, next);
      return next;
    });
  }, []);

  /** Re-install from the fresh manifest, preserving id/preferences/matches. */
  const applyRemoteUpdate = useCallback(
    async (update: RemoteExtensionUpdate) => {
      const { installRemoteExtension } = await import(
        "@/core/extensions/remote/installed"
      );
      await installRemoteExtension(
        update.latestManifest,
        update.row.manifestUrl,
        update.row.id
      );
      await queryClient.invalidateQueries({
        queryKey: ["extension-store", "remote-updates"],
      });
    },
    [queryClient]
  );

  return {
    pendingRemote,
    dismissRemote,
    applyRemoteUpdate,
    isLoading: checkQuery.isLoading,
  };
}
