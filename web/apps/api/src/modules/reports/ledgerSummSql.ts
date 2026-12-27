/**
 * The row sources of the Ledger Report voucher-wise Gold and Silver summaries (WP-R1J, G111): the desktop
 * `Gold_Summ` (RP_LEDR.cs:8437-8658) and `Silver_Summ` (RP_LEDR.cs:8659-8870). With "Vch Summ" ticked the Gold and
 * Silver buttons walk the voucher grid (DGV_VCH, one row per voucher of the account in the dates) and, for each
 * voucher, INSERT one FINE_DATA row per line of the Gold (13) or Silver (11) sources that belong to that voucher. The web
 * runs the same sources as one read-only UNION ALL joined to the account's voucher set, so nothing is written (the
 * shared FINE_DATA table of the desktop is not ported, D-20-2).
 *
 * Differences from the date-range Gold / Silver prints (ledgerFineSources.ts) that matter:
 *   - every source is keyed to the grid voucher (CO_BOOK + VCH_NO + AC_CODE of the grid row), not to the dates; the
 *     grid has one row per book, number and ENTRY_TIME (RP_LEDR.cs:7716), so a voucher with two entry times is two grid
 *     rows and every source runs once for each, exactly as the desktop loop does;
 *   - the print date is the grid's Date column, which DGV_VCH_FILL fills from ENTRY_TIME (RP_LEDR.cs:7914, not VCH_DATE);
 *   - the account's own AC_DATA rows come first, as ISR 1 with CR_AMT / DR_AMT and no weight (RP_LEDR.cs:8449);
 *   - rate cut, FINE JV, the item stock lines of an issue, KARIGAR RECEIPT / PURCHASE lines and the LD ADJUST leg.
 *
 * Not ported, by desktop configuration (the same reason as ledgerFineSources.ts): the jewellery manufacturing rows
 * (ISR 12-15) run only when MsMfgType is "J" (RP_LEDR.cs:8571) and the OUTWORD / INWORD rows (ISR 17-18) only for the
 * registration serial HM396NEHM (RP_LEDR.cs:8604).
 *
 * Placeholders: $1 company; `ctx.ac` the account; `ctx.lc` the location, when the session has one.
 */

export interface SummContext {
  /** The SQL placeholder of the account code. */
  ac: string;
  /** The SQL placeholder of the location code, when one applies. */
  lc: string | null;
}

interface Cols {
  rk: string;
  vtype?: string;
  acName?: string;
  ld?: string;
  it?: string;
  desc?: string;
  pcs?: string;
  gwt?: string;
  nwt?: string;
  touch?: string;
  west?: string;
  fine?: string;
  rate?: string;
  amt?: string;
  cr?: string;
  dr?: string;
  tr?: string;
  sign?: string;
  dataType?: string;
}

interface Arm {
  sec: number;
  /** The table (and its joins) after `FROM`; the alias is `a`, items `b`, the voucher set `v`. */
  from: string;
  where: string;
  c: Cols;
}

const q = (s: string): string => `'${s.replace(/'/g, "''")}'`;
const list = (xs: readonly string[]): string => xs.map(q).join(',');

/** The columns every arm returns, in order. `vch_date` is the voucher's grid date (ENTRY_TIME). */
function render(ctx: SummContext, arm: Arm, ord: number): string {
  const c = arm.c;
  const t = (v: string | undefined, d = "''"): string => `(${v ?? d})::text`;
  const n = (v: string | undefined): string => `coalesce((${v ?? '0'})::float8,0)`;
  return `SELECT ${arm.sec}::int AS sec, ${ord}::int AS ord, v.gi AS gi, ${t(c.rk)} AS rk, v.yr AS co_year, v.co_book AS co_book, v.vch_no AS vch_no,
    ${t(c.vtype)} AS vch_type, v.main_book AS book_name, v.edate AS vch_date, v.ac_name AS party_name,
    ${t(c.acName)} AS ac_name, ${t(c.ld)} AS ld_code, ${t(c.it)} AS it_code, ${t(c.desc)} AS it_desc,
    ${n(c.pcs)} AS pcs, ${n(c.gwt)} AS gwt, ${n(c.nwt)} AS nwt, ${n(c.touch)} AS touch, ${n(c.west)} AS west,
    ${n(c.fine)} AS fine, ${n(c.rate)} AS rate, ${n(c.amt)} AS amt, ${n(c.cr)} AS cr, ${n(c.dr)} AS dr,
    ${t(c.tr, "'G'")} AS tr_type, ${t(c.sign)} AS sign, ${t(c.dataType, "'A'")} AS data_type
    FROM ${arm.from}
    JOIN v ON a."CO_YEAR" IS NOT DISTINCT FROM v.yr AND a."CO_BOOK"=v.co_book AND a."VCH_NO"=v.vch_no
   WHERE a."CO_CODE"=$1 AND a."AC_CODE"=${ctx.ac}${ctx.lc ? ` AND a."LC_CODE"=${ctx.lc}` : ''} AND ${arm.where}`;
}

