import { CARRIED_OPENING_BOOK_NAME } from '../shared/carriedOpening.js';
import {
  compareTable,
  differs,
  normalisedTx,
  sha,
  type AccountCheck,
  type VoucherCheck,
} from '../utilities/accountRefreshCompare.js';
import { diff, type RepairTableDiff } from '../utilities/dataRepair.js';
import {
  OPENING_BOOK,
  OPENING_VCH_NO,
  openingLegDateTx,
  openingLegs,
  type CrDr,
  type PartyOpeningHeads,
} from './partyOpening.js';

type Row = Record<string, unknown>;
const text = (v: unknown): string => String(v ?? '').trim();
const num = (v: unknown): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};

/** BOOK_NAME of AcOp_Ledr's legs (Ac_Ledr.cs:13) and of the web writer's (partyOpening.ts). */
export const PARTY_OPENING_LEG_BOOK = 'TR_AC_OPBL';

export interface PartyOpeningScope {
  tenantId: string;
  coCode: string;
  lcCode: string;
  coYear: string;
}

/**
 * A head AcOp_Ledr posts: the amount (or fine) with sign 'C' or 'D' and a value <> 0 (Ac_Ledr.cs:13-23: `OP_SIGN = 'C'
 * AND OP_AMT <> 0`, `OP_SIGN = 'D' AND ...`). Any other sign posts nothing, so the head is left out.
 */
function postedHead(value: unknown, sign: unknown): { value: number; sign: CrDr } {
  const s = text(sign).toUpperCase();
  return s === 'C' || s === 'D' ? { value: num(value), sign: s } : { value: 0, sign: 'C' };
}

/** AcOp_Ledr's legs for one stored OP_DATA row, built with the writer's own `openingLegs`. */
export function acOpLedrLegs(op: Row, legDate: Date, bookName: string): Row[] {
  const amount = postedHead(op.OP_AMT, op.OP_SIGN);
  const gold = postedHead(op.FINE_BAL, op.FINE_SIGN);
  const silver = postedHead(op.SL_FINE_BAL, op.SL_FINE_SIGN);
  const heads: PartyOpeningHeads = {
    amount: amount.value,
    sign: amount.sign,
    gold: gold.value,
    goldSign: gold.sign,
    silver: silver.value,
    silverSign: silver.sign,
  };
  return openingLegs(
    { tenantId: '', coCode: text(op.CO_CODE), lcCode: text(op.LC_CODE), coYear: text(op.CO_YEAR) },
    text(op.AC_CODE),
    heads,
    legDate,
    (op.MAIN_USER ?? null) as string,
    text(op.DATA_TYPE),
  ).map((leg) => ({ ...leg, BOOK_NAME: bookName }));
}

/**
 * Data Refresh > Account, Party Opening family (G45). AcRefresh re-posts every party's opening legs with AcOp_Ledr
 * (MS_UPDATE.cs:2452, Ac_Ledr.cs:9-26) from OP_DATA: legs 01/02 (OP_AMT, OP_SIGN C/D), 03/04 (FINE_BAL, gold) and
 * 05/06 (SL_FINE_BAL, silver), keyed CO+LC+YEAR+BOOK+VCH_NO+AC_CODE+DATA_TYPE+type, dated the day before the year opens.
 * Every opening is book '000' voucher '00000' (TR_AC_OPBL.cs:2694-2722), so the Account framework's book-and-number
 * match cannot tell two parties apart; this check takes one unit per OP_DATA party and data type instead, compares its
 * '000' AC_DATA legs with what AcOp_Ledr posts, and writes nothing. Preview only (D11): no apply path is built.
 *
 * A party carried by Balance TrFr keeps its legs under BOOK_NAME 'BAL TRFR' (the web's carried-opening marker,
 * carriedOpening.ts; AcOp_Ledr itself writes 'TR_AC_OPBL'): an OP_DATA row with DATA_TRFR 'Y' whose stored legs all
 * carry that name is checked against it. What the stored rows cannot settle is unverified: two OP_DATA rows for one
 * party and type (AcOp_Ledr would post duplicate keys), a row outside book '000' / voucher '00000' or without a data
 * type, a carried row with no legs left (which writer to expect is not recorded), and a year without an opening date.
 * '000' legs named 'TR_AC_OPBL' with no OP_DATA row are listed as orphans, never deleted.
 */
