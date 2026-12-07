import { isExplicitExtensionContent } from '../src/lib/contentSafety';
import { afterEach, describe, expect, test } from "bun:test";
import {
  ADULT_CATEGORIES,
  classifyAdultContent,
  matchesContentMode,
  normalizeAdultCategories,
  selectedAdultCategories,
} from "../src/lib/adultContentPolicy";
import {
  confirmAdultMode,
  requestAdultMode,
  dismissAdultMode,
  disableAdultMode,
  getAdultMode,
  isAdultConfirmationPending,
  contentModePath,
  sfwExitPath,
} from "../src/lib/adultMode";
afterEach(disableAdultMode);
describe("session Adult Mode", () => {
  test("confirmation is mandatory and cancellation leaves SFW", () => {
    confirmAdultMode();
    expect(getAdultMode()).toBe("sfw");
    requestAdultMode();
    expect(isAdultConfirmationPending()).toBe(true);
    expect(getAdultMode()).toBe("sfw");
    dismissAdultMode();
    confirmAdultMode();
    expect(getAdultMode()).toBe("sfw");
  });
  test("explicit confirmation changes navigation and disabling restores it", () => {
    requestAdultMode();
    confirmAdultMode();
    expect(getAdultMode()).toBe("adult");
    expect(contentModePath("/manga")).toBe("/adult/manga");
    expect(contentModePath("/search?q=test#results")).toBe("/adult/search?q=test#results");
    expect(contentModePath("/watch/42")).toBe("/adult/watch/42");
    disableAdultMode();
    expect(contentModePath("/adult/novel", "sfw")).toBe("/novel");
  });
});
test("Adult Mode only redirects to registered adult catalog routes", () => {
  expect(contentModePath("/search/producer/Studio%20A?q=film#results", "adult")).toBe("/search/producer/Studio%20A?q=film#results");
  expect(contentModePath("/novel/comingsoon", "adult")).toBe("/novel/comingsoon");
  expect(contentModePath("/search/discovery?q=film#results", "adult")).toBe("/adult/search/discovery?q=film#results");
  expect(contentModePath("/adult", "adult")).toBe("/adult/anime");
});

test("Adult Mode exit can reopen a SFW title and otherwise returns to its catalog", () => {
  expect(sfwExitPath("/adult/anime/42#details", true)).toBe("/anime/42#details");
  expect(sfwExitPath("/adult/watch/42%3Fep%3D3?t=20", true)).toBe("/watch/42%3Fep%3D3?t=20");
  expect(sfwExitPath("/adult/manga/read/title?chapter=2")).toBe("/manga");
  expect(sfwExitPath("/adult/anime/title?at=1")).toBe("/browse");
  expect(sfwExitPath("/adult/novel/genre/fantasy?year=2026#results")).toBe("/novel/genre/fantasy?year=2026#results");
  expect(sfwExitPath("/search/producer/studio")).toBe("/search/producer/studio");
});

describe("source-based categories", () => {
  test("explicit beats ecchi and mature ratings", () => {
    expect(
      classifyAdultContent({
        isAdult: true,
        genres: ["Ecchi"],
        rating: "R - 17+",
      })
    ).toBe("explicit");
    expect(
      classifyAdultContent({
        isAdult: false,
        genres: ["Ecchi"],
        rating: "R - 17+",
      })
    ).toBe("ecchi");
    expect(
      classifyAdultContent({ isAdult: false, rating: "R - 17+ (violence)" })
    ).toBe("mature");
  });
  test("ratings classify sexual content without title/relationship guesses", () => {
    expect(classifyAdultContent({ content_rating: "erotica" })).toBe(
      "explicit"
    );
    expect(classifyAdultContent({ content_rating: "suggestive" })).toBe(
      "ecchi"
    );
    expect(
      classifyAdultContent({
        title: "Love and Sex",
        genres: ["Yuri"],
        isAdult: false,
      })
    ).toBe(null);
  });
  test("SFW always excludes restricted categories even if their adult filters are disabled", () => {
    const hidden = selectedAdultCategories(
      normalizeAdultCategories({ explicit: false, ecchi: false, mature: false })
    );
    expect(hidden).toEqual([]);
    for (const c of ADULT_CATEGORIES) {
      expect(matchesContentMode({ adultCategory: c }, "sfw", hidden)).toBe(
        false
      );
      expect(matchesContentMode({ adultCategory: c }, "adult", hidden)).toBe(
        false
      );
    }
    expect(matchesContentMode({ isAdult: false }, "adult")).toBe(false);
  });
});

test('extension cards use ratings and flags instead of relationship labels',()=>{expect(isExplicitExtensionContent({name:'Yuri story',genres:['Yuri'],isAdult:false})).toBe(false);expect(isExplicitExtensionContent({name:'Provider',nsfw:true})).toBe(true);});
