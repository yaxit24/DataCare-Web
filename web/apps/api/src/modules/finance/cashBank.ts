import { round, toIsoDate, contraTyped } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { businessDate, voucherDate } from '../shared/businessClock.js';
import { PAN_CASH_THRESHOLD, resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import { assertNotCompanyTypeB, loadSaveGuardFactsTx } from '../shared/saveGuards.js';
import { codeNotInCompanyTx, savedCodesTx } from '../shared/codesInCompany.js';
import { requirePostingAccount, resolveBookSlotAccountTx } from '../shared/postingAccounts.js';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';
import {
  assertPeriodOpen,
  postVoucherTx,
  reverseVoucherTx,
  type LedgerLine,
  type VoucherWrite,
} from '../posting/posting.js';
import {
  completeFinanceScope,
  configuredBookTx,
  createFinanceIdentityTx,
  editIdentityTx,
  insertDesktopDeleteAuditTx,
  insertHiddenIdentityTx,
  replaceWriteSetTx,
  text,
  voucherKey,
  type VoucherIdentity,
  assertFinanceVoucherDateTx,
  financeEmployeeTx,
} from './lifecycle.js';
import { CASH_BANK_CARD_UPI, tenantFeatureEnabledTx } from '../rbac/tenantFeatures.js';
import { tenderThresholdDecision } from './tender.js';
import { FinanceValidationError, gridIsEmptied, gridLinesToSave } from './gridLines.js';
import { assertVoucherVersionTx, versionKeyOf, voucherVersionTx } from '../vouchers/version.js';
import {
  ownLinesAt,
  storedOwnValuesTx,
  withOwnValuesTx,
  writeOwnValuesTx,
  type StoredOwnValues,
  type WithOwn,
} from '../shopConfig/ownValues.js';
import { cashBankPostInput, type CashGridRow, type CashLayout } from './cashBankLegs.js';
import { deleteFactsTx } from './cashBankLock.js';
import { readLegacyPaymentTx } from './cashBankLegacy.js';
import { entryVoucherTime } from './contraEntryClock.js';

export { FinanceValidationError };

export type PayMode = 'cash' | 'cheque' | 'card' | 'upi' | 'bank';
export type CashDirection = 'receipt' | 'payment';

/**
 * Cash and bank receipts and payments are ONE desktop form, TR_CASH, and one table: every CASH REC, CASH PAY,
 * BANK REC and BANK PAY voucher is saved into CASH_DATA, one row per grid line (TR_CASH.cs:3005-3069), and
 * numbered from `MAX(VCH_NO)` of CASH_DATA (TR_CASH.cs:2674, :2968). The desktop points every such book at it
 * (`UPDATE BOOK_DATA SET BOOK_TBL_NAME = 'CASH_DATA' WHERE MAIN_BOOK IN ('CASH REC','CASH PAY','BANK REC',
 * 'BANK PAY')`, MS_UPDATE.cs:7821 and :16374), and it prints every one of them from CASH_DATA through
 * CashBankBill(.Ac).RPT (TR_CASH.cs:3327, :3331). PAY_DATA/PAY_DETL belong to Other Expenses, Other Income and
 * Other Commission (MS_UPDATE.cs:7933).
 *
 * Until the replay oracle found it, the web wrote payments to PAY_DATA/PAY_DETL. No owner decision chose that
 * (it came with the first web build, project-memory/parity/audit-D-finance-bullion.md recorded it as a
 * divergence to reconcile and G244 kept it open). Payments saved that way before this change stay readable,
 * editable and deletable: `LEGACY_PAYMENT_TABLES` below.
 */
export const LEGACY_PAYMENT_TABLES = ['PAY_DATA', 'PAY_DETL'] as const;

/**
 * The `BOOK_DATA.MAIN_BOOK` values a receipt or payment may be written to, and which mode each allows.
 *
 * Desktop: each menu fixes the book family before the form opens (MDI_FORM.cs:8052-8099) and the book decides the
 * cash or bank layout (TR_CASH.cs:2629-2650). The web chooses the mode on the form, so the pairing is enforced
 * here. `RECEIPT` and `PAYMENT` are the generic books web provisioning creates (seedCompany): not desktop
 * MAIN_BOOK values, they allow every mode.
 */
const FINANCE_BOOK_FAMILIES = {
  receipt: { 'CASH REC': 'cash', 'BANK REC': 'bank', RECEIPT: 'any' },
  payment: { 'CASH PAY': 'cash', 'BANK PAY': 'bank', PAYMENT: 'any' },
} as const satisfies Record<CashDirection, Record<string, 'cash' | 'bank' | 'any'>>;

/** Every MAIN_BOOK a TR_CASH voucher is written to (Data Refresh > Account scans these books). */
export const CASH_BANK_MAIN_BOOKS = [
  ...Object.keys(FINANCE_BOOK_FAMILIES.receipt),
  ...Object.keys(FINANCE_BOOK_FAMILIES.payment),
];

/** The direction and layout a book's MAIN_BOOK fixes, or null outside the receipt/payment family. */
export function cashBookFamily(
  mainBook: string,
): { direction: CashDirection; layout: 'cash' | 'bank' | 'any' } | null {
  const upper = mainBook.trim().toUpperCase();
  for (const direction of ['receipt', 'payment'] as const) {
    const layout = (FINANCE_BOOK_FAMILIES[direction] as Record<string, 'cash' | 'bank' | 'any'>)[
      upper
    ];
    if (layout) return { direction, layout };
  }
  return null;
}

type FinanceDirection = CashDirection;
type FinanceBook = Awaited<ReturnType<typeof configuredBookTx>> & {
  layout: 'cash' | 'bank' | 'any';
};

/** Resolve the configured book and refuse one outside the receipt/payment family or the mode's layout. */
async function financeBookTx(
  tx: any,
  scope: VoucherScope,
  direction: FinanceDirection,
  mode: PayMode,
): Promise<FinanceBook> {
  const book = await configuredBookTx(tx, scope);
  const mainBook = book.mainBook.toUpperCase();
  const family = FINANCE_BOOK_FAMILIES[direction] as Record<string, 'cash' | 'bank' | 'any'>;
  const allowed = family[mainBook];
  if (!allowed) {
    throw new FinanceValidationError(
      `book ${scope.coBook} is a ${mainBook || 'unclassified'} book; a ${direction} needs a ${Object.keys(family).join(', ')} book`,
    );
  }
  const wanted = mode === 'cash' ? 'cash' : 'bank';
  if (allowed !== 'any' && allowed !== wanted) {
    throw new FinanceValidationError(
      `book ${scope.coBook} is a ${mainBook} book and cannot take a ${mode} ${direction}`,
    );
  }
  return { ...book, layout: allowed };
}

/** The ledger/day-book layout a voucher is written with: the book's own, or the mode's in a generic book. */
const layoutOf = (book: { layout: 'cash' | 'bank' | 'any' }, mode: PayMode): CashLayout =>
  book.layout === 'any' ? (mode === 'cash' ? 'cash' : 'bank') : book.layout;

/**
 * The cash or bank account a receipt/payment settles to: the caller's account, else the book's BOOK_DETL slot 1
 * (TR_CASH.cs:2629-2650 lays the form out from the book). The generic web RECEIPT/PAYMENT books take every mode
 * with CASH in slot 1, so a bank, card, UPI or cheque movement in them must name an account, and not the cash one.
 */
async function financeSettlementAccountTx(
  tx: any,
  scope: VoucherScope,
  book: { layout: 'cash' | 'bank' | 'any' },
  direction: FinanceDirection,
  mode: PayMode,
  explicit: unknown,
): Promise<string> {
  const role = mode === 'cash' ? 'cash-settlement' : 'bank-settlement';
  // B106: a desktop CASH or BANK book settles to its own BOOK_DETL slot 1 whatever the screen sends; Cash_Ledr and
  // Bank_Ledr join `B.SR_NO = 1` (Ac_Ledr.cs:565-610) and TR_CASH has no settlement-account box. Only the web's
  // generic RECEIPT/PAYMENT books (layout 'any') take an operator-chosen bank.
  if (book.layout !== 'any') return resolveBookSlotAccountTx(tx, scope, role, 1);
  if (mode === 'cash') return resolveBookSlotAccountTx(tx, scope, role, 1, explicit);
  const chosen = String(explicit ?? '').trim();
  if (!chosen)
    throw new FinanceValidationError(
      `Please Select the Bank A/c this ${mode} ${direction} is paid ${direction === 'receipt' ? 'into' : 'from'}`,
    );
  const cashAc = await resolveBookSlotAccountTx(tx, scope, 'cash-settlement', 1).catch(() => '');
  if (cashAc && chosen === cashAc)
    throw new FinanceValidationError(
      `a ${mode} ${direction} cannot settle to the cash account ${cashAc}; choose the bank account`,
    );
  return chosen;
}

/**
 * The kasar (write-off) account: an explicit account, else BOOK_DETL slot 2 of the book (Ac_Ledr.cs:571-581
 * joins `B.SR_NO = 2 AND A.KASAR_AMT <> 0`). Web adaptation: slot 2 is refused when it names the settlement
 * account, because a write-off posted to the cash account would overstate cash on hand.
 */
export async function kasarAccountTx(
  tx: any,
  scope: VoucherScope,
  explicit: unknown,
  settlementAc: string,
  kasar: number,
): Promise<string> {
  if (String(explicit ?? '').trim()) {
    return requirePostingAccount('kasar', explicit, `book ${scope.coBook} writes off ${kasar}`);
  }
  const account = await resolveBookSlotAccountTx(tx, scope, 'kasar', 2);
  if (account === settlementAc) {
    throw new FinanceValidationError(
      `book ${scope.coBook} slot 2 (kasar) names the settlement account ${account}; configure a kasar account in slot 2 before writing off ${kasar}`,
    );
  }
  return account;
}

/**
 * Compatibility helper retained for callers/tests. Desktop PAN enforcement is a taxable-sale rule,
 * not a cash-payment override (TR_SALE.cs:15111-15128), so payment/receipt writers do not call it.
 */
export function assertCashLimit(
  mode: PayMode,
  amount: number,
  pan: string | undefined,
  limit = PAN_CASH_THRESHOLD,
): void {
  if (mode === 'cash' && amount > limit && !(pan && pan.trim())) {
    throw new FinanceValidationError(`PAN required for cash transaction over ${limit}`);
  }
}

/** Strict active-company read; query errors/duplicates/invalid values fail the voucher closed. */
export async function cashLimitTx(tx: any, tenantId: string, coCode: unknown): Promise<number> {
  return (await resolveSettingsBehaviorTx(tx, { tenantId, coCode: String(coCode ?? '') }))
    .cashLimit;
}

/** A party's cumulative cash already received (Σ AC_DATA CR against the cash account) — for the ceiling. */
export async function partyCashReceivedTx(
  tx: any,
  scope: VoucherScope,
  partyAc: string,
  cashAc: string,
): Promise<number> {
  // DC_Main.cs:2149-2165 LedrCash: cumulative AC_DATA CR for party whose contra is cash.
  const r: any[] = await tx.$queryRawUnsafe(
    `SELECT coalesce(sum(coalesce("CR_AMT",0)),0)::float s
       FROM "AC_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "AC_CODE"::text=$4::text AND "LD_CODE"::text=$5::text`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    String(partyAc),
    cashAc,
  );
  const value = Number(r?.[0]?.s);
  if (!Number.isFinite(value)) throw new FinanceValidationError('party cash total is unreadable');
  return value;
}

/**
 * Desktop cash-RECEIPT ceiling (TR_CASH.cs:2913-2922 "You Can Not Receive More Then Cash Limit"). A cash receipt
 * is BLOCKED, with no PAN escape, when this amount plus the party's existing cash received exceeds the limit.
 */
export function assertCashReceiptCeiling(
  amount: number,
  priorCash: number,
  limit: number,
  partyName = '',
): void {
  const total = round2(amount + priorCash);
  if (
    tenderThresholdDecision({
      cashAmount: amount,
      priorCash,
      billValue: 0,
      cashLimit: limit,
      panCardVal: Number.POSITIVE_INFINITY,
    }).cashBlocked
  ) {
    throw new FinanceValidationError(
      `Cash Recieved Limit Amount = ${limit} \r\nOld Ledr Value Is ${priorCash} \r\nAnd Total Cash Amount Is ${total} \r\nYou Can Not Receive More Then Cash Limit...\r\nParty Name Is ${partyName} `,
    );
  }
}

type VoucherKey = {
  CO_CODE: string;
  LC_CODE: string;
  CO_YEAR: string;
  CO_BOOK: string;
  VCH_NO: string;
};

/** A balanced two-line transfer ledger: Dr `drAc` / Cr `crAc` for `amount` (Req 13.1). */
export function buildTransferLedger(
  key: VoucherKey,
  vchType: string,
  drAc: string,
  crAc: string,
  amount: number,
): LedgerLine[] {
  const base = { ...key, VCH_TYPE: vchType };
  return [
    { ...base, AC_CODE: drAc, DR_AMT: amount, CR_AMT: 0, SIGN: 'D' },
    { ...base, AC_CODE: crAc, DR_AMT: 0, CR_AMT: amount, SIGN: 'C' },
  ];
}

/**
 * The cash/bank ledger code for a payment mode: the account the caller resolved (explicit bank, or the book's
 * configured slot), refusing when the needed one is absent (P0-04: the old literals 'CASH'/'BANK' are not accounts).
 */
export function settlementAc(
  mode: PayMode,
  bankAc?: string,
  cashAc?: string,
  context = 'settlement',
): string {
  return mode === 'cash'
    ? requirePostingAccount('cash-settlement', cashAc, `${context} settles in cash`)
    : requirePostingAccount('bank-settlement', bankAc, `${context} settles by ${mode}`);
}

const numv = (v: unknown): number => Number(v ?? 0);
const round2 = (n: number): number => round(n, 2);

/**
 * One TR_CASH grid row as the API takes it. `amount`, `kasar` and `itDesc` are the Amount, Kasar and Remark cells;
 * `bankCharges`, `chqNo`, `clrDate` are the bank layout's Charges, Chq No and Clearing Dt cells and `chqPrintName`
 * and `bankName` the Chq Ac Name and Bank Name boxes (TR_CASH.cs:1730-1830, :3699-3736). An omitted cell is what
 * the desktop writes for an empty one: '' for text, 0 for amounts, the voucher date for the clearing date.
 */
export interface ReceiptPaymentLine {
  own?: unknown; // S9a, WithOwn of shopConfig/ownValues.ts
  partyAc: string;
  partyName?: string;
  amount: number;
  kasar?: number;
  itDesc?: string;
  empCode?: string;
  bankCharges?: number;
  chqNo?: string;
  clrDate?: Date | string;
  chqPrintName?: string;
  bankName?: string;
  /**
   * CASH_DATA.SR_NO, the row's own number in the grid (TR_CASH.cs:3034). A row the operator blanked or left empty is not
   * saved and the rows below it keep their numbers, so the saved numbers may have gaps. Omitted: 1, 2, 3 in order.
   */
  srNo?: number;
}
export interface ReceiptPaymentLinesInput {
  own?: unknown; // S9a, WithOwn of shopConfig/ownValues.ts
  scope: VoucherScope;
  mode?: PayMode; // cash|cheque|card|upi|bank
  bankAc?: string; // cash/bank ledger (defaults to the book's slot 1)
  chqNo?: string;
  vchDate?: Date | string;
  /** mTime, the clock the form opened with (`GET /receipts/entry-state`): a create stores it as VCH_TIME with the voucher date. */
  vchTime?: string;
  kasarAc?: string;
  empCode?: string; // header-level employee
  mainUser?: string;
  /** Chq Ac Name and Bank Name boxes applied to every line that does not carry its own. */
  chqPrintName?: string;
  bankName?: string;
  /** The version the voucher was opened with (its GET's `version`); absent for a create and from an older page. */
  expectedVersion?: string;
  lines: ReceiptPaymentLine[];
}

interface CashVoucherFields extends WithOwn {
  /** The own values of the one line, which the single form has no list for; `own` is the voucher's. */
  lineOwn?: unknown;
  scope: VoucherScope;
  partyAc: string; // who paid us / who we pay
  partyName?: string;
  amount: number;
  mode: PayMode;
  bankAc?: string; // cash/bank ledger (defaults by mode)
  chqNo?: string;
  vchDate?: Date | string;
  vchTime?: string; // mTime, as on ReceiptPaymentLinesInput
  /** The employee box (TR_CASH tEmpCode), stored in CASH_DATA.EMP_CODE. */
  empCode?: string;
  kasar?: number; // write-off applied against the party
  kasarAc?: string;
  mainUser?: string;
  itDesc?: string;
  bankCharges?: number;
  clrDate?: Date | string;
  chqPrintName?: string;
  bankName?: string;
  /** The version the voucher was opened with (its GET's `version`); absent for a create and from an older page. */
  expectedVersion?: string;
}

export interface ReceiptInput extends CashVoucherFields {
  // Payment-mode detail (desktop TR_CARD_REC / TR_UPI_REC):
  cardCommissionPct?: number; // card mode: bank/card commission % (default 0) → CARD_COM_AMT, net to bank
  upiId?: string; // upi mode: UPI transaction id / VPA ref
}
export type PaymentInput = CashVoucherFields;

export interface FinanceResult {
  vchNo: number;
  /** The edit left nothing in the grid, so the voucher was removed (gridIsEmptied). */
  emptied?: true;
}

type FinanceWriteContext = { tx: any; identity: VoucherIdentity; reTrfr?: 'Y' | 'N' } & {
  savedOwn?: StoredOwnValues;
};

interface CashWrite extends WithOwn {
  savedOwn?: StoredOwnValues;
  tx: any;
  scope: VoucherScope & { coYear: string; coBook: string };
  direction: CashDirection;
  mode: PayMode;
  identity: VoucherIdentity;
  /** EntryMode 'A': the voucher is new, not an edit. */
  isNew: boolean;
  lines: ReceiptPaymentLine[];
  bankAc?: string;
  kasarAc?: string;
  empCode?: string;
  headerChqNo?: string;
  headerChqPrintName?: string;
  headerBankName?: string;
  /** CASH_DATA.RE_TRFR: 'Y' when an edit saves a voucher that had been transferred (TR_CASH.cs:2767-2771, :3051-3058). */
  reTrfr?: 'Y' | 'N';
  /** The receipt-only card / UPI detail tables (single receipt, desktop TR_CARD_REC / TR_UPI_REC). */
  detail?: (ctx: { key: VoucherKey; settleAc: string }) => Promise<VoucherWrite[]>;
}

const clip = (value: unknown, width: number): string => text(value).slice(0, width);
/**
 * A box the operator types in (Remark, Chq Ac Name, Bank Name): TR_CASH_KeyPress (TR_CASH.cs:2862-2875, KeyPreview :1719)
 * replaces every key with its upper-case and swallows the apostrophe, so the form can hold no other text (U211). The
 * screen applies it as the operator types; the writer applies it to what it is sent, so a voucher posted by any other client
 * holds the same text. Typing stops at the box's width, so the text is cut after the rule, not before.
 */
const typedClip = (value: unknown, width: number): string =>
  contraTyped(text(value)).slice(0, width);

/** B359: every party of the grid is in the company, or was already on the voucher that is edited. */
async function assertPartiesTx(
  tx: any,
  scope: VoucherScope,
  lines: ReadonlyArray<{ partyAc: string }>,
  saved: readonly string[] = [],
): Promise<void> {
  const parties = lines.map((line) => line.partyAc);
  const refusal = await codeNotInCompanyTx(tx, scope, 'Account', parties, saved);
  if (refusal) throw new FinanceValidationError(refusal);
}

/**
 * Write ONE TR_CASH voucher: CASH_DATA (one row per grid line, TR_CASH.cs:3011-3069), the ledger legs
 * (Cash_Ledr/Bank_Ledr, Ac_Ledr.cs:565-610), the day book (Cash_Rojmel/Bank_Rojmel, Ac_Rojmel.cs:179-219) and the
 * hidden voucher identity in TEMP_BOOK_DATA (:2995-3004). Receipts, payments, one party or a grid, create or edit
 * all come through here, so the four menus cannot drift apart again.
 */
async function writeCashVoucherTx(w: CashWrite): Promise<FinanceResult & { total: number }> {
  const { tx, scope, direction, mode, identity } = w;
  const tenantId = scope.tenantId;
  // CARD/UPI are a web extension behind a plan flag (default on). Off, the form is desktop TR_CASH: the book decides
  // cash or bank (TR_CASH.cs:1743-1797) and Save writes CASH_DATA only (:2995-3060), so the modes are refused.
  if (
    (mode === 'card' || mode === 'upi') &&
    !(await tenantFeatureEnabledTx(tx, tenantId, CASH_BANK_CARD_UPI))
  )
    throw new FinanceValidationError(
      `the ${mode.toUpperCase()} mode is not enabled for this company; use CASH, BANK or CHEQUE`,
    );
  const empCode = await financeEmployeeTx(tx, scope, w.empCode);
  // TR_CASH.cs:2928-2932 (Q12): a new voucher is refused in a company of type B; an edit is not.
  if (w.isNew)
    assertNotCompanyTypeB({
      companyTypes: (await loadSaveGuardFactsTx(tx, scope)).companyTypes,
      isNew: true,
    });
  await assertFinanceVoucherDateTx(tx, scope, identity.voucherDate);
  if (w.isNew) await assertPartiesTx(tx, scope, w.lines); // an edit: before the saved rows are deleted
  // The book first: a receipt must land in a receipt book, a payment in a payment book, matching the mode.
  const book = await financeBookTx(tx, scope, direction, mode);
  const layout = layoutOf(book, mode);
  const settleAc = await financeSettlementAccountTx(tx, scope, book, direction, mode, w.bankAc);
  // Cash-receipt ceiling (TR_CASH.cs:2913-2922, CASH REC only): this + the party's prior cash may not exceed
  // CO_SET.CASH_LIMIT, with no PAN escape. Resolved before the writes: the ceiling counts prior cash against
  // THIS account.
  if (direction === 'receipt' && mode === 'cash') {
    const limit = await cashLimitTx(tx, tenantId, scope.coCode);
    for (const line of w.lines) {
      // A kasar-only line moves no cash, so the ceiling has nothing to measure.
      if (round2(Number(line.amount) || 0) === 0) continue;
      const prior = await partyCashReceivedTx(tx, scope, line.partyAc, settleAc);
      assertCashReceiptCeiling(Number(line.amount), prior, limit, line.partyName);
    }
  }
  const vchDate = identity.voucherDate;
  const rows: CashGridRow[] = w.lines.map((line, index) => ({
    srNo: line.srNo ?? index + 1,
    partyAc: text(line.partyAc),
    partyName: clip(line.partyName, 50),
    recAmt: round2(numv(line.amount)),
    kasar: round2(numv(line.kasar)),
    charges: round2(numv(line.bankCharges)),
    // U211: the Remark, held as the form holds it (typedClip below).
    itDesc: contraTyped(text(line.itDesc)),
    chqNo: clip(line.chqNo ?? w.headerChqNo, 10),
    vchDate,
    clrDate: line.clrDate ? new Date(line.clrDate) : vchDate,
  }));
  const totalAmt = round2(rows.reduce((s, r) => s + r.recAmt, 0));
  // Each row posts its own legs, so the accounts are needed when any row has the figure, also where the rows' figures,
  // which may be negative (TR_CASH.cs:3041-3043), cancel out.
  const kasarRow = rows.find((r) => r.kasar !== 0);
  const hasCharges = rows.some((r) => r.charges !== 0);
  if (hasCharges && layout !== 'bank')
    throw new FinanceValidationError(
      `bank charges belong to a bank ${direction}; book ${scope.coBook} is a cash book`,
    );
  const kasarAc = kasarRow
    ? await kasarAccountTx(tx, scope, w.kasarAc, settleAc, kasarRow.kasar)
    : '';
  // The bank layout's Charges column posts against BOOK_DETL slot 3 (Ac_Ledr.cs:597, :609; Ac_Rojmel.cs:205, :217).
  const chargesAc = hasCharges ? await resolveBookSlotAccountTx(tx, scope, 'bank-charges', 3) : '';
  const key: VoucherKey = {
    CO_CODE: scope.coCode,
    LC_CODE: scope.lcCode,
    CO_YEAR: scope.coYear,
    CO_BOOK: scope.coBook,
    VCH_NO: identity.voucherNo,
  };
  const facts = {
    key,
    coBook: key.CO_BOOK,
    vchNo: key.VCH_NO,
    layout,
    direction,
    shortName: book.shortName,
    mainBook: book.mainBook,
    dataType: book.dataType,
    hiddenVoucherNo: identity.hiddenVoucherNo,
    mainUser: identity.mainUser,
    voucherTime: identity.voucherTime,
    scope: { coCode: scope.coCode, lcCode: scope.lcCode, coYear: scope.coYear },
    accounts: { settle: settleAc, kasar: kasarAc, charges: chargesAc },
  };
  const posting = cashBankPostInput(facts, rows);
  // REC_AC_CODE is not a TR_CASH column (TR_CASH.cs:3016-3062 never sets it; only Bill To Bill does,
  // TR_BILL_TO.cs:4789). The web keeps it ONLY when the settlement account is not the one the book names in slot 1,
  // which is the one thing a reopened voucher could not otherwise recover (a generic book's bank account, or an
  // account the operator chose over the book's).
  const slotOne = await resolveBookSlotAccountTx(tx, scope, 'cash-settlement', 1).catch(() => '');
  const recAcCode = settleAc !== slotOne ? settleAc : null;
  const cashRows = rows.map((r, index) => {
    const line = w.lines[index]!;
    return {
      ...key,
      SR_NO: r.srNo,
      VCH_DATE: vchDate,
      // TR_CASH.cs:3022-3029: the grid's Clearing Dt cell, the voucher date when it is empty.
      CLR_DATE: r.clrDate,
      VCH_TYPE: book.shortName,
      INOUT_TYPE: book.inout || (direction === 'receipt' ? 'I' : 'O'),
      // TR_CASH.cs:3032 writes 'C' for every cash and bank book; BOOK_NAME is the book's MAIN_BOOK (:3033).
      ENTRY_TYPE: 'C',
      BOOK_NAME: book.mainBook,
      AC_CODE: r.partyAc,
      AC_NAME: r.partyName,
      REC_AMT: r.recAmt,
      BANK_CHARGES: r.charges,
      KASAR_AMT: r.kasar,
      IT_DESC: r.itDesc,
      CHQ_NO: r.chqNo,
      CHQ_PRINT_NAME: typedClip(line.chqPrintName ?? w.headerChqPrintName, 255),
      BANK_NAME: w.detail ? '' : typedClip(line.bankName ?? w.headerBankName, 50),
      REC_AC_CODE: recAcCode,
      VCH_TIME: identity.voucherTime,
      HD_VCH_NO: identity.hiddenVoucherNo,
      EMP_CODE: empCode || null,
      DATA_TRFR: 'N',
      RE_TRFR: w.reTrfr ?? 'N',
      MAIN_USER: identity.mainUser || null,
      USER_UPDATE: 'N',
      USER_DELETE: 'N',
    };
  });
  const writes: VoucherWrite[] = [{ table: 'CASH_DATA', rows: cashRows }];
  if (w.detail) writes.push(...(await w.detail({ key, settleAc })));
  writes.push(...(posting.writes ?? []));
  // B105: Ac_Tax.Vch_Remark(book, vch, 3) after every save (TR_CASH.cs:3091): one REMARK_DATA row per CASH_DATA row
  // with a Remark, SR_NO from the row, AC_NAME from AC_MAST and MAIN_BOOK from the book (Ac_Tax.cs:684-686).
  const remarked = rows.filter((r) => r.itDesc.trim() !== '');
  if (remarked.length) {
    const names: Array<{ c: string; n: string | null }> = await tx.$queryRawUnsafe(
      `SELECT "AC_CODE" c, "AC_NAME" n FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2
        AND "AC_CODE" = ANY($3::text[])`,
      tenantId,
      scope.coCode,
      [...new Set(remarked.map((r) => r.partyAc))],
    );
    const nameOf = new Map(names.map((n) => [text(n.c), n.n]));
    writes.push({
      table: 'REMARK_DATA',
      rows: remarked.map((r) => ({
        ...key,
        SR_NO: r.srNo,
        VCH_DATE: vchDate,
        AC_CODE: r.partyAc,
        AC_NAME: nameOf.get(r.partyAc) ?? null,
        MAIN_BOOK: book.mainBook,
        VCH_REMARK: clip(r.itDesc, 250),
      })),
    });
  }
  await insertHiddenIdentityTx(tx, scope, identity, book.name);
  // The lock date is the VOUCHER's, not the clearing date the bank legs may be dated on (TR_CASH.cs:2943).
  await assertPeriodOpen(tx, tenantId, {
    ledger: { table: 'AC_DATA', lines: [{ CO_CODE: scope.coCode, VCH_DATE: vchDate }] },
  });
  await postVoucherTx(tx, tenantId, { ...posting, writes });
  const ownLines = ownLinesAt(rows.map((r, index) => [r.srNo, w.lines[index]!] as const));
  await writeOwnValuesTx(tx, 'cash', scope, key.VCH_NO, w, ownLines, w.savedOwn);
  return { vchNo: identity.vchNo, total: totalAmt };
}

/** One party, one grid row: the page's single-party mode. */
async function postCash(
  prisma: any,
  direction: CashDirection,
  input: ReceiptInput | PaymentInput,
  lifecycle?: FinanceWriteContext,
): Promise<FinanceResult> {
  if (!input.partyAc) throw new FinanceValidationError('party account is required');
  const mode = String(input.mode || 'cash').toLowerCase() as PayMode;
  // TR_CASH.cs:3014 saves a row whose Amount + Kasar is not zero, so a balance written off with no money moving is a
  // voucher, and a negative figure is saved as typed (:3041-3043). A card or UPI receipt (a web mode) records the money
  // that moved, so it needs an Amount above 0.
  const [amount, kasar] = [round2(numv(input.amount)), round2(numv(input.kasar))];
  const webMode = mode === 'card' || mode === 'upi';
  if (round2(amount + kasar) === 0 || (webMode && !(amount > 0)))
    throw new FinanceValidationError('amount must be positive');
  const scope = completeFinanceScope(input.scope);
  const vchDate = voucherDate(input.vchDate);
  // U204: a create stores the clock its form opened with (an edit keeps the saved one, TR_CASH.cs:2763, :3048).
  const voucherTime = lifecycle ? undefined : entryVoucherTime(vchDate, input.vchTime);
  const receipt = direction === 'receipt' ? (input as ReceiptInput) : undefined;
  const cardOrUpi = receipt && (mode === 'card' || mode === 'upi');
  const write = async (tx: any, identity: VoucherIdentity): Promise<FinanceResult> => {
    const { vchNo } = await writeCashVoucherTx({
      tx,
      scope,
      direction,
      mode,
      identity,
      isNew: !lifecycle,
      lines: [
        {
          partyAc: input.partyAc,
          partyName: input.partyName,
          amount: input.amount,
          kasar: input.kasar,
          itDesc: input.itDesc,
          bankCharges: input.bankCharges,
          chqNo: input.chqNo,
          clrDate: input.clrDate,
          chqPrintName: input.chqPrintName,
          bankName: input.bankName,
          own: input.lineOwn,
        },
      ],
      own: input.own,
      savedOwn: lifecycle?.savedOwn,
      bankAc: input.bankAc,
      kasarAc: input.kasarAc,
      empCode: input.empCode,
      reTrfr: lifecycle?.reTrfr,
      detail: cardOrUpi
        ? ({ key, settleAc }) => cardOrUpiWrites(tx, scope, receipt!, mode, identity, key, settleAc)
        : undefined,
    });
    return { vchNo };
  };
  if (lifecycle) return write(lifecycle.tx, lifecycle.identity);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const created = await createFinanceIdentityTx(tx, scope, vchDate, input.mainUser);
    return write(tx, voucherTime ? { ...created, voucherTime } : created);
  });
}

