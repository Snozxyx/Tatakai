CREATE INDEX IF NOT EXISTS idx_playlist_items_anime_playlist
  ON public.playlist_items (anime_id, playlist_id);

CREATE INDEX IF NOT EXISTS idx_public_tier_list_items
  ON public.tier_lists USING gin (items jsonb_path_ops)
  WHERE is_public IS TRUE;

CREATE INDEX IF NOT EXISTS idx_approved_forum_posts_recency
  ON public.forum_posts (created_at DESC, id DESC)
  WHERE is_approved IS TRUE AND is_deleted IS NOT TRUE;

-- Invoker functions expose the existing row types so PostgREST can apply
-- projection and cursor pagination. Table visibility policies still apply.
CREATE OR REPLACE FUNCTION public.related_title_tier_lists(p_collection_refs text[])
RETURNS SETOF public.tier_lists
LANGUAGE sql STABLE SECURITY INVOKER
AS $$
  SELECT list.*
  FROM public.tier_lists AS list
  JOIN (
    SELECT DISTINCT matched.id
    FROM unnest(p_collection_refs) AS refs(ref)
    JOIN public.tier_lists AS matched
      ON matched.is_public IS TRUE
      AND matched.items @> jsonb_build_array(jsonb_build_object('anime_id', refs.ref))
  ) AS matches ON matches.id = list.id;
$$;

CREATE OR REPLACE FUNCTION public.related_title_posts(
  p_media_kind text,
  p_media_ids text[],
  p_title_names text[],
  p_include_nsfw boolean DEFAULT false
)
RETURNS SETOF public.forum_posts
LANGUAGE sql STABLE SECURITY INVOKER
AS $$
  WITH patterns AS (
    SELECT
      CASE WHEN left(name, 1) ~ '[A-Za-z0-9]' THEN '(^|[^[:alnum:]_])' ELSE '' END
      || regexp_replace(name, $special$([\\.^$|(){}\[\]*+?])$special$, $literal$\\\1$literal$, 'g')
      || CASE WHEN right(name, 1) ~ '[A-Za-z0-9]' THEN '($|[^[:alnum:]_])' ELSE '' END AS pattern
    FROM (SELECT DISTINCT btrim(name) AS name FROM unnest(p_title_names) AS names(name)) AS terms
    WHERE name <> ''
  )
  SELECT post.*
  FROM public.forum_posts AS post
  WHERE post.is_approved IS TRUE
    AND post.is_deleted IS NOT TRUE
    AND (p_include_nsfw IS TRUE OR post.is_nsfw IS NOT TRUE)
    AND (
      (post.anime_id = ANY(p_media_ids)
        AND p_media_kind = CASE lower(post.metadata->>'media_type')
          WHEN 'manga' THEN 'manga'
          WHEN 'manhwa' THEN 'manga'
          WHEN 'manhua' THEN 'manga'
          WHEN 'comic' THEN 'manga'
          WHEN 'comics' THEN 'manga'
          WHEN '' THEN 'anime'
          ELSE COALESCE(lower(post.metadata->>'media_type'), 'anime')
        END)
      OR EXISTS (
        SELECT FROM patterns WHERE post.title ~* pattern OR post.content ~* pattern
      )
    );
$$;

REVOKE ALL ON FUNCTION public.related_title_tier_lists(text[]) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.related_title_posts(text, text[], text[], boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.related_title_tier_lists(text[]) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.related_title_posts(text, text[], text[], boolean) TO anon, authenticated;
