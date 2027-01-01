import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { webAccountFor } from '../src/modules/ops/desktopTemplateMasters.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const databaseDescribe = RUN ? describe : describe.skip;
const TENANT = 'template-masters';
const CO = '01';
const fixtureDir = resolve(dirname(fileURLToPath(import.meta.url)), 'fixtures/desktop-template');

const TABLES = [
  'AC_GROUP',
  'AC_MAST',
  'BOOK_DATA',
  'BOOK_DETL',
  'BOOK_IDTL',
  'GROUP_MAST',
  'ITEM_MAST',
  'PRODUCT_MAST',
  'TAX_MAST',
  'WEIGHT_MAST',
  'MFG_MAST',
  'PRINT_MAST',
  'BAL_GR',
  'CO_SET',
  'CO_SET_NEW',
  'CONV_MAST',
  'EMP_MAST',
  'TABLE_MAST',
  'STATE_MAST',
  'COUNTRY_MAST',
  'COL_MAST',
  'YEAR_MAST',
  'LOCT_MAST',
] as const;

/**
 * Deliberate provisioning adaptations already documented in seedCompany.ts or the parity plan. Each
 * exception is table-scoped so an unreviewed exception cannot hide AC_GROUP (the defect fixed here).
 * The comparison still runs for every table and proves that every exception remains an actual delta.
 */
const EXCEPTIONS: Partial<Record<(typeof TABLES)[number], string>> = {
  AC_MAST:
    'Web posting resolves named role accounts (CASH/SALES/GST/...) rather than the installer numeric chart; seedCompany.ts SYSTEM_ACCOUNTS documents the adaptation.',
  BOOK_DATA:
    'Web provisions the supported workflow books and web role codes; seedCompany.ts BOOKS documents the mapping and web-only IOP compatibility book.',
  BOOK_DETL:
    'Web book slots refer to named role accounts and include fail-closed posting slots added by parity slices N198/N240.',
  BOOK_IDTL: 'No web writer consumes this legacy password-bearing installer detail table.',
  TAX_MAST:
    'G82 rows are retained, with TDS 25 added (WP-D6, MS_UPDATE.cs:26709); installer VAT 01 / CST 02 and TCS 0.075% are not copied.',
  WEIGHT_MAST: 'MS_YEAR.cs:1504-1595 never copies WEIGHT_MAST; it has no CO_CODE.',
  MFG_MAST: 'MS_YEAR.cs:1504-1595 never copies MFG_MAST, even though its schema has CO_CODE.',
  COUNTRY_MAST: 'MS_YEAR.cs:1504-1595 never copies this shared geography table; it has no CO_CODE.',
  YEAR_MAST:
    'Web creates the current April-to-March year dynamically; the captured installer contains its three historical template years.',
  LOCT_MAST:
    'Web creates Main Counter with the BRANCH posting account required by Stock In/Out (N91/G105), rather than the installer location text.',
};

type Row = Record<string, unknown>;

function fixture(table: (typeof TABLES)[number]): Row[] {
  return JSON.parse(readFileSync(resolve(fixtureDir, `${table}.json`), 'utf8')) as Row[];
}

