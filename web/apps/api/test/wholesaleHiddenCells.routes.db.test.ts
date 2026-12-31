import { PrismaClient } from '@datacare/db';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from '../src/app.js';
import { hashPassword } from '../src/modules/auth/password.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B148: Wh Sales blanks EVERY hidden issue cell its Enter walk passes, not only the labour (B248).
 *
 * Desktop authority (TR_WH_SALE of the NextDm Lite build):
 * - MSG_CLEAR gives each COL_MAST 'WH_ISU' column with `YES_NO = 'N'` width 0 (:8228-8245); the installer company
 *   (fixtures/desktop-template/COL_MAST.json, copied by seedCompany) hides Ght%, GhtWt, LTouch, HmFine, SlvrFine, Lbr%,
 *   LType, LbrRate, LbrAmt, ORate, OFine and Mrp among others.
 * - After the tag Enter moves one column on (:11356-11358) to NetAmt (col 41, :8261) and MSG_EnterCell blanks every
 *   zero-width cell it passes but cols 5, 6, 9 (:8423-8449). A hidden cell's LeaveCell does nothing (:8618), so the next
 *   shown cell's CommPassTotal sees the blank; ORate, OFine and Mrp (38-40) come after OthAmt (37), the last pass.
 * - A row with an Mrp is priced at it on this build (`SSRegSrNo <> "HM190NEKU"`, :9823): LbrAmt "", OthAmt "",
 *   ItAmt = Mrp (:9830-9845), NetAmt = Mrp (:9135). The walk then blanks Mrp, which the save writes as ITM_MRP
 *   (:13100), so the bill is the Mrp with ITM_MRP 0.
 * - A tag ghat the walk blanks: net + ghat now differs from what CommPassTotal last priced (:9336), so the fine is
 *   worked out again without it (:9343-9369); ItAmt is recomputed only when ItRate differs from col 83 (:9641), so
 *   it stays.
 *
 * Hand-derived rows (rate type G, fine × rate, :9647-9662): tag 5.5 g Touch 92, ItRate 6000 → fine 5.060,
 * ItAmt Math.Round(5.06 × 6000) = 30,360.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'wh-hidden-cells-db';
const PASSWORD = 'Wholesale-Labour!2026';
const SECRET = 'wholesale-hidden-labour-test-signing-secret-over-thirty-two-chars';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;

