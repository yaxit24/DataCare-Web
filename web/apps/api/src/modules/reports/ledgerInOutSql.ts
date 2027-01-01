import { notCarriedOpening } from '../shared/carriedOpening.js';
import { upToYear } from '../shared/sessionYear.js';

/**
 * The row sources of the Ledger Report In Out print (desktop BtnJmaUdhar_Click, RP_LEDR.cs:9068-9276).
 *
 * The desktop clears FINE_DATA and refills it with INSERT...SELECT statements (:9126-9166), then Crystal selects the
 * account's rows inside the dates. The web runs the same statements as one read-only UNION ALL, so nothing is staged
 * and two operators never share a table (docs/handbook/web/desktop-adaptations.md, same rule as the Gold print).
 *
 * Not ported, by desktop configuration: the GHAT REC, JDTR REC and FTNG/CHEDIYA/PARA sources run only when
 * MsMfgType = "J" (RP_LEDR.cs:9167 {{if (Operators.CompareString(DC_Main.MsMfgType, "J", false) == 0)}}), which is set for
 * three named registration serials only (MS_OPNCOMP.cs:4911), the same rule as the Gold print (ledgerFineSources.ts).
 *
 * Placeholders: $1 company, $2 account. Every arm returns the same columns in the same order.
 */

/** `line` is the row's own place in the books, read only to keep rows apart that the page sorts as equal (B421). */
const COLS = `sec, isr, line, co_book, vch_no, vch_type, book_name, vch_date, lc_code, ac_code, ld_code, it_code, it_desc,
  tag_no, pcs, gwt, nwt, touch, west, fine, rate, amt, lbr_amt, oth_amt, net_amt, cr, dr, tr_type, sign, entry_type, data_type`;

/** The group code of an account (AC_MAST.AC_GR), read as the first master row of the company. */
const GROUP_OF = (col: string): string =>
  `(SELECT m."AC_GR" FROM "AC_MAST" m WHERE m."CO_CODE"=d."CO_CODE" AND m."AC_CODE"=d.${col} ORDER BY m."LC_CODE" NULLS LAST LIMIT 1)`;

/**
 * One AC_DATA arm. `own` is the column that must equal the printed account; `other` is the counter account whose group
 * is tested. A swapped arm (the party is the LD_CODE side) prints the AC_CODE as the counter account.
 */
function ledgerArm(a: {
  sec: number;
  own: 'AC_CODE' | 'LD_CODE';
  groupTest: string;
  moneyCol: 'DR_AMT' | 'CR_AMT';
  /** The amount lands on the Cr side (`cr`) or the Dr side (`dr`) of the print row. */
  asCr: boolean;
  sign: '+' | '-';
  trType: 'F' | 'A';
  keepDesc: boolean;
}): string {
  const other = a.own === 'AC_CODE' ? 'LD_CODE' : 'AC_CODE';
  const amount = `coalesce(d."${a.moneyCol}",0)`;
  return `SELECT ${a.sec}::int AS sec,
      coalesce(nullif(right(d."LEDR_KEY",1),'')::int,0) AS isr, coalesce(d."LEDR_KEY",'')::text AS line,
      d."CO_BOOK"::text AS co_book, d."VCH_NO"::text AS vch_no, d."VCH_TYPE"::text AS vch_type,
      d."BOOK_NAME"::text AS book_name, d."VCH_DATE"::date AS vch_date, d."LC_CODE"::text AS lc_code,
      d."${a.own}"::text AS ac_code, d."${other}"::text AS ld_code, ''::text AS it_code,
      ${a.keepDesc ? `coalesce(d."IT_DESC",'')` : `''`}::text AS it_desc, ''::text AS tag_no,
      0::float8 AS pcs, 0::float8 AS gwt, 0::float8 AS nwt, 0::float8 AS touch, 0::float8 AS west, 0::float8 AS fine,
      0::float8 AS rate, 0::float8 AS amt, 0::float8 AS lbr_amt, 0::float8 AS oth_amt, 0::float8 AS net_amt,
      ${a.asCr ? amount : '0'}::float8 AS cr, ${a.asCr ? '0' : amount}::float8 AS dr,
      '${a.trType}'::text AS tr_type, '${a.sign}'::text AS sign, 'L'::text AS entry_type, d."DATA_TYPE"::text AS data_type
    FROM "AC_DATA" d
   WHERE d."CO_CODE"=$1 AND d."${a.own}"=$2 AND ${notCarriedOpening('d')} AND ${upToYear('d', '$3')}
     AND ${a.groupTest}
     AND coalesce(d."${a.moneyCol}",0)<>0 AND coalesce(d."FINE_WT",0)=0`;
}

