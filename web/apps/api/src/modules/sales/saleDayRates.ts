import { toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { businessToday } from '../shared/businessClock.js';

/**
 * G505 (WEB-CHANGE, decided by the Mac, 2 Jan 2027): what the Sales save question (and the Sales Return's items given)
 * needs to know of each item on the bill: its metal (ITEM_MAST.IT_TYPE), its rate type, its group and the group's rate
 * of the day. The day's rate is read as the desktop fills the Rate cell (TR_SALE.cs:12719-12756, NextDm): the group's
 * RATE_MAST row of the bill date, else the rate view (today's rows, MS_OPNCOMP.cs:1366-1386); a row of the bill date
 * that holds 0 is that day's rate, 0. No row on either day is 0, as is a group with no rate at all.
 */
type Scope = { tenantId: string; coCode: string; lcCode: string };
type Row = Record<string, unknown>;
const text = (value: unknown): string => String(value ?? '').trim();

export interface ItemDayRate {
  itCode: string;
  /** ITEM_MAST.IT_TYPE: G gold, S silver, O other; blank for an item the company does not have. */
  itType: string;
  rateType: string;
  grCode: string;
  /** The group's GR_RATE of the day, 0 when the day has none. */
  rate: number;
}

/** The desktop's choice of rate (TR_SALE.cs:12721-12733): the bill date's row, else today's, else 0. */
export function groupDayRate(
  rates: ReadonlyArray<{ d: string; gr: string; rate: number }>,
  group: string,
  vchDate: string,
  today: string,
): number {
  const on = (day: string) => rates.find((r) => r.d === day && r.gr === group)?.rate;
  return Number(on(vchDate) ?? on(today) ?? 0) || 0;
}

/** At most this many items are read at once: a bill holds far fewer lines. */
const MAX_ITEMS = 200;

export async function itemDayRates(
  prisma: any,
  scope: Scope,
  itemCodes: readonly string[],
  vchDate: string,
): Promise<{ items: ItemDayRate[] }> {
  const codes = [...new Set(itemCodes.map(text).filter(Boolean))].slice(0, MAX_ITEMS);
  if (!codes.length || !/^\d{4}-\d{2}-\d{2}$/.test(vchDate)) return { items: [] };
  const date = toIsoDate(vchDate);
  const today = businessToday();
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const items: Row[] = await tx.$queryRawUnsafe(
      `SELECT btrim("IT_CODE"::text) code,upper(btrim(coalesce("IT_TYPE"::text,''))) it_type,
              upper(btrim(coalesce("RATE_TYPE"::text,''))) rate_type,btrim(coalesce("GR_CODE"::text,'')) gr
         FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND btrim("IT_CODE"::text)=ANY($3::text[])`,
      scope.tenantId,
      scope.coCode,
      codes,
    );
    const rates: Row[] = await tx.$queryRawUnsafe(
      `SELECT "VCH_DATE"::date::text d,btrim(coalesce("GR_CODE"::text,'')) gr,coalesce("GR_RATE",0)::float8 rate
         FROM "RATE_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "VCH_DATE"::date IN ($4::date,$5::date)
        ORDER BY "SR_NO"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      date,
      today,
    );
    const view = rates.map((r) => ({ d: text(r.d), gr: text(r.gr), rate: Number(r.rate) || 0 }));
    const byCode = new Map(items.map((i) => [text(i.code), i]));
    return {
      items: codes.map((itCode) => {
        const item = byCode.get(itCode);
        const grCode = text(item?.gr);
        return {
          itCode,
          itType: text(item?.it_type),
          rateType: text(item?.rate_type),
          grCode,
          rate: item ? groupDayRate(view, grCode, date, today) : 0,
        };
      }),
    };
  });
}
