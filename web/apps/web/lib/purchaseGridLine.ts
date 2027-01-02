import {
  NEW_PURCHASE_GRID_WAS,
  purchaseGridCell,
  recalcPurchaseGridRow,
  round,
  storedPurchaseGridWas,
  type PurchaseGridColumn,
  type PurchaseGridPolicy,
  type PurchaseGridRow,
} from '@datacare/core';
import { carryUnmanaged } from './purchaseCarry';

/**
 * One line of the Purchase item grid (TR_PURC mSG_PR): the text of its cells, and the figures behind them (`grid`), which
 * core's `recalcPurchaseGridRow` works out as the desktop's CommPassTotal_Pr does each time a cell is left.
 *
 * The web works a row out while the operator types, so the row before the cell was entered is kept (`cell.base`): every key
 * starts from it with the new value, and typing 1, 12, 125 gives what leaving the desktop cell with 125 gives. The cell
 * being typed keeps its text; `leavePurchaseCell` then shows what the desktop would leave in it.
 */
export interface PurchaseLine {
  itCode: string;
  /** Column 62: the item whose defaults the row already took (TR_PURC.cs:6602); another code takes them again. */
  itemFor: string;
  tagNo: string;
  vchSrno?: number;
  metal?: 'G' | 'S' | 'O';
  labourType?: 'per_gram' | 'per_piece' | 'percentage' | 'fixed';
  labourRate?: number;
  labourFixed?: number;
  silverFineWt?: number;
  huid?: string;
  /**
   * B205 / U220: the line's L Type (mSG_PR column 33, `PR_DETL.LBR_TYPE`): G gross, N net + ghat, K per kg, P pieces
   * (TR_PURC.cs:7449-7463). Blank shows and posts the company's CO_SET.LBR_TYPE, blank -> G (TR_PURC.cs:6506).
   */
  lType: string;
  tblCode: string;
  designNo: string;
  itDesc: string;
  lotNo: string;
  itmLot: string;
  withStock: string;
  labourPct: string;
  fineCutPcs: string;
  fineCutGrossWt: string;
  fineCutNetWt: string;
  fineCutFine: string;
  prCode: string;
  rateType: string;
  urdRateType: string;
  // The calculated cells.
  pcs: string;
  grossWt: string;
  bagWt: string;
  bagTot: string;
  /** PsWt, the weight of one piece: it only works GrWt out and is not saved (TR_PURC.cs:7057-7060). */
  psWt: string;
  lessWt: string;
  lossWt: string;
  netWt: string;
  ghtPct: string;
  ghtWt: string;
  touch: string;
  westPct: string;
  lessTouch: string;
  fineWt: string;
  convRate: string;
  convPct: string;
  rate: string;
  metalAmount: string;
  /** LRate: the labour rate charged on the line's L Type basis. */
  making: string;
  labourAmount: string;
  otherAmount: string;
  otherRate: string;
  otherFineWt: string;
  mrp: string;
  totAmt: string;
  commissionPct: string;
  commissionAmount: string;
  lineTaxPct: string;
  netAmount: string;
  /** The figures the cells show and the save sends. */
  grid: PurchaseGridRow;
  cell?: { key: CalcField; base: PurchaseGridRow };
  /** WP-28: the stored line this row was reopened from; its unshown values go back on save. */
  source?: Record<string, unknown>;
}

