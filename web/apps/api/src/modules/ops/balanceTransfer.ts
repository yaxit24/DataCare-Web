import { decimalCellTextIN, toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { insertRowTx } from '../posting/posting.js';
import { openingLegs } from '../finance/partyOpening.js';
import {
  CARRIED_OPENING_BOOK_NAME,
  OPENING_CORRECTION_BOOK_NAME,
} from '../shared/carriedOpening.js';
import { STOCK_CORRECTION_BOOK_NAME, yearStockRowsSql } from '../shared/carriedStock.js';
import { businessToday } from '../shared/businessClock.js';
import { isPartySql } from '../shared/partyAccounts.js';
import {
  acOpeningHeads,
  dayBefore,
  itemOpeningFigures,
  nextYearOf,
  type AcOpeningHeads,
  type YearRow,
} from './balanceTransferRules.js';
import { itemAverageTouchTx } from './balanceTransferAverage.js';
import {
  openApprovalLines,
  openBills,
  openOrders,
  openLots,
  pendingOrnamentBills,
  tagsInStock,
} from './balanceTransferSelect.js';

/**
 * Company → Balance TrFr (desktop BtmSchm, MDI_FORM.cs:7431-7433): carries the closing balances of the current year
 * into the next year, one button per dataset. Lite has five datasets (orchestration/work/WP-23/study.md, button table):
 * Ac Balance and Item Stock are written here. Tag Stock, Sales Order and Approval are implicit in the web (Q1 and Q8,
 * decided 2026-11-22 by the architect, owner may override): the web keeps every year in one database, and its tag
 * stock, open orders and open approvals already read every year (stockSql.ts barTagAvailableSql, the order and approval
 * open queries), so what is open at the closing date is open in the next year without a copy. Those three buttons run
 * the desktop selection for the closing year, write nothing and report how many remain open (confirmImplicitCarry).
 * A copy, as the desktop writes it, would count each tag, order and approval twice. Bill Os Trfr (G207) is implicit for
 * the same reason: the open bills' rows keep their own year in the one database, and the reader the desktop's copy feeds
 * (the bill-to-bill open-bill list, TR_BILL_TO.cs:5102, no year filter) is listOpenBills, which reads every year. Bill
 * Orna Isu (G208) too: its bills keep their year and ORNA_ISU flag, and a copy of SL_DATA would count each sale twice.
 * And Item Lot Trfr (G209): the lot helps read LOT_DETL of every year (stockAdjustLots, as TR_TAG_CAN.cs:4094-4098), so a
 * copied opening would add a lot's pieces again.
 *
 * Desktop rules kept: the source rows, grouping, metal, skip and rounding rules of each dataset; a run deletes and
 * rewrites its dataset, so a second run replaces and never doubles (BtmSchm.cs:2764, :2932).
 * Desktop weaknesses not ported (study §Desktop weaknesses): the deletes are scoped to the target year (the desktop
 * deletes every year of the company and location); a run is one transaction under an advisory lock (the desktop
 * auto-commits each statement and can leave half a carry); the closing year is never written (the desktop updates
 * AC_MAST.AC_MAIN_GR, AC_DATA.DATA_TYPE and ITEM_MAST.AVG_* first; the web computes the same values without writing);
 * the target year is the first later YEAR_MAST year computed by the server, never free text.
 */

export const BT_MESSAGES = {
  CONFIRM: 'Are You Sure To Data Transfer to Next Year ?',
  COMPLETE: 'Process Are Complete....',
  NO_YEAR: 'There Are Not Found New Year Please Creat New Year And Try....',
  /**
   * Bill Orna Isu shows no message box (BtnBillOrnaIsu_Click, BtmSchm.cs:4987-5012); the only text its run shows is the
   * step caption in the title label (:4995), so the web answers with that caption.
   */
  ORNA_ISU_CAPTION: 'Orna Isu Panding',
} as const;

export type BalanceTransferDataset =
  | 'ac-balance'
  | 'item-stock'
  | 'tag-stock'
  | 'sales-order'
  | 'approval'
  | 'bill-os'
  | 'bill-orna-isu'
  | 'item-lot';

export interface BalanceTransferScope {
  tenantId: string;
  coCode: string;
  lcCode?: string;
  /** The session year: the year being closed. */
  coYear?: string;
  /** The session's data type (A, B or C = All), for the selections the desktop filters by it (Item Lot, BtmSchm.cs:5419). */
  dataType?: string;
}

export class BalanceTransferValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BalanceTransferValidationError';
  }
}

