/**
 * The look-ups of an entry screen that are under way (U498).
 *
 * The desktop reads on the screen's own thread: a key pressed or a Save clicked while it reads waits in the message queue
 * and comes after the answer. On the web the operator goes on while the answer is on its way. lib/keyQueue.ts keeps the
 * keys in that order, and Save waits until every figure it needs has come.
 */

/**
 * Questions whose answer is only shown: no figure, box or row of the voucher comes from them, so nothing waits for them.
 * One that fills anything never belongs here.
 */
const ONLY_SHOWN = [
  /^\/me$/,
  /^\/party\/[^/]+\/balance$/,
  /^\/sales\/opening-balance$/,
  // The book's last number: the save itself takes the next one, and a number typed meanwhile stays (lib/voucherNoBox.ts).
  /^\/vouchers\/neighbour$/,
  /\/list$/,
  /image/i,
];

export const fillsTheEntry = (path: string): boolean =>
  !ONLY_SHOWN.some((shown) => shown.test(path.split('?', 1)[0]!));

/**
 * How a question ended: with its answer; with a no of the server, which is an answer as well (a bill number nobody has is a
 * new bill); or with none at all.
 */
export type LookupEnd = 'answered' | 'refused' | 'failed';

/** What a look-up belongs to: the screen that asked. Null is a page that is not kept (lib/keptScreens.ts). */
type Owner = number | null;

export function createPendingLookups(
  /** Runs `then` when the screen has drawn what the last answer brought, and asked what follows from it. */
  afterDrawing: (then: () => void) => void,
) {
  /** The number of each open question, and who asked it. */
  const open = new Map<number, Owner>();
  let begun = 0;
  let failed = 0;
  let refused = 0;
  let ended = 0;
  const waiting = new Set<() => void>();
  /** `since`: only questions asked after that many (`begun()`). */
  const pending = (owner: Owner, since = 0) =>
    [...open].some(([question, asked]) => asked === owner && question > since);

  /** Counts a question; the function it gives ends it. */
  function start(owner: Owner): (end: LookupEnd) => void {
    const question = ++begun;
    open.set(question, owner);
    return (end) => {
      if (!open.delete(question)) return;
      ended += 1;
      if (end === 'failed') failed += 1;
      if (end === 'refused') refused += 1;
      [...waiting].forEach((look) => look());
    };
  }

  /** Resolves when no such question is open any more, those that follow from the answers included. */
  function settled(owner: Owner, since = 0): Promise<void> {
    return new Promise((resolve) => {
      let asked = false;
      const look = () => {
        if (asked || pending(owner, since)) return;
        asked = true;
        afterDrawing(() => {
          asked = false;
          if (pending(owner, since)) return;
          waiting.delete(look);
          resolve();
        });
      };
      waiting.add(look);
      look();
    });
  }

  return {
    start,
    pending,
    settled,
    begun: () => begun,
    ended: () => ended,
    failed: () => failed,
    refused: () => refused,
  };
}

/** Two frames: React has drawn the answer, its effects have run, and a cursor moved in a frame has arrived. */
const twoFrames = (then: () => void) => {
  // A tab in the background draws no frames; its timers still run.
  let done = false;
  const once = () => {
    if (done) return;
    done = true;
    then();
  };
  requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(once, 0)));
  setTimeout(once, 250);
};

export const pendingLookups = createPendingLookups(twoFrames);
