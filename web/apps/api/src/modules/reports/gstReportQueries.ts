import {
  SNAPSHOT_READ,
  withTxBudget,
  type Tx,
  type TxBudgetPrisma,
  type TxProfile,
} from '../shared/txBudget.js';
import type {
  GstReportInput,
  RawGstr3bResult,
  RawHsnReportRow,
  RawTaxReportRow,
} from './gstReportTypes.js';

const OUTWARD_BOOKS = ['SALES', 'LABOUR WORK', 'SERVICE INC', 'E INVOICE'];
const PURCHASE_BOOKS = ['PURCHASE', 'KARIGAR RECEIPT', 'OTH SERVICE'];
const NOTE_BOOKS = ['SALES RETURNE', 'PURC RETURN'];

function optionalScope(input: GstReportInput, alias: string, params: unknown[]): string {
  let sql = '';
  if (input.bookCode) {
    params.push(input.bookCode);
    sql += ` AND ${alias}."CO_BOOK"=$${params.length}`;
  }
  if (input.partyCode) {
    params.push(input.partyCode);
    sql += ` AND ${alias}."AC_CODE"=$${params.length}`;
  }
  return sql;
}

function inValues(values: readonly string[], params: unknown[]): string {
  return values
    .map((value) => {
      params.push(value);
      return `$${params.length}`;
    })
    .join(',');
}

/**
 * One snapshot for a GST question, without PostgreSQL's compiler (B436): these queries are long and read little, and
 * nearly all of the 2.8 s that HSN took for a busy shop's year went into compiling it.
 */
export const gstSnapshot = <T>(
  prisma: TxBudgetPrisma,
  tenantId: string,
  read: (tx: Tx) => Promise<T>,
  profile: TxProfile = SNAPSHOT_READ,
): Promise<T> =>
  withTxBudget(prisma, tenantId, profile, async (tx) => {
    await tx.$executeRawUnsafe('SET LOCAL jit = off');
    return read(tx);
  });

/** One tenant-bound company caption read inside the report's shared snapshot. */
export async function gstCompanyNameTx(tx: Tx, input: GstReportInput): Promise<string> {
  const rows = await tx.$queryRawUnsafe<Array<{ companyName: string }>>(
    `SELECT COALESCE(c."CO_NAME",'') AS "companyName"
       FROM "CO_MAST" c
      WHERE c.tenant_id=$1 AND c."CO_CODE"=$2
      LIMIT 1`,
    input.tenantId,
    input.coCode,
  );
  return String(rows[0]?.companyName ?? '');
}

/**
 * The rate of the bill's tax: the head row of the tax master, as RP_GST reads it (RP_GST.cs:2610). The desktop asks for that
 * row in its WHERE, so once the tax is deleted (MS_TAX.cs:1952 asks no bill) its bills leave the return without a word. The
 * web keeps them, at the rate their own rows hold: a CGST and a SGST row carry half of it (B332).
 */
const TAX_OWN_RATE = `a."TAX_PRC"*(CASE WHEN a."TAX_TYPE" IN ('CGST','SGST') THEN 2 ELSE 1 END)`;

/** A later year exists than the one asked for: its return is filed, and the desktop keeps its masters in its own database. */
export async function gstYearClosedTx(
  tx: Tx,
  input: Pick<GstReportInput, 'tenantId' | 'coCode' | 'coYear'>,
): Promise<boolean> {
  const [row] = await tx.$queryRawUnsafe<Array<{ closed: boolean }>>(
    `SELECT EXISTS (SELECT 1 FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "CO_YEAR">$3) AS closed`,
    input.tenantId,
    input.coCode,
    input.coYear,
  );
  return row?.closed === true;
}

/** The open year reads the tax master, a closed one the rate its bills were saved with (B334). */
const taxRateSql = (closed: boolean): string =>
  closed ? `COALESCE(${TAX_OWN_RATE},tm."TAX_PRC",0)` : `COALESCE(tm."TAX_PRC",${TAX_OWN_RATE},0)`;

