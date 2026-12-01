import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { postReceipt } from '../src/modules/finance/cashBank.js';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { countsOf, diffTenant, snapshotTenant } from './support/tenantSnapshot.js';
import {
  CLEARING,
  DAY,
  YEAR,
  changedColumns,
  dmy,
  installerSlots,
  openCashBankFixture,
  outsideScope,
  valueDiff,
  type CashBankFixture,
} from './support/cashBankFixture.js';

/**
 * WP-V1F over HTTP, on a company created by web provisioning (seedCompany) with NO hand-made BOOK_DETL rows.
 *
 *   B117  the BANK REC and BANK PAY books the web provisions carry slot 3, the bank charges account: Bank_Ledr posts the
 *         charges counter leg (06 / 12) to the book's BOOK_DETL SR_NO 3 (Ac_Ledr.cs:597, :609) and Bank_Rojmel the day-book
 *         row of it (Ac_Rojmel.cs:205, :217). The desktop installer ships 00048 BANK CHARGES A/C in that slot of every
 *         BANK REC and BANK PAY book (BOOK_IDTL SR_NO 3; test/fixtures/desktop-template/BOOK_IDTL.json), which is the
 *         oracle for the account the seed names. Without the slot the writer refuses a voucher with Charges, as the
 *         web must (the desktop would post only the bank leg and leave the voucher unbalanced).
 *   U117  the bank layout always carries Chq No, Clearing Dt and Charges (TR_CASH.cs:1754-1772); there is no separate
 *         cheque mode on a desktop BANK book, so a saved BANK REC / BANK PAY voucher reopens as the bank layout whatever
 *         its cheque number.
 *
 * Every save is judged by the WHOLE tenant: a snapshot of every table before and after (support/tenantSnapshot.ts), so a
 * write to a table nobody listed shows. The expected tables are the desktop's: the voucher form writes CASH_DATA, and
 * Bank_Ledr / Bank_Rojmel write AC_DATA and ROJ_MEL_DATA (Ac_Ledr.cs:585-610, Ac_Rojmel.cs:197-217; TR_CASH.cs:3075-3091);
 * a delete removes them and inserts DELETE_DATA (desktop-form-reference.json TR_CASH tablesWrittenCatalog); the web
 * adds TEMP_BOOK_DATA (the book's voucher marker) and one audit_log row, the request's own trail.
 *
 * Same-numbered Bank Received vouchers (00001 of BKR) are planted, by the product's own writer, in another company,
 * another location, another year of the same company and another tenant. The vouchers under test must take number 1
 * (a number counted across scopes would give 2) and leave every one of them as it was.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'cash-bank-bank-books';
const OTHER_TENANT = 'cash-bank-bank-bk-2';
const OTHER_YEAR = '2025-2026';
const OTHER_DAY = '2025-06-15';

(enabled ? describe : describe.skip)(
  'WP-V1F bank books, bank layout and write sets over HTTP',
  () => {
    let f: CashBankFixture;
    let otherTenantAtStart: Awaited<ReturnType<typeof snapshotTenant>>;
    const plant = (
      scope: { tenantId: string; coCode: string; lcCode: string; coYear: string },
      vchDate: string,
    ) =>
      postReceipt(f.runtime, {
        scope: { ...scope, coBook: 'BKR' },
        partyAc: 'CUST01',
        amount: 777,
        mode: 'bank',
        vchDate,
        bankCharges: 9,
        chqNo: '555555',
        clrDate: vchDate,
        chqPrintName: 'SENTINEL',
        bankName: 'SENTINEL BANK',
        mainUser: 'sentinel',
      });
    /** What the planted vouchers hold: one CASH_DATA row and its four ledger legs in each scope. */
    const sentinels = () =>
      f.query<Array<{ scope: string; cash: number; legs: number }>>(
        `SELECT t.scope, (SELECT count(*) FROM "CASH_DATA" c WHERE c.tenant_id=$1 AND c."VCH_NO"='00001' AND c."CO_BOOK"='BKR'
                            AND c."CO_CODE"=t.co AND c."LC_CODE"=t.lc AND c."CO_YEAR"=t.yr AND c."CHQ_NO"='555555')::int cash,
                         (SELECT count(*) FROM "AC_DATA" a WHERE a.tenant_id=$1 AND a."VCH_NO"='00001' AND a."CO_BOOK"='BKR'
                            AND a."CO_CODE"=t.co AND a."LC_CODE"=t.lc AND a."CO_YEAR"=t.yr)::int legs
           FROM (VALUES ('company 02','02','01',$2::text),('location 02','01','02',$2::text),('year ${OTHER_YEAR}','01','01',$3::text))
                AS t(scope,co,lc,yr) ORDER BY 1`,
        tenantId,
        YEAR,
        OTHER_YEAR,
      );
    /** A save through the route, judged by the whole tenant: the response and what changed in any table. */
    const judged = async (
      method: 'POST' | 'PUT' | 'DELETE',
      url: string,
      payload: unknown,
      as?: string,
    ) => {
      const before = await snapshotTenant(f.owner, tenantId);
      const response = await f.request(method, url, payload, as);
      const diff = diffTenant(before, await snapshotTenant(f.owner, tenantId));
      expect(
        outsideScope(diff),
        'a save of company 01 / location 01 touches no other scope',
      ).toEqual([]);
      return { response, diff, changed: valueDiff(diff) };
    };
    const traceOf = (rows: Array<Record<string, unknown>> | undefined) =>
      (rows ?? []).map((r) => [r.login_name, r.co_code, r.action, r.path, r.status]);

    beforeAll(async () => {
      f = await openCashBankFixture(tenantId);
      // Another company of the tenant, with its own customer; the year the vouchers are dated in.
      await seedCompany(f.runtime, tenantId, '02');
      await f.exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE")
         SELECT $1::text,'02',$2::text,'2026-04-01'::timestamp,'2027-03-31'::timestamp
          WHERE NOT EXISTS (SELECT 1 FROM "YEAR_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='02' AND "CO_YEAR"=$2::text)`,
        tenantId,
        YEAR,
      );
      await f.exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'02','01','CUST01','Company Two Customer','10')`,
        tenantId,
      );
      // Another location of company 01, and another year of company 01.
      await seedCompany(f.runtime, tenantId, '01', { lcCode: '02' });
      await f.exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE")
         SELECT $1::text,'01',$2::text,'2025-04-01'::timestamp,'2026-03-31'::timestamp
          WHERE NOT EXISTS (SELECT 1 FROM "YEAR_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "CO_YEAR"=$2::text)`,
        tenantId,
        OTHER_YEAR,
      );
      await plant({ tenantId, coCode: '02', lcCode: '01', coYear: YEAR }, DAY);
      await plant({ tenantId, coCode: '01', lcCode: '02', coYear: YEAR }, DAY);
      await plant({ tenantId, coCode: '01', lcCode: '01', coYear: OTHER_YEAR }, OTHER_DAY);
      // Another tenant: the same company code, year and voucher number.
      await f.wipe(OTHER_TENANT);
      await seedCompany(f.runtime, OTHER_TENANT, '01');
      await f.exec(
        `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE")
         SELECT $1::text,'01',$2::text,'2026-04-01'::timestamp,'2027-03-31'::timestamp
          WHERE NOT EXISTS (SELECT 1 FROM "YEAR_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "CO_YEAR"=$2::text)`,
        OTHER_TENANT,
        YEAR,
      );
      await f.exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GR") VALUES ($1,'01','01','CUST01','Other Tenant Customer','10')`,
        OTHER_TENANT,
      );
      await plant({ tenantId: OTHER_TENANT, coCode: '01', lcCode: '01', coYear: YEAR }, DAY);
      otherTenantAtStart = await snapshotTenant(f.owner, OTHER_TENANT);
      expect(await sentinels()).toEqual([
        { scope: 'company 02', cash: 1, legs: 4 },
        { scope: 'location 02', cash: 1, legs: 4 },
        { scope: `year ${OTHER_YEAR}`, cash: 1, legs: 4 },
      ]);
    }, 180_000);
    afterAll(async () => {
      if (f) {
        await f.wipe(OTHER_TENANT);
        await f.close();
      }
    });

    // The bank layout of one grid row: the Chq No, Clearing Dt and Charges cells and the two boxes (TR_CASH.cs:1754-1772).
    const bankRow = {
      partyAc: 'CUST01',
      amount: 1000,
      bankCharges: 18,
      chqNo: '123456',
      clrDate: CLEARING,
      chqPrintName: 'FIRST CUSTOMER LTD',
      bankName: 'HDFC',
    };

    it('B117: the provisioned BANK REC and BANK PAY books carry the desktop template slot 3, the bank charges account', async () => {
      const accounts = await f.query<Array<{ code: string; name: string; gr: string }>>(
        `SELECT btrim("AC_CODE") code,"AC_NAME" name,"AC_GR" gr FROM "AC_MAST"
          WHERE tenant_id=$1 AND "CO_CODE"='01' AND btrim("AC_CODE")='BANKCHRG'`,
        tenantId,
      );
      // 00048 BANK CHARGES A/C sits in the installer's group 45 with the kasar write-offs (AC_MAST.json).
      expect(accounts).toEqual([{ code: 'BANKCHRG', name: 'BANK CHARGES A/C', gr: '45' }]);
      for (const [book, family] of [
        ['BKR', 'BANK REC'],
        ['BKP', 'BANK PAY'],
      ] as const) {
        const wanted = installerSlots(family);
        expect(
          wanted.map(([sr]) => sr),
          `${family} template slots`,
        ).toEqual([1, 2, 3]);
        const got = await f.slots(book);
        expect(got.map((r) => r.sr)).toEqual([1, 2, 3]);
        // The template's slot 3 is BANK CHARGES A/C, and the web's slot 3 is the account of that name.
        expect(got[2], `${book} slot 3`).toEqual({ sr: 3, ac: 'BANKCHRG', name: wanted[2]![2] });
        expect(got[0]!.name, `${book} slot 1`).toBe(wanted[0]![2]);
      }
    });

    it('B117 create: a Bank Received with Charges writes CASH_DATA, the ledger legs 01/02/05/06 and the day book, and nothing else', async () => {
      const { response, diff } = await judged('POST', '/receipts', {
        coBook: 'BKR',
        vchDate: DAY,
        mode: 'bank',
        ...bankRow,
      });
      expect(response.statusCode, response.body).toBe(201);
      // Number 1: the planted 00001 of the other company, location, year and tenant do not count here.
      expect(response.json()).toMatchObject({ vchNo: 1 });
      expect(diff.removed, 'a new voucher removes nothing').toEqual({});
      expect(countsOf(diff.added)).toEqual({
        AC_DATA: 4,
        CASH_DATA: 1,
        ROJ_MEL_DATA: 3,
        TEMP_BOOK_DATA: 1,
        audit_log: 1,
      });
      // The hidden voucher number is the highest TEMP_BOOK_DATA number of the company, location and book plus one, whatever
      // the year (TR_CASH.cs:2686, :2980): the voucher planted in the other year of this book already holds 00001.
      expect(
        diff.added.TEMP_BOOK_DATA!.map(({ BOOK_NAME, CO_BOOK, VCH_NO }) => [
          BOOK_NAME,
          CO_BOOK,
          VCH_NO,
        ]),
      ).toEqual([['Bank Received', 'BKR', '00002']]);
      expect(traceOf(diff.added.audit_log)).toEqual([['cashier', '01', 'POST', '/receipts', 201]]);
      // 01 party Cr / 02 bank Dr the amount; 05 bank Cr the charges / 06 the charges account Dr (:587-597).
      expect(await f.ledger('BKR', '00001')).toEqual([
        ['101', 'CUST01', 'BANK', 0, 1000, '123456'],
        ['102', 'BANK', 'CUST01', 1000, 0, '123456'],
        ['105', 'BANK', 'CUST01', 0, 18, '123456'],
        ['106', 'BANKCHRG', 'BANK', 18, 0, '123456'],
      ]);
      // The day book (Ac_Rojmel.cs:197-205): bank Dr net of the charges, the charges account Dr the charges.
      expect(await f.dayBook('BKR', '00001')).toEqual([
        ['011', 'CUST01', 'BANK', 0, 1000],
        ['021', 'BANK', 'CUST01', 982, 0],
        ['051', 'BANKCHRG', 'CUST01', 18, 0],
      ]);
      expect(await f.cashRow('BKR', '00001')).toEqual([
        {
          sr: 1,
          ac: 'CUST01',
          rec: 1000,
          charges: 18,
          chq: '123456',
          clr: CLEARING,
          payee: 'FIRST CUSTOMER LTD',
          bank: 'HDFC',
          vd: DAY,
        },
      ]);
    });

    it('B117 create: a Bank Payment with Charges posts legs 11 and 12 (Ac_Ledr.cs:607-609, Ac_Rojmel.cs:215-217)', async () => {
      const { response, diff } = await judged('POST', '/payments', {
        coBook: 'BKP',
        vchDate: DAY,
        mode: 'bank',
        ...bankRow,
      });
      expect(response.statusCode, response.body).toBe(201);
      expect(response.json()).toMatchObject({ vchNo: 1 });
      expect(diff.removed).toEqual({});
      expect(countsOf(diff.added)).toEqual({
        AC_DATA: 4,
        CASH_DATA: 1,
        ROJ_MEL_DATA: 4,
        TEMP_BOOK_DATA: 1,
        audit_log: 1,
      });
      expect(await f.ledger('BKP', '00001')).toEqual([
        ['107', 'CUST01', 'BANK', 1000, 0, '123456'],
        ['108', 'BANK', 'CUST01', 0, 1000, '123456'],
        ['111', 'BANK', 'CUST01', 0, 18, '123456'],
        ['112', 'BANKCHRG', 'BANK', 18, 0, '123456'],
      ]);
      expect(await f.dayBook('BKP', '00001')).toEqual([
        ['071', 'CUST01', 'BANK', 1000, 0],
        ['081', 'BANK', 'CUST01', 0, 1000],
        ['111', 'BANK', 'CUST01', 0, 18],
        ['121', 'BANKCHRG', 'CUST01', 18, 0],
      ]);
    });

    it('B117 create: a multi-line Bank Received with Charges on a row saves (the Mac QA 1 Dec refusal)', async () => {
      const { response, diff } = await judged('POST', '/receipts/multi', {
        coBook: 'BKR',
        vchDate: DAY,
        mode: 'bank',
        lines: [
          { ...bankRow, bankCharges: 15, kasar: 5, amount: 3000 },
          { partyAc: 'CUST02', amount: 1200 },
        ],
      });
      expect(response.statusCode, response.body).toBe(201);
      expect(response.json()).toMatchObject({ vchNo: 2, total: 4200 });
      expect(diff.removed).toEqual({});
      // Two rows, and the legs of each: 01/02 + kasar 03/04 + charges 05/06 on the first, 01/02 on the second.
      expect(countsOf(diff.added)).toMatchObject({ CASH_DATA: 2, AC_DATA: 8, audit_log: 1 });
      expect(
        (await f.ledger('BKR', '00002')).map(([k, ac, ld, dr, cr]) => [k, ac, ld, dr, cr]),
      ).toEqual([
        ['101', 'CUST01', 'BANK', 0, 3000],
        ['102', 'BANK', 'CUST01', 3000, 0],
        ['103', 'CUST01', 'KASAR', 0, 5],
        ['104', 'KASAR', 'CUST01', 5, 0],
        ['105', 'BANK', 'CUST01', 0, 15],
        ['106', 'BANKCHRG', 'BANK', 15, 0],
        ['201', 'CUST02', 'BANK', 0, 1200],
        ['202', 'BANK', 'CUST02', 1200, 0],
      ]);
    });

    it('B117 broken variant: a book without slot 3 refuses the charges and writes nothing but its trail', async () => {
      await f.exec(
        `DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"='BKR' AND "SR_NO"=3`,
        tenantId,
      );
      try {
        const { response, diff } = await judged('POST', '/receipts', {
          coBook: 'BKR',
          vchDate: DAY,
          mode: 'bank',
          ...bankRow,
        });
        expect(response.statusCode, response.body).toBe(400);
        expect(response.json().message).toBe(
          'bank-charges account is not configured: book BKR slot 3 is missing',
        );
        // Not even a consumed number: the request's own trail is the only row.
        expect(diff.removed).toEqual({});
        expect(countsOf(diff.added)).toEqual({ audit_log: 1 });
        expect(traceOf(diff.added.audit_log)).toEqual([
          ['cashier', '01', 'POST', '/receipts', 400],
        ]);
        // Without Charges the same book still saves: only the charges leg needs slot 3.
        const plain = await f.request('POST', '/receipts', {
          coBook: 'BKR',
          vchDate: DAY,
          mode: 'bank',
          partyAc: 'CUST02',
          amount: 10,
        });
        expect(plain.statusCode, plain.body).toBe(201);
        expect(plain.json()).toMatchObject({ vchNo: 3 });
        expect((await f.request('DELETE', '/receipts/00003', { coBook: 'BKR' })).statusCode).toBe(
          200,
        );
      } finally {
        await f.exec(
          `INSERT INTO "BOOK_DETL"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","SR_NO","BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","AC_CODE","AC_NAME","DATA_TYPE")
           VALUES ($1,'01','01','BKR',3,'Bank Received','BKR','BANK REC','I','BANKCHRG','BANK CHARGES A/C','A')`,
          tenantId,
        );
      }
    });

    it('B117: provisioning a company again gives a BANK book the slot 3 it lacks and changes nothing else', async () => {
      // A company provisioned before the slot existed: no slot 3 and no BANKCHRG account; the operator re-pointed slot 1.
      await f.exec(
        `DELETE FROM "BOOK_DETL" WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK" IN ('BKR','BKP') AND "SR_NO"=3`,
        tenantId,
      );
      await f.exec(
        `DELETE FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"='01' AND btrim("AC_CODE")='BANKCHRG'`,
        tenantId,
      );
      await f.exec(
        `UPDATE "BOOK_DETL" SET "AC_CODE"='CUST02' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"='BKR' AND "SR_NO"=1`,
        tenantId,
      );
      try {
        const before = await snapshotTenant(f.owner, tenantId);
        await seedCompany(f.runtime, tenantId, '01');
        const diff = diffTenant(before, await snapshotTenant(f.owner, tenantId));
        expect(diff.removed, 'nothing the company already had is removed or changed').toEqual({});
        // The account once, and the slot of BKR and BKP at the location that lacked it; location 02 kept its own.
        expect(countsOf(diff.added)).toEqual({ AC_MAST: 1, BOOK_DETL: 2 });
        expect(diff.added.AC_MAST![0]).toMatchObject({
          AC_CODE: 'BANKCHRG',
          AC_NAME: 'BANK CHARGES A/C',
        });
        expect(
          diff.added.BOOK_DETL!.map((r) => [r.LC_CODE, r.CO_BOOK, r.SR_NO, r.AC_CODE]).sort(),
        ).toEqual([
          ['01', 'BKP', 3, 'BANKCHRG'],
          ['01', 'BKR', 3, 'BANKCHRG'],
        ]);
        expect((await f.slots('BKR')).map((r) => r.ac)).toEqual(['CUST02', 'KASAR', 'BANKCHRG']);
        // A second run is a no-op.
        const again = await snapshotTenant(f.owner, tenantId);
        await seedCompany(f.runtime, tenantId, '01');
        expect(diffTenant(again, await snapshotTenant(f.owner, tenantId))).toEqual({
          added: {},
          removed: {},
        });
      } finally {
        await f.exec(
          `UPDATE "BOOK_DETL" SET "AC_CODE"='BANK' WHERE tenant_id=$1 AND "CO_CODE"='01' AND "LC_CODE"='01' AND "CO_BOOK"='BKR' AND "SR_NO"=1`,
          tenantId,
        );
      }
    });

    it('U117 reopen: a bank voucher reopens with its bank cells and in the bank layout, never as a cheque mode', async () => {
      const read = await f.request('GET', '/receipts/00001?coBook=BKR');
      expect(read.statusCode, read.body).toBe(200);
      const body = read.json();
      // CHQ_NO 123456 made the web's reader say 'cheque' for a BANK REC voucher; the desktop has no such mode (TR_CASH.cs:1754-1772).
      expect(body.mode).toBe('bank');
      expect(body.bankAc).toBe('BANK');
      expect(body.lines).toEqual([
        {
          partyAc: 'CUST01',
          partyName: '',
          amount: 1000,
          kasar: 0,
          itDesc: '',
          bankCharges: 18,
          clrDate: CLEARING,
          chqNo: '123456',
          chqPrintName: 'FIRST CUSTOMER LTD',
          bankName: 'HDFC',
        },
      ]);
      expect((await f.request('GET', '/receipts/00002?coBook=BKR')).json().mode).toBe('bank');
      expect((await f.request('GET', '/payments/00001?coBook=BKP')).json().mode).toBe('bank');
    });

    it('U117 save again and edit: a save of what the screen read changes no value; an edit changes only its cells and what they post', async () => {
      const read = (await f.request('GET', '/receipts/00001?coBook=BKR')).json();
      const same = {
        coBook: 'BKR',
        vchDate: DAY,
        mode: read.mode,
        partyAc: read.partyAc,
        partyName: read.partyName,
        amount: read.amount,
        chqNo: read.chqNo,
        clrDate: read.lines[0].clrDate,
        bankCharges: read.lines[0].bankCharges,
        chqPrintName: read.lines[0].chqPrintName,
        bankName: read.lines[0].bankName,
        itDesc: read.lines[0].itDesc,
      };
      const unchanged = await judged('PUT', '/receipts/00001', same);
      expect(unchanged.response.statusCode, unchanged.response.body).toBe(200);
      // The rows are written again (new row ids) with the values they had: only the request's trail is new.
      expect(unchanged.changed.removed).toEqual({});
      expect(countsOf(unchanged.changed.added)).toEqual({ audit_log: 1 });
      expect(traceOf(unchanged.changed.added.audit_log)).toEqual([
        ['cashier', '01', 'PUT', '/receipts/:vchNo', 200],
      ]);

      // Edit the charges and clear the clearing date, the cheque number and the payee: the empty boxes are written empty.
      const edit = await judged('PUT', '/receipts/00001', {
        ...same,
        bankCharges: 25,
        clrDate: '',
        chqNo: '',
        chqPrintName: '',
      });
      expect(edit.response.statusCode, edit.response.body).toBe(200);
      // Every row of the write set is written again, and only the edited cells differ (Save in edit mode deletes the write
      // set and writes it again, TR_CASH.cs:3060-3091): the CASH_DATA row's charges, cheque no, clearing date and payee; on
      // each ledger leg and day-book row the cheque no they carry; and the amounts the charges move (05/06 and 021/051).
      expect(countsOf(edit.changed.removed)).toEqual({ AC_DATA: 4, CASH_DATA: 1, ROJ_MEL_DATA: 3 });
      expect(countsOf(edit.changed.added)).toEqual({
        AC_DATA: 4,
        CASH_DATA: 1,
        ROJ_MEL_DATA: 3,
        audit_log: 1,
      });
      expect(changedColumns(edit.diff, 'CASH_DATA', 'SR_NO')).toEqual([
        {
          key: 1,
          changes: {
            BANK_CHARGES: [18, 25],
            CHQ_NO: ['123456', ''],
            CLR_DATE: [expect.stringContaining(CLEARING), expect.stringContaining(DAY)],
            CHQ_PRINT_NAME: ['FIRST CUSTOMER LTD', ''],
          },
        },
      ]);
      expect(await f.cashRow('BKR', '00001')).toEqual([
        {
          sr: 1,
          ac: 'CUST01',
          rec: 1000,
          charges: 25,
          chq: '',
          clr: DAY,
          payee: '',
          bank: 'HDFC',
          vd: DAY,
        },
      ]);
      expect(await f.ledger('BKR', '00001')).toEqual([
        ['101', 'CUST01', 'BANK', 0, 1000, ''],
        ['102', 'BANK', 'CUST01', 1000, 0, ''],
        ['105', 'BANK', 'CUST01', 0, 25, ''],
        ['106', 'BANKCHRG', 'BANK', 25, 0, ''],
      ]);
      expect(await f.dayBook('BKR', '00001')).toEqual([
        ['011', 'CUST01', 'BANK', 0, 1000],
        ['021', 'BANK', 'CUST01', 975, 0],
        ['051', 'BANKCHRG', 'CUST01', 25, 0],
      ]);
      // The same-numbered Bank Payment of the other book is untouched.
      expect(await f.ledger('BKP', '00001')).toHaveLength(4);
      expect((await f.cashRow('BKP', '00001'))[0]).toMatchObject({ charges: 18, chq: '123456' });
    });

    it('U122 delete: refused on or before the Lock Date with the desktop text (nothing removed but a trail); unlocked it reverses the voucher and adds DELETE_DATA', async () => {
      const was = (
        await f.query<Array<{ was: string }>>(
          `SELECT "LOCK_DATE"::text was FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"='01'`,
          tenantId,
        )
      )[0]!.was;
      await f.setLockDate(DAY);
      try {
        const refused = await judged('DELETE', '/receipts/00001', { coBook: 'BKR' });
        expect(refused.response.statusCode, refused.response.body).toBe(400);
        // The screen shows `message` (the desktop text), not the error class name `error` carries.
        expect(refused.response.json()).toMatchObject({
          error: 'PeriodLockValidationError',
          message: `You Cant Save and Delete This Voucher Becouse Lock Date is = ${dmy(DAY)} ....`,
        });
        expect(refused.diff.removed).toEqual({});
        expect(countsOf(refused.diff.added)).toEqual({ audit_log: 1 });
      } finally {
        await f.setLockDate(was);
      }
      const removed = await judged('DELETE', '/receipts/00001', { coBook: 'BKR' });
      expect(removed.response.statusCode, removed.response.body).toBe(200);
      // The desktop's delete removes the write set and inserts DELETE_DATA (TR_CASH.cs:3217-3223): one row of it here.
      expect(countsOf(removed.diff.removed)).toEqual({
        AC_DATA: 4,
        CASH_DATA: 1,
        ROJ_MEL_DATA: 3,
        TEMP_BOOK_DATA: 1,
      });
      expect(countsOf(removed.diff.added)).toEqual({ DELETE_DATA: 1, audit_log: 1 });
      expect(removed.diff.added.DELETE_DATA![0]).toMatchObject({
        CO_CODE: '01',
        LC_CODE: '01',
        CO_YEAR: YEAR,
        CO_BOOK: 'BKR',
        VCH_NO: '00001',
      });
      expect(traceOf(removed.diff.added.audit_log)).toEqual([
        ['cashier', '01', 'DELETE', '/receipts/:vchNo', 200],
      ]);
      expect(await f.ledger('BKR', '00001')).toEqual([]);
      expect(await f.dayBook('BKR', '00001')).toEqual([]);
      expect(await f.cashRow('BKR', '00001')).toEqual([]);
      // The Bank Payment 00001 of the other book stays.
      expect(await f.ledger('BKP', '00001')).toHaveLength(4);
    });

    it('every planted same-numbered voucher is as it was: another company, location, year and tenant', async () => {
      expect(await sentinels()).toEqual([
        { scope: 'company 02', cash: 1, legs: 4 },
        { scope: 'location 02', cash: 1, legs: 4 },
        { scope: `year ${OTHER_YEAR}`, cash: 1, legs: 4 },
      ]);
      expect(
        diffTenant(otherTenantAtStart, await snapshotTenant(f.owner, OTHER_TENANT)),
        'the other tenant was never touched',
      ).toEqual({ added: {}, removed: {} });
    });
  },
);
