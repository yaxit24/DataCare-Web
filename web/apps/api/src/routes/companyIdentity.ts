import type { FastifyInstance, FastifyRequest, FastifyReply } from 'fastify';
import { withTxBudget } from '../modules/shared/txBudget.js';
import { listScopeCompanies } from '../modules/auth/businessScope.js';
import type { Principal } from '../modules/rbac/authorization.js';
import type { CrmRouteHelpers } from './crm.js';
import {
  COMPANY_FIELDS,
  CompanyIdentityError,
  getCompanyIdentity,
  companyPrintRows,
  nextCompanyCode,
  saveCompanyIdentity,
  deleteCompanyIdentity,
} from '../modules/masters/companyIdentity.js';
import {
  CompanyLockDateError,
  getCompanyLockDate,
  setCompanyLockDate,
} from '../modules/masters/companyLockDate.js';
import {
  CompanyResetError,
  previewCompanyReset,
  resetCompany,
} from '../modules/masters/companyReset.js';

export function registerCompanyIdentityRoutes(
  app: FastifyInstance,
  h: Pick<CrmRouteHelpers, 'prisma' | 'auth' | 'scopeOf' | 'mainUserOf'>,
) {
  const { prisma, auth, scopeOf, mainUserOf } = h;
  // A Company menu right must not bypass the login's company assignments.
  const accessible = async (req: FastifyRequest, code: string) => {
    const principal = (req as FastifyRequest & { principal: Principal }).principal;
    const companies = await listScopeCompanies(prisma, {
      tenantId: scopeOf(req).tenantId,
      loginName: principal.loginName,
      isAdmin: principal.isAdmin,
    });
    if (!companies.some((company) => company.CO_CODE === code))
      throw new CompanyIdentityError('Company is unavailable', 404);
  };
  const schema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      ...Object.fromEntries(
        Object.entries(COMPANY_FIELDS).map(([key, maxLength]) => [
          key,
          { type: 'string', maxLength: key === 'CO_STATE' ? 100 : maxLength },
        ]),
      ),
      importAllParties: { type: 'boolean' },
      expectedVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' },
      sourceCoCode: { type: 'string', maxLength: 2 },
      firstYear: {
        type: 'object',
        additionalProperties: false,
        required: ['coYear'],
        properties: {
          coYear: { type: 'string', maxLength: 9 },
          opDate: { type: 'string' },
          clDate: { type: 'string' },
          yearMonth: { type: 'string', pattern: '^(0[1-9]|1[0-2])$' },
        },
      },
    },
    required: ['CO_CODE', 'CO_NAME'],
  };
  const run = async (reply: any, fn: () => Promise<any>) => {
    try {
      return await fn();
    } catch (e) {
      if (e instanceof CompanyIdentityError)
        return reply.code(e.statusCode).send({ error: 'company-identity', message: e.message });
      if (e instanceof CompanyLockDateError)
        return reply.code(e.statusCode).send({ error: 'company-lock-date', message: e.message });
      if (e instanceof CompanyResetError)
        return reply
          .code(e.statusCode)
          .send({ error: 'company-reset', code: e.code, message: e.message });
      if (e instanceof Error && e.name.endsWith('ValidationError'))
        return reply.code(400).send({ error: e.name, message: e.message });
      throw e;
    }
  };
  app.get('/company-identity/states', auth as any, async (req) =>
    withTxBudget(prisma, scopeOf(req).tenantId, 'read', (tx: any) =>
      tx.$queryRawUnsafe(
        'SELECT "STATE_CODE","STATE_NAME","STATE_SHORT" FROM "STATE_MAST" WHERE tenant_id=$1 ORDER BY "STATE_NAME"',
        scopeOf(req).tenantId,
      ),
    ),
  );
  // MS_COMPANY.cs:6776-6790: the Print right (USER_SET FRM_PRINT, "You Have No Print Rights.....") and the session
  // company's Company.RPT row.
  app.get('/company-identity/print', auth as any, async (req) => ({
    rows: await companyPrintRows(prisma, scopeOf(req).tenantId, scopeOf(req).coCode),
  }));
  // MS_COMPANY.cs:7253-7277: the Lock Date box (CO_SET.LOCK_DATE) of the company that is open. Its current value
  // comes with GET /company-identity/:code.
  app.put(
    '/company-identity/lock-date',
    {
      ...(auth as any),
      schema: {
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['lockDate'],
          properties: { lockDate: { type: 'string', maxLength: 10 } },
        },
      },
    },
    async (req, reply) =>
      run(reply, () =>
        setCompanyLockDate(
          prisma,
          scopeOf(req).tenantId,
          scopeOf(req).coCode,
          (req.body as any).lockDate,
        ),
      ),
  );
  // CLEAR_DATA's next Co Code (MS_COMPANY.cs:5691-5699), deleted companies included (D38).
  app.get('/company-identity/next-code', auth as any, async (req) =>
    nextCompanyCode(prisma, scopeOf(req).tenantId),
  );
  app.get('/company-identity/:code', auth as any, async (req, reply) => {
    return run(reply, async () => {
      await accessible(req, (req.params as any).code);
      const row = await getCompanyIdentity(prisma, scopeOf(req).tenantId, (req.params as any).code);
      if (!row) return reply.code(404).send({ error: 'company-unavailable' });
      // The company's Lock Date (CO_SET.LOCK_DATE) rides along for the Lock Date box (MS_COMPANY.cs:7253-7277).
      return { ...row, ...(await getCompanyLockDate(prisma, scopeOf(req).tenantId, row.CO_CODE)) };
    });
  });
  const save = (edit: boolean) => async (req: FastifyRequest, reply: FastifyReply) =>
    run(reply, async () => {
      const body = req.body as any;
      if (edit) await accessible(req, body.CO_CODE);
      if (!edit && body.sourceCoCode) await accessible(req, body.sourceCoCode);
      return saveCompanyIdentity(
        prisma,
        scopeOf(req).tenantId,
        mainUserOf(req),
        req.body as any,
        edit,
        (app as any).editionPolicy?.code,
      );
    });
  app.post('/company-identity', { ...(auth as any), schema: { body: schema } }, save(false));
  app.put(
    '/company-identity',
    {
      ...(auth as any),
      schema: { body: { ...schema, required: ['CO_CODE', 'CO_NAME', 'expectedVersion'] } },
    },
    save(true),
  );
  app.delete(
    '/company-identity/:code',
    {
      ...(auth as any),
      schema: {
        querystring: {
          type: 'object',
          additionalProperties: false,
          required: ['expectedVersion'],
          properties: { expectedVersion: { type: 'string', pattern: '^[a-f0-9]{64}$' } },
        },
      },
    },
    async (req, reply) =>
      run(reply, async () => {
        await accessible(req, (req.params as any).code);
        return deleteCompanyIdentity(
          prisma,
          scopeOf(req).tenantId,
          (req.params as any).code,
          (req.query as any).expectedVersion,
          scopeOf(req).coCode,
        );
      }),
  );
  // Ctrl+R "Reset Compnay" (MS_COMPANY.cs:6477-6480): admin-only in the route registry and checked again here.
  const resetScope = (req: FastifyRequest, reply: FastifyReply) => {
    const principal = (req as FastifyRequest & { principal?: Principal }).principal;
    if (!principal?.isAdmin) {
      void reply
        .code(403)
        .send({ error: 'forbidden', action: 'delete', message: 'You Have No Rights.....' });
      return null;
    }
    const s = (req as any).session as {
      tenantId: string;
      sid: string;
      coCode: string;
      coYear?: string;
      loginCoCode: string;
      sub: string;
    };
    return {
      tenantId: s.tenantId,
      sessionId: s.sid,
      sessionCoCode: s.coCode,
      sessionCoYear: s.coYear,
      loginCoCode: s.loginCoCode,
      operator: s.sub,
    };
  };
  const codeParam = {
    type: 'object',
    required: ['coCode'],
    properties: { coCode: { type: 'string', minLength: 1, maxLength: 2 } },
  };
  app.get(
    '/companies/:coCode/reset/preview',
    { ...(auth as any), schema: { params: codeParam } },
    async (req, reply) => {
      const scope = resetScope(req, reply);
      if (!scope) return reply;
      return run(reply, () =>
        previewCompanyReset(prisma, scope, String((req.params as any).coCode)),
      );
    },
  );
  app.post(
    '/companies/:coCode/reset',
    {
      ...(auth as any),
      schema: {
        params: codeParam,
        body: {
          type: 'object',
          additionalProperties: false,
          required: ['coCode', 'coName', 'password', 'reason', 'fingerprint'],
          properties: {
            fingerprint: { type: 'string', pattern: '^[a-f0-9]{64}$' },
            coCode: { type: 'string', maxLength: 2 },
            coName: { type: 'string', maxLength: 50 },
            password: { type: 'string', maxLength: 128 },
            reason: { type: 'string', maxLength: 500 },
          },
        },
      },
    },
    async (req, reply) => {
      const scope = resetScope(req, reply);
      if (!scope) return reply;
      return run(reply, () =>
        resetCompany(prisma, scope, String((req.params as any).coCode), req.body as any),
      );
    },
  );
}
