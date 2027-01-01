import { describe, expect, it } from 'vitest';
import {
  FairGate,
  type FairGateLimits,
  PDF_RENDER_LIMITS,
  type PdfRenderer,
  PdfRendererBusyError,
  pdfRenderLimitProblems,
  pdfRenderLimitsFrom,
  renderToPdf,
} from '../src/modules/reports/render.js';
import { runWithCompanyWriteScope } from '../src/modules/shared/companyWriteScope.js';
import { BackupDownloadSlots, backupsPerShop, MOST_AT_ONCE } from '../src/routes/backupDownload.js';

/**
 * Heavy work is queued per shop: one shop's prints wait for its own queue and the other shops go on. The renders of the
 * shops are held by the test and let go one by one, so every order below is exact.
 */
const settle = () => new Promise((resolve) => setImmediate(resolve));

const limits = (over: Partial<FairGateLimits> = {}): FairGateLimits => ({
  maxConcurrent: 2,
  maxQueued: 8,
  perShopConcurrent: 1,
  perShopQueued: 4,
  ...over,
});

/** Asks the gate for a place and notes when it is given, or refused. */
function ask(gate: FairGate, shop: string, log: string[]) {
  const job = { started: false, refused: false, release: () => {} };
  const done = gate.acquire(shop).then(
    (release) => {
      job.started = true;
      job.release = release;
      log.push(shop);
    },
    (error) => {
      job.refused = error instanceof PdfRendererBusyError;
    },
  );
  return Object.assign(job, { done });
}

describe('FairGate: renders queued per shop', () => {
  it('a shop with one render starts at the next free place, though another shop has twenty waiting', async () => {
    const log: string[] = [];
    const gate = new FairGate(() =>
      limits({ perShopConcurrent: 2, perShopQueued: 20, maxQueued: 30 }),
    );
    const a = Array.from({ length: 20 }, () => ask(gate, 'A', log));
    await settle();
    expect(a.filter((job) => job.started)).toHaveLength(2);
    const b = ask(gate, 'B', log);
    await settle();
    expect(b.started).toBe(false);
    a[0]!.release();
    await settle();
    expect(b.started).toBe(true);
    expect(log.slice(0, 3)).toEqual(['A', 'A', 'B']);
  });

  it('refuses only the busy shop beyond its waiting line; another shop is taken', async () => {
    const log: string[] = [];
    const gate = new FairGate(() => limits());
    const a = Array.from({ length: 20 }, () => ask(gate, 'A', log));
    await settle();
    expect(a.filter((job) => job.started)).toHaveLength(1);
    expect(a.filter((job) => job.refused)).toHaveLength(15);
    const b = ask(gate, 'B', log);
    await settle();
    expect(b.started).toBe(true);
    expect(b.refused).toBe(false);
  });

  it('keeps each shop within its own running share', async () => {
    const log: string[] = [];
    const gate = new FairGate(() => limits({ maxConcurrent: 4, perShopConcurrent: 2 }));
    const a = Array.from({ length: 4 }, () => ask(gate, 'A', log));
    await settle();
    expect(gate.snapshot().shops.A).toEqual({ running: 2, waiting: 2 });
    expect(gate.snapshot().active).toBe(2);
    a[0]!.release();
    await settle();
    expect(gate.snapshot().shops.A).toEqual({ running: 2, waiting: 1 });
  });

  it('keeps all shops within the common limit, and serves the waiting shops in turn', async () => {
    const log: string[] = [];
    const gate = new FairGate(() => limits({ maxConcurrent: 2, perShopConcurrent: 2 }));
    const jobs = [
      ...Array.from({ length: 4 }, () => ask(gate, 'A', log)),
      ...Array.from({ length: 2 }, () => ask(gate, 'B', log)),
      ask(gate, 'C', log),
    ];
    await settle();
    expect(gate.snapshot().active).toBe(2);
    const released = new Set<object>();
    for (let round = 0; round < 5; round += 1) {
      const next = jobs.find((job) => job.started && !released.has(job))!;
      released.add(next);
      next.release();
      await settle();
      expect(gate.snapshot().active).toBeLessThanOrEqual(2);
    }
    // The two first places went to A; then B and C had their turn before A's third.
    expect(log.slice(0, 5)).toEqual(['A', 'A', 'B', 'C', 'A']);
  });

  it('a shop with nothing in the line has its place when the common waiting line is full', async () => {
    const log: string[] = [];
    const gate = new FairGate(() => limits({ maxQueued: 2, perShopQueued: 4 }));
    const a = Array.from({ length: 6 }, () => ask(gate, 'A', log));
    const b = Array.from({ length: 3 }, () => ask(gate, 'B', log));
    await settle();
    expect(a.filter((job) => job.refused)).toHaveLength(3);
    expect(b.filter((job) => job.started)).toHaveLength(1);
    expect(b.filter((job) => job.refused)).toHaveLength(2);
    const c = ask(gate, 'C', log);
    const d = ask(gate, 'D', log);
    await settle();
    expect(c.refused).toBe(false);
    expect(d.refused).toBe(false);
  });
});

