import { codeNotInCompanyTx } from '../shared/codesInCompany.js';
import { contraTyped, round, toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { businessDate, voucherDate } from '../shared/businessClock.js';
import { buildJournalRojmel } from '../shared/rojmel.js';
import { DESKTOP_MESSAGES } from '../shared/desktopMessages.js';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';
import {
  postVoucherTx,
  reverseVoucherTx,
  assertBalanced,
  assertPeriodOpen,
  type PostInput,
} from '../posting/posting.js';
import {
  assertVoucherVersionTx,
  requiredVersion,
  versionKeyOf,
  voucherVersionTx,
} from '../vouchers/version.js';
import {
  completeFinanceScope,
  configuredBookTx,
  createIdentityTx,
  editIdentityTx,
  financeEmployeeTx,
  insertDesktopDeleteAuditTx,
  insertHiddenIdentityTx,
  replaceWriteSetTx,
  requireBookFamily,
  text,
  voucherKey,
  type VoucherIdentity,
  assertFinanceVoucherDateTx,
  FinanceLifecycleValidationError,
} from './lifecycle.js';
import { contraGridIsEmptied, FinanceValidationError } from './gridLines.js';
import type { FinanceResult } from './cashBank.js';
import { captureClearingTx, dropClearingTx, restoreClearingTx } from './contraClearing.js';
import { contraLedger, contraPostsLedger } from './contraLedger.js';
import { entryVoucherTime } from './contraEntryClock.js';
import { deleteFactsTx } from './cashBankLock.js';
import {
  ownLinesAt,
  ownOfFirstRow,
  ownOfRow,
  storedOwnValuesTx,
  writeOwnValuesTx,
  type StoredOwnValues,
  type WithOwn,
} from '../shopConfig/ownValues.js';
import { employeeForUserTx } from '../purchase/purchaseBookRules.js';

/**
 * Contra Entry (desktop TR_CONTRA).
 *
 * The desktop grid holds any number of rows. Row 1 is the main account (DR by default, TR_CONTRA.cs:1530-1545) and
 * every later row takes the opposite side (TR_CONTRA.cs:1538, :1630); each further row i writes a PAIR of CONTRA_DATA
 * rows (TR_CONTRA.cs:2760-2866): LDR_TYPE '0' with row i's account and amount against row 1 (LD_CODE = row 1's
 * account), and LDR_TYPE '1' with row 1's account, row 1's description (TR_CONTRA.cs:2868) and the amount on the other
 * side against row i. Contra_Ledr (Ac_Ledr.cs:840-) posts each row as one leg keyed STR(SR_NO)+'01' (credit) or
 * +'02' (debit), but only for a book that is MAIN_BOOK 'CONTRA' with BOOK_INOUT 'O' (:842, :844: an inward Contra book
 * gets no AC_DATA row, B108); Contra_Rojmel (Ac_Rojmel.cs:336-) writes one day-book row per CONTRA_DATA row whatever
 * the direction, and Vch_Remark (Ac_Tax.cs:686) one REMARK_DATA row per described row. Unequal totals are refused with
 * the desktop message (TR_CONTRA.cs:2694).
 * Reopen rebuilds the grid from the LDR_TYPE '1' rows (row 1) and the LDR_TYPE '0' rows (the others), as
 * TR_CONTRA.cs:2467 and :2541 do.
 *
 * The hosted service adds (decisions D1-D16 in orchestration/work/WP-31/cases.md): all legs or none in one
 * transaction; the voucher version token on edit and delete; the clearing marks of a bank leg follow the leg; an
 * account that is not in the company, an amount without an account and a negative amount are refused.
 */
export interface ContraLine {
  own?: unknown; // S9a, WithOwn of shopConfig/ownValues.ts
  crdr: 'DR' | 'CR';
  acCode: string;
  acName?: string;
  itDesc?: string;
  amount: number;
}

export interface ContraInput {
  own?: unknown; // S9a, WithOwn of shopConfig/ownValues.ts
  scope: VoucherScope;
  /** The TR_CONTRA grid, row 1 first (TR_CONTRA.cs:1530-1545, :2760-2866). */
  lines: ContraLine[];
  empCode?: string;
  vchDate?: Date | string;
  /**
   * mTime, the clock the form opened with (`GET /contra/clock`): a create stores it with the voucher date as VCH_TIME
   * (TR_CONTRA.cs:2800-2801). Omitted, the save stamps the shop's clock. An edit keeps the saved clock and names none.
   */
  vchTime?: string;
  mainUser?: string;
  /** The version the operator's copy was read with (edit only). */
  expectedVersion?: string;
}

/** The voucher write set = the version set = the reversal set; the day book is reversed with the rest (F3.3). */
export const CONTRA_WRITE_TABLES = [
  'CONTRA_DATA',
  'AC_DATA',
  'ROJ_MEL_DATA',
  'REMARK_DATA',
] as const;
/** TR_CONTRA.cs:2963-2968 also removes the approval detail rows on delete. */
const CONTRA_DELETE_TABLES = [...CONTRA_WRITE_TABLES, 'APR_IDTL'] as const;

export const CONTRA_MESSAGES = {
  SAME_SIDE: 'A contra row after the first must take the opposite side of row 1',
  COMPANY_TYPE_B: 'You Cant Save This Voucher Becouse This Company Type is B......',
  accountRequired: (row: number) => `Account code is required on row ${row}`,
} as const;

const numv = (v: unknown): number => Number(v ?? 0);

/**
 * The grid of a request (the desktop screen has no other form of entry).
 *
 * Row 1 is positional and is never dropped. A later row with no account and no amount is skipped
 * (TR_CONTRA.cs:2765). Every cell holds `Format(Val(text), "0.00")` (TR_CONTRA.cs:1695), so amounts are rounded to two
 * decimals first. Checks, in this order: totals (TR_CONTRA.cs:2692, with an empty grid counted as unequal: D1), sides,
 * accounts. A negative amount is saved with its sign in the row and its mirror (:2765, :2787-2797).
 */
export function contraLines(input: Pick<ContraInput, 'lines'>): ContraLine[] {
  const raw: any[] = Array.isArray(input.lines) ? input.lines : [];
  const grid = raw.map((line, index) => ({
    row: index + 1,
    crdr: String(line?.crdr ?? '').toUpperCase() === 'CR' ? ('CR' as const) : ('DR' as const),
    acCode: String(line?.acCode ?? '').trim(),
    acName: line?.acName ? String(line.acName) : undefined,
    // U107: a description is held as the form's KeyPress holds it (TR_CONTRA.cs:2621-2633).
    itDesc: line?.itDesc ? contraTyped(String(line.itDesc)) : undefined,
    amount: round(Number(line?.amount ?? 0) || 0, 2),
    ...(line?.own === undefined ? {} : { own: line.own }),
  }));
  const filled = grid.filter((line, index) => index === 0 || line.acCode || line.amount !== 0);
  const total = (side: 'DR' | 'CR') =>
    round(
      filled.filter((l) => l.crdr === side).reduce((sum, l) => sum + l.amount, 0),
      2,
    );
  if (total('DR') === 0 || total('DR') !== total('CR'))
    throw new FinanceValidationError(DESKTOP_MESSAGES.CONTRA_DR_CR_NOT_SAME);
  if (filled.slice(1).some((l) => l.crdr === filled[0]!.crdr))
    throw new FinanceValidationError(CONTRA_MESSAGES.SAME_SIDE);
  for (const l of filled)
    if (!l.acCode) throw new FinanceValidationError(CONTRA_MESSAGES.accountRequired(l.row));
  return filled
    .filter((l, index) => index === 0 || l.amount !== 0)
    .map(({ row: _row, ...line }) => line);
}

/** The desktop CONTRA_DATA rows of a grid (TR_CONTRA.cs:2760-2866), SR_NO from 1. */
export function contraRows(lines: ContraLine[]) {
  const first = lines[0]!;
  return lines.slice(1).flatMap((row, index) => {
    const amountOn = (side: 'DR' | 'CR', crdr: 'DR' | 'CR') => (crdr === side ? row.amount : 0);
    const other = row.crdr === 'DR' ? 'CR' : 'DR';
    return [
      {
        SR_NO: index * 2 + 1,
        LDR_TYPE: '0',
        CRDR_TYPE: row.crdr,
        AC_CODE: row.acCode,
        LD_CODE: first.acCode,
        AC_NAME: row.acName ?? null,
        DR_AMT: amountOn('DR', row.crdr),
        CR_AMT: amountOn('CR', row.crdr),
        IT_DESC: row.itDesc ?? null,
      },
      {
        SR_NO: index * 2 + 2,
        LDR_TYPE: '1',
        CRDR_TYPE: first.crdr,
        AC_CODE: first.acCode,
        LD_CODE: row.acCode,
        AC_NAME: first.acName ?? null,
        DR_AMT: amountOn('DR', other),
        CR_AMT: amountOn('CR', other),
        // TR_CONTRA.cs:2868: the mirror record carries ROW 1's description, not row i's.
        IT_DESC: first.itDesc ?? null,
      },
    ];
  });
}

/** The grid's lines by the CONTRA_DATA row that keeps their own values: row 1's stand in its first mirror row (S9a). */
export const pairOwnLines = (lines: readonly WithOwn[]): WithOwn[] =>
  ownLinesAt(lines.map((line, index) => [index === 0 ? 2 : index * 2 - 1, line] as const));

/**
 * Serialise writers of one voucher. The header rows are deleted and rewritten by every edit, so a row lock taken by a
 * waiting writer would find nothing once the first one commits and report "not found" instead of the version conflict.
 */
export async function lockContraVoucherTx(
  tx: any,
  scope: VoucherScope,
  voucherNo: string,
): Promise<void> {
  const key = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear, scope.coBook, voucherNo];
  await tx.$executeRawUnsafe(
    `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`,
    `contra:${key.join('|')}`,
  );
}

