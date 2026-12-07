-- Opt-in, revocable recap snapshots. Never grant public access to raw history.
CREATE TABLE public.wrapped_shares (
  user_id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  poster_path text CHECK (
    poster_path IS NULL OR poster_path LIKE user_id::text || '/wrapped/2026/%'
  ),
  snapshot jsonb NOT NULL CHECK (
    jsonb_typeof(snapshot) = 'object' AND snapshot @> '{"version":1}'::jsonb
    AND octet_length(snapshot::text) <= 100000
  ),
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.wrapped_shares ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.wrapped_shares FROM anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.wrapped_shares TO authenticated;
CREATE POLICY "Registered users manage their own Wrapped snapshot"
ON public.wrapped_shares FOR ALL TO authenticated
USING (auth.uid() = user_id AND NOT coalesce((auth.jwt()->>'is_anonymous')::boolean, false))
WITH CHECK (auth.uid() = user_id AND NOT coalesce((auth.jwt()->>'is_anonymous')::boolean, false));

-- Resolve the current username at read time, so renamed/reassigned usernames
-- cannot keep pointing to a previous account's snapshot.
CREATE FUNCTION public.get_wrapped_share(p_username text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = pg_catalog, public AS $$
  SELECT s.snapshot FROM public.wrapped_shares s
  JOIN public.profiles p ON p.user_id = s.user_id
  WHERE lower(p.username) = lower(p_username)
  LIMIT 1;
$$;
REVOKE ALL ON FUNCTION public.get_wrapped_share(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_wrapped_share(text) TO anon, authenticated;
