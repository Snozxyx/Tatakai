import { useRef, useState, type ReactNode } from 'react';
import { Loader2, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Peekable } from '@/components/media/MediaQuickPeek';
import type { QuickPeekMedia } from '@/components/media/quickPeekStore';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
import uiI18n from '@/lib/uiI18n';

export function ResumeHistoryCard({ media, title, onRemove, children }: {
  media: QuickPeekMedia | null;
  title: string;
  onRemove: () => Promise<unknown>;
  children: ReactNode;
}) {
  useUiTranslation();
  const [removing, setRemoving] = useState(false);
  const pending = useRef(false);

  const remove = async () => {
    if (pending.current) return false;
    pending.current = true;
    setRemoving(true);
    try {
      await onRemove();
      toast.success(uiI18n.t('quickView.removedFromHistory'));
      return true;
    } catch {
      toast.error(uiI18n.t('quickView.removeHistoryFailed'));
      return false;
    } finally {
      pending.current = false;
      setRemoving(false);
    }
  };

  return (
    <div className="group/history relative flex min-w-0">
      <Peekable media={media} onRemoveHistory={remove}>
        {children}
      </Peekable>
      <button
        type="button"
        onClick={remove}
        disabled={removing}
        aria-busy={removing}
        aria-label={uiI18n.t('quickView.removeTitleFromHistory', { title })}
        title={uiI18n.t('quickView.removeFromHistory')}
        className="pointer-events-none absolute right-2 top-2 z-20 flex size-9 items-center justify-center rounded-full border border-border bg-background text-foreground opacity-0 shadow-sm hover:text-destructive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring group-focus-within/history:pointer-events-auto group-focus-within/history:opacity-100 [@media(hover:hover)]:group-hover/history:pointer-events-auto [@media(hover:hover)]:group-hover/history:opacity-100"
      >
        {removing ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <Trash2 className="size-4" aria-hidden />}
      </button>
    </div>
  );
}
