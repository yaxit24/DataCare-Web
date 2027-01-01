import { round, toIsoDate } from '@datacare/core';
import { assertTagOpeningSaveTx } from '../shared/saveGuards.js';
import { postTagOpeningExtrasTx } from './tagOpeningPostings.js';
import {
  isWrittenTagLine,
  savedTagRowsTx,
  tagOpeningLineView,
  tagOpeningRows,
  type SavedTagRow,
} from './tagOpeningRows.js';
import {
  ownOfRow,
  storedOwnValuesTx,
  writeOwnValuesTx,
  type StoredOwnValues,
} from '../shopConfig/ownValues.js';
import {
  afterTagOpeningSaveTx,
  auditDeletedVoucherTx,
  auditRemovedTagRowsTx,
  setOrderTagGenTx,
  assertMfgLinksUnique,
  tagOpeningHeaderTx,
  tagRowSoldMessage,
  typedTagVoucherNoTx,
} from './tagOpeningLinks.js';
import type { TagOpeningInput, TagOpeningLine } from './tagOpeningLifecycle.js';
import {
  assertTagOpeningCounterCodes,
  assertTagOpeningVersionTx,
  deleteTagOpeningOwnedRows,
  TAG_OPENING_VERSION_TABLES,
  tagOpeningVersionTx,
} from './tagOpeningLifecycle.js';
import { DESKTOP_MESSAGES } from '../shared/desktopMessages.js';
import { readTagStonesTx, tagStoneItemCodes } from './tagOpeningStones.js';
import { tagIdentitiesTx } from './tagOpeningNumbers.js';
import { lotSourceTx, tagsIssuedTx } from './tagOpeningHelps.js';
import { deleteFactsTx } from '../finance/cashBankLock.js';
import { withTxBudget } from '../shared/txBudget.js';
import { businessToday } from '../shared/businessClock.js';
import { assertPeriodOpen, insertRowTx, postVoucherTx } from '../posting/posting.js';
import { fineFor, type FineWorkflow } from '../shared/finePolicy.js';
import {
  assertFiscalDateTx,
  deleteVoucherWriteSetTx,
  nextHiddenVoucherNoTx,
  persistedVoucherHeaderTx,
  voucherTimestamp,
} from '../vouchers/lifecycle.js';
import {
  formatVoucherNo,
  nextTagNoTx,
  nextVoucherNoTx,
  type VoucherScope,
} from '../vouchers/numbering.js';
import { versionKeyOf, voucherVersionTx } from '../vouchers/version.js';

export type { TagOpeningInput, TagOpeningLine } from './tagOpeningLifecycle.js';

export class StockVoucherValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'StockVoucherValidationError';
  }
}
const stockError = (message: string): Error => new StockVoucherValidationError(message);

export interface ItemOpeningLine {
  itCode: string;
  pcs?: number;
  grossWt?: number;
  netWt?: number;
  touch?: number;
  ghtWt?: number;
  westPct?: number;
  fineWt?: number;
  rate?: number;
  amount?: number;
}

export interface ItemOpeningInput {
  scope: VoucherScope;
  mainUser?: string;
  vchDate?: Date | string;
  lines: ItemOpeningLine[];
}

export interface ItemLotLine {
  itCode: string;
  lotNo?: string;
  designNo?: string;
  itmSize?: string;
  prCode?: string;
  itType?: 'G' | 'S';
  pcs?: number;
  grossWt?: number;
  otherWt?: number;
  netWt?: number;
  touch?: number;
  ghtWt?: number;
  westPct?: number;
  fineWt?: number;
  rate?: number;
  making?: number;
  otherAmount?: number;
  remark?: string;
}

export interface ItemLotInput {
  scope: VoucherScope;
  mainUser?: string;
  vchDate?: Date | string;
  acCode?: string;
  lines: ItemLotLine[];
}

type CompleteScope = VoucherScope & { coYear: string; coBook: string };
type Kind = 'tag-opening' | 'item-opening' | 'item-lot';
/** The configured book: its name, its short name (VCH_TYPE) and its desktop family (BOOK_DATA.MAIN_BOOK). */
type BookPolicy = {
  bookName: string;
  vchType: string;
  mainBook: string;
  /** BOOK_DATA.BOOK_INOUT and DATA_TYPE, which the stock item's out row and the lot rows carry. */
  inOut: string;
  dataType: string;
};
/** Only Tag Entry (MDI_FORM.cs:8574-8584 CurBookHelp("TAG GEN")): tags made out of a loose stock item. */
const TAG_GEN = 'TAG GEN';
type WriteContext = {
  voucherNo: string;
  hiddenVoucherNo: string;
  mainUser: string;
  persistedClock?: unknown;
  /** The tag rows an edit replaces: each written row starts from the one it had (TOP-072). */
  savedTagRows?: SavedTagRow[];
  savedOwn?: StoredOwnValues;
  /** BAR_DATA columns the form does not own, or that keep their saved value (LOT_NO, DATA_TRFR, the renumber links). */
  headerCarry?: Record<string, unknown>;
  lotNo?: string;
  /** BAR_DATA.EMP_CODE / VCH_DESC (TR_TAG_OPBL.cs:10893-10894): the employee box and the narration. */
  empCode?: string;
  vchDesc?: string;
};

const n = (value: unknown): number => (value == null || value === '' ? 0 : Number(value));
const text = (value: unknown): string => String(value ?? '').trim();
const r2 = (value: number): number => Math.round((value + 1e-9) * 100) / 100;

export function completeScope(scope: VoucherScope): asserts scope is CompleteScope {
  if (!scope.tenantId || !scope.coCode || !scope.lcCode || !scope.coYear || !scope.coBook) {
    throw new StockVoucherValidationError(
      'stock voucher requires tenant, company, location, fiscal year, and configured book',
    );
  }
}

