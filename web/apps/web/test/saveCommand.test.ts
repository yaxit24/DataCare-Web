import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createOpenedVersions } from '../lib/openedVersions';
import {
  createBackGuard,
  hasUnsavedEntry,
  holdsEntry,
  isEntryBox,
  clearUnsavedEntry,
} from '../lib/unsavedEntry';

/** One Save pressed twice, without an answer, or after the login ended (docs/handbook/web/web-conditions.md). */
const CONTEXT = {
  sessionId: '11111111-1111-4111-8111-111111111111',
  contextEpoch: '7',
  coCode: '01',
  lcCode: '01',
  coYear: '2025-2026',
};
const NEW_SESSION = {
  ...CONTEXT,
  sessionId: '22222222-2222-4222-8222-222222222222',
  contextEpoch: '2',
};
const me = (context: object, extra = {}) => ({
  user: 'clerk',
  tenantKey: 'shop',
  dataType: 'A',
  context,
  ...extra,
});
const response = (body: unknown, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status });
const failure = (promise: Promise<unknown>) =>
  promise.then(
    () => {
      throw new Error('expected a refusal');
    },
    (error: any) => error,
  );

describe('one Save, however often it is pressed', () => {
  let api: typeof import('../lib/api');
  let fetcher: ReturnType<typeof vi.fn<typeof fetch>>;
  beforeEach(async () => {
    vi.resetModules();
    fetcher = vi.fn<typeof fetch>();
    vi.stubGlobal('fetch', fetcher);
    api = await import('../lib/api');
    fetcher.mockResolvedValueOnce(response(me(CONTEXT)));
    await api.get('/me');
    fetcher.mockReset();
  });
  afterEach(() => vi.unstubAllGlobals());
  const keyAt = (call: number) =>
    new Headers(fetcher.mock.calls[call]![1]!.headers).get('idempotency-key');
  const draft = { coBook: 'PR', amount: 10 };

  it('sends a second press only once, also for a page that keeps no key of its own', async () => {
    let answer!: (r: Response) => void;
    fetcher.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    const [first, second] = [api.post('/purchases', draft), api.post('/purchases', { ...draft })];
    expect((await failure(api.post('/purchases', { ...draft, amount: 11 }))).body).toMatchObject({
      error: 'save-under-way',
      message: expect.stringContaining('still under way'),
    });
    answer(response({ vchNo: 1 }, 201));
    expect(await Promise.all([first, second])).toEqual([{ vchNo: 1 }, { vchNo: 1 }]);
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(keyAt(0)).toMatch(/^[0-9a-f-]{36}$/);
  });

  it.each([
    ['no answer', () => Promise.reject(new TypeError('Failed to fetch'))],
    ['a proxy fault page', () => Promise.resolve(response('Internal Server Error', 500))],
  ])(
    'asks again under the same key after %s, and starts a new key after the answer',
    async (_n, lost) => {
      fetcher.mockImplementationOnce(lost as never);
      const error = await failure(api.post('/contra', draft));
      expect(error).toBeInstanceOf(api.ApiError);
      expect(error.status).toBeGreaterThanOrEqual(500);
      expect(error.body.message).toContain('Your entry is still on the screen');
      expect(error.message).toBe(error.body.message);
      fetcher.mockImplementation(async () => response({ vchNo: 2 }, 201));
      await api.post('/contra', draft);
      await api.post('/contra', draft);
      expect(keyAt(1)).toBe(keyAt(0));
      expect(keyAt(2)).not.toBe(keyAt(1));
    },
  );

  it.each(['put', 'del'] as const)(
    'sends a %s again under its key, each voucher its own',
    async (verb) => {
      fetcher.mockRejectedValueOnce(new TypeError('Failed to fetch'));
      await failure(api[verb]('/sales/00001?coBook=SL', draft));
      fetcher.mockImplementation(async () => response({ ok: true }));
      await api[verb]('/sales/00002?coBook=SL', draft);
      await api[verb]('/sales/00001?coBook=SL', draft);
      expect(keyAt(1)).not.toBe(keyAt(0));
      expect(keyAt(2)).toBe(keyAt(0));
    },
  );

  it("a spent page key is replaced, so the changed entry can be saved as the server's message says", async () => {
    const told = { error: 'idempotency-key-reused', message: 'it is voucher 00005' };
    fetcher.mockResolvedValueOnce(response(told, 409));
    const error = await failure(api.postCommand('/sales', draft, 'page-key'));
    expect(error.message).toBe('it is voucher 00005');
    fetcher.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await failure(api.postCommand('/sales', draft, 'page-key'));
    fetcher.mockResolvedValueOnce(response({ vchNo: 6 }, 201));
    await api.postCommand('/sales', draft, 'page-key');
    expect([keyAt(0), keyAt(1) === 'page-key', keyAt(2) === keyAt(1)]).toEqual([
      'page-key',
      false,
      true,
    ]);
  });

  it('leaving the screen ends its unfinished Save', async () => {
    fetcher.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await failure(api.post('/purchases', draft));
    api.leaveSaves();
    fetcher.mockResolvedValueOnce(response({ vchNo: 1 }, 201));
    await api.post('/purchases', draft);
    expect(keyAt(1)).not.toBe(keyAt(0));
  });

  it('says what an unguarded write and a read without an answer mean', async () => {
    fetcher.mockRejectedValue(new TypeError('Failed to fetch'));
    expect((await failure(api.post('/journal', draft))).message).toContain(
      'look whether it is there',
    );
    expect((await failure(api.get('/journal'))).message).toBe(
      'No answer from the server. Check the line and try again.',
    );
  });

  it('sends the version a cash voucher was opened with', async () => {
    fetcher.mockResolvedValueOnce(response({ version: 'v1', amount: 5 }));
    await api.get('/receipts/00004?coBook=RCT');
    fetcher.mockImplementation(async () => response({ vchNo: 4 }));
    await api.put('/receipts/multi/00004', { coBook: 'RCT', lines: [] });
    expect(JSON.parse(String(fetcher.mock.calls[1]![1]!.body))).toEqual({
      coBook: 'RCT',
      lines: [],
      expectedVersion: 'v1',
    });
    await api.del('/receipts/00004', { coBook: 'RCT' });
    expect(JSON.parse(String(fetcher.mock.calls[2]![1]!.body))).toEqual({ coBook: 'RCT' });
  });

  describe('the login ended while the voucher was entered', () => {
    const signedOut = () => response({ error: 'session-invalid' }, 401);
    it('says so, and after a new sign-in saves the entry once under the same key', async () => {
      fetcher
        .mockResolvedValueOnce(signedOut())
        .mockResolvedValueOnce(response({ error: 'invalid-refresh' }, 401));
      const error = await failure(api.post('/purchases', draft));
      expect(error.body.message).toContain('Sign in again in a new tab');
      expect(api.getPageContextState().status).toBe('ready');
      fetcher
        .mockResolvedValueOnce(response({ error: 'context-stale' }, 409))
        .mockResolvedValueOnce(response(me(NEW_SESSION)))
        .mockResolvedValueOnce(response({ vchNo: 3 }, 201));
      await expect(api.post('/purchases', draft)).resolves.toEqual({ vchNo: 3 });
      expect(new Headers(fetcher.mock.calls[4]![1]!.headers).get('x-session-context-id')).toBe(
        NEW_SESSION.sessionId,
      );
      expect(keyAt(4)).toBe(keyAt(0));
      expect(api.getPageContextState()).toMatchObject({ status: 'ready', context: NEW_SESSION });
    });

    it.each([
      ['another company', me({ ...NEW_SESSION, coCode: '02' })],
      ['another year', me({ ...NEW_SESSION, coYear: '2024-2025' })],
      ['no year yet', me({ ...NEW_SESSION, coYear: null })],
      ['another user', me(NEW_SESSION, { user: 'other' })],
      ['another shop', me(NEW_SESSION, { tenantKey: 'elsewhere' })],
      ['another data type', me(NEW_SESSION, { dataType: 'B' })],
    ])('does not save into a sign-in for %s, and waits for the right one', async (_n, other) => {
      fetcher
        .mockResolvedValueOnce(response({ error: 'context-stale' }, 409))
        .mockResolvedValueOnce(response(other));
      const error = await failure(api.post('/purchases', draft));
      expect(error.body.error).toBe('sign-in-elsewhere');
      expect(fetcher).toHaveBeenCalledTimes(2);
      expect(api.getPageContextState()).toMatchObject({ status: 'ready', context: CONTEXT });
    });

    it('keeps the page frozen when its own session moved to another company', async () => {
      fetcher
        .mockResolvedValueOnce(response({ error: 'context-stale' }, 409))
        .mockResolvedValueOnce(response(me({ ...CONTEXT, contextEpoch: '8', coCode: '02' })));
      expect((await failure(api.post('/purchases', draft))).code).toBe('context-stale');
      expect(api.getPageContextState().status).toBe('stale');
    });
  });

  it('refreshes the token in one tab at a time', async () => {
    const request = vi.fn((_name: string, run: () => Promise<unknown>) => run());
    vi.stubGlobal('navigator', { locks: { request } });
    fetcher
      .mockResolvedValueOnce(response({ error: 'invalid-token' }, 401))
      .mockResolvedValueOnce(response({ context: CONTEXT }))
      .mockResolvedValueOnce(response({ rows: [] }));
    await api.get('/orders');
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('the versions of opened vouchers', () => {
  it('belong to one voucher of one book, and give way to a version the screen sends itself', () => {
    const versions = createOpenedVersions();
    versions.opened(null, '/stock/tag-cancel/00003?coBook=TGC', { version: 'a' });
    expect(versions.bodyFor(null, '/stock/tag-cancel/3?coBook=TGC', {})).toEqual({
      expectedVersion: 'a',
    });
    const others: [string, Record<string, unknown>][] = [
      ['/stock/tag-cancel/00004', { coBook: 'TGC' }],
      ['/stock/tag-cancel/00003', { coBook: 'TG2' }],
      ['/stock/stock-adjust/00003', { coBook: 'TGC' }],
      ['/sales/00003', { coBook: 'TGC' }],
      ['/stock/tag-cancel/00003', { coBook: 'TGC', expectedVersion: 'own' }],
    ];
    for (const [path, body] of others) expect(versions.bodyFor(null, path, body)).toBe(body);
  });

  it('belong to the screen that read the voucher: another one does not renew them', () => {
    const versions = createOpenedVersions();
    const path = '/receipts/00007?coBook=CR';
    versions.opened(1, path, { version: 'a' });
    versions.opened(2, path, { version: 'b' });
    expect(versions.bodyFor(1, path, {})).toEqual({ expectedVersion: 'a' });
    expect(versions.bodyFor(2, path, {})).toEqual({ expectedVersion: 'b' });
  });
});

describe('the browser Back on an unsaved entry', () => {
  function browser() {
    const stack: unknown[] = ['list', 'form'];
    let at = 1;
    let guard: ReturnType<typeof createBackGuard>;
    const move = (delta: number) => {
      at += delta;
      guard.moved(stack[at]);
    };
    const history = {
      get state() {
        return stack[at];
      },
      pushState(state: unknown) {
        stack.splice(++at, Infinity, state);
      },
      back: () => move(-1),
      go: (delta: number) => move(delta),
    };
    const pressBack = history.back;
    const warn = vi.fn();
    guard = createBackGuard(history, warn);
    return { guard, history, pressBack, warn, where: () => stack[at] };
  }
  it('stays once and says so; the second Back leaves', () => {
    const b = browser();
    b.guard.typed('/txn/sales');
    b.guard.typed('/txn/sales');
    b.pressBack();
    expect([b.where(), b.warn.mock.calls.length, hasUnsavedEntry()]).toEqual(['form', 1, true]);
    b.pressBack();
    expect(b.where()).toBe('list');
  });
  it('Esc and Exit, and Back after a save, leave at once', () => {
    const esc = browser();
    esc.guard.typed('/txn/sales');
    esc.history.back();
    expect([esc.where(), esc.warn.mock.calls.length]).toEqual(['list', 0]);
    const saved = browser();
    saved.guard.typed('/txn/sales');
    clearUnsavedEntry();
    saved.pressBack();
    expect([saved.where(), saved.warn.mock.calls.length]).toEqual(['list', 0]);
  });
  it('guards entries, not report filters', () => {
    expect(
      ['/txn/sales', '/masters/party', '/reports/ledger', '/dashboard'].map(holdsEntry),
    ).toEqual([true, true, false, false]);
    expect(['Amount', null, 'Voucher No', 'Vch No', 'Search records'].map(isEntryBox)).toEqual([
      true,
      true,
      false,
      false,
      false,
    ]);
  });
});