// New-company projection, independently derived from MS_YEAR.cs:1562-1590.
// Fixture company 00 is not the source. A column absent from the desktop INSERT takes the table's default constraint
// (COLUMN_DEFAULTS below) and stays NULL in SQL only where the table has none.
const COPIED_COLUMNS: Partial<Record<(typeof TABLES)[number], string[]>> = {
  BAL_GR: [
    'CO_CODE',
    'TRAD_TYPE',
    'TRAD_NAME',
    'SALE_AC',
    'PURC_AC',
    'CLOSING_AC',
    'OP_AC',
    'TRAD_AMT',
    'TRAD_WT',
    'CLG_AC',
  ],
  CO_SET: [
    'CO_CODE',
    'BTN_NAME',
    'THEME',
    'COUNTRY_CODE',
    'LBR_TYPE',
    'AC_LC_CODE_LEN',
    'LOCK_DATE',
    'TAX_ROF',
    'RATE_PAR',
    'SL_ROW_CHANGE',
    'VB_IMPORT',
    'TAG_RPT',
    'FINE_STK_TYPE',
    'RATE_MAST_OPEN',
    'LBR_RATE_GEN',
    'DHRN_INT_TYPE',
    'INT_YEAR_DAYS',
    'OP_DHRN',
    'INT_DAY',
    'HELP_SERCH',
    'WEIGHT_PORT',
    'LDR_SUMM',
    'SL_AMT_TYPE',
    'SMS_LINK',
    'OP_LOAN',
    'LOAN_INT_TYPE',
    'TRAD_FINE',
    'LBR_ROF',
    'REMINDER_OPEN',
    'ITM_RATE_ROF',
    'ADMIN_SMS',
    'CUST_SMS',
    'PURC_WITH_LBR',
    'DHIRN_COMPOUND',
    'GRID_SCROLL',
    'STK_RPT_TYPE',
    'TOUCH_AUTO_SAVE',
    'PAN_CARD_VAL',
    'DHRN_PRC',
    'DUP_PRINT',
    'TAX_CODE',
    'IP_WITH_PC',
    'CO_STK_MERGE',
    'STK_RPT_VIEW',
    'PR_AMT_TYPE',
    'CARD_COM_ADJ',
    'CASH_PURC_AC',
    'EMP_CODE_MANDATORY',
    'STOCK_RPT_TYPE',
    'LAST_DAY_LOCK',
    'CASH_LIMIT',
    'DHRN_WAPP',
    'SCHM_WAPP',
    'LEDR_BILL_COL',
    'ALL_ROF_REMOVE',
    'OZ_CON_VAL',
    'FX_RATE',
    'FX_CODE',
  ],
  CONV_MAST: [
    'CO_CODE',
    'CON_CODE',
    'CON_NAME',
    'RATE_DATE',
    'GOLD_OZ_RATE',
    'SILVER_OZ_RATE',
    'CURRENCY_RATE',
    'OUNCES_CONV',
    'GOLD_CONV',
    'SILVER_CONV',
    'GOLD_PR_RATE',
    'GOLD_SL_RATE',
    'SILVER_PR_RATE',
    'SILVER_SL_RATE',
    'MAIN_USER',
  ],
  CO_SET_NEW: [
    'CO_CODE',
    'COUNTER_STK',
    'ESTMATE_BANK_LOCK',
    'OLD_PURC_TOUCH',
    'NEGATIVE_STK_SALE',
    'SL_NWT_LOCK',
    'WH_BILL_IMG',
    'PROFIT_RPT_TYPE',
    'WEB_IMAGE',
    'WEB_PATH',
    'QR_CODE_GEN',
    'OS_BILL_SMS',
    'SL_BILL_IMG',
    'TOT_FINE_STK_TYPE',
    'OPBL_TRFR_BTN',
    'TAG_VCH_AUTO_SAVE',
    'DESIGN_HELP',
    'SALES_WITH_HMTAX',
    'TILE_MENU',
    'PR_RATE_ROF',
    'LEN_IMG_PATH',
    'SL_TDS_TAX',
    'PR_TDS_TAX',
    'OS_FINE_INT',
    'PURC_WITH_HMTAX',
    'SL_TAG_WT_DIFF',
    'WAPP_DELAY',
    'COUNTRY_ID',
    'WAPP_SL_PRINT',
    'BILL_PROFIT',
    'OLD_GOLD_TYPE',
    'TAG_ENTRY_DESIGN_GEN',
    'ORD_IMG_PRINT',
    'OS_BILL_ORNA_ISU',
    'PURC_LOT',
    'MOBILE_HELP',
    'PRINT_FORM_BTN',
    'FONT_CHANGE',
    'FONT_SIZE',
    'FONT_NAME',
    'FONT_STYLE_TYPE',
    'GRID_ROW_HIGHT',
    'TOT_AMT_ROF',
    'ESTMATE_TAX',
    'TAG_AUTO_PRINT',
    'RPT_TOT_SHOW',
    'DEFAULT_REMINDER',
    'VCH_DESC_HELP_LENT',
    'ORD_TAG_STK_LESS',
    'BRANCH_ALL_AC_SHOW',
    'SL_MRP_TAX_REVERC',
    'EMP_AS_USER',
    'WAPP_IMG_GWT',
    'YEAR_GOLD_SL',
    'YEAR_SILVER_SL',
    'F_DISC_DATE',
    'T_DISC_DATE',
    'DHRN_IMG_PRINT',
    'LBR_WITH_GHT',
    'APR_IMG_PRINT',
    'OTH_ITM_WT_REMOVE',
    'SILVER_THREE_DIGIT',
    'KR_DESIGN_IMG_PRINT',
    'ITM_WITH_LOT_STK',
    'USER_KR_TOUCH_HIDE',
    'CUR_DAY_POSTING',
    'MAIN_FONT_CHANGE',
    'STK_LMIT_WITH_DESIGN',
    'ITM_FINE_LOCK',
  ],
  EMP_MAST: [
    'CO_CODE',
    'EMP_CODE',
    'EMP_NAME',
    'USER_NAME',
    'EMP_TYPE',
    'EMP_AC',
    'EMP_AMT',
    'MAIN_USER',
  ],
  GROUP_MAST: [
    'CO_CODE',
    'GR_CODE',
    'GR_NAME',
    'GR_TYPE',
    'TRAD_TYPE',
    'GR_TOUCH',
    'GR_PURC_TOUCH',
    'MELTING_PRC',
    'GR_RATE',
    'WEST_PRC',
    'SALE_AC',
    'PURC_AC',
    'HSN_CODE',
    'MAIN_USER',
    'TAX_PRC',
    'AVG_TOUCH',
    'AVG_FINE',
    'AVG_NWT',
    'DAY_OP_PCS',
    'DAY_OP_WT',
    'DAY_CL_PCS',
    'DAY_CL_WT',
  ],
  ITEM_MAST: [
    'CO_CODE',
    'IT_CODE',
    'IT_NAME',
    'IT_TYPE',
    'TAG_TYPE',
    'PR_CODE',
    'GR_CODE',
    'TRAD_TYPE',
    'UNIT_NAME',
    'RATE_TYPE',
    'HSN_CODE',
    'ITEM_RATE',
    'LBR_PRC',
    'CON_PRC',
    'DISC_PRC',
    'IT_TOUCH',
    'IT_WEST',
    'OTHER_RATE',
    'MIN_STK',
    'MAIN_USER',
    'AVG_TOUCH',
    'AVG_FINE',
    'AVG_NWT',
    'AC_ITEM',
    'STK_DISPLAY',
    'OTH_RATE',
    'AVG_RATE',
    'SAFE_NAME',
    'DATA_TRFR',
    'IT_BAG_WT',
    'IT_LBR_RATE',
    'UNICODE_NAME',
    'TAG_IDTL_COL',
  ],
  // MS_YEAR.cs:1586 (B216): all five columns of company 01's nine rows.
  PRINT_MAST: ['CO_CODE', 'PRINT_TYPE', 'PRINT_FILE', 'BOOK_TYPE', 'PRINT_SET_A'],
  // B234: MS_YEAR.cs:1572 copies all of company 01's column setup (desktopColumnSetup.ts).
  COL_MAST: ['CO_CODE', 'BOOK_NAME', 'COL_NAME', 'COL_RPT', 'COL_NEW_NAME', 'YES_NO'],
  PRODUCT_MAST: ['CO_CODE', 'PR_CODE', 'PR_NAME', 'MAIN_USER'],
  TABLE_MAST: ['CO_CODE', 'LC_CODE', 'TABLE_CODE', 'TABLE_NAME'],
};
const NOT_COPIED = ['WEIGHT_MAST', 'MFG_MAST', 'COUNTRY_MAST'];
/** Rows the web adds on purpose, one by one, so that every other row still has to match the installer's. */
const ADDED: Partial<Record<(typeof TABLES)[number], Row[]>> = {
  // The installer's list is older than this union territory (desktop-adaptations.md, State Code).
  STATE_MAST: [{ STATE_CODE: '38', STATE_SHORT: 'LA', STATE_NAME: 'Ladakh' }],
};
/**
 * Tables that provisioning now fills from the installer fixture exactly, so they match it with no exception row
 * (MS_YEAR.cs:1504-1595 still never copies them on year-create; the company set-up fills them instead). STATE_MAST is
 * seeded by seedDesktopStates (B226): the desktop installer ships it filled and the GST report joins it for the State
 * Code column (RP_GST.cs:2665, :3195, :3217).
 */
