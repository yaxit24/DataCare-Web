import { codeNotInCompanyTx, notInCompanyMessage } from '../shared/codesInCompany.js';
import { contraTyped, formatDesktopDate, round, toIsoDate } from '@datacare/core';
import {
  requiredVersion,
  versionKeyOf,
  voucherVersionTx,
  assertVoucherVersionTx,
} from '../vouchers/version.js';
import { SNAPSHOT_READ, withTxBudget } from '../shared/txBudget.js';
import { businessDate, voucherDate } from '../shared/businessClock.js';
import { buildFineJvRojmel, rojmelMetalFor } from '../shared/rojmel.js';
import { DESKTOP_MESSAGES } from '../shared/desktopMessages.js';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';
import { assertFiscalDateTx } from '../vouchers/lifecycle.js';
import {
  FineJvValidationError,
  fineJvBookTx,
  fineJvFamilyBookTx,
  fineJvPrintBook,
  type Book,
} from './fineJvBook.js';

export { FineJvValidationError, fineJvBookTx, fineJvFamilyBookTx, fineJvPrintBook };
import {
  assertPeriodOpen,
  insertRowTx,
  PeriodLockValidationError,
  postVoucherTx,
  reverseVoucherTx,
  type LedgerLine,
  type PostInput,
} from '../posting/posting.js';
import { sqlStr } from '../posting/lineLegs.js';
import {
  completeFinanceScope,
  configuredBookTx,
  createIdentityTx,
  editIdentityTx,
  insertDesktopDeleteAuditTx,
  insertHiddenIdentityTx,
  replaceWriteSetTx,
  text,
  num,
  voucherKey,
  type VoucherIdentity,
} from './lifecycle.js';
import { CONTRA_MESSAGES, pairOwnLines, reTransferredTx } from './contra.js';
import {
  ownOfFirstRow,
  ownOfRow,
  storedOwnValuesTx,
  writeOwnValuesTx,
  type StoredOwnValues,
  type WithOwn,
} from '../shopConfig/ownValues.js';
import { contraGridIsEmptied } from './gridLines.js';
import { deleteFactsTx } from './cashBankLock.js';
import { entryVoucherTime } from './contraEntryClock.js';

/**
 * Fine Jv Entry (desktop TR_CONTRA with FormMainBook = 'FINE JV', opened by MDI_FORM.cs:8360-8365).
 *
 * The screen is the same grid as Contra Entry with fine weights instead of money: row 1 is the main
 * account and every later row i is paired with it (TR_CONTRA.cs:2760-2847). Row i is written first
 * (LDR_TYPE '0', its own Cr/Dr side, CR_FINE from the Cr column and DR_FINE from the Dr column, LD_CODE =
 * row 1, row i's description) and row 1 is then mirrored against it (LDR_TYPE '1', row 1's side, the
 * opposite fine, LD_CODE = row i, row 1's description). Contra_Ledr posts one AC_DATA leg per CR_FINE row
 * (`STR(SR_NO)+'03'`, `+`) and per DR_FINE row (`STR(SR_NO)+'04'`, `-`) (Ac_Ledr.cs:846-848),
 * Contra_Rojmel projects the same rows into the day book (Ac_Rojmel.cs:342-344), and Vch_Remark mode 3
 * rebuilds REMARK_DATA from the rows that carry a description (TR_CONTRA.cs:2890; Ac_Tax.cs:686-694).
 */
/** A missing saved Fine JV is a stale document (N183), not a server error. */
export class FineJvNotFoundError extends Error {
  readonly statusCode = 404;
  readonly code = 'fine-jv-not-found';
  constructor(voucherNo: string) {
    super(`fine-jv voucher not found: ${voucherNo}`);
    this.name = 'FineJvNotFoundError';
  }
}

/** TR_CONTRA's save refusals, word for word. */
export const FINE_JV_MESSAGES = {
  /** TR_CONTRA.cs:2666-2672, when CO_SET.EMP_CODE_MANDATORY = 'Y' (MS_OPNCOMP.cs:710). */
  EMPLOYEE_REQUIRED: 'Please Select Employee Code and Try......',
  /** TR_CONTRA.cs:2673-2678, a new voucher in a company whose CO_TYPE is 'B'. */
  COMPANY_TYPE_B: 'You Cant Save This Voucher Becouse This Company Type is B......',
  /** TR_CONTRA.cs:2680-2685, a date outside the company's open and close dates. */
  NOT_IN_CURRENT_YEAR:
    'You Cant Save Entry Because Voucher Date Not In Current Year... Please Change Date...',
  /** TR_CONTRA.cs:2686-2691 (save) and :2951-2954 (delete), a voucher dated on or before the lock date. */
  lockDate: (lockIso: string) =>
    `You Cant Save and Delete This Voucher Becouse Lock Date is = ${formatDesktopDate(lockIso)} ....`,
} as const;

