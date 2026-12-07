import { useCallback, useEffect, useId, useState, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { ContextMenu, ContextMenuCheckboxItem, ContextMenuContent, ContextMenuTrigger } from '@/components/ui/context-menu';
import { formatTime } from '@/core/player/time-utils';

type PlaybackTarget = {
  player: HTMLElement;
  portal: HTMLElement;
};

function getPlaybackTarget(event: MouseEvent<HTMLDivElement>): PlaybackTarget | null {
  const pointerType = (event.nativeEvent as PointerEvent).pointerType;
  if (pointerType && pointerType !== 'mouse') return null;
  const target = event.target;
  if (!(target instanceof Element)) return null;
  const player = target.closest<HTMLElement>('[data-playback-diagnostics-host]');
  if (!player) return null;

  const { body, fullscreenElement } = player.ownerDocument;
  const portal = fullscreenElement instanceof HTMLElement && fullscreenElement.contains(target) ? fullscreenElement : body;
  return { player, portal };
}

export function PlaybackDiagnostics({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [target, setTarget] = useState<PlaybackTarget | null>(null);
  const [active, setActive] = useState<HTMLElement | null>(null);
  const closeStats = useCallback(() => setActive(null), []);

  function handleContextMenu(event: MouseEvent<HTMLDivElement>) {
    const next = getPlaybackTarget(event);
    if (next) setTarget(next);
    else event.stopPropagation();
  }

  return (
    <ContextMenu modal={false}>
      <ContextMenuTrigger asChild>
        <div className="contents">
          <div
            className="contents"
            onContextMenu={handleContextMenu}
            // Leave touch presses to the player's playback gestures.
            onPointerDown={event => { if (event.pointerType !== 'mouse') event.stopPropagation(); }}
          >
            {children}
          </div>
        </div>
      </ContextMenuTrigger>
      {target && (
        <ContextMenuContent portalContainer={target.portal} className="z-[110]">
          <ContextMenuCheckboxItem
            checked={active === target.player}
            onCheckedChange={checked => setActive(checked ? target.player : null)}
          >
            {t('player.diagnostics.title')}
          </ContextMenuCheckboxItem>
        </ContextMenuContent>
      )}
      {active && <PlaybackStats player={active} onClose={closeStats} />}
    </ContextMenu>
  );
}

function playbackStatus(video: HTMLVideoElement | null) {
  if (video?.error) return 'error';
  if (!video || video.readyState === HTMLMediaElement.HAVE_NOTHING) return 'loading';
  if (video.ended) return 'ended';
  if (video.seeking) return 'seeking';
  if (video.paused) return 'paused';
  return video.readyState < HTMLMediaElement.HAVE_FUTURE_DATA ? 'buffering' : 'playing';
}

function readStats(player: HTMLElement) {
  const video = player.querySelector('video');
  const time = video?.currentTime ?? 0;
  const ranges = video?.buffered;
  let bufferAhead = 0;
  if (ranges) {
    for (let index = 0; index < ranges.length; index++) {
      if (ranges.start(index) <= time && time <= ranges.end(index)) {
        bufferAhead = ranges.end(index) - time;
        break;
      }
    }
  }
  const quality = video?.getVideoPlaybackQuality?.();
  return {
    status: playbackStatus(video),
    time,
    duration: video?.duration,
    speed: video?.playbackRate,
    resolution: video?.videoWidth && video.videoHeight ? `${video.videoWidth} × ${video.videoHeight}` : null,
    viewport: `${video?.clientWidth || player.clientWidth} × ${video?.clientHeight || player.clientHeight}`,
    buffered: video ? bufferAhead : null,
    frames: quality ? `${quality.droppedVideoFrames} / ${quality.totalVideoFrames}` : null,
  };
}

function PlaybackStats({ player, onClose }: { player: HTMLElement; onClose: () => void }) {
  const { t } = useTranslation();
  const title = useId();
  const [stats, setStats] = useState(() => readStats(player));
  const [fullscreen, setFullscreen] = useState(() => player.ownerDocument.fullscreenElement);

  useEffect(() => {
    const doc = player.ownerDocument;
    function update() {
      if (player.isConnected) setStats(readStats(player));
      else onClose();
    }
    function updateFullscreen() { setFullscreen(doc.fullscreenElement); }
    update();
    updateFullscreen();
    const timer = window.setInterval(update, 1000);
    doc.addEventListener('fullscreenchange', updateFullscreen);
    return () => {
      window.clearInterval(timer);
      doc.removeEventListener('fullscreenchange', updateFullscreen);
    };
  }, [onClose, player]);

  const destination = fullscreen instanceof HTMLElement && player.contains(fullscreen) && fullscreen.querySelector('video')
    ? fullscreen
    : player;
  const position = stats.duration === Infinity
    ? `${formatTime(stats.time)} / ${t('player.diagnostics.live')}`
    : stats.duration !== undefined && Number.isFinite(stats.duration)
      ? `${formatTime(stats.time)} / ${formatTime(stats.duration)}`
      : '—';
  const rows = [
    [t('player.diagnostics.engine'), player.dataset.playbackDiagnosticsHost],
    [t('player.diagnostics.status'), t(`player.diagnostics.${stats.status}`)],
    [t('player.diagnostics.resolution'), stats.resolution],
    [t('player.diagnostics.viewport'), stats.viewport],
    [t('player.diagnostics.position'), position],
    [t('player.playbackSpeed'), stats.speed != null ? `${stats.speed}×` : null],
    [t('player.diagnostics.buffer'), stats.buffered != null ? t('player.diagnostics.seconds', { seconds: stats.buffered.toFixed(1) }) : null],
    [t('player.diagnostics.frames'), stats.frames],
  ];

  return createPortal(
    <section
      aria-labelledby={title}
      className="absolute left-3 top-3 z-50 max-h-[calc(100%-1.5rem)] w-max max-w-[calc(100%-1.5rem)] cursor-auto overflow-auto rounded-lg border border-white/15 bg-black/90 p-3 text-white shadow-lg"
      onClick={event => event.stopPropagation()}
      onDoubleClick={event => event.stopPropagation()}
      onKeyDown={event => {
        if (event.key === 'Escape') {
          event.stopPropagation();
          onClose();
        }
      }}
    >
      <div className="mb-2 flex items-center justify-between gap-4">
        <h2 id={title} className="text-xs font-semibold">{t('player.diagnostics.title')}</h2>
        <button type="button" aria-label={t('common.close')} onClick={onClose}
          className="grid size-7 shrink-0 place-items-center rounded hover:bg-white/15 focus-visible:outline focus-visible:outline-2">
          <X className="size-4" aria-hidden="true" />
        </button>
      </div>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 font-mono text-xs tabular-nums">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-white/70">{label}</dt>
            <dd className="break-words">{value ?? '—'}</dd>
          </div>
        ))}
      </dl>
    </section>,
    destination,
  );
}
