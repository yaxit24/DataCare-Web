import { openingDataType, rowDataTypeSql } from '../auth/dataTypePolicy.js';
import { round, sumRounded, toIsoDate } from '@datacare/core';
import { versionOf, VoucherVersionConflictError } from '../vouchers/version.js';
import { withTxBudget } from '../shared/txBudget.js';
import { businessNow } from '../shared/businessClock.js';
import { insertRowTx } from '../posting/posting.js';
import { DESKTOP_MESSAGES } from '../shared/desktopMessages.js';
import {
  CARRIED_OPENING_BOOK_NAME,
  OPENING_CORRECTION_BOOK_NAME,
} from '../shared/carriedOpening.js';

/**
 * Party Opening (desktop TR_AC_OPBL, menu Master → Party Opening). The Party master's inline opening (MS_ACCT.cs:7856-7905)
 * and Balance TrFr (BtmSchm.cs:2801) write the same rows, so every opening goes through this module.
 *
 * One OP_DATA row per party and data type, in book '000' with voucher '00000' (TR_AC_OPBL.cs:2694-2722): the opening
 * amount, gold fine and silver fine, each with a Cr/Dr sign stored as 'C'/'D' (the combos at :2232-2239, defaulting to
 * "Cr" at CLEAR_DATA). A save deletes the party's row and writes it again.
 *
 * The opening reaches the ledger through AcOp_Ledr (Ac_Ledr.cs:9-28): the party's '000' AC_DATA rows are deleted and
 * up to six legs written, one per non-zero head, with the leg type as the last two characters of LEDR_KEY:
 *   01 amount Cr (CR_AMT)   02 amount Dr (DR_AMT)
 *   03 gold Cr   (G, '+')   04 gold Dr   (G, '-')
 *   05 silver Cr (S, '+')   06 silver Dr (S, '-')
 * Each leg is dated the day before the year opens and is the opening's only ledger effect: the desktop balance
 * (DC_Main.MsAcBal, DC_Main.cs:1463) reads AC_DATA alone, never OP_DATA.
 *
 * The bill-wise grid (MSG, saved to OP_DETL, TR_AC_OPBL.cs:2724-2760) lists the bills behind an opening. When a save
 * carries bill rows, the three heads are their signed totals (MSG_TOT_FILL, :1884-1987: Cr rows add, Dr rows subtract,
 * gold only from G rows and silver only from S rows), as the desktop sets the heads from the grid before it saves. A
 * save without `bills` (the Party master's inline opening) keeps the party's OP_DETL rows; a delete removes them (:2877).
 */
export const OPENING_BOOK = '000';
export const OPENING_VCH_NO = '00000';
const OPENING_BOOK_NAME = 'TR_AC_OPBL';
const OPENING_VCH_TYPE = 'ACOP';
/** The desktop data type for a single-book company (MsDataType 'A'); the A/B split is an Advance-edition feature. */

export type CrDr = 'C' | 'D';
export type OpeningBalanceType = 'amount' | 'gold' | 'silver';

export class PartyOpeningValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PartyOpeningValidationError';
  }
}

export interface PartyOpeningScope {
  dataType?: string;
  tenantId: string;
  coCode: string;
  lcCode?: string;
  coYear?: string;
}

export interface PartyOpeningHeads {
  amount: number;
  sign: CrDr;
  gold: number;
  goldSign: CrDr;
  silver: number;
  silverSign: CrDr;
}

export interface PartyOpening extends PartyOpeningHeads {
  acCode: string;
  acName: string | null;
  /** False when the party has no OP_DATA row; the heads are then the screen's empty defaults. */
  exists: boolean;
  /** The party's bill-wise rows (OP_DETL) in grid order. */
  bills: Required<PartyOpeningBillLine>[];
  /** A new bill row's default date: the day before the year opens (CommPassAdd, :1843-1854). */
  billDate: string | null;
  /** Sent back as `expectedVersion` by the save and the delete; only a read carries it. */
  version?: string;
}

/** One row of the bill-wise grid (MSG columns 1-18, TR_AC_OPBL.cs:1562-1675) as OP_DETL stores it. */
export interface PartyOpeningBillLine {
  vchNo: string;
  vchDate?: string | null;
  billNo?: string;
  crDays?: number;
  itemDesc?: string;
  /** G gold, S silver, A amount (TEXT_ENTRY_KeyDown column 6, :3093). */
  itType: string;
  grossWt?: number;
  netWt?: number;
  ghatWt?: number;
  touch?: number;
  wastage?: number;
  goldFine?: number;
  silverFine?: number;
  dmPcs?: number;
  dmWt?: number;
  dmAmt?: number;
  amount?: number;
  /** C or D (column 18, :3114). */
  sign: string;
}

export interface SavePartyOpeningInput {
  scope: PartyOpeningScope;
  acCode: string;
  mainUser?: string;
  amount?: number | string;
  sign?: string;
  gold?: number | string;
  goldSign?: string;
  silver?: number | string;
  silverSign?: string;
  /** The bill-wise grid. Absent keeps the party's OP_DETL rows; an empty list removes them. */
  bills?: PartyOpeningBillLine[];
  /** The version the opening was read with; absent from an older page. */
  expectedVersion?: string;
}

