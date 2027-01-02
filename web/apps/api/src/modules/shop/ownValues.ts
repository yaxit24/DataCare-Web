import { ownValueProblem, type OwnFieldPlace, type OwnValues } from '@datacare/core';
import type { Tx } from '../shared/txBudget.js';
import {
  ShopConfigError,
  shopConfigKeysEverTx,
  shopConfigTx,
  type ShopConfigScope,
} from './shopConfig.js';

/**
 * S9a: the values of a shop's own fields, in the column `custom`. They travel beside what a document has itself: as `own` on
 * the head and on each line, in what a screen gets and in what it sends. The writers know nothing of them. An edit takes the
 * rows of a voucher away and writes them anew, so it notes the values first (`storedOwnValuesTx`) and puts them back at its
 * end (`writeOwnValuesTx`). A shop without own fields gets and stores exactly what it did without this module.
 */
interface Layout {
  /** Without a head table the values of the voucher stand in its first row, each name behind `voucher:`. */
  head?: string;
  lines: string;
  /** What a row of `lines` is: a line of the voucher, or the tag itself. */
  place?: 'line' | 'tag';
  /** The list of the result that shows the rows; `lines` when not said. */
  list?: string;
  /** The second list of a voucher that has two: the goods given beside the goods taken. */
  also?: { lines: string; list: string };
}
export const OWN_VALUE_DOCUMENTS = {
  sale: { head: 'SL_DATA', lines: 'SL_DETL' },
  salesReturn: {
    head: 'SL_DATA',
    lines: 'SL_DETL_RTN',
    also: { lines: 'SL_DETL', list: 'issuedLines' },
  },
  /** Wh Sales, Rate Cut, Wh Quotation and every other form that is saved by writeRateCut. */
  wholesale: {
    head: 'RATE_CUT_DATA',
    lines: 'RATE_CUT_ISU',
    also: { lines: 'RATE_CUT_REC', list: 'receivedLines' },
  },
  wholesaleReturn: { head: 'RATE_CUT_DATA', lines: 'RATE_CUT_REC' },
  salesOrder: { head: 'SL_ORD_DATA', lines: 'SL_ORD_DETL' },
  purchase: { head: 'PR_DATA', lines: 'PR_DETL' },
  purchaseTags: { lines: 'BAR_DETL', place: 'tag', list: 'tags' },
  approval: { head: 'APR_DATA', lines: 'APR_DETL' },
  tagOpening: { head: 'BAR_DATA', lines: 'BAR_DETL', place: 'tag' },
  tagCancel: { head: 'BAR_CAN_DATA', lines: 'BAR_CAN_DETL' },
  cash: { lines: 'CASH_DATA' },
  contra: { lines: 'CONTRA_DATA' },
} as const satisfies Record<string, Layout>;
export type OwnValueDocument = keyof typeof OWN_VALUE_DOCUMENTS;
const layoutOf = (document: OwnValueDocument): Layout => OWN_VALUE_DOCUMENTS[document];

export interface VoucherRef extends ShopConfigScope {
  lcCode?: string;
  coYear?: string;
  coBook?: string;
}
/** `own` in the schema of a request that names all its properties. */
export const OWN_VALUES_SCHEMA = {
  type: 'object',
  additionalProperties: { type: ['string', 'number', 'null'] },
} as const;
/** What may carry own values. Without `own` the caller does not know them: what is stored stays. */
export interface WithOwn {
  own?: unknown;
}
/** The column of a row that was read, as what a screen gets: nothing when the row has no values. */
export const ownOfRow = (row: Record<string, unknown> | undefined): { own?: OwnValues } =>
  partOf(row?.custom, false);
/** The values of the voucher in the first row of a table without heads. */
export const ownOfFirstRow = (row: Record<string, unknown> | undefined): { own?: OwnValues } =>
  partOf(row?.custom, true);

const VOUCHER = 'voucher:';
const empty = (values: OwnValues) => Object.keys(values).length === 0;
function partOf(custom: unknown, ofVoucher: boolean): { own?: OwnValues } {
  const own = Object.fromEntries(
    Object.entries((custom ?? {}) as OwnValues)
      .filter(([name]) => name.startsWith(VOUCHER) === ofVoucher)
      .map(([name, value]) => [ofVoucher ? name.slice(VOUCHER.length) : name, value]),
  );
  return empty(own) ? {} : { own };
}

