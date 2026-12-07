import { expect, test } from "bun:test";
import { wrappedArtworkCandidates } from "../src/components/wrapped/artworkSources";

test("AniList uses the CORS source instead of the proxy that blocks its domain", () => {
  const source =
    "https://s4.anilist.co/file/anilistcdn/character/large/character.jpg";
  const cached = `https://wsrv.nl/?url=${encodeURIComponent(source)}&w=400`;
  expect(wrappedArtworkCandidates(cached)[0]).toBe(`${source}?wrapped=2026`);
  expect(wrappedArtworkCandidates(source)[0]).toBe(`${source}?wrapped=2026`);
});

test("other artwork retries its original source and local artwork stays local", () => {
  const source = "https://cdn.example.com/cover.jpg";
  expect(wrappedArtworkCandidates(source)).toHaveLength(2);
  expect(wrappedArtworkCandidates(source)[1]).toBe(source);
  expect(wrappedArtworkCandidates("/wrapped/hero.webp")).toEqual([
    "/wrapped/hero.webp",
  ]);
});