const ITEM = `LEFT JOIN "ITEM_MAST" b ON b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"`;
const BOOK = `LEFT JOIN "BOOK_DATA" bk ON bk."CO_CODE"=a."CO_CODE" AND bk."LC_CODE"=a."LC_CODE" AND bk."CO_BOOK"=a."CO_BOOK"`;
const Z = (col: string): string => `coalesce(a."${col}",0)`;

/** The weight columns of an item stock line (MAIN_STOCK / KR_DETL / PR_DETL), as the INSERT lists them. */
function itemLine(westCol: string): Cols {
  return {
    rk: 'a."SR_NO"',
    vtype: 'a."VCH_TYPE"',
    it: 'a."IT_CODE"',
    desc: 'b."IT_NAME"',
    pcs: 'a."ITM_PCS"',
    gwt: 'a."ITM_GWT"',
    nwt: 'a."ITM_NWT"',
    touch: 'a."ITM_TOUCH"',
    west: `a."${westCol}"`,
    fine: 'a."ITM_FINE"',
  };
}

/** A stock line carrying money (ITM_AMT <> 0): the weights stay, the fine does not, the bill amount is the leg. */
function moneyLine(sign: '+' | '-', tr: string): Cols {
  return {
    ...itemLine('ITM_WEST'),
    fine: '0',
    rate: 'a."ITM_RATE"',
    cr: sign === '+' ? 'a."NET_AMT"' : '0',
    dr: sign === '-' ? 'a."NET_AMT"' : '0',
    tr,
    sign: 'a."ITM_SIGN"',
  };
}

/** An AC_DATA metal leg that prints as a labelled fine line (RATE CUT / FINE JV / LD ADJUST / main book). */
function metalLeg(label: string, tr: string, money: boolean): Cols {
  return {
    rk: 'a."LEDR_KEY"',
    vtype: 'a."VCH_TYPE"',
    acName: label,
    touch: '100',
    fine: 'a."FINE_WT"',
    rate: 'a."FINE_RATE"',
    cr: money ? 'a."CR_AMT"' : '0',
    dr: money ? 'a."DR_AMT"' : '0',
    tr,
    sign: 'a."SIGN"',
    dataType: money ? "'A'" : 'a."DATA_TYPE"',
  };
}

/** ISR 1: the account's own AC_DATA rows (IT_TYPE 'A'), money only (RP_LEDR.cs:8449). */
function accountLegs(): Arm {
  return {
    sec: 1,
    from: `"AC_DATA" a`,
    where: `a."IT_TYPE"='A'`,
    c: {
      rk: 'a."LEDR_KEY"',
      vtype: 'a."VCH_TYPE"',
      acName: 'v.ac_name',
      ld: 'a."LD_CODE"',
      cr: 'a."CR_AMT"',
      dr: 'a."DR_AMT"',
      tr: "'A'",
      sign: "''",
    },
  };
}

const MFG_MAIN_BOOKS = [
  'GHAT ISU',
  'MFG GHAT REC',
  'MFG FILE ISU',
  'MFG FILE REC',
  'MFG PREP ISU',
  'MFG PREP REC',
  'MFG NAKSHI ISU',
  'MFG NAKSHI REC',
  'MFG STNG ISU',
  'MFG STNG REC',
  'MFG MINO ISU',
  'MFG MINO REC',
  'MFG FILE2 ISU',
  'MFG FILE2 REC',
  'MFG POLISH ISU',
  'MFG POLISH REC',
];

