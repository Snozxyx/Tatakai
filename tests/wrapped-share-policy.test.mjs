import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

test('Wrapped snapshots enforce ownership, registered accounts, opt-in access and revocation', async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE SCHEMA auth;
      CREATE TABLE auth.users(id uuid PRIMARY KEY);
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql AS $$ SELECT nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      CREATE FUNCTION auth.jwt() RETURNS jsonb LANGUAGE sql AS $$ SELECT coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
      GRANT USAGE ON SCHEMA public,auth TO anon,authenticated;
      GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO anon,authenticated;
      CREATE TABLE public.profiles(user_id uuid, username text);
      INSERT INTO auth.users VALUES ('00000000-0000-0000-0000-000000000001'),('00000000-0000-0000-0000-000000000002');
      INSERT INTO profiles VALUES ('00000000-0000-0000-0000-000000000001','alice');
    `);
    await db.exec(await readFile(new URL('../supabase/migrations/20261207040000_wrapped_shares.sql',import.meta.url),'utf8'));
    await db.exec(`SET ROLE authenticated; SET request.jwt.claim.sub='00000000-0000-0000-0000-000000000001'; SET request.jwt.claims='{"is_anonymous":false}';`);
    await assert.rejects(db.exec(`INSERT INTO wrapped_shares(user_id,snapshot) VALUES ('00000000-0000-0000-0000-000000000002','{"version":1}')`));
    await db.exec(`INSERT INTO wrapped_shares(user_id,snapshot) VALUES ('00000000-0000-0000-0000-000000000001','{"version":1,"data":{"name":"Alice"}}')`);
    await db.exec(`SET request.jwt.claims='{"is_anonymous":true}';`);
    assert.equal((await db.query('SELECT * FROM wrapped_shares')).rows.length,0);
    await db.exec('RESET ROLE; SET ROLE anon;');
    await assert.rejects(db.query('SELECT * FROM wrapped_shares'));
    assert.equal((await db.query(`SELECT get_wrapped_share('ALICE') AS recap`)).rows[0].recap.data.name,'Alice');
    assert.equal((await db.query(`SELECT get_wrapped_share('bob') AS recap`)).rows[0].recap,null);
    await db.exec(`RESET ROLE; UPDATE profiles SET username='alice2';`);
    assert.equal((await db.query(`SELECT get_wrapped_share('alice') AS recap`)).rows[0].recap,null);
    await db.exec(`SET ROLE authenticated; SET request.jwt.claims='{"is_anonymous":false}'; DELETE FROM wrapped_shares WHERE user_id=auth.uid(); SET ROLE anon;`);
    assert.equal((await db.query(`SELECT get_wrapped_share('alice2') AS recap`)).rows[0].recap,null);
  } finally {await db.close();}
});