/**
 * B334, B436: the lines of a closed year, each with the Gst Type its bill was saved with. Heads and lines go through one
 * sorted pass: the heads have no index on the voucher, and a search for every line took 35 s on a busy shop's year. A join
 * would do only as long as the planner knows the sizes. `is_line` is true on a line and NULL, not false, on a head, so that
 * the planner does not take the lines for a few.
 */
const saleLinesWithSavedTypeSql = (scope: string): string =>
  `SELECT * FROM (
         SELECT u.*,max(u.head_type) OVER (PARTITION BY u."CO_BOOK",u."VCH_NO") AS saved_type
           FROM (
             SELECT TRUE AS is_line,l.tenant_id,l."CO_CODE",l."LC_CODE",l."CO_BOOK",l."VCH_NO",l."AC_CODE",l."IT_CODE",
                    l."ITM_PCS"::numeric AS "ITM_PCS",l."ITM_NWT"::numeric AS "ITM_NWT",l."NET_AMT"::numeric AS "NET_AMT",
                    l."IT_TAX_AMT"::numeric AS tax,l."IT_DISC_AMT"::numeric AS discount,NULL::text AS head_type
               FROM "SL_DETL" l WHERE ${scope}
             UNION ALL
             SELECT NULL,h.tenant_id,h."CO_CODE",h."LC_CODE",h."CO_BOOK",h."VCH_NO",NULL,NULL,NULL,NULL,NULL,NULL,NULL,
                    h."AC_GST_TYPE"::text
               FROM "SL_DATA" h
              WHERE h.tenant_id=$1 AND h."CO_CODE"=$2 AND h."LC_CODE"=$3 AND h."CO_YEAR"=$4
           ) u
       ) lines WHERE is_line IS NOT NULL`;

/**
 * TAX_DATA source used by B2B/B2CL/B2CS/CDNR/CDNUR/AT/ATADJ. Every joined identity includes tenant_id;
 * STATE_MAST joins compare the state names as SQL Server does, without case and with trailing blanks ignored
 * (RP_GST.cs:2665 LEFT JOIN STATE_MAST ... ON B.AC_STATE = C.STATE_NAME; B226).
 * location/year/date and optional book/party predicates are applied before any presentation or totals.
 */