export async function checkPartyOpeningsTx(
  tx: any,
  scope: PartyOpeningScope,
): Promise<AccountCheck> {
  const ops: Row[] = await tx.$queryRawUnsafe(
    `SELECT o.*, row_to_json(o)::text AS "_raw" FROM "OP_DATA" o
      WHERE o.tenant_id=$1 AND o."CO_CODE"=$2 AND o."LC_CODE"=$3 AND o."CO_YEAR"=$4
      ORDER BY o."AC_CODE", o."DATA_TYPE", o.row_id`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    scope.coYear,
  );
  const legs: Row[] = (
    await tx.$queryRawUnsafe(
      `SELECT to_jsonb(d) AS r FROM "AC_DATA" d
        WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."LC_CODE"=$3 AND d."CO_YEAR"=$4 AND d."CO_BOOK"=$5
        ORDER BY to_jsonb(d)::text`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      OPENING_BOOK,
    )
  ).map((row: { r: Row }) => row.r);
  let legDate: Date | null = null;
  let legDateProblem = '';
  try {
    legDate = await openingLegDateTx(tx, scope);
  } catch (error) {
    legDateProblem = error instanceof Error ? error.message : String(error);
  }
  const unitOf = (ac: unknown, dataType: unknown) => `${text(ac)}/${text(dataType) || 'A'}`;
  const groups = new Map<string, Row[]>();
  for (const op of ops) {
    const unit = unitOf(op.AC_CODE, op.DATA_TYPE);
    groups.set(unit, [...(groups.get(unit) ?? []), op]);
  }
  const storedOf = (unit: string) =>
    legs.filter((leg) => unitOf(leg.AC_CODE, leg.DATA_TYPE) === unit);
  const checks: VoucherCheck[] = [];
  const counts = new Map<string, RepairTableDiff>();
  for (const [unit, rows] of groups) {
    const stored = storedOf(unit);
    const storedHash = sha(stored);
    const version = sha(rows.map((r) => r._raw));
    const base = { coBook: OPENING_BOOK, vchNo: unit, vchDate: null, storedHash, version };
    const unverified = (reason: string): VoucherCheck => ({
      ...base,
      status: 'unverified',
      reason: `party ${unit}: ${reason}`,
      tables: [],
      expectedHash: sha(reason),
    });
    const op = rows[0]!;
    if (rows.length !== 1) {
      checks.push(unverified(`${rows.length} OP_DATA rows; AcOp_Ledr would post their legs twice`));
      continue;
    }
    if (text(op.CO_BOOK) !== OPENING_BOOK || text(op.VCH_NO) !== OPENING_VCH_NO) {
      checks.push(unverified(`OP_DATA outside book ${OPENING_BOOK} voucher ${OPENING_VCH_NO}`));
      continue;
    }
    if (!text(op.DATA_TYPE)) {
      checks.push(unverified('OP_DATA has no DATA_TYPE, which AcOp_Ledr keys its legs by'));
      continue;
    }
    if (!legDate) {
      checks.push(unverified(legDateProblem));
      continue;
    }
    const carried = text(op.DATA_TRFR).toUpperCase() === 'Y';
    const allCarried =
      stored.length > 0 && stored.every((r) => text(r.BOOK_NAME) === CARRIED_OPENING_BOOK_NAME);
    if (carried && !stored.length) {
      checks.push(
        unverified(
          "a carried opening (DATA_TRFR Y) with no legs: Balance TrFr ('BAL TRFR') or Party Opening ('TR_AC_OPBL') is not recorded",
        ),
      );
      continue;
    }
    const bookName = carried && allCarried ? CARRIED_OPENING_BOOK_NAME : PARTY_OPENING_LEG_BOOK;
    const expected = await normalisedTx(tx, 'AC_DATA', acOpLedrLegs(op, legDate, bookName));
    const table = compareTable('AC_DATA', 'LEDR_KEY', stored, expected);
    const tables = differs(table) ? [table] : [];
    const status = !tables.length ? 'match' : stored.length ? 'differs' : 'missing';
    for (const t of tables) {
      const d = counts.get(t.table) ?? diff(t.table, {});
      d.insert += t.onlyExpected.length;
      d.delete += t.onlyStored.length;
      d.update += new Set(t.changed.map((x) => x.key)).size;
      counts.set(t.table, d);
    }
    checks.push({ ...base, status, tables, expectedHash: sha(expected) });
  }
  // AcOp_Ledr's legs with no OP_DATA row behind them: reported, never deleted. Other '000' legs (the Year-End Close's
  // carried legs of non-party accounts, BOOK_NAME 'BAL TRFR') belong to no OP_DATA row and are not this family's.
  const orphanUnits = new Map<string, Row[]>();
  for (const leg of legs) {
    if (text(leg.BOOK_NAME) !== PARTY_OPENING_LEG_BOOK) continue;
    const unit = unitOf(leg.AC_CODE, leg.DATA_TYPE);
    if (groups.has(unit)) continue;
    orphanUnits.set(unit, [...(orphanUnits.get(unit) ?? []), leg]);
  }
  for (const [unit, rows] of orphanUnits)
    checks.push({
      coBook: OPENING_BOOK,
      vchNo: unit,
      vchDate: null,
      status: 'orphan',
      reason: 'opening legs without an OP_DATA row; reported, never deleted',
      tables: [],
      orphanRows: { AC_DATA: rows.length },
      storedHash: sha(rows),
      expectedHash: '',
      version: '',
    });
  const summary = {
    match: 0,
    differs: 0,
    missing: 0,
    orphan: 0,
    locked: 0,
    unverified: 0,
    total: checks.length,
  };
  for (const c of checks) summary[c.status]++;
  return {
    family: 'party-opening',
    summary,
    vouchers: checks,
    diffs: [...counts.values()],
    fingerprint: sha(
      checks.map((c) => [c.vchNo, c.status, c.storedHash, c.expectedHash, c.version]),
    ),
  };
}