/** TR_CONTRA.cs:2675: a new voucher is refused when the company type is B. */
async function assertCompanyNotTypeBTx(tx: any, scope: VoucherScope): Promise<void> {
  const types: Array<{ type: string }> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT upper(btrim(coalesce("CO_TYPE"::text,''))) "type"
       FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text`,
    scope.tenantId,
    scope.coCode,
  );
  if (types.some((row) => row.type === 'B'))
    throw new FinanceLifecycleValidationError(CONTRA_MESSAGES.COMPANY_TYPE_B);
}

/** Every grid account must be an AC_MAST account of the company; returns code → master name. */
async function accountNamesTx(
  tx: any,
  scope: VoucherScope,
  lines: ContraLine[],
): Promise<Map<string, string>> {
  const codes = [...new Set(lines.map((l) => l.acCode))];
  const gone = await codeNotInCompanyTx(tx, scope, 'Account', codes);
  if (gone) throw new FinanceValidationError(gone);
  const found: Array<{ code: string; name: string | null }> = await tx.$queryRawUnsafe(
    `SELECT DISTINCT ON (btrim("AC_CODE")) btrim("AC_CODE") code, "AC_NAME" name FROM "AC_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("AC_CODE")=ANY($3::text[])
      ORDER BY btrim("AC_CODE"), CASE WHEN "LC_CODE"=$4 THEN 0 ELSE 1 END, row_id`,
    scope.tenantId,
    scope.coCode,
    codes,
    scope.lcCode,
  );
  return new Map(found.map((r) => [r.code, text(r.name)]));
}

/**
 * The save checks in the desktop's order (TR_CONTRA.cs:2666-2697) that precede the writes: employee, company type B
 * (new voucher), the open year, the lock date, then the grid. Returns the grid and the employee code to store.
 */
async function checkedGridTx(
  tx: any,
  input: ContraInput,
  options: { creating: boolean; vchDate: Date; emptied?: boolean },
): Promise<{ lines: ContraLine[]; empCode: string }> {
  const scope = completeFinanceScope(input.scope);
  const empCode = await financeEmployeeTx(tx, scope, input.empCode);
  if (options.creating) await assertCompanyNotTypeBTx(tx, scope);
  await assertFinanceVoucherDateTx(tx, scope, options.vchDate);
  await assertPeriodOpen(tx, scope.tenantId, {
    ledger: { table: 'AC_DATA', lines: [{ CO_CODE: scope.coCode, VCH_DATE: options.vchDate }] },
  });
  if (options.emptied) return { empCode, lines: [] };
  const checked = contraLines(input);
  const names = await accountNamesTx(tx, scope, checked);
  return {
    empCode,
    lines: checked.map((l) => ({ ...l, acName: l.acName || names.get(l.acCode) || undefined })),
  };
}

/** What the posting of one contra voucher needs besides its CONTRA_DATA rows. */
export interface ContraPostingContext {
  key: { CO_CODE: string; LC_CODE: string; CO_YEAR: string; CO_BOOK: string; VCH_NO: string };
  book: { shortName: string; mainBook: string; inout: string };
  vchDate: Date;
  empCode: string;
  /** A Date from the writer, or the stored text when Data Refresh re-derives (exact in any time zone). */
  voucherTime: Date | string;
  hiddenVoucherNo: string;
  mainUser: string;
  /** CONTRA_DATA.RE_TRFR to write; an edit of a transferred voucher passes 'Y' (see reTransferredTx). */
  reTrfr?: 'Y' | 'N';
}

/**
 * TR_CONTRA.cs:2454-2457 and :2806-2812: a voucher reopened with DATA_TRFR or RE_TRFR 'Y' counts as already
 * transferred, and every save writes DATA_TRFR 'N' with RE_TRFR 'Y' for it ('N' otherwise), so the data-transfer
 * utility knows the voucher changed after it was sent. The desktop reads the first row of the voucher.
 * Shared by Contra and Fine Jv (one form).
 */
export async function reTransferredTx(
  tx: any,
  scope: VoucherScope,
  voucherNo: string,
): Promise<'Y' | 'N'> {
  const rows: Array<{ d: string | null; r: string | null }> = await tx.$queryRawUnsafe(
    `SELECT "DATA_TRFR" d, "RE_TRFR" r FROM "CONTRA_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6
      ORDER BY "SR_NO" LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  const first = rows[0];
  return text(first?.r) === 'Y' || text(first?.d) === 'Y' ? 'Y' : 'N';
}