/** Any period-lock refusal inside a Fine JV save or delete answers with the desktop text. */
async function withDesktopLockText<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (error instanceof PeriodLockValidationError)
      error.message = FINE_JV_MESSAGES.lockDate(error.lockDate);
    throw error;
  }
}

export interface FineJvLine {
  own?: unknown; // S9a, WithOwn of shopConfig/ownValues.ts
  crdr: 'DR' | 'CR' | string;
  acCode: string;
  /**
   * U264: the Ac Name cell as typed or as the pick filled it (column 3, saved as AC_NAME, TR_CONTRA.cs:2783, :2835). Omitted
   * or blank: the saved row's name for an unchanged account, else the AC_MAST name.
   */
  acName?: string;
  /** Omitted on an edit: keep the description the matching saved row carries. */
  itDesc?: string;
  fine: number;
}
export interface FineJvInput {
  own?: unknown; // S9a, WithOwn of shopConfig/ownValues.ts
  scope: VoucherScope;
  /** The grid, row 1 first. */
  lines: FineJvLine[];
  /** cboItemTyp's first letter; omitted on an edit keeps the saved metal. */
  metal?: 'G' | 'S' | string;
  /** Omitted on an edit keeps the saved date. */
  vchDate?: Date | string;
  /** tEmpCode; omitted on an edit keeps the saved employee. */
  empCode?: string;
  /**
   * mTime, the clock the form opened with (`GET /fine-jv/clock`): a create stores it with the voucher date as VCH_TIME
   * (TR_CONTRA.cs:2800-2801). Omitted, the save stamps the shop's clock. An edit keeps the saved clock and names none.
   */
  vchTime?: string;
  mainUser?: string;
  expectedVersion?: string;
}
export interface FineJvResult {
  vchNo: number;
}
export interface FineJvGridLine {
  own?: unknown; // S9a, WithOwn of shopConfig/ownValues.ts
  crdr: 'DR' | 'CR';
  acCode: string;
  acName: string;
  itDesc: string;
  fine: number;
}

type SourceRow = Record<string, unknown>;
type Line = WithOwn & {
  crdr: 'DR' | 'CR';
  acCode: string;
  acName?: string;
  itDesc?: string;
  fine: number;
  /** The grid row of a fine without an account, for its refusal. */
  row?: number;
};

/** Fine weights are 0.000 on the desktop grid (TR_CONTRA.cs:1509-1512, :1689-1692). */
const r3 = (n: number) => round(n, 3);
// ROJ_MEL_DATA is in the edit set because its primary key is LEDR_KEY alone. REMARK_DATA is rebuilt by
// every save (Vch_Remark), and delete also clears it and APR_IDTL (TR_CONTRA.cs:2963-2968).
const WRITE_TABLES = ['CONTRA_DATA', 'AC_DATA', 'ROJ_MEL_DATA'] as const;
const DELETE_TABLES = [...WRITE_TABLES, 'REMARK_DATA', 'APR_IDTL'] as const;
// The D17 token covers every table an edit or delete replaces (TR_CONTRA.cs:2884-2890, :2963-2968).
const VERSION_TABLES = DELETE_TABLES;

/** Lock the replaced rows outside CONTRA_DATA so the token check and the write see one state. */
async function lockExtraRowsTx(tx: any, s: VoucherScope, no: string): Promise<void> {
  for (const table of ['AC_DATA', 'ROJ_MEL_DATA', 'REMARK_DATA', 'APR_IDTL'])
    await tx.$queryRawUnsafe(
      `SELECT 1 FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 FOR UPDATE`,
      s.tenantId,
      s.coCode,
      s.lcCode,
      s.coYear,
      s.coBook,
      no,
    );
}

function metalOf(value: unknown): 'G' | 'S' {
  const metal = text(value).toUpperCase();
  if (metal !== 'G' && metal !== 'S')
    throw new FineJvValidationError('fine-jv metal must be G (gold) or S (silver)');
  return metal;
}

/**
 * The grid a request saves: TR_CONTRA.cs:2765 skips rows with no value. A fine without an account stays in, since it counts
 * in the totals (MSG_TOT_FILL, :1505-1517); assertBalancedFine refuses it (FJV-051).
 */
