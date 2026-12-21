'use client';

import type { Dispatch, KeyboardEvent, ReactNode, SetStateAction } from 'react';
import { ExtendedBodyCells, ExtendedHeaderCells, GridModeToggle } from './ExtendedGrid';
import { useRoundingPolicy } from './BusinessScope';
import { ItemPicker, LookupPicker } from './LookupPicker';
import { companyFlag, companySetting, useCompanySettingsState } from '../lib/companySettings';
import {
  billTotals,
  roundHalfEven,
  fineFor,
  normalizePurchaseExplicitFine,
  purchaseAmountType,
  purchaseDefaultLabourType,
  purchaseLineAmounts,
} from '@datacare/core';
import { carryUnmanaged } from '../lib/purchaseCarry';

/**
 * The Purchase entry grid (TR_PURC mSG_PR) and its totals, shared by the Purchase screen and the Sales screen's linked
 * old-gold purchase (owner decision 2B: a tax-invoice sale's Old Gold / Silver row opens TR_PURC on the URD book,
 * TR_SALE.cs:18756-18842). Both compute a line and the bill with the same arithmetic the purchase writer posts.
 */
export interface PurchaseLine {
  itCode: string;
  tagNo: string;
  vchSrno?: number;
  metal?: 'G' | 'S';
  labourType?: 'per_gram' | 'per_piece' | 'percentage' | 'fixed';
  labourRate?: number;
  labourFixed?: number;
  labourAmount: string;
  otherFineWt?: number;
  silverFineWt?: number;
  otherAmount: string;
  huid?: string;
  pcs: string;
  grossWt: string;
  netWt: string;
  touch: string;
  rate: string;
  /** LRate (mSG_PR column 34): the labour rate charged on the line's L Type basis. */
  making: string;
  /**
   * B205 / U220: the line's L Type (mSG_PR column 33, `PR_DETL.LBR_TYPE`): G gross, N net + ghat, K per kg, P pieces
   * (TR_PURC.cs:7449-7463). Blank shows and posts the company's CO_SET.LBR_TYPE, blank -> G (TR_PURC.cs:6506).
   */
  lType: string;
  // Desktop purchase-grid columns the API accepts (TR_PURC mSG_PR); without controls the
  // operator cannot enter them.
  tblCode: string;
  designNo: string;
  itDesc: string;
  lotNo: string;
  itmLot: string;
  withStock: string;
  bagWt: string;
  lessWt: string;
  lossWt: string;
  ghtPct: string;
  ghtWt: string;
  westPct: string;
  fineWt: string;
  labourPct: string;
  lessTouch: string;
  lesTouch: string;
  kunFine: string;
  convRate: string;
  convPct: string;
  otherRate: string;
  mrp: string;
  metalAmount: string;
  commissionPct: string;
  commissionAmount: string;
  fineCutPcs: string;
  fineCutGrossWt: string;
  fineCutNetWt: string;
  fineCutFine: string;
  prCode: string;
  rateType: string;
  urdRateType: string;
  lineTaxPct: string;
  /** Loaded persisted calculations remain authoritative until a derivation input is edited. */
  loadedFineWt?: boolean;
  loadedMetalAmount?: boolean;
  loadedLabourAmount?: boolean;
  /** WP-28: the stored line this row was reopened from; its unshown values go back on save. */
  source?: Record<string, unknown>;
}
export const blankPurchaseLine = (metal: 'G' | 'S' = 'G'): PurchaseLine => ({
  itCode: '', // desktop grids start empty; a demo default posts to the wrong item
  tagNo: '',
  metal,
  pcs: '1',
  grossWt: '',
  netWt: '',
  touch: '',
  rate: '',
  making: '',
  lType: '',
  labourAmount: '',
  otherAmount: '',
  tblCode: '',
  designNo: '',
  itDesc: '',
  lotNo: '',
  itmLot: '',
  // B260: a new TR_PURC row takes WthStk 'N' when the column is shown (NextDm TR_PURC.cs:6325-6334, 'Y' only for the
  // DM007NEDM registration), so a loose line stays out of MAIN_STOCK (Purc_Stk moves only 'Y', Ac_Stock.cs:140) until
  // the operator types Y. A cell cleared to blank still saves as Y (:12746-12752, purchaseBookRules.ts).
  withStock: 'N',
  bagWt: '',
  lessWt: '',
  lossWt: '',
  ghtPct: '',
  ghtWt: '',
  westPct: '',
  fineWt: '',
  labourPct: '',
  lessTouch: '',
  lesTouch: '',
  kunFine: '',
  convRate: '',
  convPct: '',
  otherRate: '',
  mrp: '',
  metalAmount: '',
  commissionPct: '',
  commissionAmount: '',
  fineCutPcs: '',
  fineCutGrossWt: '',
  fineCutNetWt: '',
  fineCutFine: '',
  prCode: '',
  rateType: '',
  urdRateType: '',
  lineTaxPct: '',
});
/** U31: operator captions for the grid toggle, not the column count. */
export const PURCHASE_GRID_LABELS = { full: 'All columns', compact: 'Main columns' };
export const purchaseExtendedLineFields: Array<[keyof PurchaseLine, string]> = [
  ['huid', 'HuId'], // TR_PURC.cs:8741, tag grid column 8
  ['tblCode', 'Counter'],
  ['designNo', 'Design'],
  ['itDesc', 'Item Desc'],
  ['lotNo', 'Lot No'],
  ['itmLot', 'Item Lot'],
  ['bagWt', 'Bag Wt'],
  ['lossWt', 'Loss Wt'],
  ['ghtPct', 'Ghat %'],
  ['ghtWt', 'Ghat Wt'],
  ['fineWt', 'Fine Wt'],
  ['labourPct', 'Labour %'],
  ['lessTouch', 'Less Touch'],
  ['lesTouch', 'Old-gold Less Touch'],
  ['kunFine', 'Kun Fine'],
  ['convRate', 'Conv Rate'],
  ['convPct', 'Conv %'],
  ['otherRate', 'Other Rate'],
  ['mrp', 'MRP'],
  ['metalAmount', 'Metal Amt'],
  ['commissionPct', 'Comm %'],
  ['commissionAmount', 'Comm Amt'],
  ['fineCutPcs', 'Fine-cut Pcs'],
  ['fineCutGrossWt', 'Fine-cut Gross'],
  ['fineCutNetWt', 'Fine-cut Net'],
  ['fineCutFine', 'Fine-cut Fine'],
  ['prCode', 'PR Code'],
  ['rateType', 'Rate Type'],
  ['urdRateType', 'URD Rate Type'],
  // U25: the line's own TaxPrc cell (TR_PURC.cs:6415 "TaxPrc", saved at :13143), blank unless typed.
  ['lineTaxPct', 'Line Tax %'],
];
const n = (v: string) => Number(v || 0);
const str = (v: unknown) => (v == null || Number(v) === 0 ? '' : String(v));
const editableString = (v: unknown) => (v == null ? '' : String(v));
const optionalNumber = (v: unknown): number | undefined =>
  v == null || String(v).trim() === '' ? undefined : Number(v);

