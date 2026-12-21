import { csvCell } from './reportCsv.js';

/**
 * Tag Stock (desktop RP_TAG) grid columns per mode. One definition feeds the screen, the CSV and the Excel
 * export, so the three can never disagree. Headers are the desktop column names; the order is the order of the
 * visible columns after DGV_FILL hides CoCode, Book, BookName, AcCode and Remark (RP_TAG.cs:4825-4840).
 */
import { round } from '@datacare/core';

export type TagStockTab = 'in' | 'out' | 'stock' | 'mrp' | 'apr' | 'all';
export type TagStockView = 'tag' | 'item' | 'product';
/** int = plain count, wt = {0:n3}, amt = {0:n0}, text and date are left as stored. */
export type TagStockColumnKind = 'text' | 'date' | 'int' | 'wt' | 'amt';
export interface TagStockColumn {
  key: string;
  header: string;
  kind: TagStockColumnKind;
  /** Summed in the footer (RP_TAG.cs:4916-4976 Summary.Add). */
  total?: boolean;
}

/**
 * The caption the desktop grid prints for a SELECT alias (U271): the DevExpress grid splits a camel-case field name
 * into words, so `VchTyp` shows as `Vch Typ`, `NetWt` as `Net Wt`, `LcCode` as `Lc Code`; an all-lowercase tail stays
 * whole (`Grwt`, `Lbrprc`). Evidence: Tag Stock In Tag / Stock Tag and the HuId grid on the Lite desktop
 * (WIN2-QA-3 Q5-03, `Q-tag-in-tag2-after-desk.png`, `C7-huid-stocktag-year-desk.png`). Screen, CSV, Excel and the
 * grid print all read this header.
 */
export const gridCaption = (alias: string): string => alias.replace(/([a-z])([A-Z])/g, '$1 $2');

const c = (
  key: string,
  header: string,
  kind: TagStockColumnKind = 'text',
  total = false,
): TagStockColumn => ({
  key,
  header: gridCaption(header),
  kind,
  ...(total ? { total } : {}),
});
const COL = {
  lcCode: c('lcCode', 'LcCode'),
  vchType: c('vchType', 'VchTyp'),
  vchNo: c('vchNo', 'VchNo'),
  vchDate: c('vchDate', 'VchDate', 'date'),
  day: c('day', 'Day', 'int'),
  tagNo: c('tagNo', 'TagNo'),
  itCode: c('itCode', 'ItCode'),
  counter: c('counter', 'Counter'),
  design: c('design', 'Design'),
  style: c('style', 'Style'),
  size: c('size', 'Size'),
  qty: c('qty', 'Qty', 'int', true),
  pcs: c('pcs', 'Pcs', 'int', true),
  grossWt: c('grossWt', 'Grwt', 'wt', true),
  netWt: c('netWt', 'NetWt', 'wt', true),
  lbrRate: c('lbrRate', 'LbrRate', 'amt'),
  lbrPrc: c('lbrPrc', 'Lbrprc', 'wt'),
  lbrAmt: c('lbrAmt', 'LbrAmt', 'amt', true),
  othAmt: c('othAmt', 'OthAmt', 'amt', true),
  prCost: c('prCost', 'PrCost', 'amt', true),
  mrp: c('mrp', 'Mrp', 'amt', true),
  krName: c('krName', 'KrName'),
  tagId: c('tagId', 'TagId', 'int'),
  safeName: c('safeName', 'SafeName'),
  sign: c('sign', 'Sign'),
  empIsu: c('empIsu', 'EmpIsu'),
  partyName: c('partyName', 'PartyName'),
  empName: c('empName', 'EmpName'),
};