/** Gold_Summ, RP_LEDR.cs:8437-8658, in desktop order (`sec` is the INSERT's ISR_NO literal). */
export function goldSummArms(): Arm[] {
  return [
    accountLegs(),
    // RP_LEDR.cs:8462 {{IT_TYPE = 'G' AND FINE_RATE <> 0}}: the rate-cut leg of a gold line
    {
      sec: 2,
      from: `"AC_DATA" a`,
      where: `a."IT_TYPE"='G' AND coalesce(a."FINE_RATE",0)<>0`,
      c: metalLeg("'RATE CUT'", "'G'", true),
    },
    {
      sec: 3,
      from: `"AC_DATA" a`,
      where: `a."IT_TYPE"='G' AND a."BOOK_NAME"='FINE JV'`,
      c: metalLeg("'FINE JV'", "'G'", false),
    },
    // RP_LEDR.cs:8497: the manufacturing books, named after their main book
    {
      sec: 4,
      from: `"AC_DATA" a ${BOOK}`,
      where: `a."IT_TYPE"='G' AND bk."MAIN_BOOK" IN (${list(MFG_MAIN_BOOKS)})`,
      c: metalLeg('bk."MAIN_BOOK"', "'G'", false),
    },
    {
      sec: 5,
      from: `"MAIN_STOCK" a ${ITEM}`,
      where: `a."BOOK_NAME" NOT IN ('KARIGAR RECEIPT','PURCHASE','FINE PURC') AND b."IT_TYPE"='G' AND ${Z('ITM_AMT')}=0 AND ${Z('ITM_FINE')}<>0`,
      c: { ...itemLine('ITM_WEST'), sign: 'a."ITM_SIGN"', tr: "'G'" },
    },
    {
      sec: 6,
      from: `"KR_DETL" a ${ITEM}`,
      where: `a."BOOK_NAME"='KARIGAR RECEIPT' AND b."IT_TYPE"='G' AND ${Z('ITM_AMT')}=0 AND ${Z('ITM_FINE')}<>0`,
      c: { ...itemLine('ITM_WEST_PRC'), sign: "'+'" },
    },
    {
      sec: 7,
      from: `"PR_DETL" a ${ITEM}`,
      where: `a."BOOK_NAME"='PURCHASE' AND b."IT_TYPE"='G' AND ${Z('ITM_AMT')}=0 AND ${Z('ITM_FINE')}<>0`,
      c: { ...itemLine('ITM_WEST_PRC'), sign: "'+'" },
    },
    {
      sec: 8,
      from: `"MAIN_STOCK" a ${ITEM}`,
      where: `b."IT_TYPE"='G' AND ${Z('ITM_AMT')}<>0 AND a."ITM_SIGN"='-'`,
      c: moneyLine('-', "'G'"),
    },
    {
      sec: 9,
      from: `"MAIN_STOCK" a ${ITEM}`,
      where: `b."IT_TYPE"='G' AND ${Z('ITM_AMT')}<>0 AND a."ITM_SIGN"='+'`,
      c: moneyLine('+', "'G'"),
    },
    // RP_LEDR.cs:8533 {{ITM_OTH_FINE <> 0}} on RATE_CUT_ISU: the "other fine" of a rate cut, issued
    {
      sec: 10,
      from: `"RATE_CUT_ISU" a`,
      where: `a."IT_TYPE"='G' AND ${Z('ITM_OTH_FINE')}<>0`,
      c: {
        rk: 'a."SR_NO"',
        vtype: 'a."VCH_TYPE"',
        desc: "'OTH AMT FINE'",
        touch: '100',
        fine: 'a."ITM_OTH_FINE"',
        rate: 'a."ITM_OTH_RATE"',
        sign: "'-'",
      },
    },
    // RP_LEDR.cs:8545: a fine purchase leaves as '-', every other cut-stock book comes in as '+', data type B
    {
      sec: 11,
      from: `"CUT_STK_DETL" a ${ITEM}`,
      where: `a."BOOK_NAME"='FINE PURC' AND b."IT_TYPE"='G' AND ${Z('STK_FINE')}<>0`,
      c: {
        rk: 'a."SR_NO"',
        vtype: 'a."VCH_TYPE"',
        it: 'a."IT_CODE"',
        desc: 'b."IT_NAME"',
        pcs: 'a."STK_PCS"',
        gwt: 'a."STK_GWT"',
        nwt: 'a."STK_NWT"',
        touch: 'a."ITM_TOUCH"',
        west: 'a."ITM_WEST_PRC"',
        fine: 'a."STK_FINE"',
        rate: 'a."STK_ITM_RATE"',
        sign: `CASE WHEN v.main_book='FINE PURC' THEN '-' ELSE '+' END`,
        dataType: "'B'",
      },
    },
    {
      sec: 16,
      from: `"AC_DATA" a`,
      where: `a."IT_TYPE"='G' AND a."BOOK_NAME"='LD ADJUST'`,
      c: metalLeg("'LD ADJUST'", "'G'", false),
    },
  ];
}

