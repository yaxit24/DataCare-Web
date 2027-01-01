import { describe, expect, it, vi } from 'vitest';

vi.mock('../src/modules/shared/txBudget.js', () => ({
  withTxBudget: (
    _prisma: unknown,
    _tenant: string,
    _profile: unknown,
    fn: (tx: unknown) => unknown,
  ) =>
    fn({
      $queryRawUnsafe: async (sql: string) => {
        if (sql.includes('"BAR_CAN_DATA"'))
          return [{ VCH_DATE: '2026-04-03', VCH_NO: '00008', AC_CODE: '', VCH_DESC: '' }];
        if (sql.includes('"BOOK_DATA"')) return [{ name: 'TAG CANCEL' }];
        if (sql.includes('"CO_MAST"')) return [{ CO_NAME: 'Company', REP_ADD_TYPE: 'C' }];
        if (sql.includes('"BAR_CAN_DETL"'))
          return [
            {
              SR_NO: 1,
              tag: 'T1',
              name: 'RING',
              pcs: 1,
              gwt: 2,
              nwt: 2,
              rate: 0,
              amt: 0,
              oth: 1200,
            },
          ];
        return [];
      },
    }),
}));

const { tagCancelBillHtml } = await import('../src/modules/stock/tagCancelBill.js');

describe('TagCanBill sheet (U501)', () => {
  it('is at most the 765 px of TagCanBill.xml (PageContentWidth 11475 twips), in the middle of a wide window', async () => {
    const html = await tagCancelBillHtml(
      {},
      { tenantId: 't', coCode: '01', lcCode: '01', coYear: '2026-2027', coBook: 'TGC' } as never,
      '8',
    );
    expect(html).toContain(
      'body{font-family:Arial,sans-serif;font-size:11px;color:#111;max-width:765px;margin:24px auto}',
    );
    expect(html).toContain('table{border-collapse:collapse;width:100%}');
    expect(html).toContain('RING');
  });
});
