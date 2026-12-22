import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import {
  deleteTagOpening,
  editTagOpening,
  getTagOpening,
  tagOpening,
} from '../src/modules/stock/stockVoucherLifecycle.js';

/**
 * What an edit of an opening voucher keeps, and what the save posts beside the tag rows (function ledger
 * tag-opening.md TOP-019, 024, 026, 029, 068, 072, 073, 077, 081 and only-tag-entry.md OTE-012 to 014).
 *
 * The desktop deletes the voucher's rows and writes them again from the grid, and its grid holds every column it wrote
 * (NextDm TR_TAG_OPBL.cs:10291-10347 read, :10762-10867 write). The first test therefore fills EVERY column of BAR_DETL
 * from the database's own column list, edits one cell and compares the whole row, so a column added to the table and
 * forgotten in the writer fails here.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'tagop-columns';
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
/** Reads bind $1 to this file's tenant: the owner connection bypasses RLS, and other test files share the database. */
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
  for (const [code, name, type] of [
    ['GOLD', 'GOLD ORNAMENT', 'G'],
    ['GO22', 'GOLD OF THE GROUP', 'G'],
    ['GO18', 'GOLD OF ANOTHER PRODUCT', 'G'],
    ['LOOSE', 'GOLD LOOSE STOCK', 'G'],
    ['SILV', 'SILVER ORNAMENT', 'S'],
    ['RUBY', 'RUBY', 'S'],
    ['BEAD', 'BEAD', 'S'],
  ])
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE") VALUES ($1,$2,$3,$4,$5)`,
      TENANT,
      CO,
      code,
      name,
      type,
    );
}

const richLine = {
  tagNo: 'TAGRICH1',
  hallmarkId: 'HUID1Z',
  bagWt: 0.75,
  ghtPct: 1.25,
  itmAmt: 61234.5,
  remark: 'BRIDAL SET',
  itCode: 'GOLD',
  pcs: 1,
  grossWt: 12.345,
  netWt: 11.111,
  touch: 91.6,
  ghtWt: 0.234,
  westPct: 2.5,
  rate: 6100,
  mrp: 99999.5,
  tblCode: '007',
  designNo: 'D-4711',
  itmSize: '16',
  lessWt: 1.234,
  lbrPct: 3.5,
  lbrType: 'P',
  lbrRate: 55.25,
  lbrAmt: 612.75,
  othAmt: 41.5,
  tagCost: 76543.21,
  itmStyle: 'ANTIQUE',
  itmColor: 'ROSE',
  itmMargin: 7.25,
  lbrCode: 'L07',
  slType: 'W',
  empIsu: 'N',
  designImageId: 'IMG-0001-A',
  mainMarginPct: 4.75,
  mainMrp: 101010.1,
  hallmarkId2: 'HUID2A9Z',
  hallmarkId3: 'HUID3B8Y',
  hallmarkId4: 'HUID4C7X',
  hallmarkIdWt: 1.001,
  hallmarkId2Wt: 2.002,
  hallmarkId3Wt: 3.003,
  hallmarkId4Wt: 4.004,
  // The karigar weight block (N204): KrOthWt forces KrNwt to gross − KrOthWt, and a KrTouch keeps the karigar cells.
  karigarOthWt: 1.234,
  karigarGhtPct: 1.5,
  karigarGhtWt: 0.125,
  karigarTouch: 92.5,
  karigarWestPct: 1.25,
  karigarLbrRate: 12.5,
  karigarLbrAmt: 154.25,
  karigarOthAmt: 22.75,
  karigarOthRate: 5.5,
  karigarOthFine: 0.125,
  karigarTotFine: 10.875,
  karigarGwtTouch: 89.25,
  karigarCost: 65432.1,
  karigarName: 'KR07',
  karigarWaxWt: 0.456,
  jdtJdtWt: 1.111,
  jdtGhtWt: 2.222,
  jdtKunWt: 3.333,
  jdtKunTouch: 77.5,
  jdtKunNet: 4.444,
  jdtWaxWt: 5.555,
  ordNo: 'ORD-991',
  ordSrno: 17,
  ordYrcd: '2024-2025',
  ordDbcd: 'DB1',
  ordAc: 'PARTY0001',
  ordLcCode: '01',
  sfNo: 'SF-00001234',
  mfgNo: 'MFG-771',
  mfgYrcd: '2024-2025',
  mfgDbcd: 'DB2',
  mfgSrno: 23,
};

const text = (value: unknown) =>
  value instanceof Date ? value.toISOString() : String(value ?? '').trim();