interface Stored {
  srNo: number | null;
  /** What the line is about. A line that is kept without a word about its values must still be the same line. */
  what: string;
  custom: OwnValues;
}
export interface StoredOwnValues {
  head: OwnValues;
  /** Every line when one of them has values, and otherwise none. */
  lines: Stored[];
  /** The same of the second list. */
  also?: Stored[];
}

const KEY = `tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`;
const keyOf = (scope: VoucherRef, voucherNo: string) => [
  scope.tenantId,
  scope.coCode,
  scope.lcCode,
  scope.coYear,
  scope.coBook,
  voucherNo,
];

async function linesTx(
  tx: Tx,
  table: string,
  scope: VoucherRef,
  voucherNo: string,
): Promise<Stored[]> {
  return tx.$queryRawUnsafe<Stored[]>(
    `SELECT t."SR_NO"::int AS "srNo","custom",
            concat_ws('|',to_jsonb(t)->>'IT_CODE',to_jsonb(t)->>'TAG_NO',to_jsonb(t)->>'AC_CODE') AS what
       FROM "${table}" t WHERE ${KEY} ORDER BY t."SR_NO" NULLS FIRST,(to_jsonb(t)->>'row_id')::bigint`,
    ...keyOf(scope, voucherNo),
  );
}

export async function storedOwnValuesTx(
  tx: Tx,
  document: OwnValueDocument,
  scope: VoucherRef,
  voucherNo: string,
): Promise<StoredOwnValues> {
  const tables = layoutOf(document);
  const rows = await linesTx(tx, tables.lines, scope, voucherNo);
  const some = rows.some(hasValues);
  if (!tables.head)
    return {
      head: rows.map((row) => ownOfFirstRow({ ...row }).own).find(Boolean) ?? {},
      lines: some ? rows.map((row) => ({ ...row, custom: ownOfRow({ ...row }).own ?? {} })) : [],
    };
  const [head] = await tx.$queryRawUnsafe<Array<{ custom: OwnValues }>>(
    `SELECT "custom" FROM "${tables.head}" WHERE ${KEY} AND "custom"<>'{}'::jsonb LIMIT 1`,
    ...keyOf(scope, voucherNo),
  );
  const also = tables.also ? await linesTx(tx, tables.also.lines, scope, voucherNo) : [];
  return {
    head: head?.custom ?? {},
    lines: some ? rows : [],
    ...(also.some(hasValues) && { also }),
  };
}
const hasValues = (row: Stored) => !empty(row.custom);

/**
 * What a screen gets: the document with `own` where there are values, and otherwise as it is. A line that does not name its
 * row (`srNo`) is the row at its place.
 */
export async function withOwnValuesTx<T extends object>(
  tx: Tx,
  document: OwnValueDocument,
  scope: VoucherRef,
  voucherNo: string,
  result: T,
): Promise<T> {
  const stored = await storedOwnValuesTx(tx, document, scope, voucherNo);
  const { list = 'lines', also } = layoutOf(document);
  const shown = (name: string, rows: readonly Stored[]) => {
    const lines = (result as Record<string, unknown>)[name] as Array<{ srNo?: number }> | undefined;
    if (!lines || !rows.length) return {};
    return {
      [name]: lines.map((line, i) => {
        const row =
          line.srNo === undefined
            ? rows[i]
            : rows.find((candidate) => candidate.srNo === line.srNo);
        return row && !empty(row.custom) ? { ...line, own: row.custom } : line;
      }),
    };
  };
  return {
    ...result,
    ...(empty(stored.head) ? {} : { own: stored.head }),
    ...shown(list, stored.lines),
    ...(also && shown(also.list, stored.also ?? [])),
  };
}

/**
 * The values to store: what was given, checked against the shop's fields, or what is stored when nothing was given. What is
 * stored stays valid. A value of a field the shop took away in the meantime comes along from an older document (an order, an
 * issue, a party that is copied); it is left out there, so that the new document can be saved.
 */