/**
 * The whole posting of one contra voucher from its CONTRA_DATA rows: the rows themselves, the AC_DATA legs
 * (Contra_Ledr, Ac_Ledr.cs:840-848; only on an outward book, see contraPostsLedger), the day book (Contra_Rojmel,
 * Ac_Rojmel.cs:336-340) and REMARK_DATA (Ac_Tax.cs:686). Pure: the writer posts it, and Data Refresh re-derives it from
 * the stored rows to check them.
 */
export function contraPostInput(
  rows: ReturnType<typeof contraRows>,
  ctx: ContraPostingContext,
): PostInput {
  const { key, book, vchDate } = ctx;
  const ledger = contraPostsLedger(book)
    ? contraLedger(key, book.shortName, rows, vchDate, ctx)
    : [];
  const rojmelRows = buildJournalRojmel(
    {
      scope: { coCode: key.CO_CODE, lcCode: key.LC_CODE, coYear: key.CO_YEAR },
      key,
      coBook: key.CO_BOOK,
      vchNo: key.VCH_NO,
      vchDate,
      vchType: book.shortName,
      // Ac_Rojmel.cs:338-340 copies B.MAIN_BOOK into BOOK_NAME; the form's own name is only for TEMP_BOOK_DATA.
      bookName: book.mainBook,
      // A contra moves money between the shop's own accounts, so there is no party to denormalise.
      partyName: '',
      partyCode: '',
    },
    rows.map((row) => ({
      lineNo: row.SR_NO,
      acCode: row.AC_CODE,
      drAmt: row.DR_AMT,
      crAmt: row.CR_AMT,
    })),
  ).map((roj, index) => ({
    ...roj,
    // Ac_Rojmel.Contra_Rojmel copies each CONTRA_DATA row's own LD_CODE, AC_NAME and IT_DESC (Ac_Rojmel.cs:338-340).
    LD_CODE: rows[index]!.LD_CODE,
    AC_NAME: rows[index]!.AC_NAME,
    IT_DESC: rows[index]!.IT_DESC ?? '',
  }));
  return {
    ledger: { table: 'AC_DATA', lines: ledger },
    // Ac_Ledr.cs:842 (`B.MAIN_BOOK`): every ledger leg of a contra carries the MAIN_BOOK, not the book's name.
    bookName: book.mainBook,
    writes: [
      {
        table: 'CONTRA_DATA',
        rows: rows.map((row) => ({
          ...key,
          ...row,
          VCH_TYPE: book.shortName,
          EMP_CODE: ctx.empCode || null,
          DATA_TRFR: 'N',
          // TR_CONTRA.cs:2806-2812.
          RE_TRFR: ctx.reTrfr ?? 'N',
          USER_UPDATE: 'N',
          USER_DELETE: 'N',
          // TR_CONTRA.cs:2786-2794 — a money transfer carries no metal: zero fine, item type 'A'.
          DR_FINE: 0,
          CR_FINE: 0,
          IT_TYPE: 'A',
          VCH_DATE: vchDate,
          VCH_TIME: ctx.voucherTime,
          HD_VCH_NO: ctx.hiddenVoucherNo,
          MAIN_USER: ctx.mainUser || null,
          // TR_CONTRA.cs:2776, :2828: BOOK_NAME = FormMainBook. Only TEMP_BOOK_DATA takes the form name (:2751).
          BOOK_NAME: book.mainBook,
          // TR_CONTRA.cs:2774: the book's own in/out flag.
          INOUT_TYPE: book.inout || null,
          ENTRY_TYPE: 'J',
        })),
      },
      ...(rojmelRows.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmelRows }] : []),
      // Ac_Tax.Vch_Remark mode 3 (Ac_Tax.cs:686): one row per CONTRA_DATA row whose description is not empty.
      ...(rows.some((row) => text(row.IT_DESC))
        ? [
            {
              table: 'REMARK_DATA',
              rows: rows
                .filter((row) => text(row.IT_DESC))
                .map((row) => ({
                  ...key,
                  SR_NO: row.SR_NO,
                  VCH_DATE: vchDate,
                  AC_CODE: row.AC_CODE,
                  AC_NAME: row.AC_NAME,
                  MAIN_BOOK: book.mainBook,
                  VCH_REMARK: row.IT_DESC,
                })),
            },
          ]
        : []),
    ],
  };
}

