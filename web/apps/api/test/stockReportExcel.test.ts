import { describe, expect, it } from 'vitest';
import { movementSheet, summarySheet } from '../src/modules/reports/stockReport/excel.js';
import {
  FIGURES,
  type Figures,
  type MovementResult,
  type StockResult,
} from '../src/modules/reports/stockReport/index.js';

/** U150: the Excel button writes every grid column, hidden ones included (NextDm RP_STOCK.cs:3232-3340). */
const figures = (patch: Partial<Figures>): Figures => ({
  ...(Object.fromEntries(FIGURES.map((k) => [k, 0])) as Figures),
  ...patch,
});
const result: StockResult = {
  dimension: 'item',
  title: 't',
  weight: 'net',
  fromDate: '2026-04-01',
  toDate: '2026-05-31',
  filters: { fromDate: '2026-04-01', toDate: '2026-05-31' },
  rows: [
    { code: 'RG', name: 'RING', itType: 'G', ...figures({ opPcs: 2, opWt: 10.5, tOutPcs: 1 }) },
    { code: 'CH', name: 'CHAIN', itType: 'G', ...figures({ clPcs: 3, clWt: 7, tInWt: 4 }) },
  ],
  totals: figures({ opPcs: 2, opWt: 10.5, clPcs: 3, clWt: 7, tOutPcs: 1, tInWt: 4 }),
};
const lines = (sheet: ReturnType<typeof summarySheet>) =>
  sheet.rows.map((r) => sheet.columns.map((c) => r[c.key] ?? ''));

describe('Stock Report Excel grid (U150)', () => {
  it('summary: 22 columns, an empty numbered line and the numbered Total line', () => {
    const sheet = summarySheet(result);
    expect(sheet.columns.map((c) => c.header)).toEqual(
      (
        'SrNo|Code|Item Name|ItType|OpPcs|OpWt|PrPcs|PrWt|InPcs|InWt|OuPcs|OuWt|SlPcs|SlWt|ClPcs|ClWt|' +
        'TuOPcs|TuOWt|TuInPcs|TuInWt|TPanPcs|TPanWt'
      ).split('|'),
    );
    const out = lines(sheet);
    expect(out).toHaveLength(4);
    expect(out[0]).toEqual([
      ...[1, 'RG', 'RING', 'G', 2, 10.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
      ...[1, 0, 0, 0, '', ''],
    ]);
    expect(out[2]).toEqual([3, ...Array(21).fill('')]);
    expect(out[3]).toEqual([
      ...[4, '', 'Total :', '', 2, 10.5, 0, 0, 0, 0, 0, 0, 0, 0, 3, 7],
      ...[1, 0, 0, 4, 0, 0],
    ]);
  });

  it('a name search writes the matching rows only: no serial, no Total, OutPcs / OutWt', () => {
    const sheet = summarySheet(result, 'rin');
    expect(sheet.columns.slice(10, 12).map((c) => c.header)).toEqual(['OutPcs', 'OutWt']);
    const out = lines(sheet);
    expect(out).toHaveLength(1);
    expect(out[0]!.slice(0, 4)).toEqual(['', 'RG', 'RING', 'G']);
  });

  it('an empty result writes the captions only', () => {
    expect(summarySheet({ ...result, rows: [] }).rows).toEqual([]);
  });

  it('drill-down: 16 columns with Book, BooKName, ItCode, AcCode; Total under Party Name', () => {
    const movement: MovementResult = {
      dimension: 'item',
      column: 'closing',
      key: 'RG',
      rowType: 'G',
      rows: [
        {
          vchType: 'PURC',
          mainBook: 'PURCHASE',
          coBook: 'PR',
          partyName: 'PARTY',
          vchNo: '00001',
          vchDate: '2026-04-05',
          tagNo: 'N',
          itLot: 'L1',
          itName: 'RING',
          itCode: 'RG',
          acCode: '00010',
          pcs: 0,
          gwt: 5.5,
          nwt: 5,
          fine: 4.58,
          sign: '+',
        },
      ],
      totals: { pcs: 0, gwt: 5.5, nwt: 5, fine: 4.58 },
    };
    const sheet = movementSheet(movement);
    expect(sheet.columns.map((c) => c.header)).toEqual(
      'SrNo|Vchtype|Party Name|VchNo|VchDate|TagNo|ItName|Pcs|GrWt|NetWt|Fine|Sign|Book|BooKName|ItCode|AcCode'.split(
        '|',
      ),
    );
    const out = lines(sheet);
    expect(out[0]).toEqual([
      ...[1, 'PURC', 'PARTY', '00001', '05/04/2026', 'N', 'RING', 0, 5.5, 5, 4.58, '+'],
      ...['PR', 'PURCHASE', 'RG', '00010'],
    ]);
    expect(out[1]).toEqual([2, ...Array(15).fill('')]);
    expect(out[2]!.slice(0, 11)).toEqual([3, '', 'Total :', '', '', '', '', 0, 5.5, 5, 4.58]);
    // Safe shows the lot in column 5 (:3105-3116).
    const safe = movementSheet({ ...movement, dimension: 'safe' });
    expect([safe.columns[5]!.header, lines(safe)[0]![5]]).toEqual(['Itm Lot', 'L1']);
  });
});
