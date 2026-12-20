import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B146 (B144 follow-up), through HTTP on a web-provisioned company. The expected rows are the desktop's statements,
 * derived by hand (TR_WH_SALE.cs on main; the same code in the Lite build, NextDm TR_WH_SALE.cs:16558-16812):
 *
 * Approval import, "All Approval Tag In This Voucher Import?" Yes (:16622):
 * - col 11 BagWt = Format(APR_DETL.BAG_WT, "0.000") (:16757), col 33 Lbr% = Format(LBR_PRC, "0.00") (:16836), col 50
 *   KrTouch = Format(KR_TOUCH, "0.00") (:16868), col 51 KrWst% = Format(KR_WEST_PRC, "0.00") (:16872), col 52 KrFine =
 *   Format(KR_FINE, "0.000") (:16876). Format rounds half away from zero: LBR_PRC 12.345 → 12.35, KR_TOUCH 92.345 →
 *   92.35, KR_WEST_PRC 1.235 → 1.24, KR_FINE 9.457 stays.
 * - CommPassTotal then runs on the row (:16923), MSG_TOT_FILL after the last (:16678). None of the five enters its arithmetic on a gold company
 *   (col 11 only when the metal type is S and BagWt is shown, :9187-9239), so the fine and amounts are the approval's.
 * - The save writes the cells: BAG_WT = Val(col 11) (:13095), LBR_PRC = Val(col 33) (:13111), KR_TOUCH / KR_WEST_PRC /
 *   KR_FINE = Val(cols 50-52) (:13129-13131); Wh_Sale_Stk copies the stored KR_TOUCH / KR_WEST_PRC / KR_FINE onto
 *   MAIN_STOCK SR_NO 1 and the linked line's SR_NO 7 (Ac_Stock.cs:153-160).
 * - The column setup (MSG_CLEAR, COL_MAST 'WH_ISU', NextDm :8228-8245): the installer template hides BagWt and Lbr%.
 *   The "Yes to all" import ends on tAcCode.Focus() (main :17061, NextDm :16997) without walking the rows, so
 *   MSG_EnterCell (:8423-8449), which blanks a zero-width cell the cursor lands on, never runs on them: hidden or shown,
 *   BAG_WT and LBR_PRC are saved as the approval's.
 * - DISPLAY_DATA puts the five back (:12467, :12515-12520) and an unchanged save writes them again.
 *
 * Rate Cut col 62: Rate Cut is the TR_WH_SALE form on its own book (MDI_FORM.cs:8113-8116). Col 62 is the row number
 * for a new row in Add mode and the row above's + 1 in Edit mode (CommPassAdd, NextDm :8357-8364), DISPLAY_DATA keeps
 * the stored OLD_SRNO (:12424, main :12448) and the save writes col 62 (:13079). A deleted row is blanked, not removed
 * (:10240-10258), so the rows after it keep their numbers.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wh-apr-import-cells-db';
const PASSWORD = 'Import-Cells!2026';
const SECRET = 'wholesale-approval-import-cells-signing-secret-32';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

type Row = Record<string, any>;

