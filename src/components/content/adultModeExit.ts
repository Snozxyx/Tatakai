import { createContext, useContext } from 'react';
import { disableAdultMode } from '@/lib/adultMode';

export const AdultModeExitContext = createContext<(stayOnTitle?: boolean) => void>(disableAdultMode);

export function useAdultModeExit() {
  return useContext(AdultModeExitContext);
}
