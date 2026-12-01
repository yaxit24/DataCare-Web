import { get } from './api';
import type { BrowserSessionContext } from './pageContext';
import {
  createPendingContextSelection,
  savePendingContextSelection,
  submitPendingContextSelection,
} from './contextSelection';

/**
 * Move the signed-in session into another financial year of its company and location: the same selection call the
 * shell's year box makes (components/Shell.tsx switchContext). Year Create uses it for "Now ReOpen Sofware..."
 * (MS_YEAR.cs:1361-1397); the caller reloads the page afterwards.
 */
export async function switchSessionYear(
  target: { coCode: string; lcCode: string },
  coYear: string,
): Promise<void> {
  const me = await get<{ context: BrowserSessionContext }>('/me');
  const pending = createPendingContextSelection(me.context, { ...target, coYear });
  savePendingContextSelection(pending);
  await submitPendingContextSelection(pending);
}
