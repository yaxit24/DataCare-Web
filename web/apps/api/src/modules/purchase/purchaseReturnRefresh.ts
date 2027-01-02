import { createHash } from 'node:crypto';
import { billTotals, purchaseReturnRoundingPolicy, round } from '@datacare/core';
import { type RefreshCandidate, type RefreshVoucherScope } from '../finance/contraRefresh.js';
import { receiptLegs } from '../finance/tender.js';
import { materializeVoucherRowsTx, type LedgerLine } from '../posting/posting.js';
import { resolveBookAccountTx, resolveBookPolicyTx } from '../shared/bookPolicy.js';
import { resolveRoundingPolicyTx } from '../shared/roundingPolicyLoader.js';
import { buildPurchaseReturnRojmel, rojmelMetalFor } from '../shared/rojmel.js';
import { gstTaxRows } from '../shared/taxDataRows.js';
import { resolveTaxPolicyTx } from '../shared/taxPolicy.js';
import { configurationDrift, positionalLedgerShape } from '../utilities/accountRefreshEvidence.js';
import { buildExpenseLegs } from './purchase.js';
import { buildPurchaseReturnLedger } from './purchaseReturn.js';

type Row = Record<string, any>;
const text = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => Number(v ?? 0);
const r2 = (n: number) => round(n, 2);

/** TR_KR_ISU's book: BOOK_DATA.MAIN_BOOK 'PURC RETURN', outward (bookPolicy.ts workflowPolicy, Ac_Ledr.cs:484). */
export const PURCHASE_RETURN_REFRESH_BOOKS = ['PURC RETURN'] as const;

/**
 * Preview only. The desktop rebuilds a purchase return with Purc_Rtn_Ledr / Purc_Rtn_Rojmel / Purc_Rtn_GST from
 * PR_DATA and PR_DETL (unified/src/csharp/DataCareNext/Ac_Ledr.cs:481-564, Ac_Rojmel.cs:763-796, Ac_Tax.cs:229-250;
 * MS_UPDATE.cs:2572-2576). The web check re-derives what `writePurchaseReturnTx` posts from the same stored rows,
 * with the writer's own builders (buildPurchaseReturnLedger, buildExpenseLegs, receiptLegs,
 * buildPurchaseReturnRojmel, gstTaxRows), and writes nothing. What the stored rows cannot settle leaves the voucher
 * unverified: request-typed accounts, settings changed since the save, tender the writer does not post, and postings
 * in a layout the web writer does not produce (the desktop's own leg keys among them).
 */
