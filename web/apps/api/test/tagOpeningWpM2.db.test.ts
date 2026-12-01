import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  deleteTagOpening,
  editTagOpening,
  getTagOpening,
  tagOpening,
} from '../src/modules/stock/stockVoucherLifecycle.js';
import { tagOpeningItems, tagOpeningStockItem } from '../src/modules/stock/tagOpeningLinks.js';

/**
 * WP-M2 (B18, B20, G34, G35) for Tag Opening and Only Tag Entry (TR_TAG_OPBL.cs).
 *
 * - B18: an edit save rewrites the voucher even when a tag was sold (:10852-10866); only the removal of a tag row is
 *   guarded (Ctrl+D, :7675-7682: "You Cant Delete This Tag Because Tag Use in Book = <book> And VchNo = <no>
 *   Transection...."), and a removed row writes its DELETE_DATA row (:7703).
 * - B20: the order lines the tags answer get SL_ORD_DETL.TAG_GEN = 'Y' on save (:11312) and 'N' on delete (:11413).
 * - G34: BAR_DATA.EMP_CODE and VCH_DESC (:10893-10894) are stored and reopened.
 * - G35: a blank employee is refused when CO_SET.EMP_CODE_MANDATORY = 'Y' (:10760).
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'tagop-wpm2';
const CO = '01';
const LC = '01';
const YEAR = '2024-2025';
const DAY = '2024-06-01';

const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' } },
});
const runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? '' } } });
const scopeOf = (coBook: string) => ({
  tenantId: TENANT,
  coCode: CO,
  lcCode: LC,
  coYear: YEAR,
  coBook,
});
const exec = (sql: string, ...p: unknown[]) =>
  withTenant(owner, TENANT, (tx) => tx.$executeRawUnsafe(sql, ...p));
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
    `INSERT INTO "CO_SET"(tenant_id,"CO_CODE","LBR_TYPE","LBR_ROF","TAX_ROF","ITM_RATE_ROF") VALUES ($1,$2,'N',2,2,2)`,
    TENANT,
    CO,
  );
  await exec(
    `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,$2,$3,'2024-04-01','2025-03-31')`,
    TENANT,
    CO,
    YEAR,
  );
  for (const [book, name, short, family] of [
    ['000', 'Opening Stock', 'OPSTK', 'OPSTK'],
    ['TGN', 'Only Tag Entry', 'TGEN', 'TAG GEN'],
  ])
    await exec(
      `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","CUR_USE","BOOK_TBL_NAME")
       VALUES ($1,$2,$3,$4,$5,$6,$7,'I','Y','BAR_DATA')`,
      TENANT,
      CO,
      LC,
      book,
      name,
      short,
      family,
    );
  await exec(
    `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE") VALUES ($1,$2,'GOLD','GOLD ORNAMENT','G')`,
    TENANT,
    CO,
  );
  await exec(
    `INSERT INTO "EMP_MAST"(tenant_id,"CO_CODE","EMP_CODE","EMP_NAME") VALUES ($1,$2,'001','ASHA')`,
    TENANT,
    CO,
  );
  // The order the tag answers: book SO, voucher 00007, line 2.
  await exec(
    `INSERT INTO "SL_ORD_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO","TAG_GEN")
     VALUES ($1,$2,$3,$4,'SO','00007',2,2,'N')`,
    TENANT,
    CO,
    LC,
    YEAR,
  );
}

const line = (
  tagNo: string,
  grossWt: number,
  netWt: number,
  extra: Record<string, unknown> = {},
) => ({
  tagNo,
  itCode: 'GOLD',
  pcs: 1,
  grossWt,
  netWt,
  touch: 91.6,
  rate: 6000,
  ...extra,
});
const sell = (tagNo: string) =>
  rows(`SELECT "VCH_SRNO" srno FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"=$2`, tagNo).then(
    ([tag]) =>
      exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
         VALUES ($1,$2,$3,$4,'SL','00001',1,'2024-06-02'::date,'GOLD',$5,$6,'S','-',1,10.5,10)`,
        TENANT,
        CO,
        LC,
        YEAR,
        tagNo,
        tag.srno,
      ),
  );
const orderFlag = async () =>
  (await rows(`SELECT "TAG_GEN" f FROM "SL_ORD_DETL" WHERE tenant_id=$1`))[0].f;
const version = async (vchNo: string) =>
  ((await getTagOpening(runtime, scopeOf('000'), vchNo)) as { version: string }).version;

describe.skipIf(!RUN)('WP-M2 Tag Opening / Only Tag Entry (B18, B20, G34, G35)', () => {
  beforeEach(async () => {
    await wipe();
    await seed();
  });
  afterAll(async () => {
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  it('B18: an edit save goes through when a kept tag was sold', async () => {
    const saved = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      lines: [line('SOLD-1', 10.5, 10), line('KEEP-1', 5, 5)],
    });
    const vchNo = String(saved.vchNo).padStart(5, '0');
    await sell('SOLD-1');
    await editTagOpening(
      runtime,
      {
        scope: scopeOf('000'),
        vchDate: DAY,
        lines: [line('SOLD-1', 11, 10.5), line('KEEP-1', 5, 5)],
      },
      vchNo,
      await version(vchNo),
    );
    const detail = await rows(
      `SELECT "TAG_NO" t, "ITM_GWT"::float g FROM "BAR_DETL" WHERE tenant_id=$1 ORDER BY "SR_NO"`,
    );
    expect(detail).toEqual([
      { t: 'SOLD-1', g: 11 },
      { t: 'KEEP-1', g: 5 },
    ]);
    // The sale row is untouched and nothing was audited as removed.
    expect(
      await rows(`SELECT 1 FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "ITM_SIGN"='-'`),
    ).toHaveLength(1);
    expect(await rows(`SELECT 1 FROM "DELETE_DATA" WHERE tenant_id=$1`)).toHaveLength(0);
  });

  it('B18: removing a sold tag row is refused with the desktop message and writes nothing', async () => {
    const saved = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      lines: [line('SOLD-1', 10.5, 10), line('KEEP-1', 5, 5)],
    });
    const vchNo = String(saved.vchNo).padStart(5, '0');
    await sell('SOLD-1');
    await expect(
      editTagOpening(
        runtime,
        { scope: scopeOf('000'), vchDate: DAY, lines: [line('KEEP-1', 5, 5)] },
        vchNo,
        await version(vchNo),
      ),
    ).rejects.toThrow(
      'You Cant Delete This Tag Because Tag Use in Book = SL And VchNo = 00001 Transection....',
    );
    expect(await rows(`SELECT 1 FROM "BAR_DETL" WHERE tenant_id=$1`)).toHaveLength(2);
    expect(await rows(`SELECT 1 FROM "DELETE_DATA" WHERE tenant_id=$1`)).toHaveLength(0);
  });

  it('B18: removing an unsold tag row writes its DELETE_DATA row with the desktop column mapping', async () => {
    const saved = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      lines: [line('KEEP-1', 5, 5), line('GONE-1', 7.25, 7, { lbrAmt: 12, othAmt: 3 })],
    });
    const vchNo = String(saved.vchNo).padStart(5, '0');
    await editTagOpening(
      runtime,
      { scope: scopeOf('000'), vchDate: DAY, lines: [line('KEEP-1', 5, 5)] },
      vchNo,
      await version(vchNo),
    );
    const audit = await rows(
      `SELECT "SR_NO"::int sr, "AC_NAME" tag, "VCH_VAL_DR"::float gwt, "VCH_VAL_CR"::float nwt,
              "FINE_TYPE" ft, "VCH_FINE_DR"::float lbr, "VCH_FINE_CR"::float oth, "VCH_DESC" d, "CO_BOOK" b, "VCH_NO" v
         FROM "DELETE_DATA" WHERE tenant_id=$1`,
    );
    expect(audit).toEqual([
      {
        sr: 2,
        tag: 'GONE-1',
        gwt: 7.25,
        nwt: 7,
        ft: 'G',
        lbr: 12,
        oth: 3,
        d: 'ItCode/GOLD TagNo/GONE-1',
        b: '000',
        v: vchNo,
      },
    ]);
  });

  it('B20: the order line is marked generated on save and released on delete', async () => {
    const order = { ordNo: '00007', ordSrno: 2, ordYrcd: YEAR, ordDbcd: 'SO' };
    expect(await orderFlag()).toBe('N');
    const saved = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      lines: [line('ORD-1', 5, 5, order), line('PLAIN-1', 5, 5)],
    });
    expect(await orderFlag()).toBe('Y');
    const vchNo = String(saved.vchNo).padStart(5, '0');
    await deleteTagOpening(runtime, {
      scope: scopeOf('000'),
      vchNo,
      expectedVersion: await version(vchNo),
    });
    expect(await orderFlag()).toBe('N');
  });

  it('G34: the employee and narration are stored and reopened, and an edit rewrites them', async () => {
    const saved = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      empCode: '001',
      vchDesc: 'Opening for ring counter',
      lines: [line('E-1', 5, 5)],
    });
    const vchNo = String(saved.vchNo).padStart(5, '0');
    const view = (await getTagOpening(runtime, scopeOf('000'), vchNo)) as Record<string, unknown>;
    expect(view.empCode).toBe('001');
    expect(view.vchDesc).toBe('Opening for ring counter');
    await editTagOpening(
      runtime,
      {
        scope: scopeOf('000'),
        vchDate: DAY,
        empCode: '001',
        vchDesc: 'Changed',
        lines: [line('E-1', 5, 5)],
      },
      vchNo,
      await version(vchNo),
    );
    const [header] = await rows(
      `SELECT "EMP_CODE" e, "VCH_DESC" d FROM "BAR_DATA" WHERE tenant_id=$1`,
    );
    expect(header).toEqual({ e: '001', d: 'Changed' });
  });

  it('G35: a blank employee is refused when the company makes it mandatory', async () => {
    await exec(`UPDATE "CO_SET" SET "EMP_CODE_MANDATORY"='Y' WHERE tenant_id=$1`, TENANT);
    await expect(
      tagOpening(runtime, {
        scope: scopeOf('TGN'),
        vchDate: DAY,
        stockItCode: 'GOLD',
        lines: [line('M-1', 5, 5)],
      }),
    ).rejects.toThrow('Please Select Employee Code and Try......');
    expect(await rows(`SELECT 1 FROM "BAR_DATA" WHERE tenant_id=$1`)).toHaveLength(0);
    const ok = await tagOpening(runtime, {
      scope: scopeOf('TGN'),
      vchDate: DAY,
      stockItCode: 'GOLD',
      empCode: '001',
      lines: [line('M-1', 5, 5)],
    });
    expect(ok.tags).toBe(1);
  });

  it('U17: the stock item answers its name and balance up to the voucher date', async () => {
    const stockRow = (sign: string, day: string, pcs: number, gwt: number, nwt: number) =>
      exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","IT_CODE","TAG_NO","TR_TYPE","ITM_SIGN","ITM_PCS","ITM_GWT","ITM_NWT")
         VALUES ($1,$2,$3,$4,'TGN','00009',1,$5::date,'GOLD','N','I',$6,$7,$8,$9)`,
        TENANT,
        CO,
        LC,
        YEAR,
        day,
        sign,
        pcs,
        gwt,
        nwt,
      );
    await exec(
      `UPDATE "ITEM_MAST" SET "IT_LBR_RATE"=450,"IT_TOUCH"=91.6,"IT_WEST"=2 WHERE tenant_id=$1 AND "IT_CODE"='GOLD'`,
      TENANT,
    );
    await stockRow('+', '2024-05-01', 10, 100.5, 100);
    await stockRow('-', '2024-05-02', 3, 30.25, 30);
    await stockRow('+', '2024-07-01', 99, 999, 999);
    expect(
      await tagOpeningStockItem(runtime, scopeOf('TGN'), { itCode: 'GOLD', vchDate: DAY }),
    ).toEqual({
      itCode: 'GOLD',
      itName: 'GOLD ORNAMENT',
      pcs: 7,
      grossWt: 70.25,
      netWt: 70,
      lbrRate: 450,
      lbrPct: 0,
      touch: 91.6,
      westPct: 2,
    });
    expect(
      await tagOpeningStockItem(runtime, scopeOf('TGN'), { itCode: 'NOPE', vchDate: DAY }),
    ).toBeNull();
  });

  it('U21: the item help follows the Item Type (Gold, Silver, All)', async () => {
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE") VALUES ($1,$2,'SILV','SILVER ORNAMENT','S')`,
      TENANT,
      CO,
    );
    const codes = async (itType: string) =>
      (await tagOpeningItems(runtime, scopeOf('000'), { itType })).map((row) => row.code);
    expect(await codes('G')).toEqual(['GOLD']);
    expect(await codes('S')).toEqual(['SILV']);
    expect(await codes('')).toEqual(['GOLD', 'SILV']);
  });

  it('B112: a tag without stone rows writes no BAR_IDTL row', async () => {
    await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      lines: [line('PLAIN-1', 5, 5), line('PLAIN-2', 6, 6)],
    });
    expect(await rows(`SELECT 1 FROM "BAR_IDTL" WHERE tenant_id=$1`)).toHaveLength(0);
  });

  it('G103: stone rows are written per tag (blank rows skipped), reopened and kept by an unchanged save', async () => {
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE") VALUES ($1,$2,'DM','DIAMOND','D')`,
      TENANT,
      CO,
    );
    const stone = {
      itCode: 'DM',
      dmCode: 'D1',
      pcs: 4,
      grossWt: 0.12,
      rateType: 'W',
      rate: 50000,
      amount: 6000,
      lbrRate: 10,
      lbrAmount: 40,
      netAmount: 6040,
      karigarWt: 0.12,
    };
    const saved = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      lines: [
        line('ST-1', 5, 4.88, { stones: [stone, { itCode: 'DM' }] }),
        line('ST-2', 3, 3, { stones: [{ ...stone, pcs: 1, grossWt: 0.03, netAmount: 1510 }] }),
      ],
    });
    const vchNo = String(saved.vchNo).padStart(5, '0');
    const idtl = () =>
      rows(
        `SELECT "SR_NO"::int sr, "ISR_NO"::int isr, "TAG_NO" tag, "IT_CODE" it, "IT_TYPE" ty, "DM_CODE" dm,
                "IT_PCS"::float pcs, "IT_GWT"::float gwt, "IT_RATE_TYPE" rt, "IT_RATE"::float rate,
                "IT_AMT"::float amt, "IT_LBR_RATE"::float lr, "IT_LBR_AMT"::float la, "IT_NET_AMT"::float net,
                "KR_WT"::float kr
           FROM "BAR_IDTL" WHERE tenant_id=$1 ORDER BY "SR_NO","ISR_NO"`,
      );
    const expected = [
      {
        sr: 1,
        isr: 1,
        tag: 'ST-1',
        it: 'DM',
        ty: 'D',
        dm: 'D1',
        pcs: 4,
        gwt: 0.12,
        rt: 'W',
        rate: 50000,
        amt: 6000,
        lr: 10,
        la: 40,
        net: 6040,
        kr: 0.12,
      },
      {
        sr: 2,
        isr: 1,
        tag: 'ST-2',
        it: 'DM',
        ty: 'D',
        dm: 'D1',
        pcs: 1,
        gwt: 0.03,
        rt: 'W',
        rate: 50000,
        amt: 6000,
        lr: 10,
        la: 40,
        net: 1510,
        kr: 0.12,
      },
    ];
    expect(await idtl()).toEqual(expected);
    const view = (await getTagOpening(runtime, scopeOf('000'), vchNo)) as any;
    expect(view.lines[0].stones).toHaveLength(1);
    expect(view.lines[0].stones[0]).toMatchObject({ itCode: 'DM', pcs: 4, netAmount: 6040 });
    await editTagOpening(
      runtime,
      { scope: scopeOf('000'), vchDate: DAY, lines: view.lines },
      vchNo,
      view.version,
    );
    expect(await idtl()).toEqual(expected);
  });

  it('U110: Only Tag Entry with no stock item says the desktop text before the line check', async () => {
    await expect(
      tagOpening(runtime, { scope: scopeOf('TGN'), vchDate: DAY, lines: [] }),
    ).rejects.toThrow('Stock item code Insert First...');
  });
});