export function tagStockColumns(
  tab: TagStockTab,
  view: TagStockView = 'tag',
  aprKind: 'party' | 'employee' = 'party',
  otherItems = false,
): TagStockColumn[] {
  // Tag Summ and Product Stk (U151): the grid binds the query's own aliases, ItCode (90) and Name (250), then Qty, Pcs,
  // Grwt, NetWt; IT_TYPE is hidden (NextDm RP_TAG.cs:8311-8346). Product Stk's ItCode is the PR_CODE (:8180).
  if (view === 'item' || view === 'product')
    return [c('key', 'ItCode'), c('name', 'Name'), COL.qty, COL.pcs, COL.grossWt, COL.netWt];
  const k = COL;
  if (tab === 'stock' || tab === 'mrp')
    return [
      k.lcCode,
      k.vchType,
      k.vchNo,
      k.vchDate,
      k.day,
      k.tagNo,
      k.itCode,
      k.counter,
      k.design,
      k.style,
      k.size,
      k.qty,
      k.pcs,
      k.grossWt,
      k.netWt,
      k.lbrRate,
      k.lbrPrc,
      k.lbrAmt,
      k.othAmt,
      k.prCost,
      k.mrp,
      k.krName,
      k.tagId,
      k.safeName,
    ];
  if (tab === 'in')
    return [
      k.vchType,
      k.vchNo,
      k.vchDate,
      k.day,
      k.tagNo,
      k.itCode,
      k.counter,
      k.design,
      k.style,
      k.size,
      k.qty,
      k.pcs,
      k.grossWt,
      k.netWt,
      k.lbrPrc,
      k.lbrRate,
      k.lbrAmt,
      k.othAmt,
      k.prCost,
      k.mrp,
      k.krName,
      k.tagId,
      k.safeName,
    ];
  if (tab === 'out')
    return [
      k.vchType,
      k.vchNo,
      k.vchDate,
      k.day,
      k.tagNo,
      k.itCode,
      k.counter,
      k.design,
      k.style,
      k.size,
      k.qty,
      k.pcs,
      k.grossWt,
      k.netWt,
      k.lbrRate,
      k.lbrPrc,
      k.lbrAmt,
      k.othAmt,
      k.prCost,
      k.mrp,
      k.krName,
      k.tagId,
      k.safeName,
    ];
  if (tab === 'apr' && otherItems)
    // ItemSub_Detl (RP_TAG.cs:3890) appends, after TagId, the five other-detail items with their pieces and weight
    // (summed in the footer, :5341-5400), the four HM ids and the item group.
    return [
      ...tagStockColumns(tab, view, aprKind),
      ...[1, 2, 3, 4, 5].flatMap((n) => [
        c(`it${n}`, `It${n}`),
        c(`it${n}P`, `It${n}P`, 'int', true),
        c(`it${n}Wt`, `It${n}Wt`, 'wt', true),
      ]),
      c('hmId', 'HM_ID'),
      c('hmId2', 'HM_ID2'),
      c('hmId3', 'HM_ID3'),
      c('hmId4', 'HM_ID4'),
      c('grCode', 'GR_CODE'),
    ];
  if (tab === 'apr')
    return [
      k.vchType,
      k.vchNo,
      k.vchDate,
      k.tagNo,
      k.itCode,
      aprKind === 'employee' ? k.empName : k.partyName,
      k.design,
      k.style,
      k.counter,
      k.size,
      k.qty,
      k.pcs,
      k.grossWt,
      k.netWt,
      k.lbrRate,
      k.lbrPrc,
      k.lbrAmt,
      k.othAmt,
      k.prCost,
      k.mrp,
      k.krName,
      k.tagId,
    ];
  return [
    k.vchType,
    k.vchNo,
    k.vchDate,
    k.tagNo,
    k.itCode,
    k.counter,
    k.design,
    k.size,
    k.qty,
    k.pcs,
    k.grossWt,
    k.netWt,
    k.lbrRate,
    k.lbrPrc,
    k.lbrAmt,
    k.othAmt,
    k.mrp,
    k.krName,
    k.tagId,
    k.sign,
    k.empIsu,
    k.safeName,
  ];
}

/** Rounds a footer figure the way the grid shows it (weights n3, amounts n2 so no cent is lost). */
export const r3 = (n: number): number => round(n, 3);
export const r2 = (n: number): number => round(n, 2);

/** CSV of the grid: the same columns and rows as the screen, then one TOTAL row of the footer sums. */
export function tagStockCsv(rep: {
  columns: TagStockColumn[];
  rows: Array<Record<string, unknown>>;
  totals: Record<string, number>;
}): string {
  const lines = [rep.columns.map((col) => csvCell(col.header)).join(',')];
  for (const row of rep.rows) lines.push(rep.columns.map((col) => csvCell(row[col.key])).join(','));
  let labelled = false;
  lines.push(
    rep.columns
      .map((col) => {
        if (col.total) return csvCell(rep.totals[col.key] ?? 0);
        if (!labelled) {
          labelled = true;
          return 'TOTAL';
        }
        return '';
      })
      .join(','),
  );
  return lines.join('\n');
}
