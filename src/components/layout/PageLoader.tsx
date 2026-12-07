import { useTranslation } from 'react-i18next';
import { useMotionPreference } from '@/hooks/ui/useMotionPreference';
import { cn } from '@/lib/utils';

export function PageLoader({ compact = false, label, className }: { compact?: boolean; label?: string; className?: string }) {
  const { t } = useTranslation();
  const reducedMotion = useMotionPreference();
  return (
    <div
      role="status"
      aria-label={label ?? t('common.loading', 'Loading…')}
      className={cn('grid place-items-center', compact ? 'min-h-40' : 'min-h-screen bg-background', className)}
    >
      <span
        aria-hidden
        className={cn('size-8 rounded-full border-2 border-primary/30 border-t-primary', !reducedMotion && 'animate-spin')}
      />
    </div>
  );
}
