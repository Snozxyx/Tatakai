const ALIASES: Record<string, string> = {
  eng: 'en', english: 'en', jpn: 'ja', jp: 'ja', japanese: 'ja',
  spa: 'es', spanish: 'es', espanol: 'es', castellano: 'es-ES', 'castilian spanish': 'es-ES',
  'es-la': 'es-419', 'es-latam': 'es-419', latino: 'es-419', latam: 'es-419',
  'latin american spanish': 'es-419', 'espanol latino': 'es-419',
  por: 'pt', portuguese: 'pt', portugues: 'pt', 'brazilian portuguese': 'pt-BR',
  'portugues brasil': 'pt-BR', 'portugues brasileiro': 'pt-BR', 'portugues br': 'pt-BR',
  fra: 'fr', fre: 'fr', french: 'fr', deu: 'de', ger: 'de', german: 'de',
  ara: 'ar', arabic: 'ar', hin: 'hi', hindi: 'hi', ita: 'it', italian: 'it',
  rus: 'ru', russian: 'ru', kor: 'ko', kr: 'ko', korean: 'ko', zho: 'zh', chi: 'zh', chinese: 'zh',
  tam: 'ta', tamil: 'ta', tel: 'te', telugu: 'te', mal: 'ml', malayalam: 'ml',
  tha: 'th', thai: 'th', ind: 'id', indonesian: 'id', vie: 'vi', vietnamese: 'vi',
  tur: 'tr', turkish: 'tr', nld: 'nl', dut: 'nl', dutch: 'nl', pol: 'pl', polish: 'pl',
};
const alias = (value: string) => Object.prototype.hasOwnProperty.call(ALIASES, value) ? ALIASES[value] : '';

export const PILOT_MEDIA_LANGUAGES = ['es-ES', 'es-419', 'pt-BR'] as const;

export function normalizeMediaLanguage(raw?: string | null): string {
  const value = typeof raw === 'string' ? raw.trim().toLowerCase().normalize('NFD').replace(/\p{Diacritic}/gu, '').replace(/_/g, '-') : '';
  if (!value || value === 'unknown' || value === 'und' || value === 'auto' || value === 'off') return '';
  if (alias(value)) return alias(value);
  if (/\b(?:es[- ]?(?:419|la|latam)|latino|latin american)\b/.test(value)) return 'es-419';
  if (/\b(?:es-es|castellano|castilian)\b|\b(?:spanish|espanol)\s*\((?:spain|espana)\)/.test(value)) return 'es-ES';
  if (/\b(?:pt-br|brazilian portuguese)\b|\b(?:portuguese|portugues)\s*\((?:brazil|brasil)\)/.test(value)) return 'pt-BR';
  if (/^[a-z]{2,3}(?:-[a-z]{4})?(?:-(?:[a-z]{2}|\d{3}))?$/.test(value)) {
    try { return Intl.getCanonicalLocales(value)[0] ?? ''; } catch { return ''; }
  }
  return value.split(/[^a-z]+/).map(alias).find(Boolean) || '';
}

export function mediaLanguageLabel(locale: string, displayLocale?: string): string {
  try { return new Intl.DisplayNames([displayLocale || 'en'], { type: 'language' }).of(locale) ?? locale; }
  catch { return locale; }
}

/** Regional preferences accept an unspecified base language. A sibling region is a distinct track. */
export function mediaLanguageScore(raw: string | null | undefined, preference: string | null | undefined): number {
  const actual = normalizeMediaLanguage(raw);
  const wanted = normalizeMediaLanguage(preference);
  if (!actual || !wanted) return 0;
  if (actual === wanted) return 2;
  if (actual.startsWith(wanted + '-') || wanted.startsWith(actual + '-')) return 1;
  return 0;
}

type LanguageTrack = { lang?: string; language?: string; label?: string; default?: boolean; forced?: boolean };

export function trackMediaLanguage(track: LanguageTrack): string {
  const actual = normalizeMediaLanguage(track.lang || track.language);
  const label = normalizeMediaLanguage(track.label);
  return actual ? label.startsWith(actual + '-') ? label : actual : label;
}

export function isSupplementalSubtitle(track: Pick<LanguageTrack, 'label' | 'forced'>): boolean {
  return track.forced === true || /\b(?:signs?|songs?|forced|signs only|sdh|cc|dubtitles|closed captions?)\b/i.test(track.label ?? '');
}

export function preferredAudioTrack<T extends LanguageTrack>(tracks: readonly T[], preference: string): T | undefined {
  return tracks.find(track => mediaLanguageScore(trackMediaLanguage(track), preference) === 2) ??
    tracks.find(track => mediaLanguageScore(trackMediaLanguage(track), preference) === 1);
}

export function preferredSubtitleTrack<T extends LanguageTrack>(tracks: readonly T[], preference: string, appLanguage: string): T | undefined {
  if (preference === 'off') return;
  const full = tracks.filter(track => !track.forced && !/\b(?:signs?|songs?|forced|dubtitles)\b/i.test(track.label ?? ''))
    .sort((left, right) => Number(isSupplementalSubtitle(left)) - Number(isSupplementalSubtitle(right)));
  return preferredAudioTrack(full, preference === 'auto' ? appLanguage : preference) ??
    preferredAudioTrack(full, 'en') ?? full.find(track => track.default) ?? full[0];
}
