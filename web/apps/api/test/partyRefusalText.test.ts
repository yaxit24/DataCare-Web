import { describe, expect, it } from 'vitest';
import { bullionBooking } from '../src/modules/bullion/bullion.js';
import { issueDhrn } from '../src/modules/dhrn/dhrn.js';
import { receiveDhrnInterest } from '../src/modules/dhrn/dhrnInterest.js';
import { createSalesOrder } from '../src/modules/sales/salesOrder.js';
import { postCardReceipt } from '../src/modules/finance/cardReceipt.js';

/**
 * U100 (WP-S4B): a save with no party says the desktop's own box text, not a developer sentence. Each writer refuses
 * before it touches the database, so a stub that fails on any use proves nothing is written.
 *   TR_BUL_SALE.cs:8773, TR_CARD_REC.cs:3234, TR_DHRN_ISU.cs:5118, TR_DHRN_INTREC.cs:4669 (all "Please Insert Party and try")
 */
const untouched: any = new Proxy(
  {},
  { get: () => () => Promise.reject(new Error('database used')) },
);
const scope: any = { tenantId: 't', coCode: '001', lcCode: '00', coYear: '2026-2027', coBook: 'X' };
const TEXT = 'Please Insert Party and try';

describe('U100: no-party refusals use the desktop text', () => {
  it('Bullion Sale (TR_BUL_SALE.cs:8773)', async () => {
    await expect(bullionBooking(untouched, { partyAc: '' } as any)).rejects.toThrow(TEXT);
  });
  it('Card Receipt (TR_CARD_REC.cs:3234)', async () => {
    await expect(
      postCardReceipt(untouched, { scope, partyAc: '', bankAc: 'B' } as any),
    ).rejects.toThrow(TEXT);
  });
  it('Dhrn issue (TR_DHRN_ISU.cs:5118)', async () => {
    await expect(issueDhrn(untouched, { scope, borrowerAc: '' } as any)).rejects.toThrow(TEXT);
  });
  it('Dhrn interest (TR_DHRN_INTREC.cs:4669)', async () => {
    await expect(receiveDhrnInterest(untouched, { scope, borrowerAc: '' } as any)).rejects.toThrow(
      TEXT,
    );
  });
  it('Sales Order (TR_SALE_ORD.cs:9040)', async () => {
    await expect(
      createSalesOrder(untouched, { scope, acCode: '', vchDate: '2026-08-10', lines: [] } as any),
    ).rejects.toThrow(TEXT);
  });
});