const PROVISIONED_EXACT = ['STATE_MAST'];

/**
 * What SQL Server puts in the columns the new-company INSERT leaves out (B200): the `ALTER TABLE ... ADD ... DEFAULT` lines
 * of unified/database/schema/01_Schema.sql (EMP_MAST :1637-1641, GROUP_MAST :1652-1677, ITEM_MAST :353 and :1748-1815).
 * The installer's own template rows were inserted before those ALTERs, which is why the captured fixture holds NULL in
 * them; a company made with the INSERT gets the defaults, and so does the web table since migration
 * 20261202100000_masters_desktop_column_defaults. Columns of these tables with no default (UNICODE_NAME; RATE_DISPLAY until Old Field, oldField below)
 * stay NULL.
 */
const COLUMN_DEFAULTS: Partial<Record<(typeof TABLES)[number], Record<string, unknown>>> = {
  EMP_MAST: { TDS_PRC: 0, TDS_AMT: 0, PF_PRC: 0, PF_AMT: 0, DAY_HOURS: 0 },
  GROUP_MAST: {
    DATA_TRFR: 'N',
    OP_TOUCH: 0,
    OP_FINE: 0,
    TOT_PCS: 0,
    PCS_RATE: 0,
    AVG_RATE: 0,
  },
  ITEM_MAST: {
    OP_TOUCH: 0,
    OP_FINE: 0,
    OTH_RATE_TYPE: 'W',
    BULK_SALE: 'Y',
    MRP_DISC_PRC: 0,
    IT_GHT_PRC: 0,
    OTH_DETL_POSTING: 'N',
    OTH_ITM_WT_REMOVE: 'N',
    TOT_PCS: 0,
    PCS_RATE: 0,
    ITM_WITH_LOT_STK: 'N',
  },
};

