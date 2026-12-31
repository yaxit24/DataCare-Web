import { linkedPurchaseParty } from '@datacare/core';
import { round, toIsoDate } from '@datacare/core';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';
import { withTxBudget } from '../shared/txBudget.js';
import { voucherDate } from '../shared/businessClock.js';
import {
  deleteLinkedPurchaseTx,
  findLinkedPurchasesTx,
  writeLinkedPurchaseTx,
  type LinkedPurchaseInput,
  type LinkedPurchaseRef,
} from '../purchase/linkedPurchase.js';
import { getPurchaseTx } from '../purchase/purchase.js';
import { writeIfChangedTx } from '../purchase/linkedPurchaseUnchanged.js';
import {
  isUrdPurchaseBookTx,
  resolveUrdPurchaseBookTx,
  type UrdMetal,
} from '../purchase/urdBook.js';
import { FormForbiddenError, authorizeFormTx, loadPrincipalTx } from '../rbac/authorization.js';
import { SaleValidationError, type SaleInput } from './sales.js';
import { getSaleTx } from './saleRead.js';
import type { LinkedOldMetal, LinkedOldPurchaseSummary, LinkedSaleHook } from './linkedOldMetal.js';

/**
 * The sale side of the linked old-gold (URD) purchase (owner decision 2B, PR2).
 *
 * Desktop: on a tax-invoice book (FormBookType "T") the totals grid's Old Gold / Old Silver row opens TR_PURC on the
 * URD book with the sale's party (cash party 00045 → 00050) and the sale's number in tSlBill (TR_SALE.cs:18756-18842;
 * TR_PURC.cs:13724-13740). After the purchase commits, its BILL_OS (TOT_AMT for 00050) and net weight come back into
 * MSG2_TOTAL[9|10] (TR_PURC.cs:13283-13312; TR_SALE.cs:16482-16497), and the sale stores them as OLD_GL_AMT / OLD_GL
 * and OLD_SL_AMT / OLD_SL (:15064-15065, :15090-15091), reduces BILL_OS (:19150/:19155) and, for 00045, grosses up
 * CASH_AMT (:15071-15080). Sales_Ledr has no OLD_GL leg: the purchase's own Purc_Ledr settles the party.
 *
 * The web writes both in ONE transaction (deliberate deviation: the desktop commits the purchase first and abandons it
 * when the sale is not saved). `POST/PUT /sales` carries `linkedOldPurchase: { gold?, silver? }` in the purchase
 * writer's shape; the server sets the book (urdBook.ts), the party, the date and the SL_BILL_* link, and reads the
 * amounts back from the stored purchase — the client's figures are never used.
 *
 * On edit, a stored purchase the request does not carry stays as it is (B394): only `remove` names one to delete, with
 * the Purchase Delete right. `action: 'add'` (B394) writes new purchases beside the stored ones and touches none of them.
 * Absent (an older page), the stored linked purchases stay as they are and still fill the sale's Old Gold / Silver.
 */
/**
 * One linked purchase of the request; `vchNo` names the stored one it edits (absent: a new purchase). A metal may carry
 * several (TR_SALE.cs:18995-19032: each change of the Old Gold amount cell opened a new purchase on 043), in the order
 * they were taken; the LAST is the one the sale's Old Gold cell holds.
 */
export type LinkedOldPurchaseEntry = LinkedPurchaseInput & { vchNo?: string };
export interface LinkedOldPurchaseRequest {
  /** Several in the order taken, or one object (the one-purchase form). */
  gold?: LinkedOldPurchaseEntry[] | LinkedOldPurchaseEntry;
  silver?: LinkedOldPurchaseEntry[] | LinkedOldPurchaseEntry;
  /** A metal sent as one object (the one-purchase form): it edits the single stored purchase of that book. */
  single?: { gold?: boolean; silver?: boolean };
  /**
   * B394: 'add' — the purchases sent are NEW ones, written beside the stored ones, which stay untouched (a counter user
   * without Purchase View who reopens the bill and types another Old Gold amount, TR_SALE.cs:18762). Absent: the
   * request edits (`vchNo`, or the one-purchase form) and adds.
   */
  action?: 'add';
  /** B394: the stored purchases to delete, each by name (Purchase Delete right); a purchase merely left out is kept. */
  remove?: Array<{ coBook: string; vchNo: string }>;
}