const COLUMN = {
  pcs: 'pcs',
  grossWt: 'grossWt',
  bagWt: 'bagWt',
  bagTot: 'bagTot',
  psWt: 'psWt',
  lessWt: 'otherWt',
  lossWt: 'lossWt',
  netWt: 'netWt',
  ghtPct: 'ghtPct',
  ghtWt: 'ghtWt',
  touch: 'touch',
  westPct: 'westPct',
  lessTouch: 'lessTouch',
  fineWt: 'fineWt',
  convRate: 'convRate',
  convPct: 'convPct',
  rate: 'rate',
  metalAmount: 'itemAmount',
  making: 'labourRate',
  labourAmount: 'labourAmount',
  otherAmount: 'otherAmount',
  otherRate: 'otherRate',
  otherFineWt: 'otherFine',
  mrp: 'mrp',
  totAmt: 'totalAmount',
  commissionPct: 'commissionPct',
  commissionAmount: 'commissionAmount',
  lineTaxPct: 'taxPct',
  netAmount: 'netAmount',
} as const satisfies Record<string, PurchaseGridColumn>;
type CalcField = keyof typeof COLUMN;
const FIELDS = Object.keys(COLUMN) as CalcField[];
const isCalc = (key: string): key is CalcField => key in COLUMN;

const num = (value: unknown): number => {
  const parsed = Number(String(value ?? '').trim() || 0);
  return Number.isFinite(parsed) ? parsed : 0;
};
const shown = (value: number): string => (value === 0 ? '' : String(value));
const text = (value: unknown): string => (value == null ? '' : String(value));

const EMPTY_GRID: PurchaseGridRow = {
  ...{ itCode: '', rateType: '', urdRateType: '', lType: '' },
  ...(Object.fromEntries(Object.values(COLUMN).map((column) => [column, 0])) as Record<
    PurchaseGridColumn,
    number
  >),
  was: NEW_PURCHASE_GRID_WAS,
};

export const blankPurchaseLine = (metal: 'G' | 'S' | 'O' = 'G'): PurchaseLine => ({
  ...(Object.fromEntries(FIELDS.map((key) => [key, ''])) as Record<CalcField, string>),
  itCode: '', // desktop grids start empty; a demo default posts to the wrong item
  itemFor: '',
  tagNo: '',
  metal,
  lType: '',
  tblCode: '',
  designNo: '',
  itDesc: '',
  lotNo: '',
  itmLot: '',
  // B260: a new TR_PURC row takes WthStk 'N' when the column is shown (NextDm TR_PURC.cs:6325-6334, 'Y' only for the
  // DM007NEDM registration), so a loose line stays out of MAIN_STOCK (Purc_Stk moves only 'Y', Ac_Stock.cs:140) until
  // the operator types Y. A cell cleared to blank still saves as Y (:12746-12752, purchaseBookRules.ts).
  withStock: 'N',
  labourPct: '',
  fineCutPcs: '',
  fineCutGrossWt: '',
  fineCutNetWt: '',
  fineCutFine: '',
  prCode: '',
  rateType: '',
  urdRateType: '',
  grid: EMPTY_GRID,
});

/** What the arithmetic needs besides the row; `lType` is the company's L Type for a row whose cell is blank. */
export interface PurchaseLinePolicy extends PurchaseGridPolicy {
  lType: string;
}

/** The row's text cells the arithmetic reads. */
const described = (line: PurchaseLine, row: PurchaseGridRow, policy: PurchaseLinePolicy) => ({
  ...row,
  itCode: line.itCode.trim().toUpperCase(),
  rateType: line.rateType.trim().toUpperCase(),
  urdRateType: line.urdRateType.trim().toUpperCase(),
  lType: line.lType || policy.lType,
});

/** The line with `grid` as its figures: a cell whose figure did not change keeps its text. */
function withGrid(line: PurchaseLine, grid: PurchaseGridRow, typing?: CalcField): PurchaseLine {
  const next: PurchaseLine = { ...line, grid };
  for (const key of FIELDS)
    if (key !== typing && grid[COLUMN[key]] !== num(line[key]))
      next[key] = shown(grid[COLUMN[key]]);
  return next;
}

