import { createHash } from 'node:crypto';
import { postedBuiltInAccountTx } from '../masters/builtInAccounts.js';
import { round, saleReturnSettlement, salesReturnRoundingPolicy } from '@datacare/core';
import { type RefreshCandidate, type RefreshVoucherScope } from '../finance/contraRefresh.js';
import { materializeVoucherRowsTx } from '../posting/posting.js';
import {
  BookPolicyValidationError,
  resolveBookAccountTx,
  resolveBookPolicyTx,
} from '../shared/bookPolicy.js';
import { resolveRoundingPolicyTx } from '../shared/roundingPolicyLoader.js';
import { resolveTaxPolicyTx } from '../shared/taxPolicy.js';
import { configurationDrift } from '../utilities/accountRefreshEvidence.js';
import { saleReturnDayBookTaxAcTx } from './saleReturnDayBook.js';
import { saleReturnHeaderAmounts } from './saleReturnHeaderAmounts.js';
import {
  buildSaleReturnLedger,
  buildSaleReturnRojmel,
  type SaleReturnPostingFacts,
} from './saleReturnPosting.js';
import { saleReturnGstRows } from './saleReturnTax.js';

type Row = Record<string, any>;
const text = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => Number(v ?? 0);
const r2 = (n: number) => round(n, 2);

/** TR_SALE_RTN's book: BOOK_DATA.MAIN_BOOK 'SALES RETURNE' (sic), inward (Ac_Ledr.cs:1324, bookPolicy.ts). */
export const SALE_RETURN_REFRESH_BOOKS = ['SALES RETURNE'] as const;

/** The header columns BILL_TOTAL fills (TR_SALE_RTN.cs:12623-12809), compared with what the stored lines give. */
const SETTLEMENT_COLUMNS = [
  'NET_AMT',
  'RTN_NET_AMT',
  'TOT_AMT',
  'RTN_TOT_AMT',
  'TAX_AMT',
  'CGST_TAX',
  'SGST_TAX',
  'IGST_TAX',
  'CASH_AMT',
  'RTN_CASH_AMT',
  'CHQ_AMT',
  'RTN_CHQ_AMT',
  'CARD_AMT',
  'RTN_CARD_AMT',
  'KASAR_AMT',
  'RTN_KASAR_AMT',
] as const;

