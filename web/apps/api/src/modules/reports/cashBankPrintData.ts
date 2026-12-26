import { businessToday } from '../shared/businessClock.js';
import { notCarriedOpening } from '../shared/carriedOpening.js';
import { SNAPSHOT_READ, withTxBudget, type Tx, type TxBudgetPrisma } from '../shared/txBudget.js';
import {
  CashBankRequestError,
  defaultAccount,
  lcFirst,
  loadAccount,
  loadBook,
  openingBefore,
  resolvePeriod,
  type CashBankPeriod,
  type CashBankQuery,
  type CashBankScope,
} from './cashBankReport.js';
import { dataTypeSql } from './reportDataType.js';

/**
 * The data of the AcLedger print. BtnPrint_Click does not print the grid: it reads its own two queries for AcLedger.RPT
 * (RP_CASH_BANK.cs:3461-3591), which differ from the grid's in the points a Book, a Data Type or a year can change:
 *
 *   opening  `SELECT Sum(CR_AMT - DR_AMT) FROM AC_DATA WHERE CO_CODE, LC_CODE, AC_CODE, VCH_DATE < From` (:3541): no Book
 *            box and no Data Type, so a filled Book narrows the lines of the print and never its opening;
 *   records  the Crystal selection `{AC_DATA.CO_CODE, LC_CODE, CO_YEAR, AC_CODE, VCH_DATE in From..To}` (:3547), then the
 *            Book box when it is filled (:3548-3551), then `DATA_TYPE` only when the session type is A or B (:3552-3559).
 *            One AC_DATA row is one printed line (the layout has no grouping beyond the account): two rows of one
 *            voucher, ledger key and counter account stay two lines, each with its own description.
 *
 * The layout sorts its records by VCH_DATE and then VCH_NO (AcLedger.xml SortFields) and names the counter account of
 * each, `AC_MAST_LEDR.AC_NAME` through AC_DATA.LD_CODE, not the party the grid shows for a sales or purchase book.
 *
 * The web keeps every year in one database. The opening is therefore the account's history before From across years,
 * without a carried opening copy (carriedOpening.ts), as the grid's is; the records are the session year's (CO_YEAR).
 */
export interface CashBankPrintRecord {
  vchType: string;
  vchNo: string;
  date: string | null;
  /** AC_MAST_LEDR.AC_NAME: the counter account's own name. */
  counterName: string;
  /** AC_DATA.IT_DESC, printed under the line. */
  desc: string;
  drAmt: number;
  crAmt: number;
}

export interface CashBankPrintData {
  account: { acCode: string; acName: string } | null;
  book: { coBook: string; bookName: string } | null;
  period: CashBankPeriod;
  /** @AcOpAmt: Σ(Cr - Dr) of the account before the From date. */
  openingNet: number;
  records: CashBankPrintRecord[];
}

interface RawRecord {
  vchType: string | null;
  vchNo: string | null;
  vchDate: string | null;
  desc: string | null;
  dr: string;
  cr: string;
  counterName: string | null;
}

/** The rows of one account in the session company and location, without a carried opening copy. */
function accountScope(s: CashBankScope, acCode: string, params: unknown[]): string {
  params.push(s.tenantId, s.coCode, acCode);
  let sql = `d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."AC_CODE"=$3 AND ${notCarriedOpening('d')}`;
  if (s.lcCode) {
    params.push(s.lcCode);
    sql += ` AND d."LC_CODE"=$${params.length}`;
  }
  return sql;
}

/** RP_CASH_BANK.cs:3541: the account's balance before From, whatever Book and Data Type the form shows. */
async function printOpening(
  tx: Tx,
  s: CashBankScope,
  acCode: string,
  fromDate: string,
): Promise<number> {
  const params: unknown[] = [];
  const scope = accountScope(s, acCode, params);
  params.push(fromDate);
  const rows = await tx.$queryRawUnsafe<Array<{ net: string }>>(
    `SELECT coalesce(sum(coalesce(d."CR_AMT",0)-coalesce(d."DR_AMT",0)),0)::text AS net
       FROM "AC_DATA" d WHERE ${scope} AND d."VCH_DATE" < $${params.length}::date`,
    ...params,
  );
  return Number(rows[0]?.net ?? 0);
}