export function fineJvLines(raw: unknown): Line[] {
  if (!Array.isArray(raw)) throw new FineJvValidationError('fine-jv requires grid lines');
  const lines = raw
    .map((line: any, index: number): Line => {
      const crdr = text(line?.crdr).toUpperCase();
      if (crdr !== 'DR' && crdr !== 'CR')
        throw new FineJvValidationError(`fine-jv line ${index + 1} must be DR or CR`);
      const fine = Number(line?.fine ?? 0);
      // A negative fine is saved with its sign in the row and its mirror (TR_CONTRA.cs:2765, :2787-2788).
      if (!Number.isFinite(fine))
        throw new FineJvValidationError(`fine-jv line ${index + 1} needs a number as its fine`);
      return {
        crdr,
        acCode: text(line?.acCode),
        ...(text(line?.acCode) ? {} : { row: index + 1 }),
        // U264: the name cell is saved as the grid holds it; a picked name is the master's own text (TR_CONTRA.cs:1974).
        ...(text(line?.acName) ? { acName: String(line.acName).slice(0, 50) } : {}),
        // U107: a description is held as the form's KeyPress holds it (TR_CONTRA.cs:2621-2633).
        itDesc:
          line?.itDesc === undefined || line?.itDesc === null
            ? undefined
            : contraTyped(String(line.itDesc)),
        fine: r3(fine),
        ...(line?.own === undefined ? {} : { own: line.own }),
      };
    })
    .filter((line) => line.fine !== 0);
  if (lines.length < 2) throw new FineJvValidationError(DESKTOP_MESSAGES.CONTRA_DR_CR_NOT_SAME);
  return lines;
}

/** TR_CONTRA.cs:2692-2697: the CrFine and DrFine totals must agree (checked after the lock, as the desktop does). */
function assertBalancedFine(lines: Line[]): void {
  const total = (side: 'DR' | 'CR') =>
    r3(lines.filter((line) => line.crdr === side).reduce((sum, line) => sum + line.fine, 0));
  if (total('DR') !== total('CR'))
    throw new FineJvValidationError(DESKTOP_MESSAGES.CONTRA_DR_CR_NOT_SAME);
  // The desktop drops the row now and saves the voucher out of balance (:2765); refused, as Contra does (WP-31 D2).
  const unnamed = lines.find((line) => !line.acCode);
  if (unnamed) throw new FineJvValidationError(CONTRA_MESSAGES.accountRequired(unnamed.row!));
}

/** The scoped account master name (null when the code has no AC_MAST row), preferring the voucher's location. */
async function accountNameTx(tx: any, scope: VoucherScope, code: string): Promise<string | null> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "AC_NAME" FROM "AC_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
      ORDER BY CASE WHEN "LC_CODE"::text=$4 THEN 0
                    WHEN "LC_CODE" IS NULL OR btrim("LC_CODE"::text)='' THEN 1 ELSE 2 END,
               row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    code,
    scope.lcCode,
  );
  return rows.length ? text(rows[0]!.AC_NAME) : null;
}

/**
 * TR_CONTRA.cs:2666-2697 in desktop order: employee when mandatory, company type B on a new voucher, the current
 * year, the lock date, then equal totals. An employee code that is not in the master is stored as typed (:2803).
 */
async function assertSaveAllowedTx(
  tx: any,
  scope: VoucherScope,
  options: { creating: boolean; empCode: string; date: Date; lines: Line[] },
): Promise<void> {
  const settings: Array<{ mandatory: string }> = await tx.$queryRawUnsafe(
    `SELECT upper(btrim(coalesce("EMP_CODE_MANDATORY"::text,''))) mandatory
       FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text`,
    scope.tenantId,
    scope.coCode,
  );
  if (settings.some((row) => row.mandatory === 'Y') && !options.empCode)
    throw new FineJvValidationError(FINE_JV_MESSAGES.EMPLOYEE_REQUIRED);
  if (options.creating) {
    const types: Array<{ type: string }> = await tx.$queryRawUnsafe(
      `SELECT DISTINCT upper(btrim(coalesce("CO_TYPE"::text,''))) "type"
         FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text`,
      scope.tenantId,
      scope.coCode,
    );
    if (types.some((row) => row.type === 'B'))
      throw new FineJvValidationError(FINE_JV_MESSAGES.COMPANY_TYPE_B);
  }
  try {
    await assertFiscalDateTx(tx, completeFinanceScope(scope), toIsoDate(options.date));
  } catch (error) {
    // Only the out-of-year date is the desktop refusal; an unusable YEAR_MAST keeps its own message.
    if (error instanceof Error && /is outside fiscal year/.test(error.message))
      throw new FineJvValidationError(FINE_JV_MESSAGES.NOT_IN_CURRENT_YEAR);
    throw error;
  }
  await assertPeriodOpen(tx, scope.tenantId, {
    ledger: { table: 'AC_DATA', lines: [{ CO_CODE: scope.coCode, VCH_DATE: options.date }] },
  });
  assertBalancedFine(options.lines);
}

/**
 * Names and descriptions for the grid. The desktop reloads the saved AC_NAME into the grid
 * (TR_CONTRA.cs:2502, :2550) and replaces it from AC_MAST only when another account is picked, so an
 * unchanged account keeps the saved name of the row it came from, even if its master row is gone; a new or
 * changed account must exist in AC_MAST. A description the request omits keeps that row's saved description.
 * `masterNames` holds the AC_MAST names Vch_Remark joins (null when there is no master row).
 */