export function businessDate(value: Date | string | undefined): { date: Date; iso: string } {
  const raw =
    value instanceof Date ? value.toISOString().slice(0, 10) : text(value) || businessToday();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new StockVoucherValidationError('voucher date is missing or invalid');
  }
  const date = new Date(`${raw}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== raw) {
    throw new StockVoucherValidationError('voucher date is missing or invalid');
  }
  return { date, iso: raw };
}

function voucherKey(scope: CompleteScope, voucherNo: string) {
  return {
    CO_CODE: scope.coCode,
    LC_CODE: scope.lcCode,
    CO_YEAR: scope.coYear,
    CO_BOOK: scope.coBook,
    VCH_NO: voucherNo,
  };
}

function params(scope: CompleteScope, voucherNo: string): unknown[] {
  return [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear, scope.coBook, voucherNo];
}

export async function resolveBookTx(
  tx: any,
  scope: CompleteScope,
  kind: Kind,
): Promise<BookPolicy> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `WITH candidates AS (
       SELECT "BOOK_NAME","BOOK_SNAME","MAIN_BOOK","BOOK_INOUT","DATA_TYPE",row_id,
              CASE WHEN "LC_CODE"=$4 THEN 0 ELSE 1 END AS priority
         FROM "BOOK_DATA"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_BOOK"=$3
          AND ("LC_CODE"=$4 OR "LC_CODE"='00' OR "LC_CODE" IS NULL)
          AND coalesce(nullif(upper(btrim("CUR_USE"::text)),''),'Y') <> 'N'
     )
     SELECT * FROM candidates WHERE priority=(SELECT min(priority) FROM candidates) ORDER BY row_id`,
    scope.tenantId,
    scope.coCode,
    scope.coBook,
    scope.lcCode,
  );
  if (rows.length !== 1) {
    throw new StockVoucherValidationError(
      rows.length
        ? `${kind} book configuration is ambiguous: ${scope.coBook}`
        : `${kind} book not found: ${scope.coBook}`,
    );
  }
  const row = rows[0]!;
  return {
    bookName: text(row.BOOK_NAME),
    vchType: text(row.BOOK_SNAME) || scope.coBook,
    mainBook: text(row.MAIN_BOOK).toUpperCase(),
    inOut: text(row.BOOK_INOUT).toUpperCase() || 'I',
    dataType: text(row.DATA_TYPE) || 'A',
  };
}

export async function assertDatesOpenTx(
  tx: any,
  scope: CompleteScope,
  requested: { date: Date; iso: string },
  persistedDate?: unknown,
  /** Tag Opening checks the closing date (its save guard) and the lock date only (TR_TAG_OPBL.cs:10767-10778). */
  fiscal = true,
): Promise<void> {
  try {
    if (fiscal) await assertFiscalDateTx(tx, scope, requested.iso);
  } catch (error) {
    if (error instanceof Error && error.name === 'FiscalDateValidationError') {
      throw new StockVoucherValidationError(error.message);
    }
    throw error;
  }
  if (persistedDate != null) {
    await assertPeriodOpen(tx, scope.tenantId, {
      writes: [{ table: 'BAR_DATA', rows: [{ CO_CODE: scope.coCode, VCH_DATE: persistedDate }] }],
      ledger: { table: 'AC_DATA', lines: [] },
    });
  }
  await assertPeriodOpen(tx, scope.tenantId, {
    writes: [{ table: 'BAR_DATA', rows: [{ CO_CODE: scope.coCode, VCH_DATE: requested.date }] }],
    ledger: { table: 'AC_DATA', lines: [] },
  });
}

export async function headerTx(
  tx: any,
  scope: CompleteScope,
  voucherNo: string,
  kind: Kind,
): Promise<Record<string, unknown>> {
  try {
    return await persistedVoucherHeaderTx(tx, {
      table: 'BAR_DATA',
      scope,
      voucherNo,
      extraColumns: [
        'STK_IT_CODE',
        'AC_CODE',
        'EMP_CODE',
        'VCH_DESC',
        'LOT_NO',
        'CUST_AC',
        'OLD_VCH_NO',
        'NEW_VCH_NO',
        'DATA_TRFR',
      ],
    });
  } catch (error) {
    if (error instanceof Error && error.name === 'PersistedVoucherNotFoundError') {
      throw new StockVoucherValidationError(`${kind} voucher not found: ${voucherNo}`);
    }
    if (error instanceof Error && error.name === 'PersistedVoucherAmbiguousError') {
      throw new StockVoucherValidationError(`${kind} voucher is ambiguous: ${voucherNo}`);
    }
    throw error;
  }
}

async function itemTypesTx(
  tx: any,
  scope: CompleteScope,
  itemCodes: string[],
): Promise<Map<string, string>> {
  if (!itemCodes.length) return new Map();
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "IT_CODE","IT_TYPE" FROM "ITEM_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"::text=ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    itemCodes,
  );
  return new Map(rows.map((row) => [text(row.IT_CODE), text(row.IT_TYPE)]));
}

async function insertIdentityTx(
  tx: any,
  scope: CompleteScope,
  policy: BookPolicy,
  date: Date,
  input: { stockItCode?: string; acCode?: string },
  ctx: WriteContext,
): Promise<Date> {
  // One time for the header and every row, as the desktop's mTime box (NextDm TR_TAG_OPBL.cs:10695, :10890).
  const stamp = voucherTimestamp(date, ctx.persistedClock);
  // Desktop hidden numbering is TEMP_BOOK_DATA MAX(VCH_NO)+1 by company/location/book, without year:
  // TR_TAG_OPBL.cs:10360-10370 and TR_ITM_LOT.cs:3552-3562.
  await insertRowTx(tx, 'TEMP_BOOK_DATA', scope.tenantId, {
    CO_CODE: scope.coCode,
    LC_CODE: scope.lcCode,
    CO_BOOK: scope.coBook,
    VCH_NO: ctx.hiddenVoucherNo,
    BOOK_NAME: policy.bookName,
  });
  // Desktop open/edit preserves HD_VCH_NO, MAIN_USER and wall-clock time, then combines the new date
  // with that clock: TR_TAG_OPBL.cs:10388-10413,10890-10915; TR_ITM_LOT.cs:3577-3588,3785-3790.
  await insertRowTx(tx, 'BAR_DATA', scope.tenantId, {
    ...voucherKey(scope, ctx.voucherNo),
    VCH_DATE: date,
    VCH_TIME: stamp,
    STK_IT_CODE: text(input.stockItCode) || null,
    AC_CODE: text(input.acCode) || null,
    EMP_CODE: ctx.empCode || null,
    VCH_DESC: ctx.vchDesc || null,
    OP_STK: 'Y',
    HD_VCH_NO: ctx.hiddenVoucherNo,
    MAIN_USER: ctx.mainUser || null,
    DATA_TRFR: 'N',
    USER_UPDATE: 'N',
    USER_DELETE: 'N',
    ...ctx.headerCarry,
    ...(ctx.lotNo === undefined ? {} : { LOT_NO: ctx.lotNo.slice(0, 15) }),
  });
  return stamp;
}

async function assertTagOpeningUnconsumedTx(
  tx: any,
  scope: CompleteScope,
  voucherNo: string,
  consumedMessage?: string | ((row: Record<string, unknown>) => string),
  /** An edit keeps these tags: only a removed tag row is guarded (TR_TAG_OPBL.cs:7675-7682). */
  keep?: ReadonlySet<string>,
): Promise<Map<string, number>> {
  const sourceRows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "TAG_NO","VCH_SRNO","IT_CODE" FROM "BAR_DETL"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
        AND "CO_BOOK"=$5 AND "VCH_NO"=$6
      ORDER BY "TAG_NO","VCH_SRNO","IT_CODE",row_id FOR UPDATE`,
    ...params(scope, voucherNo),
  );
  const persistedTagSrnos = new Map<string, number>();
  for (const source of sourceRows) {
    const tagNo = text(source.TAG_NO);
    if (persistedTagSrnos.has(tagNo)) {
      throw new StockVoucherValidationError(`tag opening has ambiguous duplicate tag: ${tagNo}`);
    }
    persistedTagSrnos.set(tagNo, n(source.VCH_SRNO));
    // Use the same identity lock as issueTagTx. A concurrent sale must either finish first and be
    // observed below, or wait until this edit/delete commits and then re-check availability.
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      `tag-issue|${scope.coCode}|${scope.lcCode}|${tagNo}`,
    );
  }
  for (const source of sourceRows) {
    if (keep?.has(text(source.TAG_NO))) continue;
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "TAG_NO","VCH_SRNO","IT_CODE","CO_BOOK","VCH_NO" FROM "MAIN_STOCK"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "TAG_NO"=$4 AND coalesce("VCH_SRNO",0)=coalesce($5::numeric,0)
          AND coalesce("IT_CODE"::text,'')=coalesce($6::text,'') AND "ITM_SIGN"='-'
          AND NOT ("CO_YEAR"=$7 AND "CO_BOOK"=$8 AND "VCH_NO"=$9)
        ORDER BY row_id LIMIT 1 FOR UPDATE`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      source.TAG_NO,
      source.VCH_SRNO ?? 0,
      source.IT_CODE ?? '',
      scope.coYear,
      scope.coBook,
      voucherNo,
    );
    if (rows.length) {
      const row = rows[0]!;
      throw new StockVoucherValidationError(
        (typeof consumedMessage === 'function' ? consumedMessage(row) : consumedMessage) ??
          `tag ${text(row.TAG_NO)} (${n(row.VCH_SRNO)}) has already been consumed by a later voucher`,
      );
    }
  }
  return persistedTagSrnos;
}

type BalanceLine = {
  itCode: string;
  lotNo?: string;
  pcs: number;
  grossWt: number;
  netWt: number;
  fineWt: number;
};

const balanceKey = (line: Pick<BalanceLine, 'itCode' | 'lotNo'>): string =>
  `${line.itCode}\u0000${text(line.lotNo)}`;

async function assertLooseReplacementSafeTx(
  tx: any,
  scope: CompleteScope,
  voucherNo: string,
  proposed: BalanceLine[],
  knownAffected?: Array<Pick<BalanceLine, 'itCode' | 'lotNo'>>,
): Promise<Array<Pick<BalanceLine, 'itCode' | 'lotNo'>>> {
  const oldRows: Array<Record<string, unknown>> = knownAffected
    ? []
    : await tx.$queryRawUnsafe(
        `SELECT "IT_CODE",coalesce("ITM_LOT"::text,'') AS lot_no FROM "MAIN_STOCK"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
            AND "CO_BOOK"=$5 AND "VCH_NO"=$6 FOR UPDATE`,
        ...params(scope, voucherNo),
      );
  const affectedLines = (
    knownAffected ?? [
      ...oldRows.map((row) => ({ itCode: text(row.IT_CODE), lotNo: text(row.lot_no) })),
      ...proposed,
    ]
  ).filter((line) => line.itCode);
  const affected = new Map(affectedLines.map((line) => [balanceKey(line), line]));
  if (!affected.size) return [];

  // Namespace: loose-stock|CO|LC|IT_CODE|LOT. Sort lock keys so multi-identity edits cannot deadlock.
  const lockKeys = [...affected.values()]
    .map((line) => `loose-stock|${scope.coCode}|${scope.lcCode}|${line.itCode}|${text(line.lotNo)}`)
    .sort();
  for (const lockKey of lockKeys) {
    await tx.$executeRawUnsafe('SELECT pg_advisory_xact_lock(hashtext($1))', lockKey);
  }
  // Residual limitation: loose consumers (for example sales) do not yet take this lock; today it
  // serializes stock-voucher edits and any future participant in this namespace.

  const itemCodes = Array.from(new Set(affectedLines.map((line) => line.itCode)));
  const balances: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "IT_CODE",coalesce("ITM_LOT"::text,'') AS lot_no,
            coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN coalesce("ITM_PCS",0) ELSE -coalesce("ITM_PCS",0) END),0)::float pcs,
            coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN coalesce("ITM_GWT",0) ELSE -coalesce("ITM_GWT",0) END),0)::float gwt,
            coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN coalesce("ITM_NWT",0) ELSE -coalesce("ITM_NWT",0) END),0)::float nwt,
            coalesce(sum(CASE WHEN "ITM_SIGN"='+' THEN coalesce("ITM_FINE",0) ELSE -coalesce("ITM_FINE",0) END),0)::float fine
       FROM "MAIN_STOCK"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "IT_CODE"::text=ANY($4::text[])
        AND NOT ("CO_YEAR"=$5 AND "CO_BOOK"=$6 AND "VCH_NO"=$7)
      GROUP BY "IT_CODE",coalesce("ITM_LOT"::text,'')`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    itemCodes,
    scope.coYear,
    scope.coBook,
    voucherNo,
  );
  const totals = new Map<string, BalanceLine>();
  for (const [key, line] of affected) {
    totals.set(key, {
      itCode: line.itCode,
      lotNo: text(line.lotNo),
      pcs: 0,
      grossWt: 0,
      netWt: 0,
      fineWt: 0,
    });
  }
  for (const row of balances) {
    const line = { itCode: text(row.IT_CODE), lotNo: text(row.lot_no) };
    const key = balanceKey(line);
    if (!totals.has(key)) continue;
    totals.set(key, {
      ...line,
      pcs: n(row.pcs),
      grossWt: n(row.gwt),
      netWt: n(row.nwt),
      fineWt: n(row.fine),
    });
  }
  for (const line of proposed) {
    const total = totals.get(balanceKey(line))!;
    total.pcs += line.pcs;
    total.grossWt += line.grossWt;
    total.netWt += line.netWt;
    total.fineWt += line.fineWt;
  }
  for (const total of totals.values()) {
    if ([total.pcs, total.grossWt, total.netWt, total.fineWt].some((value) => value < -0.0005)) {
      throw new StockVoucherValidationError(
        `item ${total.itCode}${total.lotNo ? ` lot ${total.lotNo}` : ''} has already been consumed; this edit would strand negative stock`,
      );
    }
  }
  return [...affected.values()].map((line) => ({
    itCode: line.itCode,
    lotNo: text(line.lotNo),
  }));
}

