import type { WrappedData } from "./wrappedData";

export function wrappedPublishState(data: WrappedData) {
  const libraryError = data.manga.state === "error" || data.novels.state === "error";
  const libraryLoading = data.manga.state === "loading" || data.novels.state === "loading";
  const optionalLoading = data.taxonomy.state === "loading" || data.community?.state === "loading";
  const partial = data.taxonomy.state === "error" || data.community?.state === "error";
  return {
    ready: !libraryError && !libraryLoading && !optionalLoading,
    message: libraryError ? "Your reading library couldn’t load. Retry before publishing."
      : libraryLoading ? "Your reading library is still loading."
      : optionalLoading ? "Your catalog metadata and community stats are still loading."
      : partial ? "You can share the available recap. Missing metadata will stay marked as unavailable."
      : "",
    canRetry: libraryError || partial,
  };
}

export function wrappedShareError(error: unknown): string {
  const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
  if (["42P01", "42703", "PGRST204", "PGRST205", "PGRST202"].includes(code))
    return "Link sharing needs a server update. You can still save your poster.";
  if (["42501", "PGRST301", "PGRST302"].includes(code))
    return "Your session couldn’t access link sharing. Sign in again, then retry.";
  if (error instanceof Error && error.name === "TimeoutError")
    return "Link sharing took too long to respond. Please retry.";
  return "Couldn’t connect to link sharing. Check your connection and retry.";
}

/** Delete only this owner's generated poster on this storage service. */
export function wrappedPosterPath(snapshot: unknown, userId: string, storageBase: string): string | null {
  if (!snapshot || typeof snapshot !== "object" || !("posterUrl" in snapshot) || typeof snapshot.posterUrl !== "string") return null;
  try {
    const poster = new URL(snapshot.posterUrl), base = new URL(storageBase);
    if (poster.origin !== base.origin || poster.search || poster.hash || poster.username || poster.password) return null;
    const prefix = base.pathname.replace(/\/$/, "") + "/";
    if (!poster.pathname.startsWith(prefix)) return null;
    const path = decodeURIComponent(poster.pathname.slice(prefix.length));
    const ownerPrefix = `${userId}/wrapped/2026/`;
    return path.startsWith(ownerPrefix) && /^[a-z0-9-]+\.png$/i.test(path.slice(ownerPrefix.length)) ? path : null;
  } catch { return null; }
}