(enabled ? describe : describe.skip)(
  'Wh Sales approval import cells, Rate Cut col 62 (B146)',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    let cookie = '';
    const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
    const rows = async (sql: string, ...params: unknown[]): Promise<Row[]> =>
      (await owner.$queryRawUnsafe(sql, tenantId, ...params)) as Row[];
    const wipe = async () => {
      const tables: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const t of tables)
        await owner.$executeRawUnsafe(`DELETE FROM "${t.table_name}" WHERE tenant_id=$1`, tenantId);
    };
    const ok = async (
      method: 'GET' | 'POST' | 'PUT' | 'DELETE',
      url: string,
      payload?: unknown,
    ) => {
      const response = await app.inject({
        method,
        url,
        headers: { cookie },
        ...(payload ? { payload: payload as any } : {}),
      });
      expect(response.statusCode, response.body).toBeLessThan(300);
      return response.json();
    };
    const tag = async (tagNo: string, srno: number) => {
      await exec(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE",
         "BOOK_NAME","INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH",
         "ITM_FINE","TBL_CODE","EMP_ISU","APR_ISU","BAG_WT","LBR_PRC","KR_TOUCH","KR_WEST_PRC","KR_FINE")
       VALUES ($1,'01','01',$2,'PR','00001',1,$3::date,'PURCHASE','I',$4,$5,'LR916',1,10,10,91.6,9.16,'001','N','Y',
               0.9,1,80,1,8)`,
        tenantId,
        YEAR,
        DAY,
        tagNo,
        srno,
      );
      await exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO",
         "VCH_DATE","IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'PR','00001',2,1,$3::date,'LR916',$4,$5,'P','+',1,1,10,10)`,
        tenantId,
        YEAR,
        DAY,
        tagNo,
        srno,
      );
    };
    /** One approval (book TUR) of two open lines: a tag and a loose line, each with the five cells. */
    const approval = async (vchNo: string, tagNo: string, srno: number) => {
      const line = (
        sr: number,
        t: string,
        inst: number,
        gwt: number,
        fine: number,
        cells: number[],
      ) =>
        exec(
          `INSERT INTO "APR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","OLD_SRNO",
           "VCH_DATE","AC_CODE","IT_CODE","IT_TYPE","TBL_CODE","ITM_PCS","ITM_TOUCH","OTH_AMT","TAG_NO","VCH_SRNO",
           "ITM_GWT","ITM_OTH_WT","ITM_NWT","ITM_GHT_WT","ITM_FINE","ISU_REC","KR_NET_WT",
           "BAG_WT","LBR_PRC","KR_TOUCH","KR_WEST_PRC","KR_FINE")
         VALUES ($1,'01','01',$2,'TUR',$3,$4,$4,$5::date,'WHCUST','LR916','G','001',1,91.6,0,$6,$7,
                 $8,0,$8,0,$9,'N',$8,$10,$11,$12,$13,$14)`,
          tenantId,
          YEAR,
          vchNo,
          sr,
          DAY,
          t,
          inst,
          gwt,
          fine,
          ...cells,
        );
      // BAG_WT, LBR_PRC, KR_TOUCH, KR_WEST_PRC, KR_FINE.
      await line(1, tagNo, srno, 10, 9.16, [0.125, 12.345, 92.345, 1.235, 9.457]);
      await line(2, 'N', 0, 5, 4.58, [0.05, 8, 91.6, 0.5, 4.605]);
    };
    /** The lines as the screen sends them after "Yes" (lib/wholesaleLinks.ts lineFromApprovalImport + linePayload). */
    const fromImport = (l: Row) => ({
      ...(l.TAG_NO ? { tagNo: l.TAG_NO, vchSrno: l.VCH_SRNO } : {}),
      itCode: l.IT_CODE,
      tblCode: l.TBL_CODE,
      pcs: l.ITM_PCS,
      grossWt: l.ITM_GWT,
      othWt: l.ITM_OTH_WT,
      netWt: l.ITM_NWT,
      ghtWt: l.ITM_GHT_WT,
      krNetWt: l.KR_NET_WT,
      touch: l.ITM_TOUCH,
      westPct: l.ITM_WEST_PRC,
      fine: l.ITM_FINE,
      rate: 0,
      lbrRate: 0,
      lbrAmt: 0,
      othAmt: l.OTH_AMT,
      mrp: 0,
      details: l.details,
      detailsCopied: true,
      oldSrNo: l.oldSrNo,
      // A blank (null) cell is not sent.
      ...(l.BAG_WT != null ? { bagWt: l.BAG_WT } : {}),
      ...(l.LBR_PRC != null ? { lbrPrc: l.LBR_PRC } : {}),
      krTouch: l.KR_TOUCH,
      krWestPct: l.KR_WEST_PRC,
      krFine: l.KR_FINE,
      isuRef: { yrcd: l.isuYear, dbcd: l.isuBook, no: l.isuNo, srno: l.isuSrNo },
    });
    /** A reopened line as the screen sends it back (lineFromSaved + linePayload). */
    const resend = (line: Row) => {
      const { srNo: _sr, itemName: _name, details, oldSrNo, ...rest } = line;
      return { ...rest, details, detailsCopied: true, ...(oldSrNo ? { oldSrNo } : {}) };
    };
    const bill = (coBook: string, totalFine: number) => ({
      coBook,
      vchDate: DAY,
      acCode: 'WHCUST',
      itType: 'G',
      fineRate: 6500,
      settleCrFine: totalFine,
      pay: { cash: Math.round(totalFine * 6500 * 100) / 100 },
    });
    const cells = (vchNo: string) =>
      rows(
        `SELECT "SR_NO"::int sr,"OLD_SRNO"::int old,"BAG_WT"::float8 bag,"LBR_PRC"::float8 lbr,
              "KR_TOUCH"::float8 kt,"KR_WEST_PRC"::float8 kw,"KR_FINE"::float8 kf,"ITM_FINE"::float8 fine
         FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
        vchNo,
      );
    const stock = (vchNo: string) =>
      rows(
        `SELECT "SR_NO"::int sr,"TAG_NO" tag,"KR_TOUCH"::float8 kt,"KR_WEST"::float8 kw,"KR_FINE"::float8 kf
         FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "SR_NO","TAG_NO"`,
        vchNo,
      );
    const showCells = (yesNo: 'Y' | 'N') =>
      exec(
        `UPDATE "COL_MAST" SET "YES_NO"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='WH_ISU'
          AND "COL_NAME" IN ('BagWt','Lbr%')`,
        tenantId,
        yesNo,
      );

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      await seedCompany(runtime, tenantId, '01');
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR")
       VALUES ($1,'01','01','WHCUST','Wholesale Customer','10')`,
        tenantId,
      );
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE")
       VALUES ($1,'01','LR916','L RING 916','G','LR','G')`,
        tenantId,
      );
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','importer',$2,'ADMIN','Y','Y','Y','N')`,
        tenantId,
        await hashPassword(PASSWORD),
      );
      app = await buildApp({ prisma: runtime, secret: SECRET, secureCookies: false });
      const response = await app.inject({
        method: 'POST',
        url: '/auth/login',
        headers: { 'x-tenant-id': tenantId },
        payload: {
          coCode: '01',
          lcCode: '01',
          coYear: YEAR,
          loginName: 'importer',
          password: PASSWORD,
        },
      });
      expect(response.statusCode, response.body).toBe(200);
      const value = response.headers['set-cookie'];
      cookie = (Array.isArray(value) ? value : [value ?? ''])
        .map((part) => part.split(';', 1)[0])
        .join('; ');
    });
    afterAll(async () => {
      if (app) await app.close();
      if (owner) await wipe();
      if (runtime) await runtime.$disconnect();
      if (owner) await owner.$disconnect();
    });

    it('the template company hides BagWt and Lbr%: the import still copies them with KrTouch, KrWst% and KrFine', async () => {
      // The provisioned column setup is the installer's (seedDesktopColumnSetup): BagWt and Lbr% hidden on WH_ISU.
      expect(
        (
          await rows(
            `SELECT DISTINCT "COL_NAME" c,"YES_NO" y FROM "COL_MAST" WHERE tenant_id=$1 AND "BOOK_NAME"='WH_ISU'
              AND "COL_NAME" IN ('BagWt','Lbr%') ORDER BY 1`,
          )
        ).map((r) => [r.c, r.y]),
      ).toEqual([
        ['BagWt', 'N'],
        ['Lbr%', 'N'],
      ]);
      await tag('APRH0001', 6001);
      await approval('00011', 'APRH0001', 6001);
      const imported = await ok(
        'GET',
        `/wholesale-sales/approval-import?aprYear=${YEAR}&aprBook=TUR&aprNo=11`,
      );
      expect(
        imported.lines.map((l: Row) => [l.BAG_WT, l.LBR_PRC, l.KR_TOUCH, l.KR_WEST_PRC, l.KR_FINE]),
      ).toEqual([
        [0.125, 12.35, 92.35, 1.24, 9.457],
        [0.05, 8, 91.6, 0.5, 4.605],
      ]);
      const saved = await ok('POST', '/wholesale-sales', {
        ...bill('WHS', 13.74),
        lines: imported.lines.map(fromImport),
      });
      const vchNo = String(saved.vchNo).padStart(5, '0');
      expect(await cells(vchNo)).toEqual([
        { sr: 1, old: 1, bag: 0.125, lbr: 12.35, kt: 92.35, kw: 1.24, kf: 9.457, fine: 9.16 },
        { sr: 2, old: 2, bag: 0.05, lbr: 8, kt: 91.6, kw: 0.5, kf: 4.605, fine: 4.58 },
      ]);
      // Wh_Sale_Stk: SR_NO 1 for every line and SR_NO 7 for each linked line copy the stored KR_* cells.
      expect(await stock(vchNo)).toEqual([
        { sr: 1, tag: 'APRH0001', kt: 92.35, kw: 1.24, kf: 9.457 },
        { sr: 1, tag: 'N', kt: 91.6, kw: 0.5, kf: 4.605 },
        { sr: 7, tag: 'APRH0001', kt: 92.35, kw: 1.24, kf: 9.457 },
        { sr: 7, tag: 'N', kt: 91.6, kw: 0.5, kf: 4.605 },
      ]);
    });

    it('a company that shows BagWt and Lbr% keeps them; reopen, unchanged edit and delete', async () => {
      await showCells('Y');
      try {
        await tag('APRS0001', 6101);
        await approval('00012', 'APRS0001', 6101);
        const imported = await ok(
          'GET',
          `/wholesale-sales/approval-import?aprYear=${YEAR}&aprBook=TUR&aprNo=12`,
        );
        expect(
          imported.lines.map((l: Row) => [
            l.BAG_WT,
            l.LBR_PRC,
            l.KR_TOUCH,
            l.KR_WEST_PRC,
            l.KR_FINE,
          ]),
        ).toEqual([
          [0.125, 12.35, 92.35, 1.24, 9.457],
          [0.05, 8, 91.6, 0.5, 4.605],
        ]);
        const saved = await ok('POST', '/wholesale-sales', {
          ...bill('WHS', 13.74),
          lines: imported.lines.map(fromImport),
        });
        const vchNo = String(saved.vchNo).padStart(5, '0');
        const expected = [
          { sr: 1, old: 1, bag: 0.125, lbr: 12.35, kt: 92.35, kw: 1.24, kf: 9.457, fine: 9.16 },
          { sr: 2, old: 2, bag: 0.05, lbr: 8, kt: 91.6, kw: 0.5, kf: 4.605, fine: 4.58 },
        ];
        expect(await cells(vchNo)).toEqual(expected);
        const created = await stock(vchNo);

        // DISPLAY_DATA puts the five back (:12467, :12515-12520).
        const view = await ok('GET', `/wholesale-sales/${Number(vchNo)}?coBook=WHS`);
        expect(
          view.lines.map((l: Row) => [l.bagWt, l.lbrPrc, l.krTouch, l.krWestPct, l.krFine]),
        ).toEqual([
          [0.125, 12.35, 92.35, 1.24, 9.457],
          [0.05, 8, 91.6, 0.5, 4.605],
        ]);
        // An unchanged save writes the same cells and stock rows.
        await ok('PUT', `/wholesale-sales/${Number(vchNo)}`, {
          ...bill('WHS', 13.74),
          lines: view.lines.map(resend),
          expectedVersion: view.version,
        });
        expect(await cells(vchNo)).toEqual(expected);
        expect(await stock(vchNo)).toEqual(created);

        const last = await ok('GET', `/wholesale-sales/${Number(vchNo)}?coBook=WHS`);
        await ok('DELETE', `/wholesale-sales/${Number(vchNo)}?expectedVersion=${last.version}`, {
          book: 'WHS',
        });
        expect([await cells(vchNo), await stock(vchNo)]).toEqual([[], []]);
      } finally {
        await showCells('N');
      }
    });

    it('Rate Cut keeps col 62: reopen returns it, a removed row leaves the others their number, a new row in Edit mode is the row above + 1', async () => {
      const loose = { itCode: 'LR916', pcs: 1, grossWt: 10, touch: 91.6 };
      const rateCut = (lines: unknown[]) => ({
        ...bill('RTC', 9.16 * lines.length),
        lines,
      });
      const old = (vchNo: string) =>
        rows(
          `SELECT "SR_NO"::int sr,"OLD_SRNO"::int old FROM "RATE_CUT_ISU"
          WHERE tenant_id=$1 AND "CO_BOOK"='RTC' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          vchNo,
        );
      // Add mode: col 62 is the row number (CommPassAdd, NextDm :8357-8359).
      const saved = await ok('POST', '/rate-cut', rateCut([loose, loose, loose]));
      const vchNo = String(saved.vchNo).padStart(5, '0');
      expect((await old(vchNo)).map((r) => r.old)).toEqual([1, 2, 3]);

      // DISPLAY_DATA keeps the stored OLD_SRNO (:12424); the screen sends it back.
      const view = await ok('GET', `/rate-cut/${Number(vchNo)}?coBook=RTC`);
      expect(view.lines.map((l: Row) => l.oldSrNo)).toEqual([1, 2, 3]);
      // Row 2 deleted (blanked on the desktop, :10240-10258): rows 1 and 3 keep 1 and 3.
      const kept = [view.lines[0], view.lines[2]]
        .map(resend)
        .map(({ details: _d, detailsCopied: _c, ...l }) => l);
      await ok('PUT', `/rate-cut/${Number(vchNo)}`, {
        ...rateCut(kept),
        expectedVersion: view.version,
      });
      expect((await old(vchNo)).map((r) => r.old)).toEqual([1, 3]);

      // Edit mode: a new row takes the row above's col 62 + 1 (NextDm :8363), i.e. 4.
      const again = await ok('GET', `/rate-cut/${Number(vchNo)}?coBook=RTC`);
      expect(again.lines.map((l: Row) => l.oldSrNo)).toEqual([1, 3]);
      const resent = again.lines
        .map(resend)
        .map(({ details: _d, detailsCopied: _c, ...l }: Row) => l);
      await ok('PUT', `/rate-cut/${Number(vchNo)}`, {
        ...rateCut([...resent, loose]),
        expectedVersion: again.version,
      });
      expect(await old(vchNo)).toEqual([
        { sr: 1, old: 1 },
        { sr: 2, old: 3 },
        { sr: 3, old: 4 },
      ]);
    });
  },
);