/** A Cr/Dr sign as the desktop stores it. '+' and '-' are the older web spelling of Cr and Dr for metal. */
export function crDr(value: unknown): CrDr {
  const v = String(value ?? '')
    .trim()
    .toUpperCase();
  if (v === 'D' || v === 'DR' || v === '-') return 'D';
  if (v === '' || v === 'C' || v === 'CR' || v === '+') return 'C';
  throw new PartyOpeningValidationError(`sign must be Cr or Dr, got ${String(value)}`);
}

function head(value: unknown, places: number, label: string): number {
  const n = value === undefined || value === null || value === '' ? 0 : Number(value);
  if (!Number.isFinite(n)) throw new PartyOpeningValidationError(`${label} must be a number`);
  if (n < 0)
    throw new PartyOpeningValidationError(`${label} cannot be negative; choose Cr or Dr instead`);
  return round(n, places);
}

const scopeOf = (s: PartyOpeningScope) => ({
  coCode: s.coCode,
  lcCode: s.lcCode ?? '01',
  coYear: s.coYear ?? '',
});

/**
 * AcOp_Ledr's legs for one party (Ac_Ledr.cs:9-28). Pure, so the leg layout is unit-tested on its own. `legDate` is
 * the day before the year's opening date (MOp_dt.AddDays(-1)).
 */
export function openingLegs(
  scope: PartyOpeningScope,
  acCode: string,
  heads: PartyOpeningHeads,
  legDate: Date,
  mainUser: string,
  dataType: string = openingDataType(scope.dataType),
): Record<string, unknown>[] {
  const { coCode, lcCode, coYear } = scopeOf(scope);
  const leg = (
    type: string,
    money: { cr: number; dr: number },
    metal: { itType: string; sign: string; fine: number },
    desc: string,
  ) => ({
    CO_CODE: coCode,
    LC_CODE: lcCode,
    CO_YEAR: coYear,
    CO_BOOK: OPENING_BOOK,
    VCH_TYPE: OPENING_VCH_TYPE,
    VCH_NO: OPENING_VCH_NO,
    VCH_DATE: legDate,
    LEDR_KEY: `${coCode}${lcCode}${coYear}${OPENING_BOOK}${OPENING_VCH_NO}${acCode}${dataType}${type}`,
    BOOK_NAME: OPENING_BOOK_NAME,
    BILL_NO: '',
    BILL_DATE: null,
    CHQ_NO: '',
    AC_CODE: acCode,
    LD_CODE: '00000',
    CR_AMT: money.cr,
    DR_AMT: money.dr,
    IT_TYPE: metal.itType,
    SIGN: metal.sign,
    FINE_WT: metal.fine,
    IT_DESC: desc,
    ENTRY_TIME: legDate,
    HD_VCH_NO: OPENING_VCH_NO,
    CLR_DATE: legDate,
    DATA_TYPE: dataType,
    DATA_TRFR: 'N',
    MAIN_USER: mainUser,
    FINE_RATE: 0,
    PARTY_AC_CODE: acCode,
    LDR_NAME: '',
  });
  const legs: Record<string, unknown>[] = [];
  const noMetal = { itType: 'A', sign: '', fine: 0 };
  if (heads.amount !== 0)
    legs.push(
      heads.sign === 'C'
        ? leg('01', { cr: heads.amount, dr: 0 }, noMetal, 'OPENING AMOUNT')
        : leg('02', { cr: 0, dr: heads.amount }, noMetal, 'OPENING AMOUNT'),
    );
  if (heads.gold !== 0)
    legs.push(
      heads.goldSign === 'C'
        ? leg('03', { cr: 0, dr: 0 }, { itType: 'G', sign: '+', fine: heads.gold }, 'OPENING GOLD')
        : leg('04', { cr: 0, dr: 0 }, { itType: 'G', sign: '-', fine: heads.gold }, 'OPENING GOLD'),
    );
  if (heads.silver !== 0)
    legs.push(
      heads.silverSign === 'C'
        ? leg(
            '05',
            { cr: 0, dr: 0 },
            { itType: 'S', sign: '+', fine: heads.silver },
            'OPENING SILVER',
          )
        : leg(
            '06',
            { cr: 0, dr: 0 },
            { itType: 'S', sign: '-', fine: heads.silver },
            'OPENING SILVER',
          ),
    );
  return legs;
}

/** The day before the scope year's opening date: the date AcOp_Ledr gives every opening leg. Fails closed. */
export async function openingLegDateTx(tx: any, scope: PartyOpeningScope): Promise<Date> {
  const { coCode, coYear } = scopeOf(scope);
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT "OP_DATE"::text AS op FROM "YEAR_MAST" WHERE "CO_CODE"=$1 AND "CO_YEAR"=$2 LIMIT 1`,
    coCode,
    coYear,
  );
  const iso = toIsoDate(rows[0]?.op);
  if (!iso)
    throw new PartyOpeningValidationError(
      `year ${coYear || '(none)'} has no opening date; open the company year first`,
    );
  const d = new Date(`${iso}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d;
}

const BILL_TYPES = new Set(['G', 'S', 'A']);
const num0 = (v: unknown, places: number): number => {
  const n = v === undefined || v === null || v === '' ? 0 : Number(v);
  return Number.isFinite(n) ? round(n, places) : 0;
};