async function resolveGridTx(
  tx: any,
  scope: VoucherScope,
  lines: Line[],
  saved?: FineJvGridLine[],
): Promise<{ grid: FineJvGridLine[]; masterNames: Map<string, string | null> }> {
  const gone = await codeNotInCompanyTx(
    tx,
    scope,
    'Account',
    lines.map((line) => line.acCode),
    saved?.map((row) => row.acCode),
  );
  if (gone) throw new FineJvValidationError(gone);
  const masterNames = new Map<string, string | null>();
  for (const code of new Set(lines.map((line) => line.acCode)))
    masterNames.set(code, await accountNameTx(tx, scope, code));
  const used = new Set<number>();
  const grid = lines.map((line, index): FineJvGridLine => {
    let prior: FineJvGridLine | undefined;
    if (saved && index === 0 && saved[0]?.acCode === line.acCode) prior = saved[0];
    if (saved && index > 0) {
      const at = saved.findIndex((row, j) => j > 0 && !used.has(j) && row.acCode === line.acCode);
      if (at > 0) {
        used.add(at);
        prior = saved[at];
      }
    }
    const master = masterNames.get(line.acCode);
    if (!prior && master == null)
      throw new FineJvValidationError(notInCompanyMessage('Account', line.acCode));
    return {
      crdr: line.crdr,
      acCode: line.acCode,
      // U264: a name the grid sends is the one saved (mSG[row, 3], TR_CONTRA.cs:2783, :2835).
      acName: line.acName ?? (prior ? prior.acName : (master ?? '')),
      itDesc: line.itDesc ?? prior?.itDesc ?? '',
      fine: line.fine,
      ...(line.own === undefined ? {} : { own: line.own }),
    };
  });
  return { grid, masterNames };
}

/** Vch_Remark mode 3 (Ac_Tax.cs:694 deletes, :686 inserts the rows whose IT_DESC is not blank). */
async function rebuildRemarksTx(
  tx: any,
  scope: VoucherScope,
  voucherNo: string,
  book: Book,
  rows: SourceRow[],
  masterNames: Map<string, string | null>,
): Promise<void> {
  const s = completeFinanceScope(scope);
  await tx.$executeRawUnsafe(
    `DELETE FROM "REMARK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`,
    s.tenantId,
    s.coCode,
    s.lcCode,
    s.coYear,
    s.coBook,
    voucherNo,
  );
  for (const row of rows) {
    if (!text(row.IT_DESC)) continue;
    await insertRowTx(tx, 'REMARK_DATA', s.tenantId, {
      CO_CODE: s.coCode,
      LC_CODE: s.lcCode,
      CO_YEAR: s.coYear,
      CO_BOOK: s.coBook,
      VCH_NO: voucherNo,
      SR_NO: row.SR_NO,
      VCH_DATE: row.VCH_DATE,
      AC_CODE: row.AC_CODE,
      // Vch_Remark LEFT JOINs AC_MAST, so a code without a master row gets no name.
      AC_NAME: masterNames.get(text(row.AC_CODE)) ?? null,
      MAIN_BOOK: book.mainBook,
      VCH_REMARK: row.IT_DESC,
    });
  }
}

/** What the posting of one Fine JV voucher needs besides its CONTRA_DATA rows. */
export interface FineJvPostingContext {
  key: ReturnType<typeof voucherKey>;
  book: { shortName: string; mainBook: string; dataType: string };
  metal: string;
  voucherDate: Date;
  /** A Date from the writer, or the stored text when Data Refresh re-derives (exact in any time zone). */
  voucherTime: Date | string;
  hiddenVoucherNo: string;
  mainUser: string;
}

/**
 * The posting of one Fine JV from its CONTRA_DATA rows: the rows, one AC_DATA leg per CR_FINE row
 * (`STR(SR_NO)+'03'`, `+`) and per DR_FINE row (`+'04'`, `-`) (Contra_Ledr, Ac_Ledr.cs:846-848) and the day book
 * (Contra_Rojmel, Ac_Rojmel.cs:342-344). Pure: the writer posts it, and Data Refresh re-derives it from the stored
 * rows to check them. REMARK_DATA is rebuilt separately (rebuildRemarksTx), as Vch_Remark is.
 */
