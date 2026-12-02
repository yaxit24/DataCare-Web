import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  postPayment,
  postPaymentLines,
  postReceipt,
  postReceiptLines,
} from '../src/modules/finance/cashBank.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import '../src/modules/utilities/dataRefreshOps.js';
import { previewRepair } from '../src/modules/utilities/dataRepair.js';
import {
  OLD_FIELD_DATA,
  planOf,
  scanOldFieldTx,
  scanSqlTx,
} from '../src/modules/utilities/oldFieldScan.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';
import { diffTenant, snapshotTenant } from './support/tenantSnapshot.js';

/**
 * Old Field checked against the web's data (WP-D3F, G109), on the isolated database. Every one of the 427 statements that
 * change or add business rows is read against a company, none fails to read, and the rows each would change are the
 * rows its desktop text selects and does not already hold (`MS_UPDATE.cs`, line by line below). Only the session's
 * tenant and company count, and nothing is written. The Lite Cash and Bank writers never leave the clearing date of a
 * line empty, so the desktop's back-fill of it (`MS_UPDATE.cs:21551`) finds nothing in the vouchers they save. The
 * clock is frozen, so the company's year is fixed.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const d = RUN ? describe : describe.skip;
const T = 'old-field-scan-db';
const OTHER = 'old-field-scan-other-db';
const CO = '01';
const LC = '01';
const y = 2026;
const YEAR = `${y}-${y + 1}`;
const D = `${y}-06-10`;
const FROZEN = new Date(`${y}-06-15T06:00:00.000Z`);

d('Old Field checked against the data', () => {
  const owner = new PrismaClient({
    datasources: {
      db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' },
    },
  });
  const runtime = new PrismaClient();
  const scope = { tenantId: T, coCode: CO, lcCode: LC, coYear: YEAR };
  const exec = (tenant: string, sql: string, ...p: unknown[]) =>
    withTenant(owner, tenant, (tx: any) => tx.$executeRawUnsafe(sql, tenant, ...p));
  const scan = () => withTenant(runtime, T, (tx: any) => scanOldFieldTx(tx, scope));
  const rowsOf = async (line: number) => (await scan()).find((r) => r.line === line)!;

  const wipe = async () => {
    const tables: any[] = await owner.$queryRawUnsafe(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const tenant of [T, OTHER])
      await withTenant(owner, tenant, async (tx: any) => {
        await tx.$executeRawUnsafe(`SET LOCAL "app.allow_repair_purge"='on'`);
        for (const { table_name } of tables)
          await tx.$executeRawUnsafe(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenant);
      });
  };

  beforeAll(async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(FROZEN);
    assertIsolatedTestDatabase();
    await wipe();
  });
  beforeEach(async () => {
    await wipe();
    for (const tenant of [T, OTHER])
      await exec(
        tenant,
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,$2,$3,$4,$5)`,
        CO,
        YEAR,
        `${y}-04-01`,
        `${y + 1}-03-31`,
      );
  });
  afterAll(async () => {
    await wipe();
    vi.useRealTimers();
    await runtime.$disconnect();
    await owner.$disconnect();
  });

  it('reads every statement against the web schema: none is left unread', async () => {
    const results = await scan();
    expect(results).toHaveLength(OLD_FIELD_DATA.length);
    expect(results.filter((r) => r.status === 'unread').map((r) => [r.line, r.detail])).toEqual([]);
    // An empty company holds nothing an UPDATE would change; the starting rows it lacks are the desktop's to add.
    for (const r of results.filter((x) => x.status === 'changes'))
      expect([r.line, r.cls], `MS_UPDATE.cs:${r.line}`).toEqual([r.line, 'seed-master']);
    expect(results.find((r) => r.line === 23431)).toMatchObject({ status: 'invalid' });
  });

  it('binds every value of every statement: the compiled text holds no literal', async () => {
    let compiled = 0;
    await withTenant(runtime, T, async (tx: any) => {
      for (const statement of OLD_FIELD_DATA) {
        const plan = planOf(statement);
        if (plan.kind === 'invalid') continue;
        const scan = await scanSqlTx(tx, plan, { ...scope, opening: `${y}-04-01` });
        if (!('sql' in scan)) continue;
        compiled++;
        expect(scan.sql, `MS_UPDATE.cs:${statement.line}`).not.toMatch(/'|--|\/\*/);
        // Every placeholder has its value.
        const used = [...scan.sql.matchAll(/\$(\d+)/g)].map((m) => Number(m[1]));
        expect(Math.max(0, ...used), `MS_UPDATE.cs:${statement.line}`).toBe(scan.params.length);
      }
    });
    expect(compiled).toBeGreaterThan(400);
  });

  it('counts the rows each statement would change, and only those (MS_UPDATE.cs, line by line)', async () => {
    for (const tenant of [T, OTHER]) {
      // :17356 UPDATE BAR_DETL SET DATA_TYPE = 'A' WHERE DATA_TYPE Is NULL
      await exec(
        tenant,
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","TAG_NO","DATA_TYPE")
         VALUES ($1,$2,$3,$4,'000','00001',1,'T1',NULL),($1,$2,$3,$4,'000','00001',2,'T2','A')`,
        CO,
        LC,
        YEAR,
      );
      // :17205 UPDATE RATE_CUT_ISU SET HM_FINE = 0 WHERE HM_FINE Is NULL
      await exec(
        tenant,
        `INSERT INTO "RATE_CUT_ISU"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","HM_FINE")
         VALUES ($1,$2,$3,$4,'WS','00001',1,NULL),($1,$2,$3,$4,'WS','00001',2,0)`,
        CO,
        LC,
        YEAR,
      );
      // :16370 UPDATE BOOK_DATA SET BOOK_TBL_NAME = 'BAR_DATA',BOOK_TBL_DETL = 'BAR_DETL' WHERE MAIN_BOOK IN ('OPSTK','TAG GEN')
      await exec(
        tenant,
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","MAIN_BOOK","BOOK_TBL_NAME","BOOK_TBL_DETL")
         VALUES ($1,$2,$3,'000','OPSTK','BAR_DATA','BAR_DETL'),($1,$2,$3,'TG','TAG GEN','OLD',NULL),
                ($1,$2,$3,'SL','SALES','OLD','OLD')`,
        CO,
        LC,
      );
      // :17892 UPDATE SL_DETL SET SL_DETL.EMP_CODE = A.EMP_CODE FROM SL_DETL,SL_DATA AS A WHERE <same voucher> AND
      // (SL_DETL.EMP_CODE = '' OR SL_DETL.EMP_CODE IS NULL)
      await exec(
        tenant,
        `INSERT INTO "SL_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","EMP_CODE")
         VALUES ($1,$2,$3,$4,'SL','00001','E1')`,
        CO,
        LC,
        YEAR,
      );
      await exec(
        tenant,
        `INSERT INTO "SL_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","EMP_CODE")
         VALUES ($1,$2,$3,$4,'SL','00001',1,''),($1,$2,$3,$4,'SL','00001',2,'E2'),($1,$2,$3,$4,'SL','00009',1,NULL)`,
        CO,
        LC,
        YEAR,
      );
      // :21551 UPDATE CASH_DATA SET CLR_DATE = VCH_DATE WHERE CLR_DATE Is NULL
      await exec(
        tenant,
        `INSERT INTO "CASH_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","CLR_DATE")
         VALUES ($1,$2,$3,$4,'CRC','00001',1,$5::date,NULL),($1,$2,$3,$4,'CRC','00002',1,$5::date,$5::date)`,
        CO,
        LC,
        YEAR,
        D,
      );
      // :19032 INSERT INTO AC_MAST (...) VALUES ('<company>','00','00088','PF A/C',...): add it unless the company has it.
      await exec(
        tenant,
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","DEFAULTER_AC") VALUES ($1,$2,'00','00096','HALLMARK EXP A/C','N')`,
        CO,
      );
    }
    // Another company of the tenant: never counted.
    await exec(
      T,
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","TAG_NO","DATA_TYPE")
       VALUES ($1,'02',$2,$3,'000','00001',1,'T1',NULL)`,
      LC,
      YEAR,
    );
    const results = await scan();
    const at = (line: number) => results.find((r) => r.line === line)!;
    expect(at(17356)).toMatchObject({ status: 'changes', rows: 1 });
    expect(at(17205)).toMatchObject({ status: 'changes', rows: 1 });
    expect(at(16370)).toMatchObject({ status: 'changes', rows: 1 });
    // Only the line of a voucher with a header: the other has a code, the third no header to take one from.
    expect(at(17892)).toMatchObject({ status: 'changes', rows: 1 });
    expect(at(21551)).toMatchObject({ status: 'changes', rows: 1 });
    expect(at(19032)).toMatchObject({ status: 'changes', rows: 1 });
    expect(at(19646)).toMatchObject({ status: 'clean', rows: 0 });
    // :27677 UPDATE AC_MAST SET DEFAULTER_AC = 'N' WHERE DEFAULTER_AC Is NULL: the account above holds 'N'.
    expect(at(27677)).toMatchObject({ status: 'clean' });
    await exec(T, `UPDATE "AC_MAST" SET "DEFAULTER_AC"=NULL WHERE tenant_id=$1`);
    expect(await rowsOf(27677)).toMatchObject({ status: 'changes', rows: 1 });
  });

  it('previews Old Field in plain words, writes no row and records nothing', async () => {
    await exec(
      T,
      `INSERT INTO "RATE_CUT_ISU"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","HM_FINE")
       VALUES ($1,$2,$3,$4,'WS','00001',1,NULL)`,
      CO,
      LC,
      YEAR,
    );
    const before = await snapshotTenant(owner, T);
    const preview = await previewRepair(runtime, 'data-refresh-old-field', scope, 'tester');
    expect(preview.applyAvailable).toBe(false);
    expect(preview.samples.join('\n')).toContain('each was checked against your data');
    for (const line of preview.samples) expect(line, line).not.toMatch(/[A-Z]+_[A-Z_]+|\.cs\b/);
    const detail = (preview.detail as any).oldField;
    expect(detail.statements).toBe(427);
    expect(detail.counts.unread).toBe(0);
    // The one wholesale line has every value empty, so each statement that fills one of them counts it once.
    const wholesale = detail.findings.find(
      (f: any) => f.cls === 'b-null' && f.title.startsWith('Wholesale lines:'),
    );
    expect(wholesale.statements).toBeGreaterThan(1);
    expect(wholesale.rows).toBe(wholesale.statements);
    expect(wholesale.title).toBe(
      `Wholesale lines: ${wholesale.rows} row(s), empty values the desktop fills in`,
    );
    expect(preview.samples).toContain(wholesale.title);
    expect(diffTenant(before, await snapshotTenant(owner, T))).toEqual({ added: {}, removed: {} });
  });

  it('finds no empty clearing date in the vouchers the Lite Cash and Bank screens save (MS_UPDATE.cs:21551)', async () => {
    await seedCompany(runtime, T, CO);
    await withTenant(owner, T, async (tx: any) => {
      for (const [code, name] of [
        ['OFPARTY', 'Old Field Party'],
        ['OFCASH', 'Old Field Cash'],
        ['OFBANK', 'Old Field Bank'],
        ['OFKASAR', 'Old Field Kasar'],
        ['OFCHG', 'Old Field Charges'],
      ])
        await tx.$executeRawUnsafe(
          `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,$2,$3,$4,$5,'10')`,
          T,
          CO,
          LC,
          code,
          name,
        );
      const books: Array<[string, string, string, string[]]> = [
        ['OCR', 'CASH REC', 'I', ['OFCASH', 'OFKASAR']],
        ['OCP', 'CASH PAY', 'O', ['OFCASH', 'OFKASAR']],
        ['OBR', 'BANK REC', 'I', ['OFBANK', 'OFKASAR', 'OFCHG']],
        ['OBP', 'BANK PAY', 'O', ['OFBANK', 'OFKASAR', 'OFCHG']],
      ];
      for (const [code, main, inout, slots] of books) {
        await tx.$executeRawUnsafe(
          `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME")
           VALUES ($1,$2,$3,$4,$5,$4,$6,$7,'Y','CASH_DATA')`,
          T,
          CO,
          LC,
          code,
          `${main} book`,
          main,
          inout,
        );
        for (const [index, ac] of slots.entries())
          await tx.$executeRawUnsafe(
            `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","AC_CODE","BOOK_NAME","MAIN_BOOK","BOOK_INOUT")
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
            T,
            CO,
            LC,
            code,
            index + 1,
            ac,
            `${main} book`,
            main,
            inout,
          );
      }
    });
    const book = (coBook: string) => ({ ...scope, coBook });
    const base = { mainUser: 'tester', vchDate: D, partyAc: 'OFPARTY' };
    // No clearing date given anywhere: cash and bank, single and multi-line, receipt and payment.
    await postReceipt(runtime, { ...base, scope: book('OCR'), amount: 100, mode: 'cash' });
    await postPayment(runtime, { ...base, scope: book('OCP'), amount: 50, mode: 'cash' });
    await postReceipt(runtime, {
      ...base,
      scope: book('OBR'),
      amount: 200,
      mode: 'cheque',
      chqNo: '1',
    });
    await postPayment(runtime, { ...base, scope: book('OBP'), amount: 70, mode: 'bank' });
    await postReceiptLines(runtime, {
      scope: book('OBR'),
      mode: 'cheque',
      vchDate: D,
      mainUser: 'tester',
      lines: [
        { partyAc: 'OFPARTY', amount: 10 },
        { partyAc: 'OFPARTY', amount: 20, clrDate: `${y}-06-12` },
      ],
    });
    await postPaymentLines(runtime, {
      scope: book('OCP'),
      mode: 'cash',
      vchDate: D,
      mainUser: 'tester',
      lines: [{ partyAc: 'OFPARTY', amount: 5 }],
    });
    const lines: Array<{ clr: string | null; vch: string }> = await withTenant(
      owner,
      T,
      (tx: any) =>
        tx.$queryRawUnsafe(
          `SELECT "CLR_DATE"::date::text clr, "VCH_DATE"::date::text vch FROM "CASH_DATA" WHERE tenant_id=$1 ORDER BY "CO_BOOK","VCH_NO","SR_NO"`,
          T,
        ),
    );
    expect(lines.length).toBe(7);
    // The desktop writes the voucher date for an empty clearing cell (TR_CASH.cs:3022-3029), and so does the web.
    expect(lines.filter((l) => l.clr === null)).toEqual([]);
    expect(lines.filter((l) => l.clr !== l.vch).map((l) => l.clr)).toEqual([`${y}-06-12`]);
    expect(await rowsOf(21551)).toMatchObject({ status: 'clean', rows: 0 });
  });
});
