import { describe, expect, it } from 'vitest';
import { buildStockPrint, stockPrintHtml } from '../src/modules/reports/stockReport/print.js';

/** U444: the lines of TableStkGwtRpt, extraction_output/rpt_xml/TableStkGwtRpt.xml. */
const row = (o: Record<string, unknown>) => ({
  tblCode: '001',
  tblName: 'MAIN',
  itType: 'G',
  prCode: 'P1',
  prName: 'CHAINS',
  grCode: 'G1',
  grName: 'GOLD',
  itCode: 'C1',
  itName: 'CHAIN',
  safeName: 'MAIN',
  rateType: 'G',
  lastDate: '2026-04-02',
  ...Object.fromEntries(
    ['Op', 'In', 'Out', 'Cl'].flatMap((p) => [
      [`pcs${p}`, 2],
      [`gwt${p}`, 12.5],
      [`net${p}`, 11.25],
      [`amt${p}`, 0],
    ]),
  ),
  ...o,
});
type Rows = Parameters<typeof buildStockPrint>[1];

describe('Stock by Counter: TableStkGwtRpt', () => {
  const html = stockPrintHtml({
    title: 'T',
    template: 'TableStkGwtRpt',
    company: 'DEMO',
    model: buildStockPrint('TableStkGwtRpt', [
      row({}),
      row({ prCode: 'P2', prName: 'COINS', itCode: 'K1', rateType: 'P' }),
    ] as unknown as Rows),
  });
  const line = (name: string) => html.split('<tr').find((r) => r.includes(name))!;

  it('leaves the four Net figures of a piece-rate product empty (:1087, 1111, 1133, 1157)', () => {
    expect(line('CHAINS').match(/11\.250/g)).toHaveLength(4);
    expect(line('COINS')).not.toContain('11.250');
    expect(line('COINS').match(/12\.500/g)).toHaveLength(4);
  });

  it('prints no main group total (:1248), only the total of the counter', () => {
    expect(html).not.toContain('data-row="main-total"');
    expect(html.match(/data-row="counter-total"/g)).toHaveLength(1);
  });
});
