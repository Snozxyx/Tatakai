import { expect, test } from 'bun:test';
import { resolveAppThemePresentation, showMorpherChrome, MORPHER_THEME_DEFAULTS } from '../src/lib/appThemePresentation';
import { EMPTY_CUSTOMIZATION, getThemeCustomization, getTargetCustomization, mergeCustomization } from '../src/lib/customization';
import { normalizeThemeSelection, resolveThemeSelection } from '../src/lib/themeSelection';
import { fitLightboxMedia, isVideoMedia, lightboxOriginTransform, lightboxSwipeAction, zoomLightbox } from '../src/lib/media/lightbox';
import { readThemeForSplash } from '../desktop/services/theme-bridge.cjs';
import path from 'node:path';

test('Morpher inherits through custom themes without changing other theme families or system choices', () => {
  const definitions = { 'custom:first': { name: 'First', baseTheme: 'morpher' }, 'custom:second': { name: 'Second', baseTheme: 'custom:first' } };
  expect(resolveAppThemePresentation('custom:second', definitions)).toBe('morpher');
  expect(resolveAppThemePresentation('cherry-blossom', definitions)).toBe('tatakai');
  expect(resolveAppThemePresentation('missing', definitions)).toBe('tatakai');
  expect(resolveAppThemePresentation('a', { a: { name: 'A', baseTheme: 'b' }, b: { name: 'B', baseTheme: 'a' } })).toBe('tatakai');
  const selection = normalizeThemeSelection({ theme: 'morpher', mode: 'system', lightTheme: 'light-minimal', darkTheme: 'morpher' });
  expect(resolveThemeSelection(selection, true)).toBe('morpher');
  expect(resolveThemeSelection(selection, false)).toBe('light-minimal');
  expect(selection.theme).toBe('morpher');
});

test('Morpher defaults provide desktop and mobile cards while existing and TV defaults remain intact', () => {
  expect(getThemeCustomization(EMPTY_CUSTOMIZATION, 'cherry-blossom')).toEqual({});
  expect(getTargetCustomization(EMPTY_CUSTOMIZATION, 'morpher', 'desktop').designs?.['morpher:poster']?.style?.width).toBe(172);
  expect(getTargetCustomization(EMPTY_CUSTOMIZATION, 'morpher', 'desktop').designs?.['morpher:poster']?.base).toBe('overlay');
  expect(getTargetCustomization(EMPTY_CUSTOMIZATION, 'morpher', 'mobile').designs?.['morpher:poster']?.style?.width).toBe(150);
  expect(getTargetCustomization(EMPTY_CUSTOMIZATION, 'morpher', 'tv')).toEqual({});
});

test('Saved Morpher section order, visibility, card choices and custom shelves override only their own defaults', () => {
  const settings = mergeCustomization(EMPTY_CUSTOMIZATION, {
    themes: {
      'cherry-blossom': { background: { type: 'solid', color: '#123456' } },
      morpher: {
        targets: {
          desktop: {
            activeDesign: 'personal',
            designs: { personal: { id: 'personal', name: 'Personal', base: 'overlay' } },
            pages: {
              anime: {
                order: ['continue-watching', 'spotlight'],
                sections: { spotlight: { visible: false } },
                customSections: { shelf: { id: 'shelf', title: 'My shelf', source: { kind: 'anime', filters: {} } } },
              },
            },
          },
        },
      },
    },
  });
  const resolved = getTargetCustomization(settings, 'morpher', 'desktop');
  expect(resolved.activeDesign).toBe('personal');
  expect(resolved.pages?.anime?.order).toEqual(['continue-watching', 'spotlight']);
  expect(resolved.pages?.anime?.sections?.spotlight?.visible).toBe(false);
  expect(resolved.pages?.anime?.customSections?.shelf?.title).toBe('My shelf');
  expect(getThemeCustomization(settings, 'cherry-blossom').background?.color).toBe('#123456');
  expect(MORPHER_THEME_DEFAULTS.targets?.desktop?.activeDesign).toBe('morpher:poster');
});