async function checkOwnValues(
  fields: ReturnType<typeof ownFields>,
  place: OwnFieldPlace,
  given: unknown,
  stored: OwnValues,
): Promise<OwnValues> {
  if (given === undefined) return stored;
  if (typeof given !== 'object' || given === null || Array.isArray(given))
    throw new ShopConfigError('The own fields are not valid.');
  const result: OwnValues = {};
  const known = await fields.now();
  // A field that the shop took away keeps its values on what was saved before.
  for (const [name, value] of Object.entries(stored))
    if (!known.has(`${place}/${name}`)) result[name] = value;
  for (const [name, value] of Object.entries(given)) {
    if (Object.hasOwn(stored, name) && stored[name] === value) {
      result[name] = value as string | number;
      continue;
    }
    const field = known.get(`${place}/${name}`)?.value;
    if (!field) {
      if ((await fields.before()).has(`${place}/${name}`)) continue;
      throw new ShopConfigError(`This shop has no own field ${name.slice(0, 30)}.`);
    }
    const problem = ownValueProblem(field, value);
    if (problem) throw new ShopConfigError(problem);
    if (value !== '' && value !== null) result[name] = value as string | number;
  }
  return result;
}

/** The lines of a request by the SR_NO each was written under, for a writer that leaves rows out or numbers them its own way. */
export function ownLinesAt(rows: Iterable<readonly [srNo: number, line: WithOwn]>): WithOwn[] {
  const lines: WithOwn[] = [];
  for (const [srNo, line] of rows) lines[srNo - 1] = line;
  return Array.from(lines, (line) => line ?? {});
}

/**
 * At the end of a save: writes the values to the rows that were just written. `lines` in the order of their SR_NO, from 1. A
 * line may name the row it was opened from (`srNo`). `also`: the lines of the second list of a voucher that has two.
 */
export async function writeOwnValuesTx(
  tx: Tx,
  document: OwnValueDocument,
  scope: VoucherRef,
  voucherNo: string,
  input: WithOwn,
  lines: readonly WithOwn[],
  stored: StoredOwnValues = { head: {}, lines: [] },
  also: readonly WithOwn[] = [],
): Promise<void> {
  const silent = (list: readonly WithOwn[], before: readonly Stored[] = []) =>
    !before.length && list.every((line) => line.own === undefined);
  const nothing = silent(lines, stored.lines) && silent(also, stored.also);
  if (input.own === undefined && empty(stored.head) && nothing) return;
  const tables = layoutOf(document);
  const fields = ownFields(tx, scope);

  const head = await checkOwnValues(fields, 'voucher', input.own, stored.head);
  if (tables.head && !(empty(head) && empty(stored.head)))
    await tx.$executeRawUnsafe(
      `UPDATE "${tables.head}" SET "custom"=$7::jsonb WHERE ${KEY}`,
      ...keyOf(scope, voucherNo),
      JSON.stringify(head),
    );
  const ofVoucher = tables.head
    ? {}
    : Object.fromEntries(Object.entries(head).map(([name, value]) => [VOUCHER + name, value]));
  const place = tables.place ?? 'line';
  if (!(tables.head && silent(lines, stored.lines)))
    await writeLinesTx(
      tx,
      tables.lines,
      place,
      scope,
      voucherNo,
      fields,
      lines,
      stored.lines,
      ofVoucher,
    );
  if (tables.also && !silent(also, stored.also))
    await writeLinesTx(tx, tables.also.lines, place, scope, voucherNo, fields, also, stored.also);
}

/** One list of lines. `ofVoucher`: what its first row keeps for a voucher without a head table. */
async function writeLinesTx(
  tx: Tx,
  table: string,
  place: 'line' | 'tag',
  scope: VoucherRef,
  voucherNo: string,
  fields: ReturnType<typeof ownFields>,
  lines: readonly WithOwn[],
  stored: readonly Stored[] = [],
  ofVoucher: OwnValues = {},
): Promise<void> {
  const told = lines.some((line) => line.own !== undefined);
  const rows = await linesTx(tx, table, scope, voucherNo);
  const openedFrom = (line: unknown) => (line as { srNo?: unknown } | undefined)?.srNo || undefined;
  // Where lines name the row they were opened from, one that names none is new.
  const named = lines.some(openedFrom);
  for (const [i, row] of rows.entries()) {
    const line = lines[(row.srNo ?? 0) - 1];
    const given = line?.own;
    // A caller that tells the values of some line knows them all: a line without a word then has none.
    const values =
      given === undefined
        ? told
          ? {}
          : named && !openedFrom(line)
            ? {}
            : (sameLine(row, openedFrom(line), stored, rows)?.custom ?? {})
        : await checkOwnValues(fields, place, given, storedSomewhere(given, stored));
    const custom = i === 0 ? { ...values, ...ofVoucher } : values;
    if (!sameValues(custom, row.custom))
      await tx.$executeRawUnsafe(
        `UPDATE "${table}" SET "custom"=$8::jsonb WHERE ${KEY} AND "SR_NO"=$7::int`,
        ...keyOf(scope, voucherNo),
        row.srNo,
        JSON.stringify(custom),
      );
  }
}

