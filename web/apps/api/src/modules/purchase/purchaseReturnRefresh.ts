import { createHash } from 'node:crypto';
import { postedBuiltInAccountTx } from '../masters/builtInAccounts.js';
import { billTotals, purchaseReturnRoundingPolicy, round } from '@datacare/core';
import { type RefreshCandidate, type RefreshVoucherScope } from '../finance/contraRefresh.js';
import { materializeVoucherRowsTx } from '../posting/posting.js';
import {
  BookPolicyValidationError,
  resolveBookAccountTx,
  resolveBookPolicyTx,
} from '../shared/bookPolicy.js';
import { resolveRoundingPolicyTx } from '../shared/roundingPolicyLoader.js';
import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import { gstTaxRows } from '../shared/taxDataRows.js';
import { resolveTaxPolicyTx } from '../shared/taxPolicy.js';
import { configurationDrift } from '../utilities/accountRefreshEvidence.js';
import { readWholesaleSettingsTx } from '../sales/rateCutMasters.js';
import {
  buildPurchaseReturnDayBook,
  buildPurchaseReturnLedger,
  type PurchaseReturnPostingFacts,
} from './purchaseReturnPosting.js';

type Row = Record<string, any>;
const text = (v: unknown) => String(v ?? '').trim();
const num = (v: unknown) => Number(v ?? 0);
const r2 = (n: number) => round(n, 2);

/** TR_KR_ISU's book: BOOK_DATA.MAIN_BOOK 'PURC RETURN', outward (bookPolicy.ts workflowPolicy, Ac_Ledr.cs:484). */
export const PURCHASE_RETURN_REFRESH_BOOKS = ['PURC RETURN'] as const;