function tagBalanceLines(lines: TagOpeningLine[]): BalanceLine[] {
  return lines.map((line) => ({
    itCode: text(line.itCode),
    pcs: n(line.pcs),
    grossWt: n(line.grossWt),
    netWt: n(line.netWt),
    fineWt: line.fineWt != null ? n(line.fineWt) : fineFor('tagOpening', line),
  }));
}

function itemBalanceLines(
  lines: ItemOpeningLine[] | ItemLotLine[],
  workflow: Extract<FineWorkflow, 'itemOpening' | 'itemLot'>,
): BalanceLine[] {
  return lines.map((line) => ({
    itCode: text(line.itCode),
    pcs: n(line.pcs),
    grossWt: n(line.grossWt),
    netWt: n(line.netWt),
    fineWt:
      line.fineWt != null
        ? n(line.fineWt)
        : fineFor(workflow, {
            netWt: line.netWt,
            ghtWt: line.ghtWt,
            touch: line.touch,
            westPct: line.westPct,
          }),
  }));
}

function itemLotBalanceLines(lines: ItemLotLine[], voucherNo: string): BalanceLine[] {
  return itemBalanceLines(lines, 'itemLot').map((line, index) => ({
    ...line,
    lotNo: (text(lines[index]?.lotNo) || `L${voucherNo}${index + 1}`).slice(0, 10),
  }));
}