export async function gstTaxRowsTx(tx: Tx, input: GstReportInput): Promise<RawTaxReportRow[]> {
  const params: unknown[] = [
    input.tenantId,
    input.coCode,
    input.lcCode,
    input.coYear,
    input.fromDate,
    input.toDate,
  ];
  const section = input.section!;
  let sectionSql = '';
  if (section === 'B2B' || section === 'B2CL' || section === 'B2CS') {
    const books = input.view === 'gstr2' ? PURCHASE_BOOKS : OUTWARD_BOOKS;
    params.push(input.view === 'gstr2' ? 'P' : 'S');
    sectionSql += ` AND a."TRAN_TYPE"=$${params.length}`;
    sectionSql += ` AND a."BOOK_NAME" IN (${inValues(books, params)})`;
    if (section === 'B2B') sectionSql += ` AND COALESCE(b."AC_GSTNO",'')<>''`;
    if (section === 'B2CL')
      sectionSql += ` AND COALESCE(b."AC_GSTNO",'')='' AND a."TOT_AMT">=250000`;
    if (section === 'B2CS') {
      sectionSql += ` AND COALESCE(b."AC_GSTNO",'')='' AND a."TOT_AMT"<250000 AND a."SR_NO" IN (1,3,10,30)`;
    }
  } else if (section === 'CDNR' || section === 'CDNUR') {
    sectionSql += ` AND a."BOOK_NAME" IN (${inValues(NOTE_BOOKS, params)})`;
    sectionSql +=
      section === 'CDNR'
        ? ` AND COALESCE(b."AC_GSTNO",'')<>''`
        : ` AND COALESCE(b."AC_GSTNO",'')=''`;
  } else if (section === 'AT') {
    params.push('SALES ORDER');
    sectionSql += ` AND a."BOOK_NAME"=$${params.length} AND a."SR_NO" IN (1,3)`;
  } else if (section === 'ATADJ') {
    params.push('ORD ADJUST');
    sectionSql += ` AND a."BOOK_NAME"=$${params.length} AND a."SR_NO" IN (11,13,21,23,31,33,41,43,51,53)`;
  }
  const optional = optionalScope(input, 'a', params);
  const taxRate = taxRateSql(await gstYearClosedTx(tx, input));
  return tx.$queryRawUnsafe<RawTaxReportRow[]>(
    `SELECT COALESCE(btrim(a."LC_CODE"),'') AS "lcCode",
            COALESCE(a."CO_BOOK",'') AS "coBook",
            COALESCE(a."BOOK_NAME",'') AS "bookName",
            COALESCE(e."BOOK_SR_NAME",'') AS "bookPrefix",
            COALESCE(a."AC_CODE",'') AS "acCode",
            COALESCE(b."AC_NAME",'') AS "acName",
            COALESCE(b."AC_GSTNO",'') AS gstin,
            COALESCE(st."STATE_CODE",'') AS "stateCode",
            COALESCE(st."STATE_NAME",b."AC_STATE",'') AS "stateName",
            COALESCE(a."VCH_NO",'') AS "voucherNo",
            COALESCE(to_char(a."VCH_DATE",'YYYY-MM-DD'),'') AS "voucherDate",
            COALESCE(a."TOT_AMT",0)::text AS "invoiceValue",
            COALESCE(a."R_CHARG",'') AS "reverseCharge",
            ${taxRate}::text AS "taxRate",
            COALESCE(a."TAX_CODE",'') AS "taxCode",
            COALESCE(a."NET_AMT",0)::text AS "netAmount",
            COALESCE(a."DISC_AMT",0)::text AS "discountAmount",
            COALESCE(be."BOOK_SR_NAME",'') AS "billBookPrefix",
            COALESCE(a."BILL_NO",'') AS "billNo",
            COALESCE(to_char(a."BILL_DATE",'YYYY-MM-DD'),'') AS "billDate",
            COALESCE(a."SR_NO",0)::text AS "srNo"
       FROM "TAX_DATA" a
       LEFT JOIN LATERAL (
         SELECT m."AC_NAME",m."AC_GSTNO",m."AC_STATE"
           FROM "AC_MAST" m
          WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE" AND m."AC_CODE"=a."AC_CODE"
            AND (m."LC_CODE"=a."LC_CODE" OR m."LC_CODE" IS NULL OR m."LC_CODE"='00')
          ORDER BY CASE WHEN m."LC_CODE"=a."LC_CODE" THEN 0 ELSE 1 END,m.row_id
          LIMIT 1
       ) b ON TRUE
       LEFT JOIN LATERAL (
         SELECT s."STATE_CODE",s."STATE_NAME"
           FROM "STATE_MAST" s
          WHERE s.tenant_id=a.tenant_id AND upper(rtrim(s."STATE_NAME"))=upper(rtrim(b."AC_STATE"))
          ORDER BY s.row_id LIMIT 1
       ) st ON TRUE
       LEFT JOIN LATERAL (
         SELECT t."TAX_PRC"
           FROM "TAX_MAST" t
          WHERE t.tenant_id=a.tenant_id AND t."CO_CODE"=a."CO_CODE"
            AND t."TAX_CODE"=a."TAX_CODE" AND t."SR_NO"=0
          ORDER BY t.row_id LIMIT 1
       ) tm ON TRUE
       LEFT JOIN LATERAL (
         SELECT d."BOOK_SR_NAME"
           FROM "BOOK_DATA" d
          WHERE d.tenant_id=a.tenant_id AND d."CO_CODE"=a."CO_CODE" AND d."CO_BOOK"=a."CO_BOOK"
            AND (d."LC_CODE"=a."LC_CODE" OR d."LC_CODE" IS NULL OR d."LC_CODE"='00')
          ORDER BY CASE WHEN d."LC_CODE"=a."LC_CODE" THEN 0 ELSE 1 END,d.row_id LIMIT 1
       ) e ON TRUE
       LEFT JOIN LATERAL (
         SELECT d."BOOK_SR_NAME"
           FROM "BOOK_DATA" d
          WHERE d.tenant_id=a.tenant_id AND d."CO_CODE"=a."CO_CODE" AND d."CO_BOOK"=a."BILL_DBCD"
            AND (d."LC_CODE"=a."LC_CODE" OR d."LC_CODE" IS NULL OR d."LC_CODE"='00')
          ORDER BY CASE WHEN d."LC_CODE"=a."LC_CODE" THEN 0 ELSE 1 END,d.row_id LIMIT 1
       ) be ON TRUE
      WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4
        AND a."VCH_DATE">=$5::date AND a."VCH_DATE"<=$6::date
        ${sectionSql}${optional}
      ORDER BY a."VCH_DATE",a."CO_BOOK",a."VCH_NO",${taxRate},a.row_id`,
    ...params,
  );
}