/**
 * Preview only. The desktop rebuilds a purchase return with Purc_Rtn_Ledr / Purc_Rtn_Rojmel / Purc_Rtn_GST from
 * PR_DATA and PR_DETL (unified/src/csharp/DataCareNext/Ac_Ledr.cs:481-564, Ac_Rojmel.cs:763-796, Ac_Tax.cs:229-250;
 * MS_UPDATE.cs:2572-2576). The web check re-derives the same postings from the stored rows with the writer's own
 * builders (buildPurchaseReturnLedger and buildPurchaseReturnDayBook, the ports of Purc_Rtn_Ledr and Purc_Rtn_Rojmel,
 * B42; gstTaxRows) and writes nothing. What the stored rows cannot settle leaves the voucher unverified: rate-unfixed,
 * hallmark, TCS and TDS amounts the web writer never posts, request-typed accounts, header amounts the stored lines
 * do not give, and settings changed since the save. A return posted in an older web layout (legs 51, 52, ...) is
 * reported as differing: Purc_Rtn_Ledr would rebuild it.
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
  // The tax leg and its day-book row are posted on every book (Ac_Ledr.cs:532, Ac_Rojmel.cs:777; B292); only the GST
  // register asks for a tax-invoice book (Ac_Tax.cs:229-246). A register on another book means the book was changed.
  if (text(b!.BOOK_TYPE).toUpperCase() !== 'T' && (await load('TAX_DATA')).length)
    return refuse(
      'configuration drift: Purc_Rtn_GST requires BOOK_TYPE T, the voucher has a GST register',
    );
  // Branches the web writer never takes: Purc_Rtn_Ledr's RATE_UNFIX 'Y' legs (:487-517, :554), hallmark, TCS and TDS.
  if (text(h.RATE_UNFIX).toUpperCase() === 'Y')
    return refuse('rate-unfixed return (RATE_UNFIX Y) is not re-derived');
  if (['HM_AMT', 'HM_TAX_AMT', 'TCS_AMT', 'TDS_AMT'].some((c) => num(h[c])))
    return refuse('hallmark, TCS or TDS amounts the web return writer does not post');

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
  if (num(h.CHQ_AMT) && !text(h.BANK_AC)) return refuse('payment ambiguity: missing bank account');
  if (num(h.CARD_AMT) && !text(h.CARD_AC))
    return refuse('payment ambiguity: missing card account (CARD_AC)');
  if (
    r2(num(h.TOT_AMT) - num(h.CASH_AMT) - num(h.CHQ_AMT) - num(h.CARD_AMT) - num(h.KASAR_AMT)) !==
    r2(num(h.BILL_OS))
  )
    return refuse('payment ambiguity: stored outstanding disagrees with the tender');
  // Legs 12/13 read the header's LBR_AMT and OTH_AMT (Ac_Ledr.cs:527-529), which TR_KR_ISU fills from the line totals.
  const sum = (col: string) => r2(details.reduce((s, d) => s + num(d[col]), 0));
  if (r2(num(h.LBR_AMT)) !== sum('LBR_AMT') || r2(num(h.OTH_AMT)) !== sum('OTH_AMT'))
    return refuse('older shape: header labour/other totals disagree with the lines');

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
  // A tax code without TAX_AC posts to the company's own GST account; a request-typed one cannot be derived.
  const taxAc =
    taxPolicy.taxAc ??
    (num(h.TAX_AMT)
      ? await postedBuiltInAccountTx(tx, scope, 'GSTINPUT', await load('AC_DATA'))
      : '');
  if (num(h.TAX_AMT) && !taxAc)
    return refuse('the tax account was request-typed (TAX_MAST has no TAX_AC)');

  // The writer's totals: billTotals over the stored line nets with the return rounding policy.
  const rounding = await resolveRoundingPolicyTx(tx, scope);
  const lineNetTotal = details.reduce((sum, d) => sum + num(d.NET_AMT), 0);
  const totalsOf = (exactTaxable: boolean) =>
    billTotals(
      {
        lineNetTotal,
        discountAmount: num(h.DISC_AMT),
        taxRatePct: num(h.TAX_PRC),
        interState,
        exactTaxable,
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
  // A return saved before PRT-115 rounded the taxable amount to whole rupees; its stored totals stay as they are.
  const totals = [totalsOf(true), totalsOf(false)].find((t) =>
    Object.entries(stored).every(([k, v]) => r2(t[k as keyof typeof stored]) === r2(v)),
  );
  if (!totals)
    return refuse(
      'configuration drift or older shape: stored totals disagree with the stored lines under the rounding policy',
    );

  const book = await resolveBookPolicyTx(tx, scope, 'PURCHASE RETURN', { includeRetired: true });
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
  const itmType = text(b!.ITM_TYPE).toUpperCase();
  const behavior = await resolveSettingsBehaviorTx(tx, scope);
  const { tradeFine } = await readWholesaleSettingsTx(tx, scope.tenantId, scope.coCode);
  const charges = r2(num(h.LBR_AMT) + num(h.OTH_AMT));
  const controlAc = await slot(1);
  const cashAc = r2(num(h.CASH_AMT)) !== 0 ? await slot(2) : null;
  const kasarAc =
    r2(num(h.KASAR_AMT)) !== 0 || r2(num(h.ROF_AMT)) !== 0 ? await slot(3) : await optionalSlot(3);
  const slot4Ac = behavior.purchaseWithLabour
    ? null
    : itmType !== 'A' && charges !== 0
      ? await slot(4)
      : await optionalSlot(4);
  const slot5Ac = await optionalSlot(5);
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
  const parties: Row[] = details.some((d) => num(d.ITM_AMT) === 0 && num(d.ITM_FINE) !== 0)
    ? await tx.$queryRawUnsafe(
        `SELECT "AC_NAME" FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
          ORDER BY ("LC_CODE"::text=$4) DESC, row_id LIMIT 1`,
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
  const facts: PurchaseReturnPostingFacts = {
    key,
    vchType: book.vchType,
    bookName: book.bookName,
    itmType,
    header: h,
    lines: details.map((d) => ({
      srNo: num(d.SR_NO),
      purcAc: text(itemOf(d.IT_CODE)!.PURC_AC),
      itemName: text(itemOf(d.IT_CODE)!.IT_NAME),
      row: d,
    })),
    partyMasterName: text(parties[0]?.AC_NAME),
    purchaseWithLabour: behavior.purchaseWithLabour,
    tradeFine,
    accounts: {
      slot1: controlAc,
      slot2: cashAc,
      slot3: kasarAc,
      slot4: slot4Ac,
      slot5: slot5Ac,
      tax: taxAc || null,
      tcs: null,
    },
  };
  const ledger = buildPurchaseReturnLedger(facts);
  const rojmel = buildPurchaseReturnDayBook(facts);
  // As the writer: rows for every NET_AMT <> 0 on a T book whose tax code has component rows (Ac_Tax.cs:242-246).
  const hasComponents = (interState ? [3] : [1, 2]).some((n) => taxPolicy.components.has(n));
  const taxRows =
    text(b!.BOOK_TYPE).toUpperCase() === 'T' &&
    totals.net !== 0 &&
    (totals.tax !== 0 || hasComponents)
      ? gstTaxRows(
          {
            ...key,
            TRAN_TYPE: 'P',
            BOOK_NAME: book.bookName,
            VCH_DATE: h.VCH_DATE,
            AC_CODE: text(h.AC_CODE),
            PARTY_NAME: h.AC_NAME ?? null,
            // B206: Purc_Rtn_GST copies the pre-discount PR_DATA.NET_AMT beside DISC_AMT (Ac_Tax.cs:242).
            NET_AMT: totals.net,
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
            accounts: { controlAc, cashAc, kasarAc, slot4Ac, slot5Ac, taxAc },
            settings: { itmType, purchaseWithLabour: behavior.purchaseWithLabour, tradeFine },
          },
          (_key, value) => (typeof value === 'bigint' ? value.toString() : value),
        ),
      )
      .digest('hex'),
  };
}