/** One cell typed. */
export function editPurchaseLine(
  line: PurchaseLine,
  key: keyof PurchaseLine,
  value: string,
  policy: PurchaseLinePolicy,
): PurchaseLine {
  if (isCalc(key)) {
    const column = COLUMN[key];
    const base = line.cell?.key === key ? line.cell.base : line.grid;
    const typed = { ...base, [column]: purchaseGridCell(column, num(value)) };
    const grid = recalcPurchaseGridRow(described(line, typed, policy), column, policy);
    return { ...withGrid({ ...line, [key]: value }, grid, key), cell: { key, base } };
  }
  const next: PurchaseLine = { ...line, cell: undefined, [key]: value };
  if (key === 'lType') next.lType = value.trim().toUpperCase().slice(0, 1);
  if (key === 'urdRateType') next.urdRateType = value.trim().toUpperCase().slice(0, 1);
  // The pass also runs when a text cell is left; only RTyp N changes a figure by itself (:7372-7390).
  if (key === 'urdRateType')
    return withGrid(next, recalcPurchaseGridRow(described(next, next.grid, policy), null, policy));
  return next;
}

/** The cell was left: it shows the figure the arithmetic kept, and the next edit starts from here. */
export function leavePurchaseCell(line: PurchaseLine): PurchaseLine {
  if (!line.cell) return line;
  const { key } = line.cell;
  const kept = line.grid[COLUMN[key]];
  return {
    ...line,
    cell: undefined,
    [key]: num(line[key]) === kept && line[key].trim() === line[key] ? line[key] : shown(kept),
  };
}

export interface PurchaseItemDefaults {
  itCode: string;
  itName: string;
  itType: string;
  prCode: string;
  rateType: string;
  touch: number;
  west: number;
}

/**
 * The item was entered (MSG_PR's TEXT_PR_KeyDown, case 1, TR_PURC.cs:6602-6637): name, metal, product and rate type come
 * from the item; a code the row has not taken yet also clears LotNo and ItmLot and brings the item's touch and west % (a
 * zero leaves the cell alone); a per-piece item on the last row charges its labour per piece. `asked` holds the touch and
 * west cells when the item was asked for: one typed since then stands.
 */
export function applyPurchaseItem(
  line: PurchaseLine,
  item: PurchaseItemDefaults,
  asked: { touch: string; west: string; lotNo?: string; itmLot?: string },
  lastRow: boolean,
  policy: PurchaseLinePolicy,
): PurchaseLine {
  const code = item.itCode.trim();
  if (line.itCode.trim().toUpperCase() !== code.toUpperCase()) return line;
  if (line.itemFor.trim().toUpperCase() === code.toUpperCase()) return line;
  let next: PurchaseLine = {
    ...line,
    itCode: code,
    itemFor: code,
    itDesc: item.itName,
    metal: item.itType === 'S' ? 'S' : item.itType === 'O' ? 'O' : 'G',
    prCode: item.prCode,
    rateType: item.rateType,
    // U498: a lot typed while the answer was on its way is this item's.
    lotNo: line.lotNo === (asked.lotNo ?? line.lotNo) ? '' : line.lotNo,
    itmLot: line.itmLot === (asked.itmLot ?? line.itmLot) ? '' : line.itmLot,
  };
  let { grid } = next;
  if (item.touch !== 0 && line.touch === asked.touch) grid = { ...grid, touch: item.touch };
  if (item.west !== 0 && line.westPct === asked.west) grid = { ...grid, westPct: item.west };
  if (lastRow && item.rateType === 'P') {
    next = { ...next, lType: 'P' };
    grid = { ...grid, was: { ...grid.was, labourRate: 0 } };
  }
  // The desktop reads the item before the next cell opens. Here its answer can come after a rate was typed: a first item
  // charged another way prices that rate again.
  const ahead =
    !line.itemFor.trim() &&
    grid.rate !== 0 &&
    line.rateType.trim().toUpperCase() !== item.rateType.trim().toUpperCase();
  if (ahead) grid = { ...grid, was: { ...grid.was, rate: 0 } };
  // The calculation runs here only on a row that has a net weight (:6625-6628); the next cell runs it otherwise.
  if (grid.netWt > 0 || ahead)
    grid = recalcPurchaseGridRow(described(next, grid, policy), null, policy);
  const typing = line.cell?.key;
  next = withGrid(next, grid, typing);
  return typing
    ? { ...next, cell: { key: typing, base: { ...line.cell!.base, ...defaultsOf(grid) } } }
    : next;
}
const defaultsOf = (grid: PurchaseGridRow) => ({ touch: grid.touch, westPct: grid.westPct });