const metalDerivationInputs: Array<keyof PurchaseLine> = [
  'pcs',
  'grossWt',
  'netWt',
  'ghtWt',
  'touch',
  'westPct',
  'fineWt',
  'lesTouch',
  'kunFine',
  'rate',
  'rateType',
  'urdRateType',
];

function loadedLabourDependsOn(
  line: PurchaseLine,
  field: keyof PurchaseLine,
  labourWithGhat: boolean,
): boolean {
  // B205: an LRate line charges on its L Type basis (TR_PURC.cs:7449-7463).
  if (line.making) {
    const basis: Array<keyof PurchaseLine> = [
      'making',
      'lType',
      'grossWt',
      'netWt',
      'ghtWt',
      'pcs',
    ];
    return basis.includes(field);
  }
  const mode = line.labourType;
  switch (mode) {
    case 'per_gram':
      return (
        field === 'netWt' ||
        (labourWithGhat && field === 'ghtWt') ||
        field === 'making' ||
        (!line.making && field === 'labourRate') ||
        field === 'labourType'
      );
    case 'per_piece':
      return (
        field === 'pcs' || field === 'labourRate' || field === 'making' || field === 'labourType'
      );
    case 'percentage':
      return (
        field === 'labourPct' ||
        field === 'labourType' ||
        field === 'metalAmount' ||
        metalDerivationInputs.includes(field)
      );
    case 'fixed':
      return field === 'labourFixed' || field === 'labourType';
    default:
      // Persisted G/K or ambiguous legacy/web modes cannot be recovered safely. Keep their loaded
      // labour amount authoritative instead of clearing it and recomputing under a guessed mode.
      return false;
  }
}

