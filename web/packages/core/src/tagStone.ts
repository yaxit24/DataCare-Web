import { round, roundHalfEven } from './money.js';

/**
 * The stone/component grid of Tag Opening and Only Tag Entry: TR_TAG_OPBL.cs CommPassTotal_Idtl (:4704-4957), run on
 * leaving a stone cell (:4452, :4463, :4656-4698), after a stone row is removed (:4278) and when the tag's LsWt or
 * KrOthWt cell changes (:5920).
 *
 * MSG_IDTL columns (headers :3995-4157) and the fields used here:
 * 12 Pcs `pcs`, 13 PcsWt `pcsWt`, 14 KrAWt `karigarActWt`, 15 KrA% `karigarActPct`, 16 KrWt `karigarWt`,
 * 17 KrLs% `karigarLessPct`, 18 KrLsWt `karigarLessWt`, 19 Weight `grossWt`, 20 Con% `conPct`, 21 P/W `rateType`,
 * 22 Rate `rate`, 23 ItAmt `amount`, 24 Disc% `discPct`, 25 DiscAmt `discAmt`, 26 KrCon% `karigarConPct`,
 * 27 KrP/W `karigarRateType`, 28 PRate `karigarRate`, 29 PAmt `karigarAmount`, 30 KrLRate `karigarLabourRate`,
 * 31 KrLAmt `karigarLabourAmount`, 32 LbrRate `lbrRate`, 33 LbrAmt `lbrAmount`, 34 NetAmt `netAmount`,
 * 35 ConWt `conWt`, 36 KrConWt `karigarConWt`, 39 OldKrWt `oldKrWt`, 40 OldGrWt `oldGrWt` (hidden: what KrAWt/KrWt
 * and Weight were the last time the row was worked out, so a later pass knows which of them the operator changed).
 *
 * Several branches depend on whether a column is shown (the grid's column width > 0); a column is hidden when the
 * company's COL_MAST row for BOOK_NAME 'TAG_IDTL' has YES_NO 'N' (:4161-4179). Every cell is stored formatted
 * ("0.0000", "0.000", "0.00"), which rounds half away from zero, and is read back with Val, so each step here rounds
 * as the cell does. `Math.Round` (the discount, and the P/W rate test) rounds half to even. The registration-only
 * branches (MotiPs / MotiWt for DM119NEDG, :4711-4721; VK289NEPH, :4839-4842) are not part of the Lite edition.
 */
export interface TagStoneRow {
  pcs?: number;
  pcsWt?: number;
  karigarActWt?: number;
  karigarActPct?: number;
  karigarWt?: number;
  karigarLessPct?: number;
  karigarLessWt?: number;
  grossWt?: number;
  conPct?: number;
  rateType?: string;
  rate?: number;
  amount?: number;
  discPct?: number;
  discAmt?: number;
  karigarConPct?: number;
  karigarRateType?: string;
  karigarRate?: number;
  karigarAmount?: number;
  karigarLabourRate?: number;
  karigarLabourAmount?: number;
  lbrRate?: number;
  lbrAmount?: number;
  netAmount?: number;
  conWt?: number;
  karigarConWt?: number;
  oldKrWt?: number;
  oldGrWt?: number;
}

/** Which of the branch-deciding columns the grid shows (COL_MAST TAG_IDTL; all shown by default). */
export interface TagStoneColumns {
  /** 14 KrAWt (:4722). */
  karigarActWt: boolean;
  /** 18 KrLsWt (:4785). */
  karigarLessWt: boolean;
  /** 26 KrCon% (:4759, :4820). */
  karigarConPct: boolean;
  /** 27 KrP/W (:4863). */
  karigarRateType: boolean;
  /** 24 Disc% (:4904). */
  discPct: boolean;
}

export const TAG_STONE_ALL_COLUMNS: TagStoneColumns = {
  karigarActWt: true,
  karigarLessWt: true,
  karigarConPct: true,
  karigarRateType: true,
  discPct: true,
};

/** The COL_MAST captions of the branch-deciding columns (:4077, :4097, :4115, :4121, :4124). */
export const TAG_STONE_COLUMN_NAMES: Record<keyof TagStoneColumns, string> = {
  karigarActWt: 'KrAWt',
  karigarLessWt: 'KrLsWt',
  discPct: 'Disc%',
  karigarConPct: 'KrCon%',
  karigarRateType: 'KrP/W',
};

const w = (x: number) => round(x, 3);
const a = (x: number) => round(x, 2);
const v = (x: number | undefined) => (Number.isFinite(x) ? (x as number) : 0);
const blank = (x: string | undefined) => (x ?? '').trim() === '';
const isP = (x: string | undefined) => (x ?? '').trim().toUpperCase() === 'P';