export interface BalanceTransferContext {
  fromYear: string;
  /** The Transfer Year, or null when YEAR_MAST has no later year. */
  toYear: string | null;
  /** The Transfer Year's opening date. */
  opDate: string | null;
  /** The closing date of the year being closed. */
  clDate: string | null;
  /** The desktop's no-year message when there is no Transfer Year. */
  message: string | null;
}

export interface BalanceTransferResult {
  dataset: BalanceTransferDataset;
  fromYear: string;
  toYear: string;
  /** Rows written into the Transfer Year. */
  rows: number;
  message: string;
  /** U494: Ac Balance only, the parties whose balance was not carried, with name and balance. */
  leftBehind?: string[];
}

const lcOf = (s: BalanceTransferScope) => s.lcCode ?? '01';

/** The company's years with their dates. */
export async function yearsTx(tx: any, coCode: string): Promise<YearRow[]> {
  const rows: any[] = await tx.$queryRawUnsafe(
    `SELECT "CO_YEAR" y, "OP_DATE"::text op, "CL_DATE"::text cl FROM "YEAR_MAST" WHERE "CO_CODE"=$1`,
    coCode,
  );
  return rows
    .filter((r) => String(r.y ?? '').trim() !== '')
    .map((r) => ({
      coYear: String(r.y).trim(),
      opDate: toIsoDate(r.op) || null,
      clDate: toIsoDate(r.cl) || null,
    }));
}

async function contextTx(tx: any, scope: BalanceTransferScope): Promise<BalanceTransferContext> {
  const fromYear = String(scope.coYear ?? '').trim();
  const years = await yearsTx(tx, scope.coCode);
  const current = years.find((y) => y.coYear === fromYear) ?? null;
  const next = fromYear ? nextYearOf(years, fromYear) : null;
  return {
    fromYear,
    toYear: next?.coYear ?? null,
    opDate: next?.opDate ?? null,
    clDate: current?.clDate ?? null,
    message: next ? null : BT_MESSAGES.NO_YEAR,
  };
}

/** What the screen shows on load (BtmSchm_Load / Activated, BtmSchm.cs:2085-2145). Read-only. */
export function balanceTransferContext(
  prisma: any,
  scope: BalanceTransferScope,
): Promise<BalanceTransferContext> {
  return withTxBudget(prisma, scope.tenantId, 'read', (tx: any) => contextTx(tx, scope));
}

interface CheckedTarget {
  fromYear: string;
  toYear: string;
  opDate: string;
  clDate: string;
}

/**
 * The server decides the Transfer Year; the request must name that same year. An empty, current, earlier, unknown or
 * later-than-next year is refused (cases.md invalid.server-refuses-no-year); with no later year the refusal is the
 * desktop text.
 */
async function checkTargetTx(
  tx: any,
  scope: BalanceTransferScope,
  requested: unknown,
): Promise<CheckedTarget> {
  const ctx = await contextTx(tx, scope);
  if (!ctx.fromYear) throw new BalanceTransferValidationError('Select the company year first.');
  if (!ctx.toYear) throw new BalanceTransferValidationError(BT_MESSAGES.NO_YEAR);
  const toYear = String(requested ?? '').trim();
  if (toYear !== ctx.toYear)
    throw new BalanceTransferValidationError(
      `Transfer Year must be ${ctx.toYear}, the year after ${ctx.fromYear}.`,
    );
  if (!ctx.clDate)
    throw new BalanceTransferValidationError(`Year ${ctx.fromYear} has no closing date.`);
  if (!ctx.opDate)
    throw new BalanceTransferValidationError(`Year ${ctx.toYear} has no opening date.`);
  return { fromYear: ctx.fromYear, toYear, opDate: ctx.opDate, clDate: ctx.clDate };
}