/** One typed cell: a derivation input clears the loaded figure it feeds, so it is recomputed. */
function editPurchaseLine(
  line: PurchaseLine,
  k: keyof PurchaseLine,
  v: string,
  labourWithGhat: boolean,
): PurchaseLine {
  const next = { ...line, [k]: v };
  const fineInputs: Array<keyof PurchaseLine> = [
    'netWt',
    'ghtWt',
    'touch',
    'westPct',
    'lesTouch',
    'kunFine',
  ];
  if (k === 'fineWt') next.loadedFineWt = false;
  else if (line.loadedFineWt && fineInputs.includes(k)) {
    next.fineWt = '';
    next.loadedFineWt = false;
  }
  if (k === 'metalAmount') next.loadedMetalAmount = false;
  else if (line.loadedMetalAmount && metalDerivationInputs.includes(k)) {
    next.metalAmount = '';
    next.loadedMetalAmount = false;
  }
  if (k === 'labourAmount') next.loadedLabourAmount = false;
  else if (line.loadedLabourAmount && loadedLabourDependsOn(line, k, labourWithGhat)) {
    next.labourAmount = '';
    next.loadedLabourAmount = false;
  } else if (k === 'making' || k === 'lType') {
    // A new LRate or L Type recomputes LAmt (TR_PURC.cs:7449: LRate differs from the last one charged).
    next.labourAmount = '';
  }
  // NetWt = GrWt - (OthWt + BagWt + LossWt) when one of them is typed (TR_PURC.cs:7245-7303).
  if (k === 'grossWt' || k === 'lessWt' || k === 'bagWt' || k === 'lossWt') {
    const less = n(next.lessWt) + n(next.bagWt) + n(next.lossWt);
    if (next.grossWt !== '')
      next.netWt = String(Math.round((n(next.grossWt) - less) * 1000) / 1000);
    if (line.loadedFineWt) {
      next.fineWt = '';
      next.loadedFineWt = false;
    }
    if (line.loadedMetalAmount) {
      next.metalAmount = '';
      next.loadedMetalAmount = false;
    }
  }
  if (k === 'lType') next.lType = v.trim().toUpperCase().slice(0, 1);
  return next;
}