const rowOf = async (table: string, book = '000'): Promise<Record<string, unknown>[]> =>
  (
    await rows(`SELECT * FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2 ORDER BY 1,2`, book)
  ).map(({ row_id: _id, ...row }) => row);
const changedColumns = (before: Record<string, unknown>, after: Record<string, unknown>) =>
  Object.keys(before).filter((column) => text(before[column]) !== text(after[column]));

/** Puts a value in every column of the row that is still blank or zero, by its type and length. */
async function fillBlankColumns(table: string): Promise<void> {
  const columns = (await owner.$queryRawUnsafe(
    `SELECT column_name c, data_type t, character_maximum_length len FROM information_schema.columns
      WHERE table_schema='public' AND table_name=$1 AND column_name NOT IN ('tenant_id','row_id')`,
    table,
  )) as Array<{ c: string; t: string; len: number | null }>;
  const [row] = await rowOf(table);
  for (const [index, { c, t, len }] of columns.entries()) {
    const held = text(row![c]);
    // A code such as the book 000 is a value; only a number can be zero.
    if (held && (/char|text/.test(t) || Number(held) !== 0)) continue;
    const value = /char|text/.test(t)
      ? `'${`Q${index}`.slice(0, len ?? 5)}'`
      : /date|timestamp/.test(t)
        ? `'2024-06-01'`
        : String(index + 1);
    await exec(`UPDATE "${table}" SET "${c}"=${value} WHERE tenant_id=$1`, TENANT);
  }
}
const open = (book = '000', no = 1) => getTagOpening(runtime, scopeOf(book), no) as Promise<any>;
const save = (view: any, lines: any[], book = '000', extra = {}) =>
  editTagOpening(
    runtime,
    {
      scope: scopeOf(book),
      vchDate: view.vchDate,
      stockItCode: view.stockItCode || undefined,
      empCode: view.empCode,
      vchDesc: view.vchDesc,
      lines,
      ...extra,
    } as never,
    1,
    view.version,
  );
const plain = (tagNo: string, extra: Record<string, unknown> = {}) => ({
  tagNo,
  itCode: 'GOLD',
  pcs: 1,
  grossWt: 10,
  netWt: 10,
  ...extra,
});
const create = (lines: unknown[], book = '000', extra: Record<string, unknown> = {}) =>
  tagOpening(runtime, { scope: scopeOf(book), vchDate: DAY, lines, ...extra } as never);

