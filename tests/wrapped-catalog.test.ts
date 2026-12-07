import { expect, test } from "bun:test";
import { enrichWrappedCatalog, matchWrappedCatalog, wrappedReferenceIds, resolveWrappedCatalog, withCatalogDeadline } from "../src/components/wrapped/wrappedCatalog";
import { buildWrappedData } from "../src/components/wrapped/wrappedData";

const anime = { tatakai_id: "a", anilist_id: 7, mal_id: 9, format: "TV", genres: ["Fantasy"], tags: [], studios: [] };
const manga = { ...anime, tatakai_id: "m", format: "MANGA" };
const novel = { ...anime, tatakai_id: "n", format: "NOVEL" };

test("catalog resolution separates anime, manga and novels even when tracker ids collide", () => {
  const rows = [anime, manga, novel];
  expect(matchWrappedCatalog({ kind: "anime", id: "anilist:7" }, rows)?.tatakai_id).toBe("a");
  expect(matchWrappedCatalog({ kind: "manga", id: "mal:9" }, rows)?.tatakai_id).toBe("m");
  expect(matchWrappedCatalog({ kind: "novels", id: "source:book", anilist_id: 7 }, rows)?.tatakai_id).toBe("n");
});

test("catalog ids normalize supported namespaces without treating arbitrary provider ids as tracker ids", () => {
  expect(wrappedReferenceIds({ kind: "anime", id: "catalog:ABCDEFAB-1234-1234-1234-ABCDEFABCDEF" }).tatakai)
    .toBe("abcdefab-1234-1234-1234-abcdefabcdef");
  expect(wrappedReferenceIds({ kind: "manga", id: "extension:7" }).anilist).toBeNull();
  expect(wrappedReferenceIds({ kind: "manga", id: "9999999999", mal_id: -4 }).anilist).toBeNull();
  expect(wrappedReferenceIds({ kind: "manga", id: "source:7", mal_id: -4 }).mal).toBeNull();
  expect(wrappedReferenceIds({ kind: "manga", id: "mal:9" })).toEqual({ tatakai: null, anilist: null, mal: 9 });
});

test("extension matches require an unambiguous provider mapping in the correct medium", () => {
  const ref = { kind: "manga" as const, id: "source:book" };
  const mapping = [{ external_id: ref.id, tatakai_id: "m" }];
  expect(matchWrappedCatalog(ref, [anime, manga, novel], mapping)?.tatakai_id).toBe("m");
  expect(matchWrappedCatalog(ref, [anime], mapping)).toBeUndefined();
  expect(matchWrappedCatalog(ref, [manga, { ...manga, tatakai_id: "other" }], [...mapping, { external_id: ref.id, tatakai_id: "other" }]))
    .toBeUndefined();
});

test("conflicting direct tracker matches are not guessed", () => {
  expect(matchWrappedCatalog({ kind: "anime", id: "7", mal_id: 99 }, [anime, { ...anime, tatakai_id: "other", anilist_id: 8, mal_id: 99 }]))
    .toBeUndefined();
});

test("an empty content_items catalog is enriched from the working mirror for all three media", async () => {
  const requests: { query: string; variables: { ids?: number[] } }[] = [];
  const signal = new AbortController().signal;
  const fetcher = (async (_url: string, init: RequestInit) => {
    expect(init.signal?.aborted).toBe(false);
    const body = JSON.parse(String(init.body));
    requests.push(body);
    const format = body.variables.ids[0] === 1 ? "TV" : body.variables.ids[0] === 2 ? "MANGA" : "NOVEL";
    return Response.json({ data: { Page: { media: [{ id: body.variables.ids[0], format,
      genres: ["Fantasy", "Adventure"], tags: [{ name: "Magic" }, { name: "Secret ending", isMediaSpoiler: true }],
      studios: { nodes: [{ name: "Studio A" }] } }] } } });
  }) as typeof fetch;
  const catalog = await enrichWrappedCatalog([
    { kind: "anime", id: "anilist:1" }, { kind: "manga", id: "2" }, { kind: "novels", id: "3" },
  ], [], "https://example.test/api/v3/anilist/graphql", signal, fetcher);
  expect(requests).toHaveLength(3);
  expect(requests[0].query).toContain("type: ANIME");
  expect(requests[1].query).toContain("type: MANGA");
  const data = buildWrappedData([], "Reader", { catalog });
  for (const key of ["anime", "manga", "novels"] as const) {
    expect(data.taxonomy[key].genreCount).toBe(2);
    expect(data.taxonomy[key].tagCount).toBe(1);
    expect(data.taxonomy[key].titlesMatched).toBe(1);
  }
});

test("mirror enrichment retains canonical identity without counting the title twice", async () => {
  const stored = [{ ...anime, kind: "anime" as const, genres: [], tags: [] }];
  const fetcher = (async () => Response.json({ data: { Page: { media: [
    { id: 7, idMal: 9, format: "TV", genres: ["Action"], tags: [{ name: "Space" }] },
    { id: 99, format: "TV", genres: ["Unsolicited"], tags: [] },
  ] } } })) as typeof fetch;
  const result = await enrichWrappedCatalog([{ kind: "anime", id: "7" }], stored, "https://example.test", new AbortController().signal, fetcher);
  expect(result).toHaveLength(1);
  expect(result[0].tatakai_id).toBe("a");
  expect(result[0].genres).toEqual(["Action"]);
});