/**
 * Validate and normalise the bill rows as the desktop save does (TR_AC_OPBL.cs:2656-2680): every row needs a voucher
 * number and some gold fine, silver fine or amount. Fully blank rows (the grid's trailing new row) are dropped.
 */
export function openingBills(rows: PartyOpeningBillLine[]): Required<PartyOpeningBillLine>[] {
  const out: Required<PartyOpeningBillLine>[] = [];
  for (const raw of rows) {
    const r = raw ?? ({} as PartyOpeningBillLine);
    const blank = [
      r.vchNo,
      r.billNo,
      r.itemDesc,
      r.grossWt,
      r.netWt,
      r.goldFine,
      r.silverFine,
      r.amount,
      r.dmWt,
    ].every((v) => v === undefined || v === null || String(v).trim() === '' || Number(v) === 0);
    if (blank) continue;
    const vchNo = String(r.vchNo ?? '').trim();
    if (!vchNo) throw new PartyOpeningValidationError(DESKTOP_MESSAGES.OPENING_BILL_VCH_REQUIRED);
    const itType = String(r.itType ?? '')
      .trim()
      .toUpperCase();
    if (!BILL_TYPES.has(itType))
      throw new PartyOpeningValidationError(DESKTOP_MESSAGES.OPENING_BILL_TYPE_REQUIRED);
    const sign = String(r.sign ?? '')
      .trim()
      .toUpperCase();
    if (sign !== 'C' && sign !== 'D')
      throw new PartyOpeningValidationError(DESKTOP_MESSAGES.OPENING_BILL_SIGN_REQUIRED);
    const line: Required<PartyOpeningBillLine> = {
      vchNo: vchNo.slice(0, 10),
      vchDate: r.vchDate ? toIsoDate(r.vchDate) : null,
      billNo: String(r.billNo ?? '')
        .trim()
        .slice(0, 20),
      crDays: num0(r.crDays, 0),
      itemDesc: String(r.itemDesc ?? '')
        .trim()
        .slice(0, 100),
      itType,
      grossWt: num0(r.grossWt, 3),
      netWt: num0(r.netWt, 3),
      ghatWt: num0(r.ghatWt, 3),
      touch: num0(r.touch, 2),
      wastage: num0(r.wastage, 2),
      goldFine: num0(r.goldFine, 3),
      silverFine: num0(r.silverFine, 3),
      dmPcs: num0(r.dmPcs, 0),
      dmWt: num0(r.dmWt, 2),
      dmAmt: num0(r.dmAmt, 2),
      amount: num0(r.amount, 2),
      sign,
    };
    if (line.goldFine + line.silverFine + line.amount === 0)
      throw new PartyOpeningValidationError(DESKTOP_MESSAGES.OPENING_BILL_VALUE_REQUIRED);
    out.push(line);
  }
  return out;
}

/** The heads from the bill rows (MSG_TOT_FILL): Cr rows add, Dr rows subtract; a positive total is Cr. */
export function billHeads(bills: Required<PartyOpeningBillLine>[]): PartyOpeningHeads {
  let amount = 0;
  let gold = 0;
  let silver = 0;
  for (const b of bills) {
    const k = b.sign === 'D' ? -1 : 1;
    amount += k * b.amount;
    if (b.itType === 'G') gold += k * b.goldFine;
    if (b.itType === 'S') silver += k * b.silverFine;
  }
  const head = (v: number, places: number): [number, CrDr] => [
    round(Math.abs(v), places),
    v < 0 ? 'D' : 'C',
  ];
  const [a, as] = head(amount, 2);
  const [g, gs] = head(gold, 3);
  const [sv, ss] = head(silver, 3);
  return { amount: a, sign: as, gold: g, goldSign: gs, silver: sv, silverSign: ss };
}

const opDataWhere = `"CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"='${OPENING_BOOK}' AND "AC_CODE"=$4`;

/** The session's opening type ($5), with a blank or NULL row read as 'A'. */
const TYPE_IS_5 = `${rowDataTypeSql()}=$5`;

/**
 * OP_DETL rows belong to the data type in their web-only DATA_TYPE column (migration 20261126100000, existing rows 'A').
 * Deviation from the desktop, which lists and deletes them by account alone (TR_AC_OPBL.cs:2584, :2696, :2877) and so
 * lets one data type destroy the other's bill-wise rows: every write stamps the session's opening type and every read
 * and delete filters by it, so a type only ever sees and replaces its own bills.
 */
/** One party's opening as signed figures, Cr positive. */
export interface SignedOpening {
  money: number;
  gold: number;
  silver: number;
}

/** The signed sum of opening legs (AC_DATA rows of book '000'), Cr and '+' positive. */
export function legsBalance(legs: Record<string, unknown>[]): SignedOpening {
  const metal = (type: string) =>
    sumRounded(
      legs
        .filter((l) => String(l.IT_TYPE ?? '') === type)
        .map((l) => (l.SIGN === '+' ? 1 : -1) * Number(l.FINE_WT ?? 0)),
      3,
    );
  return {
    money: sumRounded(
      legs.map((l) => Number(l.CR_AMT ?? 0) - Number(l.DR_AMT ?? 0)),
      2,
    ),
    gold: metal('G'),
    silver: metal('S'),
  };
}