/** Payment-mode detail tables (desktop TR_CARD_REC / TR_UPI_REC): additive to the CASH_DATA row. */
async function cardOrUpiWrites(
  tx: any,
  scope: VoucherScope,
  input: ReceiptInput,
  mode: PayMode,
  identity: VoucherIdentity,
  key: VoucherKey,
  settleAc: string,
): Promise<VoucherWrite[]> {
  const vchType = (await configuredBookTx(tx, scope)).shortName;
  const vchDate = identity.voucherDate;
  if (mode === 'card') {
    const behavior = await resolveSettingsBehaviorTx(tx, scope);
    const comPct = round2(numv(input.cardCommissionPct));
    const comAmt = round2((input.amount * comPct) / 100);
    const net = round2(input.amount - comAmt);
    return [
      {
        table: 'CARD_DATA',
        rows: [
          {
            ...key,
            VCH_TYPE: vchType,
            INOUT_TYPE: 'I',
            ENTRY_TYPE: 'C',
            BOOK_NAME: 'BANK REC',
            VCH_TIME: vchDate,
            VCH_DATE: vchDate,
            AC_CODE: input.partyAc,
            AC_NAME: input.partyName ?? null,
            CARD_AMT: input.amount,
            CARD_COM_PRC: comPct,
            CARD_COM_AMT: comAmt,
            CARD_REC_AMT: net,
            BANK_ACCD: settleAc,
            BANK_NAME: input.bankName ?? null,
            BANK_NET_AMT: net,
            // TR_SALE.cs:18936 opens CARD ADJUST when CARD_COM_ADJ=Y; persist the workflow marker.
            IT_DESC: behavior.cardCommissionAdjustment
              ? 'Card receipt — adjustment required'
              : 'Card receipt',
            HD_VCH_NO: identity.hiddenVoucherNo,
            MAIN_USER: identity.mainUser || null,
            DATA_TRFR: 'N',
          },
        ],
      },
    ];
  }
  return [
    {
      table: 'UPI_DATA',
      rows: [
        {
          ...key,
          SR_NO: 1,
          VCH_DATE: vchDate,
          VCH_TIME: vchDate,
          AC_CODE: input.partyAc,
          UPI_AC_CODE: settleAc,
          UPI_AC_NAME: input.bankName ?? null,
          UPI_AMT: input.amount,
          UPI_ID: input.upiId ?? input.chqNo ?? null,
          HD_VCH_NO: identity.hiddenVoucherNo,
          MAIN_USER: identity.mainUser || null,
          UPI_TYPE: 'R',
        },
      ],
    },
  ];
}

