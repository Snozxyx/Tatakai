import type { Tables } from "@/integrations/supabase/types";
import type { WrappedCatalogTitle, WrappedMediaKind } from "./wrappedData";

export interface WrappedCatalogReference {
  kind: WrappedMediaKind;
  id: string;
  anilist_id?: number | null;
  mal_id?: number | null;
}
type CatalogRow = Pick<
  Tables<"content_items">,
  "tatakai_id" | "anilist_id" | "mal_id" | "format" | "genres" | "tags" | "studios"
>;
const formats: Record<WrappedMediaKind, string[]> = {
  anime: ["TV", "TV_SHORT", "MOVIE", "SPECIAL", "OVA", "ONA", "MUSIC"],
  manga: ["MANGA", "ONE_SHOT", "MANHWA", "MANHUA", "COMIC"],
  novels: ["NOVEL", "LIGHT_NOVEL"],
};
const uuid = /^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/i;
const numberId = (value: string | number | null | undefined) => {
  const number = Number(value);
  return /^\d{1,10}$/.test(String(value)) && Number.isSafeInteger(number) && number > 0 && number <= 2147483647
    ? number : null;
};
export function wrappedReferenceIds(ref: WrappedCatalogReference) {
  const raw = ref.id.replace(/^(?:catalog|tatakai):/i, "");
  return {
    tatakai: uuid.test(raw) ? raw.toLowerCase() : null,
    anilist: numberId(ref.anilist_id) || (
      /^(?:anilist:)?\d+$/i.test(ref.id)
        ? numberId(ref.id.replace(/^anilist:/i, "")) : null
    ),
    mal: numberId(ref.mal_id) || (/^mal:\d+$/i.test(ref.id) ? numberId(ref.id.slice(4)) : null),
  };
}
/** Prefer a canonical/tracker identity; never guess a match from title text. */
export function matchWrappedCatalog<T extends Pick<CatalogRow, "tatakai_id" | "anilist_id" | "mal_id" | "format">>(
  ref: WrappedCatalogReference,
  rows: T[],
  mappings: { external_id: string; tatakai_id: string }[] = []
): T | undefined {
  const ids = wrappedReferenceIds(ref);
  const eligible = rows.filter((row) => formats[ref.kind].includes(row.format || ""));
  const direct = eligible.filter((row) =>
    (ids.tatakai && row.tatakai_id.toLowerCase() === ids.tatakai) ||
    (ids.anilist && row.anilist_id === ids.anilist) ||
    (ids.mal && row.mal_id === ids.mal)
  );
  if (direct.length === 1) return direct[0];
  if (direct.length > 1) return undefined;
  const mapped = new Set(mappings.filter((m) => m.external_id === ref.id).map((m) => m.tatakai_id));
  const candidates = eligible.filter((row) => mapped.has(row.tatakai_id));
  return candidates.length === 1 ? candidates[0] : undefined;
}
const studioNames = (value: unknown): string[] => Array.isArray(value)
  ? value.flatMap((entry) => typeof entry === "string" ? [entry]
      : entry && typeof entry === "object" && "name" in entry && typeof entry.name === "string"
        ? [entry.name] : []) : [];

interface MirrorMedia {
  id: number;
  idMal?: number | null;
  format?: string | null;
  genres?: string[];
  tags?: { name: string; isMediaSpoiler?: boolean; isGeneralSpoiler?: boolean }[];
  studios?: { nodes?: { name: string }[] };
}
const mirrorFields = `id idMal format genres
  tags { name isMediaSpoiler isGeneralSpoiler }`;
const mirrorCache = new Map<string, { title: WrappedCatalogTitle; expires: number }>();