/** Every table of one voucher: CONTRA_DATA pairs, the AC_DATA legs, the day book and REMARK_DATA. */
async function writeContraTx(
  tx: any,
  input: ContraInput,
  ctx: {
    lines: ContraLine[];
    empCode: string;
    identity: VoucherIdentity;
    book: Awaited<ReturnType<typeof configuredBookTx>>;
    vchDate: Date;
    reTrfr?: 'Y' | 'N';
    savedOwn?: StoredOwnValues;
  },
): Promise<number> {
  const { identity, book, vchDate, lines } = ctx;
  const scope = completeFinanceScope(input.scope);
  const posting = contraPostInput(contraRows(lines), {
    key: {
      CO_CODE: scope.coCode,
      LC_CODE: scope.lcCode,
      CO_YEAR: scope.coYear,
      CO_BOOK: scope.coBook,
      VCH_NO: formatVoucherNo(identity.vchNo),
    },
    book,
    vchDate,
    empCode: ctx.empCode,
    voucherTime: identity.voucherTime,
    hiddenVoucherNo: identity.hiddenVoucherNo,
    mainUser: identity.mainUser,
    reTrfr: ctx.reTrfr,
  });
  assertBalanced(posting.ledger.lines);
  await insertHiddenIdentityTx(tx, scope, identity, book.name);
  await postVoucherTx(tx, scope.tenantId, posting);
  const voucherNo = formatVoucherNo(identity.vchNo);
  await writeOwnValuesTx(
    ...([tx, 'contra', scope, voucherNo, input, pairOwnLines(lines), ctx.savedOwn] as const),
  );
  return identity.vchNo;
}

