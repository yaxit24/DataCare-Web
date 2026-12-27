import { postedBuiltInAccountTx } from '../masters/builtInAccounts.js';
import { isWalkInAccount } from '../masters/walkInParty.js';
import { createHash } from 'node:crypto';
import { round, type BillTotals } from '@datacare/core';
import { type RefreshCandidate, type RefreshVoucherScope } from '../finance/contraRefresh.js';
import { resolveBookPolicyTx, resolveBookAccountTx } from '../shared/bookPolicy.js';
import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import { resolveRoundingPolicyTx } from '../shared/roundingPolicyLoader.js';
import { resolveTaxPolicyTx } from '../shared/taxPolicy.js';
import { salePostInput, type SalePostingFacts } from './salePosting.js';
import { saleTaxAccountTx } from './saleTaxAccounts.js';
import { SALE_LEG, saleRoundingBound, saleRoundingResidue } from './saleLedger.js';

type Row = Record<string, any>;
const text = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => Number(v ?? 0);
const r2 = (n: number) => round(n, 2);
export const SALE_REFRESH_BOOKS = ['SALES'] as const;

/**
 * Preview only: Sales_Ledr / Sales_Rojmel / Sales_GST read SL_DATA, SL_DETL, SL_PR_DETL, UPI_DATA and SL_ORD_ADJ
 * (unified/src/csharp_nextdm/DataCareNext/Ac_Ledr.cs:61-172, Ac_Rojmel.cs:61-113, Ac_Tax.cs:92-98). The stored rows
 * feed salePostInput, the builder writeSaleTx posts through. Never reopens or saves the sale, never touches stock,
 * tags, orders or the outstanding register. A fact the stored rows cannot settle (a request-typed account, a credit
 * note, a scheme) leaves the voucher unverified rather than guessed.
 */