export function fineJvPostInput(rows: SourceRow[], ctx: FineJvPostingContext): PostInput {
  const { key, book } = ctx;
  const ledgerBase = {
    ...key,
    VCH_TYPE: book.shortName,
    VCH_DATE: ctx.voucherDate,
    BOOK_NAME: book.mainBook,
    IT_TYPE: ctx.metal,
    FINE_RATE: 0,
    DR_AMT: 0,
    CR_AMT: 0,
    HD_VCH_NO: ctx.hiddenVoucherNo,
    MAIN_USER: ctx.mainUser || null,
    DATA_TYPE: book.dataType,
    DATA_TRFR: 'N',
    ENTRY_TIME: ctx.voucherTime,
  };
  // Contra_Ledr copies each row's own MAIN_USER (Ac_Ledr.cs:846-848).
  const userOf = (row: SourceRow) => ((row.MAIN_USER as string) ?? ctx.mainUser) || null;
  const ledger: LedgerLine[] = rows.flatMap((row) => [
    ...(num(row.CR_FINE)
      ? [
          {
            ...ledgerBase,
            MAIN_USER: userOf(row),
            legKeySuffix: `${sqlStr(num(row.SR_NO))}03`,
            AC_CODE: row.AC_CODE,
            LD_CODE: row.LD_CODE,
            SIGN: '+',
            FINE_WT: row.CR_FINE,
            IT_DESC: row.IT_DESC,
          },
        ]
      : []),
    ...(num(row.DR_FINE)
      ? [
          {
            ...ledgerBase,
            MAIN_USER: userOf(row),
            legKeySuffix: `${sqlStr(num(row.SR_NO))}04`,
            AC_CODE: row.AC_CODE,
            LD_CODE: row.LD_CODE,
            SIGN: '-',
            FINE_WT: row.DR_FINE,
            IT_DESC: row.IT_DESC,
          },
        ]
      : []),
  ]);
  const rojmelRows = rows.flatMap((row) =>
    buildFineJvRojmel(
      {
        scope: { coCode: key.CO_CODE, lcCode: key.LC_CODE, coYear: key.CO_YEAR },
        key,
        coBook: String(key.CO_BOOK),
        vchNo: String(key.VCH_NO),
        vchDate: ctx.voucherDate,
        vchType: book.shortName,
        bookName: book.mainBook,
        // Ac_Rojmel.cs:342-344 copies each CONTRA_DATA row's AC_NAME and BOOK_DATA.DATA_TYPE.
        partyName: row.AC_NAME as string,
        partyCode: '',
      },
      [
        {
          lineNo: num(row.SR_NO),
          acCode: row.AC_CODE as string,
          ldCode: row.LD_CODE as string,
          metal: rojmelMetalFor(ctx.metal),
          creditFine: num(row.CR_FINE),
          debitFine: num(row.DR_FINE),
          description: (row.IT_DESC as string) || undefined,
        },
      ],
    ).map((dayBookRow) => ({ ...dayBookRow, DATA_TYPE: book.dataType })),
  );
  return {
    bookName: book.mainBook,
    ledger: { table: 'AC_DATA', lines: ledger },
    writes: [
      { table: 'CONTRA_DATA', rows },
      ...(rojmelRows.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmelRows }] : []),
    ],
  };
}

async function writeTx(
  tx: any,
  ctx: {
    scope: VoucherScope;
    book: Book;
    identity: VoucherIdentity;
    grid: FineJvGridLine[];
    masterNames: Map<string, string | null>;
    metal: 'G' | 'S';
    empCode: string;
    reTrfr?: 'Y' | 'N';
    own?: unknown;
    savedOwn?: StoredOwnValues;
  },
): Promise<FineJvResult> {
  const { scope, book, identity, grid, metal, empCode } = ctx;
  const first = grid[0]!;
  const key = voucherKey(scope, identity.voucherNo);
  const base = {
    ...key,
    VCH_DATE: identity.voucherDate,
    VCH_TIME: identity.voucherTime,
    VCH_TYPE: book.shortName,
    INOUT_TYPE: book.inout,
    ENTRY_TYPE: 'J',
    BOOK_NAME: book.mainBook,
    IT_TYPE: metal,
    DR_AMT: 0,
    CR_AMT: 0,
    HD_VCH_NO: identity.hiddenVoucherNo,
    EMP_CODE: empCode,
    MAIN_USER: identity.mainUser || null,
    // TR_CONTRA.cs:2805, :2814-2815, :2872-2875: every save clears the transfer and per-voucher rights flags.
    DATA_TRFR: 'N',
    // TR_CONTRA.cs:2806-2812: 'Y' when the reopened voucher had been transferred.
    RE_TRFR: ctx.reTrfr ?? 'N',
    USER_UPDATE: 'N',
    USER_DELETE: 'N',
  };
  const rows = grid.slice(1).flatMap((row, index) => {
    const mirror = row.crdr === 'DR' ? 'CR' : 'DR';
    return [
      {
        ...base,
        SR_NO: index * 2 + 1,
        CRDR_TYPE: row.crdr,
        AC_CODE: row.acCode,
        LD_CODE: first.acCode,
        LDR_TYPE: '0',
        AC_NAME: row.acName,
        CR_FINE: row.crdr === 'CR' ? row.fine : 0,
        DR_FINE: row.crdr === 'DR' ? row.fine : 0,
        IT_DESC: row.itDesc,
      },
      {
        ...base,
        SR_NO: index * 2 + 2,
        CRDR_TYPE: first.crdr,
        AC_CODE: first.acCode,
        LD_CODE: row.acCode,
        LDR_TYPE: '1',
        AC_NAME: first.acName,
        CR_FINE: mirror === 'CR' ? row.fine : 0,
        DR_FINE: mirror === 'DR' ? row.fine : 0,
        IT_DESC: first.itDesc,
      },
    ];
  });
  const posting = fineJvPostInput(rows, {
    key,
    book,
    metal,
    voucherDate: identity.voucherDate,
    voucherTime: identity.voucherTime,
    hiddenVoucherNo: identity.hiddenVoucherNo,
    mainUser: identity.mainUser,
  });
  // TR_CONTRA.cs:2742-2753: TEMP_BOOK_DATA.BOOK_NAME is FormName, the BOOK_DATA.BOOK_NAME picked by
  // CurBookHelp (DC_Main.cs:1495-1531, TR_CONTRA.cs:2307).
  await insertHiddenIdentityTx(tx, scope, identity, book.name);
  await postVoucherTx(tx, scope.tenantId, posting);
  await rebuildRemarksTx(tx, scope, identity.voucherNo, book, rows, ctx.masterNames);
  await writeOwnValuesTx(
    ...([tx, 'contra', scope, identity.voucherNo, ctx, pairOwnLines(grid), ctx.savedOwn] as const),
  );
  return { vchNo: identity.vchNo };
}