/** A stored purchase line (GET /purchases/:vchNo `lines[]`) as a grid row. */
export function purchaseLineFromView(line: any): PurchaseLine {
  return {
    ...blankPurchaseLine(),
    itCode: String(line.itCode ?? ''),
    tagNo: String(line.tagNo ?? ''),
    vchSrno: Number(line.vchSrno ?? 0) || undefined,
    metal: line.metal === 'S' ? 'S' : 'G',
    pcs: str(line.pcs),
    grossWt: str(line.grossWt),
    netWt: str(line.netWt),
    touch: str(line.touch),
    ghtWt: str(line.ghtWt),
    westPct: str(line.westPct),
    rate: str(line.rate),
    // B205: a saved desktop L Type (G/N/K/P) reopens into the L Type and LRate cells; legacy web modes keep theirs.
    making:
      /^[GNKP]$/.test(String(line.lType ?? '')) || line.labourType === 'per_gram'
        ? Number(line.labourRate ?? 0)
          ? editableString(line.labourRate)
          : ''
        : '',
    lType: /^[GNKP]$/.test(String(line.lType ?? ''))
      ? String(line.lType)
      : line.labourType === 'per_gram'
        ? 'N'
        : '',
    labourType: line.labourType,
    labourPct: editableString(line.labourPct),
    labourRate: line.labourRate == null ? undefined : Number(line.labourRate),
    labourFixed: line.labourFixed == null ? undefined : Number(line.labourFixed),
    otherFineWt: Number(line.otherFineWt ?? 0) || undefined,
    silverFineWt: Number(line.silverFineWt ?? 0) || undefined,
    fineWt: String(line.fineWt ?? ''),
    metalAmount: String(line.metalAmount ?? ''),
    labourAmount: String(line.labourAmount ?? ''),
    loadedFineWt: true,
    loadedMetalAmount: true,
    loadedLabourAmount: true,
    otherAmount: str(line.otherAmount),
    rateType: String(line.rateType ?? ''),
    urdRateType: String(line.urdRateType ?? ''),
    huid: String(line.huid ?? '') || undefined,
    // WP-28 (G1): the stored grid columns, so an unchanged save writes them back.
    tblCode: editableString(line.tblCode),
    designNo: editableString(line.designNo),
    itDesc: editableString(line.itDesc),
    lotNo: editableString(line.lotNo),
    itmLot: editableString(line.itmLot),
    withStock: editableString(line.withStock),
    bagWt: str(line.bagWt),
    lessWt: str(line.lessWt),
    lossWt: str(line.lossWt),
    ghtPct: str(line.ghtPct),
    lessTouch: str(line.lessTouch),
    convRate: str(line.convRate),
    convPct: str(line.convPct),
    otherRate: str(line.otherRate),
    mrp: str(line.mrp),
    commissionPct: str(line.commissionPct),
    commissionAmount: str(line.commissionAmount),
    fineCutPcs: str(line.fineCutPcs),
    fineCutGrossWt: str(line.fineCutGrossWt),
    fineCutNetWt: str(line.fineCutNetWt),
    fineCutFine: str(line.fineCutFine),
    prCode: editableString(line.prCode),
    lineTaxPct: str(line.lineTaxPct),
    source: line,
  };
}

/**
 * The request lines of the grid. The ORIGINAL index is carried through the filter on purpose: stones are keyed by the
 * line the operator entered them against, and empty lines are dropped, so a filtered position would attach a stone
 * block to the wrong item.
 */
export function purchaseLinesBody(
  lines: PurchaseLine[],
  stonesFor: (index: number) => unknown,
  /** G200: the tag-grid rows of a line (PurchaseTagGrid); given, the screen manages `tags` and a cleared grid sends none. */
  tagsFor?: (index: number) => unknown,
) {
  return lines
    .map((l, sourceIndex) => ({ l, sourceIndex }))
    .filter(({ l }) => l.itCode && (l.netWt || l.rate))
    .map(({ l, sourceIndex }) =>
      carryUnmanaged(l.source, {
        stones: stonesFor(sourceIndex),
        ...(tagsFor ? { tags: tagsFor(sourceIndex) } : {}),
        itCode: l.itCode,
        tagNo: l.tagNo || undefined,
        vchSrno: l.vchSrno,
        metal: l.metal,
        pcs: n(l.pcs),
        grossWt: n(l.grossWt),
        netWt: n(l.netWt),
        touch: n(l.touch),
        rate: n(l.rate),
        otherFineWt: l.otherFineWt,
        silverFineWt: l.silverFineWt,
        otherAmount: optionalNumber(l.otherAmount),
        tblCode: l.tblCode || undefined,
        designNo: l.designNo || undefined,
        itDesc: l.itDesc || undefined,
        lotNo: l.lotNo || undefined,
        itmLot: l.itmLot || undefined,
        withStock: l.withStock || undefined,
        bagWt: n(l.bagWt) || undefined,
        lessWt: n(l.lessWt) || undefined,
        lossWt: n(l.lossWt) || undefined,
        ghtPct: n(l.ghtPct) || undefined,
        ghtWt: n(l.ghtWt) || undefined,
        westPct: n(l.westPct) || undefined,
        fineWt: optionalNumber(l.fineWt),
        labourPct: optionalNumber(l.labourPct),
        labourAmount: optionalNumber(l.labourAmount),
        lessTouch: n(l.lessTouch) || undefined,
        lesTouch: optionalNumber(l.lesTouch),
        kunFine: optionalNumber(l.kunFine),
        convRate: n(l.convRate) || undefined,
        convPct: n(l.convPct) || undefined,
        otherRate: n(l.otherRate) || undefined,
        mrp: n(l.mrp) || undefined,
        metalAmount: optionalNumber(l.metalAmount),
        commissionPct: n(l.commissionPct) || undefined,
        commissionAmount: n(l.commissionAmount) || undefined,
        fineCutPcs: n(l.fineCutPcs) || undefined,
        fineCutGrossWt: n(l.fineCutGrossWt) || undefined,
        fineCutNetWt: n(l.fineCutNetWt) || undefined,
        fineCutFine: n(l.fineCutFine) || undefined,
        prCode: l.prCode || undefined,
        lineTaxPct: n(l.lineTaxPct) || undefined,
        rateType: l.rateType || undefined,
        urdRateType: l.urdRateType || undefined,

        huid: l.huid,
        // B205: LRate posts with the line's L Type; a blank L Type lets the server take CO_SET.LBR_TYPE (blank -> G).
        ...(l.making
          ? {
              labourType: (l.lType || undefined) as 'G' | 'N' | 'K' | 'P' | undefined,
              labourRate: n(l.making),
            }
          : l.labourType
            ? {
                labourType: l.labourType,
                labourRate: l.labourRate,
                labourFixed: l.labourFixed,
              }
            : {}),
      }),
    );
}

