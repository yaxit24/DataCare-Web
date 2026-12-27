/** WP-53 S4: a trial load of a synthetic extraction, seen through both database roles. */
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openImportedCompany } from '../src/modules/rbac/userMaster.js';
import { FORM_CATALOG } from '../src/modules/rbac/formCatalog.js';
import { verifyPassword } from '../src/modules/auth/password.js';
import { nextTagNoTx } from '../src/modules/vouchers/numbering.js';
import { compareTrial } from '../../../tools/cutover/compare.mjs';
import {
  FIGURES,
  FIGURES_FILE,
  FIGURES_KIND,
  voucherFigures,
} from '../../../tools/cutover/figures.mjs';
import { loadKnowledge } from '../../../tools/cutover/inventory.mjs';
import { clearTrial, loadTrial, openTrial } from '../../../tools/cutover/load.mjs';
import { writeExtraction } from '../../../tools/cutover/test/extraction.mjs';

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'trial-load-test';
const OTHER = 'trial-load-other';

const text = 'varchar';
const LEDGER = {
  LEDR_KEY: text,
  CO_CODE: text,
  LC_CODE: text,
  CO_YEAR: text,
  AC_CODE: text,
  VCH_DATE: 'date',
  ENTRY_TIME: 'datetime',
  DR_AMT: 'float',
  FINE_WT: 'float',
  IT_DESC: text,
};
const leg = (key: string, account: string, amount: string, weight: string, note: string | null) => [
  ...[key, '01', '01', '2024-2025', account, '2024-04-01', '2024-04-01T18:45:09.123'],
  ...[amount, weight, note],
];
const TABLES = {
  AC_DATA: {
    columns: LEDGER,
    rows: [
      leg('1', 'p01', '1.2345678900000000e+007', '1.0123000000000000e+001', ' two  '),
      leg('2', 'P01', '1.0000000000000001e-001', '0.0000000000000000e+000', null),
      leg('3', 'P01', '2.5000000000000000e+000', '0.0000000000000000e+000', ''),
    ],
  },
  LOGIN_MAST: {
    columns: { CO_CODE: text, LOGIN_NAME: text, LOGIN_PWD: text, LOGIN_CATG: text },
    rows: [
      ['01', 'Counter', null, 'U'],
      ['01', 'Owner', null, 'A'],
    ],
    secret: ['LOGIN_PWD'],
  },
  // The desktop has one row per tag and no counter; a serial that is not six digits long is not counted.
  SRNO_MAST: {
    columns: { CO_CODE: text, LC_CODE: text, TAG_SRNO: text, VCH_SRNO: text, TAG_NO: text },
    rows: [
      ['01', '00', '000041', '100404000041', 'GR00041'],
      ['01', '00', '000117', '100404000117', 'GR00117'],
      ['01', '00', '9000001', '1', 'OLD1'],
    ],
  },
  STATE_MAST: {
    columns: { STATE_CODE: text, STATE_NAME: text, STATE_SHORT: text },
    rows: [['24', 'GUJARAT', 'GJ']],
  },
};

