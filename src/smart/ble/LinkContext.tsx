// One Bluetooth connection shared by the pages of a device (the grid and each tile), so opening a tile does not reconnect.
import { createContext, useContext } from 'react';

import type { useBleLink } from './useBleLink';

export type Link = ReturnType<typeof useBleLink>;
export const LinkContext = createContext<Link | null>(null);

export function useLink(): Link {
  const link = useContext(LinkContext);
  if (!link) throw new Error('useLink must be used inside a Bluetooth device page');
  return link;
}
