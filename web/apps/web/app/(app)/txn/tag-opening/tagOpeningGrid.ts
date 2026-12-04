import {
  round,
  roundHalfEven,
  tagStoneRow,
  tagStoneTotals,
  type TagStoneColumns,
  type TagStoneRow,
} from '@datacare/core';
import type { SubDetailRow } from '../../../../components/SubDetailGrid';

/**
 * The Tag Opening grid's own cell arithmetic (TR_TAG_OPBL CommPassTotal), kept beside the page so it can be read
 * against the desktop lines it copies.
 */

const v = (text: string | undefined): number => {
  const parsed = Number(text || 0);
  return Number.isFinite(parsed) ? parsed : 0;
};

/** Weights and fine show as the desktop formats them, "0.000" (U29). */
export const weight3 = (value: number): string => round(value, 3).toFixed(3);

/**
 * B33: NetWt = GrWt - LsWt as the cell is left (TR_TAG_OPBL.cs:6527, :6539-6546, :4939). A new gross always refigures
 * the net; a new Ls Wt does once there is a gross. Returns the net cell, or undefined when it stays as typed.
 */
export function netAfterEdit(
  field: string,
  next: { grossWt: string; lessWt: string },
): string | undefined {
  if (
    (field === 'grossWt' && v(next.grossWt) !== 0) ||
    (field === 'lessWt' && v(next.grossWt) !== 0)
  )
    return weight3(v(next.grossWt) - v(next.lessWt));
  return undefined;
}

/**
 * B33: the labour amount (col 33) once there is a labour rate (TR_TAG_OPBL.cs:6918-6962), by labour type (col 31):
 * P pieces x rate; N net x rate (net + ghat when LBR_WITH_GHT is not 'N'); K (net + ghat) x rate / 1000; any other
 * type gross x rate. .NET Math.Round(x, 0) rounds half to even. Returns undefined when the rate is zero (the cell is
 * left as it stands).
 */
export function labourAmount(
  line: {
    lbrType: string;
    lbrRate: string;
    pcs: string;
    grossWt: string;
    netWt: string;
    ghtWt: string;
  },
  lbrWithGht: boolean,
): string | undefined {
  const rate = v(line.lbrRate);
  if (rate === 0) return undefined;
  const type = (line.lbrType || '').trim().toUpperCase();
  const net = v(line.netWt);
  const ght = v(line.ghtWt);
  const amount =
    type === 'P'
      ? v(line.pcs) * rate
      : type === 'N'
        ? (lbrWithGht ? net + ght : net) * rate
        : type === 'K'
          ? (net + ght) * (rate / 1000)
          : v(line.grossWt) * rate;
  return roundHalfEven(amount, 0).toFixed(2);
}

/** The cells the labour amount depends on. */
export const LABOUR_INPUTS = new Set([
  'lbrType',
  'lbrRate',
  'pcs',
  'grossWt',
  'lessWt',
  'netWt',
  'ghtWt',
]);

type LabourCell =
  'lbrCode' | 'lbrCodeApplied' | 'lbrType' | 'lbrRate' | 'lbrAmt' | 'lbrPct' | 'westPct' | 'mrp';

/**
 * The cells a labour code found in LBR_MAST fills (TR_TAG_OPBL.cs:8993-9062, Enter on the LCode cell). A code that
 * differs from the one the row's cells were last filled from first clears LbrRate, LbrAmt, Lbr%, West% and Mrp (and
 * Ght%, which the web keeps no cell for). The desktop compares the typed code with the cell's own (:9023); the web box
 * holds the typed text, so the row remembers the code it filled from in `lbrCodeApplied`. Then the first two characters
 * of the code's category (LBR_CATG, MS_LBR_TYPE.cs:1158-1164) name the cell its value (LBR_VAL, "0.00") goes to:
 * 01 LbrRate, 02 Lbr%, 03 LbrAmt, 04 West%, 05 Ght%, 06 type K with LbrRate, 07 Mrp. The row is then worked out
 * (CommPassTotal, :9058), so LbrAmt follows a rate. Returns the cells that change.
 */
