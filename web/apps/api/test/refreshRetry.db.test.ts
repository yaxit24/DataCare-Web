import { randomUUID } from 'node:crypto';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * The answer to a token refresh is lost and the page asks again with the same number (`x-refresh-attempt`): it gets new
 * tokens. An exchanged token without that number, with another one, or after a minute ends the session as before.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'refresh-retry';
const PASSWORD = 'Refresh-Retry-Test!2026';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;

(enabled ? describe : describe.skip)('a refresh whose answer was lost', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns
        WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const tokenOf = (response: { headers: Record<string, unknown> }) =>
    [response.headers['set-cookie'] ?? '']
      .flat()
      .map((part) => /^refresh=([^;]+)/.exec(String(part))?.[1])
      .find(Boolean) as string;
  const login = async () => {
    await owner.$executeRawUnsafe(`DELETE FROM "auth_session" WHERE tenant_id=$1`, tenantId);
    const response = await app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': tenantId },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: 'op', password: PASSWORD },
    });
    expect(response.statusCode, response.body).toBe(200);
    return tokenOf(response);
  };
  const refresh = (token: string, attempt?: string) =>
    app.inject({
      method: 'POST',
      url: '/auth/refresh',
      headers: { cookie: `refresh=${token}`, ...(attempt ? { 'x-refresh-attempt': attempt } : {}) },
      payload: {},
    });
  const session = async () =>
    (
      (await owner.$queryRawUnsafe(
        `SELECT revoke_reason reason, revoked_at IS NOT NULL ended, previous_refresh_jti_hash previous,
                refresh_attempt_hash attempt, refresh_rotated_at::text rotated
           FROM "auth_session" WHERE tenant_id=$1`,
        tenantId,
      )) as Array<Record<string, unknown>>
    )[0]!;
  const ended = async () => {
    expect(await session()).toMatchObject({ ended: true, reason: 'refresh-reuse' });
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01', { lcCode: '01' });
    await owner.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","PASSWORD_RESET_REQUIRED")
       VALUES ($1,'01','op',$2,'ADMIN','N')`,
      tenantId,
      await hashPassword(PASSWORD),
    );
    app = await buildApp({
      prisma: runtime,
      secret: 'refresh-retry-test-signing-secret-thirty-two',
      secureCookies: false,
    });
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('gives the page that asked new tokens, and the session goes on', async () => {
    const first = await login();
    const attempt = randomUUID();
    const lost = await refresh(first, attempt);
    expect(lost.statusCode, lost.body).toBe(200);
    const { rotated } = await session();
    const again = await refresh(first, attempt);
    expect(again.statusCode, again.body).toBe(200);
    expect(tokenOf(again)).not.toBe(tokenOf(lost));
    // The minute runs from the first exchange, however often the answer is lost.
    expect((await session()).rotated).toBe(rotated);
    const next = await refresh(tokenOf(again), randomUUID());
    expect(next.statusCode, next.body).toBe(200);
    expect(await session()).toMatchObject({ ended: false });
    // One exchange back only: the first token is now an old one, also with its number.
    expect((await refresh(first, attempt)).statusCode).toBe(401);
    await ended();
  });

  it.each([
    ['no number', () => undefined],
    ['another number', () => randomUUID()],
    ['a number that is not one', () => 'x'],
  ])('an exchanged token with %s ends the session', async (_what, other) => {
    const first = await login();
    expect((await refresh(first, randomUUID())).statusCode).toBe(200);
    expect((await refresh(first, other())).statusCode).toBe(401);
    await ended();
  });

  it('an exchange without a number cannot be asked again', async () => {
    const first = await login();
    expect((await refresh(first)).statusCode).toBe(200);
    expect(await session()).toMatchObject({ previous: null, attempt: null, rotated: null });
    expect((await refresh(first, randomUUID())).statusCode).toBe(401);
    await ended();
  });

  it('the answer that was replaced ends the session when it is used', async () => {
    const first = await login();
    const attempt = randomUUID();
    const lost = tokenOf(await refresh(first, attempt));
    expect((await refresh(first, attempt)).statusCode).toBe(200);
    expect((await refresh(lost, attempt)).statusCode).toBe(401);
    await ended();
  });

  it('after a minute it is a reuse', async () => {
    const first = await login();
    const attempt = randomUUID();
    expect((await refresh(first, attempt)).statusCode).toBe(200);
    await owner.$executeRawUnsafe(
      `UPDATE "auth_session" SET refresh_rotated_at=refresh_rotated_at - interval '61 seconds' WHERE tenant_id=$1`,
      tenantId,
    );
    expect((await refresh(first, attempt)).statusCode).toBe(401);
    await ended();
  });
});
