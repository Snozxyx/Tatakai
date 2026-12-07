ALTER TABLE public.profiles DROP CONSTRAINT IF EXISTS profiles_preferred_manga_language_check;
ALTER TABLE public.profiles ADD CONSTRAINT profiles_preferred_manga_language_check
  CHECK (preferred_manga_language IN ('auto', 'en', 'jp', 'kr', 'zh', 'es', 'es-ES', 'es-419', 'pt', 'pt-BR'));
