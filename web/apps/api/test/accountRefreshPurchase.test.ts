import { describe, expect, it } from 'vitest';
import {
  accountRefreshFamilies,
  ACCOUNT_REFRESH_VERIFIED,
} from '../src/modules/utilities/accountRefresh.js';

describe('Account refresh rollout (G45, G46)', () => {
  it('grants purchase and sales apply after their real-year replay (D10, D11)', () => {
    expect(accountRefreshFamilies().find((f) => f.id === 'purchase')).toEqual({
      id: 'purchase',
      title: 'Purchase',
      operationId: 'data-refresh-account-purchase',
      verified: true,
    });
    expect(ACCOUNT_REFRESH_VERIFIED.has('purchase')).toBe(true);
    expect(ACCOUNT_REFRESH_VERIFIED.has('sales')).toBe(true);
  });
  it('registers purchase-return and sales-return for preview without granting apply', () => {
    expect(
      accountRefreshFamilies().filter((f) => ['purchase-return', 'sales-return'].includes(f.id)),
    ).toEqual([
      {
        id: 'purchase-return',
        title: 'Purchase Return',
        operationId: 'data-refresh-account-purchase-return',
        verified: false,
      },
      {
        id: 'sales-return',
        title: 'Sales Return',
        operationId: 'data-refresh-account-sales-return',
        verified: false,
      },
    ]);
  });
  it('registers party-opening (AcOp_Ledr, G45) for preview without granting apply', () => {
    expect(accountRefreshFamilies().find((f) => f.id === 'party-opening')).toEqual({
      id: 'party-opening',
      title: 'Party Opening',
      operationId: 'data-refresh-account-party-opening',
      verified: false,
    });
  });
});

import { purchasePostingRole } from '../src/modules/purchase/purchaseRefresh.js';
import {
  purchasePostInput,
  type PurchasePostingSettings,
} from '../src/modules/purchase/purchasePosting.js';
import { resolveRoundingPolicy } from '../src/modules/shared/roundingPolicy.js';

const prefix = '01012024-2025PUR00001';
const h = {
  CO_CODE: '01',
  LC_CODE: '01',
  CO_YEAR: '2024-2025',
  CO_BOOK: 'PUR',
  VCH_NO: '00001',
  AC_CODE: 'SUP',
  AC_NAME: 'Supplier',
  VCH_DATE: '2024-05-10',
  VCH_TIME: '2024-05-10 14:23:45',
  NET_AMT: 100,
  DISC_AMT: 0,
  TAX_AMT: 3,
  CGST_TAX: 1.5,
  SGST_TAX: 1.5,
  IGST_TAX: 0,
  TCS_AMT: 0,
  ROF_AMT: 0,
  TOT_AMT: 103,
  BILL_OS: 103,
  TAX_PRC: 3,
  AC_GST_TYPE: 'L',
};
const d = {
  SR_NO: 1,
  IT_CODE: 'G',
  IT_TYPE: 'G',
  ITM_AMT: 100,
  LBR_AMT: 0,
  OTH_AMT: 0,
  TOT_AMT: 100,
  NET_AMT: 120,
  COMM_AMT: 20,
  ITM_FINE: 1,
};
const policy = resolveRoundingPolicy({ TOT_AMT_ROF: 0 });
const settings: PurchasePostingSettings = {
  vchType: 'PUR',
  bookName: 'PURCHASE',
  purchaseAc: 'PURAC',
  controlAc: 'CTRL',
  taxAc: 'GST',
  tcsAc: 'TCS',
  roundAc: 'ROUND',
  cashAc: 'CASH',
  kasarAc: 'ROUND',
  linePathBook: true,
  withLabour: true,
  purcAcByItem: { G: 'PURAC' },
  itemNameByItem: { G: 'Gold' },
  taxPolicy: {
    interState: false,
    accountGstType: 'L',
    taxCode: '10',
    taxGroup: 'GST',
    taxAc: 'GST',
    taxPct: 3,
    components: new Map(),
  },
  rojmelOptions: { withLabour: true, partyAccount: 'CTRL', taxAccount: 'GST' },
  ...policy,
};