export async function postFineJv(p: any, i: FineJvInput): Promise<FineJvResult> {
  completeFinanceScope(i.scope);
  const lines = fineJvLines(i.lines);
  const metal = metalOf(i.metal ?? 'G');
  const date = voucherDate(i.vchDate);
  const empCode = text(i.empCode);
  const voucherTime = entryVoucherTime(date, i.vchTime);
  return withTxBudget(p, i.scope.tenantId, 'voucher', (tx) =>
    withDesktopLockText(async () => {
      const book = await fineJvBookTx(tx, i.scope);
      await assertSaveAllowedTx(tx, i.scope, { creating: true, empCode, date, lines });
      const resolved = await resolveGridTx(tx, i.scope, lines);
      const created = await createIdentityTx(tx, i.scope, date, i.mainUser);
      // U216: VCH_TIME is the voucher date with the clock the form opened with, not the clock of the save.
      const identity = voucherTime ? { ...created, voucherTime } : created;
      const { scope, own } = i;
      return writeTx(tx, { scope, own, book, identity, metal, empCode, ...resolved });
    }),
  );
}

async function sourceRowsTx(
  tx: any,
  scope: VoucherScope,
  voucherNo: string,
  lock = false,
): Promise<SourceRow[]> {
  return tx.$queryRawUnsafe(
    `SELECT "SR_NO","VCH_NO","VCH_DATE"::text,"VCH_TIME","HD_VCH_NO","MAIN_USER","CRDR_TYPE","LDR_TYPE",
            "AC_CODE","AC_NAME","LD_CODE","DR_AMT","CR_AMT","DR_FINE","CR_FINE","IT_TYPE","IT_DESC","EMP_CODE","USER_DELETE","custom",
            to_char("VCH_TIME",'HH24:MI:SS') AS vch_time
       FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
         AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO"${lock ? ' FOR UPDATE' : ''}`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
}

/**
 * Reopen (TR_CONTRA.cs:2467-2565). Both queries group CONTRA_DATA by AC_CODE, AC_NAME, CRDR_TYPE and IT_DESC: the
 * LDR_TYPE '1' mirrors give row 1 and the LDR_TYPE '0' counter rows give the other rows, so two counter rows with
 * the same account, name, side and description reopen as one grid row with their fines summed. Groups keep the
 * order of their first SR_NO (the desktop's GROUP BY has no ORDER BY). Row 1's fine is the mirrors' net on its own
 * side; a row-1 group that carries both Cr and Dr fine (row 1 paired with rows on both sides) shows the net only.
 */
export function fineJvGridOfRows(rows: SourceRow[], voucherNo: string): FineJvGridLine[] {
  const side = (row: SourceRow): 'DR' | 'CR' =>
    text(row.CRDR_TYPE).toUpperCase() === 'CR' ? 'CR' : 'DR';
  const groups = (ldrType: string) => {
    const byKey = new Map<string, { head: SourceRow; cr: number; dr: number }>();
    for (const row of rows.filter((r) => text(r.LDR_TYPE) === ldrType)) {
      const key = JSON.stringify([
        text(row.AC_CODE),
        text(row.AC_NAME),
        side(row),
        text(row.IT_DESC),
        // Counter rows with different own values are not equal; row 1's stand in the first mirror only (S9a).
        ldrType === '0' ? ownOfRow(row).own : undefined,
      ]);
      const group = byKey.get(key) ?? { head: row, cr: 0, dr: 0 };
      group.cr += num(row.CR_FINE);
      group.dr += num(row.DR_FINE);
      byKey.set(key, group);
    }
    return [...byKey.values()];
  };
  const mirrors = groups('1');
  const counters = groups('0');
  if (
    mirrors.length !== 1 ||
    !counters.length ||
    rows.some((r) => !['0', '1'].includes(text(r.LDR_TYPE)))
  )
    throw new FineJvValidationError(
      `fine-jv voucher ${voucherNo} cannot be opened as a TR_CONTRA grid: its rows are not one row-1 account (LDR_TYPE 1) paired with counter rows (LDR_TYPE 0)`,
    );
  const head = mirrors[0]!;
  const crdr = side(head.head);
  const line = (group: { head: SourceRow; cr: number; dr: number }, fine: number) => ({
    crdr: side(group.head),
    acCode: text(group.head.AC_CODE),
    acName: text(group.head.AC_NAME),
    itDesc: text(group.head.IT_DESC),
    fine: r3(fine),
    ...ownOfRow(group.head),
  });
  return [
    line(head, crdr === 'DR' ? head.dr - head.cr : head.cr - head.dr),
    ...counters.map((group) => line(group, group.cr || group.dr)),
  ];
}

/**
 * G24: the Sum CrFine and Sum DrFine the desktop shows in row 1's two fine columns on reopen (TR_CONTRA.cs:2467 groups
 * the LDR_TYPE '1' mirror records, :2500-2513 formats `CrFine` and `DrFine` into columns 5 and 6). A row 1 paired with
 * rows on both sides carries both; the grid line's own `fine` stays the net on row 1's side, which a save needs.
 */
export function fineJvRowOneFine(rows: SourceRow[]): { cr: number; dr: number } {
  const mirrors = rows.filter((r) => text(r.LDR_TYPE) === '1');
  return {
    cr: r3(mirrors.reduce((sum, r) => sum + num(r.CR_FINE), 0)),
    dr: r3(mirrors.reduce((sum, r) => sum + num(r.DR_FINE), 0)),
  };
}

/** tEmpName of a reopened voucher (TR_CONTRA.cs:2439-2445; FJV-014); blank for a code the master no longer has. */
async function employeeNameTx(tx: any, scope: VoucherScope, code: string): Promise<string> {
  if (!code) return '';
  const rows: Array<{ name: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "EMP_NAME" AS name FROM "EMP_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2::text AND "EMP_CODE"=$3 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    code,
  );
  return text(rows[0]?.name);
}

export async function getFineJv(p: any, s: VoucherScope, x: number | string) {
  completeFinanceScope(s);
  const no = formatVoucherNo(x);
  return withTxBudget(p, s.tenantId, SNAPSHOT_READ, async (tx) => {
    const book = await fineJvFamilyBookTx(tx, s);
    const rows = await sourceRowsTx(tx, s, no);
    if (!rows.length) throw new FineJvNotFoundError(no);
    const header = rows[0]!;
    return {
      voucherNo: no,
      version: await voucherVersionTx(tx, VERSION_TABLES, versionKeyOf(s, no)),
      hiddenVoucherNo: text(header.HD_VCH_NO),
      mainUser: text(header.MAIN_USER),
      vchDate: toIsoDate(header.VCH_DATE),
      vchTime: text(header.vch_time),
      // TR_CONTRA.cs:2430-2437 selects Silver for IT_TYPE 'S', otherwise Gold.
      metal: text(header.IT_TYPE).toUpperCase() === 'S' ? 'S' : 'G',
      empCode: text(header.EMP_CODE),
      bookName: book.name,
      ...ownOfFirstRow(header),
      lines: fineJvGridOfRows(rows, no),
      rowOneFine: fineJvRowOneFine(rows),
      empName: await employeeNameTx(tx, s, text(header.EMP_CODE)),
      // What the screen checks before it asks to delete (TR_CONTRA.cs:2951-2957; FJV-073).
      ...(await deleteFactsTx(tx, s, rows)),
    };
  });
}

export async function editFineJv(p: any, i: FineJvInput, x: number | string) {
  completeFinanceScope(i.scope);
  const emptied = contraGridIsEmptied(i.lines, 'fine');
  const lines = emptied ? [] : fineJvLines(i.lines);
  const voucherNo = formatVoucherNo(x);
  const expectedVersion = requiredVersion(i.expectedVersion);
  return withTxBudget(p, i.scope.tenantId, 'voucher', (tx) =>
    withDesktopLockText(async () => {
      const book = await fineJvBookTx(tx, i.scope);
      const saved = await sourceRowsTx(tx, i.scope, voucherNo, true);
      if (!saved.length) throw new FineJvNotFoundError(voucherNo);
      await lockExtraRowsTx(tx, i.scope, voucherNo);
      await assertVoucherVersionTx(
        tx,
        VERSION_TABLES,
        versionKeyOf(i.scope, voucherNo),
        expectedVersion,
      );
      const savedGrid = fineJvGridOfRows(saved, voucherNo);
      const header = saved[0]!;
      const date = i.vchDate ? new Date(i.vchDate) : new Date(toIsoDate(header.VCH_DATE));
      const metal = metalOf(i.metal ?? header.IT_TYPE);
      const empCode = i.empCode === undefined ? text(header.EMP_CODE) : text(i.empCode);
      await assertSaveAllowedTx(tx, i.scope, { creating: false, empCode, date, lines });
      // Web hardening: editIdentityTx also refuses a voucher whose SAVED date is locked.
      const { identity } = await editIdentityTx(tx, {
        table: 'CONTRA_DATA',
        scope: i.scope,
        requestedVoucherNo: voucherNo,
        requestedDate: date,
      });
      // TR_CONTRA.cs:2739-2740: with both totals 0 the voucher's rows are deleted and nothing is written back.
      if (emptied) {
        await deleteFineJvTx(tx, i.scope, voucherNo, expectedVersion, i.mainUser);
        return { vchNo: Number(voucherNo), emptied: true as const };
      }
      const resolved = await resolveGridTx(tx, i.scope, lines, savedGrid);
      // TR_CONTRA.cs:2454-2457, :2806-2812: a transferred voucher is saved back with RE_TRFR 'Y'.
      const reTrfr = await reTransferredTx(tx, i.scope, voucherNo);
      const savedOwn = await storedOwnValuesTx(tx, 'contra', i.scope, voucherNo);
      await replaceWriteSetTx(
        tx,
        i.scope,
        identity.voucherNo,
        identity.hiddenVoucherNo,
        WRITE_TABLES,
      );
      return writeTx(tx, {
        scope: i.scope,
        book,
        identity,
        metal,
        empCode,
        reTrfr,
        own: i.own,
        savedOwn,
        ...resolved,
      });
    }),
  );
}

export async function deleteFineJv(
  p: any,
  i: {
    scope: VoucherScope;
    vchNo: number | string;
    expectedVersion?: string;
    deleteUser?: string;
    book?: unknown;
  },
) {
  completeFinanceScope(i.scope);
  const expectedVersion = requiredVersion(i.expectedVersion);
  const s = i.scope,
    no = formatVoucherNo(i.vchNo);
  return withTxBudget(p, s.tenantId, 'voucher', (tx) =>
    withDesktopLockText(() => deleteFineJvTx(tx, s, no, expectedVersion, i.deleteUser)),
  );
}

/** The delete itself: the Delete button's, and that of an opened voucher saved with nothing in it. */
async function deleteFineJvTx(
  tx: any,
  s: VoucherScope,
  no: string,
  expectedVersion: string,
  deleteUser: string | undefined,
) {
  const book = await fineJvBookTx(tx, s);
  const rows: SourceRow[] = await tx.$queryRawUnsafe(
    `SELECT "SR_NO","AC_CODE","AC_NAME","DR_AMT","CR_AMT","DR_FINE","CR_FINE","IT_TYPE","IT_DESC" FROM "CONTRA_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO" FOR UPDATE`,
    s.tenantId,
    s.coCode,
    s.lcCode,
    s.coYear,
    s.coBook,
    no,
  );
  if (!rows.length) throw new FineJvNotFoundError(no);
  await lockExtraRowsTx(tx, s, no);
  await assertVoucherVersionTx(tx, VERSION_TABLES, versionKeyOf(s, no), expectedVersion);
  // TR_CONTRA.cs:2951 checks the lock against the voucher's own date only.
  const { persisted: header, identity } = await editIdentityTx(tx, {
    table: 'CONTRA_DATA',
    scope: s,
    requestedVoucherNo: no,
    requestedDate: businessDate(),
    checkRequestedDate: false,
  });
  await reverseVoucherTx(tx, s.tenantId, {
    tables: [...DELETE_TABLES],
    key: voucherKey(s, no),
  });
  await tx.$executeRawUnsafe(
    `DELETE FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 AND "VCH_NO"=$5`,
    s.tenantId,
    s.coCode,
    s.lcCode,
    s.coBook,
    identity.hiddenVoucherNo,
  );
  await insertDesktopDeleteAuditTx(tx, {
    scope: s,
    configuredBook: book,
    header,
    rows: rows.map((r) => ({
      srNo: num(r.SR_NO),
      valueDr: num(r.DR_AMT),
      valueCr: num(r.CR_AMT),
      fineType: text(r.IT_TYPE) || 'A',
      fineDr: num(r.DR_FINE),
      fineCr: num(r.CR_FINE),
      // TR_CONTRA.cs:2961 audits SUBSTRING(IT_DESC,1,149).
      description: String(r.IT_DESC ?? '').slice(0, 149),
      acCode: r.AC_CODE,
      acName: r.AC_NAME,
    })),
    deleteUser: deleteUser,
  });
  return { reversed: true as const };
}
