# Foldable layouts

Tatakai adapts to available screen geometry rather than a device name. No hardware
dimensions or user-agent rules are assumed for “iPhone Duo”. Phone and tablet
navigation continue to use the existing live 768px breakpoint.

When a browser reports two aligned viewport segments:

- Catalogue and custom-extension watch pages place video, sources, and comments
  in the first pane and episodes in the second. Columns account for sidebar and
  page offsets and leave a gutter around the hinge. Very narrow panes stack in
  the first pane.
- The manga reader keeps pages, floating tools, navigation, settings, and comment
  sheets within the first pane. Its existing scroll anchor preserves the reading
  position as the pane changes size.
- The built-in mobile web player fits fullscreen video and controls inside a
  visible pane. It also clips against the visual viewport for zoom or keyboard
  offsets. Controls respond to the player width, including narrow panes inside
  a wide window.

The shared subscription responds to resize, orientation, segment media queries,
and device-posture changes. Folding changes geometry without changing component
keys or replacing the active player. Flat screens, unavailable APIs, and invalid
segment geometry keep the existing responsive layout.

Detection uses the current `window.viewport.segments` API, with a fallback to the
older `visualViewport.segments` shape. Segment support is browser-dependent;
see [Chrome's Viewport Segments API documentation](https://developer.chrome.com/blog/viewport-segments-api-shipped)
and [MDN's API reference](https://developer.mozilla.org/en-US/docs/Web/API/Viewport_segments_API).
No physical iPhone foldable or native AVPlayer acceptance is claimed by these checks.

## Verification

Run the focused unit and reader regression checks:

```powershell
bun test tests/foldable-viewport.test.tsx tests/mobile-viewport-store.test.tsx src/pages/manga/hooks/useReaderLayoutAnchor.test.ts tests/reader-window.test.tsx tests/reader-entry-loading.test.ts
```

For browser checks, install Playwright's Chromium and WebKit if needed, start the
local fixture server, and run the checker in another terminal:

```powershell
node node_modules/playwright/cli.js install chromium webkit
node node_modules/vite/bin/vite.js --config tests/fixtures/foldable-vite.config.mts --mode contributor
node scripts/check-foldable-layout.mjs
```

The fixture server disables file watching to avoid scanning sibling repositories
and local build caches. Restart it after editing application or fixture sources.

The checker exercises phone, tablet, breakpoint, and landscape sizes in Chromium
and WebKit. Chromium's actual emulated segments exercise book and tabletop
layouts, continuing video playback, reader scroll anchoring, and fullscreen
control bounds. WebKit exercises the unsupported-API fallback. The fixtures use
the production layout component, geometry helpers, styles, and reader anchor;
they do not perform live provider or native-player requests. JSON results and
screenshots are written to `artifacts/foldable-support`.

Validation on 24 November 2026: 19 focused tests and 25 browser checks passed.
The full frontend typecheck reported 136 diagnostics outside the changed files;
it is not a passing whole-project check.
