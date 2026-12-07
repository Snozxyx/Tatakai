import { PictureInPicture2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@/lib/utils';

export function MiniplayerButton({ active, onClick, className }: {
  active: boolean;
  onClick: () => void;
  className?: string;
}) {
  const { t } = useTranslation();
  const label = t('player.miniplayer');
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      aria-label={label}
      title={label}
      className={cn('inline-flex shrink-0 items-center justify-center rounded-lg hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ring', className)}
    >
      <PictureInPicture2 className="size-5" aria-hidden="true" />
    </button>
  );
}