const sameValues = (a: OwnValues, b: OwnValues) =>
  Object.keys(a).length === Object.keys(b).length &&
  Object.entries(a).every(([name, value]) => Object.hasOwn(b, name) && b[name] === value);

/** The stored line a written row was before: the one it was opened from, the one in its place, or the only one about its goods. */
function sameLine(
  row: Stored,
  openedFrom: unknown,
  before: readonly Stored[],
  after: readonly Stored[],
): Stored | undefined {
  const same = before.filter((line) => line.what === row.what);
  return (
    same.find((line) => line.srNo === Number(openedFrom ?? row.srNo)) ??
    (same.length === 1 && after.filter((line) => line.what === row.what).length === 1
      ? same[0]
      : undefined)
  );
}

/** Lines move in an edit, so what a line had of a field that is gone is looked for on every line of the voucher. */
const storedSomewhere = (given: unknown, lines: readonly Stored[]): OwnValues =>
  Object.fromEntries(
    Object.entries((given ?? {}) as OwnValues).filter(([name, value]) =>
      lines.some((line) => Object.hasOwn(line.custom, name) && line.custom[name] === value),
    ),
  );

/** The shop's own fields, read once and only when a value has to be checked; `before`: every one it ever had. */
function ownFields(tx: Tx, scope: ShopConfigScope) {
  let now: ReturnType<typeof shopConfigTx<'own-field'>> | undefined;
  let before: Promise<Set<string>> | undefined;
  return {
    now: () => (now ??= shopConfigTx(tx, scope, 'own-field')),
    before: () => (before ??= shopConfigKeysEverTx(tx, scope, 'own-field')),
  };
}

/**
 * The values of a party or an item, after its save wrote the row: what was given, or what the row had that was opened (`before`,
 * also of the code it is a copy of).
 */
export async function writeMasterOwnValuesTx(
  tx: Tx,
  place: 'party' | 'item',
  scope: VoucherRef,
  code: string,
  given: unknown,
  before: Record<string, unknown> | null | undefined,
): Promise<void> {
  const stored = (before?.custom ?? {}) as OwnValues;
  if (given === undefined && empty(stored)) return;
  const values = await checkOwnValues(ownFields(tx, scope), place, given, stored);
  const party = place === 'party';
  await tx.$executeRawUnsafe(
    `UPDATE "${party ? 'AC_MAST' : 'ITEM_MAST'}" SET "custom"=$4::jsonb
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "${party ? 'AC_CODE' : 'IT_CODE'}"=$3 ${party ? 'AND "LC_CODE"=$5' : ''}`,
    scope.tenantId,
    scope.coCode,
    code,
    JSON.stringify(values),
    ...(party ? [scope.lcCode] : []),
  );
}

/**
 * A tag that a voucher takes into stock again gets a row of its own there, with what the shop had written on the tag: from its
 * latest row in another voucher.
 */
export async function carryTagOwnValuesTx(
  tx: Tx,
  scope: VoucherRef,
  voucherNo: string,
): Promise<void> {
  await tx.$executeRawUnsafe(
    `UPDATE "BAR_DETL" t SET "custom"=s."custom"
       FROM (SELECT DISTINCT ON (b."TAG_NO") b."TAG_NO",b."custom" FROM "BAR_DETL" b
              WHERE b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."LC_CODE"=$3
                AND NOT (b."CO_YEAR"=$4 AND b."CO_BOOK"=$5 AND b."VCH_NO"=$6)
                AND b."TAG_NO" IN (SELECT "TAG_NO" FROM "BAR_DETL" WHERE ${KEY} AND btrim(coalesce("TAG_NO",'')) NOT IN ('','N'))
              ORDER BY b."TAG_NO",b."VCH_TIME" DESC NULLS LAST,b.row_id DESC) s
      WHERE t.tenant_id=$1 AND t."CO_CODE"=$2 AND t."LC_CODE"=$3 AND t."CO_YEAR"=$4 AND t."CO_BOOK"=$5 AND t."VCH_NO"=$6
        AND t."TAG_NO"=s."TAG_NO" AND s."custom"<>'{}'::jsonb AND t."custom"='{}'::jsonb`,
    ...keyOf(scope, voucherNo),
  );
}
