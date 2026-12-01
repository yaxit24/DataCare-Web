/**
 * What the Stock check covers of the desktop's Stock button, and what it leaves out (WP-D3, G47).
 *
 * The button (`btnStock_Click`, `MS_UPDATE.cs:2671-3047`) first CORRECTS fields of the source rows (`PRE_REFRESH`), then
 * deletes MAIN_STOCK, LOT_DETL, DM_DATA and DM_KR_DATA and REBUILDS them through 74 `Ac_Stock` builders
 * (`STOCK_BUILDERS`, in call order). The check reads 13 of the 49 builders that write MAIN_STOCK and applies none of the
 * corrections, so a clean result is never a clean bill for the whole refresh. This module is that statement as data: the
 * screen lists what is not checked, and `stockRefreshCoverage.test.ts` reads the desktop source to prove the list is
 * complete (an omitted builder or a new correction fails it) and that every claim is true of the source it cites.
 *
 * Nothing here reads or writes the database.
 */

/**
 * `checked`: the builder's statements are in a stock area (`stockRefreshSpecs.ts`).
 * `derived-table`: it fills LOT_DETL, DM_DATA or DM_KR_DATA, tables the check does not rebuild.
 * `not-built`: it writes MAIN_STOCK for a voucher family the check has no statements for yet.
 */
export type BuilderCoverage = 'checked' | 'derived-table' | 'not-built';

export interface StockBuilder {
  /** The desktop method, `Ac_Stock.<name>`. */
  name: string;
  /** `MS_UPDATE.cs` line that calls it. */
  call: number;
  /** `Ac_Stock.cs` line where its method starts. */
  line: number;
  coverage: BuilderCoverage;
  /** What the operator calls the vouchers it builds from. */
  title: string;
  /** The stock area that holds its statements, when checked. */
  area?: string;
  /** The table it fills, when it does not write MAIN_STOCK. */
  table?: 'LOT_DETL' | 'DM_DATA' | 'DM_KR_DATA';
}

type Row = readonly [
  name: string,
  call: number,
  line: number,
  coverage: BuilderCoverage,
  title: string,
  where?: string,
];

