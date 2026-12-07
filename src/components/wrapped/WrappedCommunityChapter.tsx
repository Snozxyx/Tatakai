import type { WrappedCommunity } from "./wrappedData";

const bannerFallback = "/assets/logo/crimson-sakura-banner.png";
const number = (value: number | null) => value === null ? "—" : value.toLocaleString();

export function WrappedCommunityChapter({ community, name, chapterNumber, retry }: {
  community: WrappedCommunity;
  name: string;
  chapterNumber: number;
  retry?: () => void;
}) {
  return (
    <section id="wrapped-12" data-chapter={12} className="wr-scene wr-community">
      <img data-image-original className="wr-scenery" src={community.bannerUrl || bannerFallback}
        alt="" loading="lazy" onError={(event) => {
          if (event.currentTarget.getAttribute("src") !== bannerFallback) event.currentTarget.src = bannerFallback;
        }} />
      <div className="wr-scene-shade" />
      <div className="wr-scene-content">
        <span className="wr-eyebrow">Chapter {String(chapterNumber).padStart(2, "0")} — The people along the way</span>
        <div className="wr-community-brand">
          <img data-image-original src="/assets/logo/tatakai-logo.png" alt="Tatakai" width={92} height={92} loading="lazy" />
          <span aria-hidden="true">tatakai<span>.</span></span>
        </div>
        <h2>You never wandered<br /><i>alone.</i></h2>
        <p className="wr-community-story">Some worlds gave you stories.<br />This one gave you people.</p>
        <p className="wr-community-identity">{community.username ? `@${community.username}` : name}<span>Your place in the Tatakai story</span></p>
        <dl className="wr-community-stats" aria-label="Your community statistics">
          <div><dt>Reputation</dt><dd>{number(community.reputation)}<small>/ 100</small></dd></div>
          <div><dt>Followers</dt><dd>{number(community.followers)}</dd></div>
          <div><dt>Following</dt><dd>{number(community.following)}</dd></div>
        </dl>
        {community.state === "ready" ? (
          <>
            <p className="wr-community-contributions">{number(community.comments)} comments shared<span>·</span>{number(community.posts)} posts made<span>·</span>{number(community.upvotes)} upvotes received</p>
            <p className="wr-community-note">Your community today. Reputation reflects lifetime activity,<br />using the same formula as your profile.</p>
          </>
        ) : (
          <div className="wr-community-status" role="status">
            <p>{community.state === "loading" ? "Gathering the people and moments around your story…" : "Your community stats couldn’t load. Your story is still here."}</p>
            {community.state === "error" && retry && <button className="wr-text-button" onClick={retry}>Try again</button>}
          </div>
        )}
      </div>
    </section>
  );
}
