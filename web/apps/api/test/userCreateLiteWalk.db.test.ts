import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * O6 (board #568, owner decision of 31 Dec 2026): User Create walked end to end in the Lite edition with a second user:
 * create, sign in, rights per menu, change password, reset password, delete.
 *
 * Desktop: Lite hides the rights grid (MS_USER.cs:1486-1492); the other editions' grid is one row per menu with View,
 * Edit, Delete, Print (:1645-1672), stored in USER_SET and read by each screen (:1329-1333, TR_SALE.cs:16251-16255).
 * Owner addition: in Lite an administrator sees and saves those rights per menu by picking a user; they gate the
 * screens and the API for that user. The login box turns letters into capitals (MS_LOGIN.cs:309-321): a user saved as
 * CLERK6 signs in typing clerk6 (B374); the password is compared as typed (USR-012, D34).
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'o6-user-walk-db';
const OWNER_PASSWORD = 'owner-kesar-bagh';
const SECRET = 'o6-user-walk-route-test-signing-secret-32chars+';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const FIRST = 'Kesar-Bagh-77';
const CHANGED = 'Nayi-Chabi-15';
const TEMPORARY = 'Kuch-Naya-41';

(enabled ? describe : describe.skip)('User Create walk in Lite with a second user (O6)', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let app: FastifyInstance;
  const cookies: Record<string, string> = {};

  const wipe = async () => {
    const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const t of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${t.table_name}" WHERE tenant_id=$1`, TENANT);
  };
  const login = (name: string, password: string) =>
    app.inject({
      method: 'POST',
      url: '/auth/login',
      headers: { 'x-tenant-id': TENANT },
      payload: { coCode: '01', lcCode: '01', coYear: YEAR, loginName: name, password },
    });
  const cookieOf = (response: { headers: Record<string, any> }) => {
    const value = response.headers['set-cookie'];
    return (Array.isArray(value) ? value : [value ?? ''])
      .map((part: string) => part.split(';', 1)[0])
      .join('; ');
  };
  const signIn = async (slot: string, name: string, password: string) => {
    const response = await login(name, password);
    expect(response.statusCode, response.body).toBe(200);
    cookies[slot] = cookieOf(response);
    return response.json();
  };
  const call = (slot: string, method: 'GET' | 'POST' | 'DELETE', url: string, payload?: object) =>
    app.inject({ method, url, headers: { cookie: cookies[slot] ?? '' }, payload });
  const userSetCount = async () =>
    Number(
      (
        await owner.$queryRawUnsafe<Array<{ n: number }>>(
          `SELECT count(*)::int n FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"='CLERK6'`,
          TENANT,
        )
      )[0]?.n,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, TENANT, '01');
    await owner.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','OWNER',$2,'ADMIN','Y','Y','Y','N')`,
      TENANT,
      await hashPassword(OWNER_PASSWORD),
    );
    app = await buildApp({
      prisma: runtime,
      secret: SECRET,
      secureCookies: false,
      edition: { code: 'L', beta: false },
    } as any);
    await signIn('owner', 'OWNER', OWNER_PASSWORD);
  });
  afterAll(async () => {
    if (app) await app.close();
    if (owner) await wipe();
    if (runtime) await runtime.$disconnect();
    if (owner) await owner.$disconnect();
  });

  it('the administrator creates the second user; it signs in typing small letters, its password only as typed', async () => {
    const created = await call('owner', 'POST', '/admin/users', {
      loginName: 'CLERK6',
      password: FIRST,
      confirmPassword: FIRST,
      userType: 'User',
    });
    expect(created.statusCode, created.body).toBe(201);
    expect((await login('CLERK6', FIRST.toLowerCase())).statusCode).toBe(401);
    expect((await login('CLERK6', FIRST.toUpperCase())).statusCode).toBe(401);
    const session = await signIn('clerk', 'clerk6', FIRST);
    expect(session.forcedReset ?? false).toBe(false);
    const me = (await call('clerk', 'GET', '/me')).json();
    expect(me.user).toBe('CLERK6');
    expect(me.isAdmin).toBe(false);
    expect(me.allowedForms).toContain('Masters/Taxes');
  });

  it('a name that matches two logins only without regard to case signs in neither', async () => {
    await owner.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG") VALUES
         ($1,'01','Twin',$2,'U'),($1,'01','TWIN',$2,'U')`,
      TENANT,
      await hashPassword(FIRST),
    );
    expect((await login('twin', FIRST)).statusCode).toBe(401);
    expect((await login('Twin', FIRST)).statusCode).toBe(200);
    await owner.$executeRawUnsafe(
      `DELETE FROM "LOGIN_MAST" WHERE tenant_id=$1 AND upper("LOGIN_NAME")='TWIN'`,
      TENANT,
    );
  });

  it('the administrator reads and saves its rights per menu in Lite; they gate the screens and the API', async () => {
    const read = await call('owner', 'GET', '/admin/users/CLERK6/menu-rights');
    expect(read.statusCode, read.body).toBe(200);
    const rights: Array<{ form: string; view: boolean; print: boolean }> = read.json();
    expect(rights.find((r) => r.form === 'Masters/Taxes')).toMatchObject({
      view: true,
      print: true,
    });
    const before = await userSetCount();

    const saved = await call('owner', 'POST', '/admin/users/CLERK6/menu-rights', {
      rights: [
        { form: 'Masters/Taxes', view: false, edit: false, del: false, print: false },
        { form: 'Masters/Item Groups', view: true, edit: true, del: false, print: false },
      ],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    // Only the two forms' rows were replaced: every other right of the user is still there.
    expect(await userSetCount()).toBe(before);
    const again: Array<{
      form: string;
      view: boolean;
      edit: boolean;
      del: boolean;
      print: boolean;
    }> = (await call('owner', 'GET', '/admin/users/CLERK6/menu-rights')).json();
    expect(again.find((r) => r.form === 'Masters/Taxes')).toMatchObject({
      view: false,
      print: false,
    });
    expect(again.find((r) => r.form === 'Masters/Item Groups')).toMatchObject({
      view: true,
      edit: true,
      del: false,
      print: false,
    });
    expect(again.find((r) => r.form === 'Masters/Party (rich)')?.view).toBe(true);

    // Without View the menu is gone and its API refused; without Print the print refused, the screen still open.
    expect((await call('clerk', 'GET', '/masters/tax-master')).statusCode).toBe(403);
    expect((await call('clerk', 'GET', '/masters/group-master')).statusCode).toBe(200);
    expect((await call('clerk', 'GET', '/masters/group-master/print')).statusCode).toBe(403);
    expect((await call('clerk', 'DELETE', '/masters/group-master/ZZ')).statusCode).toBe(403);
    const me = (await call('clerk', 'GET', '/me')).json();
    expect(me.allowedForms).not.toContain('Masters/Taxes');
    expect(me.allowedForms).toContain('Masters/Item Groups');
    expect(me.formActions['Masters/Item Groups']).toEqual({ canDelete: false, canPrint: false });
  });

  it('a form outside the catalogue is refused and writes nothing', async () => {
    const before = await userSetCount();
    const response = await call('owner', 'POST', '/admin/users/CLERK6/menu-rights', {
      rights: [{ form: 'Masters/Nothing Such', view: true }],
    });
    expect(response.statusCode).toBe(400);
    expect(await userSetCount()).toBe(before);
  });

  it('a non-administrator can neither read nor save rights, and the rights routes of the other editions stay closed in Lite', async () => {
    const before = await userSetCount();
    expect((await call('clerk', 'GET', '/admin/users/CLERK6/menu-rights')).statusCode).toBe(403);
    const write = await call('clerk', 'POST', '/admin/users/CLERK6/menu-rights', {
      rights: [{ form: 'Masters/Taxes', view: true, edit: true, del: true, print: true }],
    });
    expect(write.statusCode).toBe(403);
    expect(await userSetCount()).toBe(before);
    expect((await call('clerk', 'GET', '/masters/tax-master')).statusCode).toBe(403);
    expect((await call('owner', 'GET', '/admin/users/CLERK6/form-rights')).statusCode).toBe(403);
  });

  it('the second user changes its own password; the old one stops working', async () => {
    const changed = await call('clerk', 'POST', '/auth/password/change', {
      currentPassword: FIRST,
      newPassword: CHANGED,
      confirmPassword: CHANGED,
    });
    expect(changed.statusCode, changed.body).toBe(200);
    expect((await login('CLERK6', FIRST)).statusCode).toBe(401);
    await signIn('clerk', 'CLERK6', CHANGED);
  });

  it('the administrator resets it: sessions end and the next sign-in must change the password', async () => {
    const reset = await call('owner', 'POST', '/admin/users/CLERK6/password-reset', {
      newPassword: TEMPORARY,
    });
    expect(reset.statusCode, reset.body).toBe(200);
    expect((await call('clerk', 'GET', '/me')).statusCode).toBe(401);
    expect((await login('CLERK6', CHANGED)).statusCode).toBe(401);
    const session = await signIn('clerk', 'clerk6', TEMPORARY);
    expect(session.forcedReset).toBe(true);
  });

  it('the administrator deletes it: its session ends and it can no longer sign in', async () => {
    const deleted = await call('owner', 'DELETE', '/admin/users/CLERK6');
    expect(deleted.statusCode, deleted.body).toBe(200);
    expect((await call('clerk', 'GET', '/me')).statusCode).toBe(401);
    expect((await login('CLERK6', TEMPORARY)).statusCode).toBe(401);
    const list: Array<{ loginName: string }> = (await call('owner', 'GET', '/admin/users')).json();
    expect(list.map((u) => u.loginName)).not.toContain('CLERK6');
    expect((await call('owner', 'GET', '/admin/users/CLERK6/menu-rights')).statusCode).toBe(200);
    const write = await call('owner', 'POST', '/admin/users/CLERK6/menu-rights', {
      rights: [{ form: 'Masters/Taxes', view: true }],
    });
    expect(write.statusCode).toBe(400);
  });
});
