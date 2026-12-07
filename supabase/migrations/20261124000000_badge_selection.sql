-- Badge switching is independent of the one-time unlock reward.
-- Apply this migration before shipping the collection's Equip badge action.
BEGIN;

ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS preferred_badge_key text;
COMMENT ON COLUMN public.profiles.preferred_badge_key IS
  'Explicitly equipped badge. Automatic refreshes retain it only while it is unlocked.';
-- Keep both fields behind ownership-checked RPCs and the existing column update grants.
REVOKE UPDATE (preferred_badge_key, featured_badge_key) ON public.profiles FROM anon, authenticated;

CREATE OR REPLACE FUNCTION public.set_featured_badge(p_badge_key text)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_is_admin boolean;
  v_is_moderator boolean;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'authentication required' USING ERRCODE = 'insufficient_privilege';
  END IF;

  SELECT COALESCE(is_admin, false) OR COALESCE(role = 'admin', false),
         COALESCE(is_moderator, false) OR COALESCE(role = 'moderator', false)
  INTO v_is_admin, v_is_moderator
  FROM public.profiles WHERE user_id = v_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user not found' USING ERRCODE = 'no_data_found';
  END IF;

  IF p_badge_key IS NULL OR NOT (
    EXISTS (SELECT 1 FROM public.user_badges WHERE user_id = v_user_id AND badge_key = p_badge_key)
    OR (p_badge_key = 'admin' AND v_is_admin)
    OR (p_badge_key = 'mod' AND v_is_moderator AND NOT v_is_admin)
  ) THEN
    RAISE EXCEPTION 'Badge not unlocked' USING ERRCODE = 'insufficient_privilege';
  END IF;

  UPDATE public.profiles SET preferred_badge_key = p_badge_key, featured_badge_key = p_badge_key
  WHERE user_id = v_user_id;
  RETURN p_badge_key;
