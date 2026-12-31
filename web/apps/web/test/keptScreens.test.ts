import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createKeptScreens, unsavedLabels, waitingMenus } from '../lib/keptScreens';
import { createSaveLedger } from '../lib/saveCommand';
import { clearUnsavedEntry, hasUnsavedEntry, markUnsavedEntry } from '../lib/unsavedEntry';

const SALES = { href: '/txn/sales', label: 'Sales', api: '/sales' };
const PURCHASE = { href: '/txn/purchase', label: 'Purchase', api: '/purchases' };
const Screen = () => null;

/** O3: one entry per menu waits in the memory of the page, and only an entry that is not saved. */
describe('the entry that waits while another screen is open', () => {
  afterEach(clearUnsavedEntry);
  const typedAndLeft = () => {
    const kept = createKeptScreens();
    kept.arrive(SALES, Screen, '');
    markUnsavedEntry();
    kept.leave(SALES);
    return kept;
  };
  const waits = (kept: ReturnType<typeof createKeptScreens>) =>
    waitingMenus(kept.read()).map((menu) => menu.label);

  it('keeps the same screen and gives it back unsaved', () => {
    const kept = typedAndLeft();
    const [sale] = kept.read().screens;
    expect(waits(kept)).toEqual(['Sales']);
    kept.arrive(PURCHASE, Screen, '');
    kept.leave(PURCHASE);
    kept.arrive(SALES, Screen, '');
    expect(kept.read().screens.map((screen) => screen.key)).toEqual([sale!.key]);
    expect(waits(kept)).toEqual([]);
    expect(hasUnsavedEntry()).toBe(true);
  });

  it('does not count the next screen, opened and left empty, as an entry', () => {
    const kept = typedAndLeft();
    kept.arrive(PURCHASE, Screen, '');
    expect(hasUnsavedEntry()).toBe(false);
    kept.leave(PURCHASE);
    expect(waits(kept)).toEqual(['Sales']);
  });

  it('closes a screen in which nothing was typed, or whose entry was saved, cancelled or left by Exit', () => {
    const kept = createKeptScreens();
    kept.arrive(SALES, Screen, '');
    kept.leave(SALES);
    expect(kept.read().screens).toEqual([]);
    kept.arrive(SALES, Screen, '');
    markUnsavedEntry();
    expect(kept.saved(kept.owner(), 'POST /sales', { vchNo: 7 })).toBe(false);
    kept.leave(SALES);
    expect(kept.read().screens).toEqual([]);
  });

  it('asks before a voucher named by a report takes the place of the entry', () => {
    const kept = typedAndLeft();
    const key = kept.read().screens[0]!.key;
    kept.arrive(SALES, Screen, '?vchNo=00012&coBook=SL');
    expect(kept.read().question).toEqual({ label: 'Sales', vchNo: '00012' });
    kept.leave(SALES); // No: back to the report
    expect(kept.read().question).toBeNull();
    expect(waits(kept)).toEqual(['Sales']);
    kept.arrive(SALES, Screen, '?vchNo=00012&coBook=SL');
    kept.openAsked();
    expect(waits(kept)).toEqual([]);
    expect(kept.read().screens).toHaveLength(1);
    expect(kept.read().screens[0]!.key).not.toBe(key);
  });

  it('shows a voucher that was itself opened by a report again without a question', () => {
    const kept = createKeptScreens();
    kept.arrive(SALES, Screen, '?vchNo=00012');
    markUnsavedEntry();
    kept.leave(SALES);
    kept.arrive(SALES, Screen, '?vchNo=00012');
    expect(kept.read().question).toBeNull();
    expect(waits(kept)).toEqual([]);
  });

  it('closes the waiting screen when its own Save is answered, and only then', () => {
    const kept = typedAndLeft();
    const sale = kept.read().screens[0]!.key;
    kept.arrive(PURCHASE, Screen, '');
    markUnsavedEntry();
    expect(kept.saved(kept.owner(), 'POST /purchases', { vchNo: 3 })).toBe(false);
    expect(waits(kept)).toEqual(['Sales']);
    markUnsavedEntry();
    expect(kept.saved(sale, 'POST /masters/party-master', {})).toBe(false); // a new party is no Save of the bill
    expect(waits(kept)).toEqual(['Sales']);
    expect(kept.saved(sale, 'POST /sales', { vchNo: 12 })).toBe(true);
    expect(waits(kept)).toEqual([]);
    expect(kept.read().notice).toBe('Sales: the entry you left is saved — Voucher #12.');
    expect(hasUnsavedEntry()).toBe(true); // the purchase on the screen is not
  });

  it('tells two menus apart that save under one address', () => {
    const CASH = { href: '/txn/receipt', label: 'Cash Received', api: '/receipts' };
    const BANK = { href: '/txn/receipt?mode=BANK', label: 'Bank Received', api: '/receipts' };
    const kept = createKeptScreens();
    kept.arrive(CASH, Screen, '');
    const cash = kept.owner();
    markUnsavedEntry();
    kept.leave(CASH);
    kept.arrive(BANK, Screen, '?mode=BANK');
    markUnsavedEntry();
    expect(kept.saved(kept.owner(), 'POST /receipts/multi', { vchNo: 4 })).toBe(false);
    expect(waits(kept)).toEqual(['Cash Received']);
    expect(hasUnsavedEntry()).toBe(false);
    expect(kept.saved(cash, 'POST /receipts/multi', { vchNo: 5 })).toBe(true);
    expect(waits(kept)).toEqual([]);
  });

  it('names the open entry too when the page closes, also when it is the only one', () => {
    const kept = typedAndLeft();
    kept.arrive(PURCHASE, Screen, '');
    expect(unsavedLabels(kept)).toEqual(['Sales']);
    markUnsavedEntry();
    expect(unsavedLabels(kept)).toEqual(['Sales', 'Purchase']);
    kept.clear();
    expect(unsavedLabels(kept)).toEqual(['Purchase']);
    const master = createKeptScreens();
    expect(unsavedLabels(master)).toEqual(['the open screen']);
  });

  it('forgets every waiting entry with the company, the year or the user', () => {
    const kept = typedAndLeft();
    kept.clear();
    expect(kept.read().screens).toEqual([]);
  });

  it('keeps the key of a Save whose answer never came, for the waiting screen only', async () => {
    const kept = typedAndLeft();
    let made = 0;
    const saves = createSaveLedger(() => `key-${++made}`);
    const sent: string[] = [];
    const lost = (address: string) =>
      saves
        .run(
          address,
          'same',
          (key) => (sent.push(key), Promise.reject(new Error('line down'))),
          () => false,
        )
        .catch(() => {});
    const sale = kept.saveName(kept.read().screens[0]!.key, 'POST /sales');
    const contra = kept.saveName(null, 'POST /contra');
    await lost(sale);
    await lost(contra);
    saves.reset(kept.keepsKeyOf);
    await lost(sale);
    await lost(contra);
    expect(sent).toEqual(['key-1', 'key-2', 'key-1', 'key-3']);
  });
});

