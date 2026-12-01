import { round } from '@datacare/core';
import { voucherKey, type CompleteFinanceScope } from '../finance/lifecycle.js';

/**
 * The AC_DATA and ROJ_MEL_DATA rows of one wholesale sale return (TR_WH_SALE_RTN, book family WH RTN), as
 * Wh_Sales_Rtn_Ledr (Ac_Ledr.cs:780-839) and Wh_Sales_Rtn_Rojmel (Ac_Rojmel.cs:312-335) build them from the voucher's
 * RATE_CUT_DATA header and RATE_CUT_REC lines. Pure: the writer (wholesaleSaleReturn.ts) and the Data Refresh check
 * (wholesaleReturnRefresh.ts) both call it, so the check compares with exactly what a save writes. The desktop
 * rebuilds no GST for this family (MS_UPDATE.cs:2626-2628), so there are no TAX_DATA rows.
 */
export interface WholesaleReturnPostingFacts {
  scope: CompleteFinanceScope;
  policy: { vchType: string; mainBook: string; dataType: string };
  identity: {
    voucherNo: string;
    voucherDate: Date | string;
    voucherTime: Date | string;
    hiddenVoucherNo: string;
    mainUser: string;
  };
  party: { code: string; name: string };
  itemType: string;
  /** VCH_DESC as typed: the day book's IT_DESC. */
  description: string;
  /** BOOK_DETL slots 1/2 (item), 4 (labour, kasar), 6 (other), 3 (cash), 5 (kasar day book); bank and card typed. */
  accounts: {
    item: string;
    labour: string;
    other: string;
    cash: string;
    kasarRojmel: string;
    bank: string;
    card: string;
  };
  /** SL_ITM_AMT, SL_LBR_AMT, SL_OTH_AMT, SL_CHQ_AMT, SL_CARD_AMT, SL_CASH_AMT, SL_KASAR_AMT, SL_FINE, SL_BILL_OS. */
  amounts: {
    item: number;
    labour: number;
    other: number;
    cheque: number;
    card: number;
    cash: number;
    kasar: number;
    fine: number;
    billOutstanding: number;
  };
  /** RATE_CUT_REC rows: a line with fine and no amount is a day-book metal row (types 03/06). */
  lines: ReadonlyArray<{
    srNo: number;
    itemType: string;
    itemAmount: number;
    fineWt: number;
    pcs: number;
    grossWt: number;
    netWt: number;
    touch: number;
    westPct: number;
    remark: string;
    itemCode: string;
  }>;
}

/** Two decimals half-up, as the writer's `money` rounds the labour + other day-book amount. */
const money = (value: number): number => round(value, 2);