/**
 * The legs that turn a carried opening into `heads` (shared/carriedOpening.ts; POP-043): the opening legs of new minus
 * carried, under their own BOOK_NAME and a key type of their own ('1' before the desktop's 01-06). None when they agree.
 */
export function correctionLegs(
  scope: PartyOpeningScope,
  acCode: string,
  heads: PartyOpeningHeads | null,
  carried: SignedOpening,
  legDate: Date,
  mainUser: string,
  dataType: string = openingDataType(scope.dataType),
): Record<string, unknown>[] {
  const signed = (v: number, sign: CrDr) => (sign === 'D' ? -v : v);
  const of = (v: number, places: number): [number, CrDr] => [
    round(Math.abs(v), places),
    v < 0 ? 'D' : 'C',
  ];
  const [amount, sign] = of((heads ? signed(heads.amount, heads.sign) : 0) - carried.money, 2);
  const [gold, goldSign] = of((heads ? signed(heads.gold, heads.goldSign) : 0) - carried.gold, 3);
  const [silver, silverSign] = of(
    (heads ? signed(heads.silver, heads.silverSign) : 0) - carried.silver,
    3,
  );
  return openingLegs(
    scope,
    acCode,
    { amount, sign, gold, goldSign, silver, silverSign },
    legDate,
    mainUser,
    dataType,
  ).map((leg) => ({
    ...leg,
    LEDR_KEY: String(leg.LEDR_KEY).replace(/0(\d)$/, '1$1'),
    BOOK_NAME: OPENING_CORRECTION_BOOK_NAME,
  }));
}

/** The legs Balance TrFr or Year-End Close carried for the party, of the session's opening type. */
async function carriedLegsTx(
  tx: any,
  scope: PartyOpeningScope,
  acCode: string,
): Promise<Record<string, unknown>[]> {
  const { coCode, lcCode, coYear } = scopeOf(scope);
  return tx.$queryRawUnsafe(
    `SELECT "CR_AMT"::float "CR_AMT", "DR_AMT"::float "DR_AMT", "IT_TYPE", "SIGN", "FINE_WT"::float "FINE_WT"
       FROM "AC_DATA" WHERE ${opDataWhere} AND ${TYPE_IS_5} AND "BOOK_NAME"=$6`,
    coCode,
    lcCode,
    coYear,
    acCode,
    openingDataType(scope.dataType),
    CARRIED_OPENING_BOOK_NAME,
  );
}

/**
 * Replace the party's '000' ledger legs (of the session's opening type) by the legs of `heads`, or by none on a delete.
 * The legs Balance TrFr or Year-End Close carried stay: over them only the correction is replaced.
 */
async function replaceLegsTx(
  tx: any,
  scope: PartyOpeningScope,
  acCode: string,
  heads: PartyOpeningHeads | null,
  mainUser: string,
): Promise<void> {
  const { coCode, lcCode, coYear } = scopeOf(scope);
  const key = [coCode, lcCode, coYear, acCode, openingDataType(scope.dataType)];
  const carried = await carriedLegsTx(tx, scope, acCode);
  await tx.$executeRawUnsafe(
    `DELETE FROM "AC_DATA" WHERE ${opDataWhere} AND ${TYPE_IS_5} AND coalesce("BOOK_NAME",'')<>$6`,
    ...key,
    CARRIED_OPENING_BOOK_NAME,
  );
  if (!heads && !carried.length) return;
  const legDate = await openingLegDateTx(tx, scope);
  const legs = carried.length
    ? correctionLegs(scope, acCode, heads, legsBalance(carried), legDate, mainUser)
    : openingLegs(scope, acCode, heads!, legDate, mainUser);
  for (const leg of legs) await insertRowTx(tx, 'AC_DATA', scope.tenantId, leg);
}

/**
 * Write one party's opening and its ledger legs inside the caller's transaction (TR_AC_OPBL.cs:2694-2775). The previous
 * row's MAIN_USER and DATA_TRFR are kept on an edit, as the desktop reload does (:2545-2546).
 */