test("mirror lookup batches ids and supports MAL-only references", async () => {
  const requests: any[] = [];
  const fetcher = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)); requests.push(body);
    if (body.variables.mal0) return Response.json({ data: { m0: { id: 800, idMal: 700, format: "NOVEL", genres: ["Fantasy"], tags: [] } } });
    return Response.json({ data: { Page: { media: body.variables.ids.map((id: number) => ({ id, format: "TV", genres: ["Action"], tags: [] })) } } });
  }) as typeof fetch;
  const result = await enrichWrappedCatalog([
    ...Array.from({ length: 51 }, (_, i) => ({ kind: "anime" as const, id: String(i + 1) })),
    { kind: "novels", id: "mal:700" },
  ], [], "https://example.test", new AbortController().signal, fetcher);
  expect(requests.filter((r) => r.variables.ids).every((r) => r.variables.ids.length <= 20)).toBe(true);
  expect(requests.find((r) => r.variables.mal0).query).toContain("Media(idMal: $mal0, type: MANGA, format: NOVEL)");
  expect(result).toHaveLength(52);
});

test("HTTP and GraphQL failures do not masquerade as a successful zero-genre result", async () => {
  const refs = [{ kind: "anime" as const, id: "7" }];
  for (const reply of [new Response("Unavailable", { status: 503 }), Response.json({ errors: [{ message: "Offline" }] })]) {
    await expect(enrichWrappedCatalog(refs, [], "https://example.test", new AbortController().signal,
      (async () => reply) as typeof fetch)).rejects.toThrow();
  }
});

test("resolved tracker metadata skips the database entirely", async () => {
  let databaseCalls = 0;
  const result = await resolveWrappedCatalog([{ kind: "anime", id: "7" }], new AbortController().signal, {
    endpoint: "https://example.test",
    readStored: async () => { databaseCalls++; return []; },
    fetcher: (async () => Response.json({ data: { Page: { media: [{ id: 7, format: "TV", genres: ["Action"] }] } } })) as typeof fetch,
  });
  expect(databaseCalls).toBe(0);
  expect(result.titles[0].genres).toEqual(["Action"]);
  expect(result.incomplete).toBe(false);
});

test("a stalled optional database lookup preserves available mirror results", async () => {
  let databaseSignal: AbortSignal;
  const result = await resolveWrappedCatalog([{ kind: "anime", id: "7" }, { kind: "anime", id: "source:missing" }], new AbortController().signal, {
    endpoint: "https://example.test", storedTimeoutMs: 15,
    readStored: async (_refs, signal) => { databaseSignal = signal; return new Promise(() => {}); },
    fetcher: (async () => Response.json({ data: { Page: { media: [{ id: 7, format: "TV", genres: ["Action"] }] } } })) as typeof fetch,
  });
  expect(result.titles).toHaveLength(1);
  expect(result.incomplete).toBe(true);
  expect(databaseSignal!.aborted).toBe(true);
});

test("a fetch that ignores abort still settles with a timeout instead of loading forever", async () => {
  let mirrorSignal: AbortSignal;
  await expect(resolveWrappedCatalog([{ kind: "anime", id: "7" }], new AbortController().signal, {
    endpoint: "https://example.test", mirrorTimeoutMs: 15,
    readStored: async () => [],
    fetcher: (async (_url: string, init: RequestInit) => {
      mirrorSignal = init.signal as AbortSignal; return new Promise(() => {});
    }) as typeof fetch,
  })).rejects.toThrow("timed out");
  expect(mirrorSignal!.aborted).toBe(true);
});

test("caller cancellation settles promptly even when the database client ignores abort", async () => {
  const controller = new AbortController();
  const pending = withCatalogDeadline(async () => new Promise(() => {}), controller.signal, 10000);
  controller.abort(new Error("Navigation cancelled"));
  await expect(pending).rejects.toThrow("Navigation cancelled");
});

test("large libraries request bounded parallel batches rather than serial database and mirror passes", async () => {
  let active = 0, peak = 0;
  const fetcher = (async (_url: string, init: RequestInit) => {
    active++; peak = Math.max(peak, active);
    const { variables } = JSON.parse(String(init.body));
    await new Promise(resolve => setTimeout(resolve, 5));
    active--;
    return Response.json({ data: { Page: { media: variables.ids.map((id: number) => ({ id, format: "TV", genres: ["Action"] })) } } });
  }) as typeof fetch;
  const result = await enrichWrappedCatalog(Array.from({ length: 201 }, (_, i) => ({ kind: "anime" as const, id: String(i + 1) })), [],
    "https://example.test", new AbortController().signal, fetcher);
  expect(result).toHaveLength(201);
  expect(peak).toBe(3);
});

test("one failed batch preserves other batches and reports incomplete coverage", async () => {
  const fetcher = (async (_url: string, init: RequestInit) => {
    const { variables, query } = JSON.parse(String(init.body));
    expect(query).not.toContain("studios");
    if (variables.ids[0] === 21) return Response.json({ errors: [{ message: "One batch unavailable" }] });
    return Response.json({ data: { Page: { media: variables.ids.map((id: number) => ({ id, format: "TV", genres: ["Action"] })) } } });
  }) as typeof fetch;
  const result = await resolveWrappedCatalog(Array.from({ length: 41 }, (_, i) => ({ kind: "anime" as const, id: String(i + 1) })),
    new AbortController().signal, { endpoint: "https://example.test", fetcher, readStored: async () => [] });
  expect(result.titles).toHaveLength(21);
  expect(result.incomplete).toBe(true);
});
