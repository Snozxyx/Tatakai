import { WrappedShareControls } from "@/components/wrapped/WrappedShareControls";
import { Navigate } from "react-router-dom";
import { useRef } from "react";
import { wrappedShareUrl } from "@/components/wrapped/wrappedShare";
import { Seo } from "@/components/seo/Seo";
import { useAuth } from "@/contexts/AuthContext";
import { useWatchHistory } from "@/hooks/user/useWatchHistory";
import { WrappedExperience } from "@/components/wrapped/WrappedExperience";
import { useWrappedData } from "@/components/wrapped/useWrappedData";

export default function WrappedPage() {
  const { user, isLoading } = useAuth();
  if (isLoading)
    return (
      <div className="wrapped-loading" role="status">
        Gathering your memories…
      </div>
    );
  if (!user || user.is_anonymous) return <Navigate to="/auth" replace />;
  return <RegisteredWrapped />;
}

function RegisteredWrapped() {
  const posterCanvasRef = useRef<HTMLCanvasElement>(null);
  const { user, profile } = useAuth();
  const { data: history = [], isLoading, isError, refetch } = useWatchHistory();
  const demo = false;
  const { data, retryReading } = useWrappedData(
    history,
    profile?.display_name || "Your story",
    user?.id,
    demo,
    { username: profile?.username, bannerUrl: profile?.banner_url }
  );
  if (!demo && (isLoading || isError))
    return (
      <div className="wrapped-loading">
        <h1>
          {isError
            ? "Your memories couldn’t load."
            : "Gathering your memories…"}
        </h1>
        {isError && <button onClick={() => refetch()}>Try again</button>}
      </div>
    );
  return (
    <>
      <Seo
        title="Wrapped 2026 — A year in another world"
        canonicalPath="/wrapped"
        description="The places you escaped to. The stories you lived. Wander through your year in anime with Tatakai Wrapped 2026."
      />
      <WrappedExperience
        data={data}
        retryReading={retryReading}
        shareControls={
          <WrappedShareControls
            data={data}
            userId={user!.id}
            username={profile?.username}
            posterCanvasRef={posterCanvasRef}
            retryData={retryReading}
          />
        }
        canvasRef={posterCanvasRef}
        shareUrl={
          profile?.username ? wrappedShareUrl(profile.username) : undefined
        }
      />
    </>
  );
}