/** Receipt (money IN): Dr cash/bank, Cr party. Header → CASH_DATA. */
export async function postReceipt(
  prisma: any,
  input: ReceiptInput,
  lifecycle?: FinanceWriteContext,
): Promise<FinanceResult> {
  return postCash(prisma, 'receipt', input, lifecycle);
}

/** Payment (money OUT): Dr party, Cr cash/bank. Header → CASH_DATA, as TR_CASH (TR_CASH.cs:3005). */
export async function postPayment(
  prisma: any,
  input: PaymentInput,
  lifecycle?: FinanceWriteContext,
): Promise<FinanceResult> {
  return postCash(prisma, 'payment', input, lifecycle);
}

/** The TR_CASH grid: one CASH_DATA row, one ledger pair and one day-book row set per line. */
async function postCashLines(
  prisma: any,
  direction: CashDirection,
  input: ReceiptPaymentLinesInput,
): Promise<FinanceResult & { total: number }> {
  const lines = gridLinesToSave(
    input.lines,
    `at least one ${direction} line (party + amount) is required`,
  );
  const mode = String(input.mode || 'cash').toLowerCase() as PayMode;
  const scope = completeFinanceScope(input.scope);
  const vchDate = voucherDate(input.vchDate);
  const voucherTime = entryVoucherTime(vchDate, input.vchTime);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const created = await createFinanceIdentityTx(tx, scope, vchDate, input.mainUser);
    return writeCashVoucherTx({
      tx,
      scope,
      direction,
      mode,
      identity: voucherTime ? { ...created, voucherTime } : created,
      isNew: true,
      lines,
      own: input.own,
      bankAc: input.bankAc,
      kasarAc: input.kasarAc,
      empCode: input.empCode,
      headerChqNo: input.chqNo,
      headerChqPrintName: input.chqPrintName,
      headerBankName: input.bankName,
    });
  });
}