const ROWS: readonly Row[] = [
  ['PrKr_Lot', 2900, 622, 'derived-table', 'Lots of purchases and karigar receipts', 'LOT_DETL'],
  ['Itm_Mfg_Lot', 2901, 630, 'derived-table', 'Lots of manufactured items', 'LOT_DETL'],
  ['TagGen_Lot', 2902, 636, 'derived-table', 'Lots of generated tags', 'LOT_DETL'],
  ['StkAdj_Lot', 2903, 642, 'derived-table', 'Lots of stock adjustments', 'LOT_DETL'],
  ['Dm_Itm_Opbl_Detl', 2904, 734, 'derived-table', 'Design movement: item opening', 'DM_DATA'],
  ['Dm_Tag_Detl', 2909, 740, 'derived-table', 'Design movement: tags', 'DM_DATA'],
  ['Dm_Out_Detl', 2911, 746, 'derived-table', 'Design movement: stock out', 'DM_DATA'],
  ['Dm_KrIsu_Detl', 2913, 752, 'derived-table', 'Design movement: karigar issue', 'DM_KR_DATA'],
  ['Dm_PrRtn_Detl', 2915, 774, 'derived-table', 'Design movement: purchase return', 'DM_DATA'],
  ['Dm_Purc_Detl', 2917, 780, 'derived-table', 'Design movement: purchase', 'DM_DATA'],
  ['Dm_KrRec_Detl', 2919, 788, 'derived-table', 'Design movement: karigar receipt', 'DM_KR_DATA'],
  ['Dm_Sale_Detl', 2921, 798, 'derived-table', 'Design movement: sales', 'DM_DATA'],
  ['Dm_Sale_Return_Detl', 2923, 804, 'derived-table', 'Design movement: sales return', 'DM_DATA'],
  ['Dm_Sale_Lbr_Detl', 2925, 812, 'derived-table', 'Design movement: labour sales', 'DM_DATA'],
  ['Dm_Sale_eInv_Detl', 2927, 818, 'derived-table', 'Design movement: e-invoice sales', 'DM_DATA'],
  ['Dm_Tag_Cancel_Detl', 2929, 824, 'derived-table', 'Design movement: tag cancel', 'DM_DATA'],
  ['Dm_Tag_Split_Detl', 2931, 841, 'derived-table', 'Design movement: tag split', 'DM_DATA'],
  [
    'Dm_Tag_WtDiff_Detl',
    2933,
    849,
    'derived-table',
    'Design movement: tag weight change',
    'DM_DATA',
  ],
  [
    'Dm_Wh_Tour_Sale_Detl',
    2935,
    857,
    'derived-table',
    'Design movement: wholesale and tour sales',
    'DM_DATA',
  ],
  ['Dm_Vp_Sale_Sale_Detl', 2937, 869, 'derived-table', 'Design movement: VP parcel', 'DM_DATA'],
  [
    'Dm_Wh_Rtn_Sale_Detl',
    2939,
    863,
    'derived-table',
    'Design movement: wholesale return',
    'DM_DATA',
  ],
  ['Dm_Item_Sl_Detl', 2941, 875, 'derived-table', 'Design movement: item sales', 'DM_DATA'],
  ['Dm_Item_Pr_Detl', 2943, 881, 'derived-table', 'Design movement: item purchase', 'DM_DATA'],
  [
    'Dm_Counter_Trfr_Detl',
    2945,
    830,
    'derived-table',
    'Design movement: counter transfer',
    'DM_DATA',
  ],
  ['Dm_Apr_Trfr_Detl', 2947, 887, 'derived-table', 'Design movement: approval', 'DM_DATA'],
  ['Itm_Opbl_Stk', 2949, 11, 'checked', 'Item Opening', 'item-opening'],
  ['Tag_Opbl_Stk', 2951, 22, 'checked', 'Tag Opening', 'tag-opening'],
  ['Tag_Can_Stk', 2953, 48, 'checked', 'Tag Cancel and Stock Adjust', 'tag-cancel'],
  ['Apr_Isu_Stk', 2955, 60, 'checked', 'Approval issue', 'approval'],
  ['Apr_Rtn_Stk', 2957, 73, 'checked', 'Approval return', 'approval'],
  ['Order_Stk', 2959, 86, 'checked', 'Sales Order', 'sales-order'],
  ['Sale_Stk', 2961, 98, 'checked', 'Sales', 'sales'],
  ['Purc_Stk', 2963, 134, 'checked', 'Purchase', 'purchase'],
  ['Wh_Sale_Stk', 2965, 146, 'checked', 'Wholesale', 'wholesale'],
  ['Kr_Isu_Stk', 2967, 189, 'not-built', 'Karigar issue'],
  ['Kr_Rec_Stk', 2969, 199, 'not-built', 'Karigar receipt'],
  ['Tag_Wt_Diff_Stk', 2971, 211, 'not-built', 'Tag weight change'],
  ['Labour_Stk', 2973, 225, 'not-built', 'Labour work'],
  ['SaleReturn_Stk', 2975, 239, 'checked', 'Sales Return', 'sales-return'],
  ['OldSale_Stock', 2977, 251, 'not-built', 'Old item sales'],
  ['Loan_Rec_Stk', 2979, 295, 'not-built', 'Loan received'],
  ['Loan_Int_Stk', 2981, 305, 'not-built', 'Loan interest'],
  ['Loan_Isu_Stk', 2983, 315, 'not-built', 'Loan issue'],
  ['Purc_Rtn_Stk', 2985, 325, 'checked', 'Purchase Return', 'purchase-return'],
  ['Consi_Rec_Stk', 2987, 335, 'not-built', 'Consignment receipt'],
  ['Consi_Isu_Stk', 2989, 347, 'not-built', 'Consignment issue'],
  ['OutWord_Stk', 2991, 357, 'not-built', 'Stock out'],
  ['InWord_Stk', 2993, 367, 'not-built', 'Stock in'],
  ['EInvoice_Stk', 2995, 383, 'not-built', 'E-invoice'],
  ['Jdt_Stk', 2997, 393, 'not-built', 'Job work (chediya, fitting, para)'],
  ['Dhrn_Isu_Stk', 2999, 265, 'not-built', 'Dhiran issue'],
  ['Dhrn_Int_Stk', 3001, 275, 'not-built', 'Dhiran interest'],
  ['Dhrn_Rec_Stk', 3003, 285, 'not-built', 'Dhiran receipt'],
  ['Tag_Split_Stk', 3005, 403, 'not-built', 'Tag split'],
  ['Mlting_Stk', 3007, 415, 'not-built', 'Melting'],
  ['Tag_Counter_trfr_Stk', 3009, 543, 'not-built', 'Counter transfer'],
  ['Fine_CUT_Stk', 3011, 558, 'not-built', 'Fine purchase and sale'],
  ['Mfg_Ght_Stk', 3013, 435, 'not-built', 'Manufacturing: ghat'],
  ['Mfg_Stk', 3015, 448, 'not-built', 'Manufacturing'],
  ['Mfg_DM_Stk_Less', 3017, 461, 'not-built', 'Manufacturing: stones issued'],
  ['Mfg_DM_Stk_Add', 3019, 496, 'not-built', 'Manufacturing: stones received'],
  ['Mfg_Isu_Rec_Stk', 3021, 512, 'not-built', 'Manufacturing: design issue and receipt'],
  ['Bill_to_Bill_Stk', 3023, 568, 'not-built', 'Bill-to-bill receipt'],
  ['Tour_Isu_Stk', 3025, 578, 'not-built', 'Tour issue'],
  ['Tour_Rtn_Stk', 3027, 588, 'not-built', 'Tour return'],
  ['Item_Lot_Stk', 3029, 36, 'not-built', 'Lot-tracked items'],
  ['Ord_Adj_Stk', 3031, 610, 'checked', 'Order Cancel', 'order-cancel'],
  ['Wh_Sale_Rtn_Stk', 3033, 176, 'checked', 'Wholesale Return', 'wholesale-return'],
  ['Mfg_Stk_Rec_With_Ord', 3035, 598, 'not-built', 'Manufacturing: receipt with order'],
  ['Item_Sl_Stk', 3037, 648, 'not-built', 'Item sales'],
  ['Item_Pr_Stk', 3039, 658, 'not-built', 'Item purchase'],
  ['Mfg_Itm_Isu_Rec_Stk', 3041, 668, 'not-built', 'Manufacturing: item issue and receipt'],
  ['Fan_OutWord_Stk', 3043, 760, 'not-built', 'Fan stock out'],
  ['Fan_InWord_Stk', 3045, 766, 'not-built', 'Fan stock in'],
];