describe('Purchase posting stored facts (Ac_Ledr.cs:377-476)', () => {
  it('decodes only exact complete role, item and fine keys', () => {
    expect(purchasePostingRole(prefix + '26', prefix)).toBe('role:26');
    expect(purchasePostingRole(prefix + '         103', prefix)).toBe('item:1');
    expect(purchasePostingRole(prefix + '         121', prefix)).toBe('fine:1');
    expect(purchasePostingRole(prefix + '54', prefix)).toBe('position:4');
    expect(purchasePostingRole(prefix + 'garbage26', prefix)).toBeNull();
    expect(purchasePostingRole('different' + prefix + '26', prefix)).toBeNull();
  });
  it('posts stored components without adding commission and keeps wall-clock timestamps', () => {
    const p = purchasePostInput(h, [d], settings);
    expect(p.ledger.lines.filter((l) => l.legType === 1).map((l) => l.CR_AMT)).toEqual([103]);
    expect(p.ledger.lines.filter((l) => l.legType === 3).map((l) => l.DR_AMT)).toEqual([100]);
    expect(
      p.ledger.lines.every((l) => l.VCH_DATE === h.VCH_DATE && l.ENTRY_TIME === h.VCH_TIME),
    ).toBe(true);
    expect(p.writes?.map((w) => w.table)).toEqual(['TAX_DATA', 'ROJ_MEL_DATA']);
  });
  it('uses stored TCS and typed round-off with an economic residue, never leg 99', () => {
    // TR_PURC.cs:15061-15095: 50 + 1.5 GST + 1 TCS = 52.5 -> half-even 52.
    const p = purchasePostInput(
      { ...h, NET_AMT: 50, TAX_AMT: 1.5, TCS_AMT: 1, TOT_AMT: 52, BILL_OS: 52 },
      [{ ...d, ITM_AMT: 50 }],
      settings,
    );
    expect(p.ledger.lines.find((l) => l.legType === 1)?.CR_AMT).toBe(52);
    expect(p.ledger.lines.find((l) => l.legType === 7)?.DR_AMT).toBe(1);
    expect(p.desktopRoundingResidue).toEqual({ amount: 0.5, bound: 0.5 });
    expect(p.ledger.lines.some((l) => l.legType === 99)).toBe(false);
  });
  it('rounds the stored net less discount at the original taxable stage', () => {
    const p = purchasePostInput(
      { ...h, NET_AMT: 100, DISC_AMT: 0.5, TAX_AMT: 0, TOT_AMT: 100 },
      [d],
      { ...settings, discountAc: 'DISCOUNT' },
    );
    // B207: Purchase Dr NET_AMT (Ac_Ledr.cs:410-421), party Cr TOT + DISC (:377), discount pair 27/28 (:462-464).
    expect(p.ledger.lines.find((l) => l.legType === 3)?.DR_AMT).toBe(100);
    expect(p.ledger.lines.find((l) => l.legType === 1)?.CR_AMT).toBe(100.5);
    expect(
      p.ledger.lines
        .filter((l) => l.legType === 27 || l.legType === 28)
        .map((l) => [l.AC_CODE, l.LD_CODE, l.DR_AMT, l.CR_AMT]),
    ).toEqual([
      [h.AC_CODE, 'DISCOUNT', 0.5, 0],
      ['DISCOUNT', h.AC_CODE, 0, 0.5],
    ]);
  });
});

import { positionalLedgerShape } from '../src/modules/utilities/accountRefreshEvidence.js';

describe('positional ledger evidence (purchase-return, sales-return)', () => {
  const p = '01012024-2025PRT00001';
  it('accepts only the web writer keys 51 and up after the voucher key', () => {
    expect(positionalLedgerShape([{ LEDR_KEY: p + '51' }, { LEDR_KEY: p + '64' }], p)).toBe(true);
    // posting.ts numbers an unmapped leg 50 + its position with no upper limit.
    expect(positionalLedgerShape([{ LEDR_KEY: p + '100' }, { LEDR_KEY: p + '151' }], p)).toBe(true);
    expect(positionalLedgerShape([{ LEDR_KEY: p + '050' }], p)).toBe(false);
    expect(positionalLedgerShape([], p)).toBe(true);
    // Purc_Rtn_Ledr (Ac_Ledr.cs:484) keys the party leg 01; SaleReturn_Ledr appends STR(SR_NO) after '01'.
    expect(positionalLedgerShape([{ LEDR_KEY: p + '01' }], p)).toBe(false);
    expect(positionalLedgerShape([{ LEDR_KEY: p + '01         1' }], p)).toBe(false);
    expect(positionalLedgerShape([{ LEDR_KEY: '0101x' + '51' }], p)).toBe(false);
  });
});

import { applyRepair } from '../src/modules/utilities/dataRepair.js';
it.each(['purchase-return', 'sales-return'])(
  'refuses %s apply before opening a database transaction',
  async (family) => {
    await expect(
      applyRepair(
        {},
        `data-refresh-account-${family}`,
        {
          tenantId: 'synthetic',
          coCode: '01',
          lcCode: '01',
          coYear: '2024-2025',
        },
        { previewHash: 'unused', operator: 'test' } as any,
      ),
    ).rejects.toMatchObject({ code: 'preview-only' });
  },
);