function hsnArmScope(alias: string, input: GstReportInput): string {
  let sql = ` ${alias}.tenant_id=$1 AND ${alias}."CO_CODE"=$2 AND ${alias}."LC_CODE"=$3
    AND ${alias}."CO_YEAR"=$4 AND ${alias}."VCH_DATE">=$5::date AND ${alias}."VCH_DATE"<=$6::date`;
  if (input.bookCode) sql += ` AND ${alias}."CO_BOOK"=$7`;
  if (input.partyCode) sql += ` AND ${alias}."AC_CODE"=$${input.bookCode ? 8 : 7}`;
  return sql;
}

/**
 * B433: a line's part of its credit note's tax. The desktop reads RTN_IT_TAX_AMT (RP_GST.cs:2719), which its Sales Return
 * never fills, so the goods came off and their GST stayed (WEB-CHANGE, decided by the Mac, 1 Jan 2027). The note's stored tax
 * is shared by the value of the lines; each takes the difference of two rounded running sums, so they add up to it exactly.
 *
 * One sorted pass of lines and heads, as in saleLinesWithSavedTypeSql; the saved Gst Type comes with it.
 */
function noteLinesSql(scope: string): string {
  const note = `PARTITION BY u."CO_BOOK",u."VCH_NO"`;
  const upTo = (last: string) =>
    `COALESCE(round(MAX(u.tax) OVER (${note})*SUM(u.net) OVER (${note} ORDER BY u.sr
       ROWS BETWEEN UNBOUNDED PRECEDING AND ${last})/NULLIF(SUM(u.net) OVER (${note}),0),2),0)`;
  return `SELECT * FROM (
         SELECT u.*,bool_or(u.header_igst) OVER (${note}) AS igst,max(u.head_type) OVER (${note}) AS saved_type,
                CASE WHEN u.own_tax<>0 THEN u.own_tax
                     ELSE ${upTo('CURRENT ROW')}-${upTo('1 PRECEDING')} END AS note_tax
           FROM (
             SELECT TRUE AS is_line,l."SR_NO"::numeric AS sr,l.tenant_id,l."CO_CODE",l."LC_CODE",l."CO_YEAR",l."CO_BOOK",
                    l."VCH_NO",l."AC_CODE",l."IT_CODE",l."ITM_PCS"::numeric,l."ITM_NWT"::numeric,
                    COALESCE(l."NET_AMT",0)::numeric AS net,COALESCE(l."RTN_IT_TAX_AMT",0)::numeric AS own_tax,
                    NULL::numeric AS tax,NULL::boolean AS header_igst,NULL::text AS head_type
               FROM "SL_DETL_RTN" l WHERE ${scope}
             UNION ALL
             SELECT NULL,0,s.tenant_id,s."CO_CODE",s."LC_CODE",s."CO_YEAR",s."CO_BOOK",s."VCH_NO",NULL,NULL,0,0,0,0,
                    COALESCE(s."TAX_AMT",0)::numeric,COALESCE(s."IGST_TAX",0)<>0,s."AC_GST_TYPE"::text
               FROM "SL_DATA" s
              WHERE s.tenant_id=$1 AND s."CO_CODE"=$2 AND s."LC_CODE"=$3 AND s."CO_YEAR"=$4
           ) u
       ) n WHERE n.is_line IS NOT NULL`;
}

