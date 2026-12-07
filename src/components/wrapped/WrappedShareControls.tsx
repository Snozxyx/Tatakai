import { wrappedShareDb } from "./wrappedShareClient";
import { useEffect, useState } from "react";
import type { RefObject } from "react";
import type { Json } from "@/integrations/supabase/types";
import type { WrappedData } from "./wrappedData";
import { createWrappedSnapshot, wrappedShareUrl } from "./wrappedShare";
import { wrappedPosterPath, wrappedPublishState, wrappedShareError } from "./wrappedShareState";
import { withCatalogDeadline } from "./wrappedCatalog";

export function WrappedShareControls({
  data,
  userId,
  username,
  posterCanvasRef,
  retryData,
}: {
  data: WrappedData;
  userId: string;
  username: string | null | undefined;
  posterCanvasRef: RefObject<HTMLCanvasElement | null>;
  retryData?: () => void;
}) {
  const [published, setPublished] = useState(false);
  const [busy, setBusy] = useState(true);
  const [publishing, setPublishing] = useState(false);
  const [status, setStatus] = useState("");
  const [posterPath, setPosterPath] = useState<string | null>(null);
  const [connectionError, setConnectionError] = useState("");
  const [checkVersion, setCheckVersion] = useState(0);
  useEffect(() => {
    let active = true;
    const controller = new AbortController();
    setBusy(true);
    setConnectionError("");
    // snapshot exists in both the original and newer schema. poster_path was
    // added later and must not be required to read/update an existing recap.
    void withCatalogDeadline(async (signal) => {
      const { data, error } = await wrappedShareDb
      .from("wrapped_shares")
      .select("user_id,snapshot")
      .eq("user_id", userId)
      .abortSignal(signal)
      .maybeSingle();
      if (error) throw error;
      return data;
    }, controller.signal, 10000)
      .then((data) => {
        if (!active) return;
        setPublished(!!data);
        setPosterPath(wrappedPosterPath(data?.snapshot, userId,
          wrappedShareDb.storage.from("user-media").getPublicUrl("").data.publicUrl));
      })
      .catch((error) => { if (active) setConnectionError(wrappedShareError(error)); })
      .finally(() => { if (active) setBusy(false); });
    return () => {
      active = false;
      controller.abort();
    };
  }, [userId, checkVersion]);
  const url = username ? wrappedShareUrl(username) : "";
  async function publish() {
    setBusy(true);
    setPublishing(true);
    setStatus("");
    let uploadedPath: string | null = null;
    try {
      // Validate before uploading so incomplete recaps never leave orphan art.
      createWrappedSnapshot(data);
      const canvas = posterCanvasRef.current;
      if (!canvas || canvas.dataset.ready !== "true")
        throw new Error(
          "Your poster is still being prepared. Try again in a moment."
        );
      const encode = (source: HTMLCanvasElement) => new Promise<Blob>((resolve, reject) =>
        source.toBlob(
          (blob) =>
            blob ? resolve(blob) : reject(new Error("Poster export failed")),
          "image/png"
        )
      );
      let poster = await encode(canvas);
      // Keep the download at full resolution; fit only the public preview to
      // the storage upload limit without changing its PNG format or aspect.
      for (const width of [900, 720]) {
        if (poster.size <= 2_000_000 || canvas.width <= width) break;
        const preview = document.createElement("canvas");
        preview.width = width;
        preview.height = Math.round(canvas.height * width / canvas.width);
        preview.getContext("2d")!.drawImage(canvas, 0, 0, preview.width, preview.height);
        poster = await encode(preview);
      }
      if (poster.size > 2_000_000)
        throw new Error(
          "Your poster is too large to publish. Please try again."
        );
      const storage = wrappedShareDb.storage.from("user-media");
      uploadedPath = `${userId}/wrapped/2026/${crypto.randomUUID()}.png`;
      const { error: uploadError } = await storage.upload(
        uploadedPath,
        poster,
        {
          cacheControl: "3600",
          contentType: "image/png",
          upsert: false,
        }
      );
      if (uploadError) throw uploadError;
      const posterUrl = storage.getPublicUrl(uploadedPath).data.publicUrl;
      const snapshot = createWrappedSnapshot(data, posterUrl);
      const { error } = await wrappedShareDb.from("wrapped_shares").upsert({
        user_id: userId,
        snapshot: snapshot as unknown as Json,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      const previousPath = posterPath;
      setPosterPath(uploadedPath);
      if (previousPath) void storage.remove([previousPath]);
      setPublished(true);
      try {
        await navigator.clipboard.writeText(url);
        setStatus("Your Wrapped is public. Link copied.");
      } catch {
        setStatus("Your Wrapped is public. Copy the link below.");
      }
    } catch (error) {
      if (uploadedPath)
        void wrappedShareDb.storage.from("user-media").remove([uploadedPath]);
      setStatus(error instanceof Error && /poster|render|large/i.test(error.message)
        ? error.message : wrappedShareError(error));
    } finally {
      setBusy(false);
      setPublishing(false);
    }
  }
  async function unshare() {
    setBusy(true);
    try {
      const previousPath = posterPath;
      const { error } = await wrappedShareDb
        .from("wrapped_shares")
        .delete()
        .eq("user_id", userId);
      if (error) throw error;
      setPublished(false);
      setPosterPath(null);
      if (previousPath)
        void wrappedShareDb.storage.from("user-media").remove([previousPath]);
      setStatus("Your Wrapped link is no longer public.");
    } catch {
      setStatus("Couldn’t unshare your Wrapped. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  const publishState = wrappedPublishState(data);
  return (
    <div className="wr-link-sharing">
      <h3>Your story, with a link.</h3>
      <p>
        Publish this recap so anyone with your link can view its titles,
        favourites, statistics and community counts. Your raw history stays private. You can
        unshare it anytime.
      </p>
      <button
        className="wr-primary"
        disabled={busy || !!connectionError || !username || !publishState.ready}
        onClick={publish}
      >
        {publishing ? "Publishing your recap…" : busy ? "Checking sharing…" : published ? "Update recap & copy link" : "Publish recap & copy link"}
      </button>
      {published && (
        <>
          <input
            aria-label="Your public Wrapped link"
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
          />
          <button className="wr-text-button" disabled={busy} onClick={unshare}>
            Unshare Wrapped
          </button>
        </>
      )}
      {!username && (
        <p>Choose a username in your profile before sharing a link.</p>
      )}
      {publishState.message && <p>{publishState.message}</p>}
      {publishState.canRetry && retryData && <button className="wr-text-button" disabled={busy} onClick={retryData}>Retry recap data</button>}
      {connectionError && <div className="wr-share-connection" role="alert">
        <p>{connectionError}</p>
        <button className="wr-text-button" disabled={busy} onClick={() => setCheckVersion((v) => v + 1)}>Retry link sharing</button>
      </div>}
      <p role="status">{status}</p>
    </div>
  );
}