/**
 * The two documented adaptations of a copied value (desktopTemplateMasters.ts): the installer account codes of
 * GROUP_MAST and BAL_GR become the web role accounts, and the TABLE_MAST counter takes the company's location ('01').
 */
function adapted(table: string, column: string, value: unknown): unknown {
  if (table === 'TABLE_MAST' && column === 'LC_CODE') return '01';
  if (
    (table === 'GROUP_MAST' || table === 'BAL_GR') &&
    ['SALE_AC', 'PURC_AC', 'CLOSING_AC', 'OP_AC', 'CLG_AC'].includes(column)
  )
    return webAccountFor(value);
  return value;
}

/**
 * Then the desktop's Old Field on the new company's rows (WP-D6, G48; provisioning runs it, oldFieldProvision.ts):
 * GROUP_MAST.RATE_DISPLAY 'Y' for FGL and FSL and 'N' for the others when empty (MS_UPDATE.cs:21983, :21987, :21991);
 * BAL_GR.IT_TYPE by trade type (:23247-:23263) and AVG_AMT 0 when empty (:23282).
 */
const BAL_IT_TYPE: Record<string, string> = { GO: 'G', OG: 'G', SL: 'S', OS: 'S', OT: 'O' };
function oldField(table: string, row: Row): Row {
  if (table === 'GROUP_MAST' && row.RATE_DISPLAY == null)
    return { ...row, RATE_DISPLAY: ['FGL', 'FSL'].includes(String(row.GR_CODE)) ? 'Y' : 'N' };
  if (table === 'BAL_GR')
    return {
      ...row,
      IT_TYPE: BAL_IT_TYPE[String(row.TRAD_TYPE)] ?? row.IT_TYPE,
      AVG_AMT: row.AVG_AMT ?? 0,
    };
  return row;
}

/** The column row the desktop's update adds to every company after the installer (MS_UPDATE.cs:6353). */
const UPDATE_COL_MAST: Row = {
  ...{ CO_CODE: '01', BOOK_NAME: 'PURC_AC', COL_NAME: 'BagTot', COL_NEW_NAME: 'BagTot' },
  ...{ COL_RPT: 'N', YES_NO: 'N' },
};

function companyFixture(table: (typeof TABLES)[number], coCode: string): Row[] {
  const columns = COPIED_COLUMNS[table];
  if (!columns) return fixture(table);
  const defaults = COLUMN_DEFAULTS[table] ?? {};
  return [
    ...fixture(table).filter((row) => row.CO_CODE === '01'),
    ...(table === 'COL_MAST' ? [UPDATE_COL_MAST] : []),
  ]
    .map((row) =>
      Object.fromEntries(
        Object.keys(row).map((column) => [
          column,
          column === 'CO_CODE'
            ? coCode
            : columns.includes(column)
              ? adapted(table, column, row[column])
              : (defaults[column] ?? null),
        ]),
      ),
    )
    .map((row) => oldField(table, row))
    .map((row) =>
      // Owner decision, 31 Dec: the one column a company made on the web shows and the installer hides.
      table === 'COL_MAST' && row.BOOK_NAME === 'SALES' && row.COL_NAME === 'Lbr%'
        ? { ...row, YES_NO: 'Y' }
        : row,
    );
}