async function writeTagOpeningTx(
  tx: any,
  input: TagOpeningInput,
  policy: BookPolicy,
  date: Date,
  ctx: WriteContext,
): Promise<{ vchNo: number; tags: number; tagNos: string[] }> {
  // U110: Only Tag Entry asks for its stock item before anything else on the grid (TR_TAG_OPBL.cs:10813-10819).
  if (policy.mainBook === TAG_GEN && !text(input.stockItCode))
    throw new StockVoucherValidationError(DESKTOP_MESSAGES.TAG_GEN_STOCK_ITEM_REQUIRED);
  if (!input.lines?.length) {
    throw new StockVoucherValidationError('tag opening requires at least one tag line');
  }
  const scope = input.scope as CompleteScope;
  const key = voucherKey(scope, ctx.voucherNo);
  const types = await itemTypesTx(tx, scope, [
    ...input.lines.map((line) => text(line.itCode)),
    ...tagStoneItemCodes(input.lines),
  ]);
  const missingItems = input.lines
    .map((line) => text(line.itCode))
    .filter((code) => !types.has(code));
  if (missingItems.length)
    throw new StockVoucherValidationError(`tag opening item not found: ${missingItems[0]}`);
  const missingStone = tagStoneItemCodes(input.lines).find((code) => !types.has(code));
  if (missingStone)
    throw new StockVoucherValidationError(`tag opening stone item not found: ${missingStone}`);
  const duplicateTag = input.lines
    .map((line) => text(line.tagNo))
    .find((tagNo, index, values) => tagNo && values.indexOf(tagNo) !== index);
  assertMfgLinksUnique(input.lines, (m) => new StockVoucherValidationError(m)); // :8196; a tag typed twice is :8450
  if (duplicateTag) throw new StockVoucherValidationError(DESKTOP_MESSAGES.TAG_DUPLICATE);
  // B124: product, tag type, rate type and the product/type serial (TR_TAG_OPBL.cs:8153-8157, :9696-9785).
  const identities = await tagIdentitiesTx(
    tx,
    scope,
    input.lines,
    ctx.savedTagRows ?? [],
    () => nextTagNoTx(tx, scope),
    stockError,
  );
  const duplicate = identities.find(
    (identity, index) =>
      identities.findIndex(
        (other) => other.tagNo === identity.tagNo && other.vchSrno === identity.vchSrno,
      ) !== index,
  );
  if (duplicate) throw new StockVoucherValidationError(DESKTOP_MESSAGES.TAG_DUPLICATE);
  const lines = input.lines;
  // Only Tag Entry makes tags out of a loose stock item, so the item is required (TR_TAG_OPBL.cs:10813-10818); the
  // opening books (OPSTK) hide the field and draw on no stock (CLEAR_DATA, :10303-10310).
  const tagGen = policy.mainBook === TAG_GEN;
  const stockItCode = tagGen ? text(input.stockItCode) : '';
  if (tagGen && !stockItCode)
    throw new StockVoucherValidationError(DESKTOP_MESSAGES.TAG_GEN_STOCK_ITEM_REQUIRED);
  const stamp = await insertIdentityTx(tx, scope, policy, date, { stockItCode }, ctx);
  const { details, itemDetails, stock } = tagOpeningRows({ ...input, lines }, identities, types, {
    key,
    date,
    stamp,
    voucherType: policy.vchType,
    mainBook: policy.mainBook || policy.bookName,
    bookDataType: policy.dataType,
    hiddenVoucherNo: ctx.hiddenVoucherNo,
    mainUser: ctx.mainUser,
    lotNo: ctx.lotNo ?? '',
    stockItCode,
    tagGen,
  });
  await postVoucherTx(tx, scope.tenantId, {
    ledger: { table: 'AC_DATA', lines: [] },
    writes: [
      { table: 'BAR_DETL', rows: details },
      { table: 'BAR_IDTL', rows: itemDetails },
      { table: 'MAIN_STOCK', rows: stock },
    ],
  });
  await postTagOpeningExtrasTx(tx, scope, ctx.voucherNo, policy);
  await afterTagOpeningSaveTx(tx, scope, ctx.voucherNo, details); // B235 SRNO_MAST, :11312 TAG_GEN
  await writeOwnValuesTx(tx, 'tagOpening', scope, ctx.voucherNo, input, lines, ctx.savedOwn);
  return {
    vchNo: Number(ctx.voucherNo),
    tags: input.lines.length,
    tagNos: identities.map((x) => x.tagNo),
  };
}

async function writeItemOpeningTx(
  tx: any,
  input: ItemOpeningInput,
  policy: BookPolicy,
  date: Date,
  ctx: WriteContext,
): Promise<{ vchNo: number; items: number }> {
  if (!input.lines?.length) {
    throw new StockVoucherValidationError('item opening requires at least one line');
  }
  const scope = input.scope as CompleteScope;
  const key = voucherKey(scope, ctx.voucherNo);
  const fineOf = (line: ItemOpeningLine): number =>
    line.fineWt != null ? n(line.fineWt) : fineFor('itemOpening', line);
  const amountOf = (line: ItemOpeningLine): number =>
    line.amount != null ? n(line.amount) : r2(fineOf(line) * n(line.rate));
  await insertIdentityTx(tx, scope, policy, date, {}, ctx);
  const details = input.lines.map((line, index) => ({
    // The desktop Save (TR_ITM_OPBL.cs:1424-1446) writes no DM_WT / DM_RATE / DM_AMT, so they keep
    // their column defaults here too (N209).
    ...key,
    SR_NO: index + 1,
    IT_CODE: text(line.itCode),
    ITM_PCS: n(line.pcs),
    ITM_GWT: n(line.grossWt),
    ITM_NWT: n(line.netWt),
    ITM_TOUCH: n(line.touch),
    ITM_WEST_PRC: n(line.westPct),
    ITM_FINE: fineOf(line),
    ITM_RATE: n(line.rate),
    ITM_AMT: amountOf(line),
    NET_AMT: amountOf(line),
    MAIN_USER: ctx.mainUser || null,
    ADD_DATE: date.toISOString().slice(0, 10),
    DATA_TRFR: 'N',
    DATA_TYPE: 'A',
  }));
  const stock = input.lines.map((line, index) => ({
    ...key,
    SR_NO: index + 1,
    VCH_DATE: date,
    VCH_TYPE: 'ITOBL',
    BOOK_NAME: policy.bookName.slice(0, 20),
    TBL_CODE: '000',
    IT_CODE: text(line.itCode),
    TAG_NO: 'N',
    TR_TYPE: 'P',
    ITM_SIGN: '+',
    ITM_QTY: n(line.pcs) || 1,
    ITM_PCS: n(line.pcs) || 1,
    ITM_GWT: n(line.grossWt),
    ITM_NWT: n(line.netWt),
    ITM_TOUCH: n(line.touch),
    ITM_FINE: fineOf(line),
    ITM_RATE: n(line.rate),
    ITM_AMT: amountOf(line),
    NET_AMT: amountOf(line),
    MAIN_USER: ctx.mainUser || null,
  }));
  await postVoucherTx(tx, scope.tenantId, {
    ledger: { table: 'AC_DATA', lines: [] },
    writes: [
      { table: 'ITM_OPBL', rows: details },
      { table: 'MAIN_STOCK', rows: stock },
    ],
  });
  return { vchNo: Number(ctx.voucherNo), items: input.lines.length };
}