(enabled ? describe : describe.skip)(
  'Wh Sales hidden Lite cells after the Enter walk (B148)',
  () => {
    let owner: PrismaClient;
    let runtime: PrismaClient;
    let app: FastifyInstance;
    let cookie = '';
    const exec = (sql: string, ...params: unknown[]) => owner.$executeRawUnsafe(sql, ...params);
    const rows = async (sql: string, ...params: unknown[]) =>
      (await owner.$queryRawUnsafe(sql, ...params)) as Record<string, unknown>[];
    const wipe = async () => {
      const found: Array<{ table_name: string }> = await owner.$queryRawUnsafe(
        `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
      );
      for (const row of found)
        await owner.$executeRawUnsafe(
          `DELETE FROM "${row.table_name}" WHERE tenant_id=$1`,
          tenantId,
        );
    };
    const inject = (method: 'POST' | 'PUT' | 'GET' | 'DELETE', url: string, payload?: unknown) =>
      app.inject({ method, url, headers: { cookie }, payload: payload as any });

    const stockTag = async (
      tagNo: string,
      serial: number,
      extra: {
        mrp?: number;
        othAmt?: number;
        ghtPct?: number;
        ghtWt?: number;
        touch?: number;
        fine?: number;
      } = {},
    ) => {
      await exec(
        `INSERT INTO "BAR_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","VCH_DATE","BOOK_NAME",
         "INOUT_TYPE","TAG_NO","VCH_SRNO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_FINE","TBL_CODE","EMP_ISU",
         "LBR_TYPE","LBR_RATE","LBR_AMT","ITM_MRP","OTH_AMT","ITM_GHT_PRC","ITM_GHT_WT")
       VALUES ($1,'01','01',$2,'PR','00001',$5,$3::date,'PURCHASE','I',$4,$6,'LR916',1,5.5,5.5,$11,$12,'001','N','G',100,550,
               $7,$8,$9,$10)`,
        tenantId,
        YEAR,
        DAY,
        tagNo,
        serial,
        100312000200 + serial,
        extra.mrp ?? 0,
        extra.othAmt ?? 0,
        extra.ghtPct ?? 0,
        extra.ghtWt ?? 0,
        extra.touch ?? 0,
        extra.fine ?? 0,
      );
      await exec(
        `INSERT INTO "MAIN_STOCK"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","SR_NO","ISR_NO","VCH_DATE",
         "IT_CODE","TAG_NO","VCH_SRNO","TR_TYPE","ITM_SIGN","ITM_QTY","ITM_PCS","ITM_GWT","ITM_NWT")
       VALUES ($1,'01','01',$2,'PR','00001',$5,1,$3::date,'LR916',$4,$6,'P','+',1,1,5.5,5.5)`,
        tenantId,
        YEAR,
        DAY,
        tagNo,
        serial,
        100312000200 + serial,
      );
    };
    const sell = async (line: Record<string, unknown>) => {
      const response = await inject('POST', '/wholesale-sales', {
        coBook: 'WHS',
        vchDate: DAY,
        acCode: 'WHCUST',
        itType: 'G',
        empCode: '001',
        convPct: 99.5,
        lines: [line],
        pay: { cash: 5000 },
      });
      expect(response.statusCode, response.body).toBe(201);
      return String((response.json() as { vchNo: number }).vchNo).padStart(5, '0');
    };
    const saved = async (vchNo: string) => ({
      header: (
        await rows(
          `SELECT "SL_ITM_AMT"::float8 itm,"SL_LBR_AMT"::float8 lbr,"SL_OTH_AMT"::float8 oth,"SL_NET_AMT"::float8 net,
                "SL_FINE"::float8 fine
           FROM "RATE_CUT_DATA" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
          tenantId,
          vchNo,
        )
      )[0],
      lines: await rows(
        `SELECT "ITM_GHT_WT"::float8 ght,"ITM_FINE"::float8 fine,"ITM_RATE"::float8 rate,"ITM_AMT"::float8 amt,
              "LBR_AMT"::float8 lamt,"OTH_AMT"::float8 oth,"ITM_OTH_RATE"::float8 orate,"ITM_OTH_FINE"::float8 ofine,
              "ITM_MRP"::float8 mrp,"NET_AMT"::float8 net
         FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
        tenantId,
        vchNo,
      ),
    });
    const setShown = (names: string[], yes: 'Y' | 'N') =>
      exec(
        `UPDATE "COL_MAST" SET "YES_NO"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01' AND "BOOK_NAME"='WH_ISU'
          AND "COL_NAME" = ANY($3::text[])`,
        tenantId,
        yes,
        names,
      );

    beforeAll(async () => {
      assertIsolatedTestDatabase();
      owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
      runtime = new PrismaClient();
      await wipe();
      await seedCompany(runtime, tenantId, '01');
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01','WHCUST','Wholesale Customer','10')`,
        tenantId,
      );
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","PR_CODE","RATE_TYPE")
       VALUES ($1,'01','LR916','L RING 916','G','LR','G')`,
        tenantId,
      );
      await exec(
        `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG","USER_UPDATE","USER_DELETE","USER_PRINT","PASSWORD_RESET_REQUIRED")
       VALUES($1,'01','wholesaler',$2,'ADMIN','Y','Y','Y','N')`,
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
          loginName: 'wholesaler',
          password: PASSWORD,
        },
      });
      expect(response.statusCode, response.body).toBe(200);
      const value = response.headers['set-cookie'];
      cookie = (Array.isArray(value) ? value : [value ?? ''])
        .map((part) => part.split(';', 1)[0])
        .join('; ');
    });

    it('the template hides the cells the walk blanks (TR_WH_SALE.cs:8228-8245)', async () => {
      const answer = await inject('GET', '/wholesale-sales/entry-helps');
      expect(answer.statusCode, answer.body).toBe(200);
      expect((answer.json() as { issueHiddenColumns: string[] }).issueHiddenColumns).toEqual(
        expect.arrayContaining([
          'GHT%',
          'GHTWT',
          'LTOUCH',
          'HMFINE',
          'SLVRFINE',
          'ORATE',
          'OFINE',
          'MRP',
        ]),
      );
    });

    it('an MRP tag bills the Mrp: ItAmt = NetAmt = 25,000, no labour or other amount, ITM_MRP 0 (:9823-9845)', async () => {
      await stockTag('MRP00001', 1, { mrp: 25000, othAmt: 300 });
      const vchNo = await sell({ tagNo: 'MRP00001', touch: 92, rate: 6000 });
      expect(await saved(vchNo)).toEqual({
        // A priced row: its fine is not the party's (SL_FINE counts unpriced rows, :8344-8346).
        header: { itm: 25000, lbr: 0, oth: 0, net: 25000, fine: 0 },
        lines: [
          {
            ght: 0,
            fine: 5.06,
            rate: 6000,
            amt: 25000,
            lamt: 0,
            oth: 0,
            orate: 0,
            ofine: 0,
            mrp: 0,
            net: 25000,
          },
        ],
      });
    });

    it('a company that shows Mrp keeps it on the row, priced the same (:9823-9845 on every pass)', async () => {
      await setShown(['Mrp'], 'Y');
      try {
        await stockTag('MRP00002', 2, { mrp: 25000, othAmt: 300 });
        const vchNo = await sell({ tagNo: 'MRP00002', touch: 92, rate: 6000 });
        const view = await saved(vchNo);
        expect(view.header).toEqual({ itm: 25000, lbr: 0, oth: 0, net: 25000, fine: 0 });
        expect(view.lines).toMatchObject([{ amt: 25000, lamt: 0, oth: 0, mrp: 25000, net: 25000 }]);
      } finally {
        await setShown(['Mrp'], 'N');
      }
    });

    it('ORate and OFine hidden: the other amount stays money, ITM_OTH_RATE and ITM_OTH_FINE 0', async () => {
      // A loose row sent with ORate 6000 (an API caller; the screen has no such cell): 5 × 92 / 100 = 4.600,
      // Math.Round(4.6 × 6000) = 27,600, + other 500 = 28,100. Shown, 500 / 6000 would have become 0.083 fine.
      const vchNo = await sell({
        itCode: 'LR916',
        netWt: 5,
        touch: 92,
        rate: 6000,
        othAmt: 500,
        otherRate: 6000,
      });
      expect(await saved(vchNo)).toEqual({
        header: { itm: 27600, lbr: 0, oth: 500, net: 28100, fine: 0 },
        lines: [
          {
            ght: 0,
            fine: 4.6,
            rate: 6000,
            amt: 27600,
            lamt: 0,
            oth: 500,
            orate: 0,
            ofine: 0,
            mrp: 0,
            net: 28100,
          },
        ],
      });
    });

    it('a tag ghat the walk blanks: fine without it (5.060), ItAmt kept from the stored fine (30,966) (:9336-9369, :9641)', async () => {
      // Stored fine (5.5 + 0.11) × 92 / 100 = 5.161, ItAmt Math.Round(5.161 × 6000) = 30,966 before the walk.
      await stockTag('GHT00001', 3, { ghtPct: 2, ghtWt: 0.11, touch: 92, fine: 5.161 });
      const vchNo = await sell({ tagNo: 'GHT00001', rate: 6000 });
      expect(await saved(vchNo)).toEqual({
        header: { itm: 30966, lbr: 0, oth: 0, net: 30966, fine: 0 },
        lines: [
          {
            ght: 0,
            fine: 5.06,
            rate: 6000,
            amt: 30966,
            lamt: 0,
            oth: 0,
            orate: 0,
            ofine: 0,
            mrp: 0,
            net: 30966,
          },
        ],
      });
    });

    it('a reopened MRP row keeps ITM_AMT while its rate is unchanged (col 83 = ITM_RATE, :12506-12508)', async () => {
      await stockTag('MRP00003', 4, { mrp: 25000 });
      const vchNo = await sell({ tagNo: 'MRP00003', touch: 92, rate: 6000 });
      const read = await inject('GET', `/wholesale-sales/${vchNo}?coBook=WHS`);
      expect(read.statusCode, read.body).toBe(200);
      const voucher = read.json() as any;
      // The screen sends the row back with the stored item amount (lib/wholesaleVoucher.ts storedItemAmount).
      const line = voucher.issued?.[0] ?? voucher.lines?.[0];
      expect(line).toMatchObject({ amount: 25000, mrp: 0 });
      const put = await inject('PUT', `/wholesale-sales/${vchNo}`, {
        coBook: 'WHS',
        vchDate: DAY,
        acCode: 'WHCUST',
        itType: 'G',
        empCode: '001',
        convPct: 99.5,
        expectedVersion: voucher.version,
        lines: [{ tagNo: 'MRP00003', touch: 92, rate: 6000, mrp: 0, itemAmount: 25000 }],
        pay: { cash: 5000 },
      });
      expect(put.statusCode, put.body).toBe(200);
      expect((await saved(vchNo)).lines).toMatchObject([{ amt: 25000, mrp: 0, net: 25000 }]);
    });

    /**
     * B265: with CO_SET.SL_ROW_CHANGE 'Y' a tag picked on the last row ends in a new row (TR_WH_SALE.cs:11004-11021):
     * the picked row is never walked and saves the tag's own values (the real R25 rows with LBR_TYPE N).
     */
    const setRowChange = (value: string | null) =>
      exec(
        `UPDATE "CO_SET" SET "SL_ROW_CHANGE"=$2 WHERE tenant_id=$1 AND "CO_CODE"='01'`,
        tenantId,
        value,
      );
    const labour = (vchNo: string) =>
      rows(
        `SELECT btrim(coalesce("LBR_TYPE",'')) ltype,"LBR_RATE"::float8 lrate,"LBR_AMT"::float8 lamt
           FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
        tenantId,
        vchNo,
      );
    const salesCredit = async (vchNo: string) =>
      (
        await rows(
          `SELECT coalesce(sum("DR_AMT"),0)::float8 dr, coalesce(sum("CR_AMT"),0)::float8 cr FROM "AC_DATA"
            WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2 AND btrim("AC_CODE")='WHCUST'`,
          tenantId,
          vchNo,
        )
      )[0];

    it('B265: entry-helps says whether SL_ROW_CHANGE is Y; blank and N walk (MS_OPNCOMP.cs:749-751)', async () => {
      const read = async () =>
        ((await inject('GET', '/wholesale-sales/entry-helps')).json() as { rowChange?: boolean })
          .rowChange;
      try {
        expect(await read()).toBe(false);
        await setRowChange(null);
        expect(await read()).toBe(false);
        await setRowChange('Y');
        expect(await read()).toBe(true);
      } finally {
        await setRowChange('N');
      }
    });

    it('B265: N blanks the tag labour, Y keeps its type, rate and amount; bill, party ledger and stock follow', async () => {
      const line = (tagNo: string) => ({ tagNo, touch: 92, rate: 6000 });
      // Fine 5.5 x 92 / 100 = 5.060; ItAmt 30,360. The tag's labour: G, 100, 550.
      await stockTag('ROW00001', 11);
      const walked = await sell(line('ROW00001'));
      expect(await labour(walked)).toEqual([{ ltype: '', lrate: 0, lamt: 0 }]);
      expect((await saved(walked)).header).toMatchObject({ itm: 30360, lbr: 0, net: 30360 });
      const walkedParty = (await salesCredit(walked)) as { dr: number; cr: number };
      await setRowChange('Y');
      try {
        await stockTag('ROW00002', 12);
        const kept = await sell(line('ROW00002'));
        expect(await labour(kept)).toEqual([{ ltype: 'G', lrate: 100, lamt: 550 }]);
        expect((await saved(kept)).header).toMatchObject({ itm: 30360, lbr: 550, net: 30910 });
        const party = (await salesCredit(kept)) as { dr: number; cr: number };
        // The party owes the 550 labour more (no bill tax).
        expect(party.dr - party.cr - (walkedParty.dr - walkedParty.cr)).toBeCloseTo(550, 2);
        expect(
          await rows(
            `SELECT btrim("TAG_NO") tag,"ITM_SIGN" sign,"ITM_GWT"::float8 gwt,"ITM_NWT"::float8 nwt
               FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
            tenantId,
            kept,
          ),
        ).toEqual([{ tag: 'ROW00002', sign: '-', gwt: 5.5, nwt: 5.5 }]);
      } finally {
        await setRowChange('N');
      }
    });

    it('B265: with Y a hidden ghat and Mrp stay on the row (fine 5.161; ITM_MRP 25,000)', async () => {
      await setRowChange('Y');
      try {
        await stockTag('ROW00003', 13, { ghtPct: 2, ghtWt: 0.11, touch: 92, fine: 5.161 });
        const ghat = await sell({ tagNo: 'ROW00003', rate: 6000 });
        expect((await saved(ghat)).lines).toMatchObject([
          { ght: 0.11, fine: 5.161, amt: 30966, lamt: 550, net: 31516 },
        ]);
        await stockTag('ROW00004', 14, { mrp: 25000, othAmt: 300 });
        const mrp = await sell({ tagNo: 'ROW00004', touch: 92, rate: 6000 });
        expect((await saved(mrp)).lines).toMatchObject([
          { amt: 25000, lamt: 0, oth: 0, mrp: 25000, net: 25000 },
        ]);
      } finally {
        await setRowChange('N');
      }
    });

    it('B265: with Y a loose row is still walked', async () => {
      await setRowChange('Y');
      try {
        const vchNo = await sell({
          itCode: 'LR916',
          netWt: 5,
          touch: 92,
          rate: 6000,
          lbrType: 'G',
          lbrRate: 100,
        });
        expect(await labour(vchNo)).toEqual([{ ltype: '', lrate: 0, lamt: 0 }]);
      } finally {
        await setRowChange('N');
      }
    });

    /**
     * G357: a reopened line whose stones are edited. GrWt Enter (col 15) opens the stone grid (TR_WH_SALE.cs:11259-11285);
     * an empty ItCode Enter closes it onto OthWt (`MSG.Col = 16`, `MSG_EnterCell`, :7398-7405), so the walk blanks only
     * hidden cells from col 16 on. Style, Color and BagWt (cols 7, 8, 11) keep what DISPLAY_DATA put back
     * (:12439-12443), and the save writes them (:13067-13071); the hidden labour (cols 33-36) is walked over and blanked.
     */
    it('G357: a reopened line with edited stones keeps a hidden Style, Color and BagWt; the labour after GrWt is blanked', async () => {
      const cells = async (vchNo: string) =>
        (
          await rows(
            `SELECT btrim(coalesce("ITM_STYLE",'')) style,btrim(coalesce("ITM_COLOR",'')) color,"BAG_WT"::float8 bag,
                    btrim(coalesce("LBR_TYPE",'')) ltype,"LBR_RATE"::float8 lrate,"LBR_AMT"::float8 lamt
               FROM "RATE_CUT_ISU" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
            tenantId,
            vchNo,
          )
        )[0];
      const stoneCount = async (vchNo: string) =>
        Number(
          (
            await rows(
              `SELECT count(*)::int n FROM "SL_IDTL" WHERE tenant_id=$1 AND "CO_BOOK"='WHS' AND "VCH_NO"=$2`,
              tenantId,
              vchNo,
            )
          )[0]!.n,
        );
      const line = {
        itCode: 'LR916',
        grossWt: 5,
        touch: 92,
        rate: 6000,
        itemStyle: 'ST1',
        itemColor: 'RED',
        bagWt: 0.25,
        lbrType: 'G',
        lbrRate: 100,
      };
      // Saved while the company showed the three cells: they are stored.
      await setShown(['BagWt', 'Color', 'Lbr%', 'LType', 'LbrRate', 'LbrAmt'], 'Y');
      let vchNo = '';
      try {
        vchNo = await sell(line);
      } finally {
        await setShown(['BagWt', 'Color', 'Lbr%', 'LType', 'LbrRate', 'LbrAmt'], 'N');
      }
      expect(await cells(vchNo)).toEqual({
        style: 'ST1',
        color: 'RED',
        bag: 0.25,
        ltype: 'G',
        lrate: 100,
        lamt: 500,
      });
      // The template has no Style row (shown); hide it as well.
      await exec(
        `INSERT INTO "COL_MAST"(tenant_id,"CO_CODE","BOOK_NAME","COL_NAME","YES_NO") VALUES ($1,'01','WH_ISU','Style','N')`,
        tenantId,
      );
      try {
        const put = async (sent: Record<string, unknown>) => {
          const read = await inject('GET', `/wholesale-sales/${vchNo}?coBook=WHS`);
          expect(read.statusCode, read.body).toBe(200);
          const answer = await inject('PUT', `/wholesale-sales/${vchNo}`, {
            coBook: 'WHS',
            vchDate: DAY,
            acCode: 'WHCUST',
            itType: 'G',
            empCode: '001',
            convPct: 99.5,
            expectedVersion: (read.json() as { version: unknown }).version,
            lines: [{ ...line, oldSrNo: 1, ...sent }],
            pay: { cash: 5000 },
          });
          expect(answer.statusCode, answer.body).toBe(200);
        };
        // The screen sends the reopened line with its stored cells and the stone typed in the panel
        // (lib/wholesaleVoucher.ts `withEditedDetails`, `linePayload`).
        await put({
          details: [{ itCode: 'LR916', pcs: 1, grossWt: 0.5, conPct: 1 }],
          stonesEdited: true,
        });
        expect(await stoneCount(vchNo)).toBe(1);
        expect(await cells(vchNo)).toEqual({
          style: 'ST1',
          color: 'RED',
          bag: 0.25,
          ltype: '',
          lrate: 0,
          lamt: 0,
        });
        // A typed row walked from the tag (a new row) still loses every hidden cell (B148).
        await put({ details: [{ itCode: 'LR916', pcs: 1, grossWt: 0.5, conPct: 1 }] });
        expect(await cells(vchNo)).toEqual({
          style: '',
          color: '',
          bag: 0,
          ltype: '',
          lrate: 0,
          lamt: 0,
        });
      } finally {
        await exec(
          `DELETE FROM "COL_MAST" WHERE tenant_id=$1 AND "BOOK_NAME"='WH_ISU' AND "COL_NAME"='Style'`,
          tenantId,
        );
      }
    });

    afterAll(async () => {
      if (app) await app.close();
      if (owner) await wipe();
      if (runtime) await runtime.$disconnect();
      if (owner) await owner.$disconnect();
    });
  },
);