/**
 * The five source arms of RP_GST HSN: sale, return, e-credit, labour item and labour service.
 *
 * B430: a party is interstate only when its type is 'I', as its bill was posted (Ac_Tax.cs:229-250). RP_GST.cs:2887 calls
 * everything but 'L' interstate, which is the same thing on the desktop, where no account has a blank type; a company the
 * web creates has CASH ON HAND without one, and the tax of its cash bills stood under IGST.
 */
export async function gstHsnRowsTx(tx: Tx, input: GstReportInput): Promise<RawHsnReportRow[]> {
  const params: unknown[] = [
    input.tenantId,
    input.coCode,
    input.lcCode,
    input.coYear,
    input.fromDate,
    input.toDate,
  ];
  if (input.bookCode) params.push(input.bookCode);
  if (input.partyCode) params.push(input.partyCode);
  const scope = (alias: string) => hsnArmScope(alias, input);
  const closed = await gstYearClosedTx(tx, input);
  const savedTypes = closed
    ? `sale_lines AS MATERIALIZED (${saleLinesWithSavedTypeSql(scope('l'))}),
     `
    : '';
  const sales = closed
    ? { from: 'sale_lines', where: 'TRUE', tax: 'd.tax', discount: 'd.discount' }
    : { from: '"SL_DETL"', where: scope('d'), tax: 'd."IT_TAX_AMT"', discount: 'd."IT_DISC_AMT"' };
  const gstType = (line: string) =>
    closed ? `COALESCE(${line}.saved_type,ac."AC_GST_TYPE")` : 'ac."AC_GST_TYPE"';
  return tx.$queryRawUnsafe<RawHsnReportRow[]>(
    `WITH ${savedTypes}notes AS MATERIALIZED (${noteLinesSql(scope('l'))}),
     source AS (
       SELECT i."HSN_CODE" AS hsn,i."RATE_TYPE" AS rate_type,i."IT_TYPE" AS item_type,
              ${gstType('d')} AS gst_type,
              CASE WHEN i."RATE_TYPE"='P' THEN COALESCE(d."ITM_PCS",0) ELSE COALESCE(d."ITM_NWT",0) END::numeric AS qty,
              COALESCE(d."NET_AMT",0)::numeric AS item_amount,COALESCE(${sales.tax},0)::numeric AS item_tax,
              COALESCE(${sales.discount},0)::numeric AS item_discount
         FROM ${sales.from} d
         JOIN "ITEM_MAST" i ON i.tenant_id=d.tenant_id AND i."CO_CODE"=d."CO_CODE" AND i."IT_CODE"=d."IT_CODE"
         JOIN "BOOK_DATA" bk ON bk.tenant_id=d.tenant_id AND bk."CO_CODE"=d."CO_CODE" AND bk."LC_CODE"=d."LC_CODE" AND bk."CO_BOOK"=d."CO_BOOK"
         LEFT JOIN "AC_MAST" ac ON ac.tenant_id=d.tenant_id AND ac."CO_CODE"=d."CO_CODE" AND ac."LC_CODE"=d."LC_CODE" AND ac."AC_CODE"=d."AC_CODE"
        WHERE ${sales.where} AND bk.tenant_id=$1 AND bk."BOOK_TYPE"='T'
          AND bk."MAIN_BOOK" IN ('SALES','LABOUR WORK','SERVICE INC','E INVOICE')
       UNION ALL
       SELECT i."HSN_CODE",i."RATE_TYPE",i."IT_TYPE",
              CASE WHEN r.note_tax=0 OR r.igst IS NULL THEN ${gstType('r')}
                   WHEN r.igst THEN 'I' ELSE 'L' END,
              -(CASE WHEN i."RATE_TYPE"='P' THEN COALESCE(r."ITM_PCS",0) ELSE COALESCE(r."ITM_NWT",0) END)::numeric,
              -r.net,-r.note_tax,0::numeric
         FROM notes r
         JOIN "ITEM_MAST" i ON i.tenant_id=r.tenant_id AND i."CO_CODE"=r."CO_CODE" AND i."IT_CODE"=r."IT_CODE"
         JOIN "BOOK_DATA" bk ON bk.tenant_id=r.tenant_id AND bk."CO_CODE"=r."CO_CODE" AND bk."LC_CODE"=r."LC_CODE" AND bk."CO_BOOK"=r."CO_BOOK"
         LEFT JOIN "AC_MAST" ac ON ac.tenant_id=r.tenant_id AND ac."CO_CODE"=r."CO_CODE" AND ac."LC_CODE"=r."LC_CODE" AND ac."AC_CODE"=r."AC_CODE"
        WHERE bk.tenant_id=$1 AND bk."BOOK_TYPE"='T'
       UNION ALL
       SELECT i."HSN_CODE",i."RATE_TYPE",i."IT_TYPE",${gstType('d')},
              -(CASE WHEN i."RATE_TYPE"='P' THEN COALESCE(d."ITM_PCS",0) ELSE COALESCE(d."ITM_NWT",0) END)::numeric,
              -COALESCE(d."NET_AMT",0)::numeric,-COALESCE(${sales.tax},0)::numeric,-COALESCE(${sales.discount},0)::numeric
         FROM ${sales.from} d
         JOIN "ITEM_MAST" i ON i.tenant_id=d.tenant_id AND i."CO_CODE"=d."CO_CODE" AND i."IT_CODE"=d."IT_CODE"
         JOIN "BOOK_DATA" bk ON bk.tenant_id=d.tenant_id AND bk."CO_CODE"=d."CO_CODE" AND bk."LC_CODE"=d."LC_CODE" AND bk."CO_BOOK"=d."CO_BOOK"
         LEFT JOIN "AC_MAST" ac ON ac.tenant_id=d.tenant_id AND ac."CO_CODE"=d."CO_CODE" AND ac."LC_CODE"=d."LC_CODE" AND ac."AC_CODE"=d."AC_CODE"
        WHERE ${sales.where} AND bk.tenant_id=$1 AND bk."BOOK_TYPE"='T' AND bk."MAIN_BOOK"='E CRNT'
       UNION ALL
       SELECT i."HSN_CODE",i."RATE_TYPE",i."IT_TYPE",ac."AC_GST_TYPE",
              (CASE WHEN i."RATE_TYPE"='P' THEN COALESCE(l."ITM_PCS",0) ELSE COALESCE(l."ITM_NWT",0) END)::numeric,
              COALESCE(l."IT_NET_AMT",0)::numeric,
              COALESCE(NULLIF(l."IT_TAX_AMT",''),'0')::numeric,
              COALESCE(l."IT_DISC_AMT",0)::numeric
         FROM "LBR_ISU_DETL" l
         JOIN "ITEM_MAST" i ON i.tenant_id=l.tenant_id AND i."CO_CODE"=l."CO_CODE" AND i."IT_CODE"=l."IT_CODE"
         JOIN "BOOK_DATA" bk ON bk.tenant_id=l.tenant_id AND bk."CO_CODE"=l."CO_CODE" AND bk."LC_CODE"=l."LC_CODE" AND bk."CO_BOOK"=l."CO_BOOK"
         LEFT JOIN "AC_MAST" ac ON ac.tenant_id=l.tenant_id AND ac."CO_CODE"=l."CO_CODE" AND ac."LC_CODE"=l."LC_CODE" AND ac."AC_CODE"=l."AC_CODE"
        WHERE ${scope('l')} AND bk.tenant_id=$1 AND bk."BOOK_TYPE"='T' AND bk."MAIN_BOOK"='LABOUR WORK'
       UNION ALL
       SELECT '998892',i."RATE_TYPE",i."IT_TYPE",ac."AC_GST_TYPE",COALESCE(l."ITM_NWT",0)::numeric,
              COALESCE(l."IT_LBR_AMT",0)::numeric,COALESCE(NULLIF(l."IT_LBR_TAX",''),'0')::numeric,
              COALESCE(l."IT_LBR_DISC",0)::numeric
         FROM "LBR_ISU_DETL" l
         JOIN "ITEM_MAST" i ON i.tenant_id=l.tenant_id AND i."CO_CODE"=l."CO_CODE" AND i."IT_CODE"=l."IT_CODE"
         JOIN "BOOK_DATA" bk ON bk.tenant_id=l.tenant_id AND bk."CO_CODE"=l."CO_CODE" AND bk."LC_CODE"=l."LC_CODE" AND bk."CO_BOOK"=l."CO_BOOK"
         LEFT JOIN "AC_MAST" ac ON ac.tenant_id=l.tenant_id AND ac."CO_CODE"=l."CO_CODE" AND ac."LC_CODE"=l."LC_CODE" AND ac."AC_CODE"=l."AC_CODE"
        WHERE ${scope('l')} AND bk.tenant_id=$1 AND bk."BOOK_TYPE"='T' AND bk."MAIN_BOOK"='LABOUR WORK'
     ), typed AS (
       SELECT hsn,rate_type,item_type,qty,item_amount,item_tax,item_discount,
              CASE WHEN upper(btrim(gst_type))='I' THEN 'I' ELSE 'L' END AS gst_type
         FROM source
     )
     SELECT COALESCE(hsn,'') AS hsn,COALESCE(rate_type,'') AS "rateType",COALESCE(item_type,'') AS "itemType",
            gst_type AS "gstType",COALESCE(SUM(qty),0)::text AS quantity,
            COALESCE(SUM(item_amount),0)::text AS "itemAmount",COALESCE(SUM(item_tax),0)::text AS "itemTax",
            COALESCE(SUM(item_discount),0)::text AS "itemDiscount"
       FROM typed
      GROUP BY hsn,rate_type,item_type,gst_type
      ORDER BY hsn,rate_type,item_type,gst_type`,
    ...params,
  );
}

