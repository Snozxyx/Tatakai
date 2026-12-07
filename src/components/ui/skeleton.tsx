import { cn } from "@/lib/utils";

import { useAppThemePresentation } from '@/hooks/ui/useAppThemePresentation';
import { CinemaLoading } from '@/themes/cinema/CinemaLoading';

function Skeleton({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  const cinema = useAppThemePresentation() === 'cinema';
  if (cinema) return <CinemaLoading placeholder />;
  return <div aria-hidden="true" className={cn("animate-pulse rounded-md bg-muted", className)} {...props} />;
}

export { Skeleton };
