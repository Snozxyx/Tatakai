import { expect, test } from 'bun:test';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import { readFoldableViewport, resolveFoldableViewport, usableViewportRect, foldableSheetBounds } from '../src/lib/viewportSegments';
import { useFoldableViewport } from '../src/hooks/ui/useFoldableViewport';
import { foldableWatchColumns } from '../src/lib/foldableWatchLayout';

const bounds = { left: 0, top: 0, width: 1114, height: 720 };
const book = [{ left: 0, top: 0, width: 540, height: 720 }, { left: 574, top: 0, width: 540, height: 720 }];
const laptop = [{ left: 0, top: 0, width: 1114, height: 340 }, { left: 0, top: 374, width: 1114, height: 346 }];

test('detects book and tabletop segments regardless of array order or unequal pane size', () => {
  expect(resolveFoldableViewport([...book].reverse(), bounds)).toEqual({ axis: 'horizontal', primary: book[0], secondary: book[1] });
  expect(resolveFoldableViewport(laptop, bounds)?.axis).toBe('vertical');
  expect(resolveFoldableViewport([book[0], { ...book[1], left: 540, width: 574 }], bounds)?.axis).toBe('horizontal');
});

test('falls back for unsupported, flat, malformed, overlapping, or out-of-viewport segments', () => {
  for (const segments of [undefined, null, [], [bounds], [...book, bounds],
    [{ ...book[0], width: NaN }, book[1]], [book[0], { ...book[1], left: 530 }],
    [book[0], { ...book[1], top: 5 }], [book[0], { ...book[1], width: 700 }]]) {
    expect(resolveFoldableViewport(segments, bounds)).toBeNull();
  }
});

test('fullscreen media stays clear of hinges and clips to the visible viewport', () => {
  const fold = resolveFoldableViewport(book, bounds);
  expect(usableViewportRect(bounds, fold)).toEqual(book[0]);
  expect(usableViewportRect({ left: 50, top: 20, width: 1000, height: 420 }, fold)).toEqual({ left: 50, top: 20, width: 490, height: 420 });
  expect(usableViewportRect({ left: 600, top: 10, width: 400, height: 500 }, fold)).toEqual({ left: 600, top: 10, width: 400, height: 500 });
  expect(usableViewportRect(bounds, resolveFoldableViewport(laptop, bounds))).toEqual(laptop[0]);
  expect(usableViewportRect(bounds, null)).toBe(bounds);
  expect(foldableSheetBounds(null)).toBeUndefined();
});

test('watch columns align with the hinge after sidebar and page padding', () => {
  const fold = resolveFoldableViewport(book, bounds);
  expect(foldableWatchColumns(fold, { left: 128, top: 100, width: 970, height: 500 })).toEqual({ first: 400, second: 512, gap: 58 });
  expect(foldableWatchColumns(fold, { left: 300, top: 100, width: 798, height: 500 })).toBeNull();
  expect(foldableWatchColumns(resolveFoldableViewport(laptop, bounds), bounds)).toBeNull();
});

test('older visualViewport segment implementations and unavailable APIs degrade correctly', () => {
  const dom = new JSDOM('');
  const previous = globalThis.window;
  Object.defineProperties(dom.window, { innerWidth: { value: 1114 }, innerHeight: { value: 720 } });
  Object.assign(globalThis, { window: dom.window });
  try {
    expect(readFoldableViewport()).toBeNull();
    Object.defineProperty(dom.window, 'visualViewport', { value: { segments: book } });
    expect(readFoldableViewport()?.axis).toBe('horizontal');
  } finally { dom.window.close(); Object.assign(globalThis, { window: previous }); }
});

test('fold changes share one subscription, preserve mounted state, and clean up every listener', async () => {
  const dom = new JSDOM('<div id="app"></div>');
  const previous = { window: globalThis.window, document: globalThis.document, IS_REACT_ACT_ENVIRONMENT: globalThis.IS_REACT_ACT_ENVIRONMENT };
  Object.assign(globalThis, { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true });
  Object.defineProperties(dom.window, { innerWidth: { value: 1114 }, innerHeight: { value: 720 } });
  let segments: typeof book | null = null;
  Object.defineProperty(dom.window, 'viewport', { value: { get segments() { return segments; } } });
  const mediaListeners = new Set<() => void>();
  let mediaCount = 0;
  dom.window.matchMedia = (() => { mediaCount++; return {
    addEventListener: (_: string, fn: () => void) => mediaListeners.add(fn),
    removeEventListener: (_: string, fn: () => void) => mediaListeners.delete(fn),
  }; }) as typeof window.matchMedia;
  const root = createRoot(document.getElementById('app')!);
  let mounts = 0;
  function Consumer() {
    const fold = useFoldableViewport();
    const [episode] = React.useState(() => { mounts++; return 'Episode 4'; });
    return <span>{episode}:{fold?.axis ?? 'flat'}</span>;
  }
  try {
    await act(async () => root.render(<>{Array.from({ length: 100 }, (_, i) => <Consumer key={i} />)}</>));
    expect(mediaCount).toBe(2);
    expect(mediaListeners.size).toBe(1);
    for (const next of [book, laptop, null, book]) {
      await act(async () => { segments = next; window.dispatchEvent(new dom.window.Event('resize')); });
      expect([...document.querySelectorAll('span')].every(el => el.textContent === `Episode 4:${next === book ? 'horizontal' : next === laptop ? 'vertical' : 'flat'}`)).toBe(true);
    }
    expect(mounts).toBe(100);
    await act(async () => root.render(null));
    expect(mediaListeners.size).toBe(0);
    segments = null;
    await act(async () => root.render(<Consumer />));
    expect(document.querySelector('span')?.textContent).toBe('Episode 4:flat');
  } finally {
    await act(async () => root.unmount());
    expect(mediaListeners.size).toBe(0);
    dom.window.close(); Object.assign(globalThis, previous);
  }
});
