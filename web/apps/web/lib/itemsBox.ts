import type { CSSProperties } from 'react';

/**
 * U02: the item grid scrolls inside its own box, as the desktop's grid does, instead of making the whole work area
 * grow. At 1366x768 the box is about 400 px; a taller window gives it more.
 */
export const ITEMS_BOX: CSSProperties = {
  overflow: 'auto',
  maxHeight: 'max(240px, calc(100vh - 360px))',
};
