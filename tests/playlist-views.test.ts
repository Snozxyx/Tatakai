import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

test('playlist views respect visibility and preserve the edit timestamp', async () => {
  const db = new PGlite();
  const owner = 'e0000000-0000-4000-8000-000000000001';
  const publicId = 'e0000000-0000-4000-8000-000000000002';
  const privateId = 'e0000000-0000-4000-8000-000000000003';
  try {
    await db.exec(`
      CREATE ROLE anon;
      CREATE ROLE authenticated;
      CREATE SCHEMA auth;
      CREATE FUNCTION auth.uid() RETURNS uuid
      LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      CREATE TABLE public.playlists (
        id uuid PRIMARY KEY, user_id uuid NOT NULL, name text NOT NULL, is_public boolean NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT '2000-01-01'
      );
      CREATE TABLE public.playlist_collaborators (playlist_id uuid NOT NULL, user_id uuid NOT NULL);
      INSERT INTO public.playlists (id, user_id, name, is_public) VALUES
        ('${publicId}', '${owner}', 'Public playlist', true),
        ('${privateId}', '${owner}', 'Private playlist', false);
    `);
    const schema = readFileSync(new URL('../supabase/migrations/20260923120000_unify_comments.sql', import.meta.url), 'utf8');
    const policy = schema.match(/CREATE OR REPLACE FUNCTION public\.can_view_playlist\(pid text\)[\s\S]*?\$\$;/);
    expect(policy).not.toBeNull();
    await db.exec(policy![0]);
    await db.exec(readFileSync(new URL('../supabase/migrations/20261206020000_playlist_views.sql', import.meta.url), 'utf8'));
    await db.exec(`
      CREATE TRIGGER trigger_update_playlists_updated_at
        BEFORE UPDATE ON public.playlists FOR EACH ROW EXECUTE FUNCTION public.update_playlists_updated_at();
      SET ROLE anon;
    `);
    const record = async (id: string) => {
      const result = await db.query<{ count: number | null }>('SELECT public.record_playlist_view($1) AS count', [id]);
      const count = result.rows[0].count;
      return count === null ? null : Number(count);
    };
    expect(await record(publicId)).toBe(1);
    expect(await record(publicId)).toBe(2);
    expect(await record(privateId)).toBeNull();
    await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '${owner}', false); SET ROLE authenticated;`);
    expect(await record(privateId)).toBe(1);
    await db.exec('RESET ROLE');
    expect((await db.query(`SELECT views_count::int AS views, updated_at = '2000-01-01'::timestamptz AS same_time
      FROM public.playlists ORDER BY id`)).rows).toEqual([{ views: 2, same_time: true }, { views: 1, same_time: true }]);
    await db.query('UPDATE public.playlists SET name = $1 WHERE id = $2', ['Edited', publicId]);
    expect((await db.query(`SELECT updated_at > '2000-01-01'::timestamptz AS advanced FROM public.playlists WHERE id = $1`, [publicId])).rows)
      .toEqual([{ advanced: true }]);
  } finally {
    await db.close();
  }
}, 30000);
