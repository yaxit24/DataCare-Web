import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { getMenuRights, setMenuRights } from '../src/modules/rbac/menuRights.js';
import { createDesktopUser } from '../src/modules/rbac/userMaster.js';
import {
  getShopSettings,
  saveShopColumns,
  saveShopSettings,
} from '../src/modules/settings/shopSettings.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * Z4, the conditions of the web on what the program got since 31 December: two administrators at the same moment on one
 * user's rights and on Company / Settings. The desktop has one operator at one screen, so it never meets this.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'z4-rights-at-once';
const NAME = 'COUNTER';
/** The rights forms of Sales, Purchase, Cash Received and Ledger Report (lib/liteMenus.ts). */
const FORMS = [
  'Sales/Sales Invoice',
  'Purchase/Purchase Invoice',
  'Cash / Bank/Cash Received',
  'Reports/Account Ledger',
];
const scope = { tenantId: TENANT, coCode: '01', lcCode: '01' } as any;
const all = (on: boolean) =>
  FORMS.map((form) => ({ form, view: on, edit: on, del: on, print: on }));

(enabled ? describe : describe.skip)('two administrators at once', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  const wipe = async () => {
    const tables: Array<{ t: string }> = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name t FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    await withTenant(owner, TENANT, async (tx: any) => {
      await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
      for (const { t } of tables)
        await tx.$executeRawUnsafe(`DELETE FROM "${t}" WHERE tenant_id=$1`, TENANT);
    });
  };
  const rows = (sql: string): Promise<any[]> => owner.$queryRawUnsafe(sql, TENANT);
  const twice = () =>
    rows(
      `SELECT "LC_CODE" lc,"MAIN_MENU" main,"SUB_MENU" menu,count(*)::int n FROM "USER_SET"
        WHERE tenant_id=$1 AND "USER_NAME"='${NAME}' GROUP BY 1,2,3 HAVING count(*)>1 ORDER BY 1,2,3`,
    );

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, TENANT, '01');
    await createDesktopUser(runtime, scope, {
      loginName: NAME,
      password: 'Kesar-Bagh-12',
      confirmPassword: 'Kesar-Bagh-12',
      userType: 'User',
      mainUser: 'admin',
    } as any);
  });
  afterAll(async () => {
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it("one user's rights saved by two at once: the last save stands whole, each menu once", async () => {
    for (let round = 0; round < 6; round++) {
      await Promise.all([
        setMenuRights(runtime, scope, NAME, all(true)),
        setMenuRights(runtime, scope, NAME, all(false)),
      ]);
      expect(await twice()).toEqual([]);
      const mine = (await getMenuRights(runtime, scope, NAME)).filter((r) =>
        FORMS.includes(r.form),
      );
      expect(new Set(mine.map((r) => `${r.view} ${r.edit} ${r.del} ${r.print}`)).size).toBe(1);
    }
  });

  it('Settings saved by two at once: each keeps what it changed, a column has one row', async () => {
    const before = await getShopSettings(runtime, scope);
    const grid = before.grids[0]!;
    const [one, two] = grid.columns;
    const choices = before.settings.filter((s) => (s.options?.length ?? 0) > 1);
    const [first, second] = choices;
    const other = (s: (typeof choices)[number]) =>
      s.options!.map((o: any) => o.value).find((v: string) => v !== s.value)!;
    await Promise.all([
      saveShopSettings(runtime, scope, { [first!.id]: other(first!) }),
      saveShopSettings(runtime, scope, { [second!.id]: other(second!) }),
      saveShopColumns(runtime, scope, [{ book: grid.book, name: one!.name, shown: !one!.shown }]),
      saveShopColumns(runtime, scope, [
        { book: grid.book, name: one!.name, shown: !one!.shown },
        { book: grid.book, name: two!.name, shown: !two!.shown },
      ]),
    ]);
    const after = await getShopSettings(runtime, scope);
    const value = (id: string) => after.settings.find((s) => s.id === id)!.value;
    expect([value(first!.id), value(second!.id)]).toEqual([other(first!), other(second!)]);
    expect(after.grids[0]!.columns.slice(0, 2).map((c) => c.shown)).toEqual([
      !one!.shown,
      !two!.shown,
    ]);
    expect(
      await rows(
        `SELECT "BOOK_NAME","COL_NAME" FROM "COL_MAST" WHERE tenant_id=$1 GROUP BY 1,2 HAVING count(*)>1`,
      ),
    ).toEqual([]);
  });

  it('a save that stops in the middle leaves nothing of itself: a new user, his rights, the columns', async () => {
    const state = () =>
      rows(
        `SELECT 'login' t, "LOGIN_NAME" a, '' b, '' c FROM "LOGIN_MAST" WHERE tenant_id=$1
         UNION ALL SELECT 'right', "USER_NAME", "LC_CODE"||"SUB_MENU", "FRM_VIEW"||"FRM_EDIT"||"FRM_DELETE"||"FRM_PRINT"
           FROM "USER_SET" WHERE tenant_id=$1
         UNION ALL SELECT 'column', "BOOK_NAME", "COL_NAME", "YES_NO" FROM "COL_MAST" WHERE tenant_id=$1
         ORDER BY 1,2,3,4`,
      );
    const grid = (await getShopSettings(runtime, scope)).grids[1]!;
    // The name of the last row each save writes: everything before it has gone to the database by then.
    const stopAt = async (
      table: string,
      column: string,
      value: string,
      work: () => Promise<any>,
    ) => {
      const before = await state();
      await owner.$executeRawUnsafe(
        `CREATE OR REPLACE FUNCTION z4_stop() RETURNS trigger LANGUAGE plpgsql AS $f$
         BEGIN IF NEW.tenant_id='${TENANT}' AND NEW."${column}"='${value}' THEN RAISE EXCEPTION 'stopped'; END IF;
         RETURN NEW; END $f$`,
      );
      await owner.$executeRawUnsafe(
        `CREATE TRIGGER z4_stop BEFORE INSERT OR UPDATE ON "${table}" FOR EACH ROW EXECUTE FUNCTION z4_stop()`,
      );
      try {
        await expect(work()).rejects.toThrow(/stopped/);
      } finally {
        await owner.$executeRawUnsafe(`DROP TRIGGER z4_stop ON "${table}"`);
      }
      expect(await state()).toEqual(before);
    };
    await stopAt('USER_SET', 'SUB_MENU', 'Account Ledger', () =>
      createDesktopUser(runtime, scope, {
        loginName: 'HALFMADE',
        password: 'Kesar-Bagh-12',
        confirmPassword: 'Kesar-Bagh-12',
        userType: 'User',
      } as any),
    );
    await stopAt('USER_SET', 'SUB_MENU', 'Account Ledger', () =>
      setMenuRights(
        runtime,
        scope,
        NAME,
        // The last of FORMS is the Ledger Report; the others are written before it, with other rights than now.
        FORMS.map((form) => ({ form, view: true, edit: false, del: true, print: false })),
      ),
    );
    const last = grid.columns.at(-1)!;
    await stopAt('COL_MAST', 'COL_NAME', last.name, () =>
      saveShopColumns(
        runtime,
        scope,
        grid.columns.map(({ name, shown }) => ({ book: grid.book, name, shown: !shown })),
      ),
    );
  });
});
