import { createHash } from 'node:crypto';
import { billTotals, round, salesReturnRoundingPolicy } from '@datacare/core';
import { type RefreshCandidate, type RefreshVoucherScope } from '../finance/contraRefresh.js';
import { payoutLegs } from '../finance/tender.js';
import { materializeVoucherRowsTx, type LedgerLine } from '../posting/posting.js';
import { resolveBookAccountTx, resolveBookPolicyTx } from '../shared/bookPolicy.js';
import { resolveRoundingPolicyTx } from '../shared/roundingPolicyLoader.js';
import { buildSaleRojmel, rojmelMetalFor } from '../shared/rojmel.js';
import { gstTaxRows } from '../shared/taxDataRows.js';
import { resolveTaxPolicyTx } from '../shared/taxPolicy.js';
import { configurationDrift, positionalLedgerShape } from '../utilities/accountRefreshEvidence.js';
import { buildIncomeLegs } from './sales.js';
import { buildReturnLedger } from './salesReturn.js';

type Row = Record<string, any>;
const text = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => Number(v ?? 0);
const r2 = (n: number) => round(n, 2);

/** TR_SALE_RTN's book: BOOK_DATA.MAIN_BOOK 'SALES RETURNE' (sic), inward (Ac_Ledr.cs:1324, bookPolicy.ts). */
export const SALE_RETURN_REFRESH_BOOKS = ['SALES RETURNE'] as const;

/** The header's return-side amounts, sale column -> return column (TR_SALE_RTN.cs:12623-12809). */
const RETURN_SIDE = {
  net: ['NET_AMT', 'RTN_NET_AMT'],
  total: ['TOT_AMT', 'RTN_TOT_AMT'],
  cash: ['CASH_AMT', 'RTN_CASH_AMT'],
  cheque: ['CHQ_AMT', 'RTN_CHQ_AMT'],
  card: ['CARD_AMT', 'RTN_CARD_AMT'],
  kasar: ['KASAR_AMT', 'RTN_KASAR_AMT'],
  outstanding: ['BILL_OS', 'RTN_BILL_OS'],
} as const;

/**
 * Where the stored header keeps the return's own amounts. The desktop writes them to the RTN_* columns and keeps the
 * sale columns for the exchange side of the voucher (TR_SALE_RTN.cs:12623-12809); a web return saved before plan
 * item B04 kept them in the sale columns. A header with amounts on both sides carries an exchange sale, which the web
 * return writer does not post.
 */
function returnSideOf(h: Row): Record<keyof typeof RETURN_SIDE, number> | null {
  const sale = Object.values(RETURN_SIDE).some(([s]) => num(h[s]) !== 0);
  const rtn = Object.values(RETURN_SIDE).some(([, r]) => num(h[r]) !== 0);
  if (sale && rtn) return null;
  const col = rtn ? 1 : 0;
  return Object.fromEntries(
    Object.entries(RETURN_SIDE).map(([k, cols]) => [k, num(h[cols[col]])]),
  ) as Record<keyof typeof RETURN_SIDE, number>;
}

/**
 * Preview only. The desktop rebuilds a sales return with SaleReturn_Ledr / SaleReturn_RojMel / Sales_Rtn_GST from
 * SL_DATA, SL_DETL_RTN and the exchange lines in SL_DETL (unified/src/csharp/DataCareNext/Ac_Ledr.cs:1321-1396,
 * Ac_Rojmel.cs:584-616, Ac_Tax.cs:179-204; MS_UPDATE.cs:2532-2536). The web check re-derives what
 * `createSaleReturn` posts from the same stored rows, with the writer's own builders (buildReturnLedger,
 * buildIncomeLegs, payoutLegs, buildSaleRojmel, gstTaxRows), and writes nothing. Exchange sales, rate-unfixed
 * returns, request-typed accounts, settings changed since the save and postings in a layout the web writer does not
 * produce (the desktop's own SaleReturn_Ledr keys among them) leave the voucher unverified.
 */
