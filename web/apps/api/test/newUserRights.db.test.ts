import { RIGHTS_CHOICES, rightsOfChoice } from '@datacare/core';
import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import {
  authorizeForm,
  FormForbiddenError,
  loadPrincipal,
} from '../src/modules/rbac/authorization.js';
import { FORM_CATALOG, formKey } from '../src/modules/rbac/formCatalog.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * O12 (owner decision, 1 Jan 2027): POST /admin/users takes the rights per menu, so a new user never has more than chosen.
 * The desktop gives every right (MS_USER.cs:2012-2040), and so does the web when none are sent. Read through the guard
 * every route uses (authorizeForm) and through /me, which decides the menus.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'o12-new-user-rights-db';
const OWNER_PASSWORD = 'owner-kesar-bagh';
const SECRET = 'o12-new-user-rights-test-signing-secret-32chars+';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const FIRST = 'Kesar-Bagh-77';
/** One desktop menu, several pages on the web: they follow the right of the menu. */
const PAGES_OF: Record<string, string[]> = {
  'Reports/Sales Report': ['Sales Register', 'Sales by Group', 'Sales by Party', 'Sales by Item'],
  'Reports/Purchase Rpt': ['Purchase Register', 'Purchase by Party', 'Purchase by Item'],
  'Reports/GST Report': ['HSN Tax Summary', 'GSTR-2 (Purchase)', 'GSTR-1', 'GSTR-3B'],
};
const FORMS = FORM_CATALOG.map((entry) => formKey(entry.mainMenu, entry.subMenu));