/**
 * The company settings the purchase arithmetic depends on, the line calculation and the bill preview: the same
 * figures the purchase writer posts (G102), so the shown total equals the saved total.
 */
export function usePurchasePricing() {
  const roundingPolicy = useRoundingPolicy();
  /**
   * P4: `ITM_FINE_LOCK` — the desktop sets the fine cell's entry box read-only when this is on
   * (TR_PURC.cs:7145-7148, `TEXT_PR.ReadOnly = true`), so the computed fine cannot be overtyped.
   * There is nothing for the server to enforce: the value still posts, it just may not be retyped.
   * Blank default 'N' per MS_OPNCOMP.cs.
   */
  const settingsState = useCompanySettingsState();
  const companySettings = settingsState.values;
  const settingsReady = settingsState.status === 'ready';
  const amountType = purchaseAmountType(companySetting(companySettings, 'PR_AMT_TYPE'));
  const fineLocked = settingsReady && companyFlag(companySettings, 'ITM_FINE_LOCK', 'N');
  // G11: per-gram labour is on (net + ghat) unless the company sets LBR_WITH_GHT='N' (blank default Y).
  const labourWithGhat = companyFlag(companySettings, 'LBR_WITH_GHT', 'Y');
  // Row 4 is the round-off the operator types unless PR_TDS_TAX makes it TDS (TR_PURC.cs:15085); nothing else rounds.
  const tdsOn = companyFlag(companySettings, 'PR_TDS_TAX', 'N');
  // B205: a new line's L Type is MsLbrType = CO_SET.LBR_TYPE, blank -> G (TR_PURC.cs:6506; MS_OPNCOMP.cs:733-735).
  const defaultLType = purchaseDefaultLabourType(companySetting(companySettings, 'LBR_TYPE'));
  const lTypeOf = (l: PurchaseLine) => purchaseDefaultLabourType(l.lType || defaultLType);

  const calc = (l: PurchaseLine) => {
    const enteredFine = normalizePurchaseExplicitFine(optionalNumber(l.fineWt));
    const lesTouch = optionalNumber(l.lesTouch);
    const kunFine = optionalNumber(l.kunFine);
    const fine =
      enteredFine ??
      fineFor(lesTouch != null || kunFine != null ? 'purchaseOldGold' : 'purchaseItem', {
        netWt: n(l.netWt),
        touch: n(l.touch),
        ghtWt: n(l.ghtWt),
        westPct: n(l.westPct),
        lesTouch,
        kunFine,
      });
    const labourType = l.making ? lTypeOf(l) : l.labourType;
    const amounts = purchaseLineAmounts(
      {
        pieces: n(l.pcs),
        grossWt: n(l.grossWt),
        netWt: n(l.netWt),
        ghatWt: n(l.ghtWt),
        fineWt: fine,
        rate: n(l.rate),
        rateType: l.rateType,
        urdRateType: l.urdRateType,
        itemAmount: optionalNumber(l.metalAmount),
        labourType,
        labourRate: l.making ? n(l.making) : l.labourRate,
        labourPct: optionalNumber(l.labourPct),
        labourFixed: l.labourFixed,
        labourAmount: optionalNumber(l.labourAmount),
        otherAmount: optionalNumber(l.otherAmount),
      },
      amountType,
      roundingPolicy,
      labourWithGhat,
    );
    return { fine, metal: amounts.item, mk: amounts.labour, net: amounts.net };
  };

  /** Row 0..4 of the purchase totals: taxable, tax, TCS, round-off and the bill total (TR_PURC.cs:15072-15085). */
  const bill = (p: {
    lines: PurchaseLine[];
    discountAmount: string;
    taxRatePct: string;
    interState: boolean;
    tcsPct?: string;
    roundOff?: string;
    /** B217: the Tax Amt held since the net last changed (TR_PURC BILL_TOTAL :15477-15490); absent, derived. */
    taxAmount?: number;
  }) => {
    const lineNet = p.lines.reduce((s, l) => s + calc(l).net, 0);
    const previewTotals = billTotals(
      {
        lineNetTotal: lineNet,
        discountAmount: n(p.discountAmount),
        taxRatePct: n(p.taxRatePct),
        interState: p.interState,
        taxAmount: p.taxAmount,
      },
      roundingPolicy,
    );
    const taxable = previewTotals.taxable;
    const taxPrev = previewTotals.tax;
    // TR_PURC.cs:15072: whole-rupee TCS on net before discount plus tax.
    const tcsAmount = roundHalfEven(((previewTotals.net + taxPrev) * n(p.tcsPct ?? '')) / 100, 0);
    const rofAmt = tdsOn ? 0 : n(p.roundOff ?? '');
    const totalPrev = roundingPolicy.roundBillTotal(taxable + taxPrev + tcsAmount + rofAmt);
    return { lineNet: previewTotals.net, taxable, taxPrev, tcsAmount, rofAmt, totalPrev };
  };

  /** setLine for a grid held in `setLines`. */
  const lineSetter =
    (setLines: Dispatch<SetStateAction<PurchaseLine[]>>) =>
    (i: number, k: keyof PurchaseLine, v: string) =>
      setLines((ls) =>
        ls.map((line, j) => (j === i ? editPurchaseLine(line, k, v, labourWithGhat) : line)),
      );

  return {
    settingsState,
    companySettings,
    settingsReady,
    fineLocked,
    labourWithGhat,
    tdsOn,
    defaultLType,
    calc,
    bill,
    lineSetter,
  };
}

