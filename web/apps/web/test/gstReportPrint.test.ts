import { describe, expect, it } from 'vitest';
import { gstPrintQuery } from '../app/(app)/reports/gst-report/useGstReport';

const filters = {
  section: 'B2B' as const,
  fromDate: '2024-04-01',
  toDate: '2024-04-30',
  bookCode: ' GSL ',
  partyCode: '',
};

/**
 * Gst Report -> Print Gstr 1, Print Gstr 2, Print Gstr 3: the statutory forms (RP_GST.cs:1758, :1997, :2162). The query
 * carries the screen's dates, Book and Party; the Section Type box belongs to Gstr 1 alone (:2025-2130).
 */
describe('statutory print query', () => {
  it('sends the section with Gstr 1 only', () => {
    expect(Object.fromEntries(new URLSearchParams(gstPrintQuery('gstr1', filters)))).toEqual({
      doc: 'gstr1',
      section: 'B2B',
      fromDate: '2024-04-01',
      toDate: '2024-04-30',
      bookCode: 'GSL',
    });
    for (const doc of ['gstr2', 'gstr3'] as const)
      expect(Object.fromEntries(new URLSearchParams(gstPrintQuery(doc, filters)))).toEqual({
        doc,
        fromDate: '2024-04-01',
        toDate: '2024-04-30',
        bookCode: 'GSL',
      });
  });

  it('leaves out a blank section, book and party', () => {
    const query = gstPrintQuery('gstr1', { ...filters, section: '', bookCode: '', partyCode: ' ' });
    expect(Object.fromEntries(new URLSearchParams(query))).toEqual({
      doc: 'gstr1',
      fromDate: '2024-04-01',
      toDate: '2024-04-30',
    });
  });
});