END;
$$;
REVOKE ALL ON FUNCTION public.set_featured_badge(text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_featured_badge(text) TO authenticated;

-- Retain the existing rarity/animation ranking for users without a valid explicit choice.
CREATE OR REPLACE FUNCTION public.recompute_featured_badge(p_user_id uuid)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_featured text;
  v_is_admin boolean;
  v_is_moderator boolean;
  v_badges text[];
  v_badge record;
  v_rarity_order int;
  v_best_rarity int := 999;
  v_best_animated boolean := false;
  v_best_key text := null;
BEGIN
  -- Permission: own profile or staff
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'authentication required';
  END IF;
  IF auth.uid() <> p_user_id THEN
    -- Check staff
    SELECT COALESCE(is_admin, false) OR COALESCE(role = 'admin', false),
           COALESCE(is_moderator, false) OR COALESCE(role = 'moderator', false)
    INTO v_is_admin, v_is_moderator
    FROM profiles WHERE user_id = auth.uid();
    IF NOT COALESCE(v_is_admin, false) AND NOT COALESCE(v_is_moderator, false) THEN
      RAISE EXCEPTION 'permission denied';
    END IF;
  END IF;

  -- Serialize automatic refreshes with explicit equips, including role-only staff badges.
  SELECT preferred_badge_key,
         COALESCE(is_admin, false) OR COALESCE(role = 'admin', false),
         COALESCE(is_moderator, false) OR COALESCE(role = 'moderator', false)
  INTO v_featured, v_is_admin, v_is_moderator
  FROM profiles WHERE user_id = p_user_id FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target user not found' USING ERRCODE = 'no_data_found';
  END IF;

  -- Gather stored badges
  SELECT array_agg(badge_key) INTO v_badges
  FROM user_badges
  WHERE user_id = p_user_id;

  -- Add derived role badges (admin/mod), matching resolveBadges in the client.
  v_badges := COALESCE(v_badges, ARRAY[]::text[]);
  IF COALESCE(v_is_admin, false) THEN
    v_badges := array_append(v_badges, 'admin');
  ELSIF COALESCE(v_is_moderator, false) THEN
    v_badges := array_append(v_badges, 'mod');
  END IF;

  IF v_featured = ANY(v_badges) THEN
    UPDATE profiles SET featured_badge_key = v_featured WHERE user_id = p_user_id;
    RETURN v_featured;
  END IF;

  IF array_length(v_badges, 1) IS NULL OR array_length(v_badges, 1) = 0 THEN
    -- No badges → null
    UPDATE profiles SET featured_badge_key = NULL, preferred_badge_key = NULL WHERE user_id = p_user_id;
    RETURN NULL;
  END IF;

  -- Pick the best badge: rarity (mythic=0..common=4) > animated > alphabetical.
  -- Hard-coded badge rarities (sync with badges.ts RARITY_ORDER):
  FOR v_badge IN
    SELECT
      earned.key,
      CASE earned.key
        WHEN 'beta-tester' THEN 3
        WHEN 'catalog-star' THEN 0
        WHEN 'celestial-scribe' THEN 0
        WHEN 'reading-star' THEN 1
        WHEN 'grand-archivist' THEN 1
        WHEN 'watch-star' THEN 2
        WHEN 'inkbound-scholar' THEN 2
        WHEN 'genre-star' THEN 3
        WHEN 'discussion-star' THEN 3
        WHEN 'scroll-keeper' THEN 3
        -- Mythic (0)
        WHEN 'owner' THEN 0
        WHEN 'omniscient' THEN 0
        WHEN 'legend' THEN 0
        WHEN 'og' THEN 0
        WHEN 'bound-dragon-crystal-abyssal' THEN 0
        -- Legendary (1)
        WHEN 'admin' THEN 1
        WHEN 'developer' THEN 1
        WHEN 'premium-ultra' THEN 1
        WHEN 'millennium' THEN 1
        WHEN 'completionist' THEN 1
        WHEN 'diamond' THEN 1
        WHEN 'dragon-crystal-abyssal' THEN 1
        WHEN 'badge-of-valor-temporal-rift' THEN 1
        -- Epic (2)
        WHEN 'mod' THEN 2
        WHEN 'partner' THEN 2
        WHEN 'premium-pro' THEN 2
        WHEN 'explorer' THEN 2
        WHEN 'reputation' THEN 2
        WHEN 'binge-lord' THEN 2
        WHEN 'tastemaker' THEN 2
        WHEN 'manga-sage' THEN 2
        WHEN 'trendsetter' THEN 2
        WHEN 'mithril' THEN 2
        WHEN 'hero-coin' THEN 2
        WHEN 'labyrinth-token' THEN 2
        WHEN 'dragonbone-stamps' THEN 2
        -- Rare (3)
        WHEN 'booster' THEN 3
        WHEN 'premium-go' THEN 3
        WHEN 'centurion' THEN 3
        WHEN 'harem' THEN 3
        WHEN 'action' THEN 3
        WHEN 'isekai' THEN 3
        WHEN 'romance' THEN 3
        WHEN 'critic' THEN 3
        WHEN 'doomer' THEN 3
        WHEN 'guild-coin' THEN 3
        WHEN 'dream-token' THEN 3
        WHEN 'challenger-coin' THEN 3
        WHEN 'gold-sheaf-ticket' THEN 3
        -- Common (4)
        ELSE 4
      END AS rarity_order,
      CASE earned.key
        WHEN 'booster' THEN true
        WHEN 'premium-pro' THEN true
        WHEN 'premium-ultra' THEN true
        WHEN 'millennium' THEN true
        WHEN 'omniscient' THEN true
        WHEN 'completionist' THEN true
        WHEN 'legend' THEN true
        WHEN 'diamond' THEN true
        WHEN 'dragon-crystal-abyssal' THEN true
        WHEN 'bound-dragon-crystal-abyssal' THEN true
        WHEN 'badge-of-valor-temporal-rift' THEN true
        ELSE false
      END AS animated
    FROM unnest(v_badges) AS earned(key)
  LOOP
    v_rarity_order := v_badge.rarity_order;
    IF v_rarity_order < v_best_rarity THEN
      v_best_rarity := v_rarity_order;
      v_best_animated := v_badge.animated;
      v_best_key := v_badge.key;
    ELSIF v_rarity_order = v_best_rarity THEN
      IF v_badge.animated AND NOT v_best_animated THEN
        v_best_animated := true;
        v_best_key := v_badge.key;
      ELSIF v_badge.animated = v_best_animated AND v_badge.key < v_best_key THEN
        v_best_key := v_badge.key;
      END IF;
    END IF;
  END LOOP;

  -- Store the result
  UPDATE profiles SET featured_badge_key = v_best_key, preferred_badge_key = NULL WHERE user_id = p_user_id;
  RETURN v_best_key;
END;
$$;
REVOKE ALL ON FUNCTION public.recompute_featured_badge(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.recompute_featured_badge(uuid) TO authenticated;

-- Equipping at first unlock now saves the same persistent preference.
-- Claiming still acknowledges a reward once; changing badges never reclaims it.
CREATE OR REPLACE FUNCTION public.claim_badge_reward(p_reward_id uuid, p_equip boolean DEFAULT false)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE reward public.badge_rewards;
BEGIN
  SELECT * INTO reward FROM public.badge_rewards WHERE id = p_reward_id AND user_id = auth.uid() FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Reward not found' USING ERRCODE = 'insufficient_privilege'; END IF;
  IF reward.seen_at IS NOT NULL THEN RETURN; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.user_badges WHERE id = reward.badge_id AND user_id = auth.uid()) THEN
    RAISE EXCEPTION 'Badge no longer owned';
  END IF;
  IF p_equip THEN PERFORM public.set_featured_badge(reward.badge_key); END IF;
  UPDATE public.badge_rewards SET seen_at = now() WHERE id = reward.id;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_badge_reward(uuid, boolean) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.claim_badge_reward(uuid, boolean) TO authenticated;

COMMIT;
