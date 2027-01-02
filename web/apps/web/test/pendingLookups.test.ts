import { describe, expect, it } from 'vitest';
import { createPendingLookups, fillsTheEntry } from '../lib/pendingLookups';

/** U498: what Save and the held keys wait for. */
describe('the look-ups under way', () => {
  const make = () => {
    const drawn: (() => void)[] = [];
    const lookups = createPendingLookups((then) => drawn.push(then));
    const draw = async () => {
      drawn.splice(0).forEach((then) => then());
      await Promise.resolve();
    };
    return { lookups, draw };
  };
  const watch = (settled: Promise<void>) => {
    const seen = { done: false };
    void settled.then(() => (seen.done = true));
    return seen;
  };

  it('waits for the questions that follow from an answer, too', async () => {
    const { lookups, draw } = make();
    const item = lookups.start(1);
    const all = watch(lookups.settled(1));
    item('answered');
    const rate = lookups.start(1);
    await draw();
    expect(all.done).toBe(false);
    rate('answered');
    await draw();
    expect(all.done).toBe(true);
  });

  it('does not wait for another screen, nor for a question asked before', async () => {
    const { lookups, draw } = make();
    lookups.start(2);
    lookups.start(1);
    const since = lookups.begun();
    const mine = lookups.start(1);
    const after = watch(lookups.settled(1, since));
    const all = watch(lookups.settled(1));
    mine('answered');
    await draw();
    expect(after.done).toBe(true);
    expect(all.done).toBe(false);
  });

  it('counts an answer once, and a failed one as failed', () => {
    const { lookups } = make();
    const end = lookups.start(1);
    end('failed');
    end('failed');
    expect([lookups.begun(), lookups.ended(), lookups.failed()]).toEqual([1, 1, 1]);
    lookups.start(1)('refused');
    expect([lookups.ended(), lookups.failed(), lookups.refused()]).toEqual([2, 1, 1]);
    expect(lookups.pending(1)).toBe(false);
  });

  it('knows what is only shown', () => {
    expect(fillsTheEntry('/party/P1/balance?asOf=2027-01-02')).toBe(false);
    expect(fillsTheEntry('/vouchers/neighbour?table=SL_DATA')).toBe(false);
    expect(fillsTheEntry('/lookup/items?q=RNG')).toBe(true);
    expect(fillsTheEntry('/sales/item-pick?itCode=RNG')).toBe(true);
  });
});
