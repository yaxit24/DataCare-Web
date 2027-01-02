/**
 * G505 (WEB-CHANGE, decided by the Mac, 2 Jan 2027, option (b) narrow). On the desktop an item whose group has no rate
 * on the bill's day comes into the Sales grid with its Rate blank (TR_SALE.cs:12719-12756) and the bill saves the making
 * alone, without a word; the Daily Rate re-opened does not fill a group made after it (MS_RATE.cs:2314-2368). The web asks
 * one question at Save, not at the line:
 *
 * - a gold or silver line (ITEM_MAST.IT_TYPE G or S) with a net weight, no rate and no metal amount, whose group has no
 *   rate that day (no RATE_MAST row, or 0; read as the desktop fills the cell: the bill date, else today's rate view);
 * - not when the day has a rate (the operator emptied the box: a making-only bill on purpose), not for an Mrp line or a
 *   line priced by the piece, not for a line with an amount typed, not on a bill whose rate is left open (Rate Unfix),
 *   and not for the unchanged line of an old bill opened and saved again.
 * - An Estimate asks too (the Mac, 2 Jan 2027): a Sales book that is not a tax invoice (BOOK_TYPE M) only leaves the GST
 *   register out; it takes the tag out of stock and posts to the party, so the metal is lost just the same.
 *
 * The cursor starts on No; No puts the cursor in the first such row's Rate with everything kept as typed. Yes saves as
 * today: the print and the postings do not change. The rate table stays as the desktop keeps it.
 */

/** What the rule needs of one grid row, in the screen's own row numbering (0-based `row`). */
export interface NoRateLine {
  row: number;
  itCode: string;
  netWt: number;
  rate: number;
  metalAmount: number;
  mrp: number;
  /** The line is priced by the piece (RtWith P on the Sales grid). The item's own RATE_TYPE P comes from the server. */
  byPiece?: boolean;
  /** The row of an old bill as it was opened, not changed since. */
  unchanged?: boolean;
}

export interface NoRateBill {
  /** The bill's rate is left open (Rate Unfix). */
  rateUnfix?: boolean;
}

/** GET /rate?items=...&date=... (apps/api/src/modules/sales/saleDayRates.ts). */
export interface ItemDayRate {
  itCode: string;
  itType: string;
  rateType: string;
  grCode: string;
  rate: number;
}

export interface NoRateRow {
  row: number;
  itCode: string;
  netWt: number;
  grCode: string;
}

const code = (value: string) => value.trim().toUpperCase();

/** The lines that may ask, from what the screen alone knows; the item's metal and the day's rate come after. */
export function noRateCandidates(lines: readonly NoRateLine[], bill: NoRateBill): NoRateLine[] {
  if (bill.rateUnfix) return [];
  return lines.filter(
    (l) =>
      !!l.itCode.trim() &&
      l.netWt > 0 &&
      !l.rate &&
      !l.metalAmount &&
      !l.mrp &&
      !l.byPiece &&
      !l.unchanged,
  );
}

/** The candidates the question names: a gold or silver item, not priced by the piece, whose group has no rate that day. */
export function noRateRows(
  candidates: readonly NoRateLine[],
  rates: readonly ItemDayRate[],
): NoRateRow[] {
  const byCode = new Map(rates.map((r) => [code(r.itCode), r]));
  return candidates.flatMap((l) => {
    const item = byCode.get(code(l.itCode));
    if (!item || !['G', 'S'].includes(code(item.itType))) return [];
    if (code(item.rateType) === 'P' || item.rate > 0) return [];
    return [{ row: l.row, itCode: l.itCode.trim(), netWt: l.netWt, grCode: item.grCode }];
  });
}

/** YYYY-MM-DD as the screens show a date, DD/MM/YYYY. */
const shown = (date: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(date);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : date;
};

/**
 * The one question, naming every row: "Row 2, BNG, 15.300 g: there is no rate for DJB on 02/01/2027, so only the making
 * is charged. Save the bill like this?" Rows of one group share its clause; rows of several groups get one clause each.
 */