/** RP_CASH_BANK.cs:3547-3559: the session year's records of the account, one per AC_DATA row. */
async function printRecords(
  tx: Tx,
  s: CashBankScope,
  acCode: string,
  coBook: string | undefined,
  period: CashBankPeriod,
): Promise<RawRecord[]> {
  const params: unknown[] = [];
  let scope = accountScope(s, acCode, params);
  params.push(s.coYear, period.fromDate, period.toDate);
  scope += ` AND d."CO_YEAR"=$${params.length - 2} AND d."VCH_DATE" >= $${params.length - 1}::date AND d."VCH_DATE" <= $${params.length}::date`;
  if (coBook) {
    params.push(coBook);
    scope += ` AND d."CO_BOOK"=$${params.length}`;
  }
  // The type is inlined from a whitelist (A or B) and never user text; All adds nothing.
  scope += dataTypeSql(s.dataType, 'd."DATA_TYPE"');
  return tx.$queryRawUnsafe<RawRecord[]>(
    `SELECT d."VCH_TYPE" AS "vchType", d."VCH_NO" AS "vchNo", to_char(d."VCH_DATE",'YYYY-MM-DD') AS "vchDate",
            d."IT_DESC" AS "desc", coalesce(d."DR_AMT",0)::text AS dr, coalesce(d."CR_AMT",0)::text AS cr,
            lm.ac_name AS "counterName"
       FROM "AC_DATA" d
       LEFT JOIN LATERAL (
         SELECT m."AC_NAME" AS ac_name FROM "AC_MAST" m
          WHERE m.tenant_id=d.tenant_id AND m."CO_CODE"=d."CO_CODE" AND m."AC_CODE"=d."LD_CODE"
          ORDER BY ${lcFirst('m', 'd."LC_CODE"')} LIMIT 1
       ) lm ON TRUE
      WHERE ${scope}
      ORDER BY d."VCH_DATE", d."VCH_NO", d.row_id`,
    ...params,
  );
}

/** The AcLedger print's account, period, opening and records, from one snapshot. */
export async function cashBankPrintData(
  prisma: TxBudgetPrisma,
  s: CashBankScope,
  q: CashBankQuery,
): Promise<CashBankPrintData> {
  const period = resolvePeriod(q, s.coYear, businessToday());
  return withTxBudget(prisma, s.tenantId, SNAPSHOT_READ, async (tx: Tx) => {
    const account = q.partyCode
      ? await loadAccount(tx, s, q.partyCode)
      : await defaultAccount(tx, s);
    if (q.partyCode && !account)
      throw new CashBankRequestError('account-not-found', 404, { partyCode: q.partyCode });
    const book = q.bookCode ? await loadBook(tx, s, q.bookCode) : null;
    if (q.bookCode && !book)
      throw new CashBankRequestError('book-not-found', 404, { bookCode: q.bookCode });
    if (!account) return { account, book, period, openingNet: 0, records: [] };
    const openingNet = await printOpening(
      tx,
      s,
      account.acCode,
      openingBefore(period.fromDate, s.coYear),
    );
    const rows = await printRecords(tx, s, account.acCode, book?.coBook, period);
    return {
      account,
      book,
      period,
      openingNet,
      records: rows.map((row): CashBankPrintRecord => ({
        vchType: String(row.vchType ?? ''),
        vchNo: String(row.vchNo ?? ''),
        date: row.vchDate ?? null,
        counterName: String(row.counterName ?? ''),
        desc: String(row.desc ?? ''),
        drAmt: Number(row.dr),
        crAmt: Number(row.cr),
      })),
    };
  });
}
