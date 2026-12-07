import { wrappedShareDb } from "@/components/wrapped/wrappedShareClient";
import { Link, useParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Seo } from "@/components/seo/Seo";
import { WrappedExperience } from "@/components/wrapped/WrappedExperience";
import type { WrappedData } from "@/components/wrapped/wrappedData";
import { wrappedSnapshotSchema } from "@/components/wrapped/wrappedShare";

export default function SharedWrappedPage() {
  const { atUsername = "" } = useParams();
  const username = atUsername.startsWith("@") ? atUsername.slice(1) : "";
  const shared = useQuery({
    queryKey: ["wrapped-share", username],
    enabled: !!username,
    retry: 1,
    queryFn: async () => {
      const { data, error } = await wrappedShareDb.rpc("get_wrapped_share", {
        p_username: username,
      });
      if (error) throw error;
      if (!data) return null;
      // This project disables strictNullChecks, which makes Zod infer nullable
      // required fields as optional. Runtime parsing still requires every key.
      return wrappedSnapshotSchema.parse(data).data as WrappedData;
    },
  });
  if (username && shared.isLoading)
    return (
      <div className="wrapped-loading" role="status">
        Opening this story…
      </div>
    );
  if (shared.isError || !shared.data)
    return (
      <div className="wrapped-loading">
        <h1>
          {shared.isError
            ? "This story couldn’t load."
            : "This Wrapped isn’t shared."}
        </h1>
        <p>
          The owner may have unshared it, or hasn’t published their recap yet.
        </p>
        {shared.isError && (
          <button onClick={() => shared.refetch()}>Try again</button>
        )}
        <Link to="/wrapped">Open your Wrapped</Link>
      </div>
    );
  return (
    <>
      <Seo
        title={`${shared.data.name}’s Wrapped 2026`}
        canonicalPath={`/wrapped/@${encodeURIComponent(username)}`}
      />
      <WrappedExperience
        data={shared.data}
        shareUrl={`https://tatakai.app/wrapped/@${encodeURIComponent(
          username
        )}`}
      />
    </>
  );
}