/** One run of one dataset at a time per company, location and Transfer Year (cases.md concurrency.same-button-twice). */
export async function lockTx(
  tx: any,
  scope: BalanceTransferScope,
  toYear: string,
  dataset: BalanceTransferDataset,
) {
  await tx.$executeRawUnsafe(
    `SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`,
    `BALANCE_TRFR:${scope.tenantId}:${scope.coCode}:${lcOf(scope)}:${toYear}:${dataset}`,
  );
}

export interface BalanceTransferInput {
  toYear: unknown;
  mainUser: string;
}

/** The Party Opening writer's hand-keyed legs (TR_AC_OPBL via AcOp_Ledr); a carry replaces them with its own. */
const PARTY_OPENING_LEG_BOOK_NAME = 'TR_AC_OPBL';

/** The party test (`AC_MAIN_GR < '3'`, group first) now lives in shared/partyAccounts.ts, where the ledger reads it too. */
export { isPartySql };

/** The years a party carry runs between, with the closing date and the Transfer Year's opening date. */
export interface CarryTarget {
  fromYear: string;
  toYear: string;
  clDate: string;
  opDate: string;
}

/** One account's closing sums of one data type, before acOpeningHeads rounds and signs them. */
export interface ClosingSums {
  ac: string;
  dt: string;
  money: string;
  gold: string;
  silver: string;
}

/** The closing sums of the year being closed (Rtl_AcOpbl, BtmSchm.cs:2709) for the accounts the condition on `a` keeps; also ΣDR and ΣCR (`dr`, `cr`) for Year-End Close's preview. */
export async function closingSumsTx(
  tx: any,
  scope: BalanceTransferScope,
  target: Pick<CarryTarget, 'fromYear' | 'clDate'>,
  accounts: string,
): Promise<ClosingSums[]> {
  return tx.$queryRawUnsafe(
    `SELECT a."AC_CODE" ac,
            coalesce(NULLIF(a."DATA_TYPE",''),'A') dt,
            coalesce(sum(coalesce(a."CR_AMT",0) - coalesce(a."DR_AMT",0)),0)::text money, coalesce(sum(coalesce(a."DR_AMT",0)),0)::text dr, coalesce(sum(coalesce(a."CR_AMT",0)),0)::text cr,
            coalesce(sum(CASE WHEN a."IT_TYPE"='G' THEN CASE WHEN a."SIGN"='+' THEN coalesce(a."FINE_WT",0) ELSE -coalesce(a."FINE_WT",0) END ELSE 0 END),0)::text gold,
            coalesce(sum(CASE WHEN a."IT_TYPE"='S' THEN CASE WHEN a."SIGN"='+' THEN coalesce(a."FINE_WT",0) ELSE -coalesce(a."FINE_WT",0) END ELSE 0 END),0)::text silver
       FROM "AC_DATA" a
      WHERE a."CO_CODE"=$1 AND a."LC_CODE"=$2 AND a."CO_YEAR"=$3 AND a."VCH_DATE" <= $4::date
        AND coalesce(a."AC_CODE",'') <> '' AND ${accounts}
      GROUP BY a."AC_CODE", coalesce(NULLIF(a."DATA_TYPE",''),'A')
      ORDER BY a."AC_CODE", 2`,
    scope.coCode,
    lcOf(scope),
    target.fromYear,
    target.clDate,
  );
}