/** Silver_Summ, RP_LEDR.cs:8659-8870. */
export function silverSummArms(): Arm[] {
  const silverFine = (): Cols => ({
    rk: 'a."SR_NO"',
    vtype: 'a."VCH_TYPE"',
    it: "'FSL'",
    desc: "'KADLI FINE SILVER'",
    gwt: 'a."SILVER_FINE"',
    nwt: 'a."SILVER_FINE"',
    touch: '100',
    fine: 'a."SILVER_FINE"',
    tr: "'S'",
    sign: "'+'",
  });
  return [
    accountLegs(),
    // RP_LEDR.cs:8683 {{IT_TYPE = 'S' AND FINE_RATE <> 0}}: written with ISR_NO 1, as the desktop does
    {
      sec: 1,
      from: `"AC_DATA" a`,
      where: `a."IT_TYPE"='S' AND coalesce(a."FINE_RATE",0)<>0`,
      c: metalLeg("'RATE CUT'", "'S'", true),
    },
    {
      sec: 2,
      from: `"AC_DATA" a`,
      where: `a."IT_TYPE"='S' AND a."BOOK_NAME"='FINE JV'`,
      c: metalLeg("'FINE JV'", "'S'", false),
    },
    {
      sec: 3,
      from: `"MAIN_STOCK" a ${ITEM}`,
      where: `a."BOOK_NAME" NOT IN ('KARIGAR RECEIPT','PURCHASE') AND b."IT_TYPE"='S' AND ${Z('ITM_AMT')}=0 AND ${Z('ITM_FINE')}<>0`,
      c: { ...itemLine('ITM_WEST'), tr: "'S'", sign: 'a."ITM_SIGN"' },
    },
    {
      sec: 4,
      from: `"KR_DETL" a ${ITEM}`,
      where: `a."BOOK_NAME"='KARIGAR RECEIPT' AND b."IT_TYPE"='S' AND ${Z('ITM_AMT')}=0 AND ${Z('ITM_FINE')}<>0`,
      c: { ...itemLine('ITM_WEST_PRC'), tr: "'S'", sign: "'+'" },
    },
    // RP_LEDR.cs:8764 {{ITM_AMT = 0 AND SILVER_FINE <> 0}}: no item-type test, the line is a silver fine
    {
      sec: 5,
      from: `"KR_DETL" a`,
      where: `a."BOOK_NAME"='KARIGAR RECEIPT' AND ${Z('ITM_AMT')}=0 AND ${Z('SILVER_FINE')}<>0`,
      c: silverFine(),
    },
    {
      sec: 6,
      from: `"PR_DETL" a ${ITEM}`,
      where: `a."BOOK_NAME"='PURCHASE' AND b."IT_TYPE"='S' AND ${Z('ITM_AMT')}=0 AND ${Z('ITM_FINE')}<>0`,
      c: { ...itemLine('ITM_WEST_PRC'), tr: "'S'", sign: "'+'" },
    },
    {
      sec: 7,
      from: `"PR_DETL" a`,
      where: `a."BOOK_NAME"='PURCHASE' AND ${Z('ITM_AMT')}=0 AND ${Z('SILVER_FINE')}<>0`,
      c: silverFine(),
    },
    {
      sec: 8,
      from: `"MAIN_STOCK" a ${ITEM}`,
      where: `b."IT_TYPE"='S' AND ${Z('ITM_AMT')}<>0 AND a."ITM_SIGN"='-'`,
      c: moneyLine('-', "'S'"),
    },
    {
      sec: 9,
      from: `"MAIN_STOCK" a ${ITEM}`,
      where: `b."IT_TYPE"='S' AND ${Z('ITM_AMT')}<>0 AND a."ITM_SIGN"='+'`,
      c: moneyLine('+', "'S'"),
    },
    // RP_LEDR.cs:8813: the kasar of a wholesale sale; FINEKSR is 00098 on a company made on the web (B403)
    {
      sec: 10,
      from: `"AC_DATA" a`,
      where: `a."IT_TYPE"='S' AND a."BOOK_NAME"='WH SALES' AND a."LD_CODE" IN ('00098','FINEKSR')`,
      c: { ...metalLeg("'FINE KASAR'", "'S'", false), rate: 'a."FINE_RATE"' },
    },
  ];
}

