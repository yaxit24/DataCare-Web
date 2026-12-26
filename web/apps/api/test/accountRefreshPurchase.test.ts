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
  it('grants purchase-return, sales-return and order-cancel apply after the check of a real year (D11)', () => {
    expect(
      accountRefreshFamilies().filter((f) =>
        ['purchase-return', 'sales-return', 'order-cancel'].includes(f.id),
      ),
    ).toEqual([
      {
        id: 'purchase-return',
        title: 'Purchase Return',
        operationId: 'data-refresh-account-purchase-return',
        verified: true,
      },
      {
        id: 'sales-return',
        title: 'Sales Return',
        operationId: 'data-refresh-account-sales-return',
        verified: true,
      },
      {
        id: 'order-cancel',
        title: 'Order Cancel',
        operationId: 'data-refresh-account-order-cancel',
        verified: true,
      },
    ]);
  });
  // The desktop posts every opening again (MS_UPDATE.cs:2452); 108 of 108 real openings match (WIN2-VERIFY-6, D11).
  it('registers party-opening (AcOp_Ledr, G45) with apply', () => {
    expect(accountRefreshFamilies().find((f) => f.id === 'party-opening')).toEqual({
      id: 'party-opening',
      title: 'Party Opening',
      operationId: 'data-refresh-account-party-opening',
      verified: true,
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
    // B255: Purc_Ledr's source tails - line purchase 08, fine 29, silver fine 30 (Ac_Ledr.cs:410, :466, :468).
    expect(purchasePostingRole(prefix + '         108', prefix)).toBe('item:1');
    expect(purchasePostingRole(prefix + '         129', prefix)).toBe('fine:1');
    expect(purchasePostingRole(prefix + '         230', prefix)).toBe('silver:2');
    for (const tail of [
      '01',
      '09',
      '10',
      '11',
      '12',
      '13',
      '16',
      '17',
      '18',
      '19',
      '24',
      '25',
      '28',
    ])
      expect(purchasePostingRole(prefix + tail, prefix)).toBe(`role:${tail}`);
    // The older build's codes (03 purchase, 06 tax, 21 fine) are not source keys: such a voucher is an older shape.
    expect(purchasePostingRole(prefix + '03', prefix)).toBeNull();
    expect(purchasePostingRole(prefix + '06', prefix)).toBeNull();
    expect(purchasePostingRole(prefix + '         121', prefix)).toBeNull();
    expect(purchasePostingRole(prefix + '54', prefix)).toBe('position:4');
    expect(purchasePostingRole(prefix + 'garbage26', prefix)).toBeNull();
    expect(purchasePostingRole('different' + prefix + '26', prefix)).toBeNull();
  });
  it('posts stored components without adding commission and keeps wall-clock timestamps', () => {
    const p = purchasePostInput(h, [d], settings);
    expect(p.ledger.lines.filter((l) => l.legType === 1).map((l) => l.CR_AMT)).toEqual([103]);
    // Line path (ITM_TYPE 'A'): one leg per line keyed STR(SR_NO)+'08' (Ac_Ledr.cs:410).
    expect(
      p.ledger.lines.filter((l) => l.legKeySuffix === '         108').map((l) => l.DR_AMT),
    ).toEqual([100]);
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
    expect(p.ledger.lines.find((l) => l.legType === 13)?.DR_AMT).toBe(1); // TCS, :434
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
    expect(p.ledger.lines.find((l) => l.legKeySuffix === '         108')?.DR_AMT).toBe(100);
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
  // B252 / B255 hand-derived from Purc_Ledr (Ac_Ledr.cs:377-468): header-path book (ITM_TYPE <> 'A'), PURC_WITH_LBR
  // 'Y', invented figures. NET 1000, GST 30, hallmark 45 + GST 1.35, TOT = 1000 + 30 + 45 + 1.35 = 1076.35; paid
  // cash 500, cheque 300, card 200, kasar 6.35, BILL_OS 70.
  it('keys every fixed-rate leg on the source code, settlement pairs 18-25 on their own accounts (B252, B255)', () => {
    const p = purchasePostInput(
      {
        ...h,
        NET_AMT: 1000,
        TAX_AMT: 30,
        CGST_TAX: 15,
        SGST_TAX: 15,
        HM_AMT: 45,
        HM_TAX_AMT: 1.35,
        HM_TAX_PRC: 3,
        TOT_AMT: 1076.35,
        CASH_AMT: 500,
        CHQ_AMT: 300,
        CARD_AMT: 200,
        KASAR_AMT: 6.35,
        BILL_OS: 70,
        BANK_AC: 'BANK1',
        CARD_AC: 'CARD1',
      },
      [{ ...d, ITM_AMT: 1000, TOT_AMT: 1000, NET_AMT: 1000, COMM_AMT: 0 }],
      {
        ...settings,
        linePathBook: false,
        hmChargeAc: 'HMEXP',
        rojmelOptions: { ...settings.rojmelOptions, kasarAccount: 'ROUND' },
      },
    );
    expect(
      p.ledger.lines.map((l) => [l.legType, l.AC_CODE, l.LD_CODE, l.DR_AMT, l.CR_AMT]),
    ).toEqual([
      [1, 'SUP', 'CTRL', 0, 1076.35], // :377 TOT_AMT + DISC_AMT, hallmark and its GST inside
      [9, 'CTRL', 'SUP', 1000, 0], // :414 slot 1 NET_AMT
      [12, 'GST', 'SUP', 30, 0], // :431
      [16, 'HMEXP', 'SUP', 45, 0], // :440
      [17, 'GST', 'SUP', 1.35, 0], // :442
      [18, 'SUP', 'BANK1', 300, 0], // :444
      [19, 'BANK1', 'SUP', 0, 300], // :446
      [20, 'SUP', 'CARD1', 200, 0], // :448
      [21, 'CARD1', 'SUP', 0, 200], // :450
      [22, 'SUP', 'CASH', 500, 0], // :452
      [23, 'CASH', 'SUP', 0, 500], // :454
      [24, 'SUP', 'ROUND', 6.35, 0], // :456 slot 3
      [25, 'ROUND', 'SUP', 0, 6.35], // :458
    ]);
    // :454 carries A.AC_NAME as LDR_NAME on the cash-book leg.
    expect(p.ledger.lines.find((l) => l.legType === 23)?.LDR_NAME).toBe('Supplier');
    const roj = p.writes?.find((w) => w.table === 'ROJ_MEL_DATA')?.rows ?? [];
    const tail = (r: Record<string, unknown>) =>
      String(r.LEDR_KEY).slice(prefix.length, prefix.length + 2);
    // Purc_Rojmel (Ac_Rojmel.cs:119-162): item 01, tax 06, hallmark 11, party 13, cheque 14, card 15, kasar 16.
    expect(roj.map(tail)).toEqual(['01', '06', '11', '13', '14', '15', '16']);
  });
  it('PURC_WITH_LBR N on a header-path book: slot 1 leg 10 NET - (LBR + OTH), slot 4 leg 11 (Ac_Ledr.cs:419-421)', () => {
    const p = purchasePostInput(
      {
        ...h,
        NET_AMT: 1100,
        TAX_AMT: 0,
        CGST_TAX: 0,
        SGST_TAX: 0,
        TOT_AMT: 1100,
        BILL_OS: 1100,
        LBR_AMT: 100,
      },
      [{ ...d, ITM_AMT: 1000, LBR_AMT: 100, TOT_AMT: 1100, NET_AMT: 1100, COMM_AMT: 0 }],
      { ...settings, linePathBook: false, withLabour: false, labourAc: 'LBR4' },
    );
    expect(p.ledger.lines.map((l) => [l.legType, l.AC_CODE, l.DR_AMT, l.CR_AMT])).toEqual([
      [1, 'SUP', 0, 1100],
      [10, 'CTRL', 1000, 0],
      [11, 'LBR4', 100, 0],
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
it.each(['wholesale-return'])(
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
