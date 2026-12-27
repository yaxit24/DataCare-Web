/**
 * The stock rows of one year in the one-database web: its own MAIN_STOCK rows plus the openings that Balance TrFr
 * carries into it without posting them (B125, WP-C1F).
 *
 * The desktop's new year is a database of its own, and its opening stock is MAIN_STOCK rows dated the day before the
 * year opens (the year's stock report adds every signed row, RP_STOCK.cs:4284):
 *   - the carried items, one 'ITOBL' row per ITM_OPBL row, TR_TYPE 'P', '+', AC_CODE '00000', no counter, KR_FINE =
 *     ITM_FINE (Ac_Stock.cs:11-17 Itm_Opbl_Stk). The Item Stock carry writes the ITM_OPBL rows, from the closed year's
 *     untagged closing (BtmSchm.cs:2933);
 *   - the carried tags, one 'TAGOP' row per tag still in stock at the closing date, TR_TYPE 'P', '+', AC_CODE '', in book
 *     '000' (Ac_Stock.cs:22-29 Tag_Opbl_Stk over the BAR_DETL rows Rtl_BarData copies, BtmSchm.cs:2349-2362, :2627). A tag
 *     is in stock when Σ(+VCH_SRNO for '+', −VCH_SRNO otherwise) of its instance (tag, VCH_SRNO, item) is above 0.
 *
 * The web keeps every year in one database and its other stock readers sum every year (stock.ts onHandNet, Tag Stock),
 * so the carry posts no MAIN_STOCK row (Q9, ops/balanceTransfer.ts) and a reader that is scoped to one year builds
 * the same opening rows here:
 *   - carried items: the year's ITM_OPBL rows marked CARRIED_FROM. A hand-keyed opening has its own 'ITOBL' MAIN_STOCK
 *     rows (stock/itemOpening.ts), which the first branch already holds, so it is never counted twice;
 *   - carried tags: each tag instance whose signed balance over the rows of the earlier years is above 0, as its latest
 *     '+' row (counter, design and size) with the weights and amounts of the tag itself (B327). A tag instance the year already holds an opening row
 *     for (a desktop new-year database imported with its own 'TAGOP' rows) is not added a second time.
 *
 * A carried item the shop changes on Item Opening (TR_ITM_OPBL.cs:1414-1455; IOP-032) has the new figures in ITM_OPBL, and
 * new minus carried as MAIN_STOCK rows of their own (BOOK_NAME 'ITM CORR', dated as the opening): the readers of every
 * year count history + correction. A reader of one year takes the new figures from ITM_OPBL, so it leaves those rows out
 * (`notStockCorrection`); this relation does.
 *
 * The Item Stock carry reads this same relation for the year it closes, without the tag branch: a year that itself
 * opened with a carry closes with that carry included, so the carry of the third year is right, not just the second.
 */

export const STOCK_CORRECTION_BOOK_NAME = 'ITM CORR';

/** SQL: the MAIN_STOCK row is not the correction of a carried item opening, for a reader of one year's own rows. */
export function notStockCorrection(alias = ''): string {
  const a = alias ? `${alias}.` : '';
  return `NOT (coalesce(${a}"CO_BOOK"::text,'')='000' AND coalesce(${a}"BOOK_NAME"::text,'')='${STOCK_CORRECTION_BOOK_NAME}')`;
}

/** The `$n` placeholders the caller has bound for the year to read. */
export interface YearStockBinds {
  tenant: string;
  /** The company; null reads every company of the tenant (CO_STK_MERGE = Y, RP_STOCK.cs:4284). */
  company: string | null;
  /** The location; null reads every location (FinalLc blank, Ac_Final.cs:40). */
  location: string | null;
  year: string;
}

/** The MAIN_STOCK columns a stock reader takes from every branch, after `tenant_id` and `row_id`. */
const STOCK_COLUMNS = [
  'CO_CODE',
  'LC_CODE',
  'CO_YEAR',
  'CO_BOOK',
  'VCH_NO',
  'SR_NO',
  'VCH_DATE',
  'AC_CODE',
  'IT_CODE',
  'TAG_NO',
  'TBL_CODE',
  'TR_TYPE',
  'ITM_SIGN',
  'ITM_PCS',
  'ITM_GWT',
  'ITM_NWT',
  'ITM_FINE',
  'KR_FINE',
  'DATA_TYPE',
  'DESIGN_NO',
  'ITM_SIZE',
  'ITM_LOT',
  'ITM_AMT',
  'ITM_MRP',
] as const;