export async function postReceiptLines(
  prisma: any,
  input: ReceiptPaymentLinesInput,
): Promise<FinanceResult & { total: number }> {
  return postCashLines(prisma, 'receipt', input);
}

export async function postPaymentLines(
  prisma: any,
  input: ReceiptPaymentLinesInput,
): Promise<FinanceResult & { total: number }> {
  return postCashLines(prisma, 'payment', input);
}

/** Every table a TR_CASH voucher writes: rebuilt on an edit, removed on a delete (TR_CASH.cs:3217-3223). */
export const CASH_WRITE_TABLES = [
  'CASH_DATA',
  'CARD_DATA',
  'UPI_DATA',
  'AC_DATA',
  'ROJ_MEL_DATA',
  'REMARK_DATA',
] as const;
/** A payment saved before payments moved to CASH_DATA: PAY_DATA (+ PAY_DETL for a grid), AC_DATA, ROJ_MEL_DATA. */
const LEGACY_WRITE_TABLES = [...LEGACY_PAYMENT_TABLES, 'AC_DATA', 'ROJ_MEL_DATA'] as const;

/**
 * TR_CASH.cs:2767-2771 and :3051-3058: a voucher reopened with DATA_TRFR or RE_TRFR 'Y' counts as transferred, and
 * the save writes RE_TRFR 'Y' for it ('N' otherwise), so the data-transfer utility knows it changed after it was sent.
 * The desktop reads the first row of the voucher.
 */