/**
 * The GSTR-3B figures of RP_GST.cs:3540-3704, each scoped by tenant, company, location, year, From..To (owner
 * decision WP-19 Q1) and the optional book/party filters. `R_CHARG` is read as 'N' when a row left it blank: the
 * desktop writes 'N' on every TAX_DATA row (Ac_Tax.cs), and web rows written before WP-19 left it empty.
 *   3.1(a) outward: every TAX_SIGN '+' row (RP_GST.cs:3541), which includes purchase returns (Ac_Tax.cs:233 writes
 *          them 'P'/'+'): a purchase return issues a debit note, an outward supply of the returned goods (WP-19 Q10).
 *   3.1(d) reverse charge: R_CHARG 'Y'.
 *   3.2(1) inter-state to unregistered: the '+' rows of a party with no GSTIN whose state is set and differs
 *          from the company's (RP_GST.cs:3641-3642), grouped by state.
 *   4(A)(5) all other ITC: TAX_SIGN '-', R_CHARG 'N', purchases only (owner decision Q2).
 */
export async function gstGstr3bTx(tx: Tx, input: GstReportInput): Promise<RawGstr3bResult> {
  const params: unknown[] = [
    input.tenantId,
    input.coCode,
    input.lcCode,
    input.coYear,
    input.fromDate,
    input.toDate,
  ];
  const optional = optionalScope(input, 'a', params);
  const charge = `COALESCE(NULLIF(a."R_CHARG",''),'N')`;
  const outward = `a."TAX_SIGN"='+'`;
  const reverse = `a."TAX_SIGN"='+' AND ${charge}='Y'`;
  const itc = `a."TRAN_TYPE"='P' AND a."TAX_SIGN"='-' AND ${charge}='N'`;
  const aggregate = (prefix: string, predicate: string) => `
       COUNT(*) FILTER (WHERE ${predicate})::text AS ${prefix}_count,
       COALESCE(SUM(CASE WHEN ${predicate} AND a."TAX_TYPE" IN ('IGST','SGST') THEN a."NET_AMT" ELSE 0 END),0)::text AS ${prefix}_taxable,
       COALESCE(SUM(CASE WHEN ${predicate} AND a."TAX_TYPE"='IGST' THEN a."TAX_AMT" ELSE 0 END),0)::text AS ${prefix}_igst,
       COALESCE(SUM(CASE WHEN ${predicate} AND a."TAX_TYPE"='CGST' THEN a."TAX_AMT" ELSE 0 END),0)::text AS ${prefix}_cgst,
       COALESCE(SUM(CASE WHEN ${predicate} AND a."TAX_TYPE"='SGST' THEN a."TAX_AMT" ELSE 0 END),0)::text AS ${prefix}_sgst`;
  const scopeSql = `a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."CO_YEAR"=$4
       AND a."VCH_DATE">=$5::date AND a."VCH_DATE"<=$6::date${optional}`;
  const rows = await tx.$queryRawUnsafe<Array<Record<string, string>>>(
    `SELECT ${aggregate('outward', outward)},${aggregate('reverse', reverse)},${aggregate('itc', itc)}
      FROM "TAX_DATA" a
     WHERE ${scopeSql}`,
    ...params,
  );
  const states = await tx.$queryRawUnsafe<
    Array<{ stateCode: string; stateName: string; taxable: string; igst: string }>
  >(
    `SELECT COALESCE(st."STATE_CODE",'') AS "stateCode",b."AC_STATE" AS "stateName",
            COALESCE(SUM(CASE WHEN a."TAX_TYPE" IN ('IGST','SGST') THEN a."NET_AMT" ELSE 0 END),0)::text AS taxable,
            COALESCE(SUM(CASE WHEN a."TAX_TYPE"='IGST' THEN a."TAX_AMT" ELSE 0 END),0)::text AS igst
       FROM "TAX_DATA" a
       JOIN LATERAL (
         SELECT m."AC_GSTNO",m."AC_STATE"
           FROM "AC_MAST" m
          WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE" AND m."AC_CODE"=a."AC_CODE"
            AND (m."LC_CODE"=a."LC_CODE" OR m."LC_CODE" IS NULL OR m."LC_CODE"='00')
          ORDER BY CASE WHEN m."LC_CODE"=a."LC_CODE" THEN 0 ELSE 1 END,m.row_id
          LIMIT 1
       ) b ON TRUE
       JOIN "CO_MAST" c ON c.tenant_id=a.tenant_id AND c."CO_CODE"=a."CO_CODE"
       LEFT JOIN LATERAL (
         SELECT s."STATE_CODE"
           FROM "STATE_MAST" s
          WHERE s.tenant_id=a.tenant_id AND upper(rtrim(s."STATE_NAME"))=upper(rtrim(b."AC_STATE"))
          ORDER BY s.row_id LIMIT 1
       ) st ON TRUE
      WHERE ${scopeSql} AND ${outward}
        AND COALESCE(b."AC_GSTNO",'')='' AND COALESCE(b."AC_STATE",'')<>''
        AND b."AC_STATE"<>COALESCE(c."CO_STATE",'')
      GROUP BY st."STATE_CODE",b."AC_STATE"
      ORDER BY st."STATE_CODE",b."AC_STATE"`,
    ...params,
  );
  const row = rows[0] ?? {};
  const amounts = (prefix: string) => ({
    rowCount: row[`${prefix}_count`] ?? '0',
    taxable: row[`${prefix}_taxable`] ?? '0',
    igst: row[`${prefix}_igst`] ?? '0',
    cgst: row[`${prefix}_cgst`] ?? '0',
    sgst: row[`${prefix}_sgst`] ?? '0',
  });
  return {
    outward: amounts('outward'),
    reverseCharge: amounts('reverse'),
    otherItc: amounts('itc'),
    unregisteredInterState: states.map((state) => ({
      stateCode: String(state.stateCode ?? ''),
      stateName: String(state.stateName ?? ''),
      taxable: String(state.taxable ?? '0'),
      igst: String(state.igst ?? '0'),
    })),
  };
}