/** Also settles when an underlying client ignores abort, so loading is bounded. */
export async function withCatalogDeadline<T>(
  operation: (signal: AbortSignal) => Promise<T>,
  parent: AbortSignal,
  milliseconds: number
): Promise<T> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  let cancel: () => void;
  const deadline = new Promise<never>((_resolve, reject) => {
    cancel = () => { controller.abort(parent.reason); reject(parent.reason || new DOMException("Aborted", "AbortError")); };
    if (parent.aborted) { cancel(); return; }
    parent.addEventListener("abort", cancel, { once: true });
    timer = setTimeout(() => {
      const error = new Error("Catalog lookup timed out. Please try again.");
      error.name = "TimeoutError";
      controller.abort(error);
      reject(error);
    }, milliseconds);
  });
  try {
    return await Promise.race([deadline, Promise.resolve().then(() => {
      if (controller.signal.aborted) throw controller.signal.reason;
      return operation(controller.signal);
    })]);
  } finally {
    clearTimeout(timer);
    parent.removeEventListener("abort", cancel);
  }
}

async function catalogBatches<T>(jobs: (() => Promise<T[]>)[], onResult: (rows: T[]) => void): Promise<unknown[]> {
  let next = 0;
  const errors: unknown[] = [];
  await Promise.all(Array.from({ length: Math.min(3, jobs.length) }, async () => {
    while (next < jobs.length) {
      const index = next++;
      try { onResult(await jobs[index]()); }
      catch (error) { errors.push(error); }
    }
  }));
  return errors;
}

/** The profile analytics uses this mirror-backed API, not just content_items.
 * Keep the transport injectable so empty-catalog regressions exercise real fetching. */
export async function enrichWrappedCatalog(
  refs: WrappedCatalogReference[],
  stored: WrappedCatalogTitle[],
  endpoint: string,
  signal: AbortSignal,
  fetcher: typeof fetch = fetch,
  onProgress?: (titles: WrappedCatalogTitle[]) => void
): Promise<WrappedCatalogTitle[]> {
  const output = [...stored];
  for (const ref of refs) {
    const id = wrappedReferenceIds(ref).anilist;
    const cached = id && fetcher === fetch ? mirrorCache.get(`${endpoint}:${ref.kind}:${id}`) : undefined;
    if (cached && cached.expires > Date.now() && !output.some((row) => row.kind === ref.kind && row.anilist_id === id)) output.push(cached.title);
  }
  const errors: unknown[] = [];
  async function request(query: string, variables: Record<string, unknown>) {
    if (signal.aborted) throw signal.reason;
    return withCatalogDeadline(async (requestSignal) => {
    const response = await fetcher(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      signal: requestSignal,
      body: JSON.stringify({ query, variables }),
    });
    if (!response.ok) throw new Error("Wrapped catalog metadata is temporarily unavailable.");
    const reply = await response.json();
    if (reply.errors?.length || !reply.data) throw new Error("Wrapped catalog metadata couldn’t load.");
    return reply.data;
    }, signal, 10000);
  }
  for (const kind of ["anime", "manga", "novels"] as const) {
    const references = refs.filter((ref) => ref.kind === kind && !matchWrappedCatalog(ref, output));
    const existing = stored.filter((row) => row.kind === kind);
    const ids = references.map(wrappedReferenceIds);
    // Include mapped extension titles so sparse local metadata can be enriched too.
    const anilist = [...new Set([
      ...ids.flatMap((id) => id.anilist ? [id.anilist] : []),
      ...existing.flatMap((row) => row.anilist_id ? [row.anilist_id] : []),
    ])];
    const mal = [...new Set([
      ...ids.flatMap((id) => !id.anilist && id.mal ? [id.mal] : []),
      ...existing.flatMap((row) => !row.anilist_id && row.mal_id ? [row.mal_id] : []),
    ])];
    const type = kind === "anime" ? "ANIME" : "MANGA";
    const jobs: (() => Promise<MirrorMedia[]>)[] = [];
    for (let i = 0; i < anilist.length; i += 20) {
      const chunk = anilist.slice(i, i + 20);
      jobs.push(async () => {
      const data = await request(`query WrappedGenres($ids: [Int]) {
        Page(page: 1, perPage: 20) { media(id_in: $ids, type: ${type}) { ${mirrorFields} } }
      }`, { ids: chunk });
      if (!Array.isArray(data.Page?.media)) throw new Error("Wrapped catalog returned an invalid page.");
      return data.Page.media.filter(Boolean);
      });
    }
    // The local mirror supports exact MAL lookups, but not idMal_in on Page.media.
    for (let i = 0; i < mal.length; i += 10) {
      const chunk = mal.slice(i, i + 10);
      jobs.push(async () => {
      const data = await request(`query WrappedGenresByMal(${chunk.map((_, j) => `$mal${j}: Int!`).join(",")}) {
        ${chunk.map((_, j) => `m${j}: Media(idMal: $mal${j}, type: ${type}${kind === "novels" ? ", format: NOVEL" : ""}) { ${mirrorFields} }`).join("\n")}
      }`, Object.fromEntries(chunk.map((id, j) => [`mal${j}`, id])));
      return Object.values(data).filter((m): m is MirrorMedia => !!m && typeof m === "object" && "id" in m);
      });
    }
    const batchErrors = await catalogBatches(jobs, (media) => {
    for (const row of media) {
      if (!formats[kind].includes(row.format || "")) continue;
      // Ignore unsolicited rows from a malformed response.
      if (!anilist.includes(row.id) && !mal.includes(row.idMal || 0)) continue;
      const index = output.findIndex((old) => old.kind === kind && (
        old.anilist_id === row.id || (!!row.idMal && old.mal_id === row.idMal)
      ));
      const old = index >= 0 ? output[index] : undefined;
      const title: WrappedCatalogTitle = {
        kind,
        tatakai_id: old?.tatakai_id || `anilist:${row.id}`,
        anilist_id: row.id,
        mal_id: row.idMal || old?.mal_id || null,
        format: row.format || null,
        genres: row.genres?.length ? row.genres : old?.genres || [],
        tags: Array.isArray(row.tags) && row.tags.length
          ? row.tags.filter((tag) => tag && !tag.isMediaSpoiler && !tag.isGeneralSpoiler)
          : old?.tags || [],
        studios: row.studios?.nodes?.length ? row.studios.nodes.map((s) => s.name) : old?.studios || [],
      };
      if (index >= 0) output[index] = title;
      else output.push(title);
      if (fetcher === fetch) mirrorCache.set(`${endpoint}:${kind}:${row.id}`, { title, expires: Date.now() + 3600000 });
      if (mirrorCache.size > 2000) mirrorCache.delete(mirrorCache.keys().next().value!);
    }
    onProgress?.([...output]);
    });
    errors.push(...batchErrors);
  }
  const storedKeys = new Set(stored.map((row) => `${row.kind}:${row.tatakai_id}`));
  const matched = output.filter((row) => storedKeys.has(`${row.kind}:${row.tatakai_id}`) || refs.some((ref) =>
    ref.kind === row.kind && matchWrappedCatalog(ref, output) === row
  ));
  onProgress?.(matched);
  if (errors.length) throw errors[0];
  return matched;
}

