import {
  CARRIED_OPENING_BOOK_NAME,
  OPENING_CORRECTION_BOOK_NAME,
} from '../shared/carriedOpening.js';
import {
  compareTable,
  differs,
  IGNORED,
  normalisedTx,
  sha,
  type AccountCheck,
  type VoucherCheck,
} from '../utilities/accountRefreshCompare.js';
import { carryDriftTx } from '../ops/carriedYear.js';
import { diff, RepairError, type RepairTableDiff } from '../utilities/dataRepair.js';
import { assertPeriodOpen, insertRowTx, PeriodLockValidationError } from '../posting/posting.js';
import {
  correctionLegs,
  legsBalance,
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

/** The heads of one stored OP_DATA row as AcOp_Ledr reads them. */
function postedHeads(op: Row): PartyOpeningHeads {
  const amount = postedHead(op.OP_AMT, op.OP_SIGN);
  const gold = postedHead(op.FINE_BAL, op.FINE_SIGN);
  const silver = postedHead(op.SL_FINE_BAL, op.SL_FINE_SIGN);
  return {
    amount: amount.value,
    sign: amount.sign,
    gold: gold.value,
    goldSign: gold.sign,
    silver: silver.value,
    silverSign: silver.sign,
  };
}

/** AcOp_Ledr's legs for one stored OP_DATA row, built with the writer's own `openingLegs`. */
export function acOpLedrLegs(op: Row, legDate: Date, bookName: string): Row[] {
  return openingLegs(
    { tenantId: '', coCode: text(op.CO_CODE), lcCode: text(op.LC_CODE), coYear: text(op.CO_YEAR) },
    text(op.AC_CODE),
    postedHeads(op),
    legDate,
    (op.MAIN_USER ?? null) as string,
    text(op.DATA_TYPE),
  ).map((leg) => ({ ...leg, BOOK_NAME: bookName }));
}

/** One party's opening a repair writes: whose it is, the stored legs it replaces and the legs AcOp_Ledr posts. */
interface OpeningTarget {
  acCode: string;
  dataType: string;
  stored: Row[];
  legs: Row[];
}

/**
 * Data Refresh > Account, Party Opening family (G45). AcRefresh re-posts every party's opening legs with AcOp_Ledr
 * (MS_UPDATE.cs:2452, Ac_Ledr.cs:9-26) from OP_DATA: legs 01/02 (OP_AMT, OP_SIGN C/D), 03/04 (FINE_BAL, gold) and
 * 05/06 (SL_FINE_BAL, silver), keyed CO+LC+YEAR+BOOK+VCH_NO+AC_CODE+DATA_TYPE+type, dated the day before the year opens.
 * Every opening is book '000' voucher '00000' (TR_AC_OPBL.cs:2694-2722), so the Account framework's book-and-number
 * match cannot tell two parties apart; this check takes one unit per OP_DATA party and data type instead, compares its
 * '000' AC_DATA legs with what AcOp_Ledr posts, and writes nothing (applyPartyOpeningsTx is the repair).
 *
 * A party carried by Balance TrFr keeps its legs under BOOK_NAME 'BAL TRFR' (the web's carried-opening marker,
 * carriedOpening.ts; AcOp_Ledr itself writes 'TR_AC_OPBL'): an OP_DATA row with DATA_TRFR 'Y' whose stored legs all
 * carry that name is checked against it. When the shop changed such an opening (POP-043), the carried legs stand and the
 * 'OPBL CORR' legs are checked against OP_DATA less the carried legs. What the stored rows cannot settle is unverified: two OP_DATA rows for one
 * party and type (AcOp_Ledr would post duplicate keys), a row outside book '000' / voucher '00000' or without a data
 * type, a carried row with an amount and no legs left (which writer to expect is not recorded), and a year without an opening date.
 * '000' legs named 'TR_AC_OPBL' with no OP_DATA row are listed as orphans, never deleted.
 */
export async function checkPartyOpeningsTx(
  tx: any,
  scope: PartyOpeningScope,
  targets?: Map<string, OpeningTarget>,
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
    const carriedLegs = stored.filter((r) => text(r.BOOK_NAME) === CARRIED_OPENING_BOOK_NAME);
    const corrected = stored.some((r) => text(r.BOOK_NAME) === OPENING_CORRECTION_BOOK_NAME);
    const allCarried = stored.length > 0 && carriedLegs.length === stored.length;
    // DATA_TRFR is Y on every opening the desktop's party master writes (MS_ACCT.cs:7883), so an opening of nothing, for
    // which AcOp_Ledr posts nothing, is right without legs (B295).
    if (carried && !stored.length && acOpLedrLegs(op, legDate, PARTY_OPENING_LEG_BOOK).length) {
      checks.push(
        unverified(
          "a carried opening (DATA_TRFR Y) with no legs: Balance TrFr ('BAL TRFR') or Party Opening ('TR_AC_OPBL') is not recorded",
        ),
      );
      continue;
    }
    const bookName = carried && allCarried ? CARRIED_OPENING_BOOK_NAME : PARTY_OPENING_LEG_BOOK;
    const correction = carriedLegs.length
      ? correctionLegs(
          scope,
          text(op.AC_CODE),
          postedHeads(op),
          legsBalance(carriedLegs),
          legDate,
          (op.MAIN_USER ?? null) as string,
          text(op.DATA_TYPE),
        )
      : [];
    // Carried legs stand as Balance TrFr wrote them when the shop's correction is beside them, or none is needed.
    const opLegs =
      carriedLegs.length && (corrected || (allCarried && !correction.length))
        ? [...carriedLegs.map(({ row_id: _row, tenant_id: _tenant, ...leg }) => leg), ...correction]
        : acOpLedrLegs(op, legDate, bookName);
    const expected = await normalisedTx(tx, 'AC_DATA', opLegs);
    const table = compareTable('AC_DATA', 'LEDR_KEY', stored, expected);
    const tables = differs(table) ? [table] : [];
    if (tables.length && (await openingLockedTx(tx, scope, legDate))) {
      checks.push({ ...base, status: 'locked', tables, expectedHash: sha(expected) });
      continue;
    }
    const status = !tables.length ? 'match' : stored.length ? 'differs' : 'missing';
    if (tables.length)
      targets?.set(unit, {
        acCode: String(op.AC_CODE ?? ''),
        dataType: String(op.DATA_TYPE ?? ''),
        stored,
        legs: opLegs,
      });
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
  await markOutdatedCarryTx(tx, scope, checks);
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

/**
 * B326: a carried opening whose old year has changed since Balance TrFr ran. Its legs agree with OP_DATA, so it would
 * count as a match; it is reported instead, with both figures, and never repaired here: only Balance TrFr carries.
 */
async function markOutdatedCarryTx(
  tx: any,
  scope: PartyOpeningScope,
  checks: VoucherCheck[],
): Promise<void> {
  for (const d of await carryDriftTx(tx, scope)) {
    const unit = `${text(d.acCode)}/${d.dataType}`;
    const reason = `party ${unit}: the carried opening is out of date: ${d.fromYear} closes at ${d.closing}, carried ${d.carried}. Open ${d.fromYear} and run Balance TrFr > Ac Balence again`;
    const at = checks.findIndex((c) => c.vchNo === unit);
    const check: VoucherCheck = {
      coBook: OPENING_BOOK,
      vchNo: unit,
      vchDate: null,
      storedHash: checks[at]?.storedHash ?? '',
      version: checks[at]?.version ?? '',
      status: 'unverified',
      reason,
      tables: [],
      expectedHash: sha(reason),
    };
    if (at < 0) checks.push(check);
    else checks[at] = check;
  }
}

/** The opening's legs are dated the day before the year opens: a lock date on or after that day covers them. */
async function openingLockedTx(tx: any, scope: PartyOpeningScope, legDate: Date): Promise<boolean> {
  try {
    await assertPeriodOpen(tx, scope.tenantId, {
      ledger: { table: 'AC_DATA', lines: [{ CO_CODE: scope.coCode, VCH_DATE: legDate }] },
    });
    return false;
  } catch (error) {
    if (error instanceof PeriodLockValidationError) return true;
    throw error;
  }
}

/** Never copied from a replaced leg: the new row has its own. */
const ROW_IDENTITY = new Set(['row_id', 'tenant_id', 'created_at', 'updated_at']);

/**
 * Post again the openings the review found different (AcOp_Ledr, Ac_Ledr.cs:9-26): for each party its '000' legs of that
 * data type are replaced by the legs its OP_DATA row gives. OP_DATA and every other party's legs stay as they are; the
 * replaced legs go on the run record (`unit` names them, since every opening is book '000' voucher '00000').
 */
export async function applyPartyOpeningsTx(
  tx: any,
  scope: PartyOpeningScope,
  reviewed: AccountCheck,
): Promise<{ applied: RepairTableDiff[]; beforeRows: unknown[] }> {
  // The writer locks the party's AC_MAST row (savePartyOpening); the openings and their legs are locked with it, then
  // the check runs again: an opening saved after the review is refused, not overwritten.
  const parties = [
    ...new Set(
      reviewed.vouchers
        .filter((v) => v.status === 'differs' || v.status === 'missing')
        .map((v) => v.vchNo.slice(0, v.vchNo.lastIndexOf('/'))),
    ),
  ];
  await tx.$queryRawUnsafe(
    `SELECT 1 FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("AC_CODE") = ANY($3::text[])
      ORDER BY "AC_CODE" FOR UPDATE`,
    scope.tenantId,
    scope.coCode,
    parties,
  );
  for (const table of ['OP_DATA', 'AC_DATA'])
    await tx.$queryRawUnsafe(
      `SELECT 1 FROM "${table}" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
          AND "CO_BOOK"=$5 AND btrim("AC_CODE") = ANY($6::text[]) FOR UPDATE`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      OPENING_BOOK,
      parties,
    );
  const targets = new Map<string, OpeningTarget>();
  const again = await checkPartyOpeningsTx(tx, scope, targets);
  if (again.fingerprint !== reviewed.fingerprint)
    throw new RepairError(
      'stale-preview',
      'the data changed since the preview; review the operation again',
    );
  const beforeRows: unknown[] = [];
  for (const [unit, target] of targets) {
    await tx.$executeRawUnsafe(
      `DELETE FROM "AC_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5
          AND "AC_CODE"=$6 AND coalesce(nullif(btrim("DATA_TYPE"),''),'A')=$7`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      OPENING_BOOK,
      target.acCode,
      text(target.dataType),
    );
    for (const leg of target.legs) {
      const prior = target.stored.find((r) => text(r.LEDR_KEY) === text(leg.LEDR_KEY));
      const kept = Object.fromEntries(
        Object.entries(prior ?? {}).filter(([col]) => IGNORED.has(col) && !ROW_IDENTITY.has(col)),
      );
      await insertRowTx(tx, 'AC_DATA', scope.tenantId, { ...leg, ...kept });
    }
    beforeRows.push({
      coBook: OPENING_BOOK,
      vchNo: unit,
      unit: { acCode: target.acCode, dataType: text(target.dataType) },
      rows: { AC_DATA: target.stored },
    });
  }
  return { applied: reviewed.diffs, beforeRows };
}