type Pricing = ReturnType<typeof usePurchasePricing>;

/** The Items toolbar and the purchase line grid (TR_PURC mSG_PR). */
export function PurchaseLineGrid({
  lines,
  setLines,
  setLine,
  pricing,
  fullGrid,
  setFullGrid,
  testId,
  onGridKey,
  onRemoveLine,
}: {
  lines: PurchaseLine[];
  setLines: Dispatch<SetStateAction<PurchaseLine[]>>;
  setLine: (i: number, k: keyof PurchaseLine, v: string) => void;
  pricing: Pricing;
  fullGrid: boolean;
  setFullGrid: Dispatch<SetStateAction<boolean>>;
  testId: string;
  onGridKey: (event: KeyboardEvent<HTMLElement>) => void;
  onRemoveLine: (i: number) => void;
}) {
  const { calc, fineLocked, settingsReady, defaultLType } = pricing;
  return (
    <>
      <div className="toolbar" style={{ marginBottom: 6 }}>
        <h2 style={{ margin: 0 }}>Items</h2>
        <span className="spacer" />
        <GridModeToggle
          full={fullGrid}
          setFull={setFullGrid}
          extendedCount={purchaseExtendedLineFields.length}
          testId={testId}
          labels={PURCHASE_GRID_LABELS}
        />
      </div>
      {/* U02: MSG (TR_PURC.cs:4452, 1158x108) scrolls in its own box. */}
      <div className="desk-items">
        <table className="grid" data-testid="purchase-line-grid" onKeyDown={onGridKey}>
          <thead>
            <tr>
              <th>Item</th>
              <th>Tag</th>
              {/* B260: WthStk follows ItName in mSG_PR (col 7, NextDm TR_PURC.cs:6104); Counter, Design, LotNo and
                ItmLot are hidden in Lite. One letter, Y or N (:6886-6890). */}
              <th>WthStk</th>
              {/* U220: the desktop row's cells in its Enter order (TR_PURC.cs:6540-6970): Pcs, GrWt, OthWt, NetWt, Touch,
                West%, Rate, Ltype, LRate, LAmt, OthAmt. */}
              <th className="num">Pcs</th>
              <th className="num">Gross</th>
              <th className="num">Oth Wt</th>
              <th className="num">Net Wt</th>
              <th className="num">Touch%</th>
              <th className="num">West %</th>
              <th className="num">Rate</th>
              <th>L Type</th>
              <th className="num">L Rate</th>
              <th className="num">L Amt</th>
              <th className="num">Oth Amt</th>
              <ExtendedHeaderCells full={fullGrid} fields={purchaseExtendedLineFields} />
              <th className="num">Fine</th>
              <th className="num">Amount</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l, i) => {
              const c = calc(l);
              const numCell = (k: keyof PurchaseLine, width: number, label?: string) => (
                <td className="num">
                  <input
                    aria-label={label ? `${label} row ${i + 1}` : undefined}
                    style={{ width, textAlign: 'right' }}
                    value={String(l[k] ?? '')}
                    onChange={(e) => setLine(i, k, e.target.value)}
                  />
                </td>
              );
              return (
                <tr key={i}>
                  <td>
                    <ItemPicker
                      value={l.itCode}
                      onChange={(v) => setLine(i, 'itCode', v)}
                      style={{ width: 80 }}
                    />
                  </td>
                  <td>
                    {/*
                    B39: TR_PURC's TagNo cell takes a typed number, or a new one when left blank on a tag row
                    (NewTagNo, TR_PURC.cs:9302-9304); it has no help over existing tags, since a purchase creates the
                    tag. A sold or another item's tag is therefore never offered, and nothing overwrites the line.
                  */}
                    <input
                      aria-label={`Tag ${i + 1}`}
                      style={{ width: 110 }}
                      value={l.tagNo}
                      onChange={(e) => setLine(i, 'tagNo', e.target.value)}
                    />
                  </td>
                  <td>
                    <input
                      aria-label={`WthStk row ${i + 1}`}
                      style={{ width: 28, textAlign: 'center' }}
                      maxLength={1}
                      value={l.withStock}
                      onChange={(e) => setLine(i, 'withStock', e.target.value.toUpperCase())}
                    />
                  </td>
                  {numCell('pcs', 36)}
                  {numCell('grossWt', 60)}
                  {numCell('lessWt', 52, 'Oth Wt')}
                  {numCell('netWt', 60)}
                  {numCell('touch', 48)}
                  {numCell('westPct', 44, 'West %')}
                  {numCell('rate', 64)}
                  <td>
                    <input
                      aria-label={`L Type row ${i + 1}`}
                      style={{ width: 28, textAlign: 'center' }}
                      maxLength={1}
                      value={l.lType || defaultLType}
                      onChange={(e) => setLine(i, 'lType', e.target.value)}
                    />
                  </td>
                  {numCell('making', 56, 'L Rate')}
                  <td className="num">
                    <input
                      aria-label={`L Amt row ${i + 1}`}
                      style={{ width: 64, textAlign: 'right' }}
                      value={l.labourAmount !== '' ? l.labourAmount : c.mk ? String(c.mk) : ''}
                      onChange={(e) => setLine(i, 'labourAmount', e.target.value)}
                    />
                  </td>
                  {numCell('otherAmount', 56, 'Oth Amt')}
                  <ExtendedBodyCells
                    full={fullGrid}
                    fields={purchaseExtendedLineFields}
                    line={l}
                    row={i}
                    baseColumns={0}
                    setValue={(row, key, value) => setLine(row, key, value)}
                    readOnlyFields={fineLocked ? (['fineWt'] as const) : undefined}
                  />
                  <td className="num">{c.fine.toLocaleString('en-IN')}</td>
                  <td className="num">{settingsReady ? c.net.toLocaleString('en-IN') : '—'}</td>
                  <td>
                    <button type="button" className="danger" onClick={() => onRemoveLine(i)}>
                      ×
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}

/** Compact mode's per-row panel of the extended columns. */
export function PurchaseLineDetails({
  lines,
  fullGrid,
  setLine,
}: {
  lines: PurchaseLine[];
  fullGrid: boolean;
  setLine: (i: number, k: keyof PurchaseLine, v: string) => void;
}) {
  return (
    <>
      {lines.map((line, index) => (
        <details
          key={`purc-line-extra-${index}`}
          style={{ marginTop: 8, display: fullGrid ? 'none' : undefined }}
        >
          <summary>Item row {index + 1}, more fields</summary>
          <div className="row">
            {purchaseExtendedLineFields.map(([key, label]) => (
              <div className="field" key={String(key)}>
                <label>{label}</label>
                <input
                  value={String(line[key] ?? '')}
                  onChange={(e) => setLine(index, key, e.target.value)}
                />
              </div>
            ))}
          </div>
        </details>
      ))}
    </>
  );
}

const money = (v: number) =>
  v.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * U220: the totals panel beside the purchase grid (TR_PURC BILL_TOTAL rows, :15060-15090): Net Amt, Disc Amt, Tax Amt
 * with the tax row and its rate, Tcs Amt, Rof Amt and Total Amt, live as the lines change.
 */
export function PurchaseTotalsPanel({
  bill,
  ready,
  discountAmount,
  onDiscountChange,
  taxField,
  taxRatePct,
  roundOff,
  onRoundOffChange,
  roundOffTyped,
}: {
  bill: { lineNet: number; taxPrev: number; tcsAmount: number; rofAmt: number; totalPrev: number };
  ready: boolean;
  discountAmount: string;
  onDiscountChange: (value: string) => void;
  taxField: ReactNode;
  taxRatePct: string;
  roundOff: string;
  onRoundOffChange: (value: string) => void;
  /** False when PR_TDS_TAX makes row 4 the TDS (TR_PURC.cs:15085): no typed round-off. */
  roundOffTyped: boolean;
}) {
  const shown = (v: number) => (ready ? money(v) : '—');
  // One band under the grid; in the desktop layout (desk-form) it is the label/value list MSG2_TOTAL beside the footer
  // panels (TR_PURC.cs:4581, 441x225).
  return (
    <table
      className="grid desk-vtable desk-right"
      data-testid="purchase-totals"
      style={{ marginTop: 6, width: 'auto' }}
    >
      <thead>
        <tr>
          <th className="num">Net Amt</th>
          <th className="num">Disc Amt</th>
          <th>Tax</th>
          <th className="num">Tax Amt</th>
          <th className="num">Tcs Amt</th>
          <th className="num">Rof Amt</th>
          <th className="num">Total Amt</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td className="num" data-testid="purchase-total-net">
            {shown(bill.lineNet)}
          </td>
          <td className="num">
            <input
              aria-label="Disc Amt"
              style={{ width: 90, textAlign: 'right' }}
              value={discountAmount}
              onChange={(e) => onDiscountChange(e.target.value)}
            />
          </td>
          <td>
            <span style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}>
              {taxField}
              <span className="muted" data-testid="purchase-total-tax-pct">
                {taxRatePct ? `${taxRatePct}%` : ''}
              </span>
            </span>
          </td>
          <td className="num" data-testid="purchase-total-tax">
            {shown(bill.taxPrev)}
          </td>
          <td className="num" data-testid="purchase-total-tcs">
            {shown(bill.tcsAmount)}
          </td>
          <td className="num">
            {roundOffTyped ? (
              <input
                aria-label="Rof Amt"
                style={{ width: 80, textAlign: 'right' }}
                value={roundOff}
                onChange={(e) => onRoundOffChange(e.target.value)}
              />
            ) : (
              shown(bill.rofAmt)
            )}
          </td>
          <td className="num" data-testid="purchase-total-amt">
            <b>{shown(bill.totalPrev)}</b>
          </td>
        </tr>
      </tbody>
    </table>
  );
}