/** Only used for references the mirror could not resolve. */
async function readStoredWrappedCatalog(
  refs: WrappedCatalogReference[], signal: AbortSignal
): Promise<WrappedCatalogTitle[]> {
  const { supabase } = await import("@/integrations/supabase/client");
  const result: WrappedCatalogTitle[] = [];
  let storedReadFailed = false;
  const columns = "tatakai_id,anilist_id,mal_id,format,genres,tags,studios" as const;
  for (const kind of ["anime", "manga", "novels"] as const) {
    const references = refs.filter((ref) => ref.kind === kind);
    if (!references.length) continue;
    try {
    const identities = references.map(wrappedReferenceIds);
    const catalog = new Map<string, CatalogRow>();
    async function read(column: "tatakai_id" | "anilist_id" | "mal_id", values: (string | number)[]) {
      const unique = [...new Set(values)];
      for (let i = 0; i < unique.length; i += 50) {
        for (let offset = 0; ; offset += 500) {
          const { data, error } = await supabase.from("content_items")
            .select(columns).in(column, unique.slice(i, i + 50))
            .in("format", formats[kind]).eq("is_hidden", false)
            .order("tatakai_id").range(offset, offset + 499).abortSignal(signal);
          if (error) throw error;
          for (const row of data || []) catalog.set(row.tatakai_id, row);
          if (!data || data.length < 500) break;
        }
      }
    }
    await read("tatakai_id", identities.flatMap((id) => id.tatakai ? [id.tatakai] : []));
    await read("anilist_id", identities.flatMap((id) => id.anilist ? [id.anilist] : []));
    await read("mal_id", identities.flatMap((id) => id.mal ? [id.mal] : []));
    const unresolved = references.filter((ref) => !matchWrappedCatalog(ref, [...catalog.values()]));
    const external = [...new Set(unresolved.map((ref) => ref.id))];
    const mappings: { external_id: string; tatakai_id: string }[] = [];
    for (let i = 0; i < external.length; i += 50) {
      for (let offset = 0; ; offset += 500) {
        const { data, error } = await supabase.from("content_provider_mappings")
          .select("external_id,tatakai_id,id").in("external_id", external.slice(i, i + 50))
          .gte("confidence_score", 0.9).order("id").range(offset, offset + 499).abortSignal(signal);
        if (error) throw error;
        mappings.push(...(data || []));
        if (!data || data.length < 500) break;
      }
    }
    await read("tatakai_id", mappings.map((m) => m.tatakai_id).filter((id) => !catalog.has(id)));
    const matched = new Map<string, CatalogRow>();
    for (const ref of references) {
      const row = matchWrappedCatalog(ref, [...catalog.values()], mappings);
      if (row) matched.set(row.tatakai_id, row);
    }
    for (const row of matched.values()) result.push({ ...row, kind, studios: studioNames(row.studios) });
    } catch (error) {
      if (signal.aborted) throw error;
      storedReadFailed = true;
    }
  }
  if (storedReadFailed) throw new Error("Some extension catalog mappings couldn’t load.");
  return result;
}

