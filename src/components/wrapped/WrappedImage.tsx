import { useState, type ImgHTMLAttributes } from "react";
import { wrappedArtworkCandidates } from "./artworkSources";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "onError"> & {
  src: string;
};
export function WrappedArtwork(props: Props) {
  return <ArtworkSource key={props.src} {...props} />;
}
function ArtworkSource({ src, ...props }: Props) {
  const candidates = wrappedArtworkCandidates(src);
  const [attempt, setAttempt] = useState(0);
  if (attempt >= candidates.length)
    return (
      <span
        className="wr-artwork-unavailable"
        role="img"
        aria-label={props.alt}
      >
        Artwork unavailable
      </span>
    );
  return (
    <img
      {...props}
      data-image-original
      crossOrigin="anonymous"
      referrerPolicy="no-referrer"
      src={candidates[attempt]}
      onError={() => setAttempt((value) => value + 1)}
    />
  );
}
