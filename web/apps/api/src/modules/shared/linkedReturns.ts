import { round } from '@datacare/core';

/**
 * WEB-CHANGE (DAY-002): a bill or purchase whose goods came back on a return voucher is not deleted, and the returned
 * goods are not taken off it, while that return stands. The desktop looks for no return (TR_SALE.cs:16113-16330,
 * TR_PURC.cs:13415-13460, TR_WH_SALE.cs:13508-13600) and leaves the piece in stock twice (sale) or taken out twice
 * (purchase). The approval issue needs nothing here: the desktop itself refuses its delete (TR_APR_ISU.cs:6627-6643).
 * See desktop-adaptations.md, "Linked returns".
 */
export interface VoucherRef {
  tenantId: string;
  coCode: string;
  lcCode: string;
  coYear: string;
  coBook: string;
  voucherNo: string;
}

interface StockLine {
  itCode?: unknown;
  tagNo?: unknown;
  netWt?: unknown;
}

interface ReturnedLine {
  itCode: string;
  tagNo: string;
  netWt: number;
  /** The return voucher in words: "Credit Note 00001 (book 346) of 30/03/2026". */
  voucher: string;
}

interface Family {
  /** What the voucher is called in the refusal. */
  document: string;
  /** The sign its own goods carry in MAIN_STOCK. */
  sign: '+' | '-';
  /** The returned lines `l` and their voucher `r`; $1 tenant, $2 company, $3 location, $4 year, $5 book, $6 number. */
  returned: string;
  /** More of them, whose return does not name this voucher. */
  unnamed?: string;
}

const text = (value: unknown): string => String(value ?? '').trim();
const isTag = (value: unknown): boolean => !['', 'N'].includes(text(value).toUpperCase());

const names = (row: string, no: string, book: string, year: string): string =>
  `btrim(${row}."${no}"::text)=$6 AND btrim(${row}."${book}"::text)=$5
     AND coalesce(nullif(btrim(${row}."${year}"::text),''),${row}."CO_YEAR"::text)=$4`;
const OF_VOUCHER = `l.tenant_id=r.tenant_id AND l."CO_CODE"=r."CO_CODE" AND l."LC_CODE"=r."LC_CODE"
     AND l."CO_YEAR"=r."CO_YEAR" AND l."CO_BOOK"=r."CO_BOOK" AND l."VCH_NO"=r."VCH_NO"`;

const FAMILIES = {
  // The return's header names the bill (TR_SALE_RTN: SL_DATA.ISU_*); an approval bill's names a TUR book, never this one.
  sale: {
    document: 'bill',
    sign: '-',
    returned: `"SL_DATA" r JOIN "MAIN_STOCK" l ON ${OF_VOUCHER} AND l."ITM_SIGN"='+'
      WHERE ${names('r', 'ISU_NO', 'ISU_DBCD', 'ISU_YRCD')} AND EXISTS (
        SELECT 1 FROM "SL_DETL_RTN" d WHERE d.tenant_id=r.tenant_id AND d."CO_CODE"=r."CO_CODE" AND d."LC_CODE"=r."LC_CODE"
           AND d."CO_YEAR"=r."CO_YEAR" AND d."CO_BOOK"=r."CO_BOOK" AND d."VCH_NO"=r."VCH_NO" AND d."IT_CODE"=l."IT_CODE")`,
    // SRT-170: a tag taken back without its bill is this one's when it came back under another id, not before the sale.
    unnamed: `"SL_DATA" r JOIN "SL_DETL_RTN" l ON ${OF_VOUCHER}
      JOIN "MAIN_STOCK" m ON m.tenant_id=l.tenant_id AND m."CO_CODE"=l."CO_CODE" AND m."LC_CODE"=l."LC_CODE"
       AND m."TAG_NO"=l."TAG_NO" AND m."IT_CODE"=l."IT_CODE" AND m."ITM_SIGN"='-'
       AND m."CO_YEAR"=$4 AND m."CO_BOOK"=$5 AND m."VCH_NO"=$6
      WHERE upper(btrim(l."TAG_NO"::text)) NOT IN ('','N') AND coalesce(l."VCH_SRNO",0)<>coalesce(m."VCH_SRNO",0)
        AND l."VCH_DATE"::date>=m."VCH_DATE"::date AND NOT (r."CO_YEAR"=$4 AND r."CO_BOOK"=$5 AND r."VCH_NO"=$6)
        AND NOT EXISTS (
          SELECT 1 FROM "SL_DETL" d WHERE d.tenant_id=r.tenant_id AND d."CO_CODE"=r."CO_CODE" AND d."LC_CODE"=r."LC_CODE"
             AND d."CO_YEAR"::text=coalesce(nullif(btrim(r."ISU_YRCD"::text),''),r."CO_YEAR"::text)
             AND d."CO_BOOK"::text=r."ISU_DBCD"::text AND d."VCH_NO"::text=r."ISU_NO"::text AND d."TAG_NO"=l."TAG_NO")`,
  },
  // PR_DATA.SL_BILL_* names the purchase on a return (TR_KR_ISU.cs:5074) and the sale on a linked old gold purchase.
  purchase: {
    document: 'purchase',
    sign: '+',
    returned: `"PR_DATA" r JOIN "MAIN_STOCK" l ON ${OF_VOUCHER} AND l."ITM_SIGN"='-'
      WHERE ${names('r', 'SL_BILL_NO', 'SL_BILL_DBCD', 'SL_BILL_YRCD')} AND EXISTS (
        SELECT 1 FROM "BOOK_DATA" k WHERE k.tenant_id=r.tenant_id AND k."CO_CODE"=r."CO_CODE" AND k."LC_CODE"=r."LC_CODE"
           AND k."CO_BOOK"=r."CO_BOOK" AND upper(btrim(k."MAIN_BOOK"))='PURC RETURN')`,
  },
  // Each line of a wholesale return names its own sale (TR_WH_SALE_RTN.cs:7336-7450).
  wholesale: {
    document: 'sale',
    sign: '-',
    returned: `"RATE_CUT_REC" r JOIN "RATE_CUT_REC" l ON l.row_id=r.row_id
      WHERE ${names('r', 'ISU_NO', 'ISU_DBCD', 'ISU_YRCD')} AND coalesce(r."WITH_STOCK",'Y')<>'N'`,
  },
} as const satisfies Record<string, Family>;