async function writeItemLotTx(
  tx: any,
  input: ItemLotInput,
  policy: BookPolicy,
  date: Date,
  ctx: WriteContext,
): Promise<{ vchNo: number; lots: number }> {
  if (!input.lines?.length) {
    throw new StockVoucherValidationError('item lot requires at least one line');
  }
  const scope = input.scope as CompleteScope;
  const key = voucherKey(scope, ctx.voucherNo);
  const types = await itemTypesTx(
    tx,
    scope,
    input.lines.map((line) => text(line.itCode)),
  );
  const missingItems = input.lines
    .map((line) => text(line.itCode))
    .filter((code) => !types.has(code));
  if (missingItems.length) {
    throw new StockVoucherValidationError(`item lot item not found: ${missingItems[0]}`);
  }
  const fineOf = (line: ItemLotLine): number =>
    line.fineWt != null ? n(line.fineWt) : fineFor('itemLot', line);
  const metalOf = (line: ItemLotLine): number => r2(fineOf(line) * n(line.rate));
  const labourOf = (line: ItemLotLine): number => r2(n(line.netWt) * n(line.making));
  const netOf = (line: ItemLotLine): number =>
    r2(metalOf(line) + labourOf(line) + n(line.otherAmount));
  const lotNoOf = (line: ItemLotLine, index: number): string =>
    (text(line.lotNo) || `L${ctx.voucherNo}${index + 1}`).slice(0, 10);
  await insertIdentityTx(tx, scope, policy, date, { acCode: input.acCode }, ctx);
  const details = input.lines.map((line, index) => ({
    ...key,
    SR_NO: index + 1,
    VCH_DATE: date,
    STK_DATE: date,
    VCH_TYPE: policy.vchType,
    INOUT_TYPE: 'I',
    ENTRY_TYPE: 'O',
    BOOK_NAME: policy.bookName.slice(0, 20),
    AC_CODE: text(input.acCode) || null,
    LOT_NO: lotNoOf(line, index),
    DESIGN_NO: text(line.designNo) || null,
    TBL_CODE: '000',
    ITM_SIZE: text(line.itmSize) || null,
    IT_CODE: text(line.itCode),
    PR_CODE: text(line.prCode) || null,
    IT_TYPE: types.get(text(line.itCode)),
    ITM_PCS: n(line.pcs),
    ITM_GWT: n(line.grossWt),
    ITM_OTH_WT: n(line.otherWt),
    ITM_NWT: n(line.netWt),
    ITM_TOUCH: n(line.touch),
    ITM_WEST_PRC: n(line.westPct),
    ITM_FINE: fineOf(line),
    LBR_RATE: n(line.making),
    LBR_AMT: labourOf(line),
    OTH_AMT: n(line.otherAmount),
    ITM_RATE: n(line.rate),
    ITM_AMT: metalOf(line),
    ITM_REMARK: text(line.remark) || null,
    HD_VCH_NO: ctx.hiddenVoucherNo,
    MAIN_USER: ctx.mainUser || null,
    DATA_TYPE: 'A',
    DATA_TRFR: 'N',
  }));
  const stock = input.lines.map((line, index) => ({
    ...key,
    SR_NO: index + 1,
    ISR_NO: 2,
    VCH_DATE: date,
    STK_DATE: date.toISOString().slice(0, 10),
    VCH_TYPE: 'ITLOT',
    BOOK_NAME: policy.bookName.slice(0, 20),
    AC_CODE: text(input.acCode) || null,
    IT_CODE: text(line.itCode),
    TAG_NO: 'N',
    TBL_CODE: '000',
    TR_TYPE: 'I',
    ITM_SIGN: '+',
    ITM_QTY: 1,
    ITM_PCS: n(line.pcs) || 1,
    ITM_GWT: n(line.grossWt),
    ITM_NWT: n(line.netWt),
    ITM_TOUCH: n(line.touch),
    ITM_WEST: n(line.westPct),
    ITM_FINE: fineOf(line),
    ITM_RATE: n(line.rate),
    ITM_AMT: metalOf(line),
    LBR_AMT: labourOf(line),
    OTH_AMT: n(line.otherAmount),
    NET_AMT: netOf(line),
    DESIGN_NO: text(line.designNo) || null,
    ITM_SIZE: text(line.itmSize) || null,
    ITM_LOT: lotNoOf(line, index),
    MAIN_USER: ctx.mainUser || null,
  }));
  await postVoucherTx(tx, scope.tenantId, {
    ledger: { table: 'AC_DATA', lines: [] },
    writes: [
      { table: 'ITM_LOT_DETL', rows: details },
      { table: 'MAIN_STOCK', rows: stock },
    ],
  });
  return { vchNo: Number(ctx.voucherNo), lots: input.lines.length };
}

async function createContextTx(
  tx: any,
  scope: CompleteScope,
  mainUser: string | undefined,
): Promise<WriteContext> {
  return {
    voucherNo: formatVoucherNo(await nextVoucherNoTx(tx, scope)),
    hiddenVoucherNo: await nextHiddenVoucherNoTx(tx, scope),
    mainUser: text(mainUser),
  };
}

/** TOP-068: the rows the save writes; an item with no weight, labour, other amount or MRP makes no tag. */
const writtenLines = (input: TagOpeningInput): TagOpeningInput => ({
  ...input,
  lines: (input.lines ?? []).filter(isWrittenTagLine),
});

