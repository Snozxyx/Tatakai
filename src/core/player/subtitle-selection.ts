import { normalizeMediaLanguage, preferredSubtitleTrack } from '@/lib/mediaLanguage';
import { getSubtitleSelectionKey } from './subtitle-core.js';

type Subtitle = {
  url: string;
  originalUrl?: string;
  lang: string;
  label?: string;
  default?: boolean;
  forced?: boolean;
};

export function uniqueSubtitleTracks<T extends Subtitle>(tracks: readonly T[]): T[] {
  const seen = new Set<string>();
  return tracks.filter(track => {
    const id = track.originalUrl || track.url;
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });
}

export function resolveSubtitleSelection(
  tracks: readonly Subtitle[], choice: string, preference: string, appLanguage: string,
): string {
  if (choice === 'off' || choice.startsWith('internal:')) return choice;
  const explicit = tracks.findIndex((track, index) => getSubtitleSelectionKey(track, index) === choice ||
    choice === `${track.lang === 'custom' ? 'custom' : 'sub'}:${track.url}`);
  if (explicit >= 0) return getSubtitleSelectionKey(tracks[explicit], explicit);
  const language = !/^(?:sub|custom):/.test(choice) && (choice === 'auto' || normalizeMediaLanguage(choice)) ? choice : preference;
  const selected = preferredSubtitleTrack(tracks, language, appLanguage);
  return selected ? getSubtitleSelectionKey(selected, tracks.indexOf(selected)) : language;
}

export function applySubtitleTextTracks(video: HTMLVideoElement, selection: string, appLanguage: string) {
  const tracks = Array.from(video.textTracks).filter(track => track.kind === 'subtitles' || track.kind === 'captions');
  const elements = Array.from(video.querySelectorAll('track'));
  const element = elements.find(track => track.dataset.subtitleSelection === selection);
  const managed = /^(?:sub|custom|internal):/.test(selection);
  const selected = element?.track ?? (managed || selection === 'off' ? undefined :
    preferredSubtitleTrack(tracks.filter(track => !elements.some(node => node.track === track)), selection, appLanguage));
  for (const track of tracks) {
    if (track !== selected && track.mode !== 'disabled') track.mode = 'disabled';
  }
  if (selected && selected.mode !== 'hidden') selected.mode = 'hidden';
}
