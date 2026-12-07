# Tatakai Wrapped 2026

Open `/wrapped` for the signed-in user's recap or `/wrapped?demo=1` for the labeled demo. The `/stats` alias retains its sign-in requirement. Run the existing `dev:web` command for local development.

The hero keeps its slower video scrub and crossfades between introduction, headline statistics, and invitation. The memory train uses native sticky positioning: vertical scroll selects a month, moves the railway, and reveals that month's top recorded title. Buttons and keyboard arrows provide another way to travel; reduced motion removes the sticky sequence and video.

## Data interpretation

- Anime activity uses the browser's local calendar and saved 2026 episode rows. History stores the latest progress per episode, rather than a complete session or rewatch log. Hours, active dates, streaks, and first/latest titles reflect those records.
- Genre percentages count matched titles carrying a genre. Genres overlap and can sum above 100%. Catalog coverage is visible. Studios/formats come from matched metadata; personal ratings are separate from community scores.
- Character artwork uses saved character favourites. It does not infer preferences from watch frequency.
- Manga and novels use current library snapshots, with format separation before proven alias merging. Status counts and summed saved chapter positions are not annual reading totals. The reading query paginates to an empty page, including lists above 500 entries. Optional data-source failures do not block anime history.
- Empty media chapters are omitted and chapter numbering follows the visible journey. Reading-only accounts keep reading chapters, their own personality, and a constellation containing written works.

## Poster and artwork

The on-page 900px film poster and PNG download use the same canvas renderer. Portrait is 1080 × 1350; story is 1080 × 1920. Available media determine the artwork and statistic columns. AniList covers load directly at large resolution: wsrv blocks this CDN by policy. A stable Wrapped query isolates CORS requests from older opaque browser image cache entries. Page images and canvas exports share source candidates, retrying before declaring artwork unavailable. Other public images try the image service then their original URL. Poster artwork failures offer a retry. A stable constellation motif varies with the user's name and collection counts. Demo exports retain a demo label.

Real raster scenery and cover sources are recorded in `public/wrapped/sources.json`; font licenses are under `public/wrapped/fonts`. The local video is an optimized muted excerpt of the user-supplied file. No original source video, credentials, or new tracking tables are needed.

## Validation

Run `bun test tests/wrapped-data.test.ts` for year filtering, local calendar streaks, monthly highlights, metadata coverage, personal ratings, reading aliases/format separation, and optional-source failures. `tests/fixtures/wrapped.html` provides an isolated visual fixture; `?empty=1`, `?reading=manga`, `?reading=novel`, and `?error=1` exercise sparse states.

Browser checks cover forward/backward month travel, the three hero beats, mobile overflow, both exported PNG dimensions, reading-only accounts, image failure/retry, and live reduced-motion changes. Repository-wide type checking has unrelated existing failures; the Wrapped modules report no diagnostics.


## Registered access and shared links

`/wrapped` and `/stats` require a registered, non-anonymous account. Query parameters cannot enable a guest demo; demo data is restricted to the isolated fixture.

`/wrapped/@username` displays an explicitly published snapshot to visitors. Owners use Publish/Update and Unshare from their own recap. Publication copies `https://tatakai.app/wrapped/@username`; it never changes profile privacy or grants access to raw history. The snapshot validates an allowlist of recap fields and strips credential-bearing/local artwork URLs. The public function resolves current profile usernames and returns only published snapshots. PNG export remains a separate action.

Apply `supabase/migrations/20261207040000_wrapped_shares.sql` before enabling live link sharing. This migration has been verified in isolated PostgreSQL (PGlite), not applied to a live database. Verify client publish, anonymous link access, and unshare against the target environment after applying it. Personal social crawler previews are not implemented by this SPA route.

Additional checks: `bun test tests/wrapped-artwork.test.ts tests/wrapped-share.test.ts`; `node --test tests/wrapped-share-policy.test.mjs`. SQL checks cover ownership, anonymous accounts, public reads without raw table access, username changes, and revocation.

## Premium scroll and social preview

The hero holds for six possible beats (intro, annual numbers, the saved top anime/manga/novel covers that exist, and the personal invitation). Its paused video continues to scrub with scroll. Scenic chapters use a longer scrub to ease in parallax, a light blur-to-focus and progressive copy; the defining moment gets its own full-height anime artwork scene. Wheel, touch, keyboard and chapter navigation remain native. Reduced-motion users get the same chapters without scrub effects.

The poster uses a large lead image and a row of up to four supporting covers. Publishing uploads the rendered poster to the owner's public `user-media/<uid>/wrapped/2026/` folder and publishes only an allowlisted snapshot plus that image URL. Share metadata is read from this snapshot, checks that the poster belongs to the publishing account, and returns immediately when unshared. Its public share API and SPA route are implemented in the separate TatakaiAPI repository; the website SEO renderer injects the poster preview for social crawlers.