export function labourCodeCells(
  line: {
    lbrCodeApplied: string;
    lbrType: string;
    lbrRate: string;
    lbrAmt: string;
    lbrPct: string;
    westPct: string;
    mrp: string;
    pcs: string;
    grossWt: string;
    netWt: string;
    ghtWt: string;
  },
  pick: { code: string; category: string; value: number },
  lbrWithGht: boolean,
): Partial<Record<LabourCell, string>> {
  const value = round(pick.value, 2).toFixed(2);
  const next: Record<LabourCell, string> = {
    lbrCode: pick.code,
    lbrCodeApplied: pick.code,
    lbrType: line.lbrType,
    lbrRate: line.lbrRate,
    lbrAmt: line.lbrAmt,
    lbrPct: line.lbrPct,
    westPct: line.westPct,
    mrp: line.mrp,
  };
  if (line.lbrCodeApplied !== pick.code) {
    next.lbrRate = '';
    next.lbrAmt = '';
    next.lbrPct = '';
    next.westPct = '';
    next.mrp = '';
  }
  switch (pick.category.trim().slice(0, 2)) {
    case '01':
      next.lbrRate = value;
      break;
    case '02':
      next.lbrPct = value;
      break;
    case '03':
      next.lbrAmt = value;
      break;
    case '04':
      next.westPct = value;
      break;
    case '06':
      next.lbrType = 'K';
      next.lbrRate = value;
      break;
    case '07':
      next.mrp = value;
      break;
    default:
      // 05 is the labour master's Ght%, which this screen has no cell for.
      break;
  }
  const amount = labourAmount({ ...line, ...next }, lbrWithGht);
  if (amount !== undefined) next.lbrAmt = amount;
  return next;
}

/**
 * A labour code picked from the LCode cell (a LookupRow of /lookup/labour: `code` LBR_CODE, `name` LBR_CATG, `LBR_VAL`):
 * the cells it fills, and the row's fine worked out again as West% may have changed (labourCodeCells).
 */
export function labourPickCells(
  line: Parameters<typeof labourCodeCells>[0],
  picked: { code?: unknown; name?: unknown; LBR_VAL?: unknown },
  lbrWithGht: boolean,
) {
  return {
    ...labourCodeCells(
      line,
      {
        code: String(picked.code ?? ''),
        category: String(picked.name ?? ''),
        value: Number(picked.LBR_VAL ?? 0),
      },
      lbrWithGht,
    ),
    fineWt: '',
  };
}

/**
 * The item master's proposals for a row whose item was just chosen (TR_TAG_OPBL.cs:8168-8236): the labour type (P for
 * a piece-rated item, else the company's CO_SET.LBR_TYPE), and the master's labour rate, labour %, touch and wastage
 * into cells the operator left blank, formatted "0.00".
 */
export function itemProposals(
  line: { lbrType: string; lbrRate: string; lbrPct: string; touch: string; westPct: string },
  item: { lbrRate: number; lbrPct: number; touch: number; westPct: number; rateType?: string },
  companyLbrType: string,
): Partial<Record<'lbrType' | 'lbrRate' | 'lbrPct' | 'touch' | 'westPct', string>> {
  const out: Partial<Record<'lbrType' | 'lbrRate' | 'lbrPct' | 'touch' | 'westPct', string>> = {
    lbrType: (item.rateType ?? '').toUpperCase() === 'P' ? 'P' : companyLbrType,
  };
  const fill = (key: 'lbrRate' | 'lbrPct' | 'touch' | 'westPct', value: number) => {
    if (value !== 0 && v(line[key]) === 0) out[key] = round(value, 2).toFixed(2);
  };
  fill('lbrRate', item.lbrRate);
  fill('lbrPct', item.lbrPct);
  fill('touch', item.touch);
  fill('westPct', item.westPct);
  return out;
}

/**
 * G103: the stone grid's own arithmetic, TR_TAG_OPBL.cs CommPassTotal_Idtl (:4704-4957), run when a stone cell is left
 * (:4452-4698), after a stone row is removed (:4278) and when the tag's LsWt / KrOthWt is left (:5920). The stone row
 * `index` is worked out (`index` < 0 works out none, as a removal recomputes only the totals' row), then the tag row
 * takes the stone totals: LsWt / NetWt from ConWt, KrOthWt / KrNwt from KrConWt, OthAmt from NetAmt and KrOthAmt from
 * PAmt + KrLAmt (:4920-4957).
 */
