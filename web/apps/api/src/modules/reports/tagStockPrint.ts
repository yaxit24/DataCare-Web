import { formatDesktopDate, round } from '@datacare/core';
import { crystalPage as drawnPage, fieldsOf, headingOf } from './crystalPage.js';
import { LIST_FORMS } from './listForms.js';
import { escapeHtml } from './render.js';

/**
 * The Print window of Report → Tag Stock (desktop RP_TAG BtnPrint_Click :8578-8754 and BtnSumm_Click :8755-8897).
 *
 * The desktop copies the grid into TAG_STOCK_PRINT and hands it to a Crystal template. The web builds the same page
 * from the report object the grid shows, so the window, the grid and the exports cannot disagree and nothing is staged
 * in a shared table (the desktop deletes and refills TAG_STOCK_PRINT for every run). It carries the title the desktop
 * passes as RptTitel and the sections, groups,
 * captions and totals of the template (TagStkRpt / TagItmSumm below, G121 / G122). The Crystal positions and fonts are
 * not reproduced. The 'N' path of the summary-view Print names RptName "TagStkRpt" over summary rows (:8546-8565), which
 * have no TagNo and so would print an empty page; the 'O' path and both paths of Summ print TagItmSumm, which the web
 * prints for the summary view.
 *
 * Titles and templates:
 * - Print, Tag Wise: "Tag Wise Stock As on Date " (:8696), template TagStkRpt (:8697).
 * - Print, Summary view: "Tag Wise Stock Summary As on Date " (:8603), template TagItmSumm (:8629).
 * - Summ: "Tag Wise Stock Summary As on Date " (:8757 text), after "Product Wise Group Report" Yes template
 *   TagStkSummRpt (:8847), No TagStkItemSumRpt (:8851).
 * "Branch - <location> " is put before the title when a location is chosen and the location box is shown (:8625).
 *
 * U290: the title is the text and the To date only, as the CO_SET_NEW.CRYSTAL_RPT 'O' branch builds it
 * (`RptTitel = '<text>' + To`, NextDm RP_TAG.cs:8585-8589, :8690-8694, :8766-8770, :8836-8840). 'O' is the running Lite
 * desktop's setting and a blank one becomes 'O' at login (MS_OPNCOMP.cs:1283-1286); the 'N' branch's From-To title
 * (:8563-8573) is the one the web printed before (WIN2-VERIFY-7 V13-04). The templates are the O branch's too.
 */
export type TagStockPrintKind = 'print' | 'summ-product' | 'summ-item';

export const TAG_STOCK_TITLE = 'Tag Wise Stock As on Date ';
export const TAG_STOCK_SUMMARY_TITLE = 'Tag Wise Stock Summary As on Date ';

export function tagStockPrintTitle(input: {
  kind: TagStockPrintKind;
  view: 'tag' | 'item' | 'product';
  lcCode?: string;
  fromDate?: string;
  toDate?: string;
}): { title: string; template: string } {
  const summary = input.kind !== 'print' || input.view !== 'tag';
  const template =
    input.kind === 'summ-product'
      ? 'TagStkSummRpt'
      : input.kind === 'summ-item'
        ? 'TagStkItemSumRpt'
        : summary
          ? 'TagItmSumm'
          : 'TagStkRpt';
  const dated = (iso?: string) => (iso ? formatDesktopDate(iso) : '');
  const branch = input.lcCode ? `Branch - ${input.lcCode} ` : '';
  return {
    title: `${branch}${summary ? TAG_STOCK_SUMMARY_TITLE : TAG_STOCK_TITLE}${dated(input.toDate)}`,
    template,
  };
}

// ------------------------------------------------------------------------------------- TagStkRpt / TagItmSumm