(enabled ? describe : describe.skip)('Permissions chosen while the user is made (O12)', () => {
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

  const create = (loginName: string, extra: object = {}) =>
    call('owner', 'POST', '/admin/users', {
      loginName,
      password: FIRST,
      confirmPassword: FIRST,
      userType: 'User',
      ...extra,
    });
  const rightsOf = (choice: string) =>
    Object.entries(rightsOfChoice(choice, FORMS))
      .filter(([, cell]) => cell.view)
      .map(([form, cell]) => ({ form, ...cell }));
  const rows = (name: string) =>
    owner.$queryRawUnsafe<Array<{ lc: string; n: number; rights: string }>>(
      `SELECT "LC_CODE" lc, count(*)::int n,
              string_agg("SUB_MENU"||"FRM_VIEW"||"FRM_EDIT"||"FRM_DELETE"||"FRM_PRINT", ';' ORDER BY "MAIN_SRNO") rights
         FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"=$2 GROUP BY 1 ORDER BY 1`,
      TENANT,
      name,
    );
  const insert = (name: string, lc: string, caption: string, yn: string) =>
    owner.$executeRawUnsafe(
      `INSERT INTO "USER_SET"(tenant_id,"CO_CODE","LC_CODE","USER_NAME","SUB_MENU","FRM_VIEW","FRM_EDIT","FRM_DELETE","FRM_PRINT")
       VALUES ($1,'01',$2,$3,$4,$5,$5,$5,$5)`,
      TENANT,
      lc,
      name,
      caption,
      yn,
    );
  const logins = async (name: string) =>
    (
      await owner.$queryRawUnsafe<unknown[]>(
        `SELECT 1 FROM "LOGIN_MAST" WHERE tenant_id=$1 AND "LOGIN_NAME"=$2`,
        TENANT,
        name,
      )
    ).length;

  it.each(RIGHTS_CHOICES.map(({ name }, i) => [name, `PICK${i}`]))(
    '%s: the guard and the menus give exactly the boxes of the choice',
    async (choice, user) => {
      const created = await create(user, { rights: rightsOf(choice) });
      expect(created.statusCode, created.body).toBe(201);
      const wanted = { ...rightsOfChoice(choice, FORMS) };
      for (const [menu, pages] of Object.entries(PAGES_OF))
        for (const page of pages) wanted[`Reports/${page}`] = wanted[menu]!;
      const principal = await loadPrincipal(runtime, {
        tenantId: TENANT,
        coCode: '01',
        loginCoCode: '01',
        loginName: user,
      } as any);
      const allowed: Record<string, object> = {};
      for (const form of FORMS) {
        const may = (action: 'read' | 'update' | 'delete' | 'print') =>
          authorizeForm(runtime, {
            tenantId: TENANT,
            coCode: '01',
            lcCode: '01',
            principal,
            form,
            action,
          }).then(
            () => true,
            (error) => {
              if (error instanceof FormForbiddenError) return false;
              throw error;
            },
          );
        allowed[form] = {
          view: await may('read'),
          edit: await may('update'),
          del: await may('delete'),
          print: await may('print'),
        };
      }
      expect(allowed).toEqual(wanted);
      await signIn(user, user, FIRST);
      const me = (await call(user, 'GET', '/me')).json();
      expect([...me.allowedForms].sort()).toEqual(
        FORMS.filter((form) => wanted[form]!.view).sort(),
      );
      const [template, open] = await rows(user);
      expect([template!.lc, open!.lc]).toEqual(['00', '01']);
      expect(template!.rights).toBe(open!.rights);
    },
    120_000,
  );

  it('without rights, and for an administrator, every right as on the desktop', async () => {
    expect((await create('PLAIN')).statusCode).toBe(201);
    expect((await create('BOSS', { userType: 'Admin', rights: [] })).statusCode).toBe(201);
    const all = FORM_CATALOG.map((entry) => `${entry.subMenu}YYYY`).join(';');
    const seeded = ['00', '01'].map((lc) => ({ lc, n: FORM_CATALOG.length, rights: all }));
    expect(await rows('PLAIN')).toEqual(seeded);
    expect(await rows('BOSS')).toEqual(seeded);
  });

  it('an unknown form refuses the whole save: no login and no rights', async () => {
    for (const rights of [
      [
        { form: 'Sales/Sales Invoice', view: true },
        { form: 'Sales/No Such Menu', view: true },
      ],
      [{ form: 'Company/Settings', view: true }],
      'all',
    ]) {
      const refused = await create('GHOST', { rights });
      expect(refused.statusCode, refused.body).toBe(400);
      expect(refused.json().error).toBe('invalid-form-rights');
    }
    expect(await logins('GHOST')).toBe(0);
    expect(await rows('GHOST')).toEqual([]);
  });

  it('a deleted name made again has the new selection at every location, nothing of the old one', async () => {
    expect((await create('AGAIN')).statusCode).toBe(201);
    await insert('AGAIN', '02', 'Sales Invoice', 'Y');
    expect((await call('owner', 'DELETE', '/admin/users/AGAIN')).statusCode).toBe(200);
    const made = await create('AGAIN', { rights: rightsOf('Purchase') });
    expect(made.statusCode, made.body).toBe(201);
    const after = await rows('AGAIN');
    expect(after.map(({ lc }) => lc)).toEqual(['00', '01']);
    for (const { rights } of after) {
      expect(rights).toContain('Purchase InvoiceYYNY');
      expect(rights).toContain('Sales InvoiceNNNN');
    }
  });

  it('a user made before keeps the pages of a report he has and has none of a report taken away', async () => {
    expect((await create('BEFORE')).statusCode).toBe(201);
    // As Update User Right wrote it before O12: the one row of the menu new at the end, the rows of the pages as seeded.
    const takenAway = async (caption: string) => {
      for (const lc of ['00', '01']) {
        const n = await owner.$executeRawUnsafe(
          `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"='BEFORE' AND "LC_CODE"=$2 AND "SUB_MENU"=$3`,
          TENANT,
          lc,
          caption,
        );
        expect(n).toBe(1);
        await insert('BEFORE', lc, caption, 'N');
      }
    };
    await takenAway('Sales Report');
    // Another one has only rows of pages (N) and of one menu (Y), a third a single page and no menu row at all.
    expect((await create('MENU', { rights: [] })).statusCode).toBe(201);
    await owner.$executeRawUnsafe(
      `UPDATE "USER_SET" SET "FRM_VIEW"='Y',"FRM_PRINT"='Y' WHERE tenant_id=$1 AND "USER_NAME"='MENU' AND "SUB_MENU"='Purchase Rpt'`,
      TENANT,
    );
    expect((await create('PAGE')).statusCode).toBe(201);
    await owner.$executeRawUnsafe(
      `DELETE FROM "USER_SET" WHERE tenant_id=$1 AND "USER_NAME"='PAGE' AND "SUB_MENU"<>'GSTR-1'`,
      TENANT,
    );
    const both = async (user: string) => {
      await signIn(user, user, FIRST);
      const me = (await call(user, 'GET', '/me')).json();
      const principal = await loadPrincipal(runtime, {
        tenantId: TENANT,
        coCode: '01',
        loginCoCode: '01',
        loginName: user,
      } as any);
      const open: string[] = [];
      for (const form of Object.entries(PAGES_OF).flatMap(([menu, pages]) => [
        menu,
        ...pages.map((page) => `Reports/${page}`),
      ])) {
        const print = await authorizeForm(runtime, {
          ...{ tenantId: TENANT, coCode: '01', lcCode: '01', principal, form },
          action: 'print',
        }).then(
          () => true,
          () => false,
        );
        expect(me.allowedForms.includes(form), `${user} ${form}: menu and guard agree`).toBe(print);
        expect(me.formActions[form]?.canPrint ?? false, `${user} ${form}: print`).toBe(print);
        if (print) open.push(form);
      }
      return open;
    };
    const pagesOf = (menu: string) => [menu, ...PAGES_OF[menu]!.map((page) => `Reports/${page}`)];
    expect(await both('BEFORE')).toEqual([
      ...pagesOf('Reports/Purchase Rpt'),
      ...pagesOf('Reports/GST Report'),
    ]);
    expect(await both('MENU')).toEqual(pagesOf('Reports/Purchase Rpt'));
    expect(await both('PAGE')).toEqual(['Reports/GSTR-1']);
  });

  it('Update User Right on one desktop report covers its pages on the web', async () => {
    expect((await create('PAGES')).statusCode).toBe(201);
    const none = { view: false, edit: false, del: false, print: false };
    const saved = await call('owner', 'POST', '/admin/users/PAGES/menu-rights', {
      rights: Object.keys(PAGES_OF).map((form) => ({ form, ...none })),
    });
    expect(saved.statusCode, saved.body).toBe(200);
    await signIn('pages', 'PAGES', FIRST);
    const { allowedForms } = (await call('pages', 'GET', '/me')).json();
    const pages = Object.entries(PAGES_OF).flatMap(([menu, names]) => [
      menu,
      ...names.map((name) => `Reports/${name}`),
    ]);
    expect(pages.filter((form) => allowedForms.includes(form))).toEqual([]);
    for (const { n } of await rows('PAGES')) expect(n).toBe(FORM_CATALOG.length);
  });

  it('Update User Right leaves no right behind at the template location', async () => {
    expect((await create('LATER')).statusCode).toBe(201);
    const saved = await call('owner', 'POST', '/admin/users/LATER/menu-rights', {
      rights: [{ form: 'Sales/Sales Invoice', view: true, edit: false, del: false, print: false }],
    });
    expect(saved.statusCode, saved.body).toBe(200);
    for (const { rights, n } of await rows('LATER')) {
      expect(n).toBe(FORM_CATALOG.length);
      expect(rights.split(';').filter((row) => row.startsWith('Sales Invoice'))).toEqual([
        'Sales InvoiceYNNN',
      ]);
    }
  });
});