const STONE_NUMBERS = [
  'pcs',
  'pcsWt',
  'karigarActWt',
  'karigarActPct',
  'karigarWt',
  'karigarLessPct',
  'karigarLessWt',
  'grossWt',
  'conPct',
  'rate',
  'amount',
  'discPct',
  'discAmt',
  'karigarConPct',
  'karigarRate',
  'karigarAmount',
  'karigarLabourRate',
  'karigarLabourAmount',
  'lbrRate',
  'lbrAmount',
  'netAmount',
  'conWt',
  'karigarConWt',
  'oldKrWt',
  'oldGrWt',
] as const;
/** The cell formats (:4719 "0.0000"; weights "0.000"; amounts "0.00"). */
const STONE_DECIMALS: Partial<Record<(typeof STONE_NUMBERS)[number], number>> = {
  pcsWt: 4,
  karigarActWt: 3,
  karigarWt: 3,
  karigarLessWt: 3,
  grossWt: 3,
  conWt: 3,
  karigarConWt: 3,
  oldKrWt: 3,
  oldGrWt: 3,
  amount: 2,
  discAmt: 2,
  karigarAmount: 2,
  karigarLabourAmount: 2,
  lbrAmount: 2,
  netAmount: 2,
};

export function stoneInput(row: SubDetailRow): TagStoneRow {
  const out: TagStoneRow = {
    rateType: row.rateType ?? '',
    karigarRateType: row.karigarRateType ?? '',
  };
  for (const key of STONE_NUMBERS) out[key] = v(row[key]);
  return out;
}

/** A stone row worked out, written back into the grid's text cells (a cell the pass did not change keeps its text). */
export function workStone(row: SubDetailRow, columns: TagStoneColumns): SubDetailRow {
  const before = stoneInput(row);
  const after = tagStoneRow(before, columns);
  const next: SubDetailRow = { ...row };
  for (const key of STONE_NUMBERS) {
    const value = after[key] ?? 0;
    if (value === (before[key] ?? 0)) continue;
    const dp = STONE_DECIMALS[key];
    next[key] = value === 0 ? '' : dp === undefined ? String(value) : round(value, dp).toFixed(dp);
  }
  return next;
}

type TagCells = {
  grossWt: string;
  lessWt: string;
  netWt: string;
  karigarOthWt: string;
  karigarNetWt: string;
  othAmt: string;
  karigarOthAmt: string;
  stones?: SubDetailRow[];
};

/** Works out stone row `index` (none when < 0) and carries the stone totals into the tag row. */
export function applyStones<T extends TagCells>(
  line: T,
  index: number,
  columns: TagStoneColumns,
): T {
  const stones = (line.stones ?? []).map((row, i) => (i === index ? workStone(row, columns) : row));
  const totals = tagStoneTotals(stones.map(stoneInput), v(line.grossWt));
  const next: T = { ...line, stones };
  if (totals.lessWt !== undefined) next.lessWt = weight3(totals.lessWt);
  if (totals.netWt !== undefined) next.netWt = weight3(totals.netWt);
  if (totals.karigarOthWt !== undefined) next.karigarOthWt = weight3(totals.karigarOthWt);
  if (totals.karigarNetWt !== undefined) next.karigarNetWt = weight3(totals.karigarNetWt);
  if (totals.othAmt !== undefined) next.othAmt = round(totals.othAmt, 2).toFixed(2);
  if (totals.karigarOthAmt !== undefined)
    next.karigarOthAmt = round(totals.karigarOthAmt, 2).toFixed(2);
  return next;
}

/** A stone row read back with the voucher: OldKrWt = KR_WT and OldGrWt = IT_GWT, as the reopen does (:10627, :10629). */
export const withStoneHistory = (row: SubDetailRow): SubDetailRow => ({
  ...row,
  oldKrWt: row.karigarWt ?? '',
  oldGrWt: row.grossWt ?? '',
});