export async function tagOpening(prisma: any, request: TagOpeningInput) {
  completeScope(request.scope);
  const input = writtenLines(request);
  const scope = request.scope;
  const requested = businessDate(input.vchDate);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const policy = await resolveBookTx(tx, scope, 'tag-opening');
    // X01 / G35: TR_TAG_OPBL.cs:10748-10772 (type B on a new voucher, a date after the closing date).
    await assertTagOpeningSaveTx(tx, scope, {
      isNew: true,
      ...(input.requestedVchNo !== undefined ? { vchNo: input.requestedVchNo } : {}),
      date: requested.date,
      noEmployeeField: true,
    });
    await assertDatesOpenTx(tx, scope, requested, undefined, false);
    // TR_TAG_OPBL.cs:10793-10806: with counter-wise stock on, every tag row needs its counter code.
    await assertTagOpeningCounterCodes(tx, scope, input.lines);
    // TR_TAG_OPBL.cs:10760: the employee box (mandatory when the company says so) and the narration.
    const header = await tagOpeningHeaderTx(tx, scope, input, stockError);
    const context = await createContextTx(tx, scope, input.mainUser);
    const typed = await typedTagVoucherNoTx(tx, scope, input.requestedVchNo, context.voucherNo);
    const result = await writeTagOpeningTx(tx, input, policy, requested.date, {
      ...context,
      voucherNo: typed.voucherNo,
      lotNo: text(input.lotNo),
      ...header,
    });
    // N51 (D17): the token a reopen hands back for PUT/DELETE as expectedVersion.
    return {
      ...result,
      ...(typed.notice ? { notice: typed.notice } : {}),
      version: await tagOpeningVersionTx(tx, scope, formatVoucherNo(String(result.vchNo))),
    };
  });
}

export async function itemOpening(prisma: any, input: ItemOpeningInput) {
  completeScope(input.scope);
  const scope = input.scope;
  const requested = businessDate(input.vchDate);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const policy = await resolveBookTx(tx, scope, 'item-opening');
    await assertDatesOpenTx(tx, scope, requested);
    return writeItemOpeningTx(
      tx,
      input,
      policy,
      requested.date,
      await createContextTx(tx, scope, input.mainUser),
    );
  });
}

export async function itemLot(prisma: any, input: ItemLotInput) {
  completeScope(input.scope);
  const scope = input.scope;
  const requested = businessDate(input.vchDate);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const policy = await resolveBookTx(tx, scope, 'item-lot');
    await assertDatesOpenTx(tx, scope, requested);
    return writeItemLotTx(
      tx,
      input,
      policy,
      requested.date,
      await createContextTx(tx, scope, input.mainUser),
    );
  });
}

async function getHeaderAndRows(
  prisma: any,
  scopeInput: VoucherScope,
  requestedVoucherNo: number | string,
  kind: Kind,
  table: string,
  columns: string,
  /** N51 (D17): when given, the read also returns the write set's `version` from the same transaction. */
  versionTables?: readonly string[],
): Promise<{
  header: Record<string, unknown>;
  rows: Array<Record<string, unknown>>;
  voucherNo: string;
  version?: string;
}> {
  completeScope(scopeInput);
  const scope = scopeInput;
  const voucherNo = formatVoucherNo(requestedVoucherNo);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    await resolveBookTx(tx, scope, kind);
    const headers: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "VCH_NO","VCH_DATE"::text,"VCH_TIME","HD_VCH_NO","MAIN_USER","STK_IT_CODE","AC_CODE","EMP_CODE","VCH_DESC","LOT_NO","USER_DELETE","custom"
         FROM "BAR_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`,
      ...params(scope, voucherNo),
    );
    if (headers.length !== 1) {
      throw new StockVoucherValidationError(
        headers.length
          ? `${kind} voucher is ambiguous: ${voucherNo}`
          : `${kind} voucher not found: ${voucherNo}`,
      );
    }
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT ${columns} FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO"`,
      ...params(scope, voucherNo),
    );
    return {
      header: headers[0]!,
      rows,
      voucherNo,
      ...(versionTables
        ? { version: await voucherVersionTx(tx, versionTables, versionKeyOf(scope, voucherNo)) }
        : {}),
    };
  });
}

export async function getTagOpening(
  prisma: any,
  scope: VoucherScope,
  requestedVoucherNo: number | string,
): Promise<Record<string, unknown>> {
  const { header, rows, voucherNo, version } = await getHeaderAndRows(
    prisma,
    scope,
    requestedVoucherNo,
    'tag-opening',
    'BAR_DETL',
    '*',
    // N51 (D17): the write set's token, handed back for PUT/DELETE as expectedVersion.
    TAG_OPENING_VERSION_TABLES,
  );
  // G103: the stone rows of each tag, read back with the voucher so an unchanged save keeps them; and what Delete checks
  // before it asks, and the lot's touch (TOP-083, OTE-008).
  const { stones, ...read } = await withTxBudget(
    prisma,
    scope.tenantId,
    'read',
    async (tx: any) => ({
      stones: await readTagStonesTx(tx, params(scope as CompleteScope, voucherNo)),
      ...(await deleteFactsTx(tx, scope, [header])),
      sold: await tagsIssuedTx(tx, params(scope as CompleteScope, voucherNo)),
      lotSource: await lotSourceTx(tx, scope, text(header.LOT_NO)),
    }),
  );
  return {
    voucherNo,
    version,
    hiddenVoucherNo: text(header.HD_VCH_NO),
    mainUser: text(header.MAIN_USER),
    vchDate: toIsoDate(header.VCH_DATE),
    stockItCode: text(header.STK_IT_CODE),
    empCode: text(header.EMP_CODE),
    vchDesc: text(header.VCH_DESC),
    lotNo: text(header.LOT_NO),
    ...read,
    ...ownOfRow(header),
    lines: rows.map((row) => ({
      ...tagOpeningLineView(row),
      ...ownOfRow(row),
      // The stone rows hang on the tag's OLD_SRNO (Ac_Stock.cs:730), which a deleted row makes differ from SR_NO.
      stones: stones.get(n(row.OLD_SRNO) || n(row.SR_NO)) ?? [],
    })),
  };
}

export async function getItemOpening(
  prisma: any,
  scope: VoucherScope,
  requestedVoucherNo: number | string,
): Promise<Record<string, unknown>> {
  const { header, rows, voucherNo } = await getHeaderAndRows(
    prisma,
    scope,
    requestedVoucherNo,
    'item-opening',
    'ITM_OPBL',
    '"SR_NO","IT_CODE","ITM_PCS","ITM_GWT","ITM_NWT","ITM_TOUCH","ITM_WEST_PRC","ITM_FINE","ITM_RATE","ITM_AMT"',
  );
  return {
    voucherNo,
    hiddenVoucherNo: text(header.HD_VCH_NO),
    mainUser: text(header.MAIN_USER),
    vchDate: toIsoDate(header.VCH_DATE),
    lines: rows.map((row) => ({
      srNo: n(row.SR_NO),
      itCode: text(row.IT_CODE),
      pcs: n(row.ITM_PCS),
      grossWt: n(row.ITM_GWT),
      netWt: n(row.ITM_NWT),
      touch: n(row.ITM_TOUCH),
      westPct: n(row.ITM_WEST_PRC),
      fineWt: n(row.ITM_FINE),
      rate: n(row.ITM_RATE),
      amount: n(row.ITM_AMT),
    })),
  };
}

