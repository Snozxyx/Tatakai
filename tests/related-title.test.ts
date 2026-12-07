import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { PGlite } from '@electric-sql/pglite';
import { createRelatedTitle, relatedCollectionRefs } from '../src/lib/relatedTitle';
import { relatedCollectionCursorFilter, relatedCollectionPage } from '../src/lib/relatedCollectionPage';

test('detail sections render inline in order and fall back independently when there are no matches', () => {
  const result = spawnSync(process.execPath, ['tests/fixtures/related-title-detail.tsx'], {
    cwd: process.cwd(), encoding: 'utf8', timeout: 20000,
  });
  if (result.status !== 0) throw new Error(result.stderr || result.stdout || String(result.error));
}, 25000);

test('catalog aliases map to each collection format and the cursor keeps undated playlists reachable', () => {
  const descriptor = { ids: ['anilist:77', 'mangabaka:31'], anilistId: 77, names: [' A+B ', 'a+b', 'Untitled', '作品名'] };
  const manga = createRelatedTitle({ ...descriptor, kind: 'manga' });
  expect(manga.names).toEqual(['A+B', '作品名']);
  expect(relatedCollectionRefs(manga)).toEqual(['manga:77', 'manga:anilist:77', 'manga:mangabaka:31']);
  expect(relatedCollectionRefs(createRelatedTitle({ ...descriptor, kind: 'novel' }))).toContain('novel:77');
  expect(relatedCollectionRefs(createRelatedTitle({ ...descriptor, kind: 'anime' }))).toContain('77');

  const rows = Array.from({ length: 7 }, (_, id) => ({ id: String(id), created_at: null }));
  const page = relatedCollectionPage(rows);
  expect(page.items).toHaveLength(6);
  expect(relatedCollectionCursorFilter(page.nextCursor!)).toBe('and(created_at.is.null,id.lt.5)');
  expect(relatedCollectionPage(rows.slice(0, 6)).nextCursor).toBeUndefined();
});

test('related title lookups respect type, literal mentions, visibility, deduplication, and pagination', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE TABLE playlist_items (anime_id text, playlist_id integer);
      CREATE TABLE tier_lists (id integer PRIMARY KEY, items jsonb, is_public boolean, readable boolean DEFAULT true);
      CREATE TABLE forum_posts (
        id integer PRIMARY KEY, anime_id text, metadata jsonb, title text, content text,
        is_approved boolean DEFAULT true, is_deleted boolean DEFAULT false, is_nsfw boolean,
        readable boolean DEFAULT true, created_at timestamptz DEFAULT '2026-12-01'
      );
      ALTER TABLE forum_posts ENABLE ROW LEVEL SECURITY;
      ALTER TABLE tier_lists ENABLE ROW LEVEL SECURITY;
      CREATE POLICY read_posts ON forum_posts FOR SELECT USING (readable);
      CREATE POLICY read_lists ON tier_lists FOR SELECT USING (readable);
      GRANT SELECT ON forum_posts, tier_lists TO anon, authenticated;
      INSERT INTO tier_lists VALUES
        (1, '[{"anime_id":"77"}]', true, true),
        (2, '[{"anime_id":"manga:77"},{"anime_id":"manga:anilist:77"}]', true, true),
        (3, '[{"anime_id":"novel:77"}]', true, true),
        (4, '[{"anime_id":"manga:77"}]', false, true),
        (5, '[{"anime_id":"manga:77"}]', true, false);
    `);
    await db.exec(readFileSync(new URL('../supabase/migrations/20261206010000_title_related.sql', import.meta.url), 'utf8'));

    const name = 'A+B [Story]? (100%_New). \\ Finale';
    const posts: [number, string | null, string | null, string, string][] = [
      [1, '77', null, 'Attached and mentioned', name],
      [2, '77', 'manhwa', 'Manga attachment', ''],
      [3, '77', 'novel', 'Novel attachment', ''],
      [4, null, null, 'Native title', '『作品名』を読みました'],
      [5, null, null, 'Near match', name.replace('+', 'X')],
      [6, null, null, 'Different punctuation', name.replace('%_', 'xy')],
      [7, null, null, 'Body mention', 'I liked ' + name.toUpperCase()],
      [8, 'anilist:77', 'anime', 'ID alias', ''],
      [9, null, null, name, ''],
      [10, '77', 'anime', 'Deleted', ''],
      [11, '77', 'anime', 'Pending', ''],
      [12, '77', 'anime', 'RLS hidden', ''],
      [13, '77', 'anime', 'NSFW', ''],
      [14, '77', 'character', 'Character attachment', ''],
      [15, null, null, 'K was good', ''],
    ];
    for (const [id, mediaId, kind, title, content] of posts) {
      await db.query('INSERT INTO forum_posts (id, anime_id, metadata, title, content) VALUES ($1, $2, $3, $4, $5)',
        [id, mediaId, kind && JSON.stringify({ media_type: kind }), title, content]);
    }
    await db.exec(`
      UPDATE forum_posts SET is_deleted = true WHERE id = 10;
      UPDATE forum_posts SET is_approved = false WHERE id = 11;
      UPDATE forum_posts SET readable = false WHERE id = 12;
      UPDATE forum_posts SET is_nsfw = true WHERE id = 13;
      SET ROLE authenticated;
    `);

    const selectPosts = 'SELECT id FROM public.related_title_posts($1, $2, $3, $4)';
    const animeArgs = ['anime', ['77', 'anilist:77'], [name, '作品名'], false];
    const first = await db.query(selectPosts + ' ORDER BY created_at DESC, id DESC LIMIT 4', animeArgs);
    expect(first.rows).toEqual([{ id: 9 }, { id: 8 }, { id: 7 }, { id: 4 }]);
    const second = await db.query(selectPosts + ' WHERE (created_at, id) < (\'2026-12-01\', $5) ORDER BY created_at DESC, id DESC LIMIT 4', [...animeArgs, 4]);
    expect(second.rows).toEqual([{ id: 1 }]);
    expect((await db.query(selectPosts, ['manga', ['77'], [], false])).rows).toEqual([{ id: 2 }]);
    expect((await db.query(selectPosts, ['novel', ['77'], [], false])).rows).toEqual([{ id: 3 }]);
    expect((await db.query(selectPosts, ['anime', [], ['K'], false])).rows).toEqual([{ id: 15 }]);
    expect((await db.query(selectPosts, ['anime', ['77'], [], true])).rows).toContainEqual({ id: 13 });

    const selectLists = 'SELECT id FROM public.related_title_tier_lists($1)';
    expect((await db.query(selectLists, [['manga:77', 'manga:anilist:77']])).rows).toEqual([{ id: 2 }]);
    await db.exec('SET ROLE anon');
    expect((await db.query(selectLists, [['novel:77']])).rows).toEqual([{ id: 3 }]);
  } finally {
    await db.close();
  }
}, 30000);