export interface WrappedCatalogResult {
  titles: WrappedCatalogTitle[];
  incomplete: boolean;
}

/** Mirror first: a slow optional database pass must not gate known tracker IDs. */
export async function resolveWrappedCatalog(
  refs: WrappedCatalogReference[], signal: AbortSignal,
  sources: {
    endpoint: string;
    readStored: (refs: WrappedCatalogReference[], signal: AbortSignal) => Promise<WrappedCatalogTitle[]>;
    fetcher?: typeof fetch;
    mirrorTimeoutMs?: number;
    storedTimeoutMs?: number;
  }
): Promise<WrappedCatalogResult> {
  let titles: WrappedCatalogTitle[] = [];
  let mirrorError: unknown;
  let storedError: unknown;
  try {
    titles = await withCatalogDeadline((bounded) => enrichWrappedCatalog(
      refs, [], sources.endpoint, bounded, sources.fetcher,
      (available) => { titles = available; }
    ), signal, sources.mirrorTimeoutMs ?? 18000);
  } catch (error) {
    if (signal.aborted) throw error;
    mirrorError = error;
  }
  const missing = refs.filter((ref) => !matchWrappedCatalog(ref, titles));
  if (missing.length) {
    try {
      const stored = await withCatalogDeadline((bounded) => sources.readStored(missing, bounded),
        signal, sources.storedTimeoutMs ?? 4000);
      for (const row of stored) {
        const duplicate = titles.some((old) => old.kind === row.kind && (
          old.tatakai_id === row.tatakai_id || (!!row.anilist_id && old.anilist_id === row.anilist_id) ||
          (!!row.mal_id && old.mal_id === row.mal_id)
        ));
        if (!duplicate) titles.push(row);
      }
    } catch (error) {
      if (signal.aborted) throw error;
      storedError = error;
    }
  }
  if (!titles.length && (mirrorError || storedError)) throw (mirrorError || storedError);
  return { titles, incomplete: !!storedError || (!!mirrorError && refs.some((ref) => !matchWrappedCatalog(ref, titles))) };
}

export async function fetchWrappedCatalog(
  refs: WrappedCatalogReference[], signal: AbortSignal
): Promise<WrappedCatalogResult> {
  const { ANILIST_GRAPHQL_ENDPOINT } = await import("@/lib/api/backendOrigin");
  return resolveWrappedCatalog(refs, signal, {
    endpoint: ANILIST_GRAPHQL_ENDPOINT, readStored: readStoredWrappedCatalog,
  });
}
