import React from "react";
import { createRoot } from "react-dom/client";
import { WrappedExperience } from "../../src/components/wrapped/WrappedExperience";
import {
  demoWrappedData,
  buildWrappedData,
} from "../../src/components/wrapped/wrappedData";
import { enrichWrappedCatalog } from "../../src/components/wrapped/wrappedCatalog";
import { WrappedShareControls } from "../../src/components/wrapped/WrappedShareControls";
const params = new URLSearchParams(location.search);
let data = params.has("empty")
  ? buildWrappedData([], "A new beginning")
  : demoWrappedData;
if (params.has("reading")) {
  const novel = params.get("reading") === "novel";
  data = buildWrappedData([], "A quiet reader", {
    catalog: [{ kind: novel ? "novels" : "manga", tatakai_id: "reading-1", anilist_id: 1, mal_id: null,
      format: novel ? "NOVEL" : "MANGA", genres: ["Fantasy", "Adventure"], tags: [{ name: "Magic" }] }],
    reading: [
      {
        manga_id: "1",
        manga_title: novel ? "Spice and Wolf" : "Frieren",
        format: novel ? "novel" : "manga",
        status: "reading",
        last_chapter_number: 38,
        updated_at: "2026-12-01",
        manga_poster: novel ? "/wrapped/novel-1.webp" : "/wrapped/manga-1.webp",
      } as any,
    ],
  });
}
if (params.has("artwork")) {
  const image = "https://s4.anilist.co/file/anilistcdn/character/large/b391135-qeiDzmEG8awM.jpg";
  data = { ...demoWrappedData, favourites: demoWrappedData.favourites.map((item, index) => index ? item : { ...item, image }), characters: [{ name: "Ai Ichijou", anime: "Saved favourite", image }] };
}
if (params.has("error"))
  data = buildWrappedData([], "Reader", { readingState: "error", taxonomyState: "error" });
if (params.has("community-error")) data = { ...demoWrappedData, community: {
  ...demoWrappedData.community!, state: "error", reputation: null, followers: null, following: null,
} };
if (params.has("banner-failed")) data = { ...demoWrappedData,
  community: { ...demoWrappedData.community!, bannerUrl: "/missing-profile-banner.jpg" } };
if (params.has("mirror")) {
  const catalog = await enrichWrappedCatalog([
    { kind: "anime", id: "1" }, { kind: "manga", id: "2" }, { kind: "novels", id: "3" },
  ], [], `${location.origin}/api/v3/anilist/graphql`, new AbortController().signal);
  const enriched = buildWrappedData([], "Reader", { catalog });
  data = { ...demoWrappedData, taxonomy: enriched.taxonomy };
}
if (params.has("poster-admin")) data = { ...demoWrappedData, demo: false, name: "Admin" };
if (params.has("partial-catalog")) data = { ...demoWrappedData, taxonomy: {
  ...demoWrappedData.taxonomy, state: "error",
  anime: { ...demoWrappedData.taxonomy.anime, state: "ready" },
  manga: { state: "error", titlesMatched: 0, genreCount: 0, tagCount: 0, topTerms: [] },
  novels: { ...demoWrappedData.taxonomy.novels, state: "ready" },
} };
if (params.has("pending-catalog")) data = { ...demoWrappedData, taxonomy: {
  ...demoWrappedData.taxonomy, state: "loading",
  anime: { ...demoWrappedData.taxonomy.anime, state: "ready" },
  manga: { state: "loading", titlesMatched: 0, genreCount: 0, tagCount: 0, topTerms: [] },
  novels: { ...demoWrappedData.taxonomy.novels, state: "ready" },
} };
const shareUrl = params.has("poster-admin")
  ? `https://tatakai.${params.get("poster-domain") === "me" ? "me" : "app"}/wrapped/@admin`
  : "https://tatakai.app/wrapped/@dreamer";
if (params.has("sharing")) data = { ...data, demo: false };
const posterRef = React.createRef<HTMLCanvasElement>();

createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <WrappedExperience data={data} shareUrl={shareUrl} canvasRef={posterRef}
      shareControls={params.has("sharing") ? <WrappedShareControls data={data}
        userId="00000000-0000-0000-0000-000000000001" username="dreamer" posterCanvasRef={posterRef}
        retryData={() => { location.search = "?sharing=1"; }} /> : undefined}
      retryReading={() => { location.search = ""; }} />
  </React.StrictMode>
);
