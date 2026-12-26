import { round } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * What picking a tag or a stone item reads on the Wh Sales form (TR_WH_SALE): the tag's stones as the pick puts them into
 * the item-detail grid, and the party's own rates. The save writes the stones of a tag whose rows were not sent from here,
 * and the screen's Detail panel shows the same rows, so both see one figure.
 */
type Row = Record<string, unknown>;
const n = (value: unknown): number => Number(value ?? 0) || 0;
const t = (value: unknown): string => String(value ?? '');

interface TagKey {
  coCode: string;
  lcCode: string;
  tagNo: string;
  vchSrno: number;
  acCode: string;
}

/** The party's rates by item: TOUCH_MAST of the company, any location (`AcOthRate`, TR_WH_SALE.cs:14677-14689). */
export async function partyItemRatesTx(
  tx: any,
  tenantId: string,
  coCode: string,
  acCode: string,
): Promise<Map<string, number>> {
  if (!acCode.trim()) return new Map();
  const rows: Row[] = await tx.$queryRawUnsafe(
    `SELECT "AC_IT_CODE" AS item,"AC_RATE"::float8 AS rate FROM "TOUCH_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3 ORDER BY "LC_CODE" DESC`,
    tenantId,
    coCode,
    acCode.trim(),
  );
  return new Map(rows.map((row) => [t(row.item).trim(), n(row.rate)]));
}

/**
 * The tag's BAR_IDTL rows as the pick loads them (TR_WH_SALE.cs:10862-10985):
 * - KrWt (saved as KR_WT) is KR_ACT_WT while it is not zero, else KR_WT, with KR_LESS_PRC beside it (:10882-10892);
 * - the rate is the party's own when its list names the stone's item, the tag's otherwise; the amounts stay the tag's until
 *   the row is worked out again (:10911-10918, :10953-10959);
 * - a stone whose item is marked OTH_ITM_WT_REMOVE comes without Con%, rate and amounts (:10934-10947);
 * - a stone with no item keeps a blank code (:10871).
 * `clearsOthAmt`: a tag with one stone only, and that one marked, loses its OthAmt (:10943-10946).
 *
 * `othWtLess` is the "Oth Wt Less" box (:10893-10910; WHS-049): ticked, a marked stone comes with Con% 1.00, its whole
 * weight as ConWt, and the tag's own rate and amounts, and the screen rolls the rows into the line (:14026-14035).
 */
export async function pickedTagStonesTx(
  tx: any,
  tenantId: string,
  key: TagKey,
  othWtLess = false,
): Promise<{ stones: Row[]; clearsOthAmt: boolean }> {
  const found: Row[] = await tx.$queryRawUnsafe(
    `SELECT s.*, i."IT_NAME" AS item_name, i."OTH_ITM_WT_REMOVE" AS removed
       FROM "BAR_IDTL" s
       LEFT JOIN "ITEM_MAST" i ON i.tenant_id=s.tenant_id AND i."CO_CODE"=s."CO_CODE" AND i."IT_CODE"=s."IT_CODE"
      WHERE s.tenant_id=$1 AND s."CO_CODE"=$2 AND s."LC_CODE"=$3 AND s."TAG_NO"=$4 AND s."VCH_SRNO"=$5
      ORDER BY s."ISR_NO",s."row_id"`,
    tenantId,
    key.coCode,
    key.lcCode,
    key.tagNo,
    key.vchSrno,
  );
  if (!found.length) return { stones: [], clearsOthAmt: false };
  const rates = await partyItemRatesTx(tx, tenantId, key.coCode, key.acCode);
  const marked = (row: Row) => t(row.removed).trim().toUpperCase() === 'Y';
  const stones = found.map((row) => {
    const out: Row = {
      ...row,
      IT_CODE: t(row.IT_CODE).trim(),
      KR_WT: n(row.KR_ACT_WT) || n(row.KR_WT),
      KR_LESS_PRC: round(n(row.KR_LESS_PRC), 2),
      IT_RATE: rates.get(t(row.IT_CODE).trim()) ?? n(row.IT_RATE),
    };
    if (marked(row) && othWtLess)
      Object.assign(out, {
        IT_CON_PRC: 1,
        IT_RATE: n(row.IT_RATE),
        IT_CON_WT: n(row.IT_GWT),
      });
    else if (marked(row))
      for (const column of [
        'IT_CON_PRC',
        'IT_RATE',
        'IT_AMT',
        'IT_LBR_RATE',
        'IT_LBR_AMT',
        'IT_NET_AMT',
        'IT_CON_WT',
      ])
        out[column] = 0;
    return out;
  });
  return { stones, clearsOthAmt: !othWtLess && found.length === 1 && marked(found[0]!) };
}

