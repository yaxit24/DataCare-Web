import { round, roundHalfEven, toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';

const NN = (c: string): string => `coalesce(NULLIF(${c}::text,'')::numeric,0)`;

/**
 * RATE_MAST.GR_RATE of one day for the item's group at the operator's location, for a gram in whole rupees: the F1 of a
 * rate cell (NextDm TR_SALE_ORD.cs:7374-7394 and :4065-4084, Math.Round(GR_RATE / 10, 0)). 0 when the day has none.
 */
export async function itemDayRate(
  prisma: any,
  scope: { tenantId: string; coCode: string; lcCode: string },
  itCode: string,
  vchDate: string,
): Promise<{ rate: number }> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Array<{ rate: unknown }> = await tx.$queryRawUnsafe(
      `SELECT ${NN('a."GR_RATE"')} AS rate FROM "RATE_MAST" a
         JOIN "ITEM_MAST" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."GR_CODE"=a."GR_CODE"
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND a."VCH_DATE"::date=$4::date AND b."IT_CODE"=$5
        ORDER BY a."SR_NO" LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      vchDate,
      itCode,
    );
    return { rate: roundHalfEven(Number(rows[0]?.rate ?? 0) / 10, 0) };
  });
}

/**
 * TodayFineRate (NextDm TR_SALE_ORD.cs:4505-4595): the fine gold rate for a gram (FINE_GL_RATE / 10) and the fine silver
 * rate for a gram (FINE_SL_RATE / 1000) of the last day on or before the date, 2 decimals; 0 without one.
 */
export async function fineRatesOn(
  prisma: any,
  scope: { tenantId: string; coCode: string; lcCode: string },
  date: string,
): Promise<{ gold: number; silver: number }> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const rows: Array<{ gold: unknown; silver: unknown }> = await tx.$queryRawUnsafe(
      `SELECT ${NN('"FINE_GL_RATE"')} AS gold,${NN('"FINE_SL_RATE"')} AS silver FROM "RATE_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "VCH_DATE"::date<=$4::date AND "SR_NO"=1
        ORDER BY "VCH_DATE" DESC LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      date,
    );
    return {
      gold: round(Number(rows[0]?.gold ?? 0) / 10, 2),
      silver: round(Number(rows[0]?.silver ?? 0) / 1000, 2),
    };
  });
}

/** Latest metal rate for a group on/before a date (RATE_MAST) — drives rate auto-fill on sale/purchase
 *  lines, mirroring the desktop's rate lookup. Falls back to the most recent rate if none on/before. */
export async function fetchRate(
  prisma: any,
  tenantId: string,
  coCode: string,
  group: string,
  date?: string,
  lcCode?: string,
): Promise<{
  group: string;
  rate: number;
  touch: number;
  fineGold: number;
  fineSilver: number;
  date: string;
} | null> {
  const d = date && /^\d{4}-\d{2}-\d{2}/.test(date) ? toIsoDate(date) : '9999-12-31';
  return withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
    // TR_SALE.cs:12547 reads the day's RATE_MAST rows for the user's own CO_CODE and LC_CODE, so a rate saved at one
    // location is not another location's rate. The web keeps its fallback to the latest earlier day, and to another
    // location only when this one has no rate at all.
    const where = lcCode ? ' AND "LC_CODE"=$4' : '';
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT "GR_CODE", "VCH_DATE", ${NN('"GR_RATE"')} AS rate, ${NN('"GR_TOUCH"')} AS touch,
              ${NN('"FINE_GL_RATE"')} AS finegl, ${NN('"FINE_SL_RATE"')} AS finesl
       FROM "RATE_MAST" WHERE "CO_CODE"=$1 AND "GR_CODE"::text=$2 AND "VCH_DATE"::text <= $3${where}
       ORDER BY "VCH_DATE" DESC, "SR_NO" DESC LIMIT 1`,
      coCode,
      group,
      d,
      ...(lcCode ? [lcCode] : []),
    );
    let r = rows[0];
    if (!r) {
      // fallback: a given group's latest row; if NO group (e.g. the rate ticker) the latest row of ANY group.
      const hasGroup = !!(group && String(group).trim());
      const params: unknown[] = [coCode];
      if (hasGroup) params.push(group);
      const lcOrder = lcCode
        ? `(CASE WHEN "LC_CODE"=$${params.push(lcCode)} THEN 0 ELSE 1 END), `
        : '';
      const any: any[] = await tx.$queryRawUnsafe(
        `SELECT "GR_CODE", "VCH_DATE", ${NN('"GR_RATE"')} AS rate, ${NN('"GR_TOUCH"')} AS touch, ${NN('"FINE_GL_RATE"')} AS finegl, ${NN('"FINE_SL_RATE"')} AS finesl
         FROM "RATE_MAST" WHERE "CO_CODE"=$1 ${hasGroup ? 'AND "GR_CODE"::text=$2' : ''} ORDER BY ${lcOrder}"VCH_DATE" DESC LIMIT 1`,
        ...params,
      );
      r = any[0];
    }
    if (!r) return null;
    return {
      group: r.GR_CODE,
      rate: Number(r.rate),
      touch: Number(r.touch),
      fineGold: Number(r.finegl),
      fineSilver: Number(r.finesl),
      date: toIsoDate(r.VCH_DATE),
    };
  });
}

/** List rate groups (for a rate-group dropdown). */
export async function rateGroups(prisma: any, tenantId: string, coCode: string): Promise<string[]> {
  return withTxBudget(prisma, tenantId, 'read', async (tx: any) => {
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT DISTINCT "GR_CODE" g FROM "RATE_MAST" WHERE "CO_CODE"=$1 AND coalesce("GR_CODE",'')<>'' ORDER BY 1`,
      coCode,
    );
    return rows.map((r) => r.g);
  });
}
