import { type PointerEvent, type ReactNode, useLayoutEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, BookmarkPlus } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useMotionPreference } from '@/hooks/ui/useMotionPreference';

type Direction = 'left' | 'right';
type Gesture = { id: number; x: number; y: number; threshold: number; horizontal: boolean };

interface Props {
  cardKey: string;
  label: string;
  acceptLabel: string;
  children: ReactNode;
  onAccept?: () => Promise<boolean>;
  onAdvance: (direction: Direction) => void;
}

export function LibrarySwipeDeck({ cardKey, label, acceptLabel, children, onAccept, onAdvance }: Props) {
  const { t } = useTranslation();
  const reduceMotion = useMotionPreference();
  const card = useRef<HTMLElement>(null);
  const pointer = useRef<Gesture | null>(null);
  const complete = useRef<(() => void) | null>(null);
  const busy = useRef(false);
  const [saving, setSaving] = useState(false);
  const [departure, setDeparture] = useState<Direction | null>(null);
  const lifetime = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const AcceptIcon = onAccept ? BookmarkPlus : ArrowRight;

  useLayoutEffect(() => {
    busy.current = false;
    setSaving(false);
    setDeparture(null);
    return () => {
      lifetime.current += 1;
      pointer.current = null;
      complete.current = null;
      if (timer.current !== null) clearTimeout(timer.current);
    };
  }, [cardKey]);

  function clearDrag() {
    pointer.current = null;
    if (!card.current) return;
    delete card.current.dataset.dragging;
    delete card.current.dataset.intent;
    card.current.style.removeProperty('--comparison-drag');
    card.current.style.removeProperty('--comparison-turn');
    card.current.style.removeProperty('--comparison-intent');
  }

  async function act(direction: Direction) {
    if (busy.current) return;
    busy.current = true;
    clearDrag();
    const started = lifetime.current;
    if (direction === 'right' && onAccept) {
      setSaving(true);
      const accepted = await onAccept();
      if (started !== lifetime.current) return;
      setSaving(false);
      if (!accepted) {
        busy.current = false;
        return;
      }
    }
    if (reduceMotion || !card.current) {
      onAdvance(direction);
      return;
    }
    complete.current = () => {
      complete.current = null;
      if (timer.current !== null) clearTimeout(timer.current);
      onAdvance(direction);
    };
    // An interrupted animation still completes through the timer.
    const duration = getComputedStyle(card.current).getPropertyValue('--duration-fast').trim();
    const durationMs = Number.parseFloat(duration) * (duration.endsWith('ms') ? 1 : 1000);
    setDeparture(direction);
    timer.current = setTimeout(() => complete.current?.(), (durationMs || 250) + 40);
  }

  function start(event: PointerEvent<HTMLElement>) {
    if (busy.current || pointer.current || !event.isPrimary || event.button !== 0) return;
    if (event.target instanceof Element && event.target.closest('a,button')) return;
    pointer.current = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      threshold: Math.min(96, event.currentTarget.offsetWidth * .24),
      horizontal: false,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function move(event: PointerEvent<HTMLElement>) {
    const gesture = pointer.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const x = event.clientX - gesture.x;
    const y = event.clientY - gesture.y;
    if (!gesture.horizontal && Math.max(Math.abs(x), Math.abs(y)) < 8) return;
    if (!gesture.horizontal && Math.abs(y) > Math.abs(x)) {
      clearDrag();
      return;
    }
    gesture.horizontal = true;
    event.currentTarget.dataset.intent = x < 0 ? 'left' : 'right';
    event.currentTarget.style.setProperty('--comparison-intent', String(Math.min(1, Math.abs(x) / gesture.threshold)));
    if (reduceMotion) return;
    event.currentTarget.dataset.dragging = 'true';
    event.currentTarget.style.setProperty('--comparison-drag', x + 'px');
    event.currentTarget.style.setProperty('--comparison-turn', Math.max(-12, Math.min(12, x / 16)) + 'deg');
  }

  function end(event: PointerEvent<HTMLElement>) {
    const gesture = pointer.current;
    if (!gesture || gesture.id !== event.pointerId) return;
    const x = event.clientX - gesture.x;
    clearDrag();
    if (gesture.horizontal && Math.abs(x) >= gesture.threshold) void act(x < 0 ? 'left' : 'right');
  }

  return (
    <div className="library-swipe-deck">
      <div
        className="library-swipe-stage"
        role="group"
        aria-label={label}
        tabIndex={0}
        onKeyDown={event => {
          if (event.target !== event.currentTarget || event.repeat || event.altKey || event.metaKey || event.ctrlKey) return;
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          void act(event.key === 'ArrowLeft' ? 'left' : 'right');
        }}
      >
        <div className="library-swipe-back" aria-hidden="true" />
        <article
          key={cardKey}
          ref={card}
          className="library-swipe-card"
          data-departure={departure || undefined}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={clearDrag}
          onLostPointerCapture={clearDrag}
          onTransitionEnd={event => {
            if (event.target === event.currentTarget && event.propertyName === 'transform' && departure) {
              complete.current?.();
            }
          }}
        >
          <span className="library-swipe-stamp" data-direction="left" aria-hidden="true">
            <ArrowLeft size={16} />{t('libraryComparison.skip')}
          </span>
          <span className="library-swipe-stamp" data-direction="right" aria-hidden="true">
            {acceptLabel}<AcceptIcon size={16} />
          </span>
          <div className="library-swipe-card-content">{children}</div>
        </article>
      </div>
      <div className="library-swipe-actions" aria-busy={saving}>
        <button type="button" aria-disabled={saving || Boolean(departure)} onClick={() => void act('left')}>
          <ArrowLeft size={18} aria-hidden="true" />
          {t('libraryComparison.skip')}
        </button>
        <button type="button" data-primary="" aria-disabled={saving || Boolean(departure)} onClick={() => void act('right')}>
          {saving ? t('libraryComparison.saving') : acceptLabel}
          <AcceptIcon size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
