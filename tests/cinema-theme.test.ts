import { expect, test } from 'bun:test';
import path from 'node:path';
import { resolveAppThemePresentation, showCinemaChrome } from '../src/lib/appThemePresentation';
import { normalizeThemeSelection, resolveThemeSelection } from '../src/lib/themeSelection';
import { readThemeForSplash } from '../desktop/services/theme-bridge.cjs';

test('Cinema resolves as an opt-in dark presentation, including custom descendants', () => {
  const definitions = { 'custom:screen': { name: 'Screen', baseTheme: 'cinema' } };
  const choice = normalizeThemeSelection({ mode: 'system', theme: 'morpher', darkTheme: 'custom:screen', lightTheme: 'light-minimal' });
  expect(resolveAppThemePresentation(resolveThemeSelection(choice, true), definitions)).toBe('cinema');
  expect(resolveAppThemePresentation(resolveThemeSelection(choice, false), definitions)).toBe('tatakai');
  expect(resolveAppThemePresentation(choice.theme, definitions)).toBe('morpher');
  expect(resolveAppThemePresentation(normalizeThemeSelection(null).theme)).toBe('tatakai');
});

test('Cinema chrome is shared by browsing, reading catalogs and the library', () => {
  for (const route of ['/browse', '/genre', '/genre/sci-fi', '/anime/item', '/watch/item', '/adult/anime', '/adult/genre', '/adult/watch/item', '/manga', '/manga/item', '/manga/discover', '/novel', '/novel/item', '/adult/novel/genre/fantasy', '/watchlist', '/search', '/x/test/anime/watch/item/1/']) {
    expect(showCinemaChrome(route, false)).toBe(true);
  }
  for (const route of ['/welcome', '/auth', '/manga/read/item', '/novel/read/item', '/adult/novel/read/item', '/x/test/manga/read/item/1', '/isshoni/room/fixture']) {
    expect(showCinemaChrome(route, true)).toBe(false);
  }
  expect(showCinemaChrome('/', true)).toBe(true);
  expect(showCinemaChrome('/', false)).toBe(false);
});

test('Electron accepts Cinema as a persisted splash theme', () => {
  const app = { getPath: () => '/fixture' };
  const fs = { existsSync: () => true, readFileSync: () => JSON.stringify({ theme: 'cinema', background: '0 0% 2%', primary: '0 0% 98%' }) };
  expect(readThemeForSplash(app, fs, path).theme).toBe('cinema');
});