/** One stone row worked out as CommPassTotal_Idtl does for `CRow` (:4711-4919). */
export function tagStoneRow(
  input: TagStoneRow,
  columns: TagStoneColumns = TAG_STONE_ALL_COLUMNS,
): TagStoneRow {
  const r: Required<Omit<TagStoneRow, 'rateType' | 'karigarRateType'>> & {
    rateType: string;
    karigarRateType: string;
  } = {
    pcs: v(input.pcs),
    pcsWt: v(input.pcsWt),
    karigarActWt: v(input.karigarActWt),
    karigarActPct: v(input.karigarActPct),
    karigarWt: v(input.karigarWt),
    karigarLessPct: v(input.karigarLessPct),
    karigarLessWt: v(input.karigarLessWt),
    grossWt: v(input.grossWt),
    conPct: v(input.conPct),
    rateType: input.rateType ?? '',
    rate: v(input.rate),
    amount: v(input.amount),
    discPct: v(input.discPct),
    discAmt: v(input.discAmt),
    karigarConPct: v(input.karigarConPct),
    karigarRateType: input.karigarRateType ?? '',
    karigarRate: v(input.karigarRate),
    karigarAmount: v(input.karigarAmount),
    karigarLabourRate: v(input.karigarLabourRate),
    karigarLabourAmount: v(input.karigarLabourAmount),
    lbrRate: v(input.lbrRate),
    lbrAmount: v(input.lbrAmount),
    netAmount: v(input.netAmount),
    conWt: v(input.conWt),
    karigarConWt: v(input.karigarConWt),
    oldKrWt: v(input.oldKrWt),
    oldGrWt: v(input.oldGrWt),
  };

  // ConWt and KrConWt (:4751-4777, :4812-4838).
  const conWeights = () => {
    r.conWt = r.grossWt !== 0 && r.conPct !== 0 ? w(r.grossWt * r.conPct) : 0;
    if (columns.karigarConPct)
      r.karigarConWt =
        r.karigarWt !== 0 && r.karigarConPct !== 0 ? w(r.karigarWt * r.karigarConPct) : 0;
    else r.karigarConWt = r.karigarWt !== 0 && r.conPct !== 0 ? w(r.karigarWt * r.conPct) : 0;
  };

  if (columns.karigarActWt) {
    // :4724-4735
    if (r.pcs !== 0 && r.pcsWt !== 0) r.karigarActWt = w(r.pcs * r.pcsWt);
    if (r.karigarActPct !== 0 && r.karigarActWt !== 0)
      r.karigarWt = w((r.karigarActWt * r.karigarActPct) / 100);
    else if (r.karigarActWt !== 0) r.karigarWt = w(r.karigarActWt);
    // :4736-4740
    if (r.karigarLessPct !== 0) {
      r.grossWt = w((r.karigarActWt * r.karigarLessPct) / 100);
      r.oldGrWt = r.grossWt;
    }
    // :4741-4745
    if (r.karigarActWt !== r.oldKrWt && r.grossWt === 0) {
      r.oldKrWt = w(r.karigarActWt);
      r.grossWt = w(r.karigarWt);
    }
    // :4746-4750
    if (r.grossWt !== r.oldGrWt && r.karigarWt === 0) {
      r.oldGrWt = w(r.grossWt);
      r.karigarWt = w(r.grossWt);
    }
    conWeights();
  } else {
    // :4781-4784
    if (r.pcs !== 0 && r.pcsWt !== 0) r.karigarWt = w(r.pcs * r.pcsWt);
    if (columns.karigarLessWt) {
      // :4787-4792: Weight = KrWt - KrLsWt, when one of the two changed.
      const typed = r.grossWt !== r.oldGrWt && r.grossWt !== 0;
      if (r.karigarLessPct !== 0) r.karigarLessWt = w((r.karigarWt * r.karigarLessPct) / 100);
      // A Weight the operator typed stays, and fills an empty KrWt (NextDm TR_TAG_OPBL.cs:4673-4677). That build has no
      // KrLsWt; worked out here in every pass, the typed Weight became 0 and the save left the stone out (B340).
      if (typed && r.karigarWt === 0) r.karigarWt = w(r.grossWt + r.karigarLessWt);
      const left = w(r.karigarWt - r.karigarLessWt);
      if (!typed && left !== r.oldKrWt) r.grossWt = left;
      r.oldKrWt = left;
      r.oldGrWt = r.grossWt;
    } else {
      // :4796-4805
      if (r.karigarLessPct !== 0) {
        r.grossWt = w((r.karigarWt * r.karigarLessPct) / 100);
        r.oldGrWt = r.grossWt;
      }
      if (r.karigarWt !== r.oldKrWt) {
        r.oldKrWt = w(r.karigarWt);
        r.grossWt = w(r.karigarWt);
      }
    }
    // :4807-4811
    if (r.grossWt !== r.oldGrWt && r.karigarWt === 0) {
      r.oldGrWt = w(r.grossWt);
      r.karigarWt = w(r.grossWt);
    }
    conWeights();
  }

  // ItAmt (:4844-4862). A P/W of P whose rate Math.Round makes 0 falls through to weight pricing.
  if (blank(r.rateType)) {
    if (r.grossWt === 0 && r.pcs !== 0 && r.rate !== 0) r.amount = a(r.rate * r.pcs);
    else if (r.grossWt !== 0 && r.rate !== 0) r.amount = a(r.rate * r.grossWt);
  } else if (isP(r.rateType) && roundHalfEven(r.rate, 0) !== 0) r.amount = a(r.rate * r.pcs);
  else if (r.rate !== 0) r.amount = a(r.rate * r.grossWt);

  // PAmt, priced by KrP/W when that column is shown, else by P/W (:4863-4903).
  const pricing = columns.karigarRateType ? r.karigarRateType : r.rateType;
  if (blank(pricing)) {
    if (r.karigarWt === 0 && r.pcs !== 0 && r.karigarRate !== 0)
      r.karigarAmount = a(r.karigarRate * r.pcs);
    else if (r.karigarWt !== 0 && r.karigarRate !== 0)
      r.karigarAmount = a(r.karigarRate * r.karigarWt);
  } else if (isP(pricing) && roundHalfEven(r.karigarRate, 0) !== 0)
    r.karigarAmount = a(r.karigarRate * r.pcs);
  else if (r.karigarRate !== 0) r.karigarAmount = a(r.karigarRate * r.karigarWt);

  // DiscAmt = Math.Round(ItAmt x Disc% / 100, 0) (:4904-4907).
  if (columns.discPct && r.discPct !== 0 && r.amount !== 0)
    r.discAmt = a(roundHalfEven((r.amount * r.discPct) / 100, 0));
  // LbrAmt and KrLAmt by the pieces (:4908-4915).
  if (r.lbrRate !== 0) r.lbrAmount = a(r.lbrRate * r.pcs);
  if (r.karigarLabourRate !== 0) r.karigarLabourAmount = a(r.karigarLabourRate * r.pcs);
  // NetAmt (:4916-4919).
  if (r.amount + r.lbrAmount !== 0) r.netAmount = a(r.amount - r.discAmt + r.lbrAmount);
  return r;
}