/**
 * The one writer of party openings for a Transfer Year and location, used by Balance TrFr (Ac Balance) and by
 * Year-End Close (WP-23, decided 2026-11-22 by the architect, owner may override), so the two never both write one.
 *
 * Rtl_AcOpbl (BtmSchm.cs:2759-2812): parties, company and location, the closed year up to its closing date; one OP_DATA
 * row per AC_CODE and DATA_TYPE (blank = 'A', :2765); money Σ(CR − DR), gold and silver Σ ±FINE_WT by IT_TYPE; rounding,
 * zero-skip and signs by acOpeningHeads. The Transfer Year's OP_DATA of the location is replaced (target year only).
 *
 * Each row gets the Party Opening legs (Ac_Ledr.cs:9-28) marked as a carried opening (BOOK_NAME 'BAL TRFR',
 * shared/carriedOpening.ts): the year-scoped readers (Party Opening, trial balance, the voucher screens' balance) read
 * them; the cross-year readers (Account Ledger and the others) exclude them, because they already sum the closed
 * year's history. Replaced before writing: the hand-keyed party legs (TR_AC_OPBL), every carried leg of a party with the
 * correction the shop made to it (as the desktop's new carry replaces an edited opening, BtmSchm.cs:2764), and
 * the legacy Year-End Close legs of a party (ACOP / 'OPENING' / voucher '1').
 */
export async function carryPartiesTx(
  tx: any,
  scope: BalanceTransferScope,
  target: CarryTarget,
  mainUser: string,
): Promise<number> {
  const lc = lcOf(scope);
  const groups = await closingSumsTx(tx, scope, target, isPartySql('a'));
  // Replace only what the carry owns (architect, 2026-11-22, owner may override; the desktop deletes every opening of
  // the year first, BtmSchm.cs:2764): the earlier carried rows of the location (their legs carry 'BAL TRFR'), and the
  // hand-keyed opening of an account the carry now writes. A hand-keyed opening of a party with no closing-year
  // balance stays.
  const written = groups
    .map((g) => ({ g, heads: acOpeningHeads({ money: g.money, gold: g.gold, silver: g.silver }) }))
    .filter((x) => x.heads !== null);
  const keys = written.map((x) => `${String(x.g.ac)}|${String(x.g.dt)}`);
  await tx.$executeRawUnsafe(
    `DELETE FROM "OP_DATA" o
      WHERE o."CO_CODE"=$1 AND o."LC_CODE"=$2 AND o."CO_YEAR"=$3
        AND (o."AC_CODE" || '|' || coalesce(NULLIF(o."DATA_TYPE",''),'A') = ANY($4::text[])
             OR EXISTS (SELECT 1 FROM "AC_DATA" d
                         WHERE d."CO_CODE"=o."CO_CODE" AND d."LC_CODE"=o."LC_CODE" AND d."CO_YEAR"=o."CO_YEAR"
                           AND d."CO_BOOK"='000' AND d."AC_CODE"=o."AC_CODE"
                           AND coalesce(NULLIF(d."DATA_TYPE",''),'A')=coalesce(NULLIF(o."DATA_TYPE",''),'A')
                           AND d."BOOK_NAME"=$5))`,
    scope.coCode,
    lc,
    target.toYear,
    keys,
    CARRIED_OPENING_BOOK_NAME,
  );
  await tx.$executeRawUnsafe(
    `DELETE FROM "AC_DATA" d WHERE d."CO_CODE"=$1 AND d."LC_CODE"=$2 AND d."CO_YEAR"=$3 AND d."CO_BOOK"='000'
        AND ((d."BOOK_NAME"=$4 AND d."AC_CODE" || '|' || coalesce(NULLIF(d."DATA_TYPE",''),'A') = ANY($6::text[]))
             OR (${isPartySql('d')}
                 AND (d."BOOK_NAME" IN ($5,$7) OR (d."VCH_TYPE"='ACOP' AND d."BOOK_NAME"='OPENING' AND d."VCH_NO"='1'))))`,
    scope.coCode,
    lc,
    target.toYear,
    PARTY_OPENING_LEG_BOOK_NAME,
    CARRIED_OPENING_BOOK_NAME,
    keys,
    OPENING_CORRECTION_BOOK_NAME,
  );
  const legDate = new Date(`${dayBefore(target.opDate)}T00:00:00.000Z`);
  const user = mainUser.slice(0, 15);
  const toScope = {
    tenantId: scope.tenantId,
    coCode: scope.coCode,
    lcCode: lc,
    coYear: target.toYear,
  };
  let rows = 0;
  for (const { g, heads: h } of written) {
    const heads = h!;
    const acCode = String(g.ac);
    const dataType = String(g.dt);
    await insertRowTx(tx, 'OP_DATA', scope.tenantId, {
      CO_CODE: scope.coCode,
      LC_CODE: lc,
      CO_YEAR: target.toYear,
      CO_BOOK: '000',
      VCH_NO: '00000',
      AC_CODE: acCode,
      OP_AMT: heads.amount,
      OP_SIGN: heads.sign,
      FINE_BAL: heads.gold,
      FINE_SIGN: heads.goldSign,
      SL_FINE_BAL: heads.silver,
      SL_FINE_SIGN: heads.silverSign,
      DATA_TYPE: dataType,
      MAIN_USER: user,
      ADD_USER: '',
      ADD_DATE: null,
      DATA_TRFR: 'Y',
    });
    for (const leg of openingLegs(toScope, acCode, heads, legDate, user, dataType))
      await insertRowTx(tx, 'AC_DATA', scope.tenantId, {
        ...leg,
        BOOK_NAME: CARRIED_OPENING_BOOK_NAME,
      });
    rows += 1;
  }
  return rows;
}

