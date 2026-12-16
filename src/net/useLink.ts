import { useSyncExternalStore } from 'react';
import { link, type LinkState } from './session.ts';

export function useLink(): LinkState {
  return useSyncExternalStore(link.subscribe, link.getState);
}