async function cashReTransferredTx(
  tx: any,
  scope: VoucherScope & { coYear: string; coBook: string },
  voucherNo: string,
): Promise<'Y' | 'N'> {
  const rows: Array<{ d: string | null; r: string | null }> = await tx.$queryRawUnsafe(
    `SELECT "DATA_TRFR" d, "RE_TRFR" r FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
      AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO" NULLS FIRST, row_id LIMIT 1`,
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

/** The tables whose rows make a voucher's version, by the table that holds its header. */
const versionTables = (table: 'CASH_DATA' | 'PAY_DATA') =>
  table === 'CASH_DATA' ? CASH_WRITE_TABLES : LEGACY_WRITE_TABLES;

/** After the header lock: refuse a change or a delete of a voucher that is no longer the one the user opened. */
const assertOpenedVersionTx = async (
  tx: any,
  table: 'CASH_DATA' | 'PAY_DATA',
  scope: VoucherScope,
  voucherNo: string,
  expectedVersion: string | undefined,
) =>
  expectedVersion === undefined
    ? undefined
    : assertVoucherVersionTx(
        tx,
        versionTables(table),
        versionKeyOf(scope, voucherNo),
        expectedVersion,
      );

/** Which header table holds a voucher: CASH_DATA, or (a payment only) the legacy PAY_DATA. */
async function headerTableTx(
  tx: any,
  scope: VoucherScope & { coYear: string; coBook: string },
  voucherNo: string,
  direction: CashDirection,
): Promise<'CASH_DATA' | 'PAY_DATA'> {
  const has = async (table: string): Promise<boolean> =>
    (
      (await tx.$queryRawUnsafe(
        `SELECT 1 FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 1`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
        scope.coYear,
        scope.coBook,
        voucherNo,
      )) as unknown[]
    ).length > 0;
  if (await has('CASH_DATA')) return 'CASH_DATA';
  if (direction === 'payment' && (await has('PAY_DATA'))) return 'PAY_DATA';
  return 'CASH_DATA';
}

/**
 * Edit a single-party voucher: replace the write set and repost in one transaction. A cell the page does not carry
 * (narration, charges, clearing date, cheque print name, bank name) keeps its saved value when the request omits
 * it, so an unchanged save is a no-op (a clearing date is kept only when it was not simply the voucher date).
 */
async function editCash(
  prisma: any,
  direction: CashDirection,
  input: ReceiptInput | PaymentInput,
  requestedVoucherNo: number | string,
): Promise<FinanceResult> {
  const scope = completeFinanceScope(input.scope);
  const requestedDate = voucherDate(input.vchDate);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    // TR_CASH.cs:2937-2947 checks the year before the lock date that editIdentityTx enforces.
    await assertFinanceVoucherDateTx(tx, scope, requestedDate);
    const voucherNo = formatVoucherNo(requestedVoucherNo);
    const table = await headerTableTx(tx, scope, voucherNo, direction);
    const { identity } = await editIdentityTx(tx, {
      table,
      scope,
      requestedVoucherNo,
      requestedDate,
      // A grid voucher's rows differ in SR_NO, so this refuses ("voucher is ambiguous") rather than collapse a
      // multi-line voucher into one line; the screen offers no single-line edit for it.
      extraColumns: table === 'CASH_DATA' ? ['SR_NO'] : [],
      // TR_CASH.cs:2976-3004 gives a NEW cash voucher its hidden number. A payment saved in PAY_DATA before payments
      // moved to CASH_DATA has none, and this single-party edit cannot rebuild its PAY_DETL lines.
      blankHiddenRefusal:
        table === 'PAY_DATA'
          ? 'Cannot edit this legacy payment: it has no hidden voucher number. Its saved payment lines must be migrated before editing.'
          : undefined,
    });
    await assertOpenedVersionTx(tx, table, scope, voucherNo, input.expectedVersion);
    const saved = await savedCodesTx(tx, scope, voucherNo, 'AC_CODE', [table]);
    await assertPartiesTx(tx, scope, [input], saved);
    const reTrfr = table === 'CASH_DATA' ? await cashReTransferredTx(tx, scope, voucherNo) : 'N';
    let merged = input;
    if (table === 'CASH_DATA') {
      const saved: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
        `SELECT "IT_DESC","BANK_CHARGES","BANK_NAME","CHQ_PRINT_NAME","CLR_DATE"::text cd
           FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
            AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 1`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
        scope.coYear,
        scope.coBook,
        voucherNo,
      );
      const s = saved[0];
      if (s) {
        const keptClr = s.cd ? toIsoDate(s.cd) : undefined; // the cell is read back (TR_CASH.cs:2821, B367)
        merged = {
          ...input,
          itDesc: input.itDesc ?? text(s.IT_DESC),
          bankCharges: input.bankCharges ?? numv(s.BANK_CHARGES),
          bankName: input.bankName ?? text(s.BANK_NAME),
          chqPrintName: input.chqPrintName ?? text(s.CHQ_PRINT_NAME),
          clrDate: input.clrDate ?? keptClr,
        };
      }
    }
    const savedOwn = await storedOwnValuesTx(tx, 'cash', scope, voucherNo);
    await replaceWriteSetTx(
      tx,
      scope,
      identity.voucherNo,
      identity.hiddenVoucherNo,
      table === 'CASH_DATA' ? CASH_WRITE_TABLES : LEGACY_WRITE_TABLES,
    );
    return postCash(prisma, direction, merged, { tx, identity, reTrfr, savedOwn });
  });
}