/** Every `Ac_Stock` builder the desktop's Stock button calls, in call order. */
export const STOCK_BUILDERS: readonly StockBuilder[] = ROWS.map(
  ([name, call, line, coverage, title, where]) => ({
    name,
    call,
    line,
    coverage,
    title,
    ...(coverage === 'checked' ? { area: where } : {}),
    ...(coverage === 'derived-table' ? { table: where as StockBuilder['table'] } : {}),
  }),
);

/**
 * INSERT statements of a CHECKED builder that the check has no statement for, by `Ac_Stock.cs` line. The test proves a
 * checked builder has no other statement left out.
 */
export const UNCHECKED_STATEMENTS = [
  {
    builder: 'Sale_Stk',
    lines: [107, 109],
    title: 'Sales of a company of type P (the web has no such sale)',
  },
] as const;

/**
 * A change the desktop makes to the SOURCE rows before it rebuilds (or, last, to the stock rows it just built). The check
 * reads the rows as they are stored and applies none of these, so the stock it expects can differ from the stock the
 * desktop would write wherever one of them would have changed a source value. `lines` are the `MS_UPDATE.cs` lines of
 * its UPDATE statements; the test proves they are exactly the UPDATE statements of the button.
 */
export interface PreRefreshGroup {
  id: string;
  /** What the operator reads. */
  title: string;
  lines: readonly number[];
  /** The preview already lists the rows this would change (missing fine weights); it still does not apply it. */
  listed?: boolean;
}