/**
 * The Crystal pages of the Print button (G121, G122), from extraction_output/rpt_xml/TagStkRpt.xml and TagItmSumm.xml.
 * Both: A4 portrait; page header CO_MAST.CO_NAME, @CoAdd (CO_ADD1 " " CO_ADD2 " " CO_ADD3 " " CO_CITY " Ph-" CO_PHONE),
 * @RptTitel and the page number. Weights print with three decimals.
 *
 * TagStkRpt (Tag Wise, Stk_Insert rows; selection TAG_NO <> "" and VCH_DATE <= To, RP_TAG.cs:8726-8733):
 *   captions TagNo, Design, Size, Item Name, Tag Pcs, Item Pcs, Gross  Wt, Net  Wt; groups ITEM_MAST.PR_CODE > GR_CODE >
 *   IT_CODE > TAG_NO, all ascending. Product header PRODUCT_MAST.PR_NAME, group header GROUP_MAST.GR_NAME (the item and
 *   tag headers are suppressed); one line per record: TAG_NO, DESIGN_NO, ITM_SIZE, ITEM_MAST.IT_NAME, @TagPcs (1),
 *   ITM_PCS, ITM_GWT, ITM_NWT. The item footer is empty and the tag footer suppressed; the group footer sums Item Pcs,
 *   Gross and Net with no label; "<PR_NAME> TOTAL :" and the report "TOTAL :" sum the same three. Tag Pcs is not summed.
 * TagItmSumm (Tag Summ, the summary grid copied into TAG_STOCK_PRINT, RP_TAG.cs:8528-8540, :8764-8780):
 *   captions Code, Name, Tag Pcs, Item Pcs, Gross Wt, Net Wt; one group per TAG_STOCK_PRINT.VCH_TYPE (the row's
 *   IT_TYPE), ascending, whose header carries @ItType and the group's four sums; one line per grid row (IT_CODE,
 *   IT_DESC, ITM_QTY, ITM_PCS, ITM_GWT, ITM_NWT) in grid order; the group footer is suppressed; "TOTAL :" sums the four.
 */
export interface TagStkRptRow {
  tagNo: string;
  design: string | null;
  size: string | null;
  itCode: string;
  itName: string | null;
  prCode: string | null;
  prName: string | null;
  grCode: string | null;
  grName: string | null;
  pcs: number;
  grossWt: number;
  netWt: number;
  vchDate: string | null;
}

export interface TagItmSummRow {
  key: string;
  name: string;
  itType: string | null;
  qty: number;
  pcs: number;
  grossWt: number;
  netWt: number;
}

export interface ThreeSums {
  itemPcs: number;
  grossWt: number;
  netWt: number;
}

export type TagStkRptLine =
  | { kind: 'product' | 'group'; label: string }
  | { kind: 'tag'; row: TagStkRptRow }
  | { kind: 'group-total' | 'product-total' | 'grand-total'; label: string; sums: ThreeSums };

const t3 = (v: number): number => round(v, 3);
const s3 = (rows: readonly { pcs: number; grossWt: number; netWt: number }[]): ThreeSums => ({
  itemPcs: t3(rows.reduce((t, r) => t + Number(r.pcs || 0), 0)),
  grossWt: t3(rows.reduce((t, r) => t + Number(r.grossWt || 0), 0)),
  netWt: t3(rows.reduce((t, r) => t + Number(r.netWt || 0), 0)),
});
const str = (v: unknown): string => String(v ?? '').trim();
const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

function grouped<T>(rows: readonly T[], key: (r: T) => string): Array<[string, T[]]> {
  const map = new Map<string, T[]>();
  for (const r of rows) {
    const k = key(r);
    const list = map.get(k);
    if (list) list.push(r);
    else map.set(k, [r]);
  }
  return [...map.entries()].sort((a, b) => cmp(a[0], b[0]));
}

/** Pure: the TagStkRpt lines. `toDate` is the ISO To date (rows dated after it and rows without a TagNo drop out). */
export function buildTagStkRpt(allRows: readonly TagStkRptRow[], toDate?: string): TagStkRptLine[] {
  const rows = allRows.filter(
    (r) => str(r.tagNo) !== '' && (!toDate || !r.vchDate || r.vchDate.slice(0, 10) <= toDate),
  );
  const out: TagStkRptLine[] = [];
  for (const [prCode, inProduct] of grouped(rows, (r) => str(r.prCode))) {
    const prName = str(inProduct[0]!.prName) || prCode;
    out.push({ kind: 'product', label: prName });
    for (const [grCode, inGroup] of grouped(inProduct, (r) => str(r.grCode))) {
      out.push({ kind: 'group', label: str(inGroup[0]!.grName) || grCode });
      for (const [, inItem] of grouped(inGroup, (r) => str(r.itCode)))
        for (const [, inTag] of grouped(inItem, (r) => str(r.tagNo)))
          for (const row of inTag) out.push({ kind: 'tag', row });
      out.push({ kind: 'group-total', label: '', sums: s3(inGroup) });
    }
    out.push({ kind: 'product-total', label: prName, sums: s3(inProduct) });
  }
  out.push({ kind: 'grand-total', label: 'TOTAL :', sums: s3(rows) });
  return out;
}

