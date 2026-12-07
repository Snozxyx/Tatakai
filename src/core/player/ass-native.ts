import { createAssRenderer, type AssRendererHandle } from './ass-renderer';
import { applyAssPreferences, CJK_FONT_ASSETS, resolveAssFont, subtitleScript } from './ass-style';
import { uploadSubtitleSelection } from './subtitle-service';
import { parseVttCues } from './subtitle-utils';
import type { BitmapCue } from './bitmap-subtitles';

type Preferences = Parameters<typeof applyAssPreferences>[1] & { subtitleOffset?: number; language?: string; uploadedFontFamily?: string };
type FileSource = { name: string; url: string };
declare global { interface Window {
  TatakaiAss: { preferences(value: Preferences): void; importFiles(files: FileSource[], frameRate?: number): Promise<void>;
    load(content: string, fonts?: string[]): Promise<void>; append(packet: string): void; frame(time: number, width: number, height: number, playing?: boolean, rate?: number): void; clear(): void };
  AssBridge?: { ready(): void; error(message: string): void };
} }
let renderer: AssRendererHandle | undefined;
let preferences: Preferences | undefined;
let manual: { dispose: () => void; cues?: BitmapCue[]; text?: ReturnType<typeof parseVttCues>; canvas?: HTMLCanvasElement; label?: HTMLDivElement } | undefined;
let drawn = -2;
const host = () => document.getElementById('ass')!;
const assetBase = new URL('./', location.href).href;
let request: AbortController | undefined;
let script = ''; const packets = new Set<string>();
let scheduled = 0;
let frame = { time:0, width:1920, height:1080, playing:false, rate:1, at:performance.now() };
let anim = 0;
const draw = () => {
  const time = frame.time + (frame.playing ? (performance.now()-frame.at)/1000 * frame.rate : 0);
  if (manual?.canvas && manual.cues) {
    const clock = time + (preferences?.subtitleOffset || 0);
    const active = manual.cues.findIndex(cue => cue.start <= clock && clock < cue.end);
    if (active !== drawn) {
      drawn = active;
      const canvas = manual.canvas;
      const context = canvas.getContext('2d');
      context?.clearRect(0, 0, canvas.width, canvas.height);
      const cue = manual.cues[active];
      if (cue && context) {
        canvas.width = cue.width;
        canvas.height = cue.height;
        for (const layer of cue.layers) {
          const image = context.createImageData(layer.width, layer.height);
          image.data.set(layer.rgba());
          context.putImageData(image, layer.x, layer.y);
        }
      }
    }
  } else if (manual?.label && manual.text) {
    const clock = time + (preferences?.subtitleOffset || 0);
    const active = manual.text.filter(cue => cue.start <= clock && clock < cue.end).map(cue => cue.text).join('\n');
    if (manual.label.textContent !== active) manual.label.textContent = active;
  } else {
    void renderer?.render(time, frame.width, frame.height).catch(error => window.AssBridge?.error(String(error)));
  }
  anim = frame.playing ? requestAnimationFrame(draw) : 0;
};
window.TatakaiAss = {
  preferences(value) { preferences = value; },
  async importFiles(sources, frameRate) {
    try {
      const files = await Promise.all(sources.map(async source => {
        const response = await fetch(source.url);
        if (!response.ok) throw new Error('Subtitle file could not be read.');
        return new File([await response.blob()], source.name);
      }));
      const selected = await uploadSubtitleSelection(files, {
        frameRate,
        requestFrameRate: () => Number(window.prompt('Video frame rate (frames per second)')) || undefined,
      });
      if (!selected) return;
      if (selected.assContent) { await this.load(selected.assContent); selected.dispose(); return; }
      this.clear();
      if (selected.bitmap) {
        const { decodePgs, decodeVobSub, decodeMatroskaBitmaps } = await import('./bitmap-subtitles');
        const bytes = new Uint8Array(await (await fetch(selected.bitmap.url)).arrayBuffer());
        const cues = selected.bitmap.format === 'matroska' ? decodeMatroskaBitmaps(bytes) : selected.bitmap.format === 'pgs' ? decodePgs(bytes)
          : decodeVobSub(bytes, await (await fetch(selected.bitmap.indexUrl!)).text());
        if (!cues.length) { selected.dispose(); throw new Error('No readable bitmap subtitle cues.'); }
        const canvas = document.createElement('canvas');
        canvas.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;object-fit:contain';
        host().append(canvas);
        manual = { dispose: selected.dispose, cues, canvas };
      } else {
        const label = document.createElement('div');
        label.style.cssText = 'position:absolute;inset:auto 4% 8%;text-align:center;color:white;font:600 5vh sans-serif;text-shadow:0 2px 4px black;white-space:pre-line';
        if (preferences?.subtitleColor) label.style.color = preferences.subtitleColor;
        host().append(label);
        manual = { dispose: selected.dispose, text: parseVttCues(selected.vtt), label };
      }
      if (!anim) draw();
    } catch (error) { window.AssBridge?.error(error instanceof Error ? error.message : String(error)); }
  },
  async load(content, fonts = []) {
    this.clear(); script = content;
    const controller = request = new AbortController();
    try {
      const locale = subtitleScript(preferences?.language || '', content);
      const fallbackFont = locale ? new URL(CJK_FONT_ASSETS[locale], assetBase).href : undefined;
      if (preferences) script = applyAssPreferences(content, preferences, resolveAssFont(preferences, locale, preferences.uploadedFontFamily));
      const next = await createAssRenderer({ host: host(), content: script, fonts: fallbackFont ? [...fonts, fallbackFont] : fonts,
        assetBase, fallbackFont, offset: preferences?.subtitleOffset, signal: controller.signal });
      if (controller.signal.aborted) { next.destroy(); return; }
      renderer = next;
      await renderer.setTrack(script + [...packets].join('\n'));
      if (!anim) draw();
    } catch (error) { if (!controller.signal.aborted) window.AssBridge?.error(String(error)); }
  },
  append(packet) {
    if (packets.has(packet)) return;
    packets.add(packet);
    if (!scheduled) scheduled = window.setTimeout(() => { scheduled=0; void renderer?.setTrack(script+'\n'+[...packets].join('\n')); }, 40);
  },
  frame(time, width, height, playing=false, rate=1) {
    frame = {time,width,height,playing,rate,at:performance.now()};
    if (!anim) draw();
  },
  clear() { manual?.dispose(); manual=undefined; drawn=-2; request?.abort(); renderer?.destroy(); renderer=undefined; packets.clear(); script=''; clearTimeout(scheduled);scheduled=0;cancelAnimationFrame(anim);anim=0;document.getElementById('ass')!.replaceChildren(); },
};
window.AssBridge?.ready();
