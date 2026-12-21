import { CORRECTIONS, type CorrectionEffect } from './stockRefreshCorrections.js';

/**
 * What the Stock check covers of the desktop's Stock button, and what it leaves out (WP-D3, G47; WP-D3F, G109).
 *
 * The button (`btnStock_Click`, `MS_UPDATE.cs:2671-3047`) first CORRECTS fields of the voucher lines, then deletes
 * MAIN_STOCK, LOT_DETL, DM_DATA and DM_KR_DATA and REBUILDS them through 74 `Ac_Stock` builders (`STOCK_BUILDERS`, in
 * call order). The check reads every builder of a voucher type the Lite edition makes (`stockRefreshLite.ts`) and
 * makes the corrections first (`stockRefreshCorrections.ts`). The builders of the other voucher types (karigar,
 * labour, loans, manufacturing, ...) are listed here, with their desktop lines, as not checked. This module is that
 * statement as data: the screen lists what is not checked, and `stockRefreshCoverage.test.ts` reads the desktop source
 * to prove the list is complete (an omitted builder, statement or correction fails it) and that every claim is true of
 * the source it cites, including that no builder listed as not checked reads a Lite voucher type.
 *
 * Nothing here reads or writes the database.
 */

/** `checked`: its statements are in a stock area. `not-lite`: it reads only voucher types the Lite edition does not make. */
export type BuilderCoverage = 'checked' | 'not-lite';
export type BuilderTable = 'MAIN_STOCK' | 'LOT_DETL' | 'DM_DATA';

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
  /** The table its INSERTs fill (a karigar design builder also fills DM_KR_DATA). */
  table: BuilderTable;
  /** The stock area that holds its statements, when checked. */
  area?: string;
}

type Row = readonly [
  name: string,
  call: number,
  line: number,
  coverage: BuilderCoverage,
  title: string,
  table: BuilderTable,
  area?: string,
];

