import { emptyWrappedTaxonomy, type WrappedData } from "./wrappedData";

export function WrappedTaxonomyChapter({ data, retry }: {
  data: WrappedData;
  retry?: () => void;
}) {
  const taxonomy = data.taxonomy || emptyWrappedTaxonomy();
  const media = [
    { key: "anime", label: "Anime", number: "01", total: data.anime, scope: `${data.year} watch history` },
    { key: "manga", label: "Manga", number: "02", total: data.manga.total, scope: "Current reading list" },
    { key: "novels", label: "Novels", number: "03", total: data.novels.total, scope: "Current reading list" },
  ] as const;
  return (
    <>
      <div className="wr-taxonomy-grid">
        {media.map(({ key, label, number, total, scope }) => {
          const summary = taxonomy[key];
          const state = summary.state || taxonomy.state;
          const pending = summary.titlesMatched === 0 && state !== "ready";
          return (
            <article className="wr-taxonomy-medium" key={key} aria-label={`${label} genres and tags`}>
              <header><span>{number}</span><h3>{label}</h3><small>{scope}</small></header>
              <dl className="wr-taxonomy-totals">
                <div><dt>unique genres</dt><dd>{pending ? "—" : summary.genreCount.toLocaleString()}</dd></div>
                <div><dt>unique tags</dt><dd>{pending ? "—" : summary.tagCount.toLocaleString()}</dd></div>
              </dl>
              <p className="wr-taxonomy-coverage">{pending ? state === "error" ? "Metadata unavailable" : "Metadata pending" : `${summary.titlesMatched} of ${total} titles matched`}</p>
              {summary.topTerms.length ? (
                <ol className="wr-taxonomy-terms">
                  {summary.topTerms.map((term) => (
                    <li key={`${term.kind}-${term.name}`}>
                      <span>{term.name}<small>{term.kind}</small></span>
                      <strong>{term.count}<small>{term.count === 1 ? "title" : "titles"}</small></strong>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="wr-taxonomy-empty">{state === "loading" ? "Finding the threads in your stories…"
                  : state === "error" ? "This lookup couldn’t finish. You can retry below."
                  : total ? "No genre or tag metadata matched yet."
                  : `Your next ${label === "Anime" ? "anime" : label === "Manga" ? "manga" : "novel"} story is still waiting.`}</p>
              )}
            </article>
          );
        })}
      </div>
      <p className="wr-taxonomy-note">Genres and tags are counted separately, once per matched title. They can overlap.
        <br />Manga and novel totals describe your saved library, not chapters read this year.</p>
      {taxonomy.state !== "ready" && (
        <div className="wr-taxonomy-status" role="status">
          <p>{taxonomy.state === "loading" ? "Loading remaining metadata. Each collection appears as it’s ready." : "Some catalog or reading data couldn’t load. Available counts are shown."}</p>
          {taxonomy.state === "error" && retry && <button className="wr-text-button" onClick={retry}>Try again</button>}
        </div>
      )}
    </>
  );
}