describe.skipIf(!RUN)('an edited opening voucher keeps every saved column', () => {
  beforeEach(async () => {
    await wipe();
    await seed();
  });
  afterAll(async () => {
    await wipe();
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  it('TOP-072: with every column filled, changing the size changes ITM_SIZE and nothing else', async () => {
    await create([{ ...richLine }]);
    await fillBlankColumns('BAR_DETL');
    await fillBlankColumns('BAR_DATA');
    // The time, lot and user of a tag row are its voucher's (NextDm :10744-10754), so the filled row carries the header's.
    await exec(
      `UPDATE "BAR_DETL" d SET "VCH_TIME"=h."VCH_TIME","LOT_NO"=h."LOT_NO","MAIN_USER"=h."MAIN_USER"
         FROM "BAR_DATA" h WHERE d.tenant_id=$1 AND h.tenant_id=$1`,
      TENANT,
    );
    const [before] = await rowOf('BAR_DETL');
    const [header] = await rowOf('BAR_DATA');
    expect(
      Object.keys(before!).filter(
        (c) => c !== 'CO_BOOK' && (!text(before![c]) || Number(text(before![c])) === 0),
      ),
      'every column holds a value before the edit',
    ).toEqual([]);

    const view = await open();
    await save(view, [{ ...view.lines[0], itmSize: '18' }]);

    const [after] = await rowOf('BAR_DETL');
    expect(changedColumns(before!, after!)).toEqual(['ITM_SIZE']);
    expect(after!.ITM_SIZE).toBe('18');
    // An opening book has no stock item box; the save answers these flags itself (NextDm :10718-10720).
    const [headerAfter] = await rowOf('BAR_DATA');
    expect(
      changedColumns(header!, headerAfter!).filter(
        (c) => !['STK_IT_CODE', 'AC_CODE', 'USER_UPDATE', 'USER_DELETE'].includes(c),
      ),
    ).toEqual([]);
  });

  it('TOP-072: a request that does not name the five cells keeps them, one that blanks them clears them', async () => {
    await create([{ ...richLine }]);
    const cells = ['HM_ID', 'BAG_WT', 'ITM_GHT_PRC', 'ITM_AMT', 'ITM_REMARK'];
    const five = async () => {
      const [row] = await rowOf('BAR_DETL');
      return cells.map((c) => text(row![c]));
    };
    const filled = ['HUID1Z', '0.75', '1.25', '61234.5', 'BRIDAL SET'];
    expect(await five()).toEqual(filled);
    let view = await open();
    const {
      hallmarkId: _h,
      bagWt: _b,
      ghtPct: _g,
      itmAmt: _a,
      remark: _r,
      ...rest
    } = view.lines[0];
    await save(view, [rest]);
    expect(await five()).toEqual(filled);
    view = await open();
    await save(view, [{ ...rest, hallmarkId: '', bagWt: 0, ghtPct: 0, itmAmt: 0, remark: '' }]);
    expect(await five()).toEqual(['', '0', '0', '0', '']);
  });

  it('TOP-073: a tag out on approval keeps APR_ISU; a new tag starts on N with the desktop marks', async () => {
    await create([plain('AP-1'), plain('AP-2')]);
    const marks = `SELECT "TAG_NO" t,"APR_ISU" a,"EMP_ISU" e,"SL_TYPE" s,"DESIGN_IMG_ID" d,"TBL_CODE" c,"BOOK_NAME" b
                     FROM "BAR_DETL" WHERE tenant_id=$1 ORDER BY "SR_NO"`;
    // CommPassAdd (NextDm :5474-5491): N marks, and no counter (TOP-019).
    expect(await rows(marks)).toEqual(
      ['AP-1', 'AP-2'].map((t) => ({ t, a: 'N', e: 'N', s: 'N', d: 'N', c: '', b: 'OPSTK' })),
    );
    await exec(
      `UPDATE "BAR_DETL" SET "APR_ISU"='Y' WHERE tenant_id=$1 AND "TAG_NO"='AP-1'`,
      TENANT,
    );
    const view = await open();
    await save(view, view.lines);
    expect((await rows<{ a: string }>(marks)).map((row) => row.a)).toEqual(['Y', 'N']);
  });

  it('a removed row leaves OLD_SRNO of the others, and their stones stay with them (Ac_Stock.cs:730)', async () => {
    const stone = (pcs: number) => ({
      itCode: 'RUBY',
      pcs,
      grossWt: pcs / 10,
      rate: 10,
      amount: 10,
    });
    await create([
      plain('OS-1', { stones: [stone(1)] }),
      plain('OS-2', { stones: [stone(2)] }),
      plain('OS-3', { stones: [stone(3)] }),
    ]);
    let view = await open();
    await save(view, [view.lines[1], view.lines[2], plain('OS-4')]);
    const serials = `SELECT "TAG_NO" t,"SR_NO"::int sr,"OLD_SRNO"::int old,"STK_DATE" sd FROM "BAR_DETL" WHERE tenant_id=$1 ORDER BY "SR_NO"`;
    expect(await rows(serials)).toEqual([
      { t: 'OS-2', sr: 1, old: 2, sd: DAY },
      { t: 'OS-3', sr: 2, old: 3, sd: DAY },
      { t: 'OS-4', sr: 3, old: 4, sd: DAY },
    ]);
    view = await open();
    expect(view.lines.map((l: any) => l.stones.map((s: any) => s.pcs))).toEqual([[2], [3], []]);
    // The voucher date moves; a saved row keeps its stock date (mSG 102).
    await save({ ...view, vchDate: '2024-06-05' }, [...view.lines, plain('OS-5')]);
    expect((await rows<{ old: number; sd: string }>(serials)).map((r) => [r.old, r.sd])).toEqual([
      [2, DAY],
      [3, DAY],
      [4, DAY],
      [5, '2024-06-05'],
    ]);
  });

  it('TOP-068: a row without weight, labour, other amount or MRP makes no tag', async () => {
    const saved = await create([
      plain('W-1'),
      plain('W-2', { grossWt: 0, netWt: 0 }),
      plain('W-3', { grossWt: 0, netWt: 0, mrp: 500 }),
    ]);
    expect(saved.tagNos).toEqual(['W-1', 'W-3']);
    expect(await rows(`SELECT "TAG_NO" t FROM "MAIN_STOCK" WHERE tenant_id=$1 ORDER BY 1`)).toEqual(
      [{ t: 'W-1' }, { t: 'W-3' }],
    );
  });

  it('OTE-012: a tag of 0 pieces adds 0 pieces to stock', async () => {
    await create([plain('P-0', { pcs: 0 })]);
    expect(
      await rows(`SELECT "ITM_PCS"::float p,"ISR_NO"::int i FROM "MAIN_STOCK" WHERE tenant_id=$1`),
    ).toEqual([{ p: 0, i: 1 }]);
  });
});

describe.skipIf(!RUN)('the item and the number of a saved tag', () => {
  beforeEach(async () => {
    await wipe();
    await seed();
    for (const [code, product, type] of [
      ['GOLD', 'GO', 'G'],
      ['GO22', 'GO', 'G'],
      ['GO18', 'GE', 'G'],
      ['SILV', 'SL', 'S'],
    ])
      await exec(
        `UPDATE "ITEM_MAST" SET "PR_CODE"=$3,"TAG_TYPE"=$4 WHERE tenant_id=$1 AND "IT_CODE"=$2`,
        TENANT,
        code,
        product,
        type,
      );
  });

  const GROUP = 'You Cant Change ItCode In Edit Mode Please Tag Transfer And Generate New Tag...';

  it('TOP-024: another group is refused; the same product keeps the number, another product makes a new one', async () => {
    await create([plain('')]);
    let view = await open();
    const { tagNo, vchSrno } = view.lines[0];
    expect(tagNo).toBe('GOG100001');
    await expect(save(view, [{ ...view.lines[0], itCode: 'SILV' }])).rejects.toThrow(GROUP);
    // Clearing the number does not get round it: the tag is known by its id.
    await expect(save(view, [{ ...view.lines[0], tagNo: '', itCode: 'SILV' }])).rejects.toThrow(
      GROUP,
    );
    await save(view, [{ ...view.lines[0], itCode: 'GO22' }]);
    view = await open();
    expect(view.lines[0]).toMatchObject({ itCode: 'GO22', tagNo, vchSrno });
    expect(await rows(`SELECT "TAG_SRNO" s FROM "BAR_DETL" WHERE tenant_id=$1`)).toEqual([
      { s: 1 },
    ]);
    await save(view, [{ ...view.lines[0], itCode: 'GO18' }]);
    view = await open();
    expect(view.lines[0]).toMatchObject({ itCode: 'GO18', tagNo: 'GEG100001', vchSrno });
  });

  it('TOP-024: a tag another voucher issued does not get a new number', async () => {
    await create([plain('')]);
    const view = await open();
    const { tagNo, vchSrno } = view.lines[0];
    await exec(
      `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","IT_CODE","TAG_NO","VCH_SRNO","ITM_SIGN","ITM_PCS")
       VALUES ($1,$2,$3,$4,'SAL','00007',1,'GOLD',$5,$6,'-',1)`,
      TENANT,
      CO,
      LC,
      YEAR,
      tagNo,
      vchSrno,
    );
    await expect(save(view, [{ ...view.lines[0], itCode: 'GO18' }])).rejects.toThrow(
      'You Cant Delete This Tag Because Tag Use in Book = SAL And VchNo = 00007',
    );
    expect((await open()).lines[0].tagNo).toBe(tagNo);
  });

  it('TOP-026 / TOP-029: the shown number is kept with its serial, a taken one moves on, a typed taken one is refused', async () => {
    const first = await create([plain('GOG100001', { tagNoProposed: true }), plain('')]);
    expect(first.tagNos).toEqual(['GOG100001', 'GOG100002']);
    expect(await rows(`SELECT "TAG_SRNO" s FROM "BAR_DETL" WHERE tenant_id=$1 ORDER BY 1`)).toEqual(
      [{ s: 1 }, { s: 2 }],
    );
    const second = await create([plain('GOG100002', { tagNoProposed: true })]);
    expect(second.tagNos).toEqual(['GOG100003']);
    await expect(create([plain('GOG100001')])).rejects.toThrow('Duplicate Tag No');
  });
});

describe.skipIf(!RUN)('the lot and stone rows of the save', () => {
  beforeEach(async () => {
    await wipe();
    await seed();
    await exec(
      `UPDATE "ITEM_MAST" SET "OTH_DETL_POSTING"='Y' WHERE tenant_id=$1 AND "IT_CODE"='RUBY'`,
      TENANT,
    );
  });
  const stones = [
    { itCode: 'RUBY', pcs: 4, grossWt: 0.5, rate: 200, amount: 100, netAmount: 100 },
    { itCode: 'BEAD', pcs: 9, grossWt: 0.25, rate: 0, amount: 0 },
  ];
  const DM = `SELECT "SR_NO"::int sr,"ISR_NO"::int isr,"ENTRY_TYPE" et,"BOOK_NAME" bn,"IT_CODE" it,"DM_PCS"::float pcs,
      "DM_WT"::float wt,"DM_SIGN" sg,"DM_RATE"::float rate,"DM_AMT"::float amt,"TAG_NO" tag,"MAIN_IT_CODE" main,
      "INOUT_TYPE" io,"TBL_CODE" tbl FROM "DM_DATA" WHERE tenant_id=$1 ORDER BY 1,2`;

  it('TOP-077: only the stone whose item posts other details comes into stone stock (Ac_Stock.cs:727-731)', async () => {
    await create([plain('ST-1', { tblCode: '002', stones })]);
    const ruby = {
      sr: 1,
      isr: 1,
      et: 'S',
      bn: 'OPSTK',
      it: 'RUBY',
      pcs: 4,
      wt: 0.5,
      sg: '+',
      rate: 200,
      amt: 100,
      tag: 'ST-1',
      main: 'GOLD',
      io: 'P',
      tbl: '002',
    };
    expect(await rows(DM)).toEqual([ruby]);
    let view = await open();
    view.lines[0].stones[0].pcs = 5;
    await save(view, view.lines);
    expect(await rows(DM)).toEqual([{ ...ruby, pcs: 5 }]);
    view = await open();
    await deleteTagOpening(runtime, {
      scope: scopeOf('000'),
      vchNo: 1,
      expectedVersion: view.version,
    });
    expect(await rows(DM)).toEqual([]);
  });

  const LOTS = `SELECT "SR_NO"::int sr,"VCH_TYPE" vt,"INOUT_TYPE" io,"ENTRY_TYPE" et,"BOOK_NAME" bn,"IT_CODE" it,"LOT_NO" lot,
      "IT_PCS"::float pcs,"IT_GWT"::float gwt,"IT_NWT"::float nwt,"IT_SIGN" sg,"HD_VCH_NO" hd,"TAG_NO" tag,
      "TAG_IT_CODE" tit,"KR_CODE" kr FROM "LOT_DETL" WHERE tenant_id=$1 ORDER BY 1`;

  it('OTE-013/014: Only Tag Entry stores the lot and takes each tag out of it (Ac_Stock.cs:623-628)', async () => {
    await create(
      [plain('LT-1', { karigarName: 'KR1' }), plain('LT-2', { pcs: 2, grossWt: 5.5, netWt: 5.25 })],
      'TGN',
      { stockItCode: 'LOOSE', lotNo: 'L-77' },
    );
    const row = (sr: number, tag: string, pcs: number, gwt: number, nwt: number, kr: string) => ({
      sr,
      vt: 'TGEN',
      io: 'I',
      et: 'T',
      bn: 'TAG GEN',
      it: 'LOOSE',
      lot: 'L-77',
      pcs,
      gwt,
      nwt,
      sg: '-',
      hd: '00001',
      tag,
      tit: 'GOLD',
      kr,
    });
    expect(await rows(LOTS)).toEqual([
      row(1, 'LT-1', 1, 10, 10, 'KR1'),
      row(2, 'LT-2', 2, 5.5, 5.25, ''),
    ]);
    let view = await open('TGN');
    expect(view.lotNo).toBe('L-77');
    // A request that does not name the lot keeps it.
    await save(view, [view.lines[0]], 'TGN');
    expect(await rows(LOTS)).toEqual([row(1, 'LT-1', 1, 10, 10, 'KR1')]);
    view = await open('TGN');
    await save(view, view.lines, 'TGN', { lotNo: '' });
    expect(await rows(LOTS)).toEqual([]);
    expect((await rowOf('BAR_DETL', 'TGN'))[0]!.LOT_NO).toBe('');
    view = await open('TGN');
    await save(view, view.lines, 'TGN', { lotNo: 'L-78' });
    view = await open('TGN');
    await deleteTagOpening(runtime, {
      scope: scopeOf('TGN'),
      vchNo: 1,
      expectedVersion: view.version,
    });
    for (const table of ['LOT_DETL', 'BAR_DETL', 'BAR_DATA', 'MAIN_STOCK'])
      expect(await rowOf(table, 'TGN'), table).toEqual([]);
  });

  it('an opening book writes no lot rows, and the out row carries the karigar sums (Ac_Stock.cs:32)', async () => {
    await create([plain('NL-1')], '000', { lotNo: 'L-1' });
    expect(await rows(LOTS)).toEqual([]);
    await create(
      [plain('KS-1', { karigarTouch: 90 }), plain('KS-2', { karigarTouch: 80 })],
      'TGN',
      { stockItCode: 'LOOSE' },
    );
    // 10 x 90% + 10 x 80% = 17.000 fine on 20.000 net.
    expect(
      await rows(
        `SELECT "ISR_NO"::int i,"KR_NWT"::float nwt,"KR_FINE"::float fine FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='TGN' AND "ITM_SIGN"='-'`,
      ),
    ).toEqual([{ i: 3, nwt: 20, fine: 17 }]);
  });
});