export async function deriveSaleReturnPostingsTx(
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
      `SELECT t.*, "VCH_DATE"::text AS "VCH_DATE"${table === 'SL_DATA' ? ', "VCH_TIME"::text AS "VCH_TIME"' : ''} FROM "${table}" t WHERE ${where} ORDER BY ${order}`,
      ...args,
    );
  const heads = await load('SL_DATA');
  if (heads.length !== 1) return refuse('older shape: expected exactly one SL_DATA header');
  const h = heads[0]!;
  if (!text(h.AC_CODE) || !text(h.VCH_DATE) || !text(h.VCH_TIME))
    return refuse('older shape: missing party, date or time');
  if (!/^\d{5}$/.test(text(voucherNo))) return refuse('older shape: unsupported voucher numbering');
  // No CUR_USE filter: SaleReturn_Ledr joins BOOK_DATA on CO_BOOK only (Ac_Ledr.cs:1324).
  const books: Row[] = await tx.$queryRawUnsafe(
    `SELECT * FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_BOOK"=$4`,
    ...args.slice(0, 3),
    scope.coBook,
  );
  const b = books[0];
  if (
    books.length !== 1 ||
    text(b?.MAIN_BOOK).toUpperCase() !== 'SALES RETURNE' ||
    text(b?.BOOK_INOUT).toUpperCase() !== 'I'
  )
    return refuse('unsupported or ambiguous sales-return book coverage');
  // Sales_Rtn_GST posts the GST register only for a tax-invoice book (Ac_Tax.cs:179-204, BOOK_TYPE 'T').
  if (num(h.TAX_AMT) && text(b!.BOOK_TYPE).toUpperCase() !== 'T')
    return refuse('unsupported tax-register book coverage: Sales_Rtn_GST requires BOOK_TYPE T');
  // SaleReturn_Ledr's RATE_UNFIX 'Y' legs (:1328-1349) and hallmark legs: the web return writer posts neither.
  if (text(h.RATE_UNFIX).toUpperCase() === 'Y')
    return refuse('rate-unfixed return (RATE_UNFIX Y) is not re-derived');
  if (['HM_AMT', 'HM_TAX_AMT', 'TCS_AMT', 'TDS_AMT', 'ROF_AMT'].some((c) => num(h[c])))
    return refuse('hallmark, TCS, TDS or round-off amounts the web return writer does not post');
  // Sales_Rtn_GST writes NET_AMT = RTN_NET_AMT before discount, DISC_AMT 0 and TOT_AMT = RTN_TOT_AMT on the
  // CGST/SGST rows (Ac_Tax.cs:191-199) and a separate '00' discount row (:187); the web writer writes the taxable
  // value after discount with DISC_AMT (plan B43, B128).
  if (num(h.DISC_AMT))
    return refuse(
      'discounted return: the web GST register rows are not Sales_Rtn_GST (Ac_Tax.cs:187-199; B43)',
    );
  // The interstate (IGST) row takes TOT_AMT from the sale-side columns (Ac_Tax.cs:183) and is not written for books
  // 099 and 199 (:183, :185, :187); the CGST/SGST rows are written for every book (:191-199). The web writer posts
  // neither rule (B43), so such a voucher's register cannot be checked.
  if (num(h.TAX_AMT) && text(h.AC_GST_TYPE).toUpperCase() === 'I')
    return refuse(
      'interstate return: Sales_Rtn_GST IGST row (Ac_Tax.cs:183) is not re-derived (B43)',
    );
  if (num(h.TAX_AMT) && ['099', '199'].includes(text(scope.coBook)))
    return refuse(
      'book 099/199: Sales_Rtn_GST excludes it from some rows only (Ac_Tax.cs:183-199)',
    );
  const side = returnSideOf(h);
  if (!side)
    return refuse(
      'exchange sale on the return voucher (sale and return amounts) is not re-derived',
    );
  // Legs 10/11 of SaleReturn_Ledr post the exchange lines kept in SL_DETL (Ac_Ledr.cs:1351-1354).
  if ((await load('SL_DETL')).length)
    return refuse('exchange sale lines (SL_DETL) on the return voucher are not re-derived');

  const details = (await load('SL_DETL_RTN', '"SR_NO"')).sort(
    (x, y) => num(x.SR_NO) - num(y.SR_NO),
  );
  const identity = ['CO_CODE', 'LC_CODE', 'CO_YEAR', 'CO_BOOK', 'VCH_NO', 'AC_CODE'];
  if (
    !details.length ||
    details.some(
      (d, i) => num(d.SR_NO) !== i + 1 || identity.some((c) => text(d[c]) !== text(h[c])),
    )
  )
    return refuse('older shape: missing details, conflicting identity or non-contiguous serials');
  const finite = (r: Row, cols: string[]) => cols.every((c) => Number.isFinite(num(r[c])));
  if (
    !finite(h, ['DISC_AMT', 'TAX_AMT', 'TAX_PRC', 'CGST_TAX', 'SGST_TAX', 'IGST_TAX', 'UPI_AMT']) ||
    !Object.values(side).every(Number.isFinite) ||
    details.some((d) => !finite(d, ['NET_AMT', 'ITM_PCS', 'ITM_GWT', 'ITM_NWT', 'ITM_RATE']))
  )
    return refuse('older shape: nonfinite posting facts');
  const upi = num(h.UPI_AMT);
  // payoutLegs posts positive amounts only; a negative tender has no stored leg to explain it.
  if ([side.cash, side.cheque, side.card, side.kasar, upi].some((v) => v < 0))
    return refuse('payment ambiguity: negative tender');
  if ((side.cheque || side.card || upi) && !text(h.BANK_AC))
    return refuse('payment ambiguity: missing bank account');
  if (
    r2(side.total - side.cash - side.cheque - side.card - upi - side.kasar) !== r2(side.outstanding)
  )
    return refuse('payment ambiguity: stored outstanding disagrees with the refund');

  const taxPolicy = await resolveTaxPolicyTx(tx, scope, {
    acCode: text(h.AC_CODE),
    taxPct: num(h.TAX_PRC),
    taxCode: text(h.TAX_CODE) || undefined,
  });
  if (text(taxPolicy.taxCode) !== text(h.TAX_CODE))
    return refuse('configuration drift: tax identity');
  if (text(taxPolicy.accountGstType ?? '') !== text(h.AC_GST_TYPE))
    return refuse('configuration drift: customer GST type');
  const interState = taxPolicy.interState;
  // The writer falls back to a request-typed account (input.taxAc ?? 'GST') when TAX_MAST names none.
  if (num(h.TAX_AMT) && !taxPolicy.taxAc)
    return refuse('the tax account was request-typed (TAX_MAST has no TAX_AC)');
  const taxAc = taxPolicy.taxAc ?? '';

  const rounding = await resolveRoundingPolicyTx(tx, scope);
  const lineNetTotal = details.reduce((sum, d) => sum + num(d.NET_AMT), 0);
  const totals = billTotals(
    { lineNetTotal, discountAmount: num(h.DISC_AMT), taxRatePct: num(h.TAX_PRC), interState },
    salesReturnRoundingPolicy(rounding),
  );
  const stored = {
    net: side.net,
    discount: num(h.DISC_AMT),
    tax: num(h.TAX_AMT),
    cgst: num(h.CGST_TAX),
    sgst: num(h.SGST_TAX),
    igst: num(h.IGST_TAX),
    total: side.total,
  };
  if (Object.entries(stored).some(([k, v]) => r2(totals[k as keyof typeof stored]) !== r2(v)))
    return refuse(
      'configuration drift or older shape: stored totals disagree with the stored lines under the rounding policy',
    );

  const book = await resolveBookPolicyTx(tx, scope, 'SALES RETURN', { includeRetired: true });
  const slot = (n: number) => resolveBookAccountTx(tx, scope, book, n);
  const controlAc = await slot(1);
  const cashAc = r2(side.cash) !== 0 ? await slot(2) : controlAc;
  const kasarAc = r2(side.kasar) !== 0 ? await slot(3) : controlAc;
  const items: Row[] = await tx.$queryRawUnsafe(
    `SELECT i."IT_CODE",g."SALE_AC" FROM "ITEM_MAST" i
       LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
      WHERE i.tenant_id=$1 AND i."CO_CODE"=$2 AND i."IT_CODE"::text=ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    details.map((d) => text(d.IT_CODE)),
  );
  const saleAc = (d: Row): string => {
    const m = items.filter((i) => text(i.IT_CODE) === text(d.IT_CODE));
    return m.length === 1 ? text(m[0]!.SALE_AC) : '';
  };
  if (details.some((d) => !saleAc(d)))
    return refuse('missing/ambiguous item or group sale account');

  const key = {
    CO_CODE: scope.coCode,
    LC_CODE: scope.lcCode,
    CO_YEAR: scope.coYear,
    CO_BOOK: scope.coBook,
    VCH_NO: voucherNo,
  };
  const ledger: LedgerLine[] = buildReturnLedger({
    key,
    acCode: text(h.AC_CODE),
    salesAc: controlAc,
    taxAc,
    roundAc: kasarAc,
    controlAc,
    vchType: book.vchType,
    totals,
    incomeLegs: buildIncomeLegs(
      details.map((d) => ({ net: num(d.NET_AMT), ac: saleAc(d) })),
      totals.taxable,
      lineNetTotal,
    ),
  });
  const refund = payoutLegs(
    { ...key, VCH_TYPE: book.vchType },
    {
      partyAc: text(h.AC_CODE),
      cashAmt: side.cash,
      chequeAmt: side.cheque,
      cardAmt: side.card,
      upiAmt: upi,
      kasar: side.kasar,
      cashAc,
      bankAc: text(h.BANK_AC) || undefined,
      kasarAc,
    },
  );
  ledger.push(...refund.legs);
  // The writer's legs take the voucher date and the header's clock from its write set (enrichLedgerLine); the check
  // has no header row to post, so both come from the stored header as text and keep their wall clock.
  for (const line of ledger)
    Object.assign(line, { VCH_DATE: h.VCH_DATE, ENTRY_TIME: h.VCH_TIME } as Record<
      string,
      unknown
    >);

  const rojmel = buildSaleRojmel(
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
    details.map((d, index) => ({
      lineNo: index + 1,
      revenueAc: saleAc(d),
      amount: num(d.NET_AMT),
      metal: rojmelMetalFor(d.IT_TYPE),
      pcs: num(d.ITM_PCS),
      grossWt: num(d.ITM_GWT),
      netWt: num(d.ITM_NWT),
      rate: num(d.ITM_RATE),
    })),
    { taxAc, taxAmount: totals.tax, partyAmount: totals.total },
    false,
  );
  const taxRows =
    totals.tax !== 0
      ? gstTaxRows(
          {
            ...key,
            TRAN_TYPE: 'S',
            BOOK_NAME: book.bookName,
            VCH_DATE: h.VCH_DATE,
            AC_CODE: text(h.AC_CODE),
            PARTY_NAME: h.AC_NAME ?? null,
            NET_AMT: totals.taxable,
            DISC_AMT: totals.discount,
            TOT_AMT: totals.total,
            TAX_SIGN: '-',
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
      'ledger keys are not the web writer layout (desktop SaleReturn_Ledr or an older writer); not re-derived',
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
