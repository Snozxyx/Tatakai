BEGIN;

-- Both RPCs apply the same kind-scoped identity, deduplication and status matching.
CREATE OR REPLACE FUNCTION public.library_comparison_matches(p_viewer uuid, p_target uuid, p_kind text)
RETURNS TABLE (
  row_id uuid, media_kind text, media_id text, title text, poster text,
  status text, viewer_status text, format text, anilist_id integer, mal_id integer,
  updated_at timestamptz
)
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $$
  WITH mine AS MATERIALIZED (
    SELECT * FROM public.library_comparison_entries(p_viewer, p_kind)
  ), other AS (
    SELECT DISTINCT ON (e.media_kind, identity.match_key) e.*
    FROM public.library_comparison_entries(p_target, p_kind) e
    CROSS JOIN LATERAL (
      SELECT coalesce('catalog:' || e.catalog_id, 'anilist:' || e.anilist_id,
        'mal:' || e.mal_id, 'id:' || e.media_id) AS match_key
    ) identity
    ORDER BY e.media_kind, identity.match_key, e.updated_at DESC, e.row_id DESC
  )
  SELECT o.row_id, o.media_kind, o.media_id, o.title, o.poster, o.status,
    m.status, o.format, o.anilist_id, o.mal_id, o.updated_at
  FROM other o
  LEFT JOIN LATERAL (
    SELECT v.status FROM mine v
    WHERE v.media_kind = o.media_kind AND (
      v.media_id = o.media_id OR v.catalog_id = o.catalog_id OR v.anilist_id = o.anilist_id
      OR (v.mal_id = o.mal_id AND (v.anilist_id IS NULL OR o.anilist_id IS NULL))
    )
    ORDER BY (v.media_id = o.media_id) DESC,
      (v.anilist_id = o.anilist_id) DESC NULLS LAST, v.updated_at DESC, v.row_id DESC
    LIMIT 1
  ) m ON true;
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
  SELECT m.row_id, m.media_id, m.title, m.poster, m.status, m.viewer_status,
    m.format, m.anilist_id, m.mal_id, m.updated_at
  FROM public.library_comparison_matches(auth.uid(), p_target, p_kind) m
  WHERE (p_filter = 'all' OR (p_filter = 'shared') = (m.viewer_status IS NOT NULL))
    AND (p_after_updated_at IS NULL OR (m.updated_at, m.row_id) < (p_after_updated_at, p_after_row_id))
  ORDER BY m.updated_at DESC, m.row_id DESC
  LIMIT 24;
END;
$$;

CREATE OR REPLACE FUNCTION public.get_library_comparison_preview(p_target uuid)
RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = pg_catalog, public AS $$
BEGIN
  IF NOT public.library_comparison_can_view(auth.uid(), p_target) THEN
    RAISE EXCEPTION 'Library unavailable' USING ERRCODE = '42501';
  END IF;

  RETURN (
    WITH matches AS MATERIALIZED (
      SELECT * FROM public.library_comparison_matches(auth.uid(), p_target, NULL)
    ), counts AS (
      SELECT k.kind, k.position, count(*) FILTER (WHERE m.viewer_status IS NOT NULL) AS shared_count,
        count(m.row_id) FILTER (WHERE m.viewer_status IS NULL) AS new_count
      FROM (VALUES ('anime', 1), ('manga', 2), ('novel', 3)) k(kind, position)
      LEFT JOIN matches m ON m.media_kind = k.kind
      GROUP BY k.kind, k.position
    ), sample AS (
      SELECT m.media_kind, m.media_id, m.title, m.poster, m.updated_at, m.row_id
      FROM matches m
      WHERE (m.viewer_status IS NOT NULL) = EXISTS (SELECT FROM counts c WHERE c.shared_count > 0)
      ORDER BY m.updated_at DESC, m.row_id DESC
      LIMIT 3
    )
    SELECT jsonb_build_object(
      'counts', (SELECT jsonb_agg(jsonb_build_object(
        'kind', c.kind, 'shared_count', c.shared_count, 'new_count', c.new_count
      ) ORDER BY c.position) FROM counts c),
      'titles', coalesce((SELECT jsonb_agg(jsonb_build_object(
        'kind', s.media_kind, 'media_id', s.media_id, 'title', s.title, 'poster', s.poster
      ) ORDER BY s.updated_at DESC, s.row_id DESC) FROM sample s), '[]'::jsonb)
    )
  );
END;
$$;

REVOKE ALL ON FUNCTION public.library_comparison_matches(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.get_library_comparison_preview(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_library_comparison_preview(uuid) TO authenticated;

COMMIT;