export const PRE_REFRESH: readonly PreRefreshGroup[] = [
  {
    id: 'fine-weight',
    title: 'Fine weight of tags and of their sales return lines',
    lines: [2695, 2697],
    listed: true,
  },
  {
    id: 'tag-number',
    title: 'Tag serial and tag number',
    lines: [2704, 2705, 2708, 2712, 2876, 2883, 2886, 2892],
  },
  {
    id: 'karigar-weight',
    title: 'Karigar weight, touch and fine of tags and sale lines',
    lines: [2715, 2721, 2726, 2728],
  },
  {
    id: 'data-type',
    title: 'Data type of tags',
    lines: [2732, 2734, 2736, 2738, 2740, 2742, 2746],
  },
  {
    id: 'blank-values',
    title: 'Blank tag numbers and flags',
    lines: [2745, 2747, 2748, 2749, 2750, 2751, 2752, 2814],
  },
  {
    id: 'serial',
    title: 'Tag serial of rows that have none',
    lines: [2760, 2761, 2765, 2780, 2781, 2782, 2783, 2784, 2785, 2898],
  },
  {
    id: 'approval-flags',
    title: 'Approval flags',
    lines: [2791, 2793, 2795, 2797, 2799, 2801, 2803, 2805],
  },
  {
    id: 'sale-tag-weight',
    title: 'Tag weights of sale lines (stock view New)',
    lines: [2809, 2811],
  },
  { id: 'table-code', title: 'Table code of sale lines', lines: [2896] },
  {
    id: 'one-customer',
    title: 'Steps for single registered customers',
    lines: [2817, 2840, 2841],
  },
  {
    id: 'after-rebuild',
    title: 'After the rebuild: data type, size and design number of stock rows',
    lines: [2826, 2829, 2830],
  },
];

export interface StockCoverage {
  builders: { total: number; checked: number; notChecked: number };
  /** Builders the check does not read, grouped by why. */
  notChecked: Array<{
    title: string;
    reason: Exclude<BuilderCoverage, 'checked'> | 'branch';
    table?: string;
  }>;
  /** Changes the desktop makes first, none of which the check applies. */
  preRefresh: Array<{ id: string; title: string; statements: number; listed: boolean }>;
}

/** The coverage statement the Stock check carries on every result. */
export function stockCoverage(): StockCoverage {
  const checked = STOCK_BUILDERS.filter((b) => b.coverage === 'checked').length;
  return {
    builders: {
      total: STOCK_BUILDERS.length,
      checked,
      notChecked: STOCK_BUILDERS.length - checked,
    },
    notChecked: [
      ...STOCK_BUILDERS.filter((b) => b.coverage !== 'checked').map((b) => ({
        title: b.title,
        reason: b.coverage as Exclude<BuilderCoverage, 'checked'>,
        ...(b.table ? { table: b.table } : {}),
      })),
      ...UNCHECKED_STATEMENTS.map((u) => ({ title: u.title, reason: 'branch' as const })),
    ],
    preRefresh: PRE_REFRESH.map((g) => ({
      id: g.id,
      title: g.title,
      statements: g.lines.length,
      listed: Boolean(g.listed),
    })),
  };
}