/**
 * The voucher set (the desktop DGV_VCH rows) and the source arms as one query. `scope` is the AC_DATA scope text of
 * the grid query (company, location, carried openings, year, data type); `acIdx`, `fromIdx` and `toIdx` are its
 * placeholders. One row per voucher: the grid shows one per book, number and entry time, and its date is the entry
 * date (RP_LEDR.cs:7914).
 */
export function summSql(
  arms: readonly Arm[],
  ctx: SummContext,
  scope: string,
  idx: { ac: number; from: number; to: number },
): string {
  return `WITH g AS (
    SELECT d."CO_YEAR" AS yr, d."CO_BOOK" AS co_book, d."VCH_NO" AS vch_no, d."ENTRY_TIME" AS et,
           max(bk."BOOK_NAME") AS book_name, max(bk."MAIN_BOOK") AS main_book,
           coalesce(d."ENTRY_TIME"::date, min(d."VCH_DATE")) AS edate
      FROM "AC_DATA" d
      LEFT JOIN "BOOK_DATA" bk ON bk."CO_CODE"=d."CO_CODE" AND bk."LC_CODE"=d."LC_CODE" AND bk."CO_BOOK"=d."CO_BOOK"
     WHERE ${scope} AND d."AC_CODE"=$${idx.ac} AND d."VCH_DATE">=$${idx.from}::date AND d."VCH_DATE"<=$${idx.to}::date
     GROUP BY d."CO_YEAR", d."CO_BOOK", d."VCH_NO", d."ENTRY_TIME"
  ), v AS (
    SELECT g.*, row_number() OVER (ORDER BY g.et NULLS FIRST, g.book_name, g.vch_no, g.co_book, g.yr)::int AS gi,
           (SELECT m."AC_NAME" FROM "AC_MAST" m WHERE m."CO_CODE"=$1 AND m."AC_CODE"=$${idx.ac} ORDER BY m."LC_CODE" NULLS LAST LIMIT 1) AS ac_name
      FROM g
  )
  SELECT f.*, im."IT_TYPE" AS itm_type, ldm.ld_name
    FROM (${arms.map((a, i) => render(ctx, a, i)).join('\n UNION ALL \n')}) f
    LEFT JOIN LATERAL (SELECT i."IT_TYPE" FROM "ITEM_MAST" i WHERE i."CO_CODE"=$1 AND i."IT_CODE"=f.it_code AND f.it_code<>'' LIMIT 1) im ON true
    LEFT JOIN LATERAL (SELECT l."AC_NAME" AS ld_name FROM "AC_MAST" l WHERE l."CO_CODE"=$1 AND l."AC_CODE"=f.ld_code AND f.ld_code<>'' ORDER BY l."LC_CODE" NULLS LAST LIMIT 1) ldm ON true
   ORDER BY f.gi, f.ord, f.rk`;
}