/** An opening's heads in words: `12,960.00 Dr, 1.000 Cr gold`; `nil` when there is none. */
export function headsText(h: AcOpeningHeads | null): string {
  if (!h) return 'nil';
  return [
    h.amount ? `${decimalCellTextIN(h.amount, 2)} ${h.sign}r` : '',
    h.gold ? `${h.gold.toFixed(3)} ${h.goldSign}r gold` : '',
    h.silver ? `${h.silver.toFixed(3)} ${h.silverSign}r silver` : '',
  ]
    .filter(Boolean)
    .join(', ');
}

/**
 * B324: ledger rows of the closing year whose code has no account in Party Master, with a balance to lose. The desktop
 * leaves them out without a word (`LEFT JOIN AC_MAST ... B.AC_MAIN_GR < '3'`, BtmSchm.cs:2709: no account, no group, no
 * row); the web stops before it writes anything and names them (desktop-adaptations.md "Year change: C14").
 */
async function refuseCodesWithoutAccountTx(
  tx: any,
  scope: BalanceTransferScope,
  target: CarryTarget,
): Promise<void> {
  const groups = await closingSumsTx(
    tx,
    scope,
    target,
    `NOT EXISTS (SELECT 1 FROM "AC_MAST" m WHERE m."CO_CODE"=a."CO_CODE" AND m."AC_CODE"=a."AC_CODE")`,
  );
  const lost = groups.flatMap((g) => {
    const heads = acOpeningHeads(g);
    return heads ? [`${g.ac} (${headsText(heads)})`] : [];
  });
  if (lost.length)
    throw new BalanceTransferValidationError(
      `No account in Party Master for ${lost.join(', ')}. Nothing was transferred. Create the account and press Ac Balence again.`,
    );
}

/**
 * U494 (decided by the Mac, 1 Jan 2027): the accounts the carry leaves behind although they are the party of a sale, a
 * purchase or an order of the closing year and have a balance. Their group is not a party's (`AC_MAIN_GR < '3'`,
 * BtmSchm.cs:2709), so the desktop drops the balance without a word. What is carried stays as it is.
 */
