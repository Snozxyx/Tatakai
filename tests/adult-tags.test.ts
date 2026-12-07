import { afterEach, expect, test } from 'bun:test';
import { confirmAdultMode, disableAdultMode, requestAdultMode } from '../src/lib/adultMode';
import { getMangaTagOptions, searchMangaTags } from '../src/core/content/manga-tag-search';
import { getPornhwaTagOptions, searchPornhwaTags } from '../src/core/content/pornhwa-tag-search';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; disableAdultMode(); });
const enableAdult = () => { requestAdultMode(); confirmAdultMode(); };
const taxonomy = [
  { id: 1, name: 'Fantasy', type: 'genre', synonyms: [] },
  { id: 2, name: 'Fantasy', type: 'chapter', synonyms: [] },
  { id: 3, name: 'Romance', type: 'genre', synonyms: [] },
  { id: 4, name: 'Blonde', type: 'character', synonyms: [] },
];

test('ordinary AniList and MangaBaka tags remain selectable in Adult Mode', async () => {
  enableAdult();
  globalThis.fetch = (async input => String(input).includes('/mapping/mangabaka/tags')
    ? Response.json({ data: [{ id: 3, name: 'Fantasy', name_path: 'Theme > Fantasy', content_rating: 'safe', is_spoiler: false }] })
    : Response.json({ data: { MediaTagCollection: [{ id: 1, name: 'Romance', isAdult: false }, { id: 2, name: 'Sexual Content', isAdult: true }] } })) as typeof fetch;
  expect((await getMangaTagOptions('anilist')).map(tag => tag.name)).toEqual(['Romance', 'Sexual Content']);
  expect((await getMangaTagOptions('mangabaka')).map(tag => tag.name)).toEqual(['Fantasy']);

  let variables: any;
  globalThis.fetch = (async (_input, init) => {
    variables = JSON.parse(String(init?.body)).variables;
    return Response.json({ data: { Page: { pageInfo: { hasNextPage: false, total: 2 }, media: [
      { id: 12, title: { english: 'Adult fixture' }, isAdult: true },
      { id: 13, title: { english: 'SFW fixture' }, isAdult: false },
    ] } } });
  }) as typeof fetch;
  const result = await searchMangaTags('', 1, 24, { tags: ['Romance'], tagSource: 'anilist', adult: true });
  expect(variables.tags).toEqual(['Romance']);
  expect(result.results.map(row => row.id)).toEqual(['12']);
});

test('PornhwaDB tags preserve genre, chapter and character choices with distinct duplicate names', async () => {
  enableAdult();
  globalThis.fetch = (async () => Response.json({ success: true, data: taxonomy })) as typeof fetch;
  const options = await getPornhwaTagOptions();
  expect(options.map(tag => [tag.id, tag.name, tag.category])).toEqual([
    [1, 'Fantasy (genre)', 'Genres'], [2, 'Fantasy (chapter)', 'Chapter tags'],
    [3, 'Romance', 'Genres'], [4, 'Blonde', 'Character tags'],
  ]);
});

test('PornhwaDB tag search sends exact tag IDs and retains canonical identities and pagination', async () => {
  enableAdult();
  const urls: URL[] = [];
  globalThis.fetch = (async input => {
    const url = new URL(String(input), 'https://fixture.invalid'); urls.push(url);
    return Response.json({ success: true, data: url.pathname.endsWith('/tags') ? taxonomy : {
      media: [{ tatakaiId: 'canonical-fixture', titleRomaji: 'Fixture', genres: [], sourceIds: { pornhwadb: '137' }, chapters: 42 }],
      pageInfo: { total: 100, currentPage: 2, hasNextPage: true },
    } });
  }) as typeof fetch;
  const result = await searchMangaTags('', 2, 24, { tags: ['Fantasy (chapter)', 'Blonde'], tagSource: 'pornhwadb', genre: 'Romance', adult: true });
  const search = urls.find(url => url.pathname.endsWith('/search'))!;
  expect(search.searchParams.get('source')).toBe('pornhwadb');
  expect(search.searchParams.get('tagIds')).toBe('2,4');
  expect(search.searchParams.get('genre')).toBe('Romance');
  expect(search.searchParams.get('page')).toBe('2');
  expect(result.results[0].id).toBe('canonical-fixture');
  expect(result.results[0].providerSource).toBe('PornhwaDB');
  expect(result.total).toBe(100); expect(result.hasNextPage).toBe(true);
});

test('PornhwaDB taxonomy and search stay gated when Adult Mode is disabled', async () => {
  disableAdultMode();
  globalThis.fetch = (() => { throw new Error('No adult request should run'); }) as typeof fetch;
  expect(await getMangaTagOptions('pornhwadb')).toEqual([]);
  await expect(searchPornhwaTags('', 1, 24, [1], {})).rejects.toThrow('Enable Adult Mode');
});