export async function writePartyOpeningTx(
  tx: any,
  scope: PartyOpeningScope,
  acCode: string,
  heads: PartyOpeningHeads,
  mainUser: string,
  bills?: Required<PartyOpeningBillLine>[],
): Promise<void> {
  const { coCode, lcCode, coYear } = scopeOf(scope);
  const previous: any[] = await tx.$queryRawUnsafe(
    `SELECT "MAIN_USER" mu, "DATA_TRFR" tr FROM "OP_DATA" WHERE ${opDataWhere} AND ${TYPE_IS_5} LIMIT 1`,
    coCode,
    lcCode,
    coYear,
    acCode,
    openingDataType(scope.dataType),
  );
  const owner = String(previous[0]?.mu ?? '') || mainUser;
  // An opening typed again after its delete is still the carried one while the carried legs stand (POP-043).
  const transfer =
    String(previous[0]?.tr ?? '') || ((await carriedLegsTx(tx, scope, acCode)).length ? 'Y' : 'N');
  await tx.$executeRawUnsafe(
    `DELETE FROM "OP_DATA" WHERE ${opDataWhere} AND ${TYPE_IS_5}`,
    coCode,
    lcCode,
    coYear,
    acCode,
    openingDataType(scope.dataType),
  );
  await insertRowTx(tx, 'OP_DATA', scope.tenantId, {
    CO_CODE: coCode,
    LC_CODE: lcCode,
    CO_YEAR: coYear,
    CO_BOOK: OPENING_BOOK,
    VCH_NO: OPENING_VCH_NO,
    AC_CODE: acCode,
    OP_AMT: heads.amount,
    OP_SIGN: heads.sign,
    FINE_BAL: heads.gold,
    FINE_SIGN: heads.goldSign,
    SL_FINE_BAL: heads.silver,
    SL_FINE_SIGN: heads.silverSign,
    DATA_TYPE: openingDataType(scope.dataType),
    DATA_TRFR: transfer,
    MAIN_USER: owner,
  });
  await replaceLegsTx(tx, scope, acCode, heads, owner);
  if (!bills) return;
  // TR_AC_OPBL.cs:2696 and :2724-2760: the party's OP_DETL rows (of this data type) are replaced by the grid's rows.
  await tx.$executeRawUnsafe(
    `DELETE FROM "OP_DETL" WHERE ${opDataWhere} AND ${TYPE_IS_5}`,
    coCode,
    lcCode,
    coYear,
    acCode,
    openingDataType(scope.dataType),
  );
  let srNo = 0;
  for (const b of bills)
    await insertRowTx(tx, 'OP_DETL', scope.tenantId, {
      CO_CODE: coCode,
      LC_CODE: lcCode,
      CO_YEAR: coYear,
      CO_BOOK: OPENING_BOOK,
      AC_CODE: acCode,
      SR_NO: String((srNo += 1)),
      VCH_NO: b.vchNo,
      VCH_DATE: b.vchDate ? new Date(`${b.vchDate}T00:00:00.000Z`) : null,
      BILL_NO: b.billNo,
      CR_DAYS: b.crDays,
      ITM_TYPE: b.itType,
      ITM_DESC: b.itemDesc,
      ITM_GWT: b.grossWt,
      ITM_NWT: b.netWt,
      ITM_GHTWT: b.ghatWt,
      ITM_TOUCH: b.touch,
      ITM_WEST: b.wastage,
      ITM_GL_FINE: b.goldFine,
      ITM_SL_FINE: b.silverFine,
      DM_PCS: String(b.dmPcs),
      DM_WT: b.dmWt,
      DM_AMT: b.dmAmt,
      ITM_AMT: b.amount,
      ITM_SIGN: b.sign,
      MAIN_USER: owner,
      DATA_TYPE: openingDataType(scope.dataType),
    });
}

/** Validate a save body into the six heads. Missing signs default to Cr, the desktop combos' first item. */
export function openingHeads(input: Partial<PartyOpeningHeads>): PartyOpeningHeads {
  return {
    amount: head(input.amount, 2, 'opening amount'),
    sign: crDr(input.sign),
    gold: head(input.gold, 3, 'opening gold fine'),
    goldSign: crDr(input.goldSign),
    silver: head(input.silver, 3, 'opening silver fine'),
    silverSign: crDr(input.silverSign),
  };
}

async function partyNameTx(
  tx: any,
  coCode: string,
  acCode: string,
  lock: boolean,
): Promise<string | null> {
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT "AC_NAME" nm FROM "AC_MAST" WHERE "CO_CODE"=$1 AND "AC_CODE"=$2 LIMIT 1${lock ? ' FOR UPDATE' : ''}`,
    coCode,
    acCode,
  );
  return rows.length ? String(rows[0].nm ?? '') : null;
}

/**
 * The Party master's inline opening (MS_ACCT.cs:7856-7905) for a party whose opening was carried: an unchanged opening
 * is left as it is (the master is saved for its other fields), a changed one is saved like Party Opening. Returns false
 * when nothing was written.
 */
export async function writeMasterOpeningTx(
  tx: any,
  scope: PartyOpeningScope,
  acCode: string,
  heads: PartyOpeningHeads,
  mainUser: string,
): Promise<boolean> {
  const { coCode, lcCode, coYear } = scopeOf(scope);
  const carried: any[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "AC_DATA" WHERE ${opDataWhere} AND ${TYPE_IS_5} AND "BOOK_NAME"=$6 LIMIT 1`,
    coCode,
    lcCode,
    coYear,
    acCode,
    openingDataType(scope.dataType),
    CARRIED_OPENING_BOOK_NAME,
  );
  if (carried.length) {
    const cur: any[] = await tx.$queryRawUnsafe(
      `SELECT coalesce("OP_AMT",0)::float a, "OP_SIGN" s, coalesce("FINE_BAL",0)::float g, "FINE_SIGN" gs,
              coalesce("SL_FINE_BAL",0)::float v, "SL_FINE_SIGN" vs
         FROM "OP_DATA" WHERE ${opDataWhere} AND ${TYPE_IS_5} LIMIT 1`,
      coCode,
      lcCode,
      coYear,
      acCode,
      openingDataType(scope.dataType),
    );
    const c = cur[0];
    const same =
      c &&
      round(c.a, 2) === heads.amount &&
      (heads.amount === 0 || c.s === heads.sign) &&
      round(c.g, 3) === heads.gold &&
      (heads.gold === 0 || c.gs === heads.goldSign) &&
      round(c.v, 3) === heads.silver &&
      (heads.silver === 0 || c.vs === heads.silverSign);
    if (same) return false;
  }
  await writePartyOpeningTx(tx, scope, acCode, heads, mainUser);
  return true;
}