export async function postContra(prisma: any, input: ContraInput): Promise<FinanceResult> {
  completeFinanceScope(input.scope);
  const scope = completeFinanceScope(input.scope);
  const vchDate = voucherDate(input.vchDate);
  const voucherTime = entryVoucherTime(vchDate, input.vchTime);
  const emptied = contraGridIsEmptied(input.lines, 'amount');
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const book = await configuredBookTx(tx, scope);
    requireBookFamily(book, 'CONTRA', 'contra');
    const checked = await checkedGridTx(tx, input, { creating: true, vchDate, emptied });
    // TR_CONTRA.cs:2692, :2740: totals of 0 are equal, nothing is written and the form clears without a word (U329).
    if (emptied) return { vchNo: 0, emptied: true as const };
    const created = await createIdentityTx(tx, scope, vchDate, input.mainUser);
    // U216: VCH_TIME is the voucher date with the clock the form opened with, not the clock of the save.
    const identity = voucherTime ? { ...created, voucherTime } : created;
    const vchNo = await writeContraTx(tx, input, { ...checked, identity, book, vchDate });
    return {
      vchNo,
      version: await voucherVersionTx(
        tx,
        CONTRA_WRITE_TABLES,
        versionKeyOf(scope, formatVoucherNo(vchNo)),
      ),
    } as FinanceResult;
  });
}

