import { isAssScript, normalizeSubtitleToVtt, SubtitleFrameRateRequired } from './subtitle-utils';

export const SUBTITLE_FILE_TYPES = '.vtt,.srt,.ass,.ssa,.sub,.txt,.idx,.sup';

export type BitmapSubtitleSource = {
  url: string;
  format: 'pgs' | 'vobsub' | 'matroska';
  indexUrl?: string;
};

const LANGUAGE_ALIASES: Record<string, string> = { eng: 'en', english: 'en', jpn: 'ja', jp: 'ja', japanese: 'ja', hin: 'hi', hindi: 'hi', spa: 'es', spanish: 'es', fre: 'fr', fra: 'fr', french: 'fr', ger: 'de', deu: 'de', german: 'de', ara: 'ar', chi: 'zh', zho: 'zh', por: 'pt', rus: 'ru', kor: 'ko' };
export function detectSubtitleLanguage(metadata?: string, filename = '', text = ''): string {
  const normalize = (raw: string) => {
    const value = raw.toLowerCase().trim().replace(/_/g, '-');
    if (LANGUAGE_ALIASES[value]) return LANGUAGE_ALIASES[value];
    return /^(en|ja|hi|es|fr|de|ar|zh|pt|ru|ko|it|tr|th|id)(-[a-z]{2,4}){0,2}$/.test(value) ? value : undefined;
  };
  const explicit = normalize(metadata || '');
  if (explicit) return explicit;
  for (const token of filename.split(/[\s_.\[\]()\-]+/)) { const language = normalize(token); if (language) return language; }
  // Conservative script evidence; Latin languages remain und without metadata.
  const letters = text.replace(/<[^>]*>|\{[^}]*\}|\d|[^\p{L}]/gu, '').slice(0, 4000);
  if (letters.length < 20) return 'und';
  const count = (pattern: RegExp) => (letters.match(pattern) || []).length / letters.length;
  if (count(/[\u3040-\u30ff]/g) > .1) return 'ja';
  if (count(/[\u0900-\u097f]/g) > .4) return 'hi';
  if (count(/[\uac00-\ud7af]/g) > .4) return 'ko';
  return 'und';
}

export function decodeSubtitle(bytes: ArrayBuffer): string {
  const view = new Uint8Array(bytes);
  const encoding = view[0] === 0xff && view[1] === 0xfe ? 'utf-16le' : view[0] === 0xfe && view[1] === 0xff ? 'utf-16be' : 'utf-8';
  return new TextDecoder(encoding).decode(bytes).replace(/^\uFEFF/, '');
}

export function prepareSubtitle(text: string, filename = '', language?: string, frameRate?: number) {
  const vtt = normalizeSubtitleToVtt(text, frameRate);
  const assContent = isAssScript(text) ? text : undefined;
  if (!assContent && (!vtt || !vtt.includes('-->'))) throw new Error('No readable subtitle cues were found');
  const originalFormat = assContent ? 'ass' : /^WEBVTT/.test(text.trim()) ? 'vtt' : /\.sub$/i.test(filename) ? 'sub' : /\.txt$/i.test(filename) ? 'txt' : 'srt';
  return { vtt, original: text, originalFormat, assContent, lang: detectSubtitleLanguage(language, filename, text) };
}