export async function editReceipt(
  prisma: any,
  input: ReceiptInput,
  requestedVoucherNo: number | string,
): Promise<FinanceResult> {
  return editCash(prisma, 'receipt', input, requestedVoucherNo);
}

/** Edit a single-party payment (mirror editReceipt). A payment saved in PAY_DATA is rewritten into CASH_DATA. */
export async function editPayment(
  prisma: any,
  input: PaymentInput,
  requestedVoucherNo: number | string,
): Promise<FinanceResult> {
  return editCash(prisma, 'payment', input, requestedVoucherNo);
}

/**
 * Edit a TR_CASH voucher from its whole grid (B09). TR_CASH opens a saved voucher into the grid, whatever its row
 * count (DISPLAY_DATA, TR_CASH.cs:2742-2834), and Save in edit mode deletes the voucher's write set and writes it
 * again from the grid as it stands (:2995-3069, :3217-3223). The grid replaces the voucher: a cell the request omits
 * is an empty cell (the desktop's own default), so a client must send back every cell it read. The voucher keeps its
 * number, hidden number, user and time; it may shrink or grow, and a one-line voucher may become a grid. A grid with
 * nothing left in it removes the voucher (gridIsEmptied), logged as the Delete button logs it.
 */
async function editCashLines(
  prisma: any,
  direction: CashDirection,
  input: ReceiptPaymentLinesInput,
  requestedVoucherNo: number | string,
): Promise<FinanceResult & { total: number }> {
  const emptied = gridIsEmptied(input.lines);
  const lines = emptied
    ? []
    : gridLinesToSave(input.lines, `at least one ${direction} line (party + amount) is required`);
  const mode = String(input.mode || 'cash').toLowerCase() as PayMode;
  const scope = completeFinanceScope(input.scope);
  const requestedDate = voucherDate(input.vchDate);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    // TR_CASH.cs:2937-2947 checks the year before the lock date that editIdentityTx enforces.
    await assertFinanceVoucherDateTx(tx, scope, requestedDate);
    const voucherNo = formatVoucherNo(requestedVoucherNo);
    const table = await headerTableTx(tx, scope, voucherNo, direction);
    if (table === 'PAY_DATA')
      throw new FinanceValidationError(
        'Cannot edit this legacy payment grid: it was saved in PAY_DATA/PAY_DETL before payments moved to CASH_DATA. Delete it and enter it again.',
      );
    if (emptied) {
      await financeEmployeeTx(tx, scope, input.empCode); // :2907-2911, before anything is deleted
      await deleteCashTx(tx, scope, direction, {
        voucherNo,
        requestedDate,
        deleteUser: input.mainUser,
        expectedVersion: input.expectedVersion,
      });
      return { vchNo: Number(voucherNo), total: 0, emptied: true as const };
    }
    // No SR_NO in the identity columns: every row of a grid voucher shares its number, date, time and user.
    const { identity } = await editIdentityTx(tx, {
      table,
      scope,
      requestedVoucherNo,
      requestedDate,
    });
    await assertOpenedVersionTx(tx, table, scope, voucherNo, input.expectedVersion);
    const saved = await savedCodesTx(tx, scope, voucherNo, 'AC_CODE', [table]);
    await assertPartiesTx(tx, scope, lines, saved);
    const reTrfr = await cashReTransferredTx(tx, scope, identity.voucherNo);
    const savedOwn = await storedOwnValuesTx(tx, 'cash', scope, voucherNo);
    await replaceWriteSetTx(
      tx,
      scope,
      identity.voucherNo,
      identity.hiddenVoucherNo,
      CASH_WRITE_TABLES,
    );
    return writeCashVoucherTx({
      tx,
      scope,
      direction,
      mode,
      identity,
      isNew: false,
      lines,
      own: input.own,
      savedOwn,
      bankAc: input.bankAc,
      kasarAc: input.kasarAc,
      empCode: input.empCode,
      headerChqNo: input.chqNo,
      headerChqPrintName: input.chqPrintName,
      headerBankName: input.bankName,
      reTrfr,
    });
  });
}

