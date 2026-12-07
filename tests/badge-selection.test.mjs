import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';

const member = '00000000-0000-4000-8000-000000000001';
const other = '00000000-0000-4000-8000-000000000002';
const staff = '00000000-0000-4000-8000-000000000003';

test('unlocked badges can be equipped again without losing ownership or reward history', async (suite) => {
  const db = new PGlite();
  const login = (id) => db.query("SELECT set_config('request.jwt.claim.sub', $1, false)", [id]);
  const equip = (key) => db.query('SELECT set_featured_badge($1) AS badge', [key]);
  const refresh = (id = member) => db.query('SELECT recompute_featured_badge($1) AS badge', [id]);
  const selection = async (id = member) => (await db.query(
    'SELECT featured_badge_key, preferred_badge_key FROM profiles WHERE user_id = $1', [id]
  )).rows[0];
  const reset = async () => {
    await db.exec(`RESET ROLE;
      TRUNCATE badge_rewards, user_badges, profiles;
      INSERT INTO profiles(user_id) VALUES ('${member}'), ('${other}'), ('${staff}');
      INSERT INTO user_badges(user_id, badge_key) VALUES
        ('${member}', 'og'), ('${member}', 'binge-lord'), ('${other}', 'catalog-star');`);
    await login(member);
  };
  try {
    await db.exec(`
      CREATE ROLE anon; CREATE ROLE authenticated;
      CREATE SCHEMA auth; GRANT USAGE ON SCHEMA auth TO PUBLIC;
      CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
        SELECT nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      CREATE TABLE profiles(user_id uuid PRIMARY KEY, is_admin boolean DEFAULT false,
        is_moderator boolean DEFAULT false, role text, featured_badge_key text, bio text);
      CREATE TABLE user_badges(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid,
        badge_key text, UNIQUE(user_id, badge_key));
      CREATE TABLE badge_rewards(id uuid PRIMARY KEY DEFAULT gen_random_uuid(), user_id uuid,
        badge_id uuid REFERENCES user_badges(id) ON DELETE CASCADE, badge_key text, seen_at timestamptz);
      CREATE TABLE watch_history(user_id uuid);
      GRANT SELECT ON profiles TO authenticated;
      GRANT UPDATE(bio) ON profiles TO authenticated;
    `);
    const previous = readFileSync(new URL('../supabase/migrations/20261029000001_activity_genre_and_star_badges.sql', import.meta.url), 'utf8');
    await db.exec(previous.slice(previous.indexOf('CREATE OR REPLACE FUNCTION public.recompute_featured_badge(')));
    await reset();
    // Reproduce the original problem: the next refresh overwrites a chosen owned badge.
    await db.query('UPDATE profiles SET featured_badge_key = $1 WHERE user_id = $2', ['binge-lord', member]);
    assert.equal((await refresh()).rows[0].badge, 'og');
    await db.exec(readFileSync(new URL('../supabase/migrations/20261124000000_badge_selection.sql', import.meta.url), 'utf8'));
    await db.exec(`CREATE FUNCTION test_watch_badges() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN PERFORM recompute_featured_badge(NEW.user_id); RETURN NEW; END $$;
      CREATE TRIGGER watch_badges AFTER INSERT ON watch_history FOR EACH ROW EXECUTE FUNCTION test_watch_badges();`);

    await suite.test('a lower-rarity choice survives refreshes, another unlock, and a watch save', async () => {
      await reset();
      assert.equal((await equip('binge-lord')).rows[0].badge, 'binge-lord');
      await db.query('INSERT INTO user_badges(user_id, badge_key) VALUES ($1, $2)', [member, 'bound-dragon-crystal-abyssal']);
      assert.equal((await refresh()).rows[0].badge, 'binge-lord');
      await db.query('INSERT INTO watch_history(user_id) VALUES ($1)', [member]);
      assert.deepEqual(await selection(), { featured_badge_key: 'binge-lord', preferred_badge_key: 'binge-lord' });
      await equip('og');
      assert.equal((await refresh()).rows[0].badge, 'og');
    });

    await suite.test('unowned badges, another account\'s grants, and missing authentication are rejected', async () => {
      await reset();
      for (const key of ['catalog-star', 'owner', 'admin', 'mod', '', null]) {
        await assert.rejects(equip(key), /Badge not unlocked/);
      }
      assert.deepEqual(await selection(), { featured_badge_key: null, preferred_badge_key: null });
      await login('');
      await assert.rejects(equip('og'), /authentication required/);
      await login('00000000-0000-4000-8000-000000000099');
      await assert.rejects(equip('og'), /Target user not found/);
    });

    await suite.test('role-only staff badges follow the same admin and moderator hierarchy as the UI', async () => {
      await reset();
      await db.query("UPDATE profiles SET role = 'admin' WHERE user_id = $1", [staff]);
      await login(staff);
      await equip('admin');
      assert.equal((await refresh(staff)).rows[0].badge, 'admin');
      await assert.rejects(equip('mod'), /Badge not unlocked/);
      await db.query("UPDATE profiles SET role = 'moderator' WHERE user_id = $1", [staff]);
      assert.equal((await refresh(staff)).rows[0].badge, 'mod');
      assert.equal((await selection(staff)).preferred_badge_key, null);
      await equip('mod');
      await db.query("UPDATE profiles SET role = 'user' WHERE user_id = $1", [staff]);
      assert.equal((await refresh(staff)).rows[0].badge, null);
      await assert.rejects(equip('mod'), /Badge not unlocked/);
    });

    await suite.test('revoked choices clear and automatic rarity and animation ranking stays intact', async () => {
      await reset();
      await equip('binge-lord');
      await db.query('DELETE FROM user_badges WHERE user_id = $1 AND badge_key = $2', [member, 'binge-lord']);
      assert.equal((await refresh()).rows[0].badge, 'og');
      assert.equal((await selection()).preferred_badge_key, null);
      await db.query('INSERT INTO user_badges(user_id, badge_key) VALUES ($1, $2)', [member, 'bound-dragon-crystal-abyssal']);
      assert.equal((await refresh()).rows[0].badge, 'bound-dragon-crystal-abyssal');
      await db.query('DELETE FROM user_badges WHERE user_id = $1', [member]);
      assert.equal((await refresh()).rows[0].badge, null);
      assert.deepEqual(await selection(), { featured_badge_key: null, preferred_badge_key: null });
      await db.query("INSERT INTO user_badges(user_id, badge_key) VALUES ($1, 'millennium'), ($1, 'centurion')", [member]);
      assert.equal((await refresh()).rows[0].badge, 'millennium');
      await assert.rejects(refresh(other), /permission denied/);
    });

    await suite.test('first-unlock equips persist, and switching after keeping a reward preserves its acknowledgement', async () => {
      await reset();
      await db.exec(`INSERT INTO badge_rewards(user_id, badge_id, badge_key)
        SELECT user_id, id, badge_key FROM user_badges;`);
      const reward = (await db.query("SELECT id FROM badge_rewards WHERE user_id = $1 AND badge_key = 'binge-lord'", [member])).rows[0];
      const kept = (await db.query("SELECT id FROM badge_rewards WHERE user_id = $1 AND badge_key = 'og'", [member])).rows[0];
      await login(other);
      await assert.rejects(db.query('SELECT claim_badge_reward($1, true)', [reward.id]), /Reward not found/);
      await login(member);
      await db.query('SELECT claim_badge_reward($1, true)', [reward.id]);
      assert.equal((await refresh()).rows[0].badge, 'binge-lord');
      await db.query('SELECT claim_badge_reward($1, false)', [kept.id]);
      const acknowledged = (await db.query('SELECT id, seen_at FROM badge_rewards WHERE user_id = $1 ORDER BY id', [member])).rows;
      assert.ok(acknowledged.every(row => row.seen_at != null));
      await equip('og');
      await db.query('SELECT claim_badge_reward($1, true)', [reward.id]);
      assert.equal((await refresh()).rows[0].badge, 'og');
      assert.deepEqual((await db.query('SELECT id, seen_at FROM badge_rewards WHERE user_id = $1 ORDER BY id', [member])).rows, acknowledged);
      assert.equal((await selection(other)).featured_badge_key, null);
    });

    await suite.test('authenticated RPC access never grants direct writes to protected selection fields', async () => {
      await reset();
      await db.exec('SET ROLE anon');
      await assert.rejects(equip('og'), /permission denied/);
      await db.exec('RESET ROLE; SET ROLE authenticated');
      await equip('binge-lord');
      for (const column of ['preferred_badge_key', 'featured_badge_key']) {
        await assert.rejects(db.query(`UPDATE profiles SET ${column} = 'owner' WHERE user_id = $1`, [member]), /permission denied/);
      }
      await db.exec('RESET ROLE');
      assert.equal((await selection()).featured_badge_key, 'binge-lord');
      assert.equal((await selection(other)).featured_badge_key, null);
    });
  } finally {
    await db.close();
  }
});
