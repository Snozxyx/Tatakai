import { useState, useCallback, useContext, useEffect, useLayoutEffect, useRef } from 'react';
import { clearFloatingPlayer, setFloatingPlayer, restoreFloatingRoute } from '@/core/player/floating-player';
import uiI18n from '@/lib/uiI18n';
import { WatchRouteActiveContext } from '../PlaybackSurface';
import type { UseVideoPiPParams } from '../VideoPlayer.types';

type DocumentPiP = { requestWindow(options: { width: number; height: number }): Promise<Window> };
type PiPVideo = HTMLVideoElement & {
  webkitSupportsPresentationMode?: (mode: string) => boolean;
  webkitSetPresentationMode?: (mode: string) => void;
  webkitPresentationMode?: string;
  webkitDisplayingFullscreen?: boolean;
};
type DesktopPiP = { reservePlayerPiP?: (key: string) => boolean; onPlayerVisibility?: (handler: (hidden: boolean) => void) => () => void };

type FloatingStage = {
  restore: () => void;
  expand?: () => void;
  anchor?: HTMLElement;
  automaticMini?: boolean;
};

function moveStage(stage: HTMLElement, target: HTMLElement, video: HTMLVideoElement) {
  const playhead = video.currentTime;
  const wasPlaying = !video.paused && !video.ended;
  const { moveBefore } = target as HTMLElement & { moveBefore?: (node: Node, before: Node | null) => void };
  // A state-preserving move keeps the live media attached on supported browsers.
  if (moveBefore && stage.isConnected && target.isConnected && stage.ownerDocument === target.ownerDocument) {
    moveBefore.call(target, stage, null);
  } else {
    target.append(stage);
  }
  const movedPlayhead = video.currentTime;
  if (movedPlayhead < playhead || (!wasPlaying && movedPlayhead !== playhead)) {
    try { video.currentTime = playhead; } catch { /* The media timeline may be unseekable. */ }
  }
  if (wasPlaying && video.paused) void video.play().catch(() => {});
  if (!wasPlaying && !video.paused) video.pause();
}