async function partiesLeftBehindTx(
  tx: any,
  scope: BalanceTransferScope,
  target: CarryTarget,
): Promise<string[]> {
  const billed = ['SL_DATA', 'PR_DATA', 'SL_ORD_DATA']
    .map(
      (table) =>
        `SELECT v."AC_CODE" FROM "${table}" v WHERE v."CO_CODE"=$1 AND v."LC_CODE"=$2 AND v."CO_YEAR"=$3`,
    )
    .join(' UNION ALL ');
  const groups = await closingSumsTx(
    tx,
    scope,
    target,
    `NOT ${isPartySql('a')} AND a."AC_CODE" IN (${billed})`,
  );
  const left = groups.flatMap((g) => {
    const heads = acOpeningHeads(g);
    return heads ? [{ ac: g.ac, text: headsText(heads) }] : [];
  });
  if (!left.length) return [];
  const names: Array<{ ac: string; name: string }> = await tx.$queryRawUnsafe(
    `SELECT "AC_CODE" ac,coalesce("AC_NAME",'') name FROM "AC_MAST" WHERE "CO_CODE"=$1 AND "AC_CODE"=ANY($2::text[])`,
    scope.coCode,
    left.map((l) => l.ac),
  );
  const nameOf = new Map(names.map((r) => [r.ac, r.name.trim()]));
  return left.map((l) => `${nameOf.get(l.ac) || l.ac} (${l.text})`);
}

/** Ac Balance (BtnAcBalence, BtmSchm.cs:2724-2758): the Transfer Year is checked, then the party carry runs. */
export async function carryAcBalance(
  prisma: any,
  scope: BalanceTransferScope,
  input: BalanceTransferInput,
): Promise<BalanceTransferResult> {
  return withTxBudget(prisma, scope.tenantId, 'heavy', async (tx: any) => {
    const target = await checkTargetTx(tx, scope, input.toYear);
    await lockTx(tx, scope, target.toYear, 'ac-balance');
    await refuseCodesWithoutAccountTx(tx, scope, target);
    const rows = await carryPartiesTx(tx, scope, target, input.mainUser);
    return {
      dataset: 'ac-balance' as const,
      fromYear: target.fromYear,
      toYear: target.toYear,
      rows,
      message: BT_MESSAGES.COMPLETE,
      leftBehind: await partiesLeftBehindTx(tx, scope, target),
    };
  });
}

/**
 * Item Stock (BtnItmStk, BtmSchm.cs:2921-3002). Untagged MAIN_STOCK (TAG_NO 'N', blank or NULL) of the company,
 * location and year being closed, up to its closing date, per item, ordered GR_CODE then IT_CODE; touch is the item's
 * average touch as DC_Main.AvgTouch leaves it in ITEM_MAST.AVG_TOUCH, which the desktop recomputes just before the carry
 * (BtmSchm.cs:2931). The web computes it the same way without writing the closing year and never reads the stored column,
 * which no screen writes (G42, balanceTransferAverage.ts: the purchases' weighted touch, or the company's net-weight or
 * group branch, or none for Amount Wise). The Transfer Year's ITM_OPBL is replaced:
 * book '000', VCH_NO = the item type, SR_NO = the query row + 1 (skipped rows keep their number), rate, labour, other
 * and diamond 0, DATA_TRFR 'Y', DATA_TYPE 'A'. The web's Item Opening screen reads these rows. No cross-year stock reader
 * adds ITM_OPBL: stock is MAIN_STOCK of every year (stock.ts onHandNet), so the closing balance already continues into
 * the next year and the carry changes no balance (Q9, decided 2026-11-22 by the architect, owner may override). The
 * Stock Report, which reads one year, adds the carried rows as the year's opening (shared/carriedStock.ts).
 *
 * The closing is the closed year's stock as that report shows it: its MAIN_STOCK rows and, when the year itself opened
 * with a carry, those carried rows too. The desktop has the latter as ITOBL rows in the closed year's database
 * (Ac_Stock.cs:11-17), which is why its next carry includes them (B125).
 */