export async function editReceiptLines(
  prisma: any,
  input: ReceiptPaymentLinesInput,
  requestedVoucherNo: number | string,
): Promise<FinanceResult & { total: number }> {
  return editCashLines(prisma, 'receipt', input, requestedVoucherNo);
}

export async function editPaymentLines(
  prisma: any,
  input: ReceiptPaymentLinesInput,
  requestedVoucherNo: number | string,
): Promise<FinanceResult & { total: number }> {
  return editCashLines(prisma, 'payment', input, requestedVoucherNo);
}

/** Delete a whole TR_CASH voucher (every grid row), audited per row (TR_CASH.cs:3200-3227). */
async function deleteCash(
  prisma: any,
  direction: CashDirection,
  input: {
    scope: VoucherScope;
    vchNo: number | string;
    deleteUser?: string;
    book?: unknown;
    expectedVersion?: string;
  },
): Promise<{ reversed: true }> {
  const scope = completeFinanceScope(input.scope);
  return withTxBudget(prisma, scope.tenantId, 'voucher', (tx: any) =>
    deleteCashTx(tx, scope, direction, {
      voucherNo: formatVoucherNo(input.vchNo),
      requestedDate: businessDate(),
      deleteUser: input.deleteUser,
      expectedVersion: input.expectedVersion,
    }),
  );
}

async function deleteCashTx(
  tx: any,
  scope: VoucherScope & { coYear: string; coBook: string },
  direction: CashDirection,
  input: { voucherNo: string; requestedDate: Date; deleteUser?: string; expectedVersion?: string },
): Promise<{ reversed: true }> {
  const { voucherNo } = input;
  const table = await headerTableTx(tx, scope, voucherNo, direction);
  const book = await configuredBookTx(tx, scope);
  let header: Record<string, unknown>;
  let hiddenVoucherNo: string;
  let rows: Array<{
    srNo: number;
    acCode: unknown;
    acName: unknown;
    valueDr: number;
    valueCr: number;
    description: string;
  }>;
  let tables: readonly string[];
  if (table === 'CASH_DATA') {
    const edit = await editIdentityTx(tx, {
      table,
      scope,
      requestedVoucherNo: voucherNo,
      requestedDate: input.requestedDate,
      extraColumns: ['INOUT_TYPE'],
    });
    await assertOpenedVersionTx(tx, table, scope, voucherNo, input.expectedVersion);
    header = edit.persisted;
    hiddenVoucherNo = edit.identity.hiddenVoucherNo;
    const lineRows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "SR_NO","AC_CODE","AC_NAME","REC_AMT","IT_DESC" FROM "CASH_DATA" WHERE tenant_id=$1
        AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6
        ORDER BY "SR_NO" NULLS FIRST, row_id`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      voucherNo,
    );
    const card: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "CARD_AMT","IT_DESC" FROM "CARD_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2
       AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 FOR UPDATE`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      voucherNo,
    );
    const source = card[0];
    const inout = text(header.INOUT_TYPE);
    rows = lineRows.map((r, i) => ({
      srNo: Number(r.SR_NO ?? 0) || i + 1,
      acCode: r.AC_CODE,
      acName: r.AC_NAME,
      valueDr: source ? 0 : inout === 'O' ? numv(r.REC_AMT) : 0,
      valueCr: source ? numv(source.CARD_AMT) : inout === 'I' ? numv(r.REC_AMT) : 0,
      description: text(source?.IT_DESC ?? r.IT_DESC),
    }));
    tables = CASH_WRITE_TABLES;
  } else {
    // A payment saved in PAY_DATA before payments moved to CASH_DATA: one audit row per allocation line.
    const detail: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "SR_NO","AC_CODE","IT_NAME","NET_AMT","IT_REMARK" FROM "PAY_DETL" WHERE tenant_id=$1
        AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      voucherNo,
    );
    const head: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "VCH_DATE","VCH_TIME","HD_VCH_NO","MAIN_USER","AC_CODE","AC_NAME","NET_AMT","VCH_DESC"
         FROM "PAY_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2
        AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 1 FOR UPDATE`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      voucherNo,
    );
    await assertOpenedVersionTx(tx, table, scope, voucherNo, input.expectedVersion);
    // Older payments have no hidden number (it is what an edit needs), but they can still be deleted.
    header = { VCH_NO: voucherNo, ...head[0] };
    hiddenVoucherNo = text(head[0]?.HD_VCH_NO);
    rows = detail.length
      ? detail.map((r, i) => ({
          srNo: Number(r.SR_NO ?? 0) || i + 1,
          acCode: r.AC_CODE,
          acName: r.IT_NAME,
          valueDr: numv(r.NET_AMT),
          valueCr: 0,
          description: text(r.IT_REMARK),
        }))
      : [
          {
            srNo: 1,
            acCode: head[0]?.AC_CODE,
            acName: head[0]?.AC_NAME,
            valueDr: numv(head[0]?.NET_AMT),
            valueCr: 0,
            description: text(head[0]?.VCH_DESC),
          },
        ];
    tables = LEGACY_WRITE_TABLES;
  }
  await reverseVoucherTx(tx, scope.tenantId, {
    tables: [...tables],
    key: voucherKey(scope, voucherNo),
  });
  await tx.$executeRawUnsafe(
    `DELETE FROM "TEMP_BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 AND "VCH_NO"=$5`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
    hiddenVoucherNo,
  );
  await insertDesktopDeleteAuditTx(tx, {
    scope,
    configuredBook: book,
    header,
    rows: rows.map((r) => ({ ...r, fineType: 'A' })),
    deleteUser: input.deleteUser,
  });
  return { reversed: true as const };
}

export async function deleteReceipt(
  prisma: any,
  input: {
    scope: VoucherScope;
    vchNo: number | string;
    deleteUser?: string;
    book?: unknown;
    expectedVersion?: string;
  },
): Promise<{ reversed: true }> {
  return deleteCash(prisma, 'receipt', input);
}

/** Delete a payment voucher, whichever table holds it (CASH_DATA, or the legacy PAY_DATA). */
export async function deletePayment(
  prisma: any,
  input: {
    scope: VoucherScope;
    vchNo: number | string;
    deleteUser?: string;
    book?: unknown;
    expectedVersion?: string;
  },
): Promise<{ reversed: true }> {
  return deleteCash(prisma, 'payment', input);
}

// A grid voucher is the same voucher as a single one (one CASH_DATA row per line): one delete path.
export const deleteReceiptLines = deleteReceipt;
export const deletePaymentLines = deletePayment;

export interface DeleteFinanceInput {
  scope: VoucherScope;
  vchNo: number | string;
  headerTable: 'CASH_DATA' | 'PAY_DATA' | 'CONTRA_DATA';
  book: string; // CO_BOOK used at creation (RCT/PAY/CON)
  vchType: string;
  deleteUser?: string;
}

