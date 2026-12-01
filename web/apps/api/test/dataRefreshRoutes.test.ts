import Fastify, { type FastifyInstance } from 'fastify';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerDataRepairRoutes } from '../src/routes/dataRepair.js';
import { previewRepair, RepairError } from '../src/modules/utilities/dataRepair.js';
import { stockCheck } from '../src/modules/utilities/stockRefresh.js';
import { undoRun } from '../src/modules/utilities/dataRefreshUndo.js';

vi.mock('../src/modules/utilities/stockRefresh.js', async (original) => ({
  ...(await original<typeof import('../src/modules/utilities/stockRefresh.js')>()),
  stockCheck: vi.fn(),
}));
vi.mock('../src/modules/utilities/dataRepair.js', async (original) => ({
  ...(await original<typeof import('../src/modules/utilities/dataRepair.js')>()),
  previewRepair: vi.fn(),
}));
vi.mock('../src/modules/utilities/dataRefreshUndo.js', async (original) => ({
  ...(await original<typeof import('../src/modules/utilities/dataRefreshUndo.js')>()),
  undoRun: vi.fn(),
}));

/**
 * The two routes WP-D3 added to Data Refresh, as an API contract (engineering standards §3, testing §7): a JSON Schema for
 * params, query and body with `additionalProperties: false` and no coercion, a 400 `invalid-request` that names the
 * offending field paths, and the typed taxonomy for business refusals. No database: the handlers are mocked, so this
 * proves only what the route accepts and how it answers.
 */
const SCOPE = { tenantId: 't', coCode: '01', lcCode: '01', coYear: '2026-2027' };

