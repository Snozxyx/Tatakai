ALTER TABLE public.playlists ADD COLUMN IF NOT EXISTS views_count bigint NOT NULL DEFAULT 0;

CREATE OR REPLACE FUNCTION public.update_playlists_updated_at()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  IF TG_OP = 'UPDATE' THEN
    -- Viewing a playlist should not move it to the top of recently edited lists.
    IF NEW.views_count IS DISTINCT FROM OLD.views_count
      AND (to_jsonb(NEW) - 'views_count') IS NOT DISTINCT FROM (to_jsonb(OLD) - 'views_count') THEN
      RETURN NEW;
    END IF;
    NEW.updated_at = now();
  END IF;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.record_playlist_view(p_playlist_id uuid)
RETURNS bigint
LANGUAGE sql SECURITY DEFINER
SET search_path = ''
AS $$
  UPDATE public.playlists AS playlist
  SET views_count = playlist.views_count + 1
  WHERE playlist.id = p_playlist_id
    AND public.can_view_playlist(playlist.id::text)
  RETURNING playlist.views_count;
$$;

REVOKE ALL ON FUNCTION public.record_playlist_view(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_playlist_view(uuid) TO anon, authenticated;
