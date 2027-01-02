import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../src/app.js';
import { authorityFor, confirmationFor, getRepair } from '../src/modules/utilities/dataRepair.js';
import { issueAccess } from '../src/modules/auth/jwt.js';
import { getFormEntry } from '../src/modules/rbac/formCatalog.js';
import '../src/modules/utilities/dataRefreshOps.js';
import '../src/modules/utilities/dataRepairOps.js';
import { routePolicyFor } from '../src/modules/rbac/routePolicy.js';

/**
 * Data Refresh and the Data Repair console leave the web (owner decision, 2 Jan 2027): out of the menu, the rights table
 * and the reach of a shop, in single and in saas alike. Their checks and repairs stay for us as the server command
 * (src/data-refresh.ts). These tests prove that no route of either is left for a shop's session, its administrator's
 * included: every old address answers the usual 404, before any business data is read, and no route policy names them.
 * The authority a repair demands is the framework's own and is held here too (and over the command in
 * dataRefreshCommand.db.test.ts).
 */

const SECRET = 'data-repair-authority-test-secret-with-more-than-thirty-two-chars';
const TENANT_ID = 'repair-authority';
const LOGIN_NAME = 'REPAIR_USER';
const COMPANY = '01';
const LOCATION = '01';
const YEAR = '2024-2025';
const SESSION_ID = 'repair-authority-session';

/** Every address the two screens had, with a value for each parameter. */
const OLD_ROUTES = [
  ['GET', '/utilities/data-refresh/operations'],
  ['GET', '/utilities/data-refresh/checks/data-refresh-stock'],
  ['POST', '/utilities/data-refresh/data-refresh-account-contra/preview'],
  ['POST', '/utilities/data-refresh/data-refresh-account-contra/apply'],
  ['GET', '/utilities/data-refresh/runs'],
  ['GET', '/utilities/data-refresh/account/contra/vouchers'],
  ['GET', '/utilities/data-refresh/stock/sales/vouchers'],
  ['POST', '/utilities/data-refresh/runs/1/undo'],
  ['POST', '/utilities/data-refresh'],
  ['GET', '/utilities/data-repair/operations'],
  ['POST', '/utilities/data-repair/karigar-fine/preview'],
  ['POST', '/utilities/data-repair/karigar-fine/apply'],
  ['GET', '/utilities/data-repair/runs'],
] as const;
const TEMPLATES = [
  'GET /utilities/data-refresh/operations',
  'GET /utilities/data-refresh/checks/:id',
  'POST /utilities/data-refresh/:id/preview',
  'POST /utilities/data-refresh/:id/apply',
  'GET /utilities/data-refresh/runs',
  'GET /utilities/data-refresh/account/:family/vouchers',
  'GET /utilities/data-refresh/stock/:area/vouchers',
  'POST /utilities/data-refresh/runs/:runId/undo',
  'POST /utilities/data-refresh',
  'GET /utilities/data-repair/operations',
  'POST /utilities/data-repair/:id/preview',
  'POST /utilities/data-repair/:id/apply',
  'GET /utilities/data-repair/runs',
];

describe('no route policy names Data Refresh or Data Repair', () => {
  it('has no policy for any of their old routes, and no rights form for either', () => {
    for (const key of TEMPLATES) {
      const [method, path] = key.split(' ') as [string, string];
      expect(routePolicyFor(method, path), key).toBeUndefined();
    }
    expect(getFormEntry('Utilities/Data Refresh')).toBeUndefined();
    expect(getFormEntry('Utilities/Data Repair')).toBeUndefined();
  });
});

describe('data repair preview authority metadata', () => {
  const scope = { tenantId: TENANT_ID, coCode: COMPANY, lcCode: LOCATION, coYear: YEAR };

  it('publishes neutral confirmation and authority for the three preview-only operations', () => {
    for (const id of ['data-refresh-account', 'data-refresh-stock', 'data-refresh-old-field']) {
      const operation = getRepair(id);
      expect(operation.applyAvailable, id).toBe(false);
      expect(confirmationFor(operation, scope), id).toBeNull();
      expect(authorityFor(operation, scope), id).toEqual({
        confirmation: null,
        reason: false,
        reauthentication: false,
        backupReference: false,
      });
    }
  });

  it('retains destructive authority for an applicable high-risk operation', () => {
    expect(authorityFor(getRepair('opening-balance'), scope)).toEqual({
      confirmation: `opening-balance ${COMPANY}`,
      reason: true,
      reauthentication: true,
      backupReference: true,
    });
  });
});