/** Rebuild the grid from the saved rows (TR_CONTRA.cs:2467 row 1 from LDR_TYPE '1', :2541 the others). */
export function gridOfRows(rows: Array<Record<string, unknown>>): ContraLine[] {
  const mirrors = rows.filter((r) => text(r.LDR_TYPE) === '1');
  const counters = rows.filter((r) => text(r.LDR_TYPE) === '0');
  if (!counters.length && rows.length === 1) {
    // A contra saved by the earlier web writer: one row, Dr AC_CODE and Cr LD_CODE of the same amount.
    const r = rows[0]!;
    const amount = numv(r.DR_AMT) || numv(r.CR_AMT);
    return [
      { crdr: 'DR', acCode: text(r.AC_CODE), acName: text(r.AC_NAME) || undefined, amount },
      { crdr: 'CR', acCode: text(r.LD_CODE), amount },
    ];
  }
  const head = mirrors[0];
  const crdr = text(head?.CRDR_TYPE).toUpperCase() === 'CR' ? 'CR' : 'DR';
  const dr = mirrors.reduce((sum, r) => sum + numv(r.DR_AMT), 0);
  const cr = mirrors.reduce((sum, r) => sum + numv(r.CR_AMT), 0);
  // TR_CONTRA.cs:2459, :2541: GROUP BY AC_CODE,AC_NAME,CRDR_TYPE,IT_DESC, so equal rows come back as one with their sum.
  const merged = new Map<string, ContraLine>();
  for (const r of counters) {
    const row = {
      crdr: (text(r.CRDR_TYPE).toUpperCase() === 'CR' ? 'CR' : 'DR') as 'DR' | 'CR',
      acCode: text(r.AC_CODE),
      acName: text(r.AC_NAME) || undefined,
      itDesc: text(r.IT_DESC) || undefined,
      ...ownOfRow(r),
    };
    // Rows with different own values are not equal (S9a).
    const id = JSON.stringify([row.acCode, row.acName, row.crdr, row.itDesc, row.own]);
    const amount = (merged.get(id)?.amount ?? 0) + (numv(r.DR_AMT) || numv(r.CR_AMT));
    merged.set(id, { ...row, amount: round(amount, 2) });
  }
  return [
    {
      crdr,
      acCode: text(head?.AC_CODE),
      acName: text(head?.AC_NAME) || undefined,
      // TR_CONTRA.cs:2868 stores row 1's description on every mirror record.
      itDesc: text(head?.IT_DESC) || undefined,
      ...ownOfRow(head),
      amount: round(crdr === 'DR' ? dr - cr : cr - dr, 2),
    },
    ...merged.values(),
  ];
}