function createMiniplayerButton(label: string, pathData: string, onClick: () => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.title = label;
  button.onclick = onClick;

  const svgNamespace = 'http://www.w3.org/2000/svg';
  const icon = document.createElementNS(svgNamespace, 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('aria-hidden', 'true');
  icon.setAttribute('focusable', 'false');
  const path = document.createElementNS(svgNamespace, 'path');
  path.setAttribute('d', pathData);
  icon.append(path);
  button.append(icon);
  return button;
}

function styleChild(child: Window) {
  const target = child.document;
  target.title = 'Tatakai';
  target.documentElement.className = document.documentElement.className;
  target.documentElement.style.cssText = document.documentElement.style.cssText;
  target.body.style.cssText = 'margin:0;background:black;color:white;overflow:hidden;display:flex;align-items:center;min-height:100vh';
  for (const sheet of Array.from(document.querySelectorAll('style,link[rel="stylesheet"]'))) {
    const copy = sheet.cloneNode(true) as HTMLElement;
    if (sheet instanceof HTMLLinkElement) (copy as HTMLLinkElement).href = sheet.href;
    target.head.append(copy);
  }
}

export function useVideoPiP({ videoRef, isPlaying, isFullscreen, automatic, automaticMiniplayer, mediaKey }: UseVideoPiPParams) {
  const watchRouteActive = useContext(WatchRouteActiveContext);
  const previouslyWatching = useRef(watchRouteActive);
  const [isMini, setIsMini] = useState(false);
  const floating = useRef<FloatingStage | null>(null);
  const inFlight = useRef(false);
  const dismissed = useRef(false);
  const alive = useRef(true);
  const toggle = useCallback(async (kind: 'mini' | 'pip', automaticRequest = false) => {
    if (floating.current) {
      if (!automaticRequest) {
        dismissed.current = true;
        const { expand, restore } = floating.current;
        if (kind === 'mini' && expand) expand();
        else restore();
      }
      return;
    }
    if (inFlight.current) return;
    const video = videoRef.current as PiPVideo | null;
    const stage = video?.closest<HTMLElement>('[data-playback-stage]');
    const original = stage?.parentElement;
    if (!video || !stage || !original) return;
    if (automaticRequest && (video.paused || video.ended)) return;
    if (kind === 'pip' && automaticRequest && (dismissed.current || video.readyState < 2)) return;
    if (kind === 'mini' && (isFullscreen || document.fullscreenElement || video.webkitDisplayingFullscreen)) return;
    const originalStyle = stage.style.cssText;
    const originalRatio = original.style.aspectRatio;
    inFlight.current = true;
    let child: Window | undefined;
    let wrap: HTMLElement | undefined;
    let closePopover: (() => void) | undefined;
    const returnStage = () => {
      if (floating.current?.restore !== returnStage) return;
      floating.current = null;
      clearFloatingPlayer(stage);
      closePopover?.();
      if (stage.parentElement !== original) moveStage(stage, original, video);
      stage.style.cssText = originalStyle;
      original.style.aspectRatio = originalRatio;
      if (child && !child.closed) child.close();
      wrap?.remove();
      if (alive.current) setIsMini(false);
    };
    const expandMini = () => restoreFloatingRoute(() => {
      if (floating.current?.restore !== returnStage) return;
      returnStage();
      original.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    });
    const attach = (element: HTMLElement, openPopover?: () => void) => {
      floating.current = { restore: returnStage, anchor: original,
        expand: kind === 'mini' ? expandMini : undefined,
        automaticMini: kind === 'mini' && automaticRequest,
      };
      const { offsetWidth, offsetHeight } = stage;
      original.style.aspectRatio = offsetWidth && offsetHeight ? offsetWidth + ' / ' + offsetHeight : '16 / 9';
      if (openPopover) openPopover();
      else moveStage(stage, element, video);
      setFloatingPlayer(stage, returnStage, Boolean(openPopover));
      setIsMini(kind === 'mini');
    };
    try {
      if (kind === 'pip') {
        const docPiP = (window as unknown as { documentPictureInPicture?: DocumentPiP }).documentPictureInPicture;
        const desktop = (window as unknown as { electron?: DesktopPiP }).electron;
        const width = Math.min(520, Math.max(320, video.clientWidth || 420));
        const height = Math.round(width * (video.videoHeight / video.videoWidth || 9 / 16));
        if (desktop?.reservePlayerPiP) {
          const key = crypto.randomUUID();
          if (desktop.reservePlayerPiP(key)) child = window.open('about:blank', 'tatakai-player-pip:' + key,
            'popup,width=' + width + ',height=' + height) || undefined;
        } else if (docPiP) {
          try { child = await docPiP.requestWindow({ width, height }); } catch { /* Video PiP can still be available. */ }
        }
        if (!alive.current) { child?.close(); return; }
        if (child) {
          styleChild(child);
          stage.style.width = '100%';
          child.addEventListener('pagehide', () => { dismissed.current = true; returnStage(); }, { once: true });
          attach(child.document.body);
          return;
        }

        const rich = stage.querySelector('[data-ass-subtitles],[data-bitmap-subtitles]');
        if (!rich && (video.requestPictureInPicture && document.pictureInPictureEnabled ||
            video.webkitSupportsPresentationMode?.('picture-in-picture'))) {
          const nativeTracks = Array.from(video.textTracks).filter(track => track.mode === 'hidden');
          const nativeRestore = () => {
            if (floating.current?.restore !== exitNative) return;
            floating.current = null;
            nativeTracks.forEach(track => { if (track.mode === 'showing') track.mode = 'hidden'; });
            video.removeEventListener('leavepictureinpicture', leave);
            video.removeEventListener('webkitpresentationmodechanged', webkitLeave);
            clearFloatingPlayer(stage);
          };
          const leave = () => { dismissed.current = true; nativeRestore(); };
          const webkitLeave = () => { if (video.webkitPresentationMode !== 'picture-in-picture') leave(); };
          const exitNative = () => {
            if (document.pictureInPictureElement === video) void document.exitPictureInPicture().catch(() => {});
            if (video.webkitPresentationMode === 'picture-in-picture') video.webkitSetPresentationMode?.('inline');
            nativeRestore();
          };
          try {
            nativeTracks.forEach(track => { track.mode = 'showing'; });
            if (document.pictureInPictureEnabled && video.requestPictureInPicture) await video.requestPictureInPicture();
            else video.webkitSetPresentationMode?.('picture-in-picture');
            floating.current = { restore: exitNative, anchor: original };
            if (!alive.current) { exitNative(); return; }
            video.addEventListener('leavepictureinpicture', leave, { once: true });
            video.addEventListener('webkitpresentationmodechanged', webkitLeave);
            setFloatingPlayer(stage, exitNative);
            return;
          } catch {
            nativeTracks.forEach(track => { track.mode = 'hidden'; });
          }
        }
        if (automaticRequest) return;
      }
      const title = uiI18n.t('player.miniplayer');
      const toolbar = document.createElement('div');
      toolbar.className = 'tatakai-miniplayer-actions';
      // Lucide Maximize2 and X glyphs for the DOM-owned floating controls.
      toolbar.append(
        createMiniplayerButton(uiI18n.t('player.expandMiniplayer'), 'M15 3h6v6 M21 3l-7 7 M9 21H3v-6 M3 21l7-7', expandMini),
        createMiniplayerButton(uiI18n.t('player.closeMiniplayer'), 'M18 6 6 18 M6 6l12 12', () => {
          video.pause();
          returnStage();
        }),
      );
      if (typeof stage.showPopover === 'function') {
        // The top layer can float the frame without disconnecting its media provider.
        attach(stage, () => {
          closePopover = () => {
            if (stage.isConnected && stage.matches(':popover-open')) stage.hidePopover();
            stage.removeAttribute('popover');
            stage.removeAttribute('role');
            stage.removeAttribute('aria-label');
            stage.classList.remove('tatakai-miniplayer');
            toolbar.remove();
          };
          stage.classList.add('tatakai-miniplayer');
          stage.setAttribute('popover', 'manual');
          stage.setAttribute('role', 'complementary');
          stage.setAttribute('aria-label', title);
          stage.append(toolbar);
          stage.showPopover();
        });
        return;
      }
      wrap = document.createElement('aside');
      wrap.className = 'tatakai-miniplayer';
      wrap.setAttribute('aria-label', title);
      document.body.append(wrap);
      attach(wrap);
      wrap.append(toolbar);
    } catch {
      if (floating.current?.restore === returnStage) returnStage();
      else { child?.close(); wrap?.remove(); }
    } finally { inFlight.current = false; }
  }, [isFullscreen, videoRef]);

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; floating.current?.restore(); };
  }, []);
  useEffect(() => () => floating.current?.restore(), [mediaKey]);
  useLayoutEffect(() => {
    const leavingWatch = previouslyWatching.current === true && watchRouteActive === false;
    previouslyWatching.current = watchRouteActive;
    if (leavingWatch && automaticMiniplayer && !isFullscreen) void toggle('mini', true);
    if (!automaticMiniplayer && floating.current?.automaticMini) {
      if (!watchRouteActive) videoRef.current?.pause();
      floating.current.restore();
    }
  }, [automaticMiniplayer, isFullscreen, toggle, videoRef, watchRouteActive]);
  useEffect(() => {
    if (!watchRouteActive || !automaticMiniplayer || isFullscreen || typeof IntersectionObserver === 'undefined') return;
    if (!isPlaying && !floating.current?.automaticMini) return;
    const anchor = floating.current?.anchor || videoRef.current?.closest<HTMLElement>('[data-playback-anchor]');
    if (!anchor) return;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        if (floating.current?.automaticMini) floating.current.restore();
      } else if (entry.boundingClientRect.bottom <= (entry.rootBounds?.top ?? 0)) {
        void toggle('mini', true);
      }
    });
    observer.observe(anchor);
    return () => observer.disconnect();
  }, [automaticMiniplayer, isFullscreen, isPlaying, mediaKey, toggle, videoRef, watchRouteActive]);
  useEffect(() => {
    if (isPlaying) dismissed.current = false;
  }, [isPlaying]);
  useEffect(() => {
    if (!automatic || !isPlaying) return;
    const request = () => void toggle('pip', true);
    if ((window as unknown as { electron?: DesktopPiP }).electron?.onPlayerVisibility) {
      return (window as unknown as { electron: DesktopPiP }).electron.onPlayerVisibility?.(hidden => { if (hidden) request(); });
    }
    return undefined;
  }, [automatic, isPlaying, toggle]);
  useEffect(() => {
    const session = navigator.mediaSession;
    if (!automatic || !session || !isPlaying) return;
    try { session.setActionHandler('enterpictureinpicture' as MediaSessionAction, () => void toggle('pip', true)); }
    catch { return; }
    return () => { try { session.setActionHandler('enterpictureinpicture' as MediaSessionAction, null); } catch {} };
  }, [automatic, isPlaying, toggle]);

  return { isMini,
    togglePiP: useCallback(() => void toggle('pip'), [toggle]),
    toggleMini: useCallback(() => void toggle('mini'), [toggle]),
  };
}