/**
 * The operator's Purchase right, checked inside the sale transaction (the action depends on what is stored). B389: a
 * NEW linked purchase goes with the sale's own right (the route's), as the desktop's Old Gold cell opens TR_PURC
 * without the menu's View check (TR_SALE.cs:18756-18834) and its Save asks for Edit only in edit mode
 * (TR_PURC.cs:12439-12441). Changing a stored one asks 'update' (Edit), removing one 'delete' (TR_PURC.cs:13429-13431).
 */
export type PurchaseRightCheck = (
  tx: any,
  action: 'read' | 'create' | 'update' | 'delete',
  metal: UrdMetal,
) => Promise<void>;

export class LinkedPurchaseForbiddenError extends FormForbiddenError {
  constructor(action: 'read' | 'create' | 'update' | 'delete', metal: UrdMetal) {
    super(PURCHASE_FORM, action);
    const right = { read: 'View', create: 'Add', update: 'Edit', delete: 'Delete' }[action];
    const what = { read: 'see', create: 'save', update: 'change', delete: 'remove' }[action];
    this.message = `You need the Purchase ${right} right to ${what} the Old ${metal === 'G' ? 'Gold' : 'Silver'} purchase of this bill`;
    this.name = 'LinkedPurchaseForbiddenError';
  }
}

const PURCHASE_FORM = 'Purchase/Purchase Invoice';
const METAL_KEY: Record<UrdMetal, 'gold' | 'silver'> = { G: 'gold', S: 'silver' };
const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => (value == null ? 0 : Number(value));

const PURCHASE_ONLY_FIELDS = [
  'scope',
  // The web `urd` flag forces tax to 0; the desktop URD book only skips the default tax code 10 (TR_PURC.cs:11657),
  // so a typed tax stays and the flag is never taken from the client.
  'urd',
  'linkedCashParty',
  'saleBillNo',
  'saleBillLc',
  'saleBillYear',
  'saleBillBook',
  'consiNo',
  'consiLcCode',
  'consiYrcd',
  'consiDbcd',
] as const;

/**
 * `body.linkedOldPurchase` as the writer takes it: undefined when absent; each metal parsed by the purchase route's
 * own body reader, without the book, link or consignment fields (the server sets them).
 */
export function linkedOldPurchaseRequest(
  raw: unknown,
  purchaseInput: (body: Record<string, any>) => Record<string, any>,
): LinkedOldPurchaseRequest | undefined {
  if (raw == null) return undefined;
  if (typeof raw !== 'object' || Array.isArray(raw))
    throw new SaleValidationError('linkedOldPurchase must be an object with gold and/or silver');
  const out: LinkedOldPurchaseRequest = {
    single: {},
    ...addAndRemove(raw as Record<string, unknown>),
  };
  for (const key of ['gold', 'silver'] as const) {
    const value = (raw as Record<string, unknown>)[key];
    if (value == null) continue;
    const many = Array.isArray(value);
    const bodies = many ? value : [value];
    const entries: LinkedOldPurchaseEntry[] = [];
    for (const body of bodies) {
      if (body == null || typeof body !== 'object' || Array.isArray(body))
        throw new SaleValidationError(`linkedOldPurchase.${key} must be a purchase`);
      const parsed: Record<string, any> = { ...purchaseInput(body as Record<string, any>) };
      for (const field of PURCHASE_ONLY_FIELDS) delete parsed[field];
      delete parsed.vchNo;
      const lines = (body as Record<string, unknown>).lines;
      if (!Array.isArray(lines) || !lines.length)
        throw new SaleValidationError(`linkedOldPurchase.${key} needs at least one line`);
      const vchNo = String((body as Record<string, unknown>).vchNo ?? '').trim();
      if (vchNo && out.action === 'add')
        throw new SaleValidationError(
          `linkedOldPurchase.${key}: an 'add' request carries new purchases only; purchase ${vchNo} is a stored one`,
        );
      entries.push({ ...parsed, lines, ...(vchNo ? { vchNo } : {}) } as LinkedOldPurchaseEntry);
    }
    if (!entries.length) continue;
    out[key] = entries;
    if (!many) out.single![key] = true;
  }
  return out;
}

