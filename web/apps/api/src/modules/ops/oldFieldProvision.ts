import type { Tx } from '@datacare/db';
import { queryBound } from '../security/sql.js';
import { applySqlTx, OLD_FIELD_DATA, planOf } from '../utilities/oldFieldScan.js';

/**
 * Old Field on a new company (WP-D6, G48).
 *
 * The desktop's Old Field button (`btnFildUpdate2_Click`, `MS_UPDATE.cs:9412-32332`) corrects the books, groups and
 * accounts a company starts with: the books' tables and menu names, the reset and transfer flags, the item groups'
 * rate display, the balance groups' item types and averages, and the accounts' visit
 * and defaulter values. A web company is not upgraded from an older version, so the web runs those statements once,
 * in the desktop's order, on the rows its own provisioning has just created: a new company then holds what a desktop
 * company holds after Old Field. Rows that existed before the pass (an operator's books or accounts, or a company
 * provisioned again) are never touched: only rows above the row_id marks taken before the pass are.
 *
 * `OLD_FIELD_PROVISIONED` lists the `MS_UPDATE.cs` lines. Each is a data statement whose verdict is "implemented by
 * provisioning" in `orchestration/work/WP-D3/old-field-statements.jsonl` (and :27677, which Field Update also
 * applies); `dataRefreshOldField.test.ts` keeps the two lists equal and `oldFieldFresh.db.test.ts` proves a new company
 * then gives every one of them nothing to change.
 */
export const OLD_FIELD_PROVISIONED: readonly number[] = [
  16370, 16374, 16378, 16382, 16386, 16390, 16394, 16398, 16402, 16406, 16410, 16414, 16418, 16422,
  16426, 16430, 16434, 16438, 16442, 16446, 16450, 16454, 16458, 16462, 16466, 16470, 16474, 16478,
  16482, 16486, 16490, 16494, 16498, 16502, 16506, 16525, 16529, 16533, 16537, 16541, 16545, 16549,
  16553, 16557, 16561, 16565, 16569, 16573, 16577, 16581, 16585, 16589, 16593, 16597, 16601, 16605,
  16609, 16613, 16617, 16629, 16637, 16641, 16645, 16653, 16657, 16661, 16665, 16669, 16673, 16677,
  16681, 16685, 16689, 16693, 16697, 16701, 16705, 16709, 16713, 16717, 16721, 16749, 16753, 16757,
  16761, 16765, 16769, 16773, 16777, 16781, 16785, 16789, 16793, 16797, 16801, 16805, 16809, 16813,
  16817, 16821, 16825, 16829, 16833, 16837, 16841, 16845, 16849, 16853, 16865, 16869, 16873, 16877,
  16881, 16885, 16889, 16893, 16897, 16901, 16905, 16909, 16913, 16917, 16921, 16925, 16929, 16933,
  16937, 16941, 16945, 16949, 16953, 16957, 16961, 16965, 16969, 16973, 16977, 17016, 18163, 18167,
  18780, 18784, 21983, 21987, 21991, 22030, 23247, 23251, 23255, 23259, 23263, 23282, 23419, 23423,
  23427, 23745, 24161, 24165, 24199, 24203, 24507, 24511, 24515, 24519, 24797, 25049, 26347, 26974,
  26978, 27677, 28941, 30205, 30209, 30213, 30217,
];

const STATEMENTS = OLD_FIELD_PROVISIONED.map((line) => {
  const statement = OLD_FIELD_DATA.find((s) => s.line === line);
  if (!statement) throw new Error(`MS_UPDATE.cs:${line} is not an Old Field data statement`);
  return statement;
});

/** The tables those statements change. */
export const OLD_FIELD_PROVISIONED_TABLES: readonly string[] = [
  ...new Set(STATEMENTS.map((s) => planOf(s).table)),
].sort();

/** The highest row_id of each table before a provisioning pass: rows above it are the pass's own. */
export async function oldFieldMarksTx(tx: Tx): Promise<Record<string, number>> {
  const marks: Record<string, number> = {};
  for (const table of OLD_FIELD_PROVISIONED_TABLES) {
    const [row] = await queryBound<{ n: string | number | null }>(
      tx,
      `SELECT coalesce(max(row_id),0)::bigint AS n FROM "${table}"`,
    );
    marks[table] = Number(row?.n ?? 0);
  }
  return marks;
}

/** Runs the statements, in the desktop's order, on the company's rows created since `marks`; the rows changed. */
export async function applyOldFieldProvisionTx(
  tx: Tx,
  tenantId: string,
  coCode: string,
  marks: Record<string, number>,
): Promise<number> {
  let changed = 0;
  for (const statement of STATEMENTS) {
    const plan = planOf(statement);
    const sinceRowId = marks[plan.table];
    if (sinceRowId == null) throw new Error(`no row mark for ${plan.table}`);
    changed += await applySqlTx(tx, plan, { tenantId, coCode, sinceRowId });
  }
  return changed;
}
