import { roundHalfEven, toIsoDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { businessToday } from '../shared/businessClock.js';
import { TourValidationError } from './approvalTypes.js';

/**
 * B249: the ItRate an Approval Isu tag pick takes from the rate master (TR_APR_ISU.cs:5073-5107 of the NextDm Lite
 * build; the same lines in the main source).
 *
 * On the APR ISU book, a tag whose `ITM_MRP` is 0, on a row whose Mrp cell (col 30) is still 0, in a company of work
 * type 'R' (`MsWorkType`, CO_MAST.WORK_TYPE, blank is R, MS_OPNCOMP.cs:476-479), and only when the login loaded a rate
 * view (`DC_Main.RtView`: the RATE_MAST rows of the login date, MS_OPNCOMP.cs:1373-1392, or of the date last saved,
 * MS_RATE.cs:2005; on the web when the voucher date or today has rates, B285) the desktop reads
 * `SELECT GR_RATE FROM RATE_MAST WHERE CO_CODE, LC_CODE, VCH_DATE = <voucher date>, GR_CODE = <the tag item's group>`
 * (:5075), else the rate view's row of that group (:5082-5089), and writes col 23 (ItRate):
 * - a positive rate: by the row's RATE_TYPE cell (col 58, which the pick fills only afterwards, :5132, so it is the
 *   row's type before the pick): G GR_RATE / 10 at 2 places, K GR_RATE x 10 at none, 1 GR_RATE at none, any other
 *   (a fresh row's blank) GR_RATE / 10 at 2 places (.NET Math.Round, half to even; :5090-5106);
 * - no rate: the cell is blanked (:5108-5111).
 * Outside those conditions the cell keeps the tag's own ITM_RATE (:5071). CommPassTotal then works ItAmt and NetAmt
 * from it as for a typed rate (apps/web approvalRow.ts), and the return imports the saved rate and amount.
 *
 * `fill` false: the desktop leaves the cell alone. `rate` null: it blanks it.
 */
export function approvalTagRate(input: {
  rowRateType: string;
  tagMrp: number;
  rowMrp: number;
  workType: string;
  rateViewLoaded: boolean;
  voucherDateRate: number | undefined;
  rateViewRate: number | undefined;
}): { fill: boolean; rate: number | null } {
  const workType = input.workType.trim().toUpperCase() || 'R';
  if (input.tagMrp !== 0 || workType !== 'R' || input.rowMrp !== 0 || !input.rateViewLoaded)
    return { fill: false, rate: null };
  const rate = input.voucherDateRate ?? input.rateViewRate ?? 0;
  if (!(rate > 0)) return { fill: true, rate: null };
  const type = input.rowRateType.trim().toUpperCase();
  if (type === 'K') return { fill: true, rate: roundHalfEven(rate * 10, 0) };
  if (type === '1') return { fill: true, rate: roundHalfEven(rate, 0) };
  return { fill: true, rate: roundHalfEven(rate / 10, 2) };
}

/**
 * The party's own stone rates (`AcOthRate`, TR_APR_ISU.cs:7449-7461: `Select AC_IT_CODE,AC_RATE From TOUCH_MAST` of the
 * company and party), by stone item. An issue prices the stones of a picked tag with them (:5172-5194); the first row of
 * an item counts (`DvAcRate[0]`), a rate of 0 included.
 */
async function partyStoneRatesTx(
  tx: any,
  scope: Scope,
  partyAc: string,
): Promise<Record<string, number>> {
  if (!partyAc) return {};
  const rows: Row[] = await tx.$queryRawUnsafe(
    `SELECT DISTINCT ON (btrim("AC_IT_CODE"::text)) btrim("AC_IT_CODE"::text) it,coalesce("AC_RATE",0)::float8 rate
       FROM "TOUCH_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"::text=$3
        AND btrim(coalesce("AC_IT_CODE"::text,''))<>''
      ORDER BY btrim("AC_IT_CODE"::text),"LC_CODE"`,
    scope.tenantId,
    scope.coCode,
    partyAc,
  );
  return Object.fromEntries(rows.map((row) => [text(row.it), num(row.rate)]));
}

type Scope = { tenantId: string; coCode: string; lcCode: string };
type Row = Record<string, unknown>;
const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => Number(value ?? 0) || 0;

/** Read the tag, its group, the company's work type and the two days' rates, then apply `approvalTagRate`. */
export async function readApprovalTagRate(
  prisma: any,
  scope: Scope,
  query: {
    tagNo: string;
    vchSrno?: string;
    vchDate: string;
    rateType?: string;
    rowMrp?: string;
    partyAc?: string;
  },
): Promise<{ fill: boolean; rate: number | null; stoneRates?: Record<string, number> }> {
  const tagNo = text(query.tagNo).toUpperCase();
  if (!tagNo) throw new TourValidationError('tagNo is required');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text(query.vchDate)))
    throw new TourValidationError('vchDate must be YYYY-MM-DD');
  const serial = text(query.vchSrno);
  if (serial && !/^\d+$/.test(serial)) throw new TourValidationError('vchSrno must be a number');
  const rowMrp = Number(text(query.rowMrp) || 0);
  if (!Number.isFinite(rowMrp)) throw new TourValidationError('rowMrp must be a number');
  const vchDate = toIsoDate(query.vchDate);
  const today = businessToday();
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const stoneRates = await partyStoneRatesTx(tx, scope, text(query.partyAc));
    const own = Object.keys(stoneRates).length ? { stoneRates } : {};
    const tags: Row[] = await tx.$queryRawUnsafe(
      `SELECT coalesce(a."ITM_MRP",0)::float8 mrp,i."GR_CODE" gr
         FROM "BAR_DETL" a
         LEFT JOIN LATERAL (SELECT m."GR_CODE" FROM "ITEM_MAST" m
                             WHERE m.tenant_id=a.tenant_id AND m."CO_CODE"=a."CO_CODE" AND m."IT_CODE"=a."IT_CODE"
                             LIMIT 1) i ON true
        WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND upper(a."TAG_NO")=$4
          AND ($5::text='' OR coalesce(a."VCH_SRNO",0)=$5::numeric)
        ORDER BY a."VCH_DATE" DESC NULLS LAST,a."VCH_SRNO" DESC,a.row_id LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      tagNo,
      serial,
    );
    const tag = tags[0];
    if (!tag) return { fill: false, rate: null, ...own };
    const company: Row[] = await tx.$queryRawUnsafe(
      `SELECT "WORK_TYPE" AS v FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"::text=$2 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
    );
    const rates: Row[] = await tx.$queryRawUnsafe(
      `SELECT "VCH_DATE"::date::text d,"GR_CODE" gr,"GR_RATE"::float8 rate FROM "RATE_MAST"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "VCH_DATE"::date IN ($4::date,$5::date)
        ORDER BY "SR_NO"`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      vchDate,
      today,
    );
    const group = text(tag.gr);
    const rateOn = (day: string) => {
      const row = rates.find((r) => text(r.d) === day && text(r.gr) === group);
      return row ? num(row.rate) : undefined;
    };
    const answer = approvalTagRate({
      rowRateType: text(query.rateType),
      tagMrp: num(tag.mrp),
      rowMrp,
      workType: text(company[0]?.v),
      rateViewLoaded: rates.length > 0,
      voucherDateRate: rateOn(vchDate),
      rateViewRate: rateOn(today),
    });
    return { ...answer, ...own };
  });
}