/** Delete/reverse a finance voucher: remove header + AC_DATA, write DELETE_DATA (Req 13.4). */
export async function deleteFinance(
  prisma: any,
  input: DeleteFinanceInput,
): Promise<{ reversed: true }> {
  const tenantId = input.scope.tenantId;
  const key: VoucherKey = {
    CO_CODE: input.scope.coCode,
    LC_CODE: input.scope.lcCode,
    CO_YEAR: input.scope.coYear ?? '',
    CO_BOOK: input.scope.coBook ?? input.book,
    VCH_NO: formatVoucherNo(Number(input.vchNo)),
  };
  return withTxBudget(prisma, tenantId, 'voucher', async (tx: any) => {
    await reverseVoucherTx(tx, tenantId, {
      tables: [input.headerTable, 'AC_DATA'],
      key,
      deleteLog: {
        table: 'DELETE_DATA',
        row: { ...key, VCH_TYPE: input.vchType, DELETE_USER: input.deleteUser ?? 'system' },
      },
    });
    return { reversed: true };
  });
}

/** The BOOK_DATA row of a book, retired or not: reading a saved voucher must not depend on CUR_USE. */
async function bookFamilyTx(
  tx: any,
  scope: VoucherScope,
): Promise<{ mainBook: string; slotOne: string }> {
  const rows: Array<{ m: unknown }> = await tx.$queryRawUnsafe(
    `SELECT upper(btrim(coalesce("MAIN_BOOK"::text,''))) m FROM "BOOK_DATA"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4 ORDER BY row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  const slotOne = await resolveBookSlotAccountTx(tx, scope, 'cash-settlement', 1).catch(() => '');
  return { mainBook: text(rows[0]?.m), slotOne };
}

/**
 * Read a saved receipt or payment (TR_CASH DISPLAY_DATA refills the grid from every CASH_DATA row in SR_NO order,
 * TR_CASH.cs:2742-2834). A payment saved in PAY_DATA before this change is read from there.
 */
async function readCash(
  prisma: any,
  direction: CashDirection,
  scope: VoucherScope,
  requestedVoucherNo: number | string,
): Promise<Record<string, unknown>> {
  completeFinanceScope(scope);
  const voucherNo = formatVoucherNo(requestedVoucherNo);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "VCH_NO","VCH_DATE"::text,"VCH_TIME",to_char("VCH_TIME",'HH24:MI:SS') AS vch_time,"HD_VCH_NO","MAIN_USER",
              "AC_CODE","AC_NAME","REC_AMT","KASAR_AMT","BANK_CHARGES","REC_AC_CODE","CHQ_NO","IT_DESC","BOOK_NAME","EMP_CODE",
              "CLR_DATE"::text clr,"CHQ_PRINT_NAME","BANK_NAME","USER_DELETE"
         FROM "CASH_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO" NULLS FIRST, row_id`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      voucherNo,
    );
    if (!rows.length) {
      if (direction === 'payment') {
        const legacy = await readLegacyPaymentTx(tx, scope, voucherNo);
        if (legacy)
          return {
            ...legacy,
            version: await voucherVersionTx(
              tx,
              versionTables('PAY_DATA'),
              versionKeyOf(scope, voucherNo),
            ),
          };
      }
      throw new FinanceValidationError(`${direction} voucher not found: ${voucherNo}`);
    }
    const identityOf = (r: Record<string, unknown>) =>
      ['VCH_DATE', 'VCH_TIME', 'HD_VCH_NO', 'MAIN_USER', 'REC_AC_CODE']
        .map((c) => text(r[c]))
        .join('|');
    if (rows.some((r) => identityOf(r) !== identityOf(rows[0]!)))
      throw new FinanceValidationError(`${direction} voucher is ambiguous: ${voucherNo}`);
    // The wire shape of an ordinary line stays what it was; the bank layout's Charges and a clearing date other than
    // the voucher date appear only when the voucher has them.
    const lines = rows.map((r) => ({
      partyAc: text(r.AC_CODE),
      partyName: text(r.AC_NAME),
      amount: numv(r.REC_AMT),
      kasar: numv(r.KASAR_AMT),
      itDesc: text(r.IT_DESC),
      ...(numv(r.BANK_CHARGES) !== 0 ? { bankCharges: numv(r.BANK_CHARGES) } : {}),
      ...(r.clr && toIsoDate(r.clr) !== toIsoDate(r.VCH_DATE) ? { clrDate: toIsoDate(r.clr) } : {}),
      // The bank grid's Chq No cell and the Chq Ac Name / Bank Name boxes of each row (TR_CASH.cs:2299, :2830).
      ...(text(r.CHQ_NO) ? { chqNo: text(r.CHQ_NO) } : {}),
      ...(text(r.CHQ_PRINT_NAME) ? { chqPrintName: text(r.CHQ_PRINT_NAME) } : {}),
      ...(text(r.BANK_NAME) ? { bankName: text(r.BANK_NAME) } : {}),
    }));
    const card: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "CARD_COM_PRC","BANK_NAME" FROM "CARD_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2
        AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      voucherNo,
    );
    const upi: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "UPI_ID","UPI_AC_NAME" FROM "UPI_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2
        AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      voucherNo,
    );
    const h = rows[0]!;
    const { mainBook, slotOne } = await bookFamilyTx(tx, scope);
    // TR_CASH never stores the settlement account (REC_AC_CODE is only kept when it is not the book's slot 1), so a
    // desktop BANK book is the bank layout (its Chq No is a cell of it, never a cheque mode: TR_CASH.cs:1754-1772, U117),
    // a desktop CASH book the cash layout, and any other (generic) book is a bank movement when it names another account.
    const named = text(h.REC_AC_CODE);
    const desktopBank = mainBook === 'BANK REC' || mainBook === 'BANK PAY';
    const cashBook = mainBook === 'CASH REC' || mainBook === 'CASH PAY';
    const bank = desktopBank || (!cashBook && named !== '' && named !== slotOne);
    return withOwnValuesTx(tx, 'cash', scope, voucherNo, {
      voucherNo: text(h.VCH_NO),
      hiddenVoucherNo: text(h.HD_VCH_NO),
      mainUser: text(h.MAIN_USER),
      vchDate: toIsoDate(h.VCH_DATE),
      // DISPLAY_DATA shows the clock the voucher was saved with, Format(VCH_TIME, "HH:mm:ss") (TR_CASH.cs:2763; U204).
      vchTime: text(h.vch_time),
      partyAc: text(h.AC_CODE),
      partyName: text(h.AC_NAME),
      amount: round2(lines.reduce((t, l) => t + l.amount, 0)),
      kasar: round2(lines.reduce((t, l) => t + l.kasar, 0)),
      bankCharges: round2(rows.reduce((t, r) => t + numv(r.BANK_CHARGES), 0)),
      lines,
      bankAc: named || (bank ? slotOne : ''),
      chqNo: text(h.CHQ_NO),
      chqPrintName: text(h.CHQ_PRINT_NAME),
      empCode: text(h.EMP_CODE),
      mode: card.length
        ? 'card'
        : upi.length
          ? 'upi'
          : !bank
            ? 'cash'
            : text(h.CHQ_NO) && !desktopBank
              ? 'cheque'
              : 'bank',
      cardCommissionPct: numv(card[0]?.CARD_COM_PRC),
      bankName: text(card[0]?.BANK_NAME ?? upi[0]?.UPI_AC_NAME ?? h.BANK_NAME),
      upiId: text(upi[0]?.UPI_ID),
      description: text(h.IT_DESC),
      bookName: text(h.BOOK_NAME),
      ...(await deleteFactsTx(tx, scope, rows)),
      version: await voucherVersionTx(
        tx,
        versionTables('CASH_DATA'),
        versionKeyOf(scope, voucherNo),
      ),
    });
  });
}

export async function getReceipt(
  prisma: any,
  scope: VoucherScope,
  requestedVoucherNo: number | string,
): Promise<Record<string, unknown>> {
  return readCash(prisma, 'receipt', scope, requestedVoucherNo);
}

/** Read a saved payment (plan item F2.1). */
export async function getPayment(
  prisma: any,
  scope: VoucherScope,
  requestedVoucherNo: number | string,
): Promise<Record<string, unknown>> {
  return readCash(prisma, 'payment', scope, requestedVoucherNo);
}