const ROWS: readonly Row[] = [
  ['PrKr_Lot', 2900, 622, 'checked', 'Lots of purchases', 'LOT_DETL', 'purchase'],
  ['Itm_Mfg_Lot', 2901, 630, 'not-lite', 'Lots of manufactured items', 'LOT_DETL'],
  ['TagGen_Lot', 2902, 636, 'checked', 'Lots of generated tags', 'LOT_DETL', 'tag-opening'],
  ['StkAdj_Lot', 2903, 642, 'checked', 'Lots of stock adjustments', 'LOT_DETL', 'tag-cancel'],
  [
    'Dm_Itm_Opbl_Detl',
    2904,
    734,
    'checked',
    'Stones of the item opening',
    'DM_DATA',
    'item-opening',
  ],
  ['Dm_Tag_Detl', 2909, 740, 'checked', 'Stones of opening tags', 'DM_DATA', 'tag-opening'],
  ['Dm_Out_Detl', 2911, 746, 'not-lite', 'Stones of stock out', 'DM_DATA'],
  ['Dm_KrIsu_Detl', 2913, 752, 'not-lite', 'Stones of karigar issues', 'DM_DATA'],
  [
    'Dm_PrRtn_Detl',
    2915,
    774,
    'checked',
    'Stones of purchase returns',
    'DM_DATA',
    'purchase-return',
  ],
  ['Dm_Purc_Detl', 2917, 780, 'checked', 'Stones of purchases', 'DM_DATA', 'purchase'],
  ['Dm_KrRec_Detl', 2919, 788, 'not-lite', 'Stones of karigar receipts', 'DM_DATA'],
  ['Dm_Sale_Detl', 2921, 798, 'checked', 'Stones of sales', 'DM_DATA', 'sales'],
  [
    'Dm_Sale_Return_Detl',
    2923,
    804,
    'checked',
    'Stones of sales returns',
    'DM_DATA',
    'sales-return',
  ],
  ['Dm_Sale_Lbr_Detl', 2925, 812, 'not-lite', 'Stones of labour sales', 'DM_DATA'],
  ['Dm_Sale_eInv_Detl', 2927, 818, 'not-lite', 'Stones of e-invoice sales', 'DM_DATA'],
  ['Dm_Tag_Cancel_Detl', 2929, 824, 'checked', 'Stones of tag cancels', 'DM_DATA', 'tag-cancel'],
  ['Dm_Tag_Split_Detl', 2931, 841, 'not-lite', 'Stones of tag splits', 'DM_DATA'],
  ['Dm_Tag_WtDiff_Detl', 2933, 849, 'not-lite', 'Stones of tag weight changes', 'DM_DATA'],
  [
    'Dm_Wh_Tour_Sale_Detl',
    2935,
    857,
    'checked',
    'Stones of wholesale and tour sales',
    'DM_DATA',
    'wholesale',
  ],
  ['Dm_Vp_Sale_Sale_Detl', 2937, 869, 'not-lite', 'Stones of VP parcels', 'DM_DATA'],
  ['Dm_Wh_Rtn_Sale_Detl', 2939, 863, 'not-lite', 'Stones of wholesale returns', 'DM_DATA'],
  ['Dm_Item_Sl_Detl', 2941, 875, 'not-lite', 'Stones of item sales', 'DM_DATA'],
  ['Dm_Item_Pr_Detl', 2943, 881, 'not-lite', 'Stones of item purchases', 'DM_DATA'],
  ['Dm_Counter_Trfr_Detl', 2945, 830, 'not-lite', 'Stones of counter transfers', 'DM_DATA'],
  ['Dm_Apr_Trfr_Detl', 2947, 887, 'checked', 'Stones of approvals', 'DM_DATA', 'approval'],
  ['Itm_Opbl_Stk', 2949, 11, 'checked', 'Item Opening', 'MAIN_STOCK', 'item-opening'],
  ['Tag_Opbl_Stk', 2951, 22, 'checked', 'Tag Opening', 'MAIN_STOCK', 'tag-opening'],
  ['Tag_Can_Stk', 2953, 48, 'checked', 'Tag Cancel and Stock Adjust', 'MAIN_STOCK', 'tag-cancel'],
  ['Apr_Isu_Stk', 2955, 60, 'checked', 'Approval issue', 'MAIN_STOCK', 'approval'],
  ['Apr_Rtn_Stk', 2957, 73, 'checked', 'Approval return', 'MAIN_STOCK', 'approval'],
  ['Order_Stk', 2959, 86, 'checked', 'Sales Order', 'MAIN_STOCK', 'sales-order'],
  ['Sale_Stk', 2961, 98, 'checked', 'Sales', 'MAIN_STOCK', 'sales'],
  ['Purc_Stk', 2963, 134, 'checked', 'Purchase', 'MAIN_STOCK', 'purchase'],
  ['Wh_Sale_Stk', 2965, 146, 'checked', 'Wholesale', 'MAIN_STOCK', 'wholesale'],
  ['Kr_Isu_Stk', 2967, 189, 'not-lite', 'Karigar issue', 'MAIN_STOCK'],
  ['Kr_Rec_Stk', 2969, 199, 'not-lite', 'Karigar receipt', 'MAIN_STOCK'],
  ['Tag_Wt_Diff_Stk', 2971, 211, 'not-lite', 'Tag weight change', 'MAIN_STOCK'],
  ['Labour_Stk', 2973, 225, 'not-lite', 'Labour work', 'MAIN_STOCK'],
  ['SaleReturn_Stk', 2975, 239, 'checked', 'Sales Return', 'MAIN_STOCK', 'sales-return'],
  ['OldSale_Stock', 2977, 251, 'not-lite', 'Old item sales', 'MAIN_STOCK'],
  ['Loan_Rec_Stk', 2979, 295, 'not-lite', 'Loan received', 'MAIN_STOCK'],
  ['Loan_Int_Stk', 2981, 305, 'not-lite', 'Loan interest', 'MAIN_STOCK'],
  ['Loan_Isu_Stk', 2983, 315, 'not-lite', 'Loan issue', 'MAIN_STOCK'],
  ['Purc_Rtn_Stk', 2985, 325, 'checked', 'Purchase Return', 'MAIN_STOCK', 'purchase-return'],
  ['Consi_Rec_Stk', 2987, 335, 'not-lite', 'Consignment receipt', 'MAIN_STOCK'],
  ['Consi_Isu_Stk', 2989, 347, 'not-lite', 'Consignment issue', 'MAIN_STOCK'],
  ['OutWord_Stk', 2991, 357, 'not-lite', 'Stock out', 'MAIN_STOCK'],
  ['InWord_Stk', 2993, 367, 'not-lite', 'Stock in', 'MAIN_STOCK'],
  ['EInvoice_Stk', 2995, 383, 'not-lite', 'E-invoice', 'MAIN_STOCK'],
  ['Jdt_Stk', 2997, 393, 'not-lite', 'Job work (chediya, fitting, para)', 'MAIN_STOCK'],
  ['Dhrn_Isu_Stk', 2999, 265, 'not-lite', 'Dhiran issue', 'MAIN_STOCK'],
  ['Dhrn_Int_Stk', 3001, 275, 'not-lite', 'Dhiran interest', 'MAIN_STOCK'],
  ['Dhrn_Rec_Stk', 3003, 285, 'not-lite', 'Dhiran receipt', 'MAIN_STOCK'],
  ['Tag_Split_Stk', 3005, 403, 'not-lite', 'Tag split', 'MAIN_STOCK'],
  ['Mlting_Stk', 3007, 415, 'not-lite', 'Melting', 'MAIN_STOCK'],
  ['Tag_Counter_trfr_Stk', 3009, 543, 'not-lite', 'Counter transfer', 'MAIN_STOCK'],
  ['Fine_CUT_Stk', 3011, 558, 'not-lite', 'Fine purchase and sale', 'MAIN_STOCK'],
  ['Mfg_Ght_Stk', 3013, 435, 'not-lite', 'Manufacturing: ghat', 'MAIN_STOCK'],
  ['Mfg_Stk', 3015, 448, 'not-lite', 'Manufacturing', 'MAIN_STOCK'],
  ['Mfg_DM_Stk_Less', 3017, 461, 'not-lite', 'Manufacturing: stones issued', 'MAIN_STOCK'],
  ['Mfg_DM_Stk_Add', 3019, 496, 'not-lite', 'Manufacturing: stones received', 'MAIN_STOCK'],
  [
    'Mfg_Isu_Rec_Stk',
    3021,
    512,
    'not-lite',
    'Manufacturing: design issue and receipt',
    'MAIN_STOCK',
  ],
  ['Bill_to_Bill_Stk', 3023, 568, 'not-lite', 'Bill-to-bill receipt', 'MAIN_STOCK'],
  ['Tour_Isu_Stk', 3025, 578, 'not-lite', 'Tour issue', 'MAIN_STOCK'],
  ['Tour_Rtn_Stk', 3027, 588, 'not-lite', 'Tour return', 'MAIN_STOCK'],
  ['Item_Lot_Stk', 3029, 36, 'not-lite', 'Lot-tracked items', 'MAIN_STOCK'],
  ['Ord_Adj_Stk', 3031, 610, 'checked', 'Order Cancel', 'MAIN_STOCK', 'order-cancel'],
  ['Wh_Sale_Rtn_Stk', 3033, 176, 'not-lite', 'Wholesale return', 'MAIN_STOCK'],
  [
    'Mfg_Stk_Rec_With_Ord',
    3035,
    598,
    'not-lite',
    'Manufacturing: receipt with order',
    'MAIN_STOCK',
  ],
  ['Item_Sl_Stk', 3037, 648, 'not-lite', 'Item sales', 'MAIN_STOCK'],
  ['Item_Pr_Stk', 3039, 658, 'not-lite', 'Item purchase', 'MAIN_STOCK'],
  [
    'Mfg_Itm_Isu_Rec_Stk',
    3041,
    668,
    'not-lite',
    'Manufacturing: item issue and receipt',
    'MAIN_STOCK',
  ],
  ['Fan_OutWord_Stk', 3043, 760, 'not-lite', 'Fan stock out', 'MAIN_STOCK'],
  ['Fan_InWord_Stk', 3045, 766, 'not-lite', 'Fan stock in', 'MAIN_STOCK'],
];

