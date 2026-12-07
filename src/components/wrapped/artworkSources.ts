import { originalImageUrl, publicImageUrl } from "@/lib/media/imageUrl";

/** Keep source URLs recoverable, including older saved wsrv thumbnails. */
export function wrappedArtworkCandidates(source: string): string[] {
  const original = originalImageUrl(source.trim());
  const optimized = publicImageUrl(original, 1080) || original;
  // wsrv blocks AniList's CDN by policy. AniList serves CORS images directly.
  const direct = /^https:\/\/s\d*\.anilist\.co\//i.test(original);
  if (direct) {
    const highQuality = original.replace("/cover/medium/", "/cover/large/");
    // Isolate CORS loads from older opaque <img> cache entries. Otherwise a
    // perfectly valid cached CDN image can fail when reused by a canvas.
    const corsSource = new URL(highQuality);
    corsSource.searchParams.set("wrapped", "2026");
    return [...new Set([corsSource.href, highQuality, original])];
  }
  return [...new Set([optimized, original])].filter(Boolean);
}

export async function loadWrappedArtwork(
  source: string
): Promise<HTMLImageElement | null> {
  for (const candidate of wrappedArtworkCandidates(source)) {
    const image = await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      const finish = (value: HTMLImageElement | null) => {
        clearTimeout(timer);
        img.onload = img.onerror = null;
        resolve(value);
      };
      const timer = setTimeout(() => finish(null), 8000);
      img.crossOrigin = "anonymous";
      img.referrerPolicy = "no-referrer";
      img.onload = () => finish(img);
      img.onerror = () => finish(null);
      img.src = candidate;
    });
    if (image) return image;
  }
  return null;
}