describe('Data Refresh route contract (stock list, undo)', () => {
  let app: FastifyInstance;
  let allowed = true;
  const stock = vi.mocked(stockCheck);
  const undo = vi.mocked(undoRun);
  const preview = vi.mocked(previewRepair);

  beforeEach(() => {
    allowed = true;
    stock.mockReset().mockResolvedValue({ area: 'sales' } as never);
    undo.mockReset().mockResolvedValue({ runId: '17', undoRunId: '18' } as never);
    preview.mockReset().mockResolvedValue({ operationId: 'data-refresh-stock' } as never);
    app = Fastify();
    registerDataRepairRoutes(app, {
      prisma: {},
      auth: { preHandler: async () => {} },
      guard: (_req, reply) => {
        if (allowed) return true;
        void reply.code(403).send({ error: 'forbidden', action: 'print' });
        return false;
      },
      sess: () => ({ ...SCOPE, sub: 'op', loginCoCode: '01' }),
      run: async (_reply, _status, fn) => fn(),
    });
  });
  afterEach(async () => {
    await app.close();
  });

  const list = (query: string, area = 'sales') =>
    app.inject({ method: 'GET', url: `/utilities/data-refresh/stock/${area}/vouchers${query}` });
  const undoCall = (runId: string, payload?: unknown) =>
    app.inject({
      method: 'POST',
      url: `/utilities/data-refresh/runs/${runId}/undo`,
      ...(payload === undefined ? {} : { payload: payload as never }),
    });

  describe('GET /utilities/data-refresh/stock/:area/vouchers', () => {
    it('takes typed paging values and passes numbers, not strings, to the check', async () => {
      const res = await list('?offset=40&limit=20&status=differs');
      expect(res.statusCode, res.body).toBe(200);
      expect(stock).toHaveBeenCalledWith(
        expect.anything(),
        'sales',
        { tenantId: 't', coCode: '01', lcCode: '01', coYear: '2026-2027' },
        { offset: 40, limit: 20, status: 'differs' },
      );
    });

    it('applies its paging defaults in the handler, not in the schema', async () => {
      const res = await list('');
      expect(res.statusCode, res.body).toBe(200);
      expect(stock.mock.calls[0]![3]).toEqual({ offset: 0, limit: 50, status: undefined });
    });

    it.each([
      ['offset=-1', 'query.offset'],
      ['offset=1.5', 'query.offset'],
      ['offset=1000000', 'query.offset'],
      ['limit=0', 'query.limit'],
      ['limit=101', 'query.limit'],
      ['limit=abc', 'query.limit'],
      ['limit=5&limit=6', 'query.limit'],
      ['status=bogus', 'query.status'],
      ['status=', 'query.status'],
    ])('refuses %s with invalid-request naming %s, and runs nothing', async (query, field) => {
      const res = await list(`?${query}`);
      expect(res.statusCode, res.body).toBe(400);
      expect(res.json()).toMatchObject({ error: 'invalid-request', fields: [field] });
      expect(stock).not.toHaveBeenCalled();
    });

    it('refuses a query field the schema does not name (no silent stripping)', async () => {
      const res = await list('?limit=5&coCode=02&lcCode=02');
      expect(res.statusCode, res.body).toBe(400);
      expect(res.json()).toMatchObject({
        error: 'invalid-request',
        fields: ['query.coCode', 'query.lcCode'],
      });
      expect(stock).not.toHaveBeenCalled();
    });

    it('refuses an area that is not a plain identifier', async () => {
      const res = await list('', 'Sales_1');
      expect(res.statusCode, res.body).toBe(400);
      expect(res.json()).toMatchObject({ error: 'invalid-request', fields: ['params.area'] });
    });

    it('answers an unknown area 404 and an incomplete session scope 422', async () => {
      stock.mockRejectedValueOnce(new RepairError('unknown-operation', 'unknown stock area: x'));
      const missing = await list('', 'nothing');
      expect(missing.statusCode).toBe(404);
      expect(missing.json()).toMatchObject({ error: 'unknown-operation' });
      stock.mockRejectedValueOnce(new RepairError('scope-incomplete', 'needs a year'));
      const incomplete = await list('');
      expect(incomplete.statusCode).toBe(422);
      expect(incomplete.json()).toMatchObject({ error: 'scope-incomplete' });
    });

    it('checks the right before it looks at the request', async () => {
      allowed = false;
      const res = await list('?limit=bogus');
      expect(res.statusCode).toBe(403);
      expect(stock).not.toHaveBeenCalled();
    });

    it('does not leak an unexpected failure', async () => {
      stock.mockRejectedValueOnce(new Error('relation "MAIN_STOCK" secret detail'));
      const res = await list('');
      expect(res.statusCode).toBe(500);
      expect(res.json()).toEqual({ error: 'internal-error', requestId: expect.any(String) });
      expect(res.body).not.toContain('secret');
    });
  });

  describe('GET /utilities/data-refresh/checks/:id', () => {
    const check = (id: string, query = '') =>
      app.inject({ method: 'GET', url: `/utilities/data-refresh/checks/${id}${query}` });

    it.each(['data-refresh-stock', 'data-refresh-old-field'])(
      'reads the pure check %s with the session scope and the operator',
      async (id) => {
        const res = await check(id);
        expect(res.statusCode, res.body).toBe(200);
        expect(preview).toHaveBeenCalledWith(
          expect.anything(),
          id,
          { tenantId: 't', coCode: '01', lcCode: '01', coYear: '2026-2027' },
          'op',
        );
      },
    );

    it.each([
      ['approval-reconcile'],
      ['data-refresh-account'],
      ['data-refresh-field-update'],
      ['nothing'],
    ])('refuses %s: it is not a pure check', async (id) => {
      const res = await check(id);
      expect(res.statusCode, res.body).toBe(400);
      expect(res.json()).toMatchObject({ error: 'invalid-request', fields: ['params.id'] });
      expect(preview).not.toHaveBeenCalled();
    });

    it('refuses a query field: a check takes none', async () => {
      const res = await check('data-refresh-stock', '?coCode=02&limit=5');
      expect(res.statusCode, res.body).toBe(400);
      expect(res.json()).toMatchObject({
        error: 'invalid-request',
        fields: ['query.coCode', 'query.limit'],
      });
      expect(preview).not.toHaveBeenCalled();
    });

    it('answers a refusal of the framework in the typed taxonomy, and checks the right first', async () => {
      preview.mockRejectedValueOnce(new RepairError('scope-incomplete', 'needs a year'));
      const refused = await check('data-refresh-stock');
      expect(refused.statusCode).toBe(422);
      expect(refused.json()).toEqual({ error: 'scope-incomplete', message: 'needs a year' });
      allowed = false;
      expect((await check('nothing')).statusCode).toBe(403);
    });

    it('is the way the screen learns which operations are pure checks', async () => {
      const res = await app.inject({ method: 'GET', url: '/utilities/data-refresh/operations' });
      expect(res.statusCode, res.body).toBe(200);
      const operations = res.json().operations as Array<{ id: string; check: boolean }>;
      expect(
        operations
          .filter((o) => o.check)
          .map((o) => o.id)
          .sort(),
      ).toEqual(['data-refresh-old-field', 'data-refresh-stock']);
      expect(operations.length).toBeGreaterThanOrEqual(6);
    });
  });

  describe('POST /utilities/data-refresh/runs/:runId/undo', () => {
    const full = {
      reason: 'put the postings back as they were',
      confirmation: 'undo data-refresh-account-contra 01',
      operatorPassword: 'a-password',
      backupReference: 'f'.repeat(64),
    };

    it('passes the typed body and the session to the undo', async () => {
      const res = await undoCall('17', full);
      expect(res.statusCode, res.body).toBe(200);
      expect(undo).toHaveBeenCalledWith(
        expect.anything(),
        '17',
        { tenantId: 't', coCode: '01', lcCode: '01', coYear: '2026-2027' },
        { operator: 'op', loginCoCode: '01', ...full },
      );
    });

    it('accepts an empty body: the repair itself says what authority it needs', async () => {
      const res = await undoCall('17', {});
      expect(res.statusCode, res.body).toBe(200);
      expect(undo.mock.calls[0]![3]).toEqual({
        operator: 'op',
        loginCoCode: '01',
        reason: undefined,
        confirmation: undefined,
        operatorPassword: undefined,
        backupReference: undefined,
      });
    });

    it.each([['abc'], ['0x10'], ['1e3'], ['-1'], ['1.5'], ['1234567890123456789']])(
      'refuses the run id %s and undoes nothing',
      async (runId) => {
        const res = await undoCall(runId, {});
        expect(res.statusCode, res.body).toBe(400);
        expect(res.json()).toMatchObject({ error: 'invalid-request', fields: ['params.runId'] });
        expect(undo).not.toHaveBeenCalled();
      },
    );

    it.each([
      ['a number where text belongs (no coercion)', { reason: 5 }, 'body.reason'],
      ['a null password', { operatorPassword: null }, 'body.operatorPassword'],
      ['an over-long reason', { reason: 'x'.repeat(501) }, 'body.reason'],
      [
        'an over-long backup reference',
        { backupReference: 'f'.repeat(129) },
        'body.backupReference',
      ],
      ['an object where text belongs', { confirmation: { a: 1 } }, 'body.confirmation'],
    ])('refuses %s', async (_name, payload, field) => {
      const res = await undoCall('17', payload);
      expect(res.statusCode, res.body).toBe(400);
      expect(res.json()).toMatchObject({ error: 'invalid-request', fields: [field] });
      expect(undo).not.toHaveBeenCalled();
    });

    it('refuses a field the schema does not name, by its path', async () => {
      const res = await undoCall('17', { reason: 'ok', coCode: '02', lcCode: '02', runId: '9' });
      expect(res.statusCode, res.body).toBe(400);
      expect(res.json()).toMatchObject({
        error: 'invalid-request',
        fields: ['body.coCode', 'body.lcCode', 'body.runId'],
      });
      expect(undo).not.toHaveBeenCalled();
    });

    it('refuses a missing body and a body that is not an object', async () => {
      const missing = await undoCall('17');
      expect(missing.statusCode, missing.body).toBe(400);
      expect(missing.json()).toMatchObject({ error: 'invalid-request', fields: ['body'] });
      for (const raw of ['[]', '"text"', '7', 'null']) {
        const res = await app.inject({
          method: 'POST',
          url: '/utilities/data-refresh/runs/17/undo',
          headers: { 'content-type': 'application/json' },
          payload: raw,
        });
        expect(res.statusCode, `${raw}: ${res.body}`).toBe(400);
        expect(res.json()).toMatchObject({ error: 'invalid-request' });
      }
      expect(undo).not.toHaveBeenCalled();
    });

    it.each([
      ['run-not-found', 404],
      ['unknown-operation', 404],
      ['already-undone', 409],
      ['changed-since', 409],
      ['not-undoable', 422],
      ['not-reversible', 422],
      ['confirmation-required', 422],
      ['reason-required', 422],
      ['backup-reference-required', 422],
      ['backup-reference-unknown', 422],
      ['backup-reference-stale', 422],
      ['reauthentication-required', 403],
      ['reauthentication-failed', 403],
    ])('answers the refusal %s with status %i and its code', async (code, status) => {
      undo.mockRejectedValueOnce(new RepairError(code, `message for ${code}`));
      const res = await undoCall('17', {});
      expect(res.statusCode, res.body).toBe(status);
      expect(res.json()).toEqual({ error: code, message: `message for ${code}` });
    });

    it('checks the right before it looks at the request', async () => {
      allowed = false;
      const res = await undoCall('abc', { nonsense: true });
      expect(res.statusCode).toBe(403);
      expect(undo).not.toHaveBeenCalled();
    });

    it('does not leak an unexpected failure', async () => {
      undo.mockRejectedValueOnce(new Error('duplicate key violates secret constraint'));
      const res = await undoCall('17', {});
      expect(res.statusCode).toBe(500);
      expect(res.json()).toEqual({ error: 'internal-error', requestId: expect.any(String) });
      expect(res.body).not.toContain('secret');
    });
  });
});