export function wholesaleReturnPostings(f: WholesaleReturnPostingFacts): {
  ledger: Record<string, unknown>[];
  rojmel: Record<string, unknown>[];
} {
  const { scope, policy, identity, party, itemType, accounts: ac, amounts: a } = f;
  const prefix = `${scope.coCode}${scope.lcCode}${scope.coYear}${scope.coBook}${identity.voucherNo}`;
  const ledgerBase = (key: string) => ({
    ...voucherKey(scope, identity.voucherNo),
    VCH_TYPE: policy.vchType,
    VCH_DATE: identity.voucherDate,
    LEDR_KEY: key,
    BOOK_NAME: policy.mainBook,
    BILL_NO: '',
    BILL_DATE: null,
    CHQ_NO: '',
    IT_TYPE: 'A',
    SIGN: '',
    FINE_WT: 0,
    IT_DESC: '',
    ENTRY_TIME: identity.voucherTime,
    HD_VCH_NO: identity.hiddenVoucherNo,
    CLR_DATE: null,
    DATA_TYPE: policy.dataType,
    DATA_TRFR: 'N',
    MAIN_USER: identity.mainUser || null,
    FINE_RATE: 0,
    PARTY_AC_CODE: '',
    LDR_NAME: '',
  });
  const ledger: Record<string, unknown>[] = [];
  const addPair = (amount: number, control: string, suffix: string) => {
    if (!amount) return;
    ledger.push({
      ...ledgerBase(`${prefix}${suffix}`),
      AC_CODE: party.code,
      LD_CODE: control,
      CR_AMT: 0,
      DR_AMT: amount,
      PARTY_AC_CODE: party.code,
    });
    ledger.push({
      ...ledgerBase(`${prefix}${Number(suffix) + 1}`),
      AC_CODE: control,
      LD_CODE: party.code,
      CR_AMT: amount,
      DR_AMT: 0,
    });
  };
  // Ac_Ledr.cs:780-825: item, labour, other, cheque, card, cash and kasar configured legs.
  addPair(a.item, ac.item, itemType === 'G' ? '01' : '04');
  addPair(a.labour, ac.labour, '07');
  addPair(a.other, ac.other, '09');
  addPair(a.cheque, ac.bank, '15');
  addPair(a.card, ac.card, '17');
  addPair(a.cash, ac.cash, '19');
  if (a.kasar) {
    ledger.push({
      ...ledgerBase(`${prefix}21`),
      AC_CODE: party.code,
      LD_CODE: ac.labour,
      CR_AMT: a.kasar,
      DR_AMT: 0,
      PARTY_AC_CODE: party.code,
    });
    ledger.push({
      ...ledgerBase(`${prefix}22`),
      AC_CODE: ac.labour,
      LD_CODE: party.code,
      CR_AMT: 0,
      DR_AMT: a.kasar,
    });
  }
  if (a.fine) {
    ledger.push({
      ...ledgerBase(`${prefix}11`),
      AC_CODE: party.code,
      LD_CODE: ac.item,
      CR_AMT: 0,
      DR_AMT: 0,
      IT_TYPE: itemType,
      SIGN: '+',
      FINE_WT: a.fine,
      PARTY_AC_CODE: party.code,
    });
    ledger.push({
      ...ledgerBase(`${prefix}12`),
      AC_CODE: ac.item,
      LD_CODE: party.code,
      CR_AMT: 0,
      DR_AMT: 0,
      IT_TYPE: itemType,
      SIGN: '-',
      FINE_WT: a.fine,
    });
  }

  // Ac_Rojmel.cs:312-333: item/fine, bank, card, kasar and labour/other row families.
  const rojmelBase = (key: string) => ({
    ...voucherKey(scope, identity.voucherNo),
    LEDR_KEY: `${prefix}${key}`,
    VCH_DATE: identity.voucherDate,
    VCH_TYPE: policy.vchType,
    BOOK_NAME: policy.mainBook,
    AC_CODE: '',
    LD_CODE: '',
    CR_AMT: 0,
    DR_AMT: 0,
    AC_NAME: '',
    IT_TYPE: 'A',
    SIGN: '',
    ITM_PCS: 0,
    ITM_GWT: 0,
    ITM_NWT: 0,
    ITM_TOUCH: 0,
    ITM_WEST: 0,
    ITM_FINE: 0,
    ITM_RATE: 0,
    ITM_AMT: 0,
    LBR_RATE: 0,
    LBR_AMT: 0,
    OTH_AMT: 0,
    NET_AMT: 0,
    IT_DESC: f.description,
    IT_CODE: '',
    MEMB_CODE: '',
    SCHM_CODE: '',
    REF_NO: '',
    DATA_TYPE: policy.dataType,
  });
  const rojmel: Record<string, unknown>[] = [];
  const addRojmel = (key: string, row: Record<string, unknown>) =>
    rojmel.push({ ...rojmelBase(key), ...row });
  const itemPrefix = itemType === 'G' ? '01' : '04';
  if (a.fine || a.billOutstanding) {
    addRojmel(itemPrefix, {
      AC_CODE: party.code,
      LD_CODE: ac.item,
      CR_AMT: itemType === 'G' ? a.billOutstanding : 0,
      AC_NAME: `${policy.vchType} - ${party.name}`,
      IT_TYPE: itemType,
      SIGN: '-',
      ITM_FINE: a.fine,
    });
  }
  if (a.item) {
    addRojmel(itemType === 'G' ? '02' : '05', {
      AC_CODE: ac.item,
      LD_CODE: party.code,
      DR_AMT: a.item,
      AC_NAME: `${policy.vchType} - ${party.name}`,
    });
  }
  for (const line of f.lines.filter((value) => value.itemAmount === 0 && value.fineWt !== 0)) {
    addRojmel(`${itemType === 'G' ? '03' : '06'}${line.srNo}`, {
      AC_CODE: party.code,
      LD_CODE: ac.item,
      AC_NAME: party.name,
      IT_TYPE: line.itemType,
      SIGN: '+',
      ITM_PCS: line.pcs,
      ITM_GWT: line.grossWt,
      ITM_NWT: line.netWt,
      ITM_TOUCH: line.touch,
      ITM_WEST: line.westPct,
      ITM_FINE: line.fineWt,
      IT_DESC: line.remark,
      IT_CODE: line.itemCode,
    });
  }
  if (a.cheque) addRojmel('07', { AC_CODE: ac.bank, LD_CODE: party.code, CR_AMT: a.cheque });
  if (a.card) addRojmel('08', { AC_CODE: ac.card, LD_CODE: party.code, CR_AMT: a.card });
  if (a.kasar) {
    addRojmel('09', {
      AC_CODE: ac.kasarRojmel,
      LD_CODE: party.code,
      CR_AMT: a.kasar,
      AC_NAME: `KSR - ${party.name}`,
    });
  }
  if (a.labour || a.other) {
    addRojmel('10', {
      AC_CODE: ac.labour,
      LD_CODE: party.code,
      DR_AMT: money(a.labour + a.other),
      AC_NAME: `LBR - ${party.name}`,
    });
  }
  return { ledger, rojmel };
}