/** The stones' totals onto their item line (TR_PURC.cs:5942-5960): a total of zero leaves its cell alone. */
export function applyStoneTotals(
  line: PurchaseLine,
  totals: { otherAmount: number; otherWt: number },
  policy: PurchaseLinePolicy,
): PurchaseLine {
  if (totals.otherAmount === 0 && totals.otherWt === 0) return line;
  const grid = { ...line.grid };
  if (totals.otherAmount !== 0) grid.otherAmount = totals.otherAmount;
  if (totals.otherWt !== 0) grid.otherWt = totals.otherWt;
  return withGrid(
    { ...line, cell: undefined },
    recalcPurchaseGridRow(described(line, grid, policy), null, policy),
  );
}

/** A stored purchase line (GET /purchases/:vchNo `lines[]`) as a grid row: nothing is worked out until a cell changes. */
export function purchaseLineFromView(line: any): PurchaseLine {
  const desktopType = /^[GNKP]$/.test(String(line.lType ?? ''));
  const grid: PurchaseGridRow = { ...EMPTY_GRID, was: NEW_PURCHASE_GRID_WAS };
  for (const key of FIELDS) {
    const name = key === 'totAmt' ? 'totalAmount' : key;
    grid[COLUMN[key]] = num(line[name]);
  }
  // B205: a saved desktop L Type (G/N/K/P) reopens into the L Type and LRate cells; legacy web modes keep theirs.
  grid.labourRate = desktopType || line.labourType === 'per_gram' ? num(line.labourRate) : 0;
  // The writer's own net (purchaseLineNet), so a line an earlier web version saved without its commission shows what an
  // update will save.
  grid.netAmount =
    grid.mrp ||
    round(grid.itemAmount + grid.labourAmount + grid.otherAmount + grid.commissionAmount, 2);
  grid.was = storedPurchaseGridWas(grid);
  const out: PurchaseLine = {
    ...blankPurchaseLine(line.metal === 'S' ? 'S' : line.metal === 'O' ? 'O' : 'G'),
    itCode: text(line.itCode),
    itemFor: text(line.itCode),
    tagNo: text(line.tagNo),
    vchSrno: num(line.vchSrno) || undefined,
    lType: desktopType ? String(line.lType) : line.labourType === 'per_gram' ? 'N' : '',
    labourType: line.labourType,
    labourPct: text(line.labourPct),
    // The rate shown in LRate is the cell's; only a rate the grid cannot show travels here (B347).
    labourRate: grid.labourRate || line.labourRate == null ? undefined : Number(line.labourRate),
    labourFixed: line.labourFixed == null ? undefined : Number(line.labourFixed),
    silverFineWt: num(line.silverFineWt) || undefined,
    rateType: text(line.rateType),
    urdRateType: text(line.urdRateType),
    huid: text(line.huid) || undefined,
    // WP-28 (G1): the stored grid columns, so an unchanged save writes them back.
    tblCode: text(line.tblCode),
    designNo: text(line.designNo),
    itDesc: text(line.itDesc),
    lotNo: text(line.lotNo),
    itmLot: text(line.itmLot),
    withStock: text(line.withStock),
    fineCutPcs: shown(num(line.fineCutPcs)),
    fineCutGrossWt: shown(num(line.fineCutGrossWt)),
    fineCutNetWt: shown(num(line.fineCutNetWt)),
    fineCutFine: shown(num(line.fineCutFine)),
    prCode: text(line.prCode),
    grid,
    source: line,
  };
  for (const key of FIELDS) out[key] = shown(grid[COLUMN[key]]);
  // The three result cells show a stored zero, so a zero the operator saved is told from a blank.
  out.fineWt = String(grid.fineWt);
  out.metalAmount = String(grid.itemAmount);
  out.labourAmount = String(grid.labourAmount);
  return out;
}

