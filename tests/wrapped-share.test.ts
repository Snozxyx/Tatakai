import { expect, test } from "bun:test";
import {
  createWrappedSnapshot,
  wrappedShareUrl,
  wrappedSnapshotSchema,
} from "../src/components/wrapped/wrappedShare";
import { demoWrappedData } from "../src/components/wrapped/wrappedData";

test("public snapshots contain the recap, exclude extra fields, and strip credential images", () => {
  const input = structuredClone({
    ...demoWrappedData,
    demo: false,
    privateHistory: [{ secret: "private" }],
  });
  input.favourites[0].image = "https://example.com/cover?token=private";
  input.favourites[1].image = `https://wsrv.nl/?url=${encodeURIComponent(
    "https://s4.anilist.co/file/cover.jpg"
  )}`;
  const snapshot = createWrappedSnapshot(input);
  expect("privateHistory" in snapshot.data).toBe(false);
  expect(snapshot.data.favourites[0].image).toBe("/wrapped/sky.webp");
  expect(snapshot.data.favourites[1].image).toBe(
    "https://s4.anilist.co/file/cover.jpg"
  );
  expect(wrappedShareUrl("alice")).toBe("https://tatakai.app/wrapped/@alice");
  expect(snapshot.data.taxonomy.anime.genreCount).toBe(demoWrappedData.taxonomy.anime.genreCount);
  expect(snapshot.data.community.followers).toBe(128);
  expect(snapshot.data.community.bannerUrl).toBe("/assets/logo/crimson-sakura-banner.png");
});

test("old shared snapshots remain readable while new snapshots reject incomplete taxonomy", () => {
  const snapshot = createWrappedSnapshot({ ...demoWrappedData, demo: false });
  const legacy = structuredClone(snapshot);
  delete (legacy.data as Partial<typeof legacy.data>).taxonomy;
  delete (legacy.data as Partial<typeof legacy.data>).community;
  expect(wrappedSnapshotSchema.parse(legacy).data.taxonomy.anime.genreCount).toBe(0);
  expect(wrappedSnapshotSchema.parse(legacy).data.community).toBeNull();
  for (const state of ["loading"] as const) {
    expect(() => createWrappedSnapshot({ ...demoWrappedData, demo: false, taxonomy: { ...demoWrappedData.taxonomy, state } })).toThrow();
  }
});

test("failed optional metadata stays explicitly unavailable in a published partial recap", () => {
  const snapshot = createWrappedSnapshot({ ...demoWrappedData, demo: false,
    taxonomy: { ...demoWrappedData.taxonomy, state: "error", manga: { ...demoWrappedData.taxonomy.manga, state: "error" } },
    community: { ...demoWrappedData.community!, state: "error", reputation: null, followers: null, following: null },
  });
  expect(snapshot.data.taxonomy.state).toBe("error");
  expect(snapshot.data.community.followers).toBeNull();
  expect(snapshot.data.community.state).toBe("error");
  expect(() => createWrappedSnapshot({ ...demoWrappedData, demo: false,
    community: { ...demoWrappedData.community!, state: "ready", followers: null } })).toThrow();
});

test("community snapshot images are sanitized and incomplete community scores cannot be published", () => {
  const snapshot = createWrappedSnapshot({ ...demoWrappedData, demo: false,
    community: { ...demoWrappedData.community!, bannerUrl: "https://example.com/banner?token=private" } });
  expect(snapshot.data.community.bannerUrl).toBe("/wrapped/sky.webp");
  expect(() => createWrappedSnapshot({ ...demoWrappedData, demo: false,
    community: { ...demoWrappedData.community!, state: "loading", reputation: null } })).toThrow();
});
test("malformed snapshots and incomplete libraries cannot be published", () => {
  expect(
    wrappedSnapshotSchema.safeParse({ version: 1, data: {} }).success
  ).toBe(false);
  expect(() =>
    createWrappedSnapshot({
      ...demoWrappedData,
      demo: false,
      manga: { ...demoWrappedData.manga, state: "loading" },
    })
  ).toThrow();
});