/**
 * The message when an account with a carried opening in any year of the company and location is about to be deleted
 * (Party master, Address master), or null. Deleting it would orphan or drop a balance carried from the closed year.
 */
export async function carriedOpeningDeleteProblemTx(
  tx: any,
  scope: { coCode: string; lcCode?: string },
  acCode: string,
): Promise<string | null> {
  const legs: any[] = await tx.$queryRawUnsafe(
    `SELECT d."CO_YEAR" y FROM "AC_DATA" d
      WHERE d."CO_CODE"=$1 AND d."LC_CODE"=$2 AND d."AC_CODE"=$3 AND d."CO_BOOK"='000' AND d."BOOK_NAME"=$4
      ORDER BY d."CO_YEAR" DESC LIMIT 1`,
    scope.coCode,
    scope.lcCode ?? '01',
    acCode,
    CARRIED_OPENING_BOOK_NAME,
  );
  if (!legs.length) return null;
  const prior: any[] = await tx.$queryRawUnsafe(
    `SELECT max("CO_YEAR") y FROM "YEAR_MAST" WHERE "CO_CODE"=$1 AND "CO_YEAR" < $2`,
    scope.coCode,
    legs[0].y,
  );
  return carriedOpeningMessage(String(prior[0]?.y ?? 'the previous year'));
}

/** The refusal text for a delete of an account that has a carried opening (Party master, Address master). */
export function carriedOpeningMessage(fromYear: string): string {
  return `This opening was carried from ${fromYear}; correct the closing year and run Balance TrFr again`;
}

/** Save (TR_AC_OPBL BtnSave). The party row is locked so two saves of the same party cannot both insert. */
export async function savePartyOpening(
  prisma: any,
  input: SavePartyOpeningInput,
): Promise<PartyOpening> {
  const acCode = String(input.acCode ?? '').trim();
  if (!acCode) throw new PartyOpeningValidationError(DESKTOP_MESSAGES.OPENING_PARTY_REQUIRED);
  const bills = Array.isArray(input.bills) ? openingBills(input.bills) : undefined;
  // MSG_TOT_FILL runs before the save: with bill rows the heads are the grid's totals.
  const heads =
    bills && bills.length ? billHeads(bills) : openingHeads(input as Partial<PartyOpeningHeads>);
  return withTxBudget(prisma, input.scope.tenantId, 'voucher', async (tx: any) => {
    const acName = await partyNameTx(tx, input.scope.coCode, acCode, true);
    if (acName === null) throw new PartyOpeningValidationError(`party ${acCode} does not exist`);
    await assertOpenedVersionTx(tx, input.scope, acCode, input.expectedVersion);
    await writePartyOpeningTx(tx, input.scope, acCode, heads, input.mainUser ?? 'system', bills);
    return {
      acCode,
      acName,
      exists: true,
      ...heads,
      bills: await billsTx(tx, input.scope, acCode),
      billDate: await billDateTx(tx, input.scope),
    };
  });
}

/** The party's OP_DETL rows in grid order (DISPLAY_DATA, TR_AC_OPBL.cs:2584-2610). */
async function billsTx(
  tx: any,
  scope: PartyOpeningScope,
  acCode: string,
): Promise<Required<PartyOpeningBillLine>[]> {
  const { coCode, lcCode, coYear } = scopeOf(scope);
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT "VCH_NO" vch, "VCH_DATE"::date::text dt, "BILL_NO" bill, coalesce("CR_DAYS",0)::float days, "ITM_DESC" descr,
            "ITM_TYPE" it, coalesce("ITM_GWT",0)::float gwt, coalesce("ITM_NWT",0)::float nwt, coalesce("ITM_GHTWT",0)::float ght,
            coalesce("ITM_TOUCH",0)::float touch, coalesce("ITM_WEST",0)::float west, coalesce("ITM_GL_FINE",0)::float gf,
            coalesce("ITM_SL_FINE",0)::float sf, "DM_PCS" pcs, coalesce("DM_WT",0)::float dwt, coalesce("DM_AMT",0)::float damt,
            coalesce("ITM_AMT",0)::float amt, "ITM_SIGN" sg
       FROM "OP_DETL" WHERE ${opDataWhere} AND ${TYPE_IS_5}
      ORDER BY CASE WHEN "SR_NO" ~ '^[0-9]+$' THEN "SR_NO"::int ELSE 0 END, "VCH_NO"`,
    coCode,
    lcCode,
    coYear,
    acCode,
    openingDataType(scope.dataType),
  );
  return rows.map((r) => ({
    vchNo: String(r.vch ?? ''),
    vchDate: r.dt ?? null,
    billNo: String(r.bill ?? ''),
    crDays: Number(r.days),
    itemDesc: String(r.descr ?? ''),
    itType: String(r.it ?? 'A'),
    grossWt: Number(r.gwt),
    netWt: Number(r.nwt),
    ghatWt: Number(r.ght),
    touch: Number(r.touch),
    wastage: Number(r.west),
    goldFine: Number(r.gf),
    silverFine: Number(r.sf),
    dmPcs: Number(r.pcs ?? 0) || 0,
    dmWt: Number(r.dwt),
    dmAmt: Number(r.damt),
    amount: Number(r.amt),
    sign: String(r.sg ?? 'C').toUpperCase() === 'D' ? 'D' : 'C',
  }));
}

async function billDateTx(tx: any, scope: PartyOpeningScope): Promise<string | null> {
  try {
    return (await openingLegDateTx(tx, scope)).toISOString().slice(0, 10);
  } catch {
    return null;
  }
}

/** The party's OP_DATA heads as they are stored, or undefined. */
async function headsRowTx(tx: any, scope: PartyOpeningScope, acCode: string): Promise<any> {
  const { coCode, lcCode, coYear } = scopeOf(scope);
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT coalesce("OP_AMT",0)::float amt, "OP_SIGN" osg, coalesce("FINE_BAL",0)::float g, "FINE_SIGN" gsg,
            coalesce("SL_FINE_BAL",0)::float s, "SL_FINE_SIGN" ssg
       FROM "OP_DATA" WHERE ${opDataWhere} AND ${TYPE_IS_5} LIMIT 1`,
    coCode,
    lcCode,
    coYear,
    acCode,
    openingDataType(scope.dataType),
  );
  return rows[0];
}