/**
 * Preview only. The desktop rebuilds a sales return with SaleReturn_Ledr / SaleReturn_RojMel / Sales_Rtn_GST from
 * SL_DATA, SL_DETL_RTN (the items taken back) and SL_DETL (the items given, G202)
 * (unified/src/csharp/DataCareNext/Ac_Ledr.cs:1321-1396, Ac_Rojmel.cs:584-613, Ac_Tax.cs:179-202; MS_UPDATE.cs:2532-2536).
 * The web check re-derives the same three from the stored rows with the writer's own builders (buildSaleReturnLedger,
 * buildSaleReturnRojmel, saleReturnGstRows, B43) and writes nothing. Rate-unfixed returns, hallmark/TCS/TDS amounts,
 * a discount (older web returns: the desktop return has none), request-typed accounts, header amounts the stored lines
 * do not give, and settings changed since the save leave the voucher unverified.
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
      `SELECT t.*, "VCH_DATE"::text AS "VCH_DATE"${['SL_DATA', 'SL_DETL', 'SL_DETL_RTN'].includes(table) ? ', "VCH_TIME"::text AS "VCH_TIME"' : ''} FROM "${table}" t WHERE ${where} ORDER BY ${order}`,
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
  const bookType = text(b!.BOOK_TYPE).toUpperCase();
  // SaleReturn_Ledr's RATE_UNFIX 'Y' legs (:1328-1349) and hallmark legs: the web return writer posts neither.
  if (text(h.RATE_UNFIX).toUpperCase() === 'Y')
    return refuse('rate-unfixed return (RATE_UNFIX Y) is not re-derived');
  if (['HM_AMT', 'HM_TAX_AMT', 'TCS_AMT', 'TDS_AMT', 'ROF_AMT'].some((c) => num(h[c])))
    return refuse('hallmark, TCS, TDS or round-off amounts the web return writer does not post');
  // The desktop return writes DISC_AMT 0 (TR_SALE_RTN.cs:12631); only an older web return carries a discount.
  if (num(h.DISC_AMT))
    return refuse(
      'discounted return: an older web return; the desktop return has no bill discount (TR_SALE_RTN.cs:12627-12631)',
    );

  const returned = (await load('SL_DETL_RTN', '"SR_NO"')).sort(
    (x, y) => num(x.SR_NO) - num(y.SR_NO),
  );
  const issued = (await load('SL_DETL', '"SR_NO",row_id')).sort(
    (x, y) => num(x.SR_NO) - num(y.SR_NO),
  );
  const identity = ['CO_CODE', 'LC_CODE', 'CO_YEAR', 'CO_BOOK', 'VCH_NO', 'AC_CODE'];
  // A row taken off the grid leaves a gap: a note can hold only line 2 (B291). A serial names one line all the same.
  const shaped = (rows: Row[]) =>
    rows.every(
      (d, i) =>
        Number.isInteger(num(d.SR_NO)) &&
        num(d.SR_NO) > (i ? num(rows[i - 1]!.SR_NO) : 0) &&
        identity.every((c) => text(d[c]) === text(h[c])),
    );
  if (!returned.length && !issued.length)
    return refuse('older shape: missing details, conflicting identity or repeated serials');
  if (!shaped(returned) || !shaped(issued))
    return refuse('older shape: missing details, conflicting identity or repeated serials');
  const finite = (r: Row, cols: readonly string[]) => cols.every((c) => Number.isFinite(num(r[c])));
  if (
    !finite(h, [...SETTLEMENT_COLUMNS, 'TAX_PRC', 'UPI_AMT', 'BILL_OS', 'RTN_BILL_OS']) ||
    [...returned, ...issued].some(
      (d) => !finite(d, ['NET_AMT', 'ITM_PCS', 'ITM_GWT', 'ITM_NWT', 'ITM_RATE']),
    )
  )
    return refuse('older shape: nonfinite posting facts');

  // The desktop stores TAX_CODE '0', which TAX_MAST does not have, on a return without tax (B290).
  const untaxed = text(h.TAX_CODE) === '0' && !num(h.TAX_PRC) && !num(h.TAX_AMT);
  const taxCode = untaxed ? '' : text(h.TAX_CODE);
  const taxPolicy = await resolveTaxPolicyTx(tx, scope, {
    acCode: text(h.AC_CODE),
    taxPct: num(h.TAX_PRC),
    taxCode: taxCode || undefined,
  });
  if (text(taxPolicy.taxCode) !== taxCode) return refuse('configuration drift: tax identity');
  if (text(taxPolicy.accountGstType ?? '') !== text(h.AC_GST_TYPE))
    return refuse('configuration drift: customer GST type');
  // A tax code without TAX_AC posts to the company's own GST account; a request-typed one cannot be derived.
  const taxAc =
    taxPolicy.taxAc ??
    (num(h.TAX_AMT) ? await postedBuiltInAccountTx(tx, scope, 'GST', await load('AC_DATA')) : '');
  if (num(h.TAX_AMT) && !taxAc)
    return refuse('the tax account was request-typed (TAX_MAST has no TAX_AC)');

  // BILL_TOTAL from the stored lines (TR_SALE_RTN.cs:16381-16429): the side, the tax and the totals the header must hold.
  const rounding = await resolveRoundingPolicyTx(tx, scope);
  const settlement = saleReturnSettlement(
    {
      issuedLineNet: issued.reduce((sum, d) => sum + num(d.NET_AMT), 0),
      returnedLineNet: returned.reduce((sum, d) => sum + num(d.NET_AMT), 0),
      taxRatePct: num(h.TAX_PRC),
      interState: taxPolicy.interState,
    },
    salesReturnRoundingPolicy(rounding),
  );
  const onSide = (sale: string, rtn: string) =>
    settlement.side === 'payment' ? num(h[rtn]) : num(h[sale]);
  const tender = {
    cash: onSide('CASH_AMT', 'RTN_CASH_AMT'),
    cheque: onSide('CHQ_AMT', 'RTN_CHQ_AMT'),
    card: onSide('CARD_AMT', 'RTN_CARD_AMT'),
    upi: num(h.UPI_AMT),
    kasar: onSide('KASAR_AMT', 'RTN_KASAR_AMT'),
  };
  // A SaleReturn_Ledr leg posts a positive amount only; a negative tender has no stored leg to explain it.
  if (Object.values(tender).some((v) => v < 0)) return refuse('payment ambiguity: negative tender');
  if ((tender.cheque || tender.upi) && !text(h.BANK_AC))
    return refuse('payment ambiguity: missing bank account');
  if (tender.card && !text(h.CARD_AC)) return refuse('payment ambiguity: missing card account');
  const expected = saleReturnHeaderAmounts(settlement, tender);
  if (
    r2(expected.BILL_OS ?? 0) !== r2(num(h.BILL_OS)) ||
    r2(expected.RTN_BILL_OS ?? 0) !== r2(num(h.RTN_BILL_OS))
  )
    return refuse('payment ambiguity: stored outstanding disagrees with the refund');
  if (SETTLEMENT_COLUMNS.some((c) => r2(expected[c] ?? 0) !== r2(num(h[c]))))
    return refuse(
      'configuration drift or older shape: stored totals disagree with the stored lines under the rounding policy',
    );

  const book = await resolveBookPolicyTx(tx, scope, 'SALES RETURN', { includeRetired: true });
  const slot = (n: number) => resolveBookAccountTx(tx, scope, book, n);
  const optionalSlot = async (n: number): Promise<string | null> => {
    try {
      return await slot(n);
    } catch (error) {
      if (error instanceof BookPolicyValidationError && /is missing$/.test(error.message))
        return null;
      throw error;
    }
  };
  const controlAc = await slot(1);
  const cashAc = r2(tender.cash) !== 0 ? await slot(2) : null;
  // Legs 28/29 take the refund kasar to slot 3 and legs 26/27 the received kasar to slot 4 (Ac_Ledr.cs:1377-1384).
  const kasarSlot = settlement.side === 'payment' ? 3 : 4;
  const slot3 =
    r2(tender.kasar) === 0 ? null : kasarSlot === 3 ? await slot(3) : await optionalSlot(3);
  const slot4 =
    r2(tender.kasar) === 0 ? null : kasarSlot === 4 ? await slot(4) : await optionalSlot(4);
  const codes = [...new Set([...returned, ...issued].map((d) => text(d.IT_CODE)))];
  const items: Row[] = await tx.$queryRawUnsafe(
    `SELECT i."IT_CODE",i."IT_NAME",g."SALE_AC" FROM "ITEM_MAST" i
       LEFT JOIN "GROUP_MAST" g ON g.tenant_id=i.tenant_id AND g."CO_CODE"=i."CO_CODE" AND g."GR_CODE"=i."GR_CODE"
      WHERE i.tenant_id=$1 AND i."CO_CODE"=$2 AND i."IT_CODE"::text=ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    codes,
  );
  const item = (code: unknown): Row | undefined => {
    const m = items.filter((i) => text(i.IT_CODE) === text(code));
    return m.length === 1 && text(m[0]!.SALE_AC) ? m[0] : undefined;
  };
  if (codes.some((code) => !item(code)))
    return refuse('missing/ambiguous item or group sale account');
  const parties: Row[] =
    num(h.TAX_AMT) || r2(tender.kasar)
      ? await tx.$queryRawUnsafe(
          `SELECT "AC_NAME" FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
              AND ("LC_CODE" IS NULL OR btrim("LC_CODE"::text)='' OR "LC_CODE"::text=$4)
            ORDER BY CASE WHEN "LC_CODE"::text=$4 THEN 0 ELSE 1 END,row_id LIMIT 1`,
          scope.tenantId,
          scope.coCode,
          text(h.AC_CODE),
          scope.lcCode,
        )
      : [];

  const key = {
    CO_CODE: scope.coCode,
    LC_CODE: scope.lcCode,
    CO_YEAR: scope.coYear,
    CO_BOOK: scope.coBook,
    VCH_NO: voucherNo,
  };
  const line = (d: Row) => ({
    srNo: num(d.SR_NO),
    saleAc: text(item(d.IT_CODE)!.SALE_AC),
    itemName: text(item(d.IT_CODE)!.IT_NAME),
    row: d,
  });
  const dayBookTax = await saleReturnDayBookTaxAcTx(tx, scope, taxAc);
  const facts: SaleReturnPostingFacts = {
    key,
    vchType: book.vchType,
    bookName: book.bookName,
    bookType,
    header: h,
    partyMasterName: text(parties[0]?.AC_NAME),
    returned: returned.map(line),
    issued: issued.map(line),
    accounts: { control: controlAc, tax: taxAc, dayBookTax, cash: cashAc, slot3, slot4 },
  };
  const ledger = buildSaleReturnLedger(facts);
  const rojmel = buildSaleReturnRojmel(facts);
  const taxRows = saleReturnGstRows({
    bookType,
    key,
    bookName: book.bookName,
    vchDate: h.VCH_DATE,
    acCode: text(h.AC_CODE),
    acName: h.AC_NAME,
    taxCode: taxPolicy.taxCode,
    policy: taxPolicy,
    interState: taxPolicy.interState,
    ratePct: num(h.TAX_PRC),
    rtnNet: num(h.RTN_NET_AMT),
    rtnTotal: num(h.RTN_TOT_AMT),
    tax: settlement,
  });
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
  // Sales_Rtn_GST writes the register only for a tax-invoice book (Ac_Tax.cs:191-195): a register on a book that is
  // not one now means the book changed since the save, not a voucher to repair.
  if (bookType !== 'T' && storedRows.get('TAX_DATA')!.length)
    return refuse(
      'configuration drift: the book is not a tax-invoice book (BOOK_TYPE T) but the voucher has a GST register',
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
            accounts: { controlAc, cashAc, slot3, slot4, taxAc, dayBookTax },
          },
          (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
        ),
      )
      .digest('hex'),
  };
}
