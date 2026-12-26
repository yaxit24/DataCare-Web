import { describe, expect, it } from 'vitest';
import { MASTER_PRINTS } from '@datacare/core';
import { masterPrintHtml } from '../src/modules/documents/masterPrint.js';

/**
 * G30 (WP-P1): the master print document. The five desktop prints are UT_REPORT runs of AcMast, PartyMast, EmpMast,
 * TaxMast and GroupMast (MS_ACCT.cs:6697, MS_ADD_MAST.cs:3683, MS_EMP.cs:1593, MS_TAX.cs:1966, MS_GROUP.cs:1818) whose
 * layouts are not in the repository (K01); D8 asks for their content in a web layout.
 */
describe('G30 master print document', () => {
  it('prints every row in the given order under the company and the report name, with the count', () => {
    const html = masterPrintHtml(
      MASTER_PRINTS.tax,
      [
        {
          code: '01',
          srNo: 0,
          taxType: 'GST',
          name: 'GST 3%',
          pct: 3,
          addPct: 0,
          account: '00012',
        },
        {
          code: '01',
          srNo: 1,
          taxType: 'CGST',
          name: 'CGST 1.5%',
          pct: 1.5,
          addPct: 0,
          account: '00013',
        },
      ],
      { company: 'E2E & SONS', date: '01/12/2026' },
    );
    expect(html).toContain('<h1>E2E &amp; SONS</h1><h2>Tax Master</h2>');
    expect(html).toContain('data-report="TaxMast"');
    expect(html).toContain(
      '<tr><td>01</td><td class="r">1</td><td>CGST</td><td>CGST 1.5%</td><td class="r">1.500</td><td class="r">0.00</td><td>00013</td></tr>',
    );
    expect(html.indexOf('GST 3%')).toBeLessThan(html.indexOf('CGST 1.5%'));
    expect(html).toContain('Records : 2');
  });

  it('formats amounts with two decimals and Indian grouping', () => {
    const html = masterPrintHtml(
      MASTER_PRINTS.employee,
      [{ code: '001', name: 'OWNER', account: '', user: 'ADMIN', amount: 125000, dayHours: 8 }],
      { company: 'C', date: '01/12/2026' },
    );
    expect(html).toContain('<td class="r">1,25,000.00</td><td class="r">8.00</td>');
  });

  it('each master prints the fields its form shows', () => {
    expect(MASTER_PRINTS.party.columns.map((c) => c.caption)).toEqual([
      'Code',
      'Name',
      'Group',
      'Address',
      'City',
      'Mobile No',
      'Gst No',
    ]);
    expect(MASTER_PRINTS.group.columns).toHaveLength(12);
    const group = { code: 'GOLD', itemType: 'G', rateTouch: 91.6 };
    const html = masterPrintHtml(MASTER_PRINTS.group, [group], { company: 'C', date: '' });
    expect(html).toContain('<td>Gold</td><td></td><td class="r">91.60</td>');
    for (const spec of Object.values(MASTER_PRINTS)) expect(spec.columns[0]!.key).toBe('code');
  });
});