/** @ItType of TagItmSumm.xml. */
export const tagItmType = (t: string | null): string =>
  ({ G: 'Gold', S: 'Silver', P: 'Pletinam', D: 'Diamond', E: 'Emitation', R: 'Real Stone' })[
    str(t)
  ] ?? 'Other';

export interface FourSums extends ThreeSums {
  tagPcs: number;
}
export interface TagItmSummModel {
  groups: Array<{ itType: string; label: string; sums: FourSums; rows: TagItmSummRow[] }>;
  total: FourSums;
}

const s4 = (rows: readonly TagItmSummRow[]): FourSums => ({
  tagPcs: t3(rows.reduce((t, r) => t + Number(r.qty || 0), 0)),
  ...s3(rows),
});

export function buildTagItmSumm(rows: readonly TagItmSummRow[]): TagItmSummModel {
  return {
    groups: grouped(rows, (r) => str(r.itType)).map(([itType, inType]) => ({
      itType,
      label: tagItmType(itType),
      sums: s4(inType),
      rows: inType,
    })),
    total: s4(rows),
  };
}

/** @CoAdd of TagStkRpt / TagItmSumm. */
export const tagCoAdd = (c: {
  add1?: string | null;
  add2?: string | null;
  add3?: string | null;
  city?: string | null;
  phone?: string | null;
}): string => `${str(c.add1)} ${str(c.add2)} ${str(c.add3)} ${str(c.city)} Ph-${str(c.phone)}`;

const wt3 = (n: number): string => t3(Number(n || 0)).toFixed(3);
const cell = (v: string, num = false, colspan = 0): string =>
  `<td${num ? ' class="num"' : ''}${colspan ? ` colspan="${colspan}"` : ''}>${escapeHtml(v)}</td>`;
const row = (kind: string, cells: string, cls = ''): string =>
  `<tr data-row="${kind}"${cls ? ` class="${cls}"` : ''}>${cells}</tr>`;