test('A custom theme based on Morpher keeps its personal palette and receives Morpher card defaults', () => {
  const settings = mergeCustomization(EMPTY_CUSTOMIZATION, { customThemes: { 'custom:reading': { name: 'Reading', baseTheme: 'morpher' } }, themes: { 'custom:reading': { palette: { primary: '120 40% 60%' } } } });
  const value = getThemeCustomization(settings, 'custom:reading');
  expect(value.palette?.primary).toBe('120 40% 60%');
  expect(value.targets?.mobile?.activeDesign).toBe('morpher:poster');
});

test('The catalog and social routes retain Morpher navigation while media workspaces keep their own chrome', () => {
  for (const route of ['/', '/browse', '/manga', '/novel', '/community', '/messages', '/profile', '/extensions', '/settings', '/admin', '/downloads', '/calendar', '/adult/manga']) expect(showMorpherChrome(route)).toBe(true);
  for (const route of ['/watch/1', '/manga/read/1', '/novel/read/1', '/adult/manga/read/1', '/x/toko/test/watch/1/2', '/x/toko/test/read/1/2', '/translate', '/auth', '/isshoni/room/abc']) expect(showMorpherChrome(route)).toBe(false);
});

test('Electron accepts a saved Morpher theme instead of falling back on the next launch', () => {
  const app = { getPath: () => '/fixture' };
  const fs = { existsSync: () => true, readFileSync: () => JSON.stringify({ theme: 'morpher', primary: '250 68% 69%', background: '220 5% 12%' }) };
  expect(readThemeForSplash(app, fs, path).theme).toBe('morpher');
});

test('GIF video URLs with query parameters use video playback while bitmap GIFs remain images', () => {
  expect(isVideoMedia({ url: 'https://media.example/clip.mp4?w=498&h=422', kind: 'gif' })).toBe(true);
  expect(isVideoMedia({ url: 'https://media.example/animation.webm', kind: 'gif' })).toBe(true);
  expect(isVideoMedia({ url: 'https://media.example/clip.gif' })).toBe(false);
  expect(isVideoMedia({ url: 'https://media.example/image.png' })).toBe(false);
});

test('Full-screen fitting preserves tall and wide image proportions on phone viewports', () => {
  expect(fitLightboxMedia({ width: 360, height: 600 }, 1200, 1800)).toEqual({ width: 360, height: 540 });
  expect(fitLightboxMedia({ width: 360, height: 600 }, 1800, 300)).toEqual({ width: 360, height: 60 });
  expect(fitLightboxMedia({ width: 360, height: 600 }, 0, 0)).toEqual({ width: 360, height: 600 });
});

test('The thumbnail origin is centered correctly and detached/off-screen triggers use a quiet fallback', () => {
  const bounds = { left: 20, top: 80, width: 400, height: 600 };
  const fitted = { width: 400, height: 600 };
  expect(lightboxOriginTransform({ left: 50, top: 100, width: 100, height: 150 }, bounds, fitted)).toEqual({ x: -120, y: -205, scaleX: .25, scaleY: .25, opacity: 0 });
  expect(lightboxOriginTransform({ left: 50, top: -200, width: 100, height: 100 }, bounds, fitted).scaleX).toBe(.98);
  expect(lightboxOriginTransform(null, bounds, fitted).opacity).toBe(0);
});

test('Zoom retains the cursor anchor, clamps at eight times and resets pan when returning to fit', () => {
  const result = zoomLightbox({ x: 0, y: 0, scale: 1 }, 2, 100, 50);
  expect(result).toEqual({ x: -100, y: -50, scale: 2 });
  expect(zoomLightbox(result, 20).scale).toBe(8);
  expect(zoomLightbox(result, .01)).toEqual({ x: 0, y: 0, scale: 1 });
});

test('Touch navigation requires deliberate travel and zoomed gestures never dismiss or change images', () => {
  expect(lightboxSwipeAction(-60, 4, 1, true)).toBe('next');
  expect(lightboxSwipeAction(60, 4, 1, true)).toBe('previous');
  expect(lightboxSwipeAction(2, 100, 1, true)).toBe('close');
  expect(lightboxSwipeAction(20, 20, 1, true)).toBe(null);
  expect(lightboxSwipeAction(60, 4, 1, false)).toBe(null);
  expect(lightboxSwipeAction(2, 100, 2, true)).toBe(null);
});
