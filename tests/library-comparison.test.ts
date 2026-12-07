import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const migration = readFileSync(new URL('../supabase/migrations/20261206030000_library_comparison.sql', import.meta.url), 'utf8');
const previewMigration = readFileSync(new URL('../supabase/migrations/20261207000000_library_comparison_preview.sql', import.meta.url), 'utf8');
const account = (n: number) => 'ab000000-0000-4000-8000-' + String(n).padStart(12, '0');

test('comparison works without anime_metadata and enforces library visibility for direct requests', async () => {
  const db = new PGlite();
  const [viewer, friend, follower, discover, hidden, privateProfile, outgoingBlock, incomingBlock, banned, empty, adultOnly] =
    Array.from({ length: 11 }, (_, index) => account(index + 1));
  async function signIn(userId: string) {
    await db.exec('RESET ROLE');
    await db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [userId]);
    await db.exec('SET ROLE authenticated');
  }
  const people = async (mode: string, time?: string, id?: string) =>
    (await db.query<{ user_id: string; banner_url: string | null; created_at: Date }>(
      'SELECT user_id, banner_url, created_at FROM public.list_library_comparison_people($1, $2, $3)', [mode, time ?? null, id ?? null],
    )).rows;
  const titles = async (id: string, kind: string, filter: string, time?: string, row?: string) =>
    (await db.query<{ row_id: string; title: string; status: string; viewer_status: string | null; updated_at: Date; poster: string | null }>(
      'SELECT * FROM public.get_library_comparison_titles($1, $2, $3, $4, $5)', [id, kind, filter, time ?? null, row ?? null],
    )).rows;
  const preview = async (id: string) => (await db.query<{
    result: {
      counts: { kind: string; shared_count: number; new_count: number }[];
      titles: { kind: string; media_id: string; title: string; poster: string | null }[];
    };
  }>('SELECT public.get_library_comparison_preview($1) AS result', [id])).rows[0].result;

  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS
        $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      CREATE TABLE public.profiles (
        user_id uuid PRIMARY KEY, username text, display_name text, avatar_url text, banner_url text,
        is_public boolean DEFAULT true, show_watchlist boolean DEFAULT true, is_banned boolean DEFAULT false,
        created_at timestamptz DEFAULT '2025-01-01'
      );
      CREATE TABLE public.user_blocks (blocker_id uuid, blocked_id uuid, PRIMARY KEY (blocker_id, blocked_id));
      CREATE TABLE public.user_follows (follower_id uuid, following_id uuid, PRIMARY KEY (follower_id, following_id));
      CREATE TABLE public.watchlist (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
        anime_id text NOT NULL, anime_name text NOT NULL, anime_poster text, status text,
        anilist_id integer, mal_id integer, updated_at timestamptz NOT NULL DEFAULT '2025-01-01',
        UNIQUE (user_id, anime_id)
      );
      CREATE TABLE public.manga_readlist (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid NOT NULL,
        manga_id text NOT NULL, manga_title text NOT NULL, manga_poster text, status text NOT NULL, format text,
        anilist_id integer, mal_id integer, updated_at timestamptz NOT NULL DEFAULT '2025-01-01',
        last_chapter_number integer, last_page_index integer,
        UNIQUE (user_id, manga_id)
      );
      CREATE TABLE public.content_items (
        tatakai_id uuid PRIMARY KEY DEFAULT gen_random_uuid(), anilist_id integer UNIQUE, mal_id integer,
        title_english text, title_romaji text, cover_image_large text, cover_image_medium text, format text,
        adult_category text, is_adult boolean DEFAULT false, is_hidden boolean DEFAULT false
      );
    `);
    // Only the canonical content graph exists in this deployment.
    await db.exec(`
      CREATE FUNCTION public.list_library_comparison_people(text, timestamptz, uuid)
      RETURNS TABLE (user_id uuid, username text, display_name text, avatar_url text, created_at timestamptz)
      LANGUAGE sql AS $$ SELECT NULL::uuid, NULL::text, NULL::text, NULL::text, NULL::timestamptz WHERE false $$;
    `);
    await db.exec(migration);
    await db.exec(migration);
    await db.exec(previewMigration);
    await db.exec(previewMigration);
    await db.query('INSERT INTO profiles (user_id) SELECT unnest($1::uuid[])',
      [[viewer, friend, follower, discover, hidden, privateProfile, outgoingBlock, incomingBlock, banned, empty, adultOnly]]);
    await db.query('UPDATE profiles SET show_watchlist = false WHERE user_id = $1', [hidden]);
    await db.query("UPDATE profiles SET banner_url = 'https://images.example/profile.webp' WHERE user_id IN ($1, $2)", [friend, hidden]);
    await db.query('UPDATE profiles SET is_public = false WHERE user_id = $1', [privateProfile]);
    await db.query('UPDATE profiles SET is_banned = true WHERE user_id = $1', [banned]);
    await db.query('INSERT INTO user_follows VALUES ($1, $2), ($3, $1)', [viewer, friend, follower]);
    await db.query('INSERT INTO user_blocks VALUES ($1, $2), ($3, $1)', [viewer, outgoingBlock, incomingBlock]);
    await db.query(`INSERT INTO watchlist (user_id,anime_id,anime_name,status)
      SELECT unnest($1::uuid[]), '2', 'Visible catalog title', 'watching'`,
      [[follower, discover, hidden, privateProfile, outgoingBlock, incomingBlock, banned]]);
    await db.query(`INSERT INTO content_items (anilist_id, mal_id, format, cover_image_large, adult_category) VALUES
      (40, 140, 'TV', 'https://images.example/40.webp', NULL), (88, 188, 'TV', NULL, 'explicit')`);
    await db.query(`INSERT INTO watchlist (user_id,anime_id,anime_name,status,mal_id) VALUES
      ($1, 'anilist:40', 'Shared anime', 'completed', 140),
      ($2, 'mal:140', 'Shared anime', 'watching', NULL),
      ($2, '88', 'Adult anime', 'completed', NULL),
      ($3, '88', 'Adult anime', 'completed', NULL)`, [viewer, friend, adultOnly]);
    await db.query(`INSERT INTO watchlist (user_id,anime_id,anime_name,status)
      SELECT $1, 'legacy-' || n, 'Legacy ' || n, 'plan_to_watch' FROM generate_series(1, 25) n`, [friend]);
    await db.query(`INSERT INTO manga_readlist (user_id,manga_id,manga_title,status,format,last_chapter_number,last_page_index) VALUES
      ($1, '51', 'Manga alias', 'reading', 'manga', 17, 5),
      ($2, 'anilist:51', 'Manga alias', 'completed', NULL, NULL, NULL),
      ($2, '56', 'Novel', 'plan_to_read', 'novel', NULL, NULL)`, [viewer, friend]);

    await db.exec('SET ROLE anon');
    await expect(people('discover')).rejects.toMatchObject({ code: '42501' });
    await expect(titles(friend, 'anime', 'all')).rejects.toMatchObject({ code: '42501' });
    await expect(preview(friend)).rejects.toMatchObject({ code: '42501' });
    await signIn(viewer);
    expect((await people('friends')).map(row => row.user_id)).toEqual([follower, friend]);
    expect((await people('friends')).find(row => row.user_id === friend)?.banner_url).toBe('https://images.example/profile.webp');
    expect((await people('discover')).map(row => row.user_id)).toEqual([discover]);
    await expect(db.query('SELECT * FROM public.library_comparison_entries($1, NULL)', [friend])).rejects.toMatchObject({ code: '42501' });
    for (const id of [viewer, hidden, privateProfile, outgoingBlock, incomingBlock, banned]) {
      await expect(titles(id, 'anime', 'all')).rejects.toMatchObject({ code: '42501' });
      await expect(preview(id)).rejects.toMatchObject({ code: '42501' });
    }
    const initialPreview = await preview(friend);
    expect(initialPreview.counts).toEqual([
      { kind: 'anime', shared_count: 1, new_count: 25 },
      { kind: 'manga', shared_count: 1, new_count: 0 },
      { kind: 'novel', shared_count: 0, new_count: 1 },
    ]);
    expect(initialPreview.titles).toHaveLength(2);
    expect(initialPreview.titles.map(row => row.title).sort()).toEqual(['Manga alias', 'Shared anime']);
    expect((await preview(discover)).counts[0]).toEqual({ kind: 'anime', shared_count: 0, new_count: 1 });
    expect((await preview(discover)).titles[0].title).toBe('Visible catalog title');
    expect((await preview(empty)).counts.every(row => row.new_count === 0 && row.shared_count === 0)).toBe(true);
    expect((await preview(empty)).titles).toEqual([]);
    await expect(db.query('SELECT * FROM public.library_comparison_matches($1, $2, NULL)', [viewer, friend]))
      .rejects.toMatchObject({ code: '42501' });
    await expect(titles(friend, 'anime', 'invalid')).rejects.toMatchObject({ code: '22023' });
    expect(await titles(friend, 'anime', 'shared')).toMatchObject([{
      title: 'Shared anime', status: 'watching', viewer_status: 'completed', poster: 'https://images.example/40.webp',
    }]);
    expect(await titles(friend, 'manga', 'shared')).toMatchObject([{ title: 'Manga alias', viewer_status: 'reading' }]);
    expect(await titles(friend, 'novel', 'new')).toMatchObject([{ title: 'Novel', viewer_status: null }]);
    const page = await titles(friend, 'anime', 'new');
    expect(page).toHaveLength(24);
    expect(page[0].poster).toBeNull();
    const last = page.at(-1)!;
    const more = await titles(friend, 'anime', 'new', last.updated_at.toISOString(), last.row_id);
    expect(more).toHaveLength(1);
    expect(page.map(row => row.row_id)).not.toContain(more[0].row_id);
    const profileCursor = (await people('discover'))[0];
    expect(await people('discover', profileCursor.created_at.toISOString(), profileCursor.user_id)).toEqual([]);

    await db.exec('RESET ROLE');
    await db.query("INSERT INTO watchlist (user_id,anime_id,anime_name,status) VALUES ($1, 'anilist:40', 'Duplicate alias', 'watching')", [friend]);
    await signIn(viewer);
    expect((await preview(friend)).counts).toEqual(initialPreview.counts);
    await db.exec('RESET ROLE');
    await db.query("INSERT INTO watchlist (user_id,anime_id,anime_name,status) VALUES ($1, 'legacy-1', 'Legacy 1', 'plan_to_watch')", [viewer]);
    await signIn(viewer);
    expect((await preview(friend)).counts[0]).toEqual({ kind: 'anime', shared_count: 2, new_count: 24 });
    expect((await titles(friend, 'anime', 'shared')).length).toBe(2);
    await db.exec('RESET ROLE');
    await db.query("INSERT INTO manga_readlist (user_id,manga_id,manga_title,status) VALUES ($1, '51', 'Manga alias', 'plan_to_read') ON CONFLICT (user_id,manga_id) DO NOTHING", [viewer]);
    expect((await db.query("SELECT status,last_chapter_number,last_page_index FROM manga_readlist WHERE user_id = $1 AND manga_id = '51'", [viewer])).rows)
      .toEqual([{ status: 'reading', last_chapter_number: 17, last_page_index: 5 }]);
    await db.query('UPDATE profiles SET show_watchlist = false WHERE user_id = $1', [friend]);
    await signIn(viewer);
    await expect(titles(friend, 'anime', 'shared')).rejects.toMatchObject({ code: '42501' });
    await expect(preview(friend)).rejects.toMatchObject({ code: '42501' });
    expect((await people('friends')).map(row => row.user_id)).toEqual([follower]);
    await signIn(banned);
    await expect(titles(discover, 'anime', 'all')).rejects.toMatchObject({ code: '42501' });
    expect(await people('discover')).toEqual([]);
  } finally {
    await db.close();
  }
}, 30000);