function crystalPage(input: {
  company: string;
  address: string;
  title: string;
  template: string;
  head: string[];
  numFrom: number;
  body: string;
}): string {
  const head = input.head
    .map((h, i) => `<th${i >= input.numFrom ? ' class="num"' : ''}>${escapeHtml(h)}</th>`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${escapeHtml(input.title)}</title><style>
@page{size:A4;margin:10mm}@page{@top-right{content:counter(page);font:10px Arial}}
body{font:11px Arial,Helvetica,sans-serif;color:#111;margin:10px}
h1{font-size:15px;margin:0;text-align:center}.sub{text-align:center;margin:1px 0}.ttl{text-align:center;font-weight:bold;margin:3px 0 6px}
table{border-collapse:collapse;width:100%}th,td{padding:2px 4px;white-space:pre;vertical-align:top}
thead th{border-top:1px solid #000;border-bottom:1px solid #000;text-align:left}thead{display:table-header-group}
td.num,th.num{text-align:right}tr.grp td{font-weight:bold;color:#00f}tr.tot td{font-weight:bold;border-top:1px solid #999}
tr.big td{font-weight:bold;border-top:1px solid #000;border-bottom:1px solid #000}
</style></head><body data-template="${escapeHtml(input.template)}">
<h1 data-section="company" data-testid="print-company">${escapeHtml(input.company)}</h1>
<div class="sub" data-section="address">${escapeHtml(input.address)}</div>
<div class="ttl" data-section="title" data-testid="print-title">${escapeHtml(input.title)}</div>
<table data-table="${escapeHtml(input.template)}" data-testid="print-table"><thead><tr>${head}</tr></thead><tbody>${input.body}</tbody></table>
</body></html>`;
}

export function tagStkRptHtml(input: {
  company: string;
  address: string;
  title: string;
  lines: TagStkRptLine[];
}): string {
  const page = drawnPage(LIST_FORMS.TagStkRpt!, undefined, true);
  const sums = (s: ThreeSums) => ({ pcs: s.itemPcs, gross: s.grossWt, net: s.netWt });
  const body = input.lines.map((l) => {
    const [band, values] = ((): [string, Record<string, unknown>] => {
      switch (l.kind) {
        case 'product':
        case 'group':
          return [l.kind, { name: l.label }];
        case 'tag': {
          const { tagNo, design, size, itName, itCode, pcs, grossWt, netWt } = l.row;
          return [
            'line',
            {
              tagNo: str(tagNo),
              design: str(design),
              size: str(size),
              name: str(itName) || str(itCode),
              tags: 1,
              pcs: Number(pcs || 0),
              gross: Number(grossWt || 0),
              net: Number(netWt || 0),
            },
          ];
        }
        case 'group-total':
          return ['groupTotal', sums(l.sums)];
        case 'product-total':
          return ['productTotal', { name: l.label, ...sums(l.sums) }];
        default:
          return ['grand', sums(l.sums)];
      }
    })();
    return page.line(band, fieldsOf(values), { kind: l.kind });
  });
  return page.html({
    title: input.title,
    heading: headingOf({ name: input.company, address: input.address }, input.title),
    body: body.join(''),
    template: 'TagStkRpt',
  });
}

export function tagItmSummHtml(input: {
  company: string;
  address: string;
  title: string;
  model: TagItmSummModel;
}): string {
  const page = drawnPage(LIST_FORMS.TagItmSumm!, undefined, true);
  const line = (band: string, kind: string, values: Record<string, unknown>) =>
    page.line(band, fieldsOf(values), { kind });
  const sums = (s: FourSums) => ({
    tags: s.tagPcs,
    pcs: s.itemPcs,
    gross: s.grossWt,
    net: s.netWt,
  });
  const body = input.model.groups.flatMap((g) => [
    line('group', 'item-type', { name: g.label, ...sums(g.sums) }),
    ...g.rows.map((r) =>
      line('line', 'item', {
        code: str(r.key),
        desc: str(r.name),
        tags: Number(r.qty || 0),
        pcs: Number(r.pcs || 0),
        gross: Number(r.grossWt || 0),
        net: Number(r.netWt || 0),
      }),
    ),
  ]);
  body.push(line('grand', 'grand-total', sums(input.model.total)));
  return page.html({
    title: input.title,
    heading: headingOf({ name: input.company, address: input.address }, input.title),
    body: body.join(''),
    template: 'TagItmSumm',
  });
}

/** @CoAdd of TagWtChangSplit.xml, which ends in the PIN code instead of the telephone number. */
export const wtChangeCoAdd = (c: Record<string, string | null | undefined>): string =>
  `${str(c.add1)} ${str(c.add2)} ${str(c.add3)} ${str(c.city)}-${str(c.pin)}`;

/**
 * "tag Wt Change" (BtnTagWtChange_Click, NextDm RP_TAG.cs:10188-10241, U153): TagWtChangSplit.rpt over the
 * `LBR_ISU_DETL` lines of the book 'TAG WT CHANGE'. No Lite menu writes that book, so the desktop prints the page with no
 * line; the web prints the same page. Captions by their place in rpt_xml/TagWtChangSplit.xml Section3 (the template itself
 * names the new weights "OldGwt" and "Old  Nwt"); every group section needs a record, only the report footer does not.
 */
export function tagWtChangeHtml(input: {
  company: string;
  address: string;
  fromDate: string;
  toDate: string;
}): string {
  return crystalPage({
    company: input.company,
    address: input.address,
    title: `Tag Weight Change Report From ${input.fromDate} To ${input.toDate}`,
    template: 'TagWtChangSplit',
    head: [
      'VchType',
      'VchNo',
      'Date',
      'Tag No',
      'Item Name',
      'OldGwt',
      'Old  Nwt',
      'OldGwt',
      'Old  Nwt',
      'NetDiff',
    ],
    numFrom: 5,
    body: row(
      'grand-total',
      cell('GRAND TOTAL :', true, 5) + Array.from({ length: 5 }, () => cell('', true)).join(''),
      'big',
    ),
  });
}