export function noRateQuestion(rows: readonly NoRateRow[], vchDate: string): string {
  const groups = new Map<string, NoRateRow[]>();
  for (const r of rows) groups.set(r.grCode, [...(groups.get(r.grCode) ?? []), r]);
  const clauses = [...groups].map(([group, of]) => {
    const named = of
      .map((r) => `Row ${r.row + 1}, ${r.itCode}, ${r.netWt.toFixed(3)} g`)
      .join('; ');
    return `${named}: there is no rate for ${group || 'its group'} on ${shown(vchDate)}`;
  });
  return `${clauses.join('. ')}, so only the making is charged. Save the bill like this?`;
}

/** An old bill's row as it was opened: a row still holding these figures is unchanged. */
export const noRateSignature = (l: {
  itCode: string;
  tagNo?: string;
  netWt: number;
  rate: number;
  metalAmount: number;
  mrp: number;
}) => [code(l.itCode), code(l.tagNo ?? ''), l.netWt, l.rate, l.metalAmount, l.mrp].join('|');

/**
 * Run the rule: read the items' metal and day rates, then ask when a row has none. True when the bill may be saved
 * (nothing to ask, or Yes); false on No, after `toRate` put the cursor in the first named row's Rate.
 */
export async function confirmNoRate(
  lines: readonly NoRateLine[],
  bill: NoRateBill,
  vchDate: string,
  io: {
    read: (path: string) => Promise<{ items?: ItemDayRate[] }>;
    ask: (text: string) => Promise<boolean>;
    toRate: (row: number) => void;
  },
): Promise<boolean> {
  const candidates = noRateCandidates(lines, bill);
  if (!candidates.length) return true;
  const items = [...new Set(candidates.map((l) => l.itCode.trim()))];
  const answer = await io.read(
    `/rate?items=${items.map(encodeURIComponent).join(',')}&date=${encodeURIComponent(vchDate)}`,
  );
  const rows = noRateRows(candidates, answer?.items ?? []);
  if (!rows.length) return true;
  if (await io.ask(noRateQuestion(rows, vchDate))) return true;
  io.toRate(rows[0]!.row);
  return false;
}

const num = (value: unknown): number => Number(value || 0) || 0;

/**
 * The Sales Return's items given (TR_SALE_RTN MSG) in the rule's terms: a handed-out tag with neither ITM_RATE nor MRP
 * takes its group's day rate, and none leaves the rate blank (TR_SALE_RTN.cs:8855-8943, saleReturnHelps.tagDayRateTx),
 * so the row can keep its weight with no metal value as a Sales row can. A reopened row still holding its stored
 * figures is unchanged.
 */
export function issuedNoRateLines(
  lines: ReadonlyArray<{
    itCode: string;
    tagNo: string;
    netWt: string;
    rate: string;
    metalAmount: string;
    mrp: string;
    extra?: Record<string, unknown>;
    saved?: Record<string, unknown>;
  }>,
): NoRateLine[] {
  return lines.map((l, row) => {
    const now = {
      itCode: l.itCode,
      tagNo: l.tagNo,
      netWt: num(l.netWt),
      rate: num(l.rate),
      metalAmount: num(l.metalAmount),
      // A tag's MRP the Lite walk moved into LbrAmt (SRT-131) still makes it an Mrp line.
      mrp: num(l.mrp) || (l.tagNo.trim() && l.extra?.mrpTag === l.tagNo ? 1 : 0),
    };
    const s = l.saved;
    const stored = s && {
      itCode: String(s.itCode ?? ''),
      tagNo: String(s.tagNo ?? ''),
      netWt: num(s.netWt),
      rate: num(s.rate),
      metalAmount: num(s.metalAmount),
      mrp: num(s.mrp),
    };
    return { row, ...now, unchanged: !!stored && noRateSignature(stored) === noRateSignature(now) };
  });
}