/** A renderer whose renders wait until the test lets them go. */
class HeldRenderer implements PdfRenderer {
  readonly started: string[] = [];
  private readonly held: Array<() => void> = [];
  async render(html: string): Promise<Buffer> {
    this.started.push(html);
    await new Promise<void>((resolve) => this.held.push(resolve));
    return Buffer.from('%PDF-1.4\n%%EOF');
  }
  letGo(): void {
    for (const go of this.held.splice(0)) go();
  }
  letGoOne(): void {
    this.held.shift()?.();
  }
}

const asShop = <T>(tenantId: string, fn: () => T): T =>
  runWithCompanyWriteScope({ tenantId, coCode: '01' }, fn);

describe('renderToPdf: every renderer queues per shop', () => {
  it('a shop alone prints as many at once, and has as many waiting, as the server allows', async () => {
    // The per-shop numbers default to the server's: a shop alone (single mode) keeps the capacity it had.
    expect(PDF_RENDER_LIMITS.perShopConcurrent).toBe(PDF_RENDER_LIMITS.maxConcurrent);
    expect(PDF_RENDER_LIMITS.perShopQueued).toBe(PDF_RENDER_LIMITS.maxQueued);
    const renderer = new HeldRenderer();
    const asked = PDF_RENDER_LIMITS.maxConcurrent + PDF_RENDER_LIMITS.maxQueued + 1;
    const a = Array.from({ length: asked }, (_, i) =>
      asShop('shop-alone', () => renderToPdf(`a${i}`, renderer)).then(
        () => 'done',
        (error) => (error instanceof PdfRendererBusyError ? 'busy' : 'failed'),
      ),
    );
    await settle();
    expect(renderer.started).toHaveLength(PDF_RENDER_LIMITS.maxConcurrent);
    for (let round = 0; round < 30; round += 1) {
      renderer.letGo();
      await settle();
    }
    const answers = await Promise.all(a);
    expect(answers.filter((x) => x === 'done')).toHaveLength(asked - 1);
    expect(answers.filter((x) => x === 'busy')).toHaveLength(1);
  });

  it('a shop alone has as many long documents waiting as the server allows', async () => {
    const renderer = new HeldRenderer();
    const long = 'x'.repeat(PDF_RENDER_LIMITS.longHtmlBytes + 1);
    const asked = 1 + PDF_RENDER_LIMITS.maxLongQueued + 1;
    const a = Array.from({ length: asked }, () =>
      asShop('shop-long', () => renderToPdf(long, renderer)).then(
        () => 'done',
        (error) => (error instanceof PdfRendererBusyError ? 'busy' : 'failed'),
      ),
    );
    await settle();
    expect(renderer.started).toHaveLength(1);
    for (let round = 0; round < 30; round += 1) {
      renderer.letGo();
      await settle();
    }
    const answers = await Promise.all(a);
    expect(answers.filter((x) => x === 'done')).toHaveLength(asked - 1);
    expect(answers.filter((x) => x === 'busy')).toHaveLength(1);
  });

  it("shop B's one print starts when one of A's ends, ahead of A's waiting ones; only A's excess is busy", async () => {
    const renderer = new HeldRenderer();
    const a = Array.from({ length: 20 }, (_, i) =>
      asShop('shop-a', () => renderToPdf(`a${i}`, renderer)).then(
        () => 'done',
        (error) => (error instanceof PdfRendererBusyError ? 'busy' : 'failed'),
      ),
    );
    await settle();
    const b = asShop('shop-b', () => renderToPdf('b', renderer));
    await settle();
    expect(renderer.started).toHaveLength(PDF_RENDER_LIMITS.perShopConcurrent);
    renderer.letGoOne();
    await settle();
    expect(renderer.started.at(-1)).toBe('b');
    for (let round = 0; round < 30; round += 1) {
      renderer.letGo();
      await settle();
    }
    await expect(b).resolves.toBeInstanceOf(Buffer);
    const answers = await Promise.all(a);
    expect(answers.filter((x) => x === 'busy')).toHaveLength(
      20 - PDF_RENDER_LIMITS.perShopConcurrent - PDF_RENDER_LIMITS.perShopQueued,
    );
    expect(answers.filter((x) => x === 'failed')).toHaveLength(0);
  });
});