type Role = 'USER' | 'ADMIN';

function harness() {
  const state = { role: 'USER' as Role, view: false, edit: false, del: false, print: false };
  const businessQueries: string[] = [];

  const tx = {
    $executeRawUnsafe: vi.fn(async () => 1),
    $queryRawUnsafe: vi.fn(async (sqlValue: unknown, ...params: unknown[]) => {
      const sql = String(sqlValue);
      if (sql.includes('"tenant_feature"')) return []; // dataTypes flag: default on
      // The per-company write key every write transaction takes (companyWriteScope.ts): free here.
      if (sql.includes('pg_try_advisory_xact_lock_shared')) return [{ ok: true }];
      if (sql.includes('FROM "auth_session"')) {
        return [
          {
            tenantId: TENANT_ID,
            dataType: 'C',
            sessionId: SESSION_ID,
            loginName: LOGIN_NAME,
            loginCoCode: COMPANY,
            coCode: COMPANY,
            lcCode: LOCATION,
            coYear: YEAR,
            contextEpoch: '1',
            revoked: false,
            unexpired: true,
            ledgerContext: {
              version: 'server-session-ledger-context-v1',
              status: 'unknown',
              mode: null,
              reason: 'vendor-authority-unresolved',
            },
            refreshJtiHash: '0'.repeat(64),
            expiresAt: new Date(Date.now() + 60_000),
            revokedAt: null,
            revokeReason: null,
          },
        ];
      }
      if (sql.includes('FROM "LOGIN_MAST"')) {
        return [
          {
            CO_CODE: COMPANY,
            LOGIN_NAME,
            LOGIN_PWD: 'unused',
            LOGIN_CATG: state.role,
            USER_UPDATE: 'Y',
            USER_DELETE: 'Y',
            USER_PRINT: 'Y',
            PASSWORD_RESET_REQUIRED: 'N',
            allowed: 'ABC',
            defaultType: 'C',
          },
        ];
      }
      if (sql.includes('FROM "USER_SET"'))
        // The user holds every right of whatever form is asked.
        return [
          {
            FRM_VIEW: state.view ? 'Y' : 'N',
            FRM_EDIT: state.edit ? 'Y' : 'N',
            FRM_DELETE: state.del ? 'Y' : 'N',
            FRM_PRINT: state.print ? 'Y' : 'N',
          },
        ];
      // Anything else means a handler got past authorization and started working.
      businessQueries.push(sql);
      return [];
    }),
  };
  const prisma = { $transaction: vi.fn((fn: (t: typeof tx) => unknown) => fn(tx)) };
  return { state, prisma, businessQueries };
}

for (const mode of ['single', 'saas'] as const)
  describe(`Data Refresh and Data Repair are not found (APP_MODE=${mode})`, () => {
    let app: FastifyInstance;
    let access: string;
    const h = harness();
    const before = process.env.APP_MODE;

    beforeAll(async () => {
      process.env.APP_MODE = mode;
      access = await issueAccess(
        {
          sub: LOGIN_NAME,
          tenantId: TENANT_ID,
          loginCoCode: COMPANY,
          coCode: COMPANY,
          lcCode: LOCATION,
          coYear: YEAR,
          sid: SESSION_ID,
          contextEpoch: '1',
          rights: { userUpdate: true, userDelete: true, userPrint: true },
        },
        SECRET,
      );
      app = await buildApp({
        prisma: h.prisma,
        secret: SECRET,
        secureCookies: false,
        defaultTenantId: TENANT_ID,
        allowTenantHeader: false,
      });
    });
    afterAll(async () => {
      if (app) await app.close();
      if (before === undefined) delete process.env.APP_MODE;
      else process.env.APP_MODE = before;
    });

    it.each(['ADMIN', 'USER'] as const)(
      'answers every old address 404 to a shop session (%s with every right)',
      async (role) => {
        Object.assign(h.state, { role, view: true, edit: true, del: true, print: true });
        for (const [method, url] of OLD_ROUTES) {
          const response = await app.inject({
            method,
            url,
            headers: { cookie: `access=${access}` },
            ...(method === 'POST' ? { payload: {} } : {}),
          });
          expect(response.statusCode, `${method} ${url}`).toBe(404);
        }
        expect(h.businessQueries, 'an old address reads no business data').toEqual([]);
      },
    );

    it('answers an old address 404 without a session too, as any unknown one', async () => {
      const response = await app.inject({ method: 'GET', url: '/utilities/data-repair/runs' });
      expect(response.statusCode).toBe(404);
    });
  });