it('no screen goes to `/`: that address takes the frame down with every waiting entry (START_PAGE)', () => {
  const root = join(import.meta.dirname, '..');
  const files = ['app/(app)', 'components', 'lib'].flatMap((folder) =>
    readdirSync(join(root, folder), { recursive: true, encoding: 'utf8' })
      .filter((name) => /\.tsx?$/.test(name))
      .map((name) => join(root, folder, name)),
  );
  expect(files.length).toBeGreaterThan(300);
  const away = files.filter((file) =>
    /\.(push|replace)\(\s*['"`]\/['"`]|href=["']\/["']/.test(readFileSync(file, 'utf8')),
  );
  expect(away).toEqual([]);
});

it('everything a kept screen writes goes out as that screen (lib/screenApi.ts), also when it was left before', () => {
  const root = join(import.meta.dirname, '..');
  const read = (file: string) => readFileSync(join(root, file), 'utf8');
  const pages = readdirSync(join(root, 'app/(app)'), { recursive: true, encoding: 'utf8' })
    .map((name) => join('app/(app)', name))
    .filter((name) => name.endsWith('page.tsx') && read(name).includes('keptScreen('));
  expect(pages.length).toBe(18);
  // Every file the pages use, helpers of helpers too.
  const seen = new Set<string>();
  const queue = [...pages];
  for (let file = queue.pop(); file; file = queue.pop()) {
    if (seen.has(file)) continue;
    seen.add(file);
    for (const [, path] of read(file).matchAll(/from '(\.[^']+)'/g)) {
      const base = join(dirname(file), path!);
      const found = [`${base}.tsx`, `${base}.ts`].find((name) => existsSync(join(root, name)));
      if (found) queue.push(found);
    }
  }
  expect(seen.size).toBeGreaterThan(200);
  const direct = [...seen].filter((file) =>
    [...read(file).matchAll(/import \{([^}]*)\} from '[./]*(?:lib\/)?api'/g)].some(([, names]) =>
      /\b(post|postCommand|put|del)\b/.test(names!),
    ),
  );
  expect(direct).toEqual([]);
});
