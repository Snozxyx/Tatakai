import { mediaLanguageLabel, normalizeMediaLanguage, PILOT_MEDIA_LANGUAGES } from './mediaLanguage';

/**
 * Shared language normalization helpers used by SourceLanguageTabs (Watch page)
 * and any other component that needs stable language keys from raw provider strings.
 */

/**
 * Converts a raw language string into a stable tab key.
 * Lowercases, trims whitespace, and replaces spaces with hyphens.
 *
 * Examples:
 *   "English Sub" → "english-sub"
 *   "Hindi"       → "hindi"
 *   " Japanese  " → "japanese"
 */
export function normalizeWatchLanguageKey(raw: string): string {
  const regional = PILOT_MEDIA_LANGUAGES.find(locale => locale === normalizeMediaLanguage(raw));
  if (regional) return regional;
  return raw.trim().toLowerCase().replace(/\s+/g, "-");
}

/**
 * Formats a raw language string into a human-readable label.
 * Trims surrounding whitespace and title-cases each word.
 *
 * Examples:
 *   "english sub" → "English Sub"
 *   "  hindi   "  → "Hindi"
 *   "ENGLISH DUB" → "English Dub"
 */
export function formatWatchLanguageLabel(raw: string): string {
  const locale = normalizeMediaLanguage(raw);
  if (locale && (/^[a-z]{2,3}(?:-[a-z0-9]+)?$/i.test(raw.trim()) || PILOT_MEDIA_LANGUAGES.some(region => region === locale))) {
    return mediaLanguageLabel(locale);
  }
  return raw
    .trim()
    .split(/\s+/)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase())
    .join(" ");
}

export function watchSourceAudioLanguage(source?: { audioLanguage?: string; language?: string | null } | null): string {
  const explicit = normalizeMediaLanguage(source?.audioLanguage);
  if (explicit) return explicit;
  const label = source?.language || '';
  if (/\b(?:sub|subbed|subtitled|subtitulado|legendado|vost)\b/i.test(label)) return '';
  return normalizeMediaLanguage(label);
}
