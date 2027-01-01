import { ownValueProblem, type OwnFieldPlace, type OwnValues } from '@datacare/core';
import type { Tx } from '../shared/txBudget.js';
import { ShopConfigError, shopConfigTx, type ShopConfigScope } from './shopConfig.js';

/**
 * S9a: the values of a shop's own fields, in the column `custom`. They travel beside what a document has itself: as `own` on
 * the head and on each line, in what a screen gets and in what it sends. The writers know nothing of them. An edit takes the
 * rows of a voucher away and writes them anew, so it notes the values first (`storedOwnValuesTx`) and puts them back at its
 * end (`writeOwnValuesTx`). A shop without own fields gets and stores exactly what it did without this module.
 */
export const OWN_VALUE_DOCUMENTS = {
  sale: { head: 'SL_DATA', lines: 'SL_DETL' },
} as const;
export type OwnValueDocument = keyof typeof OWN_VALUE_DOCUMENTS;

export interface VoucherRef extends ShopConfigScope {
  lcCode?: string;
  coYear?: string;
  coBook?: string;
}
/** What may carry own values. Without `own` the caller does not know them: what is stored stays. */
export interface WithOwn {
  own?: unknown;
}

interface Stored {
  srNo: number | null;
  /** What the line is about. A line that is kept without a word about its values must still be the same line. */
  what: string;
  custom: OwnValues;
}
export interface StoredOwnValues {
  head: OwnValues;
  lines: Stored[];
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
  all: boolean,
): Promise<Stored[]> {
  return tx.$queryRawUnsafe<Stored[]>(
    `SELECT t."SR_NO"::int AS "srNo","custom",
            concat_ws('|',to_jsonb(t)->>'IT_CODE',to_jsonb(t)->>'TAG_NO',to_jsonb(t)->>'AC_CODE') AS what
       FROM "${table}" t WHERE ${KEY}${all ? '' : ` AND "custom"<>'{}'::jsonb`} ORDER BY t."SR_NO"`,
    ...keyOf(scope, voucherNo),
  );
}

export async function storedOwnValuesTx(
  tx: Tx,
  document: OwnValueDocument,
  scope: VoucherRef,
  voucherNo: string,
): Promise<StoredOwnValues> {
  const tables = OWN_VALUE_DOCUMENTS[document];
  const [head] = await tx.$queryRawUnsafe<Array<{ custom: OwnValues }>>(
    `SELECT "custom" FROM "${tables.head}" WHERE ${KEY} AND "custom"<>'{}'::jsonb LIMIT 1`,
    ...keyOf(scope, voucherNo),
  );
  return {
    head: head?.custom ?? {},
    lines: await linesTx(tx, tables.lines, scope, voucherNo, false),
  };
}

const empty = (values: OwnValues) => Object.keys(values).length === 0;

/** What a screen gets: the document with `own` where there are values, and otherwise as it is. */
export async function withOwnValuesTx<T extends object>(
  tx: Tx,
  document: OwnValueDocument,
  scope: VoucherRef,
  voucherNo: string,
  result: T,
): Promise<T> {
  const stored = await storedOwnValuesTx(tx, document, scope, voucherNo);
  if (empty(stored.head) && !stored.lines.length) return result;
  const lines = (result as { lines?: Array<{ srNo?: number }> }).lines;
  const own = new Map(stored.lines.map((line) => [line.srNo, line.custom]));
  return {
    ...result,
    ...(empty(stored.head) ? {} : { own: stored.head }),
    ...(lines && {
      lines: lines.map((line, i) => {
        const values = own.get(line.srNo ?? i + 1);
        return values ? { ...line, own: values } : line;
      }),
    }),
  };
}

/** The values to store: what was given, checked against the shop's fields, or what is stored when nothing was given. */
export async function checkOwnValues(
  fields: () => Promise<Map<string, { value: Parameters<typeof ownValueProblem>[0] }>>,
  place: OwnFieldPlace,
  given: unknown,
  stored: OwnValues,
): Promise<OwnValues> {
  if (given === undefined) return stored;
  if (typeof given !== 'object' || given === null || Array.isArray(given))
    throw new ShopConfigError('The own fields are not valid.');
  const result: OwnValues = {};
  const known = await fields();
  // A field that the shop took away keeps its values on what was saved before.
  for (const [name, value] of Object.entries(stored))
    if (!known.has(`${place}/${name}`)) result[name] = value;
  for (const [name, value] of Object.entries(given)) {
    const field = known.get(`${place}/${name}`)?.value;
    if (!field) {
      if (Object.hasOwn(stored, name) && stored[name] === value) continue;
      throw new ShopConfigError(`This shop has no own field ${name.slice(0, 30)}.`);
    }
    const problem = ownValueProblem(field, value);
    if (problem) throw new ShopConfigError(problem);
    if (value !== '' && value !== null) result[name] = value as string | number;
  }
  return result;
}

/** At the end of a save: writes the values to the rows that were just written. `lines` in the order of their SR_NO, from 1. */
export async function writeOwnValuesTx(
  tx: Tx,
  document: OwnValueDocument,
  scope: VoucherRef,
  voucherNo: string,
  input: WithOwn,
  lines: readonly WithOwn[],
  stored: StoredOwnValues = { head: {}, lines: [] },
): Promise<void> {
  const told = lines.some((line) => line.own !== undefined);
  if (input.own === undefined && !told && empty(stored.head) && !stored.lines.length) return;
  const tables = OWN_VALUE_DOCUMENTS[document];
  let read: ReturnType<typeof shopConfigTx<'own-field'>> | undefined;
  const fields = () => (read ??= shopConfigTx(tx, scope, 'own-field'));

  const head = await checkOwnValues(fields, 'voucher', input.own, stored.head);
  if (!empty(head))
    await tx.$executeRawUnsafe(
      `UPDATE "${tables.head}" SET "custom"=$7::jsonb WHERE ${KEY}`,
      ...keyOf(scope, voucherNo),
      JSON.stringify(head),
    );
  const before = new Map(stored.lines.map((line) => [line.srNo, line]));
  for (const row of await linesTx(tx, tables.lines, scope, voucherNo, true)) {
    const was = before.get(row.srNo);
    const given = lines[(row.srNo ?? 0) - 1]?.own;
    // A caller that tells the values of some line knows them all: a line without a word then has none.
    const values =
      given === undefined
        ? !told && was?.what === row.what
          ? was.custom
          : {}
        : await checkOwnValues(fields, 'line', given, storedSomewhere(given, stored.lines));
    if (!empty(values))
      await tx.$executeRawUnsafe(
        `UPDATE "${tables.lines}" SET "custom"=$8::jsonb WHERE ${KEY} AND "SR_NO"=$7::int`,
        ...keyOf(scope, voucherNo),
        row.srNo,
        JSON.stringify(values),
      );
  }
}

/** Lines move in an edit, so what a line had of a field that is gone is looked for on every line of the voucher. */
const storedSomewhere = (given: unknown, lines: readonly Stored[]): OwnValues =>
  Object.fromEntries(
    Object.entries((given ?? {}) as OwnValues).filter(([name, value]) =>
      lines.some((line) => Object.hasOwn(line.custom, name) && line.custom[name] === value),
    ),
  );
