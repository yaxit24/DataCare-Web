import { toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { formatVoucherNo, nextVoucherNoTx } from '../vouchers/numbering.js';
import { rowDataTypeSql } from '../auth/dataTypePolicy.js';
import {
  insertMaterializedRowTx,
  insertRowTx,
  materializeVoucherRowsListTx,
} from '../posting/posting.js';
import { contraLedger } from './contraLedger.js';
import { OPENING_BOOK, type PartyOpeningScope } from './partyOpening.js';

/**
 * Party Opening's location-wise contra opening (desktop TR_AC_OPBL OpStk_Val, :3314-3360, called when the form loads,
 * :2246). For every BAL_GR row whose closing account (CLG_AC) has an opening (OP_DATA, DATA_TYPE 'A'), the opening
 * amount is moved to the row's opening account (OP_AC) by a journal voucher of book '017' dated the year's opening
 * date: Cr CLG_AC / Dr OP_AC, with Contra_Ledr's ledger legs (Ac_Ledr.cs:840-848). A voucher that already exists is
 * updated and its legs rewritten. With more than one location the operator confirms first (:3319-3322).
 *
 * Deliberate differences, recorded in desktop-adaptations.md: the OP_DATA row is read for the session's location,
 * year and book '000' (the desktop reads any row of the company); a BAL_GR row without both accounts is skipped; the
 * run is one transaction under a lock, so two screens opening at once cannot number the same voucher twice.
 */
export const OPENING_CONTRA_BOOK = '017';

/**
 * The book of the pair (B404): 017 when the company has it, else its own outward Contra book, CON on a company made on the
 * web (seedCompany.ts). Without this the pair went to a book the company does not have: no ledger legs, on no screen.
 */
async function openingContraBookTx(
  tx: any,
  tenantId: string,
  coCode: string,
  lcCode: string,
): Promise<{ code: string; shortName: string }> {
  const [row]: Array<{ code: string; sname: string | null }> = await tx.$queryRawUnsafe(
    `SELECT btrim("CO_BOOK") code, btrim("BOOK_SNAME") sname FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND (btrim("CO_BOOK")=$4 OR (upper(btrim("MAIN_BOOK"))='CONTRA' AND btrim("BOOK_INOUT")='O'
             AND coalesce("CUR_USE",'')='Y'))
      ORDER BY (btrim("CO_BOOK")=$4) DESC, "CO_BOOK" LIMIT 1`,
    tenantId,
    coCode,
    lcCode,
    OPENING_CONTRA_BOOK,
  );
  if (!row || row.code === OPENING_CONTRA_BOOK)
    return { code: OPENING_CONTRA_BOOK, shortName: 'JV' };
  return { code: row.code, shortName: row.sname || 'JV' };
}
/** TR_AC_OPBL.cs:3321, the desktop's text including its spelling and the double space. */
export const OPENING_CONTRA_CONFIRM =
  'Are You Sure To insert Opning blance Entry In Contra Data  Location Wise...?';

export interface OpeningContraResult {
  needsConfirmation: boolean;
  message?: string;
  inserted: number;
  updated: number;
  /** An amount of the year moved. Opening the form writes the same pair again each time, which changes nothing (B453). */
  changed?: boolean;
}

interface ContraRow {
  SR_NO: number;
  AC_CODE: string;
  LD_CODE: string;
  DR_AMT: number;
  CR_AMT: number;
  IT_DESC: string;
  HD_VCH_NO: string;
  MAIN_USER: string | null;
  VCH_TIME: Date;
}

/** The pair of CONTRA_DATA rows of one balance group (TR_AC_OPBL.cs:3349-3354). Pure. */
export function openingContraPair(clg: string, opAc: string, amount: number, vchNo: string) {
  const common = {
    VCH_TYPE: 'JV',
    INOUT_TYPE: 'O',
    ENTRY_TYPE: 'J',
    BOOK_NAME: 'CONTRA',
    AC_NAME: '',
    IT_DESC: '',
    EMP_CODE: '001',
    DATA_TRFR: 'N',
    HD_VCH_NO: vchNo,
    CR_FINE: 0,
    DR_FINE: 0,
    IT_TYPE: 'A',
  };
  return [
    {
      ...common,
      SR_NO: 1,
      AC_CODE: clg,
      LD_CODE: opAc,
      DR_AMT: 0,
      CR_AMT: amount,
      CRDR_TYPE: 'Cr',
      LDR_TYPE: '0',
    },
    {
      ...common,
      SR_NO: 2,
      AC_CODE: opAc,
      LD_CODE: clg,
      DR_AMT: amount,
      CR_AMT: 0,
      CRDR_TYPE: 'Dr',
      LDR_TYPE: '1',
    },
  ];
}

const text = (v: unknown) => String(v ?? '').trim();

async function openingDateTx(tx: any, scope: PartyOpeningScope): Promise<Date> {
  const found: any[] = await tx.$queryRawUnsafe(
    `SELECT "OP_DATE"::text AS op FROM "YEAR_MAST" WHERE "CO_CODE"=$1 AND "CO_YEAR"=$2 LIMIT 1`,
    scope.coCode,
    scope.coYear ?? '',
  );
  const iso = toIsoDate(found[0]?.op);
  if (!iso) throw new Error(`year ${scope.coYear || '(none)'} has no opening date`);
  return new Date(`${iso}T00:00:00.000Z`);
}

/**
 * Contra_Ledr for one voucher (Ac_Ledr.cs:840-848): a leg per CONTRA_DATA row with an amount, written only when the
 * book is BOOK_DATA MAIN_BOOK 'CONTRA' with BOOK_INOUT 'O' (the desktop's INSERT ... SELECT joins on that).
 */
async function contraLedgerTx(
  tx: any,
  tenantId: string,
  coBook: string,
  key: { CO_CODE: string; LC_CODE: string; CO_YEAR: string; VCH_NO: string },
  vchDate: Date,
): Promise<void> {
  const book: any[] = await tx.$queryRawUnsafe(
    `SELECT "BOOK_SNAME" sname, "MAIN_BOOK" main FROM "BOOK_DATA"
      WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_BOOK"=$3 AND upper(btrim("MAIN_BOOK"))='CONTRA' AND btrim("BOOK_INOUT")='O'
      ORDER BY row_id LIMIT 1`,
    key.CO_CODE,
    key.LC_CODE,
    coBook,
  );
  if (!book.length) return;
  const stored: any[] = await tx.$queryRawUnsafe(
    `SELECT "SR_NO" sr, "AC_CODE" ac, "LD_CODE" ld, coalesce("DR_AMT",0)::float dr, coalesce("CR_AMT",0)::float cr,
            "IT_DESC" descr, "HD_VCH_NO" hd, "MAIN_USER" mu, "VCH_TIME" vt
       FROM "CONTRA_DATA" WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"=$4 AND "VCH_NO"=$5
      ORDER BY "SR_NO"`,
    key.CO_CODE,
    key.LC_CODE,
    key.CO_YEAR,
    coBook,
    key.VCH_NO,
  );
  const contraRows: ContraRow[] = stored
    .filter((r) => r.dr !== 0 || r.cr !== 0)
    .map((r) => ({
      SR_NO: Number(r.sr),
      AC_CODE: text(r.ac),
      LD_CODE: text(r.ld),
      DR_AMT: r.dr,
      CR_AMT: r.cr,
      IT_DESC: String(r.descr ?? ''),
      HD_VCH_NO: text(r.hd),
      MAIN_USER: r.mu ?? null,
      VCH_TIME: r.vt,
    }));
  const lines = contraLedger(
    { ...key, CO_BOOK: coBook },
    text(book[0].sname),
    contraRows as any,
    vchDate,
  ).map((line, index) => ({
    ...line,
    HD_VCH_NO: contraRows[index]!.HD_VCH_NO,
    MAIN_USER: contraRows[index]!.MAIN_USER,
    ENTRY_TIME: contraRows[index]!.VCH_TIME,
  }));
  const planned = await materializeVoucherRowsListTx(tx, tenantId, {
    ledger: { table: 'AC_DATA', lines },
    bookName: text(book[0].main),
  });
  for (const { table, row } of planned) await insertMaterializedRowTx(tx, table, tenantId, row);
}

/** OpStk_Val. `confirmed` answers the multi-location question; without it nothing is written for such a company. */
export async function postOpeningContra(
  prisma: any,
  scope: PartyOpeningScope,
  input: { mainUser?: string; confirmed?: boolean },
): Promise<OpeningContraResult> {
  const coCode = scope.coCode;
  const lcCode = scope.lcCode ?? '01';
  const coYear = scope.coYear ?? '';
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    await tx.$executeRawUnsafe(
      `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`,
      `party-opening-contra:${scope.tenantId}|${coCode}|${lcCode}|${coYear}`,
    );
    const locations: any[] = await tx.$queryRawUnsafe(
      `SELECT count(*)::int n FROM "LOCT_MAST" WHERE "CO_CODE"=$1`,
      coCode,
    );
    if (Number(locations[0]?.n ?? 0) > 1 && !input.confirmed)
      return {
        needsConfirmation: true,
        message: OPENING_CONTRA_CONFIRM,
        inserted: 0,
        updated: 0,
      };
    const groups: any[] = await tx.$queryRawUnsafe(
      `SELECT btrim("CLG_AC") clg, btrim("OP_AC") op FROM "BAL_GR" WHERE "CO_CODE"=$1 ORDER BY "CLG_AC"`,
      coCode,
    );
    if (!groups.length) return { needsConfirmation: false, inserted: 0, updated: 0 };
    const vchDate = await openingDateTx(tx, scope);
    const book = await openingContraBookTx(tx, scope.tenantId, coCode, lcCode);
    // The numbering of the Contra screen, under its lock: the book is shared with the operator's own vouchers.
    let next = await nextVoucherNoTx(tx, {
      tenantId: scope.tenantId,
      coCode,
      lcCode,
      coYear,
      coBook: book.code,
    });
    let inserted = 0;
    let updated = 0;
    let changed = false;
    for (const group of groups) {
      if (!group.clg || !group.op) continue;
      const opening: any[] = await tx.$queryRawUnsafe(
        `SELECT coalesce("OP_AMT",0)::float amt FROM "OP_DATA"
          WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"=$4 AND "AC_CODE"=$5 AND ${rowDataTypeSql()}='A'
          LIMIT 1`,
        coCode,
        lcCode,
        coYear,
        OPENING_BOOK,
        group.clg,
      );
      if (!opening.length) continue;
      const amount = Number(opening[0].amt);
      const existing: any[] = await tx.$queryRawUnsafe(
        `SELECT "VCH_NO" vch, coalesce("CR_AMT",0)::float amt FROM "CONTRA_DATA"
          WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"=$4 AND "AC_CODE"=$5 AND "CRDR_TYPE"='Cr'
            AND "VCH_DATE"::date=$6::date
          ORDER BY "VCH_NO", "SR_NO" LIMIT 1`,
        coCode,
        lcCode,
        coYear,
        book.code,
        group.clg,
        vchDate,
      );
      const key = { CO_CODE: coCode, LC_CODE: lcCode, CO_YEAR: coYear };
      if (Number(existing[0]?.amt ?? 0) !== amount) changed = true;
      if (existing.length) {
        const vchNo = text(existing[0].vch);
        // :3336-3337: the amount follows the opening on both rows, then the voucher's legs are rebuilt (:3338).
        await tx.$executeRawUnsafe(
          `UPDATE "CONTRA_DATA" SET "CR_AMT"=$6 WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"=$4
              AND "VCH_NO"=$5 AND "AC_CODE"=$7 AND "CRDR_TYPE"='Cr'`,
          coCode,
          lcCode,
          coYear,
          book.code,
          vchNo,
          amount,
          group.clg,
        );
        await tx.$executeRawUnsafe(
          `UPDATE "CONTRA_DATA" SET "DR_AMT"=$6 WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"=$4
              AND "VCH_NO"=$5 AND "AC_CODE"=$7 AND "CRDR_TYPE"='Dr'`,
          coCode,
          lcCode,
          coYear,
          book.code,
          vchNo,
          amount,
          group.op,
        );
        await tx.$executeRawUnsafe(
          `DELETE FROM "AC_DATA" WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"=$4 AND "VCH_NO"=$5`,
          coCode,
          lcCode,
          coYear,
          book.code,
          vchNo,
        );
        await contraLedgerTx(tx, scope.tenantId, book.code, { ...key, VCH_NO: vchNo }, vchDate);
        updated += 1;
        continue;
      }
      const vchNo = formatVoucherNo(next);
      for (const row of openingContraPair(group.clg, group.op, amount, vchNo))
        await insertRowTx(tx, 'CONTRA_DATA', scope.tenantId, {
          ...key,
          CO_BOOK: book.code,
          VCH_NO: vchNo,
          VCH_DATE: vchDate,
          VCH_TIME: vchDate,
          ...row,
          VCH_TYPE: book.shortName,
        });
      await tx.$executeRawUnsafe(
        `DELETE FROM "AC_DATA" WHERE "CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"=$4 AND "VCH_NO"=$5`,
        coCode,
        lcCode,
        coYear,
        book.code,
        vchNo,
      );
      await contraLedgerTx(tx, scope.tenantId, book.code, { ...key, VCH_NO: vchNo }, vchDate);
      next += 1;
      inserted += 1;
    }
    return { needsConfirmation: false, inserted, updated, changed };
  });
}
