# Morpher

Morpher is an optional dark presentation theme for Tatakai. Select it in Settings → Appearance → Theme. Existing theme choices, the Cherry Blossom startup default, custom profile worlds and TV appearance remain independent.

## Reference research

The public desktop and mobile interface at [atsu.moe](https://atsu.moe/) was inspected on 24 November 2026, including home navigation, search, preferences, nested dialogs and comment media on [Zero Game](https://atsu.moe/manga/YwBgq).

Observed patterns:

- Graphite surfaces, Geist typography, quiet borders and a lavender accent.
- Button press feedback around 100ms, generally using 0.98–0.99 scale; hover feedback around 150ms.
- Tab panel entrances around 280ms and exits around 190ms, with a soft ease-out curve.
- Layered fade/scale dialogs and mobile sheets. Atsu uses Silk for its sheet infrastructure; its exact runtime spring parameters were not measured.
- One black full-screen viewer for images and GIFs. The inspected GIF used a looping MP4 source.

Morpher reuses Tatakai's existing Radix, motion, theme selection and device customization infrastructure. Tatakai's own branding and content assets remain in place. Geist 1.9.2 is self-hosted with its SIL Open Font License.

## Presentation

- Theme ID: `morpher`. Custom themes based on Morpher inherit its presentation.
- Desktop navigation: one 76px rail that expands to 240px. Below 1024px the rail gives way to a menu drawer; phone widths also show a floating bottom navigation dock.
- Legacy page-owned sidebars are suppressed for Morpher, including the anime, manga and novel home pages. Their previous sidebar padding is removed.
- Scrollbars are hidden while wheel, touch and keyboard scrolling remain available.
- Titles, ratings and metadata stay inside the card artwork, with an inset dark gradient for readability.
- Catalog content uses a 1200px maximum outer width. Readers, players, watchrooms and translation retain their own working layouts.
- Spotlight height is a minimum: text grows the hero instead of scrolling inside it. Artwork, cover overlays and captions stay inside the stage.
- Home collections measure their available width. Poster grids balance and center incomplete final rows; a single reading card keeps the same size as a populated row.
- Desktop resume cards use grids with separate widths for landscape episodes and horizontal reading cards. Latest episodes, followed updates and phone collections retain single-row shelves with complete visible slots.
- Section spacing is 32px on desktop and 28px on phones. Existing wrapper and section margins do not accumulate.
- All existing home section identities, custom shelves, source widgets, deferred feeds, visibility choices and saved ordering are retained.
- Palette and presentation previews stay local until saved. Switching to another theme restores that theme's existing appearance.

## Motion and media

| Interaction | Morpher behavior |
| --- | --- |
| Press / hover | 100ms / 150ms |
| Menus and dialogs | 250ms entrance / 150ms exit |
| Sheets | 400ms entrance / 350ms exit |
| Desktop rail | 250ms width and content-offset change |
| Media expansion | 300ms from the thumbnail / 200ms return |

The app-level lightbox remains compatible with existing callers. Items can additionally specify `kind`, `poster`, `width` and `height`. Opening options can supply `trigger` for focus restoration and `source` for the visible media rectangle.

Images, comments, direct-message attachments, post media, saved media, profile galleries and explicit detail-cover actions share the viewer. Animated formats retain original bytes; video-backed GIFs loop muted and inline, support pause/play, and pause their preview while the viewer is open.

The viewer supports wheel zoom, double-click zoom, pinch, pan, keyboard gallery navigation and touch swipes. Gallery or dismissal swipes are accepted only at normal zoom. Off-screen or removed source elements use a fade/scale fallback. Toolbar controls retain their DOM identity during loading and zoom; focus returns to the opening control after dismissal.

OS and app reduced-motion settings suppress decorative transitions. Existing download host checks and upload restrictions remain in force.

## Coverage and verification

Coverage includes anime, manga, novels, search/discovery, details, media playback/reading, custom sources, extensions, communities, messages, notifications, profiles, libraries, calendar, recommendations, playlists, tier lists, statistics, downloads/offline, settings, admin, translation, watchrooms and public/status/authentication pages.

Verification on 25 November 2026:

- Focused theme, customization, startup, gesture, geometry and media focus tests.
- Browser checks at 360px, 390px, 768px, 1024px and 1440px: no horizontal overflow, no legacy sidebar, and card titles inside the artwork.
- Desktop rail expansion, mobile drawer dismissal, nested modal focus, image zoom, GIF pause/play, theme switching and reduced-motion checks.
- Both app and website frontend production builds.

Full project type checking has unrelated existing failures and is not represented as passing. Native package publication and website deployment are separate from this source change.

Home layout follow-up on 25 November 2026:

- 21 focused tests passed, including sparse reading grids and nine-card poster rows; the new layout component also passed its isolated TypeScript check.
- Isolated browser checks used the real home customization, hero, episode, resume and poster components with local fixture data. All 36 combinations of anime/manga/novel, classic/refreshed mobile appearance and 360/390/768/1024/1440/1920px widths fit without hero scrolling or document/grid overflow.
- Checked saved shelves, density changes, dynamic card counts, theme-switch cleanup, fixed feed rows and a cinematic hero with a 320px minimum. Single and populated reading cards both measured 376px at a 1440px viewport.
- App and website frontend production builds passed. No deployment or publication was performed.