/** Every `Ac_Stock` builder the desktop's Stock button calls, in call order. */
export const STOCK_BUILDERS: readonly StockBuilder[] = ROWS.map(
  ([name, call, line, coverage, title, table, area]) => ({
    name,
    call,
    line,
    coverage,
    title,
    table,
    ...(area ? { area } : {}),
  }),
);

/**
 * INSERT statements of a CHECKED builder that the check has no statement for, by `Ac_Stock.cs` line: each reads only a
 * voucher type the Lite edition does not make. The test proves a checked builder has no other statement left out.
 */
export const UNCHECKED_STATEMENTS = [
  { builder: 'Tag_Can_Stk', lines: [57], title: 'Tag transfers (the transferred item coming in)' },
  { builder: 'Wh_Sale_Stk', lines: [165], title: 'Tour sales' },
  { builder: 'PrKr_Lot', lines: [627], title: 'Lots of karigar receipts' },
] as const;

/**
 * The voucher types (`MAIN_BOOK`) a checked builder also reads that no Lite menu opens. The check leaves those rows out
 * (a company of the Lite edition has none); the test proves each list against the desktop's WHERE.
 */
export const OTHER_BOOKS = [
  { builder: 'Tag_Opbl_Stk', books: ['JDTR TAG', 'MFG TAG'] },
  { builder: 'Tag_Can_Stk', books: ['TAG TRFR'] },
  { builder: 'Order_Stk', books: ['TOUR ORDER'] },
  { builder: 'Sale_Stk', books: ['B2B SALES'] },
  { builder: 'Purc_Stk', books: ['B2B PURC', 'TAG PURCHASE'] },
  { builder: 'Wh_Sale_Stk', books: ['BUL WH SALE', 'RATE CUT', 'TOUR SALES', 'VP PARCEL'] },
  { builder: 'PrKr_Lot', books: ['B2B PURC'] },
  { builder: 'Dm_Tag_Detl', books: ['JDTR TAG'] },
  { builder: 'Dm_Purc_Detl', books: ['B2B PURC', 'TAG PURCHASE'] },
  { builder: 'Dm_Sale_Detl', books: ['B2B SALES'] },
  { builder: 'Dm_Wh_Tour_Sale_Detl', books: ['TOUR SALES'] },
] as const;