export async function getContra(
  prisma: any,
  scope: VoucherScope,
  requestedVoucherNo: number | string,
) {
  completeFinanceScope(scope);
  const voucherNo = formatVoucherNo(requestedVoucherNo);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    requireBookFamily(await configuredBookTx(tx, scope), 'CONTRA', 'contra');
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "VCH_NO","VCH_DATE"::text,"HD_VCH_NO","MAIN_USER","EMP_CODE","SR_NO","LDR_TYPE","CRDR_TYPE","AC_CODE","AC_NAME",
              "LD_CODE","DR_AMT","CR_AMT","IT_DESC","USER_DELETE","custom",
              to_char("VCH_TIME",'HH24:MI:SS') AS vch_time
         FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      voucherNo,
    );
    if (!rows.length) throw new FinanceValidationError(`contra voucher not found: ${voucherNo}`);
    const h = rows[0]!;
    const lines = gridOfRows(rows);
    const two = lines.length === 2;
    return {
      voucherNo,
      hiddenVoucherNo: text(h.HD_VCH_NO),
      mainUser: text(h.MAIN_USER),
      empCode: text(h.EMP_CODE),
      vchDate: toIsoDate(h.VCH_DATE), // N56 (D19)
      // The saved entry time: the balance label reads the account before it (DC_Main.MsAcBal).
      vchTime: text(h.vch_time),
      ...ownOfFirstRow(h),
      lines,
      // The two-account form, for a two-row contra.
      toAc: two ? (lines.find((l) => l.crdr === 'DR')?.acCode ?? '') : '',
      fromAc: two ? (lines.find((l) => l.crdr === 'CR')?.acCode ?? '') : '',
      amount: two ? lines[0]!.amount : 0,
      // D7: sent back as expectedVersion by the edit and the delete.
      version: await voucherVersionTx(tx, CONTRA_WRITE_TABLES, versionKeyOf(scope, voucherNo)),
      // What the screen checks before it asks to delete (TR_CONTRA.cs:2951-2957).
      ...(await deleteFactsTx(tx, scope, rows)),
    };
  });
}

/** CLEAR_DATA's Employee box: the user's own employee when Employee as User is on (TR_CONTRA.cs:2388-2391). */
export const contraEntryHelps = (prisma: any, scope: VoucherScope, user: string) =>
  withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => ({
    employee: await employeeForUserTx(tx, scope, user),
  }));

export async function editContra(
  prisma: any,
  input: ContraInput,
  requestedVoucherNo: number | string,
) {
  const scope = completeFinanceScope(input.scope);
  const voucherNo = formatVoucherNo(requestedVoucherNo);
  const emptied = contraGridIsEmptied(input.lines, 'amount');
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const book = await configuredBookTx(tx, scope);
    requireBookFamily(book, 'CONTRA', 'contra');
    const expected = requiredVersion(input.expectedVersion);
    await lockContraVoucherTx(tx, scope, voucherNo);
    // The date of an edit is the one on the form; a client that sends none keeps the saved date (D9).
    let vchDate: Date;
    if (input.vchDate) vchDate = new Date(input.vchDate);
    else {
      const saved: Array<{ d: string }> = await tx.$queryRawUnsafe(
        `SELECT "VCH_DATE"::text d FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 1`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
        scope.coYear,
        scope.coBook,
        voucherNo,
      );
      if (!saved.length)
        throw new FinanceLifecycleValidationError(`voucher not found: ${voucherNo}`);
      vchDate = new Date(toIsoDate(saved[0]!.d));
    }
    // TR_CONTRA.cs:2680-2691 checks the year before the lock date that editIdentityTx enforces.
    await assertFinanceVoucherDateTx(tx, scope, vchDate);
    const { identity } = await editIdentityTx(tx, {
      table: 'CONTRA_DATA',
      scope,
      requestedVoucherNo: voucherNo,
      requestedDate: vchDate,
    });
    // The header rows are locked: the version is read and compared inside the same transaction.
    await assertVoucherVersionTx(tx, CONTRA_WRITE_TABLES, versionKeyOf(scope, voucherNo), expected);
    // A client that omits the employee keeps the saved one (lossless reopen); '' clears it.
    let withEmp = input;
    if (input.empCode === undefined) {
      const saved: Array<{ e: string | null }> = await tx.$queryRawUnsafe(
        `SELECT "EMP_CODE" e FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO" LIMIT 1`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
        scope.coYear,
        scope.coBook,
        voucherNo,
      );
      withEmp = { ...input, empCode: text(saved[0]?.e) };
    }
    if (emptied) {
      await financeEmployeeTx(tx, scope, withEmp.empCode); // :2666-2672, before anything is deleted
      await deleteContraTx(tx, {
        scope,
        voucherNo,
        expectedVersion: expected,
        deleteUser: input.mainUser,
      });
      return { vchNo: Number(voucherNo), emptied: true as const };
    }
    const checked = await checkedGridTx(tx, withEmp, { creating: false, vchDate });
    const reTrfr = await reTransferredTx(tx, scope, voucherNo);
    const savedOwn = await storedOwnValuesTx(tx, 'contra', scope, voucherNo);
    const marks = await captureClearingTx(tx, scope, voucherNo);
    await dropClearingTx(tx, scope, voucherNo);
    await replaceWriteSetTx(
      tx,
      scope,
      identity.voucherNo,
      identity.hiddenVoucherNo,
      CONTRA_WRITE_TABLES,
    );
    const ctx = { ...checked, identity, book, vchDate, reTrfr, savedOwn };
    const vchNo = await writeContraTx(tx, input, ctx);
    await restoreClearingTx(tx, scope, voucherNo, marks);
    return {
      vchNo,
      version: await voucherVersionTx(tx, CONTRA_WRITE_TABLES, versionKeyOf(scope, voucherNo)),
    };
  });
}