export async function getItemLot(
  prisma: any,
  scope: VoucherScope,
  requestedVoucherNo: number | string,
): Promise<Record<string, unknown>> {
  const { header, rows, voucherNo } = await getHeaderAndRows(
    prisma,
    scope,
    requestedVoucherNo,
    'item-lot',
    'ITM_LOT_DETL',
    '"SR_NO","AC_CODE","IT_CODE","LOT_NO","DESIGN_NO","ITM_SIZE","PR_CODE","IT_TYPE","ITM_PCS","ITM_GWT","ITM_OTH_WT","ITM_NWT","ITM_TOUCH","ITM_WEST_PRC","ITM_FINE","ITM_RATE","LBR_RATE","OTH_AMT","ITM_REMARK"',
  );
  return {
    voucherNo,
    hiddenVoucherNo: text(header.HD_VCH_NO),
    mainUser: text(header.MAIN_USER),
    vchDate: toIsoDate(header.VCH_DATE),
    acCode: text(header.AC_CODE) || text(rows[0]?.AC_CODE),
    lines: rows.map((row) => ({
      srNo: n(row.SR_NO),
      itCode: text(row.IT_CODE),
      lotNo: text(row.LOT_NO),
      designNo: text(row.DESIGN_NO),
      itmSize: text(row.ITM_SIZE),
      prCode: text(row.PR_CODE),
      itType: text(row.IT_TYPE) === 'S' ? 'S' : 'G',
      pcs: n(row.ITM_PCS),
      grossWt: n(row.ITM_GWT),
      otherWt: n(row.ITM_OTH_WT),
      netWt: n(row.ITM_NWT),
      touch: n(row.ITM_TOUCH),
      westPct: n(row.ITM_WEST_PRC),
      fineWt: n(row.ITM_FINE),
      rate: n(row.ITM_RATE),
      making: n(row.LBR_RATE),
      otherAmount: n(row.OTH_AMT),
      remark: text(row.ITM_REMARK),
    })),
  };
}

async function editContextTx(
  tx: any,
  scope: CompleteScope,
  voucherNo: string,
  kind: Kind,
  requested: { date: Date; iso: string },
): Promise<WriteContext> {
  const persisted = await headerTx(tx, scope, voucherNo, kind);
  await assertDatesOpenTx(tx, scope, requested, persisted.VCH_DATE, kind !== 'tag-opening');
  return {
    voucherNo,
    hiddenVoucherNo: formatVoucherNo(text(persisted.HD_VCH_NO)),
    mainUser: text(persisted.MAIN_USER),
    persistedClock: persisted.VCH_CLOCK,
    // Item Opening and Item Lot have no employee or narration box: an edit keeps what the header holds.
    empCode: text(persisted.EMP_CODE),
    vchDesc: text(persisted.VCH_DESC),
  };
}

export async function editTagOpening(
  prisma: any,
  request: TagOpeningInput,
  requestedVoucherNo: number | string,
  /** N51 (D17): the `version` the operator read; a stale one is `409 voucher-version-conflict`. */
  expectedVersion?: string,
) {
  completeScope(request.scope);
  const input = writtenLines(request);
  const scope = request.scope;
  const voucherNo = formatVoucherNo(requestedVoucherNo);
  const requested = businessDate(input.vchDate);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const policy = await resolveBookTx(tx, scope, 'tag-opening');
    // X01 / G35: TR_TAG_OPBL.cs:10748 (voucher number) and :10767 (a date after the closing date).
    await assertTagOpeningSaveTx(tx, scope, {
      isNew: false,
      vchNo: voucherNo,
      date: requested.date,
      noEmployeeField: true,
    });
    const persisted = await headerTx(tx, scope, voucherNo, 'tag-opening');
    const ctx = await editContextTx(tx, scope, voucherNo, 'tag-opening', requested);
    ctx.lotNo = text(input.lotNo === undefined ? persisted.LOT_NO : input.lotNo);
    // The carried opening keeps its transfer mark (book '000', NextDm TR_TAG_OPBL.cs:10698-10717; TOP-081).
    ctx.headerCarry = {
      CUST_AC: persisted.CUST_AC,
      OLD_VCH_NO: persisted.OLD_VCH_NO,
      NEW_VCH_NO: persisted.NEW_VCH_NO,
      ...(scope.coBook === '000' ? { DATA_TRFR: text(persisted.DATA_TRFR) || 'N' } : {}),
    };
    // N51 (D17): refuse a stale token after the header lock, before the write set is replaced.
    await assertTagOpeningVersionTx(tx, scope, voucherNo, expectedVersion ?? '');
    // TR_TAG_OPBL.cs:10793-10806 applies to the edit save exactly as to the create.
    await assertTagOpeningCounterCodes(tx, scope, input.lines);
    // Desktop blocks only the removal of a tag row whose tag a later voucher consumed (TR_TAG_OPBL.cs:7675-7682);
    // a kept tag is rewritten with the voucher (:10852-10866).
    const keep = new Set(input.lines.map((line) => text(line.tagNo)).filter(Boolean));
    ctx.savedTagRows = await savedTagRowsTx(tx, params(scope, voucherNo));
    ctx.savedOwn = await storedOwnValuesTx(tx, 'tagOpening', scope, voucherNo);
    // A row whose number was cleared for another item of its group is the same tag, not a removed one.
    for (const line of input.lines)
      if (!text(line.tagNo) && n(line.vchSrno))
        for (const row of ctx.savedTagRows)
          if (n(row.VCH_SRNO) === n(line.vchSrno)) keep.add(text(row.TAG_NO));
    await assertTagOpeningUnconsumedTx(
      tx,
      scope,
      voucherNo,
      (row) => tagRowSoldMessage(text(row.CO_BOOK), text(row.VCH_NO)),
      keep,
    );
    Object.assign(ctx, await tagOpeningHeaderTx(tx, scope, input, stockError));
    await auditRemovedTagRowsTx(tx, scope, voucherNo, keep, policy, text(input.mainUser));
    await deleteVoucherWriteSetTx(tx, {
      // Desktop edit rewrites the full set and TEMP_BOOK_DATA without DELETE_DATA:
      // TR_TAG_OPBL.cs:10852-10866; DELETE_DATA appears only in BtnDelete at 11391.
      tables: ['BAR_IDTL', 'BAR_DETL', 'MAIN_STOCK', 'BAR_DATA', 'LOT_DETL', 'DM_DATA'],
      key: { scope, voucherNo },
      tempBook: { voucherNo: ctx.hiddenVoucherNo },
    });
    const result = await writeTagOpeningTx(tx, input, policy, requested.date, ctx);
    return {
      ...result,
      version: await tagOpeningVersionTx(tx, scope, voucherNo),
    };
  });
}

