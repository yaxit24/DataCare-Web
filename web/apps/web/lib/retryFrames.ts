import { keptScreens } from './keptScreens';
import { pendingLookups } from './pendingLookups';

/**
 * Tries `place` once a frame, at most `times`, until it says it is done. The cursor is on its way to a row that is not drawn
 * yet: keys held by lib/keyQueue.ts wait for it as they wait for an answer, or they would go into the cell it leaves (U498).
 */
export function retryFrames(place: () => boolean, times = 11): void {
  const arrived = pendingLookups.start(keptScreens.owner());
  const end = () => arrived('answered');
  // A tab in the background draws no frames.
  const late = setTimeout(end, 1000);
  let left = times;
  const attempt = () => {
    if (!place() && --left > 0) return void window.requestAnimationFrame(attempt);
    clearTimeout(late);
    end();
  };
  window.requestAnimationFrame(attempt);
}