export async function fetchSubtitleDocument(url: string, options: { signal?: AbortSignal; headers?: Record<string, string>; read?: () => Promise<string>; frameRate?: number } = {}) {
  if (options.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  const text = options.read ? await options.read() : await (async () => {
    const response = await fetch(url, { headers: { Accept: 'text/vtt,text/plain,*/*', ...options.headers }, signal: options.signal });
    if (!response.ok) throw new Error(`Subtitle request failed (${response.status})`);
    return decodeSubtitle(await response.arrayBuffer());
  })();
  if (options.signal?.aborted) throw new DOMException('Cancelled', 'AbortError');
  return prepareSubtitle(text, url.split(/[?#]/)[0], undefined, options.frameRate);
}

export async function fetchSubtitle(url: string, options: Parameters<typeof fetchSubtitleDocument>[1] = {}): Promise<string> {
  return (await fetchSubtitleDocument(url, options)).vtt;
}

export async function uploadSubtitle(file: File, options: { frameRate?: number; requestFrameRate?: () => Promise<number | undefined> | number | undefined; companion?: File } = {}) {
  if (file.size > 64 * 1024 * 1024) throw new Error('Subtitle exceeds the size limit.');
  const bytes = await file.arrayBuffer();
  const isPgs = new Uint8Array(bytes, 0, Math.min(2, bytes.byteLength)).join(',') === '80,71';
  const isIndex = /\.idx$/i.test(file.name);
  const isMatroska = /\.mks$/i.test(file.name) && new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength)).join(',') === '26,69,223,163';
  const isVobSub = new Uint8Array(bytes, 0, Math.min(4, bytes.byteLength)).join(',') === '0,0,1,186';
  if (isIndex || isVobSub || isPgs || isMatroska) {
    const binary = isIndex ? options.companion : file;
    const index = isIndex ? file : options.companion;
    if (!binary || (!isPgs && !isMatroska && !index)) throw new Error('Select the matching .idx and .sub files together.');
    if (binary.size > 64 * 1024 * 1024 || (index?.size ?? 0) > 2 * 1024 * 1024) throw new Error('Bitmap subtitle files exceed the size limit.');
    const url = URL.createObjectURL(binary);
    const indexUrl = !isPgs && index ? URL.createObjectURL(index) : undefined;
    const bitmap: BitmapSubtitleSource = { url, indexUrl, format: isMatroska ? 'matroska' : isPgs ? 'pgs' : 'vobsub' };
    return {
      url, bitmap, lang: detectSubtitleLanguage(undefined, file.name), label: binary.name,
      assContent: undefined, vtt: '', original: '', originalFormat: bitmap.format,
      dispose: () => { URL.revokeObjectURL(url); if (indexUrl) URL.revokeObjectURL(indexUrl); },
    };
  }
  if (file.size > 10 * 1024 * 1024) throw new Error('Subtitle files must be smaller than 10 MB');
  const raw = decodeSubtitle(bytes);
  let prepared;
  try {
    prepared = prepareSubtitle(raw, file.name, undefined, options.frameRate);
  } catch (error) {
    if (!(error instanceof SubtitleFrameRateRequired) || !options.requestFrameRate) throw error;
    const fps = await options.requestFrameRate();
    if (!fps) throw error;
    prepared = prepareSubtitle(raw, file.name, undefined, fps);
  }
  const url = URL.createObjectURL(new Blob([prepared.vtt], { type: 'text/vtt' }));
  return { ...prepared, bitmap: undefined, url, label: file.name, dispose: () => URL.revokeObjectURL(url) };
}

export async function requestSubtitleFrameRate(video?: HTMLVideoElement | null): Promise<number | undefined> {
  const runtime = (window as any).tatakaiRuntime;
  if (video?.currentSrc && runtime?.probeMedia) {
    try {
      const probe = await runtime.probeMedia(video.currentSrc);
      const rate = probe?.tracks?.find((track: { type: string }) => track.type === 'video')?.frameRate;
      const [num, den = '1'] = String(rate || '').split('/');
      const fps = Number(num) / Number(den);
      if (Number.isFinite(fps) && fps > 0 && fps <= 240) return fps;
    } catch { /* The subtitle can still be loaded with an explicit FPS. */ }
  }
  const value = window.prompt('Video frame rate (frames per second)');
  const fps = Number(value);
  return Number.isFinite(fps) && fps > 0 && fps <= 240 ? fps : undefined;
}

export async function uploadSubtitleSelection(files: File[], options: Parameters<typeof uploadSubtitle>[1] = {}) {
  const primary = files.find(file => /\.idx$/i.test(file.name)) ?? files[0];
  if (!primary) return undefined;
  const stem = primary.name.replace(/\.[^.]+$/, '').toLowerCase();
  const companion = files.find(file => file !== primary && file.name.toLowerCase() === stem + '.sub');
  return uploadSubtitle(primary, { ...options, companion });
}

export async function extractEmbeddedSubtitle(url: string, trackIndex: number) {
  if (!Number.isInteger(trackIndex) || trackIndex < 0) throw new Error('Invalid subtitle track');
  const desktop = (window as any).electron;
  if (desktop?.extractSubtitle) return desktop.extractSubtitle(url, trackIndex);
  const { Capacitor, registerPlugin } = await import('@capacitor/core');
  if (Capacitor.getPlatform() === 'android' && Capacitor.isPluginAvailable('TatakaiMux')) {
    return registerPlugin<{ extractSubtitle(input: { url: string; trackIndex: number }): Promise<{ success: boolean; url?: string; error?: string }> }>('TatakaiMux').extractSubtitle({ url, trackIndex });
  }
  return { success: false, error: 'Embedded extraction is unavailable. Add a subtitle file or use a player supporting embedded tracks.' };
}