/** After the party's lock (partyNameTx): refuse a save or a delete of an opening that changed since it was read. */
async function assertOpenedVersionTx(
  tx: any,
  scope: PartyOpeningScope,
  acCode: string,
  expectedVersion: string | undefined,
): Promise<void> {
  if (expectedVersion === undefined) return;
  const r = await headsRowTx(tx, scope, acCode);
  const now = versionOf({ heads: r ? [r] : [], bills: await billsTx(tx, scope, acCode) });
  if (now !== expectedVersion) throw new VoucherVersionConflictError('opening');
}

/** Read one party's opening (the reload at TR_AC_OPBL.cs:2534-2546). */
export async function getPartyOpening(
  prisma: any,
  scope: PartyOpeningScope,
  acCodeRaw: string,
): Promise<PartyOpening> {
  const acCode = String(acCodeRaw ?? '').trim();
  const { coCode, lcCode, coYear } = scopeOf(scope);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const acName = await partyNameTx(tx, coCode, acCode, false);
    const r = await headsRowTx(tx, scope, acCode);
    const bills = await billsTx(tx, scope, acCode);
    const version = versionOf({ heads: r ? [r] : [], bills });
    const billDate = await billDateTx(tx, scope);
    if (!r)
      return {
        acCode,
        acName,
        exists: false,
        bills,
        billDate,
        version,
        amount: 0,
        sign: 'C',
        gold: 0,
        goldSign: 'C',
        silver: 0,
        silverSign: 'C',
      };
    const stored = (v: unknown): CrDr => (String(v ?? '').toUpperCase() === 'D' ? 'D' : 'C');
    return {
      acCode,
      acName,
      exists: true,
      bills,
      billDate,
      version,
      amount: round(Number(r.amt), 2),
      sign: stored(r.osg),
      gold: round(Number(r.g), 3),
      goldSign: stored(r.gsg),
      silver: round(Number(r.s), 3),
      silverSign: stored(r.ssg),
    };
  });
}

export interface PartyOpeningListRow {
  acCode: string;
  acName: string | null;
  group: string | null;
  cr: number;
  dr: number;
}

/**
 * The screen's opening list (MSG_AC, TR_AC_OPBL.cs:2299-2311): one row per party with a non-zero head of the chosen
 * balance type, Cr and Dr in their own columns, ordered by account group and name.
 */
