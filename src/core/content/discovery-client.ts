import { resolveApiV3Base } from '@/lib/api/backendOrigin';
import { withLocaleHeaders } from '@/lib/api/localeHeaders';
import { getAdultMode } from '@/lib/adultMode';

export type DiscoveryMode = 'manga-image' | 'manga-panel' | 'story' | 'scene';
export interface DiscoveryMatch {
  id: string;
  title: string;
  type: 'anime' | 'manga';
  malId?: number;
  anilistId?: number;
  image?: string;
  url?: string;
  chapter?: number;
  page?: number;
  similarity?: number;
  episode?: number;
  seconds?: number;
  excerpt?: string;
}

export function discoveryMatchPath(match: DiscoveryMatch, adult: boolean) {
  const id = match.anilistId || (match.malId ? `mal:${match.malId}` : undefined);
  return id ? `${adult ? '/adult' : ''}/${match.type}/${id}` : undefined;
}

export async function apiDiscoverySearch(mode: DiscoveryMode, input: {
  file?: File;
  query: string;
  type: 'anime' | 'manga';
  animeId: string;
}, signal: AbortSignal): Promise<DiscoveryMatch[]> {
  let body: BodyInit;
  let headers = withLocaleHeaders({ 'X-Tatakai-Content-Mode': getAdultMode() });
  if (mode === 'manga-image' && input.file) {
    const form = new FormData();
    form.set('image', input.file);
    body = form;
  } else {
    headers = { ...headers, 'Content-Type': 'application/json' };
    body = JSON.stringify({ query: input.query, type: input.type, anilistId: input.animeId || undefined });
  }
  const response = await fetch(`${resolveApiV3Base()}/discovery/${mode}`, { method: 'POST', headers, body, signal });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.success || !Array.isArray(result.data)) {
    throw new Error(typeof result?.error === 'string' ? result.error : 'Discovery search is unavailable.');
  }
  return result.data;
}