export async function carryItemStock(
  prisma: any,
  scope: BalanceTransferScope,
  input: BalanceTransferInput,
): Promise<BalanceTransferResult> {
  return withTxBudget(prisma, scope.tenantId, 'heavy', async (tx: any) => {
    const target = await checkTargetTx(tx, scope, input.toYear);
    await lockTx(tx, scope, target.toYear, 'item-stock');
    const lc = lcOf(scope);
    const signed = (c: string) => `CASE WHEN a."ITM_SIGN"='+' THEN ${c} ELSE -(${c}) END`;
    // G42: AvgTouch's touch of every item, as of the day the carry runs (the desktop's MsSysDate).
    const touches = await itemAverageTouchTx(tx, {
      tenantId: scope.tenantId,
      coCode: scope.coCode,
      lcCode: lc,
      fromYear: target.fromYear,
      asOf: businessToday(),
    });
    // $1 tenant, $2 company, $3 location, $4 the closing year, $5 its closing date.
    const closingRows = yearStockRowsSql(
      { tenant: '$1', company: '$2', location: '$3', year: '$4' },
      { tags: false },
    );
    const groups: any[] = await tx.$queryRawUnsafe(
      `SELECT a."IT_CODE" it, max(b."IT_TYPE") ty,
              coalesce(sum(${signed('coalesce(a."ITM_PCS",0)')}),0)::text pcs,
              coalesce(sum(${signed('coalesce(a."ITM_GWT",0)')}),0)::text gross,
              coalesce(sum(${signed('coalesce(a."ITM_NWT",0)')}),0)::text net,
              coalesce(sum(${signed('coalesce(a."ITM_PCS",0) * coalesce(b."ITEM_RATE",0)')}),0)::text amt
         FROM ${closingRows} a
         LEFT JOIN "ITEM_MAST" b ON b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
        WHERE a."VCH_DATE" <= $5::date
          AND coalesce(a."IT_CODE",'') <> '' AND (a."TAG_NO"='N' OR a."TAG_NO"='' OR a."TAG_NO" IS NULL)
        GROUP BY a."IT_CODE", b."GR_CODE"
        ORDER BY b."GR_CODE", a."IT_CODE"`,
      scope.tenantId,
      scope.coCode,
      lc,
      target.fromYear,
      target.clDate,
    );
    // Replace only what the carry owns (architect, 2026-11-22, owner may override; the desktop deletes every ITM_OPBL
    // row of the year first, BtmSchm.cs:2932): the earlier carried rows of the location (CARRIED_FROM set, book '000'),
    // with every correction the shop made to one, and the hand-keyed book-'000' opening of an item the carry now writes, with that opening's ITOBL stock and
    // other-detail rows (stock/itemOpening.ts deleteTypeTx). Openings on other books, and of items with no closing-year
    // stock, stay.
    const figures = groups.map((g) => ({
      g,
      f: itemOpeningFigures({
        itCode: String(g.it),
        itType: g.ty ?? null,
        pcs: g.pcs,
        gross: g.gross,
        net: g.net,
        amount: g.amt,
        touch: touches.get(String(g.it)) ?? 0,
      }),
    }));
    const items = figures.filter((x) => x.f !== null).map((x) => String(x.g.it));
    // The three deletes are type-blind on purpose and together: the carry sums every data type's closing stock into
    // one 'A' row (BtmSchm.cs:2921-3002 has no DATA_TYPE filter and deletes every ITM_OPBL row of the location,
    // :2932), so it replaces an item's hand-keyed opening of either type with that opening's ITOBL stock and
    // other-detail rows (DM_DATA.DATA_TYPE, migration 20261126100000); nothing of B is left orphaned.
    const yearWhere = `"CO_CODE"=$1 AND "LC_CODE"=$2 AND "CO_YEAR"=$3 AND "CO_BOOK"='000'`;
    for (const sql of [
      `DELETE FROM "MAIN_STOCK" WHERE ${yearWhere} AND "VCH_TYPE"='ITOBL'
         AND ("BOOK_NAME"='${STOCK_CORRECTION_BOOK_NAME}' OR "IT_CODE" = ANY($4::text[]))`,
      `DELETE FROM "DM_DATA" WHERE ${yearWhere} AND "BOOK_NAME"='ITOBL' AND "IT_CODE" = ANY($4::text[])`,
      `DELETE FROM "ITM_OPBL" WHERE ${yearWhere} AND ("CARRIED_FROM" IS NOT NULL OR "IT_CODE" = ANY($4::text[]))`,
    ])
      await tx.$executeRawUnsafe(sql, scope.coCode, lc, target.toYear, items);
    let rows = 0;
    for (const [index, { g, f }] of figures.entries()) {
      if (!f) continue;
      await insertRowTx(tx, 'ITM_OPBL', scope.tenantId, {
        CO_CODE: scope.coCode,
        LC_CODE: lc,
        CO_YEAR: target.toYear,
        CO_BOOK: '000',
        IT_CODE: String(g.it),
        VCH_NO: String(g.ty ?? ''),
        SR_NO: index + 1,
        ITM_PCS: f.pcs,
        ITM_GWT: f.gross,
        ITM_NWT: f.net,
        ITM_TOUCH: f.touch,
        ITM_FINE: f.fine,
        ITM_RATE: 0,
        ITM_AMT: f.amount,
        LBR_AMT: 0,
        OTH_AMT: 0,
        NET_AMT: f.amount,
        DM_WT: 0,
        DM_RATE: 0,
        DM_AMT: 0,
        MAIN_USER: input.mainUser.slice(0, 15),
        LBR_RATE: 0,
        DATA_TRFR: 'Y',
        DATA_TYPE: 'A',
        // Marks the row as carried: stock already holds it through the closed year's MAIN_STOCK, so no reader adds it
        // and Item Opening Save posts no stock leg for it.
        CARRIED_FROM: target.fromYear,
      });
      rows += 1;
    }
    return {
      dataset: 'item-stock' as const,
      fromYear: target.fromYear,
      toYear: target.toYear,
      rows,
      message: BT_MESSAGES.COMPLETE,
    };
  });
}