/** The Detail panel's rows of a tag just picked, in the shape the reopen returns stored rows (`readStoredDetails`). */
export function wholesaleTagPick(
  prisma: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode' | 'lcCode'>,
  query: { acCode?: string; tagNo?: string; vchSrno?: string; othWtLess?: string },
): Promise<{
  partyRates: Record<string, number>;
  /** AC_CR_DAYS, which a new voucher takes with the party (TR_WH_SALE.cs:14580-14583). */
  crDays: number;
  details: Row[];
  clearsOthAmt: boolean;
}> {
  const acCode = t(query.acCode).trim();
  const tagNo = t(query.tagNo).trim();
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const partyRates = Object.fromEntries(
      await partyItemRatesTx(tx, scope.tenantId, scope.coCode, acCode),
    );
    const party: Row[] = await tx.$queryRawUnsafe(
      `SELECT "AC_CR_DAYS"::float8 AS days FROM "AC_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      acCode,
    );
    const crDays = n(party[0]?.days);
    if (!tagNo) return { partyRates, crDays, details: [], clearsOthAmt: false };
    const { stones, clearsOthAmt } = await pickedTagStonesTx(
      tx,
      scope.tenantId,
      {
        coCode: scope.coCode,
        lcCode: scope.lcCode,
        tagNo,
        vchSrno: n(query.vchSrno),
        acCode,
      },
      query.othWtLess === '1',
    );
    const text = (value: unknown) => t(value).trim();
    const details = stones.map((s) => ({
      itCode: text(s.IT_CODE),
      itemName: text(s.item_name),
      dmCode: text(s.DM_CODE),
      dmName: text(s.DM_NAME),
      dmColor: text(s.DM_COLOR),
      dmSize: text(s.DM_SIZE),
      dmOrigin: text(s.DM_ORIGIN),
      dmRemark: text(s.DM_REMARK),
      dmSfNo: text(s.DM_SFNO),
      pcs: n(s.IT_PCS),
      pcsWt: 0,
      krLessPrc: n(s.KR_LESS_PRC),
      grossWt: n(s.IT_GWT),
      tagWt: n(s.KR_WT),
      conPct: n(s.IT_CON_PRC),
      conWt: n(s.IT_CON_WT),
      krConPct: n(s.KR_CON_PRC),
      rateType: text(s.IT_RATE_TYPE),
      rate: n(s.IT_RATE),
      itAmt: n(s.IT_AMT),
      discPct: n(s.IT_DISC_PRC),
      discAmt: n(s.IT_DISC_AMT),
      lbrRate: n(s.IT_LBR_RATE),
      lbrAmt: n(s.IT_LBR_AMT),
      netAmt: n(s.IT_NET_AMT),
      itType: text(s.IT_TYPE),
    }));
    return { partyRates, crDays, details, clearsOthAmt };
  });
}

/** The positions of the issue lines whose tag loses its OthAmt (`clearsOthAmt`), for a caller that sends no amount. */
export async function linesWithoutOthAmtTx(
  tx: any,
  tenantId: string,
  scope: { CO_CODE: string; LC_CODE: string },
  lines: ReadonlyArray<{ othAmt?: unknown; details?: unknown }>,
  tags: ReadonlyArray<{ TAG_NO?: unknown; VCH_SRNO?: unknown } | undefined>,
): Promise<Set<number>> {
  const open = lines.flatMap((line, i) =>
    tags[i] && line.othAmt == null && line.details === undefined ? [i] : [],
  );
  if (!open.length) return new Set();
  const rows: Row[] = await tx.$queryRawUnsafe(
    `SELECT s."TAG_NO" AS tag,s."VCH_SRNO"::float8 AS srno
       FROM "BAR_IDTL" s
       LEFT JOIN "ITEM_MAST" i ON i.tenant_id=s.tenant_id AND i."CO_CODE"=s."CO_CODE" AND i."IT_CODE"=s."IT_CODE"
      WHERE s.tenant_id=$1 AND s."CO_CODE"=$2 AND s."LC_CODE"=$3 AND s."TAG_NO"=ANY($4::text[])
      GROUP BY s."TAG_NO",s."VCH_SRNO"
     HAVING count(*)=1 AND bool_and(upper(btrim(coalesce(i."OTH_ITM_WT_REMOVE"::text,'')))='Y')`,
    tenantId,
    scope.CO_CODE,
    scope.LC_CODE,
    open.map((i) => t(tags[i]!.TAG_NO).trim()),
  );
  const marked = new Set(rows.map((row) => `${t(row.tag).trim()}|${n(row.srno)}`));
  return new Set(
    open.filter((i) => marked.has(`${t(tags[i]!.TAG_NO).trim()}|${n(tags[i]!.VCH_SRNO)}`)),
  );
}

/**
 * The stock beside the grid for the row's item (`ItmStk`, TR_WH_SALE.cs:11368-11422): pieces, gross and net of the session
 * year up to the voucher date. A loose or received row counts loose metal only (TAG_NO 'N'); a tagged row counts everything.
 */
export function wholesaleItemStock(
  prisma: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode' | 'lcCode' | 'coYear'>,
  query: {
    stockOf?: string;
    tagged?: string;
    lot?: string;
    upTo?: string;
    tagNo?: string;
    vchSrno?: string;
  },
): Promise<{
  stock: { pcs: number; grossWt: number; netWt: number } | null;
  /** The ITM_REMARK of the row's tag, sent when the caller names one (`lblItem`, :10728-10734, :13925-13929; WHS-039). */
  tagRemark?: string;
}> {
  const upTo = t(query.upTo).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(upTo)) return Promise.resolve({ stock: null });
  const signed = (column: string) =>
    `sum(CASE WHEN "ITM_SIGN"='+' THEN coalesce("${column}",0) ELSE -coalesce("${column}",0) END)::float8`;
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Row[] = await tx.$queryRawUnsafe(
      `SELECT count(*)::int AS rows,${signed('ITM_PCS')} AS pcs,${signed('ITM_GWT')} AS gross,${signed('ITM_NWT')} AS net
         FROM "MAIN_STOCK"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "IT_CODE"=$5 AND "VCH_DATE"::date<=$6::date
          AND ($7::boolean OR "TAG_NO"='N') AND ($8::text='' OR "ITM_LOT"::text=$8::text)`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      t(query.stockOf).trim(),
      upTo,
      query.tagged === '1',
      t(query.lot).trim(),
    );
    const row = rows[0];
    const tagNo = t(query.tagNo).trim();
    const tags: Row[] = tagNo
      ? await tx.$queryRawUnsafe(
          `SELECT "ITM_REMARK" AS remark FROM "BAR_DETL"
            WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"=$4 AND "VCH_SRNO"=$5::numeric LIMIT 1`,
          scope.tenantId,
          scope.coCode,
          scope.lcCode,
          tagNo,
          n(query.vchSrno),
        )
      : [];
    const remark = tagNo ? { tagRemark: t(tags[0]?.remark).trim() } : {};
    if (!row || !n(row.rows)) return { stock: null, ...remark };
    return {
      ...remark,
      stock: {
        pcs: n(row.pcs),
        grossWt: round(n(row.gross), 2),
        netWt: round(n(row.net), 2),
      },
    };
  });
}
