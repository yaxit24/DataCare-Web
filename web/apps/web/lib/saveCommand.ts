import { guardedCommandFor } from '@datacare/core';
import { newIdempotencyKey } from './idempotencyKey';

/**
 * One Save, however often it is pressed (docs/handbook/web/web-conditions.md).
 *
 * The desktop's Save runs on the screen's own thread: a second press waits, and the answer cannot be lost. On the web a
 * press is a request, so this ledger gives every guarded write (`GUARDED_COMMANDS`) what the desktop has:
 *
 *  - pressed again while the first is under way, the same Save waits for the first one's answer instead of going out a
 *    second time; a changed entry is refused until that answer is there;
 *  - an answer that never came keeps the request's Idempotency-Key, so pressing Save again asks the server for the
 *    first one's answer, or saves it now when it had never arrived;
 *  - a key whose request was saved is spent. When the entry was changed in between, the server says which voucher the
 *    earlier Save made (`409 idempotency-key-reused`), and the next press is a new Save.
 *
 * A key lives as long as the screen: leaving it (`reset`) ends every unfinished Save, as closing the form does. A screen
 * that stays open while another is shown (lib/keptScreens.ts) keeps its own.
 */
interface Slot {
  key: string;
  /** The request that is under way. */
  sent?: string;
  answer?: Promise<unknown>;
}

export class SaveUnderWayError extends Error {
  constructor() {
    super('The last Save is still under way. Wait for its answer, then press Save again.');
    this.name = 'SaveUnderWayError';
  }
}

export type SendCommand<T> = (key: string) => Promise<T>;

export function createSaveLedger(newKey: () => string = newIdempotencyKey) {
  let slots = new Map<string, Slot>();
  const spent = new Set<string>();
  const end = (address: string, slot: Slot) => {
    if (slots.get(address) === slot) slots.delete(address);
  };

  /**
   * Send one guarded write. `address` names it (method and path without the query), `request` is everything it sends,
   * `pageKey` is the draft's own key when the page keeps one (`useIdempotencyKey`).
   */
  function run<T>(
    address: string,
    request: string,
    send: SendCommand<T>,
    keyIsSpent: (error: unknown) => boolean,
    pageKey?: string,
  ): Promise<T> {
    const open = slots.get(address);
    if (open?.answer) {
      if (open.sent === request) return open.answer as Promise<T>;
      return Promise.reject(new SaveUnderWayError());
    }
    const ownKey = pageKey !== undefined && !spent.has(pageKey) ? pageKey : undefined;
    const slot: Slot = { key: ownKey ?? open?.key ?? newKey(), sent: request };
    slots.set(address, slot);
    const answer = send(slot.key).then(
      (value) => {
        end(address, slot);
        return value;
      },
      (error: unknown) => {
        // Every other failure keeps the key: a refused save left no receipt, and a lost answer needs the same key.
        slot.answer = undefined;
        slot.sent = undefined;
        if (keyIsSpent(error)) {
          spent.add(slot.key);
          end(address, slot);
        }
        throw error;
      },
    );
    slot.answer = answer;
    return answer;
  }

  return {
    run,
    /** The screen was left: its unfinished Saves are over, except those `keeps` names. */
    reset(keeps: (address: string) => boolean = () => false) {
      slots = new Map([...slots].filter(([address]) => keeps(address)));
    },
  };
}

/** `METHOD /path` of a guarded write, or null for any other request. */
export function guardedAddress(method: string, path: string): string | null {
  return guardedCommandFor(method, path)
    ? `${method.toUpperCase()} ${path.split('?', 1)[0]}`
    : null;
}