export async function listPartyOpenings(
  prisma: any,
  scope: PartyOpeningScope,
  balanceType: OpeningBalanceType = 'amount',
): Promise<{
  balanceType: OpeningBalanceType;
  rows: PartyOpeningListRow[];
  totalCr: number;
  totalDr: number;
  /** The day before the year's opening date: row 1's VchDate on a clean screen (MSG_CLEAR :1656, CommPassAdd :1847). */
  billDate: string | null;
}> {
  const column = {
    amount: ['OP_AMT', 'OP_SIGN', 2],
    gold: ['FINE_BAL', 'FINE_SIGN', 3],
    silver: ['SL_FINE_BAL', 'SL_FINE_SIGN', 3],
  }[balanceType] as [string, string, number] | undefined;
  if (!column) throw new PartyOpeningValidationError('balance type must be amount, gold or silver');
  const [value, sign, places] = column;
  const { coCode, lcCode, coYear } = scopeOf(scope);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT a."AC_CODE" ac, m."AC_NAME" nm, m."AC_GR" gr,
              CASE WHEN a."${sign}"='C' THEN coalesce(a."${value}",0) ELSE 0 END::float cr,
              CASE WHEN a."${sign}"='D' THEN coalesce(a."${value}",0) ELSE 0 END::float dr
         FROM "OP_DATA" a LEFT JOIN "AC_MAST" m ON m."CO_CODE"=a."CO_CODE" AND m."AC_CODE"=a."AC_CODE"
        WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."CO_YEAR"=$3 AND a."CO_BOOK"='${OPENING_BOOK}'
          AND ${rowDataTypeSql('a."DATA_TYPE"')}=$4 AND coalesce(a."${value}",0)<>0
        ORDER BY m."AC_GR", m."AC_NAME", a."AC_CODE"`,
      coCode,
      lcCode,
      coYear,
      openingDataType(scope.dataType),
    );
    const out = rows.map((r) => ({
      acCode: String(r.ac),
      acName: r.nm ?? null,
      group: r.gr ?? null,
      cr: round(Number(r.cr), places),
      dr: round(Number(r.dr), places),
    }));
    // A footer is the exact decimal total of the rows shown, rounded once (engineering-standards section 4).
    const side = (key: 'cr' | 'dr') => out.map((r) => r[key]);
    return {
      balanceType,
      rows: out,
      totalCr: sumRounded(side('cr'), places),
      totalDr: sumRounded(side('dr'), places),
      billDate: await billDateTx(tx, scope),
    };
  });
}

/**
 * Delete (TR_AC_OPBL BtnDelete, :2856-2885): two DELETE_DATA rows (amount and gold as SR_NO 0, silver as SR_NO 1 when the
 * party has silver), then the party's OP_DATA, OP_DETL and '000' AC_DATA rows. Answers `deleted: false` when the party
 * has no opening.
 */
export async function deletePartyOpening(
  prisma: any,
  scope: PartyOpeningScope,
  acCodeRaw: string,
  deleteUser: string,
  expectedVersion?: string,
): Promise<{ deleted: boolean }> {
  const acCode = String(acCodeRaw ?? '').trim();
  if (!acCode) throw new PartyOpeningValidationError(DESKTOP_MESSAGES.OPENING_ACCOUNT_REQUIRED);
  const { coCode, lcCode, coYear } = scopeOf(scope);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    await partyNameTx(tx, coCode, acCode, true);
    await assertOpenedVersionTx(tx, scope, acCode, expectedVersion);
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT a."VCH_NO" vch, a."MAIN_USER" mu, m."AC_NAME" nm,
              a."OP_SIGN" osg, coalesce(a."OP_AMT",0)::float amt, a."FINE_SIGN" gsg, coalesce(a."FINE_BAL",0)::float g,
              a."SL_FINE_SIGN" ssg, coalesce(a."SL_FINE_BAL",0)::float s
         FROM "OP_DATA" a LEFT JOIN "AC_MAST" m ON m."CO_CODE"=a."CO_CODE" AND m."AC_CODE"=a."AC_CODE"
        WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."CO_YEAR"=$3 AND a."CO_BOOK"='${OPENING_BOOK}'
          AND a."AC_CODE"=$4 AND ${rowDataTypeSql('a."DATA_TYPE"')}=$5`,
      coCode,
      lcCode,
      coYear,
      acCode,
      openingDataType(scope.dataType),
    );
    if (!rows.length) return { deleted: false };
    const legDate = await openingLegDateTx(tx, scope);
    const opDate = new Date(legDate);
    opDate.setUTCDate(opDate.getUTCDate() + 1);
    const now = businessNow();
    for (const r of rows) {
      const audit = (
        srNo: number,
        fineType: string,
        money: { dr: number; cr: number },
        fine: { dr: number; cr: number },
      ) =>
        insertRowTx(tx, 'DELETE_DATA', scope.tenantId, {
          CO_CODE: coCode,
          LC_CODE: lcCode,
          CO_YEAR: coYear,
          CO_BOOK: OPENING_BOOK,
          VCH_NO: r.vch,
          SR_NO: srNo,
          VCH_DATE: opDate,
          DELETE_DATE: now,
          VCH_TYPE: 'OPBAL',
          VCH_TIME: opDate,
          DELETE_TIME: now,
          BOOK_NAME: 'Ac OpBal',
          AC_CODE: acCode,
          AC_NAME: r.nm ?? '',
          VCH_VAL_DR: money.dr,
          VCH_VAL_CR: money.cr,
          FINE_TYPE: fineType,
          VCH_FINE_DR: fine.dr,
          VCH_FINE_CR: fine.cr,
          HD_VCH_NO: r.vch,
          MAIN_USER: r.mu ?? '',
          DELETE_USER: deleteUser,
          VCH_DESC: '',
        });
      const side = (sign: unknown, v: number) =>
        String(sign ?? '').toUpperCase() === 'D'
          ? { dr: v, cr: 0 }
          : String(sign ?? '').toUpperCase() === 'C'
            ? { dr: 0, cr: v }
            : { dr: 0, cr: 0 };
      await audit(
        0,
        Number(r.g) !== 0 ? 'G' : 'A',
        side(r.osg, Number(r.amt)),
        side(r.gsg, Number(r.g)),
      );
      if (Number(r.s) !== 0) await audit(1, 'S', { dr: 0, cr: 0 }, side(r.ssg, Number(r.s)));
    }
    await tx.$executeRawUnsafe(
      `DELETE FROM "OP_DATA" WHERE ${opDataWhere} AND ${TYPE_IS_5}`,
      coCode,
      lcCode,
      coYear,
      acCode,
      openingDataType(scope.dataType),
    );
    await tx.$executeRawUnsafe(
      `DELETE FROM "OP_DETL" WHERE ${opDataWhere} AND ${TYPE_IS_5}`,
      coCode,
      lcCode,
      coYear,
      acCode,
      openingDataType(scope.dataType),
    );
    await replaceLegsTx(tx, scope, acCode, null, deleteUser);
    return { deleted: true };
  });
}
