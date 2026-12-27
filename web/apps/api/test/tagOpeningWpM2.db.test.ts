import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  deleteTagOpening,
  editItemOpening,
  editTagOpening,
  getTagOpening,
  itemOpening,
  tagOpening,
} from '../src/modules/stock/stockVoucherLifecycle.js';
import {
  tagOpeningItems,
  tagOpeningStockItem,
  tagRowUse,
} from '../src/modules/stock/tagOpeningLinks.js';
import { TAG_STONE_ALL_COLUMNS, tagStoneRow, tagStoneTotals } from '@datacare/core';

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
    ['IOP', 'Item Opening', 'IOPN', 'ITEM OPENING'],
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
      // The item's number parts, bag weight and next serial (TOP-026): no PR_CODE or TAG_TYPE here, location 01.
      rateType: '',
      prCode: '',
      tagType: '',
      bagWt: 0,
      tagHead: '1',
      nextSerial: 1,
    });
    expect(
      await tagOpeningStockItem(runtime, scopeOf('TGN'), { itCode: 'NOPE', vchDate: DAY }),
    ).toBeNull();
  });

  it('B250: a hidden Lbr% column proposes no labour % and the gram-labour tag saves LBR_PRC 0 (NextDm TR_TAG_OPBL.cs:8089-8101, :9207)', async () => {
    // Final QA Q4-03: item Labour Rate 450, Labour % 8; Lite's COL_MAST TAG_DETL 'Lbr%' row is YES_NO 'N'.
    await exec(
      `UPDATE "ITEM_MAST" SET "IT_LBR_RATE"=450,"LBR_PRC"=8 WHERE tenant_id=$1 AND "IT_CODE"='GOLD'`,
      TENANT,
    );
    await exec(
      `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","COL_NEW_NAME","COL_RPT","YES_NO")
       VALUES ($1,$2,'TAG_DETL','Lbr%','Lbr%','N','N')`,
      TENANT,
      CO,
    );
    const hidden = await tagOpeningStockItem(runtime, scopeOf('000'), {
      itCode: 'GOLD',
      vchDate: DAY,
    });
    expect(hidden).toMatchObject({ lbrRate: 450, lbrPct: 0 });
    // The row the screen builds from that proposal: type G (CO_SET blank -> G is the screen's; G set here), rate 450,
    // net 10 -> LBR_AMT 450 x 10 = 4500 (TR_TAG_OPBL.cs:6918-6962), Lbr% cell blank.
    const saved = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      lines: [
        line('B250-1', 10, 10, {
          touch: 100,
          lbrType: 'G',
          lbrRate: hidden!.lbrRate,
          lbrPct: hidden!.lbrPct,
          lbrAmt: 4500,
        }),
      ],
    });
    const vchNo = String(saved.vchNo).padStart(5, '0');
    expect(
      await rows(
        `SELECT "LBR_PRC"::float prc, "LBR_TYPE" typ, "LBR_RATE"::float rate, "LBR_AMT"::float amt,
                "ITM_NWT"::float nwt, "ITM_FINE"::float fine
           FROM "BAR_DETL" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
        vchNo,
      ),
    ).toEqual([{ prc: 0, typ: 'G', rate: 450, amt: 4500, nwt: 10, fine: 10 }]);
    // A company that shows the column gets the item's 8 % in the cell (the same block, column width <> 0).
    await exec(`UPDATE "COL_MAST" SET "YES_NO"='Y' WHERE tenant_id=$1`, TENANT);
    expect(
      await tagOpeningStockItem(runtime, scopeOf('000'), { itCode: 'GOLD', vchDate: DAY }),
    ).toMatchObject({ lbrRate: 450, lbrPct: 8 });
    // No COL_MAST row leaves the column at its designed width, so it is shown too (:5097).
    await exec(`DELETE FROM "COL_MAST" WHERE tenant_id=$1`, TENANT);
    expect(
      await tagOpeningStockItem(runtime, scopeOf('000'), { itCode: 'GOLD', vchDate: DAY }),
    ).toMatchObject({ lbrPct: 8 });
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

  it('U227: the help lists every item of the type by name with its group, past the type-ahead cap (TR_TAG_OPBL.cs:8101-8118)', async () => {
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME") VALUES ($1,$2,'G1','GOLD ORNAMENTS'),($1,$2,'G2','FINE GOLD')`,
      TENANT,
      CO,
    );
    // Items whose codes and names sort differently, so the order shows which column it follows: by name, the help's
    // (A.IT_NAME), against by code, the type-ahead's.
    for (const [code, name, group] of [
      ['AAA', 'ZULU CHAIN', 'G1'],
      ['BBB', 'ALPHA RING', 'G2'],
      ['CCC', 'MIKE BANGLE', null],
    ])
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE") VALUES ($1,$2,$3,$4,'G',$5)`,
        TENANT,
        CO,
        code,
        name,
        group,
      );
    // 60 more gold items: more than the type-ahead's 50-row cap.
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE")
       SELECT $1,$2,'X'||lpad(i::text,3,'0'),'ITEM '||lpad(i::text,3,'0'),'G' FROM generate_series(1,60) i`,
      TENANT,
      CO,
    );
    const help = await tagOpeningItems(runtime, scopeOf('000'), { itType: 'G', help: true });
    expect(help).toHaveLength(64);
    // By name: ALPHA RING, GOLD ORNAMENT, ITEM 001 ... ITEM 060, MIKE BANGLE, ZULU CHAIN.
    expect(help[0]).toMatchObject({ code: 'BBB', name: 'ALPHA RING', group: 'FINE GOLD' });
    expect(help.at(-1)).toMatchObject({ code: 'AAA', name: 'ZULU CHAIN', group: 'GOLD ORNAMENTS' });
    expect(help.map((row) => row.name)).toEqual([...help.map((row) => row.name)].sort());
    // An item with no group, or a group the master does not have, shows an empty group (LEFT JOIN).
    expect(help.find((row) => row.code === 'CCC')?.group).toBe('');
    expect(help.find((row) => row.code === 'GOLD')?.group).toBe('');
    // The type-ahead is the same short list by code as before, with the group alongside.
    const typeAhead = await tagOpeningItems(runtime, scopeOf('000'), { itType: 'G', q: 'I' });
    expect(typeAhead.length).toBeLessThanOrEqual(20);
    expect(typeAhead.map((row) => row.code)).toEqual([...typeAhead.map((row) => row.code)].sort());
    const byCode = await tagOpeningItems(runtime, scopeOf('000'), { itType: 'G', q: 'RING' });
    expect(byCode.map((row) => row.code)).toEqual(['BBB']);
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

  it('G103: the stone arithmetic (CommPassTotal_Idtl) feeds BAR_IDTL and the tag row it belongs to', async () => {
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE") VALUES ($1,$2,'DM','DIAMOND','D')`,
      TENANT,
      CO,
    );
    // The operator types Pcs 4, PcsWt 0.05, Con% 5, KrCon% 5, Rate 50000, Disc% 2.5, LbrRate 10, KrP/W W, PRate
    // 40000, KrLRate 5; the grid works the rest out (TR_TAG_OPBL.cs:4704-4919), by hand:
    //   KrAWt = 4 x 0.05 = 0.200; KrWt = KrAWt = 0.200 (no KrA%); Weight = KrWt = 0.200 (first pass, :4741-4744)
    //   ConWt = 0.2 x 5 = 1.000; KrConWt = 0.2 x 5 = 1.000
    //   ItAmt = 50000 x 0.2 = 10000.00; DiscAmt = Math.Round(10000 x 2.5 / 100) = 250.00; LbrAmt = 10 x 4 = 40.00
    //   NetAmt = 10000 - 250 + 40 = 9790.00; PAmt = 40000 x 0.2 = 8000.00 (KrP/W W prices KrWt); KrLAmt = 5 x 4 = 20.00
    // and the tag row takes the totals (:4936-4957): LsWt 1.000, NetWt 10.5 - 1 = 9.500, KrOthWt 1.000,
    // KrNwt 10.5 - 1 = 9.500, OthAmt 9790.00, KrOthAmt 8000 + 20 = 8020.00.
    const stone = tagStoneRow({
      pcs: 4,
      pcsWt: 0.05,
      conPct: 5,
      karigarConPct: 5,
      rate: 50000,
      discPct: 2.5,
      lbrRate: 10,
      karigarRateType: 'W',
      karigarRate: 40000,
      karigarLabourRate: 5,
    });
    const totals = tagStoneTotals([stone], 10.5);
    expect(totals).toEqual({
      lessWt: 1,
      netWt: 9.5,
      karigarOthWt: 1,
      karigarNetWt: 9.5,
      othAmt: 9790,
      karigarOthAmt: 8020,
    });
    const saved = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      lines: [
        {
          ...line('CALC-1', 10.5, totals.netWt!),
          lessWt: totals.lessWt,
          karigarOthWt: totals.karigarOthWt,
          karigarNetWt: totals.karigarNetWt,
          othAmt: totals.othAmt,
          karigarOthAmt: totals.karigarOthAmt,
          stones: [
            {
              itCode: 'DM',
              ...stone,
              lbrAmount: stone.lbrAmount,
              karigarRateType: stone.karigarRateType,
            },
          ],
        },
      ],
    });
    const vchNo = String(saved.vchNo).padStart(5, '0');
    const [idtl] = await rows(
      `SELECT "IT_PCS"::float pcs, "IT_PCS_WT"::float pcswt, "KR_ACT_WT"::float kraw, "KR_WT"::float krwt,
              "IT_GWT"::float gwt, "IT_CON_PRC"::float conp, "IT_CON_WT"::float conwt, "KR_CON_PRC"::float krconp,
              "KR_CON_WT"::float krconwt, "IT_RATE"::float rate, "IT_AMT"::float amt, "IT_DISC_PRC"::float discp,
              "IT_DISC_AMT"::float disc, "IT_LBR_RATE"::float lr, "IT_LBR_AMT"::float la, "IT_NET_AMT"::float net,
              "KR_RATE_TYPE" krpw, "KR_RATE"::float krrate, coalesce("KR_LESS_WT",0)::float krls, "KR_AMT"::float kramt, "KR_LBR_RATE"::float klr,
              "KR_LBR_AMT"::float kla
         FROM "BAR_IDTL" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      vchNo,
    );
    expect(idtl).toEqual({
      pcs: 4,
      pcswt: 0.05,
      kraw: 0.2,
      krwt: 0.2,
      gwt: 0.2,
      conp: 5,
      conwt: 1,
      krconp: 5,
      krconwt: 1,
      rate: 50000,
      amt: 10000,
      discp: 2.5,
      disc: 250,
      lr: 10,
      la: 40,
      net: 9790,
      krpw: 'W',
      krrate: 40000,
      krls: 0,
      kramt: 8000,
      klr: 5,
      kla: 20,
    });
    const [tag] = await rows(
      `SELECT "ITM_OTH_WT"::float ls, "ITM_NWT"::float nwt, "KR_OTH_WT"::float kroth, "KR_NET_WT"::float krnwt,
              "OTH_AMT"::float oth, "KR_OTH_AMT"::float kroamt
         FROM "BAR_DETL" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      vchNo,
    );
    expect(tag).toEqual({ ls: 1, nwt: 9.5, kroth: 1, krnwt: 9.5, oth: 9790, kroamt: 8020 });
    const [stock] = await rows(
      `SELECT "ITM_NWT"::float nwt FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "VCH_NO"=$2 AND "TAG_NO"='CALC-1'`,
      vchNo,
    );
    expect(stock).toEqual({ nwt: 9.5 });
    // Reopen hands the Disc%, DiscAmt and KrP/W back, so an unchanged save keeps them.
    const view = (await getTagOpening(runtime, scopeOf('000'), vchNo)) as any;
    expect(view.lines[0].stones[0]).toMatchObject({
      discPct: 2.5,
      discAmt: 250,
      karigarRateType: 'W',
    });
  });

  it('B124: a blank tag number is PR_CODE + TAG_TYPE + location + the product/type serial, with its identity columns', async () => {
    await exec(
      `UPDATE "ITEM_MAST" SET "PR_CODE"='GL',"TAG_TYPE"='A',"RATE_TYPE"='G' WHERE tenant_id=$1 AND "IT_CODE"='GOLD'`,
      TENANT,
    );
    // The product/type's last serial is 41 (TR_TAG_OPBL.cs:9696, :9750-9757): the next two rows take 42 and 43
    // (:9760-9776), as GL + A + Val('01') = 1 + 00042 (:9778-9781).
    await exec(
      `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","TAG_NO","IT_CODE","PR_CODE","TAG_TYPE","TAG_SRNO")
       VALUES ($1,$2,$3,$4,'PRX','00009',1,'GLA100041','GOLD','GL','A',41)`,
      TENANT,
      CO,
      LC,
      YEAR,
    );
    const saved = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      lines: [line('', 5, 5), line('', 6, 6), line('TYPED-1', 2, 2)],
    });
    expect(saved.tagNos).toEqual(['GLA100042', 'GLA100043', 'TYPED-1']);
    const vchNo = String(saved.vchNo).padStart(5, '0');
    const identity = () =>
      rows(
        `SELECT "TAG_NO" t, "TAG_SRNO" s, "PR_CODE" p, "TAG_TYPE" ty, "RATE_TYPE" r
           FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_BOOK"='000' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
        vchNo,
      );
    const expected = [
      { t: 'GLA100042', s: 42, p: 'GL', ty: 'A', r: 'G' },
      { t: 'GLA100043', s: 43, p: 'GL', ty: 'A', r: 'G' },
      { t: 'TYPED-1', s: 0, p: 'GL', ty: 'A', r: 'G' },
    ];
    expect(await identity()).toEqual(expected);
    // A save with nothing changed keeps them (the reopen reloads columns 61-66, :10528-10534).
    const view = (await getTagOpening(runtime, scopeOf('000'), vchNo)) as any;
    await editTagOpening(
      runtime,
      { scope: scopeOf('000'), vchDate: DAY, lines: view.lines },
      vchNo,
      view.version,
    );
    expect(await identity()).toEqual(expected);
  });

  it('B364: the number of a removed tag is given again in a company of blank type or P, and never in another (TR_TAG_OPBL.cs:9543-9559)', async () => {
    await exec(
      `UPDATE "ITEM_MAST" SET "PR_CODE"='GL',"TAG_TYPE"='A',"RATE_TYPE"='G' WHERE tenant_id=$1 AND "IT_CODE"='GOLD'`,
      TENANT,
    );
    await exec(`DELETE FROM "CO_MAST" WHERE tenant_id=$1`, TENANT);
    await exec(`INSERT INTO "CO_MAST"(tenant_id,"CO_CODE") VALUES ($1,$2)`, TENANT, CO);
    for (const [type, numbers] of [
      ['', ['GLA100001', 'GLA100002', 'GLA100002', 'GLA100003']],
      ['P', ['GLA100001', 'GLA100002', 'GLA100002', 'GLA100003']],
      ['R', ['GLA100001', 'GLA100002', 'GLA100003', 'GLA100004']],
    ] as const) {
      await exec(`UPDATE "CO_MAST" SET "CO_TYPE"=$2 WHERE tenant_id=$1`, TENANT, type);
      await exec(`DELETE FROM "SRNO_MAST" WHERE tenant_id=$1 AND "TAG_NO"<>''`, TENANT);
      await exec(`DELETE FROM "BAR_DETL" WHERE tenant_id=$1`, TENANT);
      const saved = await tagOpening(runtime, {
        scope: scopeOf('000'),
        vchDate: DAY,
        lines: [line('', 5, 5), line('', 6, 6)],
      });
      const vchNo = String(saved.vchNo).padStart(5, '0');
      // The second tag is taken off: its BAR_DETL row goes and its SRNO_MAST row stays, as the desktop's save leaves it.
      const view = (await getTagOpening(runtime, scopeOf('000'), vchNo)) as any;
      await editTagOpening(
        runtime,
        { scope: scopeOf('000'), vchDate: DAY, lines: view.lines.slice(0, 1) },
        vchNo,
        view.version,
      );
      const left = await rows(
        `SELECT btrim("TAG_NO") t FROM "SRNO_MAST" WHERE tenant_id=$1 AND "TAG_NO"<>'' ORDER BY 1`,
      );
      expect(left.map((r) => r.t)).toEqual(['GLA100001', 'GLA100002']);
      const more = await tagOpening(runtime, {
        scope: scopeOf('000'),
        vchDate: DAY,
        lines: [line('', 7, 7), line('', 8, 8)],
      });
      expect([type, ...saved.tagNos, ...more.tagNos]).toEqual([type, ...numbers]);
      // No two tags in stock have one number, whatever the company type.
      const live = await rows(
        `SELECT count(*)::int n, count(DISTINCT "TAG_NO")::int d FROM "BAR_DETL" WHERE tenant_id=$1`,
      );
      expect(live[0]).toEqual({ n: 3, d: 3 });
    }
  });

  it('G35: a date before the year opening is allowed; only the closing and lock dates refuse (TR_TAG_OPBL.cs:10767-10778)', async () => {
    const saved = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: '2024-03-15',
      lines: [line('PRE-OPEN', 3, 3)],
    });
    const [header] = await rows(
      `SELECT "VCH_DATE"::text d FROM "BAR_DATA" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      String(saved.vchNo).padStart(5, '0'),
    );
    expect(header).toEqual({ d: '2024-03-15' });
  });

  it('G35: the typed Vch No of a new voucher is checked, used, or moved on with the desktop message', async () => {
    await expect(
      tagOpening(runtime, {
        scope: scopeOf('000'),
        vchDate: DAY,
        requestedVchNo: '7',
        lines: [line('VN-0', 1, 1)],
      }),
    ).rejects.toThrow('Please Change VchNo its Not Valid......');
    expect(await rows(`SELECT 1 FROM "BAR_DATA" WHERE tenant_id=$1`)).toHaveLength(0);
    const typed = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      requestedVchNo: '00050',
      lines: [line('VN-1', 1, 1)],
    });
    expect(typed.vchNo).toBe(50);
    const taken = (await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      requestedVchNo: '00050',
      lines: [line('VN-2', 1, 1)],
    })) as { vchNo: number; notice?: string };
    expect(taken.vchNo).toBe(51);
    expect(taken.notice).toBe("Current Voucher No has been changd New Voucher No is  '00051'");
  });

  it('B18: the row check answers the voucher that issued the tag (TR_TAG_OPBL.cs:7677-7682)', async () => {
    const saved = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      lines: [line('USE-1', 10.5, 10)],
    });
    const view = (await getTagOpening(runtime, scopeOf('000'), String(saved.vchNo))) as any;
    const query = { tagNo: 'USE-1', vchSrno: view.lines[0].vchSrno };
    expect(await tagRowUse(runtime, scopeOf('000'), query)).toEqual({ used: false });
    await sell('USE-1');
    expect(await tagRowUse(runtime, scopeOf('000'), query)).toEqual({
      used: true,
      message:
        'You Cant Delete This Tag Because Tag Use in Book = SL And VchNo = 00001 Transection....',
    });
  });

  it('an Item Opening edit keeps the employee and narration its header holds (no such boxes on that form)', async () => {
    const saved = await itemOpening(runtime, {
      scope: scopeOf('IOP'),
      vchDate: DAY,
      lines: [{ itCode: 'GOLD', pcs: 1, grossWt: 5, netWt: 5, touch: 90, rate: 500 }],
    });
    const vchNo = String(saved.vchNo).padStart(5, '0');
    await exec(
      `UPDATE "BAR_DATA" SET "EMP_CODE"='001',"VCH_DESC"='KEEP ME' WHERE tenant_id=$1 AND "CO_BOOK"='IOP' AND "VCH_NO"=$2`,
      TENANT,
      vchNo,
    );
    await editItemOpening(
      runtime,
      {
        scope: scopeOf('IOP'),
        vchDate: DAY,
        lines: [{ itCode: 'GOLD', pcs: 2, grossWt: 6, netWt: 6, touch: 90, rate: 500 }],
      },
      vchNo,
    );
    const [header] = await rows(
      `SELECT "EMP_CODE" e, "VCH_DESC" d FROM "BAR_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='IOP' AND "VCH_NO"=$2`,
      vchNo,
    );
    expect(header).toEqual({ e: '001', d: 'KEEP ME' });
  });

  it('the employee box takes any code the help filled; the save does not look it up (TR_TAG_OPBL.cs:12437-12465)', async () => {
    const saved = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      empCode: 'ZZZ',
      lines: [line('EMP-X', 1, 1)],
    });
    expect(saved.tags).toBe(1);
  });

  it('G103: KrLsWt is stored in BAR_IDTL.KR_LESS_WT and read back (TR_TAG_OPBL.cs:11264, :10594-10650)', async () => {
    const stone = tagStoneRow(
      { pcs: 10, pcsWt: 0.02, karigarLessPct: 10 },
      { ...TAG_STONE_ALL_COLUMNS, karigarActWt: false },
    );
    // KrWt 0.200, KrLsWt 0.020, Weight 0.180 (:4781-4793)
    expect(stone).toMatchObject({ karigarWt: 0.2, karigarLessWt: 0.02, grossWt: 0.18 });
    const saved = await tagOpening(runtime, {
      scope: scopeOf('000'),
      vchDate: DAY,
      lines: [{ ...line('KLS-1', 3, 3), stones: [{ itCode: 'GOLD', ...stone }] }],
    });
    const vchNo = String(saved.vchNo).padStart(5, '0');
    const [row] = await rows(
      `SELECT "KR_LESS_WT"::float ls, "KR_LESS_PRC"::float lp, "KR_WT"::float kr, "IT_GWT"::float g
         FROM "BAR_IDTL" WHERE tenant_id=$1 AND "VCH_NO"=$2`,
      vchNo,
    );
    expect(row).toEqual({ ls: 0.02, lp: 10, kr: 0.2, g: 0.18 });
    const view = (await getTagOpening(runtime, scopeOf('000'), vchNo)) as any;
    expect(view.lines[0].stones[0]).toMatchObject({ karigarLessWt: 0.02, karigarLessPct: 10 });
  });

  it('U110: Only Tag Entry with no stock item says the desktop text before the line check', async () => {
    await expect(
      tagOpening(runtime, { scope: scopeOf('TGN'), vchDate: DAY, lines: [] }),
    ).rejects.toThrow('Stock item code Insert First...');
  });
});