export async function deleteContra(
  prisma: any,
  input: {
    scope: VoucherScope;
    vchNo: number | string;
    deleteUser?: string;
    expectedVersion?: unknown;
    book?: unknown;
  },
) {
  completeFinanceScope(input.scope);
  const scope = input.scope;
  const voucherNo = formatVoucherNo(input.vchNo);
  return withTxBudget(prisma, scope.tenantId, 'voucher', (tx: any) =>
    deleteContraTx(tx, {
      scope,
      voucherNo,
      expectedVersion: input.expectedVersion,
      deleteUser: input.deleteUser,
    }),
  );
}

/** The delete itself: the Delete button's, and that of an opened voucher saved with nothing in it. */
async function deleteContraTx(
  tx: any,
  {
    scope,
    voucherNo,
    expectedVersion,
    deleteUser,
  }: { scope: VoucherScope; voucherNo: string; expectedVersion: unknown; deleteUser?: string },
) {
  const book = await configuredBookTx(tx, scope);
  requireBookFamily(book, 'CONTRA', 'contra');
  const expected = requiredVersion(expectedVersion);
  await lockContraVoucherTx(tx, scope, voucherNo);
  // A contra has a row per grid row (TR_CONTRA.cs:2760-2866), so only the shared identity columns are locked as
  // the header; the audit takes the row columns from SR_NO 1. The desktop checks the lock date of the SAVED
  // voucher on delete (TR_CONTRA.cs:2951) and has no year check there.
  const { persisted, identity } = await editIdentityTx(tx, {
    table: 'CONTRA_DATA',
    scope,
    requestedVoucherNo: voucherNo,
    requestedDate: businessDate(),
    checkRequestedDate: false,
  });
  await assertVoucherVersionTx(tx, CONTRA_WRITE_TABLES, versionKeyOf(scope, voucherNo), expected);
  const details: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "SR_NO","AC_CODE","AC_NAME","DR_AMT","CR_AMT","DR_FINE","CR_FINE","IT_TYPE","IT_DESC" FROM "CONTRA_DATA"
     WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO" FOR UPDATE`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  const header = { ...persisted, ...details[0] };
  await dropClearingTx(tx, scope, voucherNo);
  await reverseVoucherTx(tx, scope.tenantId, {
    tables: [...CONTRA_DELETE_TABLES],
    key: voucherKey(scope, voucherNo),
  });
  await tx.$executeRawUnsafe(
    `DELETE FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 AND "VCH_NO"=$5`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
    identity.hiddenVoucherNo,
  );
  await insertDesktopDeleteAuditTx(tx, {
    scope,
    configuredBook: book,
    header,
    rows: details.map((r) => ({
      srNo: numv(r.SR_NO),
      valueDr: numv(r.DR_AMT),
      valueCr: numv(r.CR_AMT),
      fineType: text(r.IT_TYPE) || 'A',
      fineDr: numv(r.DR_FINE),
      fineCr: numv(r.CR_FINE),
      description: text(r.IT_DESC),
      acCode: r.AC_CODE,
      acName: r.AC_NAME,
    })),
    deleteUser: deleteUser,
  });
  return { reversed: true as const };
}
