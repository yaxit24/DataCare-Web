import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  editTagOpening,
  getTagOpening,
  tagOpening,
} from '../src/modules/stock/stockVoucherLifecycle.js';
import {
  RENUMBER_ALREADY,
  RENUMBER_NOT_OPENING,
  renumberTagOpening,
} from '../src/modules/stock/tagOpeningRenumber.js';

/** TOP-088: Tag Re Number of an opening voucher (TR_TAG_OPBL.cs:13085-13148, :10906, :10941-10946). */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'tagop-renumber';
const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' } },
});
const runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? '' } } });
const scope = { tenantId: TENANT, coCode: '01', lcCode: '01', coYear: '2024-2025', coBook: '000' };
const exec = (sql: string, ...p: unknown[]) =>
  withTenant(owner, TENANT, (tx) => tx.$executeRawUnsafe(sql, TENANT, ...p));
const rows = <T = any>(sql: string, ...p: unknown[]) =>
  withTenant(owner, TENANT, (tx) => tx.$queryRawUnsafe(sql, TENANT, ...p)) as Promise<T[]>;

async function wipe(): Promise<void> {
  const tables = (await owner.$queryRawUnsafe(
    `SELECT table_name FROM information_schema.columns WHERE column_name='tenant_id' AND table_schema='public'`,
  )) as Array<{ table_name: string }>;
  for (const t of tables)
    await owner.$executeRawUnsafe(`DELETE FROM "${t.table_name}" WHERE tenant_id=$1`, TENANT);
}

async function seed(): Promise<void> {
  await exec(
    `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","LBR_TYPE","LBR_ROF","TAX_ROF","ITM_RATE_ROF") VALUES ($1,'01','N',2,2,2)`,
  );
  await exec(
    `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01','2024-2025','2024-04-01','2025-03-31')`,
  );
  await exec(
    `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME")
     VALUES ($1,'01','01','000','Opening Stock','OPSTK','OPSTK','I','Y','BAR_DATA')`,
  );
  for (const [code, product, type] of [
    ['RING', '01', 'G'],
    ['CHAIN', '02', 'G'],
    ['BEAD', '', 'S'],
  ])
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","TAG_TYPE") VALUES ($1,'01',$2,$2,$4,$3,$4)`,
      code,
      product,
      type,
    );
}

const line = (tagNo: string, itCode: string, extra: Record<string, unknown> = {}) => ({
  tagNo,
  itCode,
  pcs: 1,
  grossWt: 10,
  netWt: 10,
  touch: 91.6,
  ...extra,
});
const create = (lines: unknown[], vchDate = '2024-03-31') =>
  tagOpening(runtime, { scope, vchDate, lines } as never);
const open = (vchNo = '00001'): Promise<any> => getTagOpening(runtime, scope as never, vchNo);
const renumber = async (vchNo = '00001') =>
  renumberTagOpening(runtime, { scope, vchNo, expectedVersion: (await open(vchNo)).version });
const numbers = async (table: string) =>
  (
    await rows(
      `SELECT btrim("TAG_NO"::text) t FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"='000' ORDER BY "VCH_NO","SR_NO"`,
    )
  ).map((row) => row.t);