export type ImplicitDataset =
  'tag-stock' | 'sales-order' | 'approval' | 'bill-os' | 'bill-orna-isu' | 'item-lot';

export interface ImplicitCarryResult extends BalanceTransferResult {
  /**
   * Tags in stock / open orders / open approval lines / bills still owed / bills whose ornament is not yet issued / lots
   * with pieces left at the closing date, which stay open in the next year.
   */
  open: number;
}

/**
 * Tag Stock, Sales Order, Approval, Bill Os Trfr, Bill Orna Isu and Item Lot Trfr (BtmSchm.cs:2169, :3003, :4116, :4651,
 * :4987, :5415): the Transfer Year is checked as for the other buttons, the desktop selection runs for the closing year
 * (balanceTransferSelect.ts), nothing is written, and the answer is the count that remains open in the next year with the
 * desktop completion text (Bill Os: :4849; Item Lot: :5443; Bill Orna Isu has none, so its caption, :4995). Pressing it
 * twice changes nothing.
 */
export async function confirmImplicitCarry(
  prisma: any,
  scope: BalanceTransferScope,
  dataset: ImplicitDataset,
  input: BalanceTransferInput,
): Promise<ImplicitCarryResult> {
  const target = await withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
    checkTargetTx(tx, scope, input.toYear),
  );
  const selection = { ...scope, coYear: target.fromYear, clDate: target.clDate };
  const select: Record<ImplicitDataset, (p: any, s: typeof selection) => Promise<unknown[]>> = {
    'tag-stock': tagsInStock,
    'sales-order': openOrders,
    approval: openApprovalLines,
    'bill-os': openBills,
    'bill-orna-isu': pendingOrnamentBills,
    'item-lot': openLots,
  };
  const open = (await select[dataset](prisma, selection)).length;
  return {
    dataset,
    fromYear: target.fromYear,
    toYear: target.toYear,
    rows: 0,
    open,
    message: dataset === 'bill-orna-isu' ? BT_MESSAGES.ORNA_ISU_CAPTION : BT_MESSAGES.COMPLETE,
  };
}
