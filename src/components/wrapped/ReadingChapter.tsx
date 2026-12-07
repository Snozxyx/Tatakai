import { WrappedArtwork } from "./WrappedImage";
import { ArrowUpRight } from "lucide-react";
import type { ReadingSummary, WrappedData } from "./wrappedData";
const labels: Record<string, string> = {
  manga: "Manga",
  manhwa: "Manhwa",
  comic: "Comics",
  unknown: "Unclassified",
  novel: "Novels",
};
export function ReadingChapter({
  summary,
  novel,
  retry,
}: {
  summary: ReadingSummary;
  novel: boolean;
  retry?: () => void;
}) {
  return (
    <>
      <span className="wr-reading-kicker">
        {novel
          ? "FOR THE WORLDS MADE OF WORDS"
          : "FOR THE STORIES BETWEEN THE LINES"}
      </span>
      <h2>
        {novel ? "One more" : "Between"}
        <br />
        <i>{novel ? "chapter." : "the panels."}</i>
      </h2>
      <p>
        {novel
          ? "Just you, a quiet corner, and somewhere else to be."
          : "A page turns. A whole other world opens."}
      </p>
      {summary.state === "loading" ? (
        <p className="wr-reading-notice" role="status">
          Opening your reading shelf…
        </p>
      ) : summary.state === "error" ? (
        <div className="wr-reading-notice">
          <p>Your reading shelf couldn’t load.</p>
          <button className="wr-text-button" onClick={retry}>
            Try again <ArrowUpRight size={16} />
          </button>
        </div>
      ) : (
        <>
          <div className="wr-reading-stats">
            <div>
              <strong>{summary.total}</strong>
              <span>
                {novel ? "novels on your shelf" : "titles on your shelf"}
              </span>
            </div>
            <div>
              <strong>{summary.completed}</strong>
              <span>marked completed</span>
            </div>
            <div>
              <strong>{summary.reading}</strong>
              <span>still unfolding</span>
            </div>
          </div>
          <div className="wr-reading-meta">
            <span>{summary.onHold} on hold</span>
            {!novel &&
              summary.formats.map((f) => (
                <span key={f.name}>
                  {labels[f.name] || f.name} {f.count}
                </span>
              ))}
          </div>
          <div className="wr-reading-shelf">
            {summary.titles.map((item) => (
              <figure key={item.title}>
                <div className="wr-book-cover">
                  <WrappedArtwork
                    data-image-original
                    src={item.image}
                    alt={`${item.title} cover`}
                    loading="lazy"
                  />
                </div>
                <figcaption>
                  <h3>{item.title}</h3>
                  <span>
                    {item.chapter != null
                      ? `Saved at chapter ${item.chapter}`
                      : "Progress not recorded"}
                  </span>
                  <small>{item.status.replace(/_/g, " ")}</small>
                </figcaption>
              </figure>
            ))}
          </div>
          <p className="wr-reading-note">
            Your current library snapshot · Saved chapter positions total{" "}
            {summary.progress.toLocaleString()}.<br />
            Chapter positions aren’t a count of chapters read this year.
          </p>
        </>
      )}
    </>
  );
}
export function ActivityHighlights({ data }: { data: WrappedData }) {
  if (!data.episodes) return null;
  return (
    <div className="wr-story-highlights">
      <div>
        <span>THE FIRST RECORDED WORLD</span>
        <strong>{data.firstAnime}</strong>
      </div>
      <div>
        <span>THE LATEST LITTLE ESCAPE</span>
        <strong>{data.latestAnime}</strong>
      </div>
    </div>
  );
}
export function TasteHighlights({ data }: { data: WrappedData }) {
  return (
    <div className="wr-taste-notes">
      {data.metadataMatched > 0 && <p className="wr-footnote">
        Based on {data.metadataMatched} of {data.anime} titles with matching
        catalog metadata. Genres overlap.
      </p>}
      <div className="wr-taste-columns">
        {data.studios.length > 0 && (
          <div>
            <span>The storytellers you returned to</span>
            <strong>{data.studios[0].name}</strong>
            <small>{data.studios[0].count} matched titles</small>
          </div>
        )}
        {data.formats.length > 0 && (
          <div>
            <span>The shape of your stories</span>
            <strong>
              {data.formats
                .map((f) => `${f.count} ${f.name.toLowerCase()}`)
                .join(" · ")}
            </strong>
          </div>
        )}
        {data.highestRated && (
          <div>
            <span>Your highest rated this year</span>
            <strong>{data.highestRated.title}</strong>
            <small>{data.highestRated.rating} / 5 · your rating</small>
          </div>
        )}
      </div>
    </div>
  );
}