/** B394: `action` ('add' or absent) and `remove` (a list of { coBook, vchNo }) in words of their own. */
function addAndRemove(
  raw: Record<string, unknown>,
): Pick<LinkedOldPurchaseRequest, 'action' | 'remove'> {
  const action = raw.action == null ? '' : String(raw.action);
  if (action && action !== 'add')
    throw new SaleValidationError(
      `linkedOldPurchase.action must be 'add' (a stored purchase is removed only through linkedOldPurchase.remove)`,
    );
  if (raw.remove == null) return action ? { action: 'add' } : {};
  if (!Array.isArray(raw.remove))
    throw new SaleValidationError('linkedOldPurchase.remove must be a list of { coBook, vchNo }');
  if (action)
    throw new SaleValidationError(
      "an 'add' request removes nothing: send linkedOldPurchase.remove on its own",
    );
  const remove = raw.remove.map((r) => {
    const ref = (r ?? {}) as Record<string, unknown>;
    const coBook = text(ref.coBook);
    const vchNo = text(ref.vchNo);
    if (!coBook || !vchNo)
      throw new SaleValidationError(
        'linkedOldPurchase.remove: each purchase needs coBook and vchNo',
      );
    return { coBook, vchNo: formatVoucherNo(vchNo) };
  });
  return { remove };
}

/** The body's `oldMetalOff` (B366): 'gold' / 'silver' typed as 0 on the bill while the linked purchase stays. */
export const oldMetalOff = (raw: unknown): UrdMetal[] =>
  (['G', 'S'] as const).filter((m) => Array.isArray(raw) && raw.includes(METAL_KEY[m]));

/** The operator's Purchase right on the session location (USER_SET, as the route guard checks a form). */
export function purchaseRightCheck(session: {
  tenantId: string;
  coCode: string;
  loginCoCode: string;
  loginName: string;
  lcCode: string;
}): PurchaseRightCheck {
  return async (tx, action, metal) => {
    const principal = await loadPrincipalTx(tx, {
      tenantId: session.tenantId,
      coCode: session.coCode,
      loginCoCode: session.loginCoCode,
      loginName: session.loginName,
    });
    try {
      await authorizeFormTx(tx, {
        tenantId: session.tenantId,
        coCode: session.coCode,
        lcCode: session.lcCode,
        principal,
        form: PURCHASE_FORM,
        action,
      });
    } catch (error) {
      if (error instanceof FormForbiddenError)
        throw new LinkedPurchaseForbiddenError(action, metal);
      throw error;
    }
  };
}

/** A linked purchase's metal: the URD book rule, else the book's ITM_TYPE (a book chosen in Settings earlier). */
async function metalOfBookTx(tx: any, scope: VoucherScope, coBook: string): Promise<UrdMetal> {
  const metal = await isUrdPurchaseBookTx(
    tx,
    { tenantId: scope.tenantId, coCode: scope.coCode, lcCode: scope.lcCode },
    coBook,
  );
  if (metal) return metal;
  const rows: Array<{ t: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "ITM_TYPE" t FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND btrim("CO_BOOK")=$4 ORDER BY row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    coBook,
  );
  return text(rows[0]?.t).toUpperCase() === 'S' ? 'S' : 'G';
}

/**
 * The stored purchase's amount and weight: BILL_OS, or TOT_AMT for party 00050, and the net weight total
 * (TR_PURC.cs:13283-13312, MSG2_TOTAL[10,3] / [5,3] and MSG_PR_TOT[0,15]).
 */
