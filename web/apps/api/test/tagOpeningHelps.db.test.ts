import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { tagCellHelp, tagLot, tagOpeningEntryFacts } from '../src/modules/stock/tagOpeningHelps.js';
import { voucherHelp } from '../src/modules/vouchers/voucherHelp.js';
import { tagOpeningStockItem } from '../src/modules/stock/tagOpeningLinks.js';
import { tagOpeningSetup } from '../src/modules/stock/tagOpeningPrint.js';
import {
  deleteTagOpening,
  editTagOpening,
  getTagOpening,
  tagOpening,
} from '../src/modules/stock/stockVoucherLifecycle.js';

/**
 * What the Tag Opening / Only Tag Entry screen asks while a row is entered (function ledger tag-opening.md TOP-009, 010,
 * 011, 020, 023, 026, 030, 032, 033, 046 and only-tag-entry.md OTE-008), against the desktop's queries (NextDm
 * TR_TAG_OPBL.cs).
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'tagop-helps';
const YEAR = '2024-2025';

const owner = new PrismaClient({
  datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? process.env.DATABASE_URL ?? '' } },
});
const runtime = new PrismaClient({ datasources: { db: { url: process.env.DATABASE_URL ?? '' } } });
const scope = { tenantId: TENANT, coCode: '01', lcCode: '01', coYear: YEAR, coBook: 'TGN' };

/** Inserts one row; the columns come from the object. */
const insert = (table: string, row: Record<string, unknown>) => {
  const keys = Object.keys(row);
  return withTenant(owner, TENANT, (tx) =>
    tx.$executeRawUnsafe(
      `INSERT INTO "${table}"(tenant_id,${keys.map((k) => `"${k}"`).join(',')})
       SELECT $1,${keys.map((k) => `r."${k}"`).join(',')} FROM jsonb_populate_record(NULL::"${table}",$2::jsonb) r`,
      TENANT,
      JSON.stringify(row),
    ),
  );
};
const at = { CO_CODE: '01', LC_CODE: '01' };
const voucher = (book: string, no: string) => ({
  ...at,
  CO_YEAR: YEAR,
  CO_BOOK: book,
  VCH_NO: no,
  VCH_DATE: '2024-06-01',
});
const setColumn = (name: string, yesNo: string, repeat = 'N') =>
  insert('COL_MAST', {
    CO_CODE: '01',
    BOOK_NAME: 'TAG_DETL',
    COL_NAME: name,
    COL_NEW_NAME: name,
    COL_RPT: repeat,
    YES_NO: yesNo,
  });