/**
 * A change the desktop makes to the voucher lines before it rebuilds (or, last, to the stock rows it just built), by
 * group. `lines` are the `MS_UPDATE.cs` lines of its UPDATE statements; the test proves they are exactly the UPDATE
 * statements of the button, and `CORRECTIONS` says what the check does with each.
 */
export interface PreRefreshGroup {
  id: string;
  /** What the operator reads. */
  title: string;
  lines: readonly number[];
}

export const PRE_REFRESH: readonly PreRefreshGroup[] = [
  {
    id: 'fine-weight',
    title: 'Fine weight of tags and of their sales return lines',
    lines: [2695, 2697],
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
  { id: 'one-customer', title: 'Steps for single registered customers', lines: [2817, 2840, 2841] },
  {
    id: 'after-rebuild',
    title: 'After the rebuild: data type, table code, size and design number of stock rows',
    lines: [2826, 2829, 2830, 3047],
  },
];

export interface StockCoverage {
  builders: { total: number; checked: number; notLite: number };
  /** The steps the check does not read: voucher types the Lite edition does not make (desktop lines in the payload). */
  notLite: Array<{ title: string; desktop: string }>;
  /** The other voucher types a checked builder reads, which no Lite menu opens and the check leaves out. */
  otherBooks: Array<{ title: string; desktop: string }>;
  /** The corrections the desktop makes first, by group, and what the check does with them. */
  corrections: {
    total: number;
    effects: Record<CorrectionEffect, number>;
    groups: Array<{
      id: string;
      title: string;
      statements: number;
      effects: Partial<Record<CorrectionEffect, number>>;
    }>;
  };
}

const effectOf = new Map(CORRECTIONS.map((c) => [c.line, c.effect]));

/** The coverage statement the Stock check carries on every result. */
export function stockCoverage(): StockCoverage {
  const checked = STOCK_BUILDERS.filter((b) => b.coverage === 'checked').length;
  const effects = Object.fromEntries(
    (
      [
        'applied',
        'unverified',
        'no-stock',
        'not-lite',
        'edition',
        'vendor',
        'never-run',
        'unified-only',
      ] as const
    ).map((e) => [e, CORRECTIONS.filter((c) => c.effect === e).length]),
  ) as Record<CorrectionEffect, number>;
  return {
    builders: {
      total: STOCK_BUILDERS.length,
      checked,
      notLite: STOCK_BUILDERS.length - checked,
    },
    notLite: [
      ...STOCK_BUILDERS.filter((b) => b.coverage === 'not-lite').map((b) => ({
        title: b.title,
        desktop: `Ac_Stock.${b.name} (Ac_Stock.cs:${b.line}, called at MS_UPDATE.cs:${b.call})`,
      })),
      ...UNCHECKED_STATEMENTS.map((u) => ({
        title: u.title,
        desktop: `Ac_Stock.${u.builder} (Ac_Stock.cs:${u.lines.join(', :')})`,
      })),
    ],
    otherBooks: OTHER_BOOKS.map((o) => ({
      title: `${STOCK_BUILDERS.find((b) => b.name === o.builder)?.title ?? o.builder}: ${o.books.join(', ')}`,
      desktop: `Ac_Stock.${o.builder}: ${o.books.join(', ')}`,
    })),
    corrections: {
      total: CORRECTIONS.length,
      effects,
      groups: PRE_REFRESH.map((g) => {
        const counts: Partial<Record<CorrectionEffect, number>> = {};
        for (const line of g.lines) {
          const effect = effectOf.get(line);
          if (effect) counts[effect] = (counts[effect] ?? 0) + 1;
        }
        return { id: g.id, title: g.title, statements: g.lines.length, effects: counts };
      }),
    },
  };
}