async function summarizeTx(
  tx: any,
  ref: LinkedPurchaseRef & { tenantId: string; coCode: string },
  metal: UrdMetal,
  created: boolean,
  version: string,
): Promise<LinkedOldPurchaseSummary & { acCode: string; vchDate: string }> {
  const params = [ref.tenantId, ref.coCode, ref.lcCode, ref.coYear, ref.coBook, ref.vchNo];
  const where = `tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`;
  const [header]: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "AC_CODE","BILL_OS","TOT_AMT","VCH_DATE"::text AS "DT" FROM "PR_DATA" WHERE ${where}`,
    ...params,
  );
  if (!header)
    throw new SaleValidationError(`linked purchase ${ref.coBook}/${ref.vchNo} not found`);
  const [weight]: Array<{ nwt: unknown }> = await tx.$queryRawUnsafe(
    `SELECT coalesce(sum(coalesce("ITM_NWT",0)),0)::float AS nwt FROM "PR_DETL" WHERE ${where}`,
    ...params,
  );
  return {
    metal,
    coBook: ref.coBook,
    vchNo: ref.vchNo,
    amount: round(num(text(header.AC_CODE) === '00050' ? header.TOT_AMT : header.BILL_OS), 2),
    netWt: round(num(weight?.nwt), 3),
    created,
    version,
    acCode: text(header.AC_CODE),
    vchDate: text(header.DT),
  };
}

function totalsOf(
  all: Array<LinkedOldPurchaseSummary & { acCode?: string; vchDate?: string }>,
  cashDigits: 0 | 2,
  off: readonly UrdMetal[] = [],
): LinkedOldMetal {
  const purchases: LinkedOldPurchaseSummary[] = all.map(({ acCode: _a, vchDate: _d, ...p }) => p);
  // The sale's Old Gold / Silver cell holds the amount and weight of the purchase taken LAST: each TR_PURC save writes
  // its own into MSG2_TOTAL[9|10] (TR_PURC.cs:13283-13312), and the sale stores that cell as OLD_GL_AMT / OLD_GL and
  // reduces BILL_OS by it (TR_SALE.cs:15064-15065, :19150). Earlier purchases settle the party through their own
  // Purc_Ledr only. With one purchase per metal this is that purchase.
  // B366: an amount typed as 0 saves 0; the purchase stays posted and linked (:18756-18842 opens it only for an amount).
  // B371: the weight cell beside it is not touched, so OLD_GL keeps the purchase's weight (TR_SALE_ORD.cs:11120-11143 alike).
  const amount = (metal: UrdMetal) => (off.includes(metal) ? 0 : sum(metal, (p) => p.amount));
  const sum = (metal: UrdMetal, pick: (p: LinkedOldPurchaseSummary) => number) =>
    billOldMetalCell(
      purchases.filter((p) => p.metal === metal),
      pick,
    );
  return {
    goldAmt: round(amount('G'), 2),
    goldWt: round(
      sum('G', (p) => p.netWt),
      3,
    ),
    silverAmt: round(amount('S'), 2),
    silverWt: round(
      sum('S', (p) => p.netWt),
      3,
    ),
    purchases,
    cashDigits,
  };
}

/**
 * B394: the bill's Old Gold / Old Silver cell from the linked purchases of one metal, in the order taken: the LAST
 * one's figure. TR_PURC's save assigns its own amount to the cell (`MSG2_TOTAL[9, 3] = MsOldPurcAmt`,
 * TR_SALE.cs:16491-16496, set from TR_PURC.cs:13291/:13309), so a purchase added on a reopened bill replaces the cell; it
 * is not added to it. Open point: Win(2) checks on the lab desktop whether the cell then shows the new purchase alone
 * or the sum; for the sum, return the total of `pick` over `mine` here (the only place this rule lives).
 */
export function billOldMetalCell(
  mine: readonly LinkedOldPurchaseSummary[],
  pick: (p: LinkedOldPurchaseSummary) => number,
): number {
  const last = mine[mine.length - 1];
  return last ? pick(last) : 0;
}

async function saleBookTypeTx(tx: any, scope: VoucherScope): Promise<string> {
  const rows: Array<{ t: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "BOOK_TYPE" t FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4
        AND coalesce(nullif(btrim("CUR_USE"::text),''),'Y') <> 'N' ORDER BY row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coBook,
  );
  return text(rows[0]?.t).toUpperCase();
}

/**
 * A T book never opens the in-bill old-metal grid (MSG_OLD / SL_PR_DETL): rows 9/10 open the URD purchase instead
 * (TR_SALE.cs:18843-18847 reaches MSG_OLD_EnterCell only for a non-T book). A T sale can still carry SL_PR_DETL rows
 * moved over by the voucher transfer (:20494), so the grid is refused only beside a linked purchase, never mixed.
 */
function assertNoInBillOldMetal(input: SaleInput): void {
  const rows = (input.oldGold ?? []).filter((g) => num(g.netWt) !== 0 || num(g.amount) !== 0);
  if (rows.length)
    throw new SaleValidationError(
      'Old gold / silver is taken through the linked URD purchase on a tax-invoice book; remove the exchange rows',
    );
}

/** CO_SET.ALL_ROF_REMOVE: the 00045 cash is rounded to 2 places when 'Y', else to the rupee (TR_SALE.cs:19125-19150). */
async function cashDigitsTx(tx: any, scope: VoucherScope): Promise<0 | 2> {
  const rows: Array<{ v: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "ALL_ROF_REMOVE"::text v FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  return text(rows[0]?.v).toUpperCase() === 'Y' ? 2 : 0;
}

const refName = (r: { coBook: string; vchNo: string }) => `${r.coBook}/${r.vchNo}`;

/**
 * The hook createSale / editSale run inside the sale transaction.
 *
 * Create: a purchase already linked to the new sale key (left by a sale that was never saved) is refused by name —
 * it is never edited or silently counted. Edit without `linkedOldPurchase`: the stored purchases are kept only while
 * their party (sale party, 00045 → 00050) and date still match the sale; otherwise the old-gold purchase must be
 * reopened and sent again.
 */
export function linkedOldPurchaseHook(
  input: SaleInput,
  request: LinkedOldPurchaseRequest | undefined,
  authorize: PurchaseRightCheck,
  off: readonly UrdMetal[] = [],
): LinkedSaleHook {
  return async (tx, saleVoucherNo, isEdit) => {
    const scope = input.scope as VoucherScope & { coYear: string; coBook: string };
    const link = {
      saleBillNo: saleVoucherNo,
      saleBillLc: scope.lcCode,
      saleBillYear: scope.coYear,
      saleBillBook: scope.coBook,
    };
    const saleKey = { tenantId: scope.tenantId, coCode: scope.coCode, ...link };
    const existing = await findLinkedPurchasesTx(tx, saleKey);
    const scopedRef = (ref: LinkedPurchaseRef) => ({
      ...ref,
      tenantId: scope.tenantId,
      coCode: scope.coCode,
    });
    if (!isEdit && existing.length)
      throw new SaleValidationError(
        `Purchase ${existing.map(refName).join(', ')} is already linked to sale ${scope.coBook}/${saleVoucherNo}, left by a sale that was not saved; open purchase ${existing.map(refName).join(', ')} and use Delete this stray purchase before saving this sale`,
      );
    if (!existing.length && !request) return undefined;
    // TR_PURC.cs:13724-13740: the party is the sale's, the cash party 00045 becoming 00050; the date is the sale's.
    const acCode = linkedPurchaseParty(input.acCode);
    const saleDate = input.vchDate ? toIsoDate(input.vchDate) : '';
    const cashDigits = await cashDigitsTx(tx, scope);

    // A stored purchase kept as it is must still be on the sale's party and date.
    const keptTx = async (ref: LinkedPurchaseRef) => {
      const metal = await metalOfBookTx(tx, scope, ref.coBook);
      const stored = await summarizeTx(tx, scopedRef(ref), metal, false, '');
      if (stored.acCode !== acCode || (saleDate && stored.vchDate !== saleDate))
        throw new SaleValidationError(
          `The old ${metal === 'G' ? 'gold' : 'silver'} purchase ${refName(ref)} is on party ${stored.acCode} dated ${stored.vchDate}, but this sale now needs party ${acCode}${saleDate ? ` dated ${saleDate}` : ''}: reopen the old-gold purchase and save the sale again`,
        );
      return stored;
    };

    if (!request) {
      assertNoInBillOldMetal(input);
      const kept = [];
      for (const ref of existing) kept.push(await keptTx(ref));
      return totalsOf(kept, cashDigits, off);
    }
    const adding = request.action === 'add';
    const removing = request.remove ?? [];
    for (const r of removing)
      if (!existing.some((ref) => ref.coBook === r.coBook && ref.vchNo === r.vchNo))
        throw new SaleValidationError(
          `linkedOldPurchase.remove: purchase ${refName(r)} is not linked to sale ${scope.coBook}/${saleVoucherNo}`,
        );

    const metals = (['G', 'S'] as const).filter((m) => request[METAL_KEY[m]]);
    if (metals.length) {
      const bookType = await saleBookTypeTx(tx, scope);
      if (bookType !== 'T')
        throw new SaleValidationError(
          `The linked old gold / silver purchase is only for a tax-invoice (T) sale book; book ${scope.coBook} is type '${bookType || '?'}': use the Old Gold / Silver exchange rows`,
        );
      assertNoInBillOldMetal(input);
    }
    const written = [];
    for (const metal of metals) {
      const book = await resolveUrdPurchaseBookTx(tx, scope, metal);
      const purchaseScope: VoucherScope = { ...scope, coBook: book.coBook };
      const inBook = existing.filter(
        (r) => r.lcCode === scope.lcCode && r.coYear === scope.coYear && r.coBook === book.coBook,
      );
      const sent = request[METAL_KEY[metal]]!;
      const entries = Array.isArray(sent) ? sent : [sent];
      // B394: an 'add' request never edits a stored purchase, whatever its form.
      const single = !adding && (!Array.isArray(sent) || !!request.single?.[METAL_KEY[metal]]);
      if (single && inBook.length > 1 && !entries[0]?.vchNo)
        throw new SaleValidationError(
          `sale ${scope.coBook}/${saleVoucherNo} has ${inBook.length} linked purchases in book ${book.coBook} (${inBook.map(refName).join(', ')}): send each one with its voucher number`,
        );
      const seen = new Set<string>();
      for (const body of entries) {
        // The one-purchase form edits the book's single stored purchase; otherwise `vchNo` names it, or it is new.
        const target = body.vchNo ?? (single && inBook.length === 1 ? inBook[0]!.vchNo : undefined);
        if (target) {
          const key = formatVoucherNo(target);
          if (seen.has(key))
            throw new SaleValidationError(`linked purchase ${book.coBook}/${key} is sent twice`);
          if (removing.some((r) => r.coBook === book.coBook && r.vchNo === key))
            throw new SaleValidationError(
              `linked purchase ${book.coBook}/${key} is both sent and removed`,
            );
          seen.add(key);
        }
        // TR_PURC.cs:15087-15090: the 00050 purchase pays itself in cash (the writer sets CASH_AMT); no other tender.
        if (
          acCode === '00050' &&
          [body.chequeAmt, body.cardAmt, body.upiAmt].some((v) => num(v) !== 0)
        )
          throw new SaleValidationError(
            'The old-gold purchase of a cash sale (party 00050) is paid in cash only: remove the cheque, card and UPI amounts',
          );
        const { vchNo: _stored, ...purchaseBody } = body;
        const write = () =>
          writeLinkedPurchaseTx(
            tx,
            purchaseScope,
            {
              ...purchaseBody,
              acCode,
              acName: input.acName ?? body.acName,
              vchDate: voucherDate(input.vchDate),
              mainUser: input.mainUser,
            },
            link,
            { allowLinkedEdit: true, target: target ?? null },
          );
        // B389: a new purchase needs no Purchase right (the sale's own right, checked by the route); a stored one
        // sent back unchanged stays as stored, and only a change asks for Purchase Edit.
        const outcome = target
          ? await writeIfChangedTx(tx, purchaseScope, formatVoucherNo(target), write, () =>
              authorize(tx, 'update', metal),
            )
          : { changed: true as const, result: await write() };
        const vchNo = outcome.changed
          ? formatVoucherNo(outcome.result.vchNo)
          : formatVoucherNo(target!);
        written.push(
          await summarizeTx(
            tx,
            scopedRef({ lcCode: scope.lcCode, coYear: scope.coYear, coBook: book.coBook, vchNo }),
            metal,
            outcome.changed ? outcome.result.created : false,
            outcome.changed ? outcome.result.version : outcome.version,
          ),
        );
      }
    }
    // B394: only a purchase named in `remove` is deleted (Purchase delete right); one the request leaves out is kept as
    // stored, so a request without it never reads as a removal. The bill's cells take the purchases in the order taken:
    // the stored ones (edited in place where sent), then the new ones.
    const all = [];
    for (const ref of existing) {
      const same = (w: { coBook: string; vchNo: string }) =>
        w.coBook === ref.coBook && w.vchNo === ref.vchNo;
      const sentBack = written.find(same);
      if (sentBack) all.push(sentBack);
      else if (removing.some(same)) {
        await authorize(tx, 'delete', await metalOfBookTx(tx, scope, ref.coBook));
        await deleteLinkedPurchaseTx(tx, scopedRef(ref), link, input.mainUser);
      } else all.push(await keptTx(ref));
    }
    all.push(
      ...written.filter(
        (w) => !existing.some((ref) => ref.coBook === w.coBook && ref.vchNo === w.vchNo),
      ),
    );
    return all.length ? totalsOf(all, cashDigits, off) : undefined;
  };
}

/**
 * GET /sales/:vchNo: the sale and its linked purchases in ONE read transaction. With the Purchase view right each
 * comes in the purchase reopen view; without it, only the link key and the amounts the sale uses.
 */
export async function getSaleWithLinkedPurchases(
  prisma: any,
  scope: VoucherScope,
  requestedVoucherNo: number | string,
  mayViewPurchase: (tx: any) => Promise<boolean>,
): Promise<Record<string, unknown>> {
  const voucherNo = formatVoucherNo(requestedVoucherNo);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const sale = await getSaleTx(tx, scope, voucherNo);
    return {
      ...sale,
      linkedOldPurchases: await linkedPurchaseViewsTx(tx, scope, voucherNo, mayViewPurchase),
    };
  });
}

/**
 * The purchases linked to a voucher (a sale, or a Sales Order, G06) by its SL_BILL_* key: with the Purchase view right
 * each comes in the purchase reopen view; without it, only the link key and the amounts the voucher uses.
 */
export async function linkedPurchaseViewsTx(
  tx: any,
  scope: VoucherScope,
  voucherNo: string,
  mayViewPurchase: (tx: any) => Promise<boolean>,
): Promise<Array<Record<string, unknown>>> {
  const found = await findLinkedPurchasesTx(
    tx,
    {
      tenantId: scope.tenantId,
      coCode: scope.coCode,
      saleBillNo: voucherNo,
      saleBillLc: scope.lcCode,
      saleBillYear: String(scope.coYear ?? ''),
      saleBillBook: String(scope.coBook ?? ''),
    },
    { lock: false },
  );
  const view = found.length ? await mayViewPurchase(tx) : false;
  const linkedOldPurchases = [];
  for (const ref of found) {
    const metal = await metalOfBookTx(tx, scope, ref.coBook);
    const scoped = { ...ref, tenantId: scope.tenantId, coCode: scope.coCode };
    const { amount, netWt } = await summarizeTx(tx, scoped, metal, false, '');
    const pscope = { ...scope, lcCode: ref.lcCode, coYear: ref.coYear, coBook: ref.coBook };
    linkedOldPurchases.push({
      metal,
      coBook: ref.coBook,
      vchNo: ref.vchNo,
      amount,
      netWt,
      ...(view ? { purchase: await getPurchaseTx(tx, pscope, ref.vchNo) } : {}),
    });
  }
  return linkedOldPurchases;
}

/** Whether the operator may view the Purchase form (USER_SET FRM_VIEW), for the GET above. */
export function purchaseViewCheck(
  session: Parameters<typeof purchaseRightCheck>[0],
): (tx: any) => Promise<boolean> {
  const check = purchaseRightCheck(session);
  return async (tx) => {
    try {
      await check(tx, 'read', 'G');
      return true;
    } catch (error) {
      if (error instanceof LinkedPurchaseForbiddenError) return false;
      throw error;
    }
  };
}

/**
 * A tax-invoice (T) book never opens the in-bill grid MSG_OLD: its Old Gold / Old Silver amounts come only from the
 * linked URD purchase (TR_SALE.cs:18843-18847; BILL_TOTAL adds MSG_OLD on book type M only, :19098-19123). With no
 * linked purchase a T sale refuses exchange rows, unless the stored bill has its own (moved over by a voucher transfer).
 */
async function assertNoTaxBookOldMetalTx(
  tx: any,
  input: SaleInput,
  saleVoucherNo: string,
): Promise<void> {
  const typed = (input.oldGold ?? []).some((g) => num(g.netWt) !== 0 || num(g.amount) !== 0);
  const scope = input.scope as VoucherScope & { coYear: string; coBook: string };
  if (!typed || (await saleBookTypeTx(tx, scope)) !== 'T') return;
  const stored: unknown[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "SL_PR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
        AND "CO_BOOK"=$5 AND "VCH_NO"=$6 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
    scope.coBook,
    saleVoucherNo,
  );
  if (!stored.length) assertNoInBillOldMetal(input);
}

/** The route's one call: parse `linkedOldPurchase` and build the hook with the session's Purchase right check. */
export function linkedSaleHookFor(
  input: SaleInput,
  raw: unknown,
  purchaseInput: (body: Record<string, any>) => Record<string, any>,
  session: Parameters<typeof purchaseRightCheck>[0],
  off?: unknown,
): LinkedSaleHook {
  const hook = linkedOldPurchaseHook(
    input,
    linkedOldPurchaseRequest(raw, purchaseInput),
    purchaseRightCheck(session),
    oldMetalOff(off),
  );
  return async (tx, saleVoucherNo, isEdit) => {
    const linked = await hook(tx, saleVoucherNo, isEdit);
    if (!linked) await assertNoTaxBookOldMetalTx(tx, input, saleVoucherNo);
    return linked;
  };
}