export async function derivePurchaseReturnPostingsTx(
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
  const load = (table: string, order = 'row_id'): Promise<Row[]> =>
    tx.$queryRawUnsafe(
      `SELECT t.*, "VCH_DATE"::text AS "VCH_DATE"${table.startsWith('PR_') ? ', "VCH_TIME"::text AS "VCH_TIME"' : ''} FROM "${table}" t WHERE ${where} ORDER BY ${order}`,
      ...args,
    );
  const heads = await load('PR_DATA');
  if (heads.length !== 1) return refuse('older shape: expected exactly one PR_DATA header');
  const h = heads[0]!;
  if (!text(h.AC_CODE) || !text(h.VCH_DATE) || !text(h.VCH_TIME))
    return refuse('older shape: missing party, date or time');
  if (!/^\d{5}$/.test(text(voucherNo))) return refuse('older shape: unsupported voucher numbering');
  // No CUR_USE filter: a retired book keeps its vouchers, and Purc_Rtn_Ledr joins on CO_BOOK only (Ac_Ledr.cs:484).
  const books: Row[] = await tx.$queryRawUnsafe(
    `SELECT * FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4`,
    ...args.slice(0, 3),
    scope.coBook,
  );
  const b = books[0];
  if (
    books.length !== 1 ||
    text(b?.MAIN_BOOK).toUpperCase() !== 'PURC RETURN' ||
    text(b?.BOOK_INOUT).toUpperCase() !== 'O'
  )
    return refuse('unsupported or ambiguous purchase-return book coverage');
  // Purc_Rtn_GST posts the GST register only for a tax-invoice book (Ac_Tax.cs:229-246, BOOK_TYPE 'T').
  // Purc_Rtn_Ledr posts the line's group PURC_AC only on an ITM_TYPE 'A' book (leg STR(SR_NO)+'10', Ac_Ledr.cs:518);
  // any other book posts slot 1 (legs 11, or 12 and 13 with slot 4, :522-527). The web return writer always posts
  // the group accounts (purchaseReturn.ts buildExpenseLegs; plan B42), so a non-'A' book cannot be checked.
  if (text(b!.ITM_TYPE).toUpperCase() !== 'A')
    return refuse(
      "book ITM_TYPE is not 'A': Purc_Rtn_Ledr posts slot 1 there (Ac_Ledr.cs:522-527), the web writer the group accounts (B42)",
    );
  if (num(h.TAX_AMT) && text(b!.BOOK_TYPE).toUpperCase() !== 'T')
    return refuse('unsupported tax-register book coverage: Purc_Rtn_GST requires BOOK_TYPE T');
  // Branches the web writer never takes: Purc_Rtn_Ledr's RATE_UNFIX 'Y' legs (:487-532), hallmark, TCS, TDS and a
  // typed round-off row (the web stores ROF_AMT 0, purchaseReturn.ts header). Not re-derived.
  if (text(h.RATE_UNFIX).toUpperCase() === 'Y')
    return refuse('rate-unfixed return (RATE_UNFIX Y) is not re-derived');
  if (['HM_AMT', 'HM_TAX_AMT', 'TCS_AMT', 'TDS_AMT', 'ROF_AMT'].some((c) => num(h[c])))
    return refuse('hallmark, TCS, TDS or round-off amounts the web return writer does not post');
  // Purc_Rtn_GST writes the pre-discount A.NET_AMT with A.DISC_AMT and a separate '00' discount row
  // (Ac_Tax.cs:233, :237, :242-244); the web writer writes the taxable value after discount (plan B42, B128).
  if (num(h.DISC_AMT))
    return refuse(
      'discounted return: the web GST register rows are not Purc_Rtn_GST (Ac_Tax.cs:233-244; B42)',
    );

  const details = (await load('PR_DETL')).sort((x, y) => num(x.SR_NO) - num(y.SR_NO));
  const identity = ['CO_CODE', 'LC_CODE', 'CO_YEAR', 'CO_BOOK', 'VCH_NO', 'AC_CODE'];
  if (
    !details.length ||
    details.some(
      (d, i) => num(d.SR_NO) !== i + 1 || identity.some((c) => text(d[c]) !== text(h[c])),
    )
  )
    return refuse('older shape: missing details, conflicting identity or non-contiguous serials');
  const money = ['NET_AMT', 'DISC_AMT', 'TAX_AMT', 'TAX_PRC', 'CGST_TAX', 'SGST_TAX', 'IGST_TAX'];
  const tender = ['TOT_AMT', 'CASH_AMT', 'CHQ_AMT', 'CARD_AMT', 'KASAR_AMT', 'BILL_OS'];
  const lineMoney = [
    'ITM_AMT',
    'LBR_AMT',
    'OTH_AMT',
    'NET_AMT',
    'ITM_FINE',
    'ITM_RATE',
    'LBR_RATE',
  ];
  const finite = (r: Row, cols: string[]) => cols.every((c) => Number.isFinite(num(r[c])));
  if (!finite(h, [...money, ...tender]) || details.some((d) => !finite(d, lineMoney)))
    return refuse('older shape: nonfinite posting facts');
  // receiptLegs posts positive amounts only; a negative tender has no stored leg to explain it.
  if (['CASH_AMT', 'CHQ_AMT', 'CARD_AMT', 'KASAR_AMT'].some((c) => num(h[c]) < 0))
    return refuse('payment ambiguity: negative tender');
  if ((num(h.CHQ_AMT) || num(h.CARD_AMT)) && !text(h.BANK_AC))
    return refuse('payment ambiguity: missing bank account');
  if (
    r2(num(h.TOT_AMT) - num(h.CASH_AMT) - num(h.CHQ_AMT) - num(h.CARD_AMT) - num(h.KASAR_AMT)) !==
    r2(num(h.BILL_OS))
  )
    return refuse('payment ambiguity: stored outstanding disagrees with the tender');

  const taxPolicy = await resolveTaxPolicyTx(tx, scope, {
    acCode: text(h.AC_CODE),
    taxPct: num(h.TAX_PRC),
    taxCode: text(h.TAX_CODE) || undefined,
  });
  if (text(taxPolicy.taxCode) !== text(h.TAX_CODE))
    return refuse('configuration drift: tax identity');
  if (text(taxPolicy.accountGstType ?? '') !== text(h.AC_GST_TYPE))
    return refuse('configuration drift: supplier GST type');
  const interState = taxPolicy.interState;
  // The writer falls back to a request-typed tax account (input.taxAc ?? 'GSTINPUT') when TAX_MAST names none.
  if (num(h.TAX_AMT) && !taxPolicy.taxAc)
    return refuse('the tax account was request-typed (TAX_MAST has no TAX_AC)');
  const taxAc = taxPolicy.taxAc ?? '';

  // The writer's totals: billTotals over the stored line nets with the return rounding policy.
  const rounding = await resolveRoundingPolicyTx(tx, scope);
  const lineNetTotal = details.reduce((sum, d) => sum + num(d.NET_AMT), 0);
  const totals = billTotals(
    {
      lineNetTotal,
      discountAmount: num(h.DISC_AMT),
      taxRatePct: num(h.TAX_PRC),
      interState,
    },
    purchaseReturnRoundingPolicy(rounding),
  );
  const stored = {
    net: num(h.NET_AMT),
    discount: num(h.DISC_AMT),
    tax: num(h.TAX_AMT),
    cgst: num(h.CGST_TAX),
    sgst: num(h.SGST_TAX),
    igst: num(h.IGST_TAX),
    total: num(h.TOT_AMT),
  };
  if (Object.entries(stored).some(([k, v]) => r2(totals[k as keyof typeof stored]) !== r2(v)))
    return refuse(
      'configuration drift or older shape: stored totals disagree with the stored lines under the rounding policy',
    );

  const book = await resolveBookPolicyTx(tx, scope, 'PURCHASE RETURN', { includeRetired: true });
  const slot = (n: number) => resolveBookAccountTx(tx, scope, book, n);
  const controlAc = await slot(1);
  const cashAc = r2(num(h.CASH_AMT)) !== 0 ? await slot(2) : controlAc;
  const kasarAc = r2(num(h.KASAR_AMT)) !== 0 ? await slot(3) : controlAc;
  const items: Row[] = await tx.$queryRawUnsafe(
    `SELECT i."IT_CODE",i."IT_NAME",i."IT_TYPE",g."PURC_AC" FROM "ITEM_MAST" i
       LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
      WHERE i.tenant_id=$1 AND i."CO_CODE"=$2 AND i."IT_CODE"::text=ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    details.map((d) => text(d.IT_CODE)),
  );
  const itemOf = (code: unknown) => {
    const m = items.filter((i) => text(i.IT_CODE) === text(code));
    return m.length === 1 ? m[0]! : null;
  };
  for (const d of details)
    if (!text(itemOf(d.IT_CODE)?.PURC_AC))
      return refuse('missing/ambiguous item or group purchase account');

  const key = {
    CO_CODE: scope.coCode,
    LC_CODE: scope.lcCode,
    CO_YEAR: scope.coYear,
    CO_BOOK: scope.coBook,
    VCH_NO: voucherNo,
  };
  const purcAc = (d: Row) => text(itemOf(d.IT_CODE)!.PURC_AC);
  const ledger: LedgerLine[] = buildPurchaseReturnLedger({
    key,
    acCode: text(h.AC_CODE),
    purchaseAc: controlAc,
    taxAc,
    roundAc: kasarAc,
    controlAc,
    vchType: book.vchType,
    totals,
    expenseLegs: buildExpenseLegs(
      details.map((d) => ({ net: num(d.NET_AMT), ac: purcAc(d) })),
      totals.taxable,
      lineNetTotal,
    ),
  });
  const settled = receiptLegs(
    { ...key, VCH_TYPE: book.vchType },
    {
      partyAc: text(h.AC_CODE),
      cashAmt: num(h.CASH_AMT),
      chequeAmt: num(h.CHQ_AMT),
      cardAmt: num(h.CARD_AMT),
      kasar: num(h.KASAR_AMT),
      cashAc,
      bankAc: text(h.BANK_AC) || undefined,
      kasarAc,
    },
  );
  ledger.push(...settled.legs);
  // The writer's legs take the voucher date and the header's clock from its write set (enrichLedgerLine); the check
  // has no header row to post, so both come from the stored header as text and keep their wall clock.
  for (const line of ledger)
    Object.assign(line, { VCH_DATE: h.VCH_DATE, ENTRY_TIME: h.VCH_TIME } as Record<
      string,
      unknown
    >);

  const rojmel = buildPurchaseReturnRojmel(
    {
      scope: { coCode: scope.coCode, lcCode: scope.lcCode, coYear: scope.coYear },
      key,
      coBook: scope.coBook,
      vchNo: voucherNo,
      vchDate: h.VCH_DATE,
      vchType: book.vchType,
      bookName: book.bookName,
      partyName: h.AC_NAME ?? '',
      partyCode: text(h.AC_CODE),
    },
    details.map((d, index) => {
      const item = itemOf(d.IT_CODE)!;
      return {
        lineNo: index + 1,
        purcAc: purcAc(d),
        metal: rojmelMetalFor(item.IT_TYPE),
        amount: r2(num(d.ITM_AMT) + num(d.LBR_AMT) + num(d.OTH_AMT)),
        itemAmount: num(d.ITM_AMT),
        labourRate: num(d.LBR_RATE),
        labourAmount: num(d.LBR_AMT),
        otherAmount: num(d.OTH_AMT),
        netAmount: num(d.NET_AMT),
        pcs: num(d.ITM_PCS),
        grossWt: num(d.ITM_GWT),
        netWt: num(d.ITM_NWT),
        touch: num(d.ITM_TOUCH),
        wastage: num(d.ITM_WEST_PRC),
        fine: num(d.ITM_FINE),
        rate: num(d.ITM_RATE),
        itemCode: text(d.IT_CODE),
        itemName: text(item.IT_NAME),
      };
    }),
    {
      slot1Ac: controlAc,
      slot3Ac: kasarAc,
      slot5Ac: kasarAc,
      taxAc,
      taxAmount: totals.tax,
      billOutstanding: num(h.BILL_OS),
      chequeAc: text(h.BANK_AC) || undefined,
      chequeAmount: r2(num(h.CHQ_AMT)),
      cardAc: text(h.BANK_AC) || undefined,
      cardAmount: r2(num(h.CARD_AMT)),
      kasarAmount: settled.kasar,
      discountAmount: r2(num(h.DISC_AMT)),
      roundOff: 0,
    },
  );
  const taxRows =
    totals.tax !== 0
      ? gstTaxRows(
          {
            ...key,
            TRAN_TYPE: 'P',
            BOOK_NAME: book.bookName,
            VCH_DATE: h.VCH_DATE,
            AC_CODE: text(h.AC_CODE),
            PARTY_NAME: h.AC_NAME ?? null,
            NET_AMT: totals.taxable,
            DISC_AMT: totals.discount,
            TOT_AMT: totals.total,
            TAX_SIGN: '+',
            TAX_CODE: taxPolicy.taxCode,
          },
          taxPolicy,
          {
            interState,
            ratePct: num(h.TAX_PRC),
            igst: totals.igst,
            sgst: totals.sgst,
            cgst: totals.cgst,
          },
        )
      : [];
  const posting: RefreshCandidate = {
    ledger: { table: 'AC_DATA', lines: ledger },
    bookName: book.bookName,
    writes: [
      ...(taxRows.length ? [{ table: 'TAX_DATA', rows: taxRows }] : []),
      ...(rojmel.length ? [{ table: 'ROJ_MEL_DATA', rows: rojmel }] : []),
    ],
  };

  const storedRows = new Map<string, Row[]>([
    ['AC_DATA', await load('AC_DATA')],
    ['ROJ_MEL_DATA', await load('ROJ_MEL_DATA', '"LEDR_KEY"')],
    ['TAX_DATA', await load('TAX_DATA')],
  ]);
  const prefix = args.slice(1).map(text).join('');
  if (!positionalLedgerShape(storedRows.get('AC_DATA')!, prefix))
    return refuse(
      'ledger keys are not the web writer layout (desktop Purc_Rtn_Ledr or an older writer); not re-derived',
    );
  if (
    [...storedRows.values()]
      .flat()
      .some((r) => text(r.BOOK_NAME) && text(r.BOOK_NAME) !== text(b!.MAIN_BOOK))
  )
    return refuse('configuration drift: posting/source book coverage disagreement');
  const drift = configurationDrift(
    storedRows,
    await materializeVoucherRowsTx(tx, scope.tenantId, posting),
  );
  if (drift) return refuse(drift);
  return {
    ...posting,
    configurationFingerprint: createHash('sha256')
      .update(
        JSON.stringify(
          {
            book: b,
            rounding,
            items: items.sort((x, y) => text(x.IT_CODE).localeCompare(text(y.IT_CODE))),
            taxPolicy: { ...taxPolicy, components: [...taxPolicy.components.entries()] },
            accounts: { controlAc, cashAc, kasarAc, taxAc },
          },
          (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
        ),
      )
      .digest('hex'),
  };
}
