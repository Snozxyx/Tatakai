import { createContext, useContext } from 'react';

export const CinemaNavigationContext = createContext(false);

export function useCinemaNavigation() {
  return useContext(CinemaNavigationContext);
}