export async function editItemOpening(
  prisma: any,
  input: ItemOpeningInput,
  requestedVoucherNo: number | string,
) {
  completeScope(input.scope);
  const scope = input.scope;
  const voucherNo = formatVoucherNo(requestedVoucherNo);
  const requested = businessDate(input.vchDate);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const policy = await resolveBookTx(tx, scope, 'item-opening');
    const ctx = await editContextTx(tx, scope, voucherNo, 'item-opening', requested);
    const proposed = itemBalanceLines(input.lines, 'itemOpening');
    const affected = await assertLooseReplacementSafeTx(tx, scope, voucherNo, proposed);
    // TR_ITM_OPBL.cs:1399-1474 replaces ITM_OPBL/MAIN_STOCK; edit writes no DELETE_DATA.
    await deleteVoucherWriteSetTx(tx, {
      tables: ['ITM_OPBL', 'MAIN_STOCK', 'BAR_DATA'],
      key: { scope, voucherNo },
      tempBook: { voucherNo: ctx.hiddenVoucherNo },
    });
    const result = await writeItemOpeningTx(tx, input, policy, requested.date, ctx);
    await assertLooseReplacementSafeTx(tx, scope, voucherNo, proposed, affected);
    return result;
  });
}

export async function editItemLot(
  prisma: any,
  input: ItemLotInput,
  requestedVoucherNo: number | string,
) {
  completeScope(input.scope);
  const scope = input.scope;
  const voucherNo = formatVoucherNo(requestedVoucherNo);
  const requested = businessDate(input.vchDate);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const policy = await resolveBookTx(tx, scope, 'item-lot');
    const ctx = await editContextTx(tx, scope, voucherNo, 'item-lot', requested);
    const proposed = itemLotBalanceLines(input.lines, voucherNo);
    const affected = await assertLooseReplacementSafeTx(tx, scope, voucherNo, proposed);
    // TR_ITM_LOT.cs:3759-3761 and 3889-3892 replace header/detail/stock/TEMP_BOOK_DATA;
    // unlike deletion, edit has no DELETE_DATA insert.
    await deleteVoucherWriteSetTx(tx, {
      tables: ['ITM_LOT_DETL', 'MAIN_STOCK', 'BAR_DATA'],
      key: { scope, voucherNo },
      tempBook: { voucherNo: ctx.hiddenVoucherNo },
    });
    const result = await writeItemLotTx(tx, input, policy, requested.date, ctx);
    await assertLooseReplacementSafeTx(tx, scope, voucherNo, proposed, affected);
    return result;
  });
}

export async function deleteTagOpening(
  prisma: any,
  input: {
    scope: VoucherScope;
    vchNo: number | string;
    deleteUser?: string;
    /** N51 (D17): the `version` the operator read; a stale one is `409 voucher-version-conflict`. */
    expectedVersion?: string;
  },
): Promise<{ reversed: true }> {
  completeScope(input.scope);
  const scope = input.scope;
  const voucherNo = formatVoucherNo(input.vchNo);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    const policy = await resolveBookTx(tx, scope, 'tag-opening');
    const persisted = await headerTx(tx, scope, voucherNo, 'tag-opening');
    // N51 (D17): refuse a stale token after the header lock, before anything is deleted.
    await assertTagOpeningVersionTx(tx, scope, voucherNo, input.expectedVersion ?? '');
    const persistedBusinessDate = businessDate(toIsoDate(persisted.VCH_DATE));
    // BtnDelete checks the lock date only (TR_TAG_OPBL.cs:11367-11371).
    await assertDatesOpenTx(tx, scope, persistedBusinessDate, persisted.VCH_DATE, false);
    // TR_TAG_OPBL.cs:11376-11385: a voucher whose tag is already sold cannot be deleted.
    await assertTagOpeningUnconsumedTx(
      tx,
      scope,
      voucherNo,
      DESKTOP_MESSAGES.TAG_OPENING_DELETE_SOLD,
    );
    const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
      `SELECT "SR_NO","VCH_SRNO","VCH_DATE","VCH_TIME","AC_CODE","IT_CODE","TAG_NO","IT_TYPE","ITM_NWT","HD_VCH_NO","MAIN_USER"
         FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 ORDER BY "SR_NO" FOR UPDATE`,
      ...params(scope, voucherNo),
    );
    // Exact desktop audit: detail rows only (no header), NWT in VCH_FINE_CR (TR_TAG_OPBL.cs:11391).
    await auditDeletedVoucherTx(tx, scope, voucherNo, rows, persisted, policy, input.deleteUser);
    // TR_TAG_OPBL.cs:11404, :11413: the order lines go back to TAG_GEN = 'N' before the tag rows are removed.
    await setOrderTagGenTx(tx, scope, voucherNo, 'N');
    await deleteTagOpeningOwnedRows(tx, scope, voucherNo, rows);
    await deleteVoucherWriteSetTx(tx, {
      tables: ['BAR_IDTL', 'BAR_DETL', 'MAIN_STOCK', 'BAR_DATA', 'LOT_DETL', 'DM_DATA'],
      key: { scope, voucherNo },
      tempBook: { voucherNo: formatVoucherNo(text(persisted.HD_VCH_NO)) },
    });
    return { reversed: true };
  });
}

async function deleteLoose(
  prisma: any,
  input: { scope: VoucherScope; vchNo: number | string; deleteUser?: string },
  kind: 'item-opening' | 'item-lot',
): Promise<{ reversed: true }> {
  completeScope(input.scope);
  const scope = input.scope;
  const voucherNo = formatVoucherNo(input.vchNo);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    await resolveBookTx(tx, scope, kind);
    const persisted = await headerTx(tx, scope, voucherNo, kind);
    const persistedBusinessDate = businessDate(toIsoDate(persisted.VCH_DATE));
    await assertDatesOpenTx(tx, scope, persistedBusinessDate, persisted.VCH_DATE);
    const affected = await assertLooseReplacementSafeTx(tx, scope, voucherNo, []);
    // Desktop emits no DELETE_DATA for either form: TR_ITM_OPBL.cs:1492-1521 and
    // TR_ITM_LOT.cs:3908-3931 delete only their write sets.
    await deleteVoucherWriteSetTx(tx, {
      tables:
        kind === 'item-opening'
          ? ['ITM_OPBL', 'MAIN_STOCK', 'BAR_DATA']
          : ['ITM_LOT_DETL', 'MAIN_STOCK', 'BAR_DATA'],
      key: { scope, voucherNo },
      tempBook: { voucherNo: formatVoucherNo(text(persisted.HD_VCH_NO)) },
    });
    await assertLooseReplacementSafeTx(tx, scope, voucherNo, [], affected);
    return { reversed: true };
  });
}

export async function deleteItemOpening(
  prisma: any,
  input: { scope: VoucherScope; vchNo: number | string; deleteUser?: string },
): Promise<{ reversed: true }> {
  return deleteLoose(prisma, input, 'item-opening');
}

export async function deleteItemLot(
  prisma: any,
  input: { scope: VoucherScope; vchNo: number | string; deleteUser?: string },
): Promise<{ reversed: true }> {
  return deleteLoose(prisma, input, 'item-lot');
}