(RUN ? describe : describe.skip)('trial load of a desktop extraction', () => {
  let owner: PrismaClient;
  let app: PrismaClient;
  const folder = mkdtempSync(join(tmpdir(), 'cutover-load-'));
  const from = (tables: object, options?: object) =>
    writeExtraction(mkdtempSync(join(folder, 'x-')), tables, options);
  const read = (tenant: string, query: string) =>
    withTenant(app, tenant, (tx) => tx.$queryRawUnsafe<Record<string, unknown>[]>(query));

  beforeAll(async () => {
    owner = new PrismaClient({ datasourceUrl: process.env.MIGRATE_DATABASE_URL! });
    app = new PrismaClient();
    for (const tenant of [TENANT, OTHER]) await clearTrial({ owner, app, tenant });
  });
  afterAll(async () => {
    for (const tenant of [TENANT, OTHER]) await clearTrial({ owner, app, tenant });
    await owner.$disconnect();
    await app.$disconnect();
    rmSync(folder, { recursive: true, force: true });
  });

  it('stores every value exactly, for its own tenant only', async () => {
    await loadTrial({ owner, app, from: from(TABLES), tenant: OTHER });
    const result = await loadTrial({ owner, app, from: from(TABLES), tenant: TENANT });
    expect(result).toMatchObject({ tables: 4, rows: 9 });
    const rows = await read(
      TENANT,
      `SELECT tenant_id, "AC_CODE" ac, "DR_AMT"::text dr, "FINE_WT"::text fine, "VCH_DATE"::text d,
              "ENTRY_TIME"::text at, "IT_DESC" note FROM "AC_DATA" ORDER BY "LEDR_KEY"`,
    );
    expect(rows).toEqual([
      expect.objectContaining({
        tenant_id: TENANT,
        dr: '12345678.90',
        fine: '10.123',
        note: ' two  ',
      }),
      expect.objectContaining({ ac: 'P01', dr: '0.10', d: '2024-04-01', note: null }),
      expect.objectContaining({ dr: '2.50', at: '2024-04-01 18:45:09.123', note: '' }),
    ]);
  });

  it('compares equal with the desktop, and names a row or a total that is not', async () => {
    const none = (names: object) =>
      Object.fromEntries(Object.keys(names).map((name) => [name, []]));
    const row = (keys: string[], values: string[]) => [
      JSON.stringify(keys),
      JSON.stringify(values),
    ];
    // What SQL Server answers for the three ledger rows above, added up by hand.
    const year = ['01', '2024-2025', 'P01'];
    const desktop = {
      kind: FIGURES_KIND,
      coCode: '01',
      figures: {
        ...none(FIGURES),
        ledgerPerAccount: [row([...year, '', ''], ['3', '12345681.5000', '0.0000', '10.1230'])],
        ledgerPerDay: [row([...year, '2024-04-01'], ['3', '12345681.5000', '0.0000'])],
        tagSerials: [row(['00'], ['3', '9000001'])],
      },
      vouchers: {
        ...none(voucherFigures(loadKnowledge())),
        AC_DATA: [row(['01', '2024-2025', ''], ['3', ''])],
      },
    };
    writeFileSync(join(folder, FIGURES_FILE), JSON.stringify(desktop));
    const compare = () =>
      compareTrial({ owner, app, tenant: TENANT, from: from(TABLES), figures: folder });
    const { report, local } = await compare();
    expect(local).toEqual({ rows: {}, figures: {}, vouchers: {} });
    expect(report).toMatchObject({ equal: true, tables: 4, rows: 9 });
    expect(report.figures.ledgerPerAccount).toEqual({ desktop: 1, web: 1, different: 0 });

    const add = (paise: string) =>
      withTenant(app, TENANT, (tx) =>
        tx.$executeRawUnsafe(
          `UPDATE "AC_DATA" SET "DR_AMT"="DR_AMT"+(${paise}) WHERE "LEDR_KEY"='3'`,
        ),
      );
    await add('0.01');
    const changed = await compare();
    await add('-0.01');
    expect(changed.report.equal).toBe(false);
    expect(changed.report.differences).toEqual({ AC_DATA: { missing: 1, extra: 1 } });
    expect(changed.local.rows.AC_DATA).toEqual({ missing: [['3']], extra: [['3']] });
    expect(changed.report.figures.ledgerPerDay?.different).toBe(1);
    expect(changed.local.figures.ledgerPerDay?.[0]?.web?.[1]).toBe('12345681.5100');
    expect((await compare()).report.equal).toBe(true);
  });

  it('nobody can log in with an imported account until a password is set', async () => {
    const [login] = await read(
      TENANT,
      'SELECT "LOGIN_NAME" name, "LOGIN_PWD" pwd, "PASSWORD_RESET_REQUIRED" reset FROM "LOGIN_MAST" ORDER BY 1',
    );
    expect(login).toEqual({ name: 'Counter', pwd: null, reset: 'Y' });
  });

  it('opens the company for its administrator with a one-time password that is only in the file', async () => {
    const open = (login: string, passwordFile: string) =>
      openTrial({
        app,
        tenant: TENANT,
        co: '01',
        login,
        passwordFile,
        openCompany: openImportedCompany,
      });
    const refused = join(folder, 'refused.txt');
    await expect(open('Counter', refused)).rejects.toMatchObject({ code: 'login-not-found' });
    expect(existsSync(refused)).toBe(false);

    const file = join(folder, 'owner.txt');
    // The name as the owner types it; the desktop finds it without regard to case.
    expect(await open('OWNER', file)).toEqual({ tenant: TENANT, logins: 2 });
    const [login] = await read(
      TENANT,
      `SELECT "LOGIN_PWD" pwd, "PASSWORD_RESET_REQUIRED" reset FROM "LOGIN_MAST" WHERE "LOGIN_NAME"='Owner'`,
    );
    expect(login?.reset).toBe('Y');
    expect(await verifyPassword(String(login?.pwd), readFileSync(file, 'utf8').trim())).toBe(true);
    const rights = await read(
      TENANT,
      `SELECT "USER_NAME" name, count(*)::int n FROM "USER_SET" WHERE "FRM_VIEW"='Y' GROUP BY 1 ORDER BY 1`,
    );
    expect(rights).toEqual(['Counter', 'Owner'].map((name) => ({ name, n: FORM_CATALOG.length })));
    await expect(open('Owner', file)).rejects.toMatchObject({ code: 'password-file' });
    // The next tag follows the desktop's last one.
    const next = await withTenant(app, TENANT, (tx) =>
      nextTagNoTx(tx, {
        ...{ tenantId: TENANT, coCode: '01', lcCode: '00' },
        coYear: '',
        coBook: '',
      }),
    );
    expect(next.srno).toBe(118);
  });

  it('refuses a company that is already there, and keeps nothing of a load that fails', async () => {
    await expect(
      loadTrial({ owner, app, from: from(TABLES), tenant: TENANT }),
    ).rejects.toMatchObject({
      code: 'target-not-empty',
    });
    const second = {
      AC_DATA: {
        columns: LEDGER,
        rows: TABLES.AC_DATA.rows.map((r) => [r[0], '02', ...r.slice(2)]),
      },
    };
    // The web allows a ledger key once per tenant, so this company cannot bring the same keys.
    await expect(
      loadTrial({ owner, app, from: from(second, { coCode: '02' }), tenant: TENANT }),
    ).rejects.toMatchObject({
      code: 'load-failed',
      message: expect.stringMatching(/\[table AC_DATA\] \[Postgres 23505\]$/),
    });
    // Rows of company 02 in an extraction that says it is company 03.
    const strange = {
      AC_DATA: { columns: LEDGER, rows: [['77', '02', ...second.AC_DATA.rows[0]!.slice(2)]] },
    };
    await expect(
      loadTrial({ owner, app, from: from(strange, { coCode: '03' }), tenant: TENANT }),
    ).rejects.toMatchObject({ code: 'load-touched-others' });
    const [count] = await read(
      TENANT,
      `SELECT count(*)::int n FROM "AC_DATA" WHERE "CO_CODE"<>'01'`,
    );
    expect(count).toEqual({ n: 0 });
  });

  it('does not load what the check refuses', async () => {
    const rounded = {
      AC_DATA: { columns: LEDGER, rows: [leg('9', 'P', '1.2344999999999999e+001', '0', null)] },
    };
    const tenant = OTHER;
    await expect(loadTrial({ owner, app, from: from(rounded), tenant })).rejects.toMatchObject({
      code: 'extraction-not-ready',
    });
  });

  it('refuses when the two roles are not the owner and the runtime role', async () => {
    const same = { owner: app, app, from: from(TABLES), tenant: TENANT };
    await expect(loadTrial(same)).rejects.toMatchObject({ code: 'target-role' });
  });

  it('a clearing takes this trial away, leaves the other one, and both are on record', async () => {
    const cleared = await clearTrial({ owner, app, tenant: TENANT });
    expect(cleared.rows).toBeGreaterThan(6);
    expect(await read(TENANT, 'SELECT 1 FROM "AC_DATA"')).toEqual([]);
    expect(await read(OTHER, 'SELECT 1 FROM "AC_DATA"')).toHaveLength(3);
    await loadTrial({ owner, app, from: from(TABLES), tenant: TENANT });
    const runs = await read(
      TENANT,
      `SELECT reason FROM "data_repair_run" WHERE operation_id='cutover-load' ORDER BY row_id DESC LIMIT 3`,
    );
    expect(runs.map((r) => String(r.reason).slice(0, 13))).toEqual([
      ...['trial load of', 'trial cleared', 'trial load of'],
    ]);
  });
});
