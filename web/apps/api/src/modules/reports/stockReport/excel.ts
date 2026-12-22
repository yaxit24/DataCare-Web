import { formatDesktopDate } from '@datacare/core';
import type { XlsxSheet } from '../xlsx.js';
import type { FigureKey, MovementResult, StockResult } from './index.js';

/**
 * The Excel button of the Stock Report (BtnSave_Click, NextDm RP_STOCK.cs:3232-3340, U150): every column of the grid on
 * screen, the hidden ones included, as `Columns[i].HeaderText` and then every cell, down to the empty line and the
 * "Total :" line DGV_FILL and DGV_DoubleClick add under the rows (:4989-5040, :3156-3219), which carry the next serial
 * numbers. Zeros are written as zeros: only the screen blanks them (CellFormatting).
 */
type Kind = 'text' | 'pcs' | 'wt';
interface Column {
  header: string;
  kind: Kind;
  width?: number;
}

function sheetOf(name: string, columns: Column[], lines: unknown[][]): XlsxSheet {
  return {
    name,
    columns: columns.map((c, i) => ({
      header: c.header,
      key: `c${i}`,
      type: c.kind === 'text' ? ('text' as const) : ('number' as const),
      ...(c.kind === 'text' ? {} : { format: c.kind === 'wt' ? '0.000' : '0' }),
      width: c.width ?? 12,
    })),
    rows: lines.map((line) => Object.fromEntries(line.map((v, i) => [`c${i}`, v]))),
  };
}

/** Grid columns 4 to 19 (:4738-4810) with the captions of the hidden transfer pairs as the desktop spells them. */
const SUMMARY_FIGURES: Array<[string, FigureKey]> = [
  ['OpPcs', 'opPcs'],
  ['OpWt', 'opWt'],
  ['PrPcs', 'prPcs'],
  ['PrWt', 'prWt'],
  ['InPcs', 'inPcs'],
  ['InWt', 'inWt'],
  ['OuPcs', 'outPcs'],
  ['OuWt', 'outWt'],
  ['SlPcs', 'slPcs'],
  ['SlWt', 'slWt'],
  ['ClPcs', 'clPcs'],
  ['ClWt', 'clWt'],
  ['TuOPcs', 'tOutPcs'],
  ['TuOWt', 'tOutWt'],
  ['TuInPcs', 'tInPcs'],
  ['TuInWt', 'tInWt'],
];
/** The name search binds its own captions for the outward pair (tSerchAll_TextChanged, :3867-3874). */
const SEARCH_CAPTION: Record<string, string> = { OuPcs: 'OutPcs', OuWt: 'OutWt' };

/**
 * The summary grid (22 columns, :4715-4819). TPanPcs and TPanWt are bound to nothing: blank on the rows, 0 on the total.
 * With a name in the search box the grid holds the matching rows only, with no serial number and no total (:3813-3889).
 */
export function summarySheet(result: StockResult, search = ''): XlsxSheet {
  const needle = search.trim().toLowerCase();
  const columns: Column[] = [
    { header: 'SrNo', kind: 'pcs' },
    { header: 'Code', kind: 'text' },
    { header: 'Item Name', kind: 'text', width: 28 },
    { header: 'ItType', kind: 'text' },
    ...SUMMARY_FIGURES.map(([header]): Column => ({
      header: needle ? (SEARCH_CAPTION[header] ?? header) : header,
      kind: header.endsWith('Wt') ? 'wt' : 'pcs',
    })),
    { header: 'TPanPcs', kind: 'pcs' },
    { header: 'TPanWt', kind: 'wt' },
  ];
  const rows = needle
    ? result.rows.filter((r) => r.name.toLowerCase().includes(needle))
    : result.rows;
  const lines: unknown[][] = rows.map((r, i) => [
    needle ? '' : i + 1,
    r.code,
    r.name,
    r.itType,
    ...SUMMARY_FIGURES.map(([, k]) => r[k]),
  ]);
  if (!needle && rows.length > 0)
    lines.push(
      [rows.length + 1],
      [
        rows.length + 2,
        '',
        'Total :',
        '',
        ...SUMMARY_FIGURES.map(([, k]) => result.totals[k]),
        0,
        0,
      ],
    );
  return sheetOf('Stock Report', columns, lines);
}

/** The movement grid of an open drill-down (16 columns, Book / BooKName / ItCode / AcCode hidden, :3081-3148). */
export function movementSheet(result: MovementResult): XlsxSheet {
  const lot = result.dimension === 'safe';
  const columns: Column[] = [
    { header: 'SrNo', kind: 'pcs' },
    { header: 'Vchtype', kind: 'text' },
    { header: 'Party Name', kind: 'text', width: 28 },
    { header: 'VchNo', kind: 'text' },
    { header: 'VchDate', kind: 'text' },
    { header: lot ? 'Itm Lot' : 'TagNo', kind: 'text' },
    { header: 'ItName', kind: 'text', width: 24 },
    { header: 'Pcs', kind: 'pcs' },
    { header: 'GrWt', kind: 'wt' },
    { header: 'NetWt', kind: 'wt' },
    { header: 'Fine', kind: 'wt' },
    { header: 'Sign', kind: 'text' },
    { header: 'Book', kind: 'text' },
    { header: 'BooKName', kind: 'text' },
    { header: 'ItCode', kind: 'text' },
    { header: 'AcCode', kind: 'text' },
  ];
  const n = result.rows.length;
  const t = result.totals;
  const lines: unknown[][] = result.rows.map((r, i) => [
    i + 1,
    r.vchType,
    r.partyName,
    r.vchNo,
    formatDesktopDate(r.vchDate),
    lot ? r.itLot : r.tagNo,
    r.itName,
    r.pcs,
    r.gwt,
    r.nwt,
    r.fine,
    r.sign,
    r.coBook,
    r.mainBook,
    r.itCode,
    r.acCode,
  ]);
  if (n > 0)
    lines.push([n + 1], [n + 2, '', 'Total :', '', '', '', '', t.pcs, t.gwt, t.nwt, t.fine]);
  return sheetOf('Stock Report', columns, lines);
}
