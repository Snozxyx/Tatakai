BEGIN;

-- Comparison deliberately uses its own visibility checks. Other features may
-- have broader SELECT policies on the underlying library and profile tables.
CREATE OR REPLACE FUNCTION public.library_comparison_can_view(p_viewer uuid, p_target uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  SELECT p_viewer IS NOT NULL AND p_viewer <> p_target
    AND EXISTS (SELECT FROM public.profiles p WHERE p.user_id = p_viewer AND p.is_banned IS NOT TRUE)
    AND EXISTS (
      SELECT FROM public.profiles p WHERE p.user_id = p_target
        AND p.is_public IS TRUE AND p.show_watchlist IS NOT FALSE AND p.is_banned IS NOT TRUE
    )
    AND NOT EXISTS (
      SELECT FROM public.user_blocks b
      WHERE (b.blocker_id, b.blocked_id) IN ((p_viewer, p_target), (p_target, p_viewer))
    );
$$;

CREATE OR REPLACE FUNCTION public.library_comparison_entries(p_user uuid, p_kind text)
RETURNS TABLE (
  row_id uuid, media_kind text, media_id text, title text, poster text,
  status text, format text, anilist_id integer, mal_id integer, catalog_id uuid,
  updated_at timestamptz
)
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  WITH entries AS (
    SELECT w.id, 'anime'::text AS kind, w.anime_id AS media_id, w.anime_name AS title,
      w.anime_poster AS poster, coalesce(w.status, 'plan_to_watch') AS status,
      NULL::text AS format, w.anilist_id, w.mal_id, w.updated_at
    FROM public.watchlist w
    WHERE w.user_id = p_user AND (p_kind IS NULL OR p_kind = 'anime')
    UNION ALL
    SELECT r.id, CASE WHEN r.format = 'novel' THEN 'novel' ELSE 'manga' END,
      r.manga_id, r.manga_title, r.manga_poster, r.status, r.format,
      r.anilist_id, r.mal_id, r.updated_at
    FROM public.manga_readlist r
    WHERE r.user_id = p_user
      AND (p_kind IS NULL OR (p_kind = 'novel' AND r.format = 'novel')
        OR (p_kind = 'manga' AND r.format IS DISTINCT FROM 'novel'))
  )
  SELECT e.id, e.kind, e.media_id,
    coalesce(nullif(btrim(e.title), ''), c.title_english, c.title_romaji, e.media_id),
    coalesce(c.cover_image_large, c.cover_image_medium,
      CASE WHEN c.tatakai_id IS NOT NULL THEN nullif(btrim(e.poster), '') END),
    e.status, e.format, coalesce(ids.anilist_id, c.anilist_id), coalesce(ids.mal_id, c.mal_id),
    c.tatakai_id, e.updated_at
  FROM entries e
  CROSS JOIN LATERAL (
    SELECT coalesce(nullif(e.anilist_id, 0), substring(lower(e.media_id) FROM '^(?:anilist:)?([0-9]{1,9})$')::integer) AS anilist_id,
      coalesce(nullif(e.mal_id, 0), substring(lower(e.media_id) FROM '^mal:([0-9]{1,9})$')::integer) AS mal_id,
      CASE WHEN e.media_id ~* '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' THEN e.media_id::uuid END AS catalog_id
  ) ids
  LEFT JOIN LATERAL (
    SELECT item.* FROM public.content_items item
    WHERE (item.tatakai_id = ids.catalog_id OR item.anilist_id = ids.anilist_id OR
      (item.mal_id = ids.mal_id
        AND (ids.anilist_id IS NULL OR item.anilist_id IS NULL OR item.anilist_id = ids.anilist_id)
        AND CASE
          WHEN e.kind = 'anime' THEN upper(item.format) IN ('TV', 'TV_SHORT', 'MOVIE', 'SPECIAL', 'OVA', 'ONA', 'MUSIC')
          WHEN e.kind = 'novel' THEN upper(item.format) IN ('NOVEL', 'LIGHT_NOVEL')
          ELSE upper(item.format) IN ('MANGA', 'ONE_SHOT', 'MANHWA', 'MANHUA', 'COMIC')
        END))
    ORDER BY (item.tatakai_id = ids.catalog_id) DESC NULLS LAST,
      (item.anilist_id = ids.anilist_id) DESC NULLS LAST, item.tatakai_id
    LIMIT 1
  ) c ON true
  WHERE c.adult_category IS NULL AND c.is_adult IS NOT TRUE AND c.is_hidden IS NOT TRUE
    AND e.media_id !~* '^pornhwadb:' AND btrim(e.media_id) NOT IN ('', '.', '..');
$$;

-- Recreate the function when upgrading from the result without a banner.
DROP FUNCTION IF EXISTS public.list_library_comparison_people(text, timestamptz, uuid);

CREATE FUNCTION public.list_library_comparison_people(
  p_mode text, p_after_created_at timestamptz DEFAULT NULL, p_after_user_id uuid DEFAULT NULL
)
RETURNS TABLE (user_id uuid, username text, display_name text, avatar_url text, banner_url text, created_at timestamptz)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
  SELECT p.user_id, p.username, p.display_name, p.avatar_url, p.banner_url, p.created_at
  FROM public.profiles p
  WHERE p_mode IN ('friends', 'discover')
    AND (p_after_created_at IS NULL OR (p.created_at, p.user_id) < (p_after_created_at, p_after_user_id))
    AND public.library_comparison_can_view(auth.uid(), p.user_id)
    AND (p_mode = 'friends') = EXISTS (
      SELECT FROM public.user_follows f
      WHERE (f.follower_id, f.following_id) IN ((auth.uid(), p.user_id), (p.user_id, auth.uid()))
    )
    AND EXISTS (SELECT FROM public.library_comparison_entries(p.user_id, NULL))
  ORDER BY p.created_at DESC, p.user_id DESC
  LIMIT 24;
$$;

CREATE OR REPLACE FUNCTION public.get_library_comparison_titles(
  p_target uuid, p_kind text, p_filter text,
  p_after_updated_at timestamptz DEFAULT NULL, p_after_row_id uuid DEFAULT NULL
)
RETURNS TABLE (
  row_id uuid, media_id text, title text, poster text, status text, viewer_status text,
  format text, anilist_id integer, mal_id integer, updated_at timestamptz
)
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT public.library_comparison_can_view(auth.uid(), p_target) THEN
    RAISE EXCEPTION 'Library unavailable' USING ERRCODE = '42501';
  END IF;
  IF p_kind IS NULL OR p_kind NOT IN ('anime', 'manga', 'novel')
      OR p_filter IS NULL OR p_filter NOT IN ('all', 'shared', 'new') THEN
    RAISE EXCEPTION 'Invalid comparison filter' USING ERRCODE = '22023';
  END IF;

  RETURN QUERY
  WITH mine AS MATERIALIZED (
    SELECT * FROM public.library_comparison_entries(auth.uid(), p_kind)
  ), other AS (
    SELECT DISTINCT ON (identity.match_key) e.*
    FROM public.library_comparison_entries(p_target, p_kind) e
    CROSS JOIN LATERAL (
      SELECT coalesce('catalog:' || e.catalog_id, 'anilist:' || e.anilist_id,
        'mal:' || e.mal_id, 'id:' || e.media_id) AS match_key
    ) identity
    ORDER BY identity.match_key, e.updated_at DESC, e.row_id DESC
  )
  SELECT o.row_id, o.media_id, o.title, o.poster, o.status, m.status, o.format,
    o.anilist_id, o.mal_id, o.updated_at
  FROM other o
  LEFT JOIN LATERAL (
    SELECT v.status FROM mine v
    WHERE v.media_id = o.media_id OR v.catalog_id = o.catalog_id OR v.anilist_id = o.anilist_id
      OR (v.mal_id = o.mal_id AND (v.anilist_id IS NULL OR o.anilist_id IS NULL))
    ORDER BY (v.media_id = o.media_id) DESC,
      (v.anilist_id = o.anilist_id) DESC NULLS LAST, v.updated_at DESC, v.row_id DESC
    LIMIT 1
  ) m ON true
  WHERE (p_filter = 'all' OR (p_filter = 'shared') = (m.status IS NOT NULL))
    AND (p_after_updated_at IS NULL OR (o.updated_at, o.row_id) < (p_after_updated_at, p_after_row_id))
  ORDER BY o.updated_at DESC, o.row_id DESC
  LIMIT 24;
END;
$$;

REVOKE ALL ON FUNCTION public.library_comparison_can_view(uuid, uuid),
  public.library_comparison_entries(uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.list_library_comparison_people(text, timestamptz, uuid),
  public.get_library_comparison_titles(uuid, text, text, timestamptz, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.list_library_comparison_people(text, timestamptz, uuid),
  public.get_library_comparison_titles(uuid, text, text, timestamptz, uuid) TO authenticated;

COMMIT;