describe.skipIf(!RUN)('Tag Opening: what the grid asks for', () => {
  beforeEach(async () => {
    const tables = (await owner.$queryRawUnsafe(
      `SELECT table_name FROM information_schema.columns WHERE column_name='tenant_id' AND table_schema='public'`,
    )) as Array<{ table_name: string }>;
    for (const t of tables)
      await owner.$executeRawUnsafe(`DELETE FROM "${t.table_name}" WHERE tenant_id=$1`, TENANT);
    await insert('CO_SET', {
      CO_CODE: '01',
      LBR_TYPE: 'N',
      LBR_ROF: 2,
      TAX_ROF: 2,
      ITM_RATE_ROF: 2,
    });
    await insert('YEAR_MAST', {
      CO_CODE: '01',
      CO_YEAR: YEAR,
      OP_DATE: '2024-04-01',
      CL_DATE: '2025-03-31',
    });
    for (const [CO_BOOK, BOOK_SNAME, MAIN_BOOK] of [
      ['000', 'OPSTK', 'OPSTK'],
      ['TGN', 'TGEN', 'TAG GEN'],
    ])
      await insert('BOOK_DATA', {
        ...at,
        CO_BOOK,
        BOOK_NAME: BOOK_SNAME,
        BOOK_SNAME,
        MAIN_BOOK,
        BOOK_INOUT: 'I',
        CUR_USE: 'Y',
        BOOK_TBL_NAME: 'BAR_DATA',
      });
    for (const row of [
      { IT_CODE: 'GR22', IT_NAME: 'GENTS RING', PR_CODE: 'GR', TAG_TYPE: 'A', RATE_TYPE: '1' },
      { IT_CODE: 'LS22', IT_NAME: 'LOOSE 22', PR_CODE: 'LS', TAG_TYPE: '', RATE_TYPE: '1' },
    ])
      await insert('ITEM_MAST', {
        CO_CODE: '01',
        IT_TYPE: 'G',
        IT_TOUCH: 91.6,
        IT_WEST: 2,
        IT_BAG_WT: 0.35,
        ...row,
      });
  });
  afterAll(async () => {
    await owner.$disconnect();
    await runtime.$disconnect();
  });

  it('TOP-023: the item gives no touch or wastage to a hidden column (:8104-8127, :5567-5590)', async () => {
    const read = () => tagOpeningStockItem(runtime, scope, { itCode: 'GR22' });
    expect(await read()).toMatchObject({ touch: 91.6, westPct: 2 });
    await setColumn('Touch', 'N');
    expect(await read()).toMatchObject({ touch: 0, westPct: 2 });
    await setColumn('West%', 'N');
    expect(await read()).toMatchObject({ touch: 0, westPct: 0 });
  });

  it('TOP-026: the item answers the head and next serial of its number (:9696-9785)', async () => {
    const read = () => tagOpeningStockItem(runtime, scope, { itCode: 'GR22' });
    // PR_CODE GR + TAG_TYPE A + location 1.
    expect(await read()).toMatchObject({
      prCode: 'GR',
      tagType: 'A',
      rateType: '1',
      bagWt: 0.35,
      tagHead: 'GRA1',
      nextSerial: 1,
    });
    const saved = await tagOpening(runtime, {
      scope: { ...scope, coBook: '000' },
      vchDate: '2024-06-01',
      lines: [{ itCode: 'GR22', tagNo: 'GRA100001', tagNoProposed: true, grossWt: 5, netWt: 5 }],
    });
    expect(saved.tagNos).toEqual(['GRA100001']);
    // The proposed number is saved with its serial, so the next one follows it.
    expect(await read()).toMatchObject({ nextSerial: 2 });
    // A number another scheme used is passed over.
    await insert('BAR_DETL', { ...voucher('PUR', '00001'), SR_NO: 1, TAG_NO: 'GRA100002' });
    expect(await read()).toMatchObject({ nextSerial: 3 });
  });

  it('TOP-020: the setup says which columns a new row repeats (COL_RPT, :5510-5530)', async () => {
    await setColumn('LbrRate', 'Y', 'Y');
    await setColumn('LbrAmt', 'Y', 'N');
    const setup = await tagOpeningSetup(runtime, scope, true);
    expect(setup.columns.TAG_DETL).toEqual([
      { name: 'LbrRate', newName: 'LbrRate', visible: true, repeat: true },
      { name: 'LbrAmt', newName: 'LbrAmt', visible: true, repeat: false },
    ]);
  });

  it('TOP-009 / TOP-010: a blank form learns the user employee and whether lots are kept (:10164-10168, :10133)', async () => {
    expect(await tagOpeningEntryFacts(runtime, scope, 'ASHA')).toEqual({
      employee: null,
      purchaseLot: false,
    });
    await insert('CO_SET_NEW', { CO_CODE: '01', PURC_LOT: 'Y' });
    expect(await tagOpeningEntryFacts(runtime, scope, 'ASHA')).toMatchObject({ purchaseLot: true });
  });

  it('TOP-030 / TOP-046: counters of the location by name, and parties with a short name (:8748-8771, :7775-7811)', async () => {
    await insert('TABLE_MAST', { ...at, TABLE_CODE: '002', TABLE_NAME: 'WINDOW' });
    await insert('TABLE_MAST', { ...at, TABLE_CODE: '007', TABLE_NAME: 'BRIDAL' });
    await insert('TABLE_MAST', {
      CO_CODE: '01',
      LC_CODE: '02',
      TABLE_CODE: '009',
      TABLE_NAME: 'OTHER',
    });
    expect(await tagCellHelp(runtime, scope, 'counter', {})).toEqual([
      { code: '007', name: 'BRIDAL' },
      { code: '002', name: 'WINDOW' },
    ]);
    await insert('AC_MAST', { ...at, AC_CODE: 'K1', AC_NAME: 'RAMESH', AC_SHORT: 'RAM' });
    await insert('AC_MAST', { ...at, AC_CODE: 'K2', AC_NAME: 'NO SHORT', AC_SHORT: '' });
    expect(await tagCellHelp(runtime, scope, 'karigar', {})).toEqual([
      { code: 'RAM', name: 'RAMESH' },
    ]);
  });

  it("TOP-032: the designs of the item's product with what the row takes from one (:7653-7711)", async () => {
    await insert('DESIGN_DETL', {
      CO_CODE: '01',
      BOOK_NAME: 'BOOK A',
      PR_CODE: 'GR',
      SR_NO: 1,
      OLD_SRNO: 1,
      DESIGN_NO: 'D-7',
      ITM_STYLE: 'PLAIN',
      ITM_SIZE: '16',
      KR_NAME: 'RAM',
      ITM_GWT: 4.5,
      ITM_TOUCH: 92,
      ITM_WEST_PRC: 1.5,
      LBR_PRC: 0,
      LBR_RATE: 450,
      DESIGN_IMG_ID: 'IMG7',
    });
    expect(await tagCellHelp(runtime, scope, 'design', { itCode: 'GR22' })).toEqual([
      {
        code: 'D-7',
        style: 'PLAIN',
        book: 'BOOK A',
        product: '',
        size: '16',
        karigar: 'RAM',
        grossWt: '4.500',
        touch: 92,
        westPct: 1.5,
        lbrPct: 0,
        lbrRate: 450,
        designImageId: 'IMG7',
      },
    ]);
    expect(await tagCellHelp(runtime, scope, 'design', { itCode: 'LS22' })).toEqual([]);
  });

  it('TOP-033: open sales order lines, without the ones tagged or issued to design (:7813-7862)', async () => {
    await insert('SL_ORD_DATA', { ...voucher('SOR', '00003'), AC_CODE: 'C1', AC_NAME: 'ANITA' });
    for (const [OLD_SRNO, TAG_GEN, DESIGN_ISU] of [
      [1, 'N', 'N'],
      [2, 'Y', 'N'],
      [3, 'N', 'Y'],
    ])
      await insert('SL_ORD_DETL', {
        ...voucher('SOR', '00003'),
        SR_NO: OLD_SRNO,
        OLD_SRNO,
        AC_CODE: 'C1',
        IT_CODE: 'GR22',
        DESIGN_NO: 'D-7',
        ITM_SIZE: '16',
        ITM_COLOR: 'ROSE',
        TAG_GEN,
        DESIGN_ISU,
      });
    expect(await tagCellHelp(runtime, scope, 'order', {})).toEqual([
      expect.objectContaining({
        code: '00003',
        customer: 'ANITA',
        design: 'D-7',
        size: '16',
        ordSrno: 1,
        ordYrcd: YEAR,
        ordDbcd: 'SOR',
        ordAc: 'C1',
        ordLcCode: '01',
        color: 'ROSE',
      }),
    ]);
  });

  it('TOP-011 / OTE-008 / OTE-014: a lot brings its item, balance and touch, and the tags made from it take it down', async () => {
    await insert('CO_SET_NEW', { CO_CODE: '01', PURC_LOT: 'Y' });
    await insert('AC_MAST', { ...at, AC_CODE: 'K1', AC_NAME: 'RAMESH', AC_SHORT: 'RAM' });
    await insert('PR_DETL', {
      ...voucher('PUR', '00001'),
      SR_NO: 1,
      AC_CODE: 'K1',
      IT_CODE: 'LS22',
      LOT_NO: 'L7',
      ITM_TOUCH: 92,
      ITM_WEST_PRC: 1.5,
    });
    await insert('LOT_DETL', {
      ...voucher('PUR', '00001'),
      SR_NO: 1,
      LOT_NO: 'L7',
      IT_CODE: 'LS22',
      IT_SIGN: '+',
      IT_PCS: 10,
      IT_GWT: 100,
      IT_NWT: 98,
      KR_CODE: 'K1',
      TAG_NO: 'N',
      VCH_SRNO: 0,
    });
    await insert('MAIN_STOCK', {
      ...voucher('PUR', '00001'),
      SR_NO: 1,
      ISR_NO: 1,
      IT_CODE: 'LS22',
      TAG_NO: 'N',
      ITM_SIGN: '+',
      ITM_PCS: 10,
      ITM_GWT: 100,
      ITM_NWT: 98,
    });
    expect(await tagLot(runtime, scope, 'L7')).toEqual({
      lotNo: 'L7',
      itCode: 'LS22',
      itName: 'LOOSE 22',
      pcs: 10,
      grossWt: 100,
      netWt: 98,
      source: { touch: 92, westPct: 1.5, karigar: 'RAM' },
    });
    expect(await tagLot(runtime, scope, 'NOPE')).toBeNull();
    const saved = await tagOpening(runtime, {
      scope,
      vchDate: '2024-06-01',
      stockItCode: 'LS22',
      lotNo: 'L7',
      lines: [{ itCode: 'GR22', pcs: 1, grossWt: 10.5, netWt: 10 }],
    });
    expect(saved.tags).toBe(1);
    expect(await tagLot(runtime, scope, 'L7')).toMatchObject({ pcs: 9, grossWt: 89.5, netWt: 88 });
    expect(await tagCellHelp(runtime, scope, 'lot', {})).toEqual([
      {
        code: 'L7',
        name: 'LOOSE 22',
        itCode: 'LS22',
        karigar: 'K1',
        lotPcs: 10,
        lotGwt: '100.000',
        lotNwt: '98.000',
        adjPcs: 1,
        adjGwt: '10.500',
        adjNwt: '10.000',
        balPcs: 9,
        balGwt: '89.500',
        balNwt: '88.000',
      },
    ]);
  });

  it('OTE-013 / OTE-016 / TOP-083: the read says the lot and whether a tag went out; Delete puts the loose item back', async () => {
    await insert('MAIN_STOCK', {
      ...voucher('PUR', '00001'),
      SR_NO: 1,
      ISR_NO: 1,
      IT_CODE: 'LS22',
      TAG_NO: 'N',
      ITM_SIGN: '+',
      ITM_PCS: 10,
      ITM_GWT: 100,
      ITM_NWT: 98,
    });
    const saved = await tagOpening(runtime, {
      scope,
      vchDate: '2024-06-01',
      stockItCode: 'LS22',
      lotNo: 'L7',
      lines: [{ itCode: 'GR22', pcs: 2, grossWt: 10.5, netWt: 10 }],
    });
    const loose = () => tagOpeningStockItem(runtime, scope, { itCode: 'LS22' });
    expect(await loose()).toMatchObject({ pcs: 8, grossWt: 89.5, netWt: 88 });
    const read = async () =>
      (await getTagOpening(runtime, scope, saved.vchNo)) as Record<string, any>;
    const view = await read();
    expect(view).toMatchObject({ lotNo: 'L7', lotSource: null, sold: false, userDelete: false });
    const sale = {
      ...voucher('SAL', '00009'),
      SR_NO: 1,
      ISR_NO: 1,
      IT_CODE: 'GR22',
      TAG_NO: view.lines[0].tagNo,
      VCH_SRNO: view.lines[0].vchSrno,
      ITM_SIGN: '-',
      ITM_PCS: 2,
      ITM_GWT: 10.5,
      ITM_NWT: 10,
    };
    await insert('MAIN_STOCK', sale);
    expect(await read()).toMatchObject({ sold: true });
    const remove = () =>
      deleteTagOpening(runtime, { scope, vchNo: saved.vchNo, expectedVersion: view.version });
    await expect(remove()).rejects.toThrow('Tag Use in Sales Transection');
    await withTenant(owner, TENANT, (tx) =>
      tx.$executeRawUnsafe(
        `DELETE FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='SAL'`,
        TENANT,
      ),
    );
    await remove();
    expect(await loose()).toMatchObject({ pcs: 10, grossWt: 100, netWt: 98 });
    expect(await tagOpeningStockItem(runtime, scope, { itCode: 'GR22' })).toMatchObject({ pcs: 0 });
  });

  it('TOP-029: a typed number another voucher of the location has is refused, and nothing is saved', async () => {
    const save = (tagNo: string) =>
      tagOpening(runtime, {
        scope: { ...scope, coBook: '000' },
        vchDate: '2024-06-01',
        lines: [{ itCode: 'GR22', tagNo, pcs: 1, grossWt: 5, netWt: 5 }],
      });
    await save('OLD-77');
    await expect(save('OLD-77')).rejects.toThrow('Duplicate Tag No');
    const saved = (await owner.$queryRawUnsafe(
      `SELECT count(*)::int n FROM "BAR_DETL" WHERE tenant_id=$1`,
      TENANT,
    )) as Array<{ n: number }>;
    expect(saved).toEqual([{ n: 1 }]);
  });

  it('TOP-061 / TOP-081: company type B refuses a new voucher only; an edit keeps the carried mark of the header and writes N in the rows (:10565-10570, :10698-10717, :10891)', async () => {
    const top = { ...scope, coBook: '000' };
    const lines = [{ itCode: 'GR22', pcs: 1, grossWt: 5, netWt: 5 }];
    const { vchNo } = await tagOpening(runtime, { scope: top, vchDate: '2024-06-01', lines });
    const run = (text: string) =>
      withTenant(owner, TENANT, (tx) => tx.$executeRawUnsafe(text, TENANT));
    await run(`UPDATE "BAR_DATA" SET "DATA_TRFR"='Y' WHERE tenant_id=$1`);
    await run(`UPDATE "BAR_DETL" SET "DATA_TRFR"='Y' WHERE tenant_id=$1`);
    await insert('CO_MAST', { CO_CODE: '01', CO_NAME: 'TYPE B', CO_TYPE: 'B' });
    await expect(tagOpening(runtime, { scope: top, vchDate: '2024-06-01', lines })).rejects.toThrow(
      'You Cant Save This Voucher Becouse This Company Type is B......',
    );
    const view = (await getTagOpening(runtime, top, vchNo)) as Record<string, any>;
    const { tagNo, vchSrno } = view.lines[0];
    await editTagOpening(
      runtime,
      {
        scope: top,
        vchDate: '2024-06-01',
        lines: [{ ...lines[0], tagNo, vchSrno, itmSize: '16' }],
      } as Parameters<typeof editTagOpening>[1],
      vchNo,
      view.version,
    );
    const marks = await owner.$queryRawUnsafe(
      `SELECT h."DATA_TRFR" head, d."DATA_TRFR" row, d."ITM_SIZE" size FROM "BAR_DATA" h
         JOIN "BAR_DETL" d ON d.tenant_id=h.tenant_id AND d."CO_BOOK"=h."CO_BOOK" AND d."VCH_NO"=h."VCH_NO"
        WHERE h.tenant_id=$1`,
      TENANT,
    );
    expect(marks).toEqual([{ head: 'Y', row: 'N', size: '16' }]);
  });

  it('TOP-004: the F1 list of the number box has the stock item, the remark and the user (:11445-11456)', async () => {
    await insert('BAR_DATA', {
      ...voucher('TGN', '00001'),
      STK_IT_CODE: 'LS22',
      VCH_DESC: 'FROM LOOSE',
      MAIN_USER: 'ANU',
    });
    await insert('BAR_DATA', voucher('TGN', '00002'));
    await insert('BAR_DATA', voucher('000', '00003'));
    const rows = await voucherHelp(runtime, scope, 'tag-opening', 'TGN');
    const first = { vchNo: '00001', vchDate: '01/06/2024', partyName: '' };
    expect(rows).toEqual([
      { ...first, stkItCode: 'LS22', vchDesc: 'FROM LOOSE', user: 'ANU' },
      { ...first, vchNo: '00002', stkItCode: '', vchDesc: '', user: '' },
    ]);
  });
});