/** A MAIN_STOCK arm: the account's stock rows of one sign, money in NET_AMT (RP_LEDR.cs:9144, :9146). */
function stockArm(sign: '+' | '-'): string {
  return `SELECT 3::int AS sec, coalesce(a."ISR_NO",0)::int AS isr,
      lpad(coalesce(a."SR_NO",0)::text,6,'0') || lpad(coalesce(a."ISR_NO",0)::text,6,'0') AS line, a."CO_BOOK"::text AS co_book, a."VCH_NO"::text AS vch_no,
      a."VCH_TYPE"::text AS vch_type, a."BOOK_NAME"::text AS book_name, a."VCH_DATE"::date AS vch_date,
      a."LC_CODE"::text AS lc_code, a."AC_CODE"::text AS ac_code, ''::text AS ld_code, a."IT_CODE"::text AS it_code,
      coalesce(b."IT_NAME",'')::text AS it_desc, coalesce(a."TAG_NO",'')::text AS tag_no,
      coalesce(a."ITM_PCS",0)::float8 AS pcs, coalesce(a."ITM_GWT",0)::float8 AS gwt, coalesce(a."ITM_NWT",0)::float8 AS nwt,
      coalesce(a."ITM_TOUCH",0)::float8 AS touch, coalesce(a."ITM_WEST",0)::float8 AS west, coalesce(a."ITM_FINE",0)::float8 AS fine,
      coalesce(a."ITM_RATE",0)::float8 AS rate, coalesce(a."ITM_AMT",0)::float8 AS amt,
      coalesce(a."LBR_AMT",0)::float8 AS lbr_amt, coalesce(a."OTH_AMT",0)::float8 AS oth_amt, coalesce(a."NET_AMT",0)::float8 AS net_amt,
      ${sign === '+' ? 'coalesce(a."NET_AMT",0)' : '0'}::float8 AS cr, ${sign === '+' ? '0' : 'coalesce(a."NET_AMT",0)'}::float8 AS dr,
      'F'::text AS tr_type, '${sign}'::text AS sign, 'S'::text AS entry_type, a."DATA_TYPE"::text AS data_type
    FROM "MAIN_STOCK" a
    LEFT JOIN "ITEM_MAST" b ON b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
   WHERE a."CO_CODE"=$1 AND a."AC_CODE"=$2 AND a."ITM_SIGN"='${sign}'
     AND ${upToYear('a', '$3')}`;
}

const NOT_25_30 = `${GROUP_OF('"LD_CODE"')} NOT IN ('25','30')`;
const SIDE_12 = `${GROUP_OF('"AC_CODE"')} IN ('12')`;

/** The six INSERT...SELECT statements of BtnJmaUdhar_Click, in the desktop order. */
export const IN_OUT_SOURCES: readonly string[] = [
  // RP_LEDR.cs:9126 sec 1: the account's debit legs against a non-cash/bank counter account, sign '-', no fine
  ledgerArm({
    sec: 1,
    own: 'AC_CODE',
    groupTest: NOT_25_30,
    moneyCol: 'DR_AMT',
    asCr: false,
    sign: '-',
    trType: 'F',
    keepDesc: true,
  }),
  // :9128 sec 2: the credit legs, sign '+'
  ledgerArm({
    sec: 2,
    own: 'AC_CODE',
    groupTest: NOT_25_30,
    moneyCol: 'CR_AMT',
    asCr: true,
    sign: '+',
    trType: 'F',
    keepDesc: true,
  }),
  // :9130 sec 2: the account seen from the other side, a debit against a group 12 account, printed as a credit
  ledgerArm({
    sec: 2,
    own: 'LD_CODE',
    groupTest: SIDE_12,
    moneyCol: 'DR_AMT',
    asCr: true,
    sign: '+',
    trType: 'A',
    keepDesc: false,
  }),
  // :9132 sec 3: stock received (ITM_SIGN '+')
  stockArm('+'),
  // :9134 sec 3: stock issued (ITM_SIGN '-')
  stockArm('-'),
  // :9136 sec 4: a credit against a group 12 account, printed as a debit
  ledgerArm({
    sec: 4,
    own: 'LD_CODE',
    groupTest: SIDE_12,
    moneyCol: 'CR_AMT',
    asCr: false,
    sign: '-',
    trType: 'A',
    keepDesc: false,
  }),
];

export const IN_OUT_COLUMNS = COLS;