/** The opening book of a new year (Rtl_BarData writes its tags into book '000', BtmSchm.cs:2627). */
const OPENING_BOOK = '000';
/** The first voucher of that book (BtmSchm.cs:2324 `text = "00001"`). */
const OPENING_VOUCHER = '00001';
const OPENING_PARTY = '00000';

/** `alias`'s own columns in the shared order, e.g. `m.tenant_id, m.row_id, m."CO_CODE", ...`. */
const columnsOf = (alias: string): string =>
  [`${alias}.tenant_id`, `${alias}.row_id`, ...STOCK_COLUMNS.map((c) => `${alias}."${c}"`)].join(
    ', ',
  );

/**
 * The year's stock rows as a table expression, `( … ) a`: every column of STOCK_COLUMNS with `tenant_id` and `row_id`.
 * `tags: false` leaves out the carried tags (the Item Stock carry reads untagged stock only).
 */
export function yearStockRowsSql(b: YearStockBinds, opts: { tags: boolean }): string {
  const forCompany = (alias: string, column = 'CO_CODE'): string =>
    b.company ? ` AND ${alias}."${column}" = ${b.company}` : '';
  const atLocation = (alias: string): string =>
    b.location ? ` AND ${alias}."LC_CODE" = ${b.location}` : '';
  /**
   * The opening date of the year, per company (a merged report spans companies, each with its own YEAR_MAST row).
   * `afterAnother` keeps only a year that has an earlier one, so the first year reads nothing from MAIN_STOCK for tags.
   */
  const yearsSql = (alias: string, afterAnother = false): string =>
    `SELECT ${alias}.tenant_id, ${alias}."CO_CODE" AS co_code, ${alias}."CO_YEAR" AS co_year,
            NULLIF(btrim(${alias}."OP_DATE"), '')::date AS op
       FROM "YEAR_MAST" ${alias}
      WHERE ${alias}.tenant_id = ${b.tenant}${forCompany(alias)} AND ${alias}."CO_YEAR" = ${b.year}${
        afterAnother
          ? `
        AND EXISTS (SELECT 1 FROM "YEAR_MAST" e
                     WHERE e.tenant_id = ${alias}.tenant_id AND e."CO_CODE" = ${alias}."CO_CODE"
                       AND e."CO_YEAR" <> ${alias}."CO_YEAR"
                       AND NULLIF(btrim(e."OP_DATE"), '')::date < NULLIF(btrim(${alias}."OP_DATE"), '')::date)`
          : ''
      }`;

  const own = `SELECT ${columnsOf('m')}
    FROM "MAIN_STOCK" m
   WHERE m.tenant_id = ${b.tenant}${forCompany('m')}${atLocation('m')} AND m."CO_YEAR" = ${b.year}
     AND ${notStockCorrection('m')}`;

  const items = `SELECT o.tenant_id, o.row_id, o."CO_CODE", o."LC_CODE", o."CO_YEAR", o."CO_BOOK", o."VCH_NO", o."SR_NO",
         y.op - 1, '${OPENING_PARTY}'::text, o."IT_CODE", 'N'::text, ''::text, 'P'::text, '+'::text,
         o."ITM_PCS", o."ITM_GWT", o."ITM_NWT", o."ITM_FINE", o."ITM_FINE",
         COALESCE(NULLIF(o."DATA_TYPE", ''), 'A'), ''::text, ''::text, ''::text, o."ITM_AMT", 0::numeric
    FROM "ITM_OPBL" o
    JOIN (${yearsSql('yo')}) y ON y.tenant_id = o.tenant_id AND y.co_code = o."CO_CODE" AND y.op IS NOT NULL
   WHERE o.tenant_id = ${b.tenant}${forCompany('o')}${atLocation('o')} AND o."CO_YEAR" = ${b.year}
     AND o."CARRIED_FROM" IS NOT NULL`;

  // B327: the carried tag has the tag's own weights and amounts (Rtl_BarData copies its BAR_DETL row,
  // BtmSchm.cs:2331-2362, and Tag_Opbl_Stk posts from it, Ac_Stock.cs:22-29), not those of its last stock row; an
  // instance without a BAR_DETL row keeps the stock row's.
  const tagOwn = (column: string) =>
    `CASE WHEN g.row_id IS NULL THEN l."${column}" ELSE g."${column}" END`;
  // The inner query finds the tag instances still in stock when the year opens and the row id of each one's latest
  // '+' row; the join then reads that row's columns. Driven from YEAR_MAST, so a year with no earlier year reads
  // nothing from MAIN_STOCK, and the first condition (no row of its own) lets the planner skip the arm altogether
  // for a company that has only this year.
  const tags = `SELECT l.tenant_id, l.row_id, l."CO_CODE", l."LC_CODE", t.co_year, '${OPENING_BOOK}'::text, '${OPENING_VOUCHER}'::text, 1,
         t.op - 1, ''::text, l."IT_CODE", l."TAG_NO", l."TBL_CODE", 'P'::text, '+'::text,
         ${tagOwn('ITM_PCS')}, ${tagOwn('ITM_GWT')}, ${tagOwn('ITM_NWT')}, ${tagOwn('ITM_FINE')}, ${tagOwn('KR_FINE')},
         l."DATA_TYPE", l."DESIGN_NO", l."ITM_SIZE", l."ITM_LOT", ${tagOwn('ITM_AMT')}, ${tagOwn('ITM_MRP')}
    FROM (
      SELECT y.co_year, y.op,
             (array_agg(m.row_id ORDER BY m."VCH_DATE" DESC, m.row_id DESC) FILTER (WHERE m."ITM_SIGN" = '+'))[1] AS last_in
        FROM (${yearsSql('yt', true)}) y
        JOIN "MAIN_STOCK" m ON m.tenant_id = y.tenant_id AND m."CO_CODE" = y.co_code
       WHERE y.op IS NOT NULL${atLocation('m')}
         AND COALESCE(m."TAG_NO", 'N') NOT IN ('N', '')
         AND m."CO_YEAR" IS DISTINCT FROM y.co_year AND m."VCH_DATE" < y.op
       GROUP BY m."CO_CODE", m."LC_CODE", m."TAG_NO", COALESCE(m."VCH_SRNO", 0), m."IT_CODE", y.co_year, y.op
      HAVING sum(CASE WHEN m."ITM_SIGN" = '+' THEN COALESCE(m."VCH_SRNO", 1) ELSE -COALESCE(m."VCH_SRNO", 1) END) > 0
    ) t
    JOIN "MAIN_STOCK" l ON l.row_id = t.last_in
    LEFT JOIN LATERAL (SELECT b.* FROM "BAR_DETL" b
                        WHERE b.tenant_id = l.tenant_id AND b."CO_CODE" = l."CO_CODE" AND b."LC_CODE" = l."LC_CODE"
                          AND b."TAG_NO" = l."TAG_NO" AND b."VCH_SRNO" = l."VCH_SRNO" AND b."IT_CODE" = l."IT_CODE"
                        LIMIT 1) g ON true
   WHERE EXISTS (SELECT 1 FROM "YEAR_MAST" ex WHERE ex.tenant_id = ${b.tenant}${forCompany('ex')} AND ex."CO_YEAR" <> ${b.year})
     AND NOT EXISTS (
     SELECT 1 FROM "MAIN_STOCK" s
      WHERE s.tenant_id = l.tenant_id AND s."CO_CODE" = l."CO_CODE" AND s."LC_CODE" = l."LC_CODE"
        AND s."TAG_NO" = l."TAG_NO" AND COALESCE(s."VCH_SRNO", 0) = COALESCE(l."VCH_SRNO", 0)
        AND s."IT_CODE" = l."IT_CODE" AND s."CO_YEAR" = t.co_year AND s."VCH_DATE" < t.op)`;

  return `(
  ${own}
  UNION ALL
  ${items}${
    opts.tags
      ? `
  UNION ALL
  ${tags}`
      : ''
  }
)`;
}