export type LinkedReturnFamily = keyof typeof FAMILIES;
type Refusal = new (message: string) => Error;

const keyParams = (v: VoucherRef) => [
  v.tenantId,
  v.coCode,
  v.lcCode,
  v.coYear,
  v.coBook,
  v.voucherNo,
];

async function returnedLinesTx(
  tx: any,
  family: Family,
  voucher: VoucherRef,
): Promise<ReturnedLine[]> {
  const lines = (from: string) => `SELECT l."IT_CODE" AS it_code, l."TAG_NO" AS tag_no,
                    coalesce(l."ITM_NWT",0)::float8 AS net_wt, r."CO_BOOK" AS book, r."VCH_NO" AS no,
                    to_char(r."VCH_DATE",'DD/MM/YYYY') AS day
               FROM ${from} AND r.tenant_id=$1 AND r."CO_CODE"=$2 AND r."LC_CODE"=$3`;
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT x.*, coalesce((SELECT b."BOOK_NAME" FROM "BOOK_DATA" b WHERE b.tenant_id=$1 AND b."CO_CODE"=$2
              AND b."LC_CODE"=$3 AND b."CO_BOOK"=x.book LIMIT 1),'return') AS book_name
       FROM (${[family.returned, ...(family.unnamed ? [family.unnamed] : [])].map(lines).join(' UNION ALL ')}) x
      ORDER BY x.day, x.book, x.no`,
    ...keyParams(voucher),
  );
  return rows.map((row) => ({
    itCode: text(row.it_code),
    tagNo: text(row.tag_no),
    netWt: Number(row.net_wt),
    voucher: `${text(row.book_name)} ${text(row.no)} (book ${text(row.book)}) of ${text(row.day)}`,
  }));
}

/** The goods the saved voucher itself moved. */
export async function voucherStockLinesTx(
  tx: any,
  family: LinkedReturnFamily,
  voucher: VoucherRef,
): Promise<StockLine[]> {
  return tx.$queryRawUnsafe(
    `SELECT "IT_CODE" AS "itCode", "TAG_NO" AS "tagNo", coalesce("ITM_NWT",0)::float8 AS "netWt" FROM "MAIN_STOCK"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6
        AND "ITM_SIGN"='${FAMILIES[family].sign}'`,
    ...keyParams(voucher),
  );
}

/** Refuse the delete of a voucher whose goods came back. */
export async function assertNoLinkedReturnTx(
  tx: any,
  name: LinkedReturnFamily,
  voucher: VoucherRef,
  Refuse: Refusal,
): Promise<void> {
  const family = FAMILIES[name];
  const [first] = await returnedLinesTx(tx, family, voucher);
  if (first)
    throw new Refuse(
      `This ${family.document} cannot be deleted: its goods came back on ${first.voucher}. Delete that voucher first.`,
    );
}

/**
 * Call before the stored voucher is rewritten; the answer refuses an edit that takes returned goods off it, given the
 * lines the voucher has after the edit: a returned tag that is gone, or loose goods of an item below the weight that came
 * back. A voucher that already stood below it (an old one) may be saved as it is.
 */
export async function linkedReturnGuardTx(
  tx: any,
  name: LinkedReturnFamily,
  voucher: VoucherRef,
  Refuse: Refusal,
): Promise<(lines: ReadonlyArray<StockLine>) => void> {
  const family = FAMILIES[name];
  const returned = await returnedLinesTx(tx, family, voucher);
  if (!returned.length) return () => {};
  const stored = await voucherStockLinesTx(tx, name, voucher);
  const tagOn = (lines: ReadonlyArray<StockLine>, tag: string) =>
    lines.some((line) => text(line.tagNo) === tag);
  const weight = (lines: ReadonlyArray<StockLine>, item: string) =>
    round(
      lines
        .filter((line) => text(line.itCode) === item)
        .reduce((sum, line) => sum + (Number(line.netWt) || 0), 0),
      3,
    );
  const loose = (lines: ReadonlyArray<StockLine>) => lines.filter((line) => !isTag(line.tagNo));
  // Loose goods may come back as a tag the return itself made (TR_SALE_RTN.cs:4596-4604): not a tag of this voucher.
  const cameLoose = returned.filter((back) => !isTag(back.tagNo) || !tagOn(stored, back.tagNo));
  return (lines) => {
    for (const back of returned) {
      const end = `came back on ${back.voucher}. Delete that voucher first.`;
      if (!cameLoose.includes(back)) {
        if (!tagOn(lines, back.tagNo))
          throw new Refuse(
            `Tag ${back.tagNo} cannot be taken off this ${family.document}: it ${end}`,
          );
        continue;
      }
      const left = weight(loose(lines), back.itCode);
      const came = weight(cameLoose, back.itCode);
      if (left < came && left < weight(loose(stored), back.itCode))
        throw new Refuse(
          `Item ${back.itCode} cannot go below ${came.toFixed(3)} g on this ${family.document}: that weight ${end}`,
        );
    }
  };
}