describe.skipIf(!RUN)('Tag Re Number of an opening voucher (TOP-088)', () => {
  beforeEach(async () => {
    await wipe();
    await seed();
  });
  afterAll(async () => {
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  it('gives each row the next number of its own product, keeps the old one in SF_NO and moves the photo', async () => {
    // A later tag that already has the first number of the chain's series, which the desktop would give out again.
    await create([line('02G100001', 'CHAIN')], '2024-06-01');
    await create([
      line('OLD-A', 'RING', { stones: [{ itCode: 'BEAD', pcs: 2, wt: 0.5 }] }),
      line('OLD-B', 'CHAIN'),
      line('OLD-C', 'RING'),
    ]);
    const before = await open('00002');
    const ids = before.lines.map((row: any) => row.vchSrno);
    await exec(
      `INSERT INTO "ENTITY_IMAGE"(tenant_id,"CO_CODE","LC_CODE","ENTITY_TYPE","ENTITY_KEY","INSTANCE","MIME_TYPE","IMAGE_SIZE","IMAGE_BYTES")
       VALUES ($1,'01','01','TAG','OLD-B',$2::int,'image/png',3,$3)`,
      Number(ids[1]),
      Buffer.from([1, 2, 3]),
    );
    const result = await renumber('00002');
    expect(result.tags).toEqual([
      { oldTagNo: 'OLD-A', tagNo: '01G100001' },
      { oldTagNo: 'OLD-B', tagNo: '02G100002' },
      { oldTagNo: 'OLD-C', tagNo: '01G100002' },
    ]);
    const after = await open('00002');
    expect(after.version).toBe(result.version);
    expect(
      after.lines.map((row: any) => [row.tagNo, row.sfNo, row.vchSrno, row.stones?.length ?? 0]),
    ).toEqual([
      ['01G100001', 'OLD-A', ids[0], 1],
      ['02G100002', 'OLD-B', ids[1], 0],
      ['01G100002', 'OLD-C', ids[2], 0],
    ]);
    expect(await numbers('MAIN_STOCK')).not.toContain('OLD-A');
    expect(await numbers('BAR_IDTL')).toEqual(['01G100001']);
    expect(
      await rows(
        `SELECT "ENTITY_KEY" k,"INSTANCE"::int i,"IMAGE_SIZE"::int s FROM "ENTITY_IMAGE" WHERE tenant_id=$1`,
      ),
    ).toEqual([{ k: '02G100002', i: Number(ids[1]), s: 3 }]);
    expect(
      await rows(
        `SELECT btrim("TAG_NO") t,btrim("TAG_SRNO"::text) s FROM "SRNO_MAST" WHERE tenant_id=$1 AND btrim(coalesce("TAG_NO",''))<>'' AND "VCH_SRNO"::numeric=$2::numeric`,
        Number(ids[2]),
      ),
    ).toEqual([{ t: '01G100002', s: '2' }]);

    // The renumbered voucher still saves, and is numbered once only (:13118).
    await editTagOpening(
      runtime,
      { scope, vchDate: '2024-03-31', lines: after.lines } as never,
      '00002',
      after.version,
    );
    expect((await open('00002')).lines.map((row: any) => row.sfNo)).toEqual([
      'OLD-A',
      'OLD-B',
      'OLD-C',
    ]);
    await expect(renumber('00002')).rejects.toThrow(RENUMBER_ALREADY);
  });

  it('refuses a voucher dated in the year (:13095), and one with a stale version', async () => {
    await create([line('OLD-A', 'RING')], '2024-04-01');
    await expect(renumber()).rejects.toThrow(RENUMBER_NOT_OPENING);
    await create([line('OLD-B', 'RING')]);
    await expect(
      renumberTagOpening(runtime, { scope, vchNo: '00002', expectedVersion: 'stale' }),
    ).rejects.toThrow();
    expect(await numbers('BAR_DETL')).toEqual(['OLD-A', 'OLD-B']);
  });

  it.each([
    ['sold or split', 'MAIN_STOCK', `,"ITM_SIGN"`, `,'-'`],
    ['on approval', 'APR_DETL', '', ''],
    ['in an order', 'SL_ORD_DETL', '', ''],
  ])(
    'refuses the whole voucher when a tag is %s, naming it',
    async (_name, table, column, value) => {
      await create([line('OLD-A', 'RING'), line('OLD-B', 'RING')]);
      const id = Number((await open()).lines[1].vchSrno);
      await exec(
        `INSERT INTO "${table}"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","TAG_NO","VCH_SRNO"${column})
       VALUES ($1,'01','01','2024-2025','CSB','00007',1,'OLD-B',$2::numeric${value})`,
        id,
      );
      await expect(renumber()).rejects.toThrow(
        /Tag OLD-B has already left.*book CSB, voucher 00007/,
      );
      expect(await numbers('BAR_DETL')).toEqual(['OLD-A', 'OLD-B']);
    },
  );

  it('refuses a tag given to an employee', async () => {
    await create([line('OLD-A', 'RING')]);
    await exec(`UPDATE "BAR_DETL" SET "EMP_ISU"='Y' WHERE tenant_id=$1`);
    await expect(renumber()).rejects.toThrow(/Tag OLD-A .*given to an employee/);
  });
});