/** The save takes a row whose net weight + net amount is not zero (TR_PURC.cs:12727); the web also needs its item. */
export const purchaseLineCounts = (line: PurchaseLine): boolean =>
  !!line.itCode.trim() && line.grid.netWt + line.grid.netAmount !== 0;

/** A row with figures and no item, which the save would leave out: the operator is told instead. */
export const purchaseLineWithoutItem = (line: PurchaseLine): boolean =>
  !line.itCode.trim() && line.grid.netWt + line.grid.netAmount !== 0;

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
    .map((l, sourceIndex) => ({ l, g: l.grid, sourceIndex }))
    .filter(({ l }) => purchaseLineCounts(l))
    .map(({ l, g, sourceIndex }) =>
      carryUnmanaged(l.source, {
        stones: stonesFor(sourceIndex),
        ...(tagsFor ? { tags: tagsFor(sourceIndex) } : {}),
        itCode: l.itCode.trim(),
        tagNo: l.tagNo || undefined,
        vchSrno: l.vchSrno,
        metal: l.metal,
        pcs: g.pcs,
        grossWt: g.grossWt,
        netWt: g.netWt,
        touch: g.touch,
        rate: g.rate,
        otherFineWt: g.otherFine || undefined,
        silverFineWt: l.silverFineWt,
        otherAmount: g.otherAmount,
        tblCode: l.tblCode || undefined,
        designNo: l.designNo || undefined,
        // Emptied, the name is saved blank (TR_PURC.cs:12700; B348); until the item has answered the server names it.
        itDesc: l.itDesc || (l.itemFor.trim() ? '' : undefined),
        lotNo: l.lotNo || undefined,
        itmLot: l.itmLot || undefined,
        withStock: l.withStock || undefined,
        bagWt: g.bagWt || undefined,
        lessWt: g.otherWt || undefined,
        lossWt: g.lossWt || undefined,
        ghtPct: g.ghtPct || undefined,
        ghtWt: g.ghtWt || undefined,
        westPct: g.westPct || undefined,
        fineWt: g.fineWt,
        labourPct: l.labourPct.trim() === '' ? undefined : num(l.labourPct),
        labourAmount: g.labourAmount,
        lessTouch: g.lessTouch || undefined,
        convRate: g.convRate || undefined,
        convPct: g.convPct || undefined,
        otherRate: g.otherRate || undefined,
        mrp: g.mrp || undefined,
        metalAmount: g.itemAmount,
        commissionPct: g.commissionPct || undefined,
        commissionAmount: g.commissionAmount || undefined,
        fineCutPcs: num(l.fineCutPcs) || undefined,
        fineCutGrossWt: num(l.fineCutGrossWt) || undefined,
        fineCutNetWt: num(l.fineCutNetWt) || undefined,
        fineCutFine: num(l.fineCutFine) || undefined,
        prCode: l.prCode || undefined,
        lineTaxPct: g.taxPct || undefined,
        rateType: l.rateType || undefined,
        urdRateType: l.urdRateType || undefined,
        huid: l.huid,
        // B205: LRate posts with the line's L Type; a blank L Type lets the server take CO_SET.LBR_TYPE (blank -> G).
        ...(g.labourRate
          ? {
              labourType: (l.lType || undefined) as 'G' | 'N' | 'K' | 'P' | undefined,
              labourRate: g.labourRate,
            }
          : l.labourType
            ? {
                labourType: (l.lType || l.labourType) as typeof l.labourType,
                labourRate: l.labourRate,
                labourFixed: l.labourFixed,
              }
            : l.lType
              ? { labourType: l.lType as 'G' | 'N' | 'K' | 'P', labourRate: l.labourRate }
              : { labourRate: l.labourRate }),
      }),
    );
}