describe('PDF render limits from the environment', () => {
  it('lowers the per-shop numbers by configuration, and refuses values that are not whole numbers', () => {
    const lowered = pdfRenderLimitsFrom({
      PDF_RENDER_PER_SHOP_CONCURRENT: '1',
      PDF_RENDER_PER_SHOP_QUEUED: '4',
    });
    expect(lowered.perShopConcurrent).toBe(1);
    expect(lowered.perShopQueued).toBe(4);
    expect(pdfRenderLimitsFrom({})).toEqual(PDF_RENDER_LIMITS);
    expect(pdfRenderLimitProblems({ PDF_RENDER_PER_SHOP_QUEUED: '4' })).toEqual([]);
    expect(
      pdfRenderLimitProblems({
        PDF_RENDER_PER_SHOP_CONCURRENT: '0',
        PDF_RENDER_PER_SHOP_QUEUED: 'x',
      }),
    ).toEqual([
      'PDF_RENDER_PER_SHOP_CONCURRENT must be a whole number from 1 to 2',
      'PDF_RENDER_PER_SHOP_QUEUED must be a whole number from 0 to 8',
    ]);
  });
});

describe('BackupDownloadSlots: backups per shop', () => {
  it('one shop alone (single mode) makes backups of its companies as before: one per company, MOST_AT_ONCE in all', () => {
    expect(backupsPerShop({})).toBe(MOST_AT_ONCE);
    expect(backupsPerShop({ APP_MODE: 'single' })).toBe(MOST_AT_ONCE);
    const slots = new BackupDownloadSlots(backupsPerShop({}));
    const taken = Array.from({ length: MOST_AT_ONCE }, (_, i) => slots.take('shop-a', `0${i + 1}`));
    expect(taken.every((slot) => 'release' in slot)).toBe(true);
    expect(slots.take('shop-a', '01')).toEqual({
      refused:
        'A backup of this company is already being made. Wait until it has finished, then try again.',
    });
    expect(slots.take('shop-a', '09')).toEqual({
      refused: 'Other backups are being made now. Try again in a few minutes.',
    });
  });

  it("with many shops (APP_MODE=saas) refuses a shop's second backup at once and still takes the other shops'", () => {
    expect(backupsPerShop({ APP_MODE: 'saas' })).toBe(1);
    const slots = new BackupDownloadSlots(backupsPerShop({ APP_MODE: 'saas' }));
    const first = slots.take('shop-a', '01');
    expect('release' in first).toBe(true);
    expect(slots.take('shop-a', '01')).toEqual({
      refused:
        'A backup of this company is already being made. Wait until it has finished, then try again.',
    });
    expect(slots.take('shop-a', '02')).toEqual({
      refused:
        'Another backup of this shop is being made. Wait until it has finished, then try again.',
    });
    const others = Array.from({ length: MOST_AT_ONCE - 1 }, (_, i) =>
      slots.take(`shop-${i}`, '01'),
    );
    expect(others.every((slot) => 'release' in slot)).toBe(true);
    if ('release' in first) first.release();
    expect('release' in slots.take('shop-a', '02')).toBe(true);
  });
});