export async function deriveSalePostingsTx(
  tx: any,
  scope: RefreshVoucherScope,
  voucherNo: string,
): Promise<RefreshCandidate> {
  const refuse = (reason: string): RefreshCandidate => ({
    ledger: { table: 'AC_DATA', lines: [] },
    unverifiedReason: `voucher ${voucherNo}: ${reason}`,
  });
  const args = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear, scope.coBook, voucherNo];
  const where = `tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`;
  const load = (table: string, extra = '', order = 'row_id'): Promise<Row[]> =>
    tx.$queryRawUnsafe(
      `SELECT t.*${table === 'SL_DATA' ? ', "VCH_DATE"::text AS "VCH_DATE", "VCH_TIME"::text AS "VCH_TIME"' : ''} FROM "${table}" t WHERE ${where} ${extra} ORDER BY ${order}`,
      ...args,
    );
  const heads = await load('SL_DATA');
  if (heads.length !== 1) return refuse('older shape: expected exactly one SL_DATA header');
  const h = heads[0]!;
  if (!text(h.AC_CODE)) return refuse('older shape: missing party');
  const books: Row[] = await tx.$queryRawUnsafe(
    // No CUR_USE filter: a retired book keeps its vouchers, and Sales_Ledr rebuilds them (Ac_Ledr.cs:64 joins on CO_BOOK).
    `SELECT * FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4`,
    ...args.slice(0, 3),
    scope.coBook,
  );
  if (books.length !== 1 || text(books[0]?.MAIN_BOOK).toUpperCase() !== 'SALES')
    return refuse('unsupported or ambiguous sale book coverage');
  const b = books[0]!;
  const bookType = text(b.BOOK_TYPE).toUpperCase();
  const linePathBook = text(b.ITM_TYPE).toUpperCase() === 'A';
  if (!/^\d{5}$/.test(text(voucherNo))) return refuse('older shape: unsupported voucher numbering');

  const details = (await load('SL_DETL')).sort((a, c) => num(a.SR_NO) - num(c.SR_NO));
  if (!details.length || details.some((d, i) => num(d.SR_NO) !== i + 1))
    return refuse('older shape: missing details or non-contiguous serials');
  const oldRows = (await load('SL_PR_DETL')).sort((a, c) => num(a.SR_NO) - num(c.SR_NO));
  const upiRows = await load('UPI_DATA', '', '"SR_NO","ISR_NO"');
  const orderRows = await load('SL_ORD_ADJ', `AND "ORD_SIGN"='-'`, '"SR_NO"');
  const finite = (r: Row, cols: string[]) => cols.every((c) => Number.isFinite(num(r[c])));
  const headerMoney = [
    'NET_AMT',
    'DISC_AMT',
    'TAX_AMT',
    'TAX_PRC',
    'CGST_TAX',
    'SGST_TAX',
    'IGST_TAX',
    'ROF_AMT',
    'TOT_AMT',
    'ADV_AMT',
    'CASH_AMT',
    'CARD_AMT',
    'CHQ_AMT',
    'UPI_AMT',
    'CASH_PAID',
    'KASAR_AMT',
    'POINT_VAL',
    'BILL_OS',
    'TCS_AMT',
    'TDS_AMT',
    'HM_AMT',
    'HM_TAX_AMT',
    'CARD_COM_AMT',
  ];
  if (
    !finite(h, headerMoney) ||
    details.some(
      (d) =>
        !finite(d, [
          'ITM_PCS',
          'ITM_GWT',
          'ITM_NWT',
          'ITM_FINE',
          'ITM_RATE',
          'ITM_AMT',
          'LBR_AMT',
          'OTH_AMT',
          'NET_AMT',
        ]),
    )
  )
    return refuse('older shape: nonfinite posting facts');
  // Settlements the builder does not post from the stored rows alone.
  if (num(h.CRNT_ADJ_AMT) || num(h.SCHM_AMT) || num(h.OS_ADJ_AMT))
    return refuse('credit-note, scheme or outstanding adjustment settlement is not re-derived');
  if (
    r2(upiRows.reduce((s, r) => s + num(r.UPI_AMT), 0)) !== r2(num(h.UPI_AMT)) ||
    upiRows.some((r) => num(r.ISR_NO))
  )
    return refuse('payment ambiguity: UPI rows disagree with UPI_AMT');
  if (r2(orderRows.reduce((s, r) => s + num(r.ORD_AMT), 0)) !== r2(num(h.ADV_AMT)))
    return refuse('payment ambiguity: order-advance rows disagree with ADV_AMT');

  const ac = await load('AC_DATA'),
    roj = await load('ROJ_MEL_DATA', '', '"LEDR_KEY"'),
    taxRows = await load('TAX_DATA');
  if (
    [...ac, ...roj, ...taxRows].some(
      (r) => text(r.BOOK_NAME) && text(r.BOOK_NAME) !== text(b.MAIN_BOOK),
    )
  )
    return refuse('configuration drift: posting/source book coverage disagreement');

  const behavior = await resolveSettingsBehaviorTx(tx, scope);
  const rounding = await resolveRoundingPolicyTx(tx, scope);
  const rateUnfix = text(h.RATE_UNFIX).toUpperCase() === 'Y';
  const cardAdjust = text(h.CARD_ADJ).toUpperCase() === 'Y';
  if (cardAdjust !== behavior.cardCommissionAdjustment)
    return refuse('configuration drift: card commission adjustment');
  if (num(h.HM_TAX_AMT) && !behavior.salesWithHallmarkTax)
    return refuse('configuration drift: hallmark tax option');

  const book = await resolveBookPolicyTx(tx, scope, 'SALES', { includeRetired: true });
  const slot = (n: number) => resolveBookAccountTx(tx, scope, book, n);
  const slot1 = await slot(1);
  const items: Row[] = await tx.$queryRawUnsafe(
    `SELECT i."IT_CODE",i."IT_TYPE",i."IT_NAME",g."SALE_AC",g."PURC_AC" FROM "ITEM_MAST" i
       LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
      WHERE i.tenant_id=$1 AND i."CO_CODE"=$2 AND i."IT_CODE"::text=ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    [...details, ...oldRows].map((d) => text(d.IT_CODE)),
  );
  const itemOf = (code: unknown): Row | null => {
    const m = items.filter((i) => text(i.IT_CODE) === text(code));
    return m.length === 1 ? m[0]! : null;
  };
  const lines: SalePostingFacts['lines'] = [];
  for (const d of details) {
    const item = itemOf(d.IT_CODE);
    if (!item || !text(item.SALE_AC) || !text(item.IT_TYPE))
      return refuse('missing/ambiguous item, metal or group sale account');
    if (text(d.IT_TYPE) && text(d.IT_TYPE).toUpperCase() !== text(item.IT_TYPE).toUpperCase())
      return refuse('configuration drift: item metal type');
    lines.push({
      itCode: text(d.IT_CODE),
      revenueAc: text(item.SALE_AC),
      metal: text(item.IT_TYPE).toUpperCase(),
      itemName: text(item.IT_NAME),
      fine: num(d.ITM_FINE),
      net: num(d.NET_AMT),
      pcs: num(d.ITM_PCS),
      grossWt: num(d.ITM_GWT),
      netWt: num(d.ITM_NWT),
      rate: num(d.ITM_RATE),
      detail: d,
    });
  }

  const taxPolicy = await resolveTaxPolicyTx(tx, scope, {
    acCode: text(h.AC_CODE),
    taxPct: num(h.TAX_PRC),
    taxCode: text(h.TAX_CODE) || undefined,
  });
  if (text(taxPolicy.taxCode) !== text(h.TAX_CODE))
    return refuse('configuration drift: tax identity');
  if (text(taxPolicy.accountGstType ?? '') !== text(h.AC_GST_TYPE))
    return refuse('configuration drift: customer GST type');
  if (num(h.TAX_AMT) && taxPolicy.taxPct !== num(h.TAX_PRC))
    return refuse('configuration drift: tax rate');
  const interState = taxPolicy.interState;
  if (
    r2(num(h.CGST_TAX) + num(h.SGST_TAX) + num(h.IGST_TAX)) !== r2(num(h.TAX_AMT)) ||
    (interState ? num(h.CGST_TAX) || num(h.SGST_TAX) : num(h.IGST_TAX))
  )
    return refuse('older shape: inconsistent stored tax splits');
  const totals: BillTotals = {
    net: num(h.NET_AMT),
    discount: num(h.DISC_AMT),
    // As the writer: Net - Discount is not rounded on its own (TR_SALE.cs:18967), only the total is (SAL-494).
    taxable: r2(num(h.NET_AMT) - num(h.DISC_AMT)),
    tax: num(h.TAX_AMT),
    cgst: num(h.CGST_TAX),
    sgst: num(h.SGST_TAX),
    igst: num(h.IGST_TAX),
    roundOff: 0,
    total: rounding.roundBillTotal(r2(num(h.NET_AMT) - num(h.DISC_AMT)) + num(h.TAX_AMT)),
  };
  const lineNet = r2(details.reduce((s, d) => s + num(d.NET_AMT), 0));
  if (rounding.roundBillTotal(lineNet) !== totals.net)
    return refuse('configuration drift or older shape: header net differs from stored details');

  const grand = num(h.TOT_AMT);
  const tdsAmt = num(h.TDS_AMT);
  const tcs = num(h.TCS_AMT);
  const hmAmt = num(h.HM_AMT);
  const hmTax = num(h.HM_TAX_AMT);
  const hmCgst = interState ? 0 : rounding.roundTaxAmount(hmTax / 2);
  const roundOffAmt = num(h.ROF_AMT);
  const billGross =
    totals.net + totals.tax + hmAmt + hmTax + tcs + roundOffAmt - tdsAmt - totals.discount;
  if (rounding.roundBillTotal(billGross) !== grand)
    return refuse(
      'configuration drift or older shape: stored bill total disagrees with rounding policy',
    );

  const tds = tdsAmt ? await saleTaxAccountTx(tx, scope, h.TDS_CODE, 'TDS') : null;
  const tcsAccount = tcs ? await saleTaxAccountTx(tx, scope, h.TCS_CODE, 'TCS') : null;
  if ((tds?.parents ?? 0) > 1 || (tcsAccount?.parents ?? 0) > 1)
    return refuse('configuration drift: duplicate TDS/TCS parent');

  const kasar = num(h.KASAR_AMT),
    pointValue = num(h.POINT_VAL),
    postedCash = num(h.CASH_AMT),
    cashPaid = num(h.CASH_PAID),
    cardAmt = num(h.CARD_AMT),
    chequeAmt = num(h.CHQ_AMT);
  // writeSaleTx's control account is slot 1 on every path (salesAc is slot 1 too unless request-typed).
  const controlAc = slot1;
  const slot2 = postedCash || cashPaid ? await slot(2) : controlAc;
  const slot3 = kasar || pointValue ? await slot(3) : controlAc;
  const discountAc = totals.discount || roundOffAmt ? await slot(5) : '';
  const advanceAc = num(h.ADV_AMT) ? await slot(4) : '';
  const cardLegs = !cardAdjust || bookType === 'M' ? cardAmt : 0;
  if ((chequeAmt && !text(h.BANK_AC)) || (cardLegs && !text(h.CARD_AC)))
    return refuse('payment ambiguity: missing bank/card account');

  const prefix = args.slice(1).map(text).join('');
  const storedAc = (code: string) => ac.find((r) => text(r.LEDR_KEY) === prefix + code);
  // A tax code without TAX_AC posted to the request's account; only the stored tax leg can name it.
  let taxAc = taxPolicy.taxAc ?? '';
  if (!taxAc && (totals.tax || hmTax)) {
    const leg = storedAc(String(totals.tax ? SALE_LEG.tax : SALE_LEG.hallmarkTax).padStart(2, '0'));
    if (!leg || !text(leg.AC_CODE)) return refuse('ambiguous tax account evidence');
    taxAc = text(leg.AC_CODE);
  }
  // C13: a WALKIN bill saved before the web treated it as the cash party has a cash-paid pair that 00045 never gets, and
  // its old metal may stand on WALKIN itself. Only a new save of the bill puts both right, so it is not rewritten here.
  if (
    cashPaid &&
    bookType === 'T' &&
    isWalkInAccount(h.AC_CODE) &&
    storedAc(String(SALE_LEG.cashPaidTax).padStart(2, '0'))
  )
    return refuse(
      'older shape: cash paid of the cash sale party has its own ledger pair; open the bill and save it',
    );
  // The hallmark charge account and the old-metal fallback are request-typed; only the stored leg can name them.
  let hmChargeAc = '';
  if (hmAmt) {
    const leg = storedAc(String(SALE_LEG.hallmark).padStart(2, '0'));
    if (!leg || !text(leg.AC_CODE)) return refuse('ambiguous hallmark charge account evidence');
    hmChargeAc = text(leg.AC_CODE);
  }
  const oldMetal: SalePostingFacts['oldMetal'] = [];
  for (const g of oldRows) {
    const purcAc =
      text(itemOf(g.IT_CODE)?.PURC_AC) || (await postedBuiltInAccountTx(tx, scope, 'OLDGOLD', ac));
    if (!purcAc)
      return refuse('old metal without a group purchase account (request-typed fallback)');
    oldMetal.push({ row: g, ac: purcAc, amount: num(g.NET_AMT) });
  }
  const party: Row[] = oldRows.length
    ? await tx.$queryRawUnsafe(
        `SELECT "AC_NAME" FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"::text=$3::text
          ORDER BY ("LC_CODE"::text=$4) DESC, row_id LIMIT 1`,
        scope.tenantId,
        scope.coCode,
        text(h.AC_CODE),
        scope.lcCode,
      )
    : [];

  const incomeLegs = linePathBook
    ? lines.map((l, i) => ({ ac: l.revenueAc, amount: l.net, srNo: i + 1 }))
    : undefined;
  const key = {
    CO_CODE: scope.coCode,
    LC_CODE: scope.lcCode,
    CO_YEAR: scope.coYear,
    CO_BOOK: scope.coBook,
    VCH_NO: voucherNo,
  };
  const hmTaxPct = behavior.salesWithHallmarkTax ? num(h.TAX_PRC) : 0;
  const facts: SalePostingFacts = {
    key,
    acCode: text(h.AC_CODE),
    acName: String(h.AC_NAME ?? ''),
    // SL_DATA keeps '' for a sale saved without a name, where TAX_DATA keeps null: the stored register row tells.
    taxPartyName: text(h.AC_NAME) ? h.AC_NAME : (taxRows[0]?.PARTY_NAME ?? null),
    billNo: h.BILL_NO,
    voucherDescription: text(h.VCH_DESC),
    voucherDate: h.VCH_DATE,
    taxDate: h.VCH_DATE,
    entryTime: h.VCH_TIME,
    hdVchNo: h.HD_VCH_NO,
    mainUser: h.MAIN_USER,
    bookName: book.bookName,
    vchType: book.vchType,
    inout: book.inout,
    bookType,
    rateUnfix,
    totals,
    grand,
    incomeLegs,
    lines,
    accounts: {
      salesAc: slot1,
      controlAc,
      taxAc,
      roundAc: slot3,
      tdsAc: tds?.ac ?? '',
      tcsAc: tcsAccount?.ac ?? '',
      tcsName: tcsAccount?.name ?? '',
      hmChargeAc,
      discountAc,
      cashAc: slot2,
      cashPaidAc: slot2,
      bankAc: text(h.BANK_AC),
      cardAc: text(h.CARD_AC),
      kasarAc: slot3,
      advanceAc,
    },
    tdsAmt,
    tcs,
    hm: {
      amount: hmAmt,
      tax: hmTax,
      taxPct: hmTaxPct,
      cgst: hmCgst,
      sgst: r2(hmTax - hmCgst),
      igst: interState ? hmTax : 0,
    },
    roundOffAmt,
    postedCash,
    chequeAmt,
    cardLegs,
    cardAdjusted: cardAdjust && cardAmt !== 0 ? r2(cardAmt - num(h.CARD_COM_AMT)) : 0,
    upiLegs: upiRows.map((r) => ({
      srNo: num(r.SR_NO),
      ac: text(r.UPI_AC_CODE),
      amount: num(r.UPI_AMT),
    })),
    orders: orderRows.map((r) => ({ ordAcCode: text(r.ORD_AC_CODE), amount: num(r.ORD_AMT) })),
    orderAdjust: num(h.ADV_AMT),
    oldMetal,
    partyMasterName: text(party[0]?.AC_NAME),
    kasar,
    pointValue,
    cashPaidLegs:
      bookType === 'M' || (bookType === 'T' && !isWalkInAccount(h.AC_CODE)) ? cashPaid : 0,
    billOS: num(h.BILL_OS),
    tax: {
      policy: taxPolicy,
      interState,
      ratePct: num(h.TAX_PRC),
      writesRegister:
        bookType === 'T' && scope.coBook !== '099' && scope.coBook !== '199' && totals.net !== 0,
    },
  };
  const residue = {
    amount:
      rateUnfix || grand === 0
        ? 0
        : saleRoundingResidue(
            r2(grand + totals.discount + tdsAmt),
            [
              ...(incomeLegs ?? [{ amount: totals.net }]),
              { amount: totals.tax },
              { amount: hmAmt },
              { amount: hmTax },
              { amount: tcs },
            ],
            roundOffAmt,
          ),
    bound: saleRoundingBound(rounding.billTotalDecimals, linePathBook),
  };
  const posting = salePostInput(facts, residue);
  return {
    ...posting,
    configurationFingerprint: createHash('sha256')
      .update(
        JSON.stringify(
          {
            book: b,
            behavior,
            rounding,
            items: items.sort((a, c) => text(a.IT_CODE).localeCompare(text(c.IT_CODE))),
            taxPolicy: { ...taxPolicy, components: [...taxPolicy.components.entries()] },
            accounts: facts.accounts,
          },
          (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
        ),
      )
      .digest('hex'),
  };
}