/**
 * The tag row cells the stone rows feed (:4920-4957): LsWt (MSG 15) = sum ConWt with NetWt (16) = GrWt - LsWt;
 * KrOthWt (17) = sum KrConWt with KrNwt (18) = GrWt - KrOthWt; OthAmt (34) = sum NetAmt; KrOthAmt (37) =
 * sum (PAmt + KrLAmt). A sum of zero leaves the tag cell as it stands, so its key is absent.
 */
export function tagStoneTotals(
  rows: readonly TagStoneRow[],
  tagGrossWt: number,
): Partial<
  Record<'lessWt' | 'netWt' | 'karigarOthWt' | 'karigarNetWt' | 'othAmt' | 'karigarOthAmt', number>
> {
  let con = 0;
  let krCon = 0;
  let net = 0;
  let kr = 0;
  for (const row of rows) {
    con += v(row.conWt);
    krCon += v(row.karigarConWt);
    net += v(row.netAmount);
    kr += v(row.karigarAmount) + v(row.karigarLabourAmount);
  }
  const out: ReturnType<typeof tagStoneTotals> = {};
  const gross = v(tagGrossWt);
  if (con !== 0) {
    out.lessWt = w(con);
    out.netWt = w(gross - out.lessWt);
  }
  if (krCon !== 0) {
    out.karigarOthWt = w(krCon);
    out.karigarNetWt = w(gross - out.karigarOthWt);
  }
  if (net !== 0) out.othAmt = a(net);
  if (kr !== 0) out.karigarOthAmt = a(kr);
  return out;
}

/** The columns a company's COL_MAST TAG_IDTL rows hide (YES_NO 'N', :4161-4179). */
export function tagStoneColumns(
  settings: ReadonlyArray<{ name: string; visible: boolean }>,
): TagStoneColumns {
  const hidden = new Set(settings.filter((s) => !s.visible).map((s) => s.name));
  return {
    karigarActWt: !hidden.has(TAG_STONE_COLUMN_NAMES.karigarActWt),
    karigarLessWt: !hidden.has(TAG_STONE_COLUMN_NAMES.karigarLessWt),
    karigarConPct: !hidden.has(TAG_STONE_COLUMN_NAMES.karigarConPct),
    karigarRateType: !hidden.has(TAG_STONE_COLUMN_NAMES.karigarRateType),
    discPct: !hidden.has(TAG_STONE_COLUMN_NAMES.discPct),
  };
}