function scalar(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === 'object' && value && 'toString' in value) return String(value);
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)
    ? value.slice(0, 10)
    : String(value);
}

function canonical(rows: Row[], columns: string[]): string[] {
  return rows
    .map((row) =>
      JSON.stringify(Object.fromEntries(columns.map((column) => [column, scalar(row[column])]))),
    )
    .sort();
}

databaseDescribe('new-company desktop template masters', () => {
  let owner: PrismaClient;

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({
      datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
    });
    const tables = (await owner.$queryRawUnsafe(
      `SELECT table_name FROM information_schema.columns
       WHERE table_schema='public' AND column_name='tenant_id'`,
    )) as Array<{ table_name: string }>;
    for (const { table_name: table } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, TENANT);
    await seedCompany(owner, TENANT, CO, { coName: 'Template Comparison', lcCode: '01' });
  });

  afterAll(async () => {
    if (!owner) return;
    const tables = (await owner.$queryRawUnsafe(
      `SELECT table_name FROM information_schema.columns
       WHERE table_schema='public' AND column_name='tenant_id'`,
    )) as Array<{ table_name: string }>;
    for (const { table_name: table } of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, TENANT);
    await owner.$disconnect();
  });

  for (const table of TABLES) {
    it(`${table} matches the installer template or its reviewed exception`, async () => {
      const expected = [...companyFixture(table, CO), ...(ADDED[table] ?? [])];
      const columns = Object.keys(expected[0] ?? {});
      expect(columns.length, `${table} fixture must have business columns`).toBeGreaterThan(0);
      const select = columns.map((column) => `"${column}"`).join(',');
      const actual = (await owner.$queryRawUnsafe(
        `SELECT ${select} FROM "${table}" WHERE tenant_id=$1`,
        TENANT,
      )) as Row[];
      const expectedRows = canonical(expected, columns);
      const actualRows = canonical(actual, columns);
      const reason = EXCEPTIONS[table];

      if (reason) {
        // A stale exception is a defect too: remove it once provisioning reaches exact parity.
        expect(actualRows, `${table} exception is stale: ${reason}`).not.toEqual(expectedRows);
      } else {
        expect(actualRows, `${table} has no approved provisioning exception`).toEqual(expectedRows);
      }
    });
  }

  it('leaves masters absent when the desktop does not copy them', async () => {
    for (const table of NOT_COPIED) {
      const rows = await owner.$queryRawUnsafe<Row[]>(
        `SELECT * FROM "${table}" WHERE tenant_id=$1`,
        TENANT,
      );
      expect(rows, table).toEqual([]);
    }
  });

  it('rewrites only company identity for another fresh company, and preserves retries and edits', async () => {
    await seedCompany(owner, TENANT, '02');
    for (const table of Object.keys(COPIED_COLUMNS) as (typeof TABLES)[number][]) {
      const expected = companyFixture(table, '02');
      const columns = Object.keys(expected[0]!);
      const rows = await owner.$queryRawUnsafe<Row[]>(
        `SELECT * FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='02'`,
        TENANT,
      );
      expect(canonical(rows, columns), table).toEqual(canonical(expected, columns));
    }
    await owner.$executeRawUnsafe(
      `UPDATE "ITEM_MAST" SET "IT_NAME"='Edited' WHERE tenant_id=$1 AND "CO_CODE"='02' AND "IT_CODE"='999'`,
      TENANT,
    );
    await owner.$executeRawUnsafe(
      `DELETE FROM "PRODUCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"='02' AND "PR_CODE"='FN'`,
      TENANT,
    );
    const snapshot = async () => {
      const result: Record<string, string[]> = {};
      for (const table of Object.keys(COPIED_COLUMNS)) {
        const rows = await owner.$queryRawUnsafe<Row[]>(
          `SELECT * FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='02'`,
          TENANT,
        );
        result[table] = canonical(rows, Object.keys(rows[0] ?? {}).sort());
      }
      return result;
    };
    const before = await snapshot();
    await seedCompany(owner, TENANT, '02');
    expect(await snapshot()).toEqual(before);
    // B226: re-running provisioning tops the tenant's STATE_MAST up without duplicating a row (the installer's 37 states and Ladakh).
    const states = await owner.$queryRawUnsafe<Row[]>(
      `SELECT "STATE_CODE" code FROM "STATE_MAST" WHERE tenant_id=$1`,
      TENANT,
    );
    expect(states).toHaveLength(38);
  });

  it('seeds the tenant-wide states once when companies of one tenant are provisioned at the same time', async () => {
    // STATE_MAST has no CO_CODE and no unique key (B226): without the tenant lock around the seed, every concurrent
    // provisioning transaction sees the table empty and inserts every state again.
    const RACE = 'template-masters-race';
    const wipe = async () => {
      const tables = (await owner.$queryRawUnsafe(
        `SELECT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      )) as Array<{ table_name: string }>;
      for (const { table_name: table } of tables)
        await owner.$executeRawUnsafe(`DELETE FROM "${table}" WHERE tenant_id=$1`, RACE);
    };
    await wipe();
    try {
      await Promise.all(['01', '02', '03', '04'].map((code) => seedCompany(owner, RACE, code)));
      const rows = await owner.$queryRawUnsafe<Row[]>(
        `SELECT "STATE_CODE" code FROM "STATE_MAST" WHERE tenant_id=$1`,
        RACE,
      );
      expect(rows).toHaveLength(38);
      expect(new Set(rows.map((row) => row.code)).size).toBe(38);
    } finally {
      await wipe();
    }
  });

  it('does not backfill an established company that has no template masters', async () => {
    await owner.$executeRawUnsafe(
      `INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME") VALUES ($1,'03','Existing')`,
      TENANT,
    );
    await owner.$executeRawUnsafe(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","AC_CODE","AC_NAME") VALUES ($1,'03','CASH','Existing cash')`,
      TENANT,
    );
    await seedCompany(owner, TENANT, '03');
    for (const table of Object.keys(COPIED_COLUMNS)) {
      const rows = await owner.$queryRawUnsafe<Row[]>(
        `SELECT * FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"='03'`,
        TENANT,
      );
      if (table === 'CO_SET') {
        // An established company keeps the minimal source-backed row (Ac_Image.cs:6221, :7101), not the installer's.
        expect(rows.map((r) => [r.SL_AMT_TYPE, r.PR_AMT_TYPE, r.TAX_ROF, r.LBR_ROF])).toEqual([
          ['N', 'F', null, null],
        ]);
      } else expect(rows, table).toEqual([]);
    }
  });

  it('retains all 22 G82 tax keys and their posting-account fallback, with TDS 25 added (WP-D6)', async () => {
    const rows = await owner.$queryRawUnsafe<Row[]>(
      `SELECT * FROM "TAX_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      TENANT,
      CO,
    );
    // The 22 G82 rows and TDS 25, which the desktop's Old Field adds (MS_UPDATE.cs:26709).
    expect(rows).toHaveLength(23);
    expect(rows.every((row) => row.TAX_AC === null)).toBe(true);
    const parents = rows.filter((row) => Number(row.SR_NO) === 0);
    expect(parents.map((row) => [row.TAX_CODE, Number(row.TAX_PRC)]).sort()).toEqual([
      ['00', 0],
      ['10', 3],
      ['11', 5],
      ['12', 12],
      ['13', 18],
      ['14', 28],
      ['20', 0.1],
      ['25', 0.1],
    ]);
    for (const code of ['10', '11', '12', '13', '14']) {
      expect(
        rows
          .filter((row) => row.TAX_CODE === code)
          .map((row) => Number(row.SR_NO))
          .sort(),
      ).toEqual([0, 1, 2, 3]);
    }
  });

  it('keeps the exception register exact and documented', () => {
    expect(Object.keys(EXCEPTIONS).sort()).toEqual(
      TABLES.filter(
        (table) =>
          table !== 'AC_GROUP' && !COPIED_COLUMNS[table] && !PROVISIONED_EXACT.includes(table),
      ).sort(),
    );
    for (const reason of Object.values(EXCEPTIONS))
      expect(reason?.trim().length).toBeGreaterThan(20);
  });
});
