import { writeBarTagSerialsTx } from '../stock/srnoMastTags.js';
import { nextTagNoTx } from '../vouchers/numbering.js';
import { diff, registerRepair, type RepairScope, type RepairTableDiff } from './dataRepair.js';

/**
 * duplicate-tag-serial: the later steps of the desktop's Problem button (MS_UPDATE.cs:8735-8856, btnProblemQry_Click).
 *
 * Two pieces carry one tag number AND one serial (VCH_SRNO), so stock cannot tell them apart. After the cancelled ones
 * are gone (the step before, `duplicate-cancelled-tag`), the desktop gives a new serial
 *   - to the piece sold in Wh Sales: RATE_CUT_ISU and BAR_DETL by tag, serial and ITM_GWT (:8735-8764),
 *   - to the piece sold in Sales: SL_DETL and BAR_DETL the same way (:8765-8794, repeated :8795-8824),
 *   - else to the first BAR_DETL row by CO_BOOK, VCH_NO, SR_NO (:8825-8854),
 * one step per press of the button until no pair is left, then asks for a stock refresh. The web does every step in one
 * transaction with the same result: the sold pieces first, then the tag's rows in that order, and the last keeps the
 * serial.
 *
 * Different on the web:
 *   - the serial comes from the web's own tag counter (`nextTagNoTx`); the desktop writes the text 1001, 2001 or 3001
 *     followed by the row's position, which can meet a serial already in use;
 *   - the rows that belong to the renumbered line (stock, stones, purchase line) follow it; the desktop leaves them to
 *     its stock refresh;
 *   - two pieces of one weight, one of them sold, cannot be told apart. The desktop then renumbers both alike and the
 *     pair stays; the web leaves that tag as it is and names it.
 */
const SALE_TABLES = ['RATE_CUT_ISU', 'SL_DETL'] as const;
/** Rows written with a line, found by its voucher key; DM_DATA counts its line in MAIN_SRNO. */
const LINE_TABLES = [
  'MAIN_STOCK',
  'PR_DETL',
  'PR_IDTL',
  'BAR_IDTL',
  'SL_IDTL',
  'DM_DATA',
  'CUT_STK_DETL',
  'TAG_SUM_DATA',
] as const;
/** Other vouchers that name the tag: which of the pieces they mean is not recorded. */
const OTHER_VOUCHERS: Readonly<Record<string, string>> = {
  APR_DETL: 'an approval',
  SL_DETL_RTN: 'a sales return',
  RATE_CUT_REC: 'a wholesale return',
  SL_ORD_DETL: 'a sales order',
  LBR_ISU_DETL: 'a labour issue',
  LBR_REC_DETL: 'a labour receipt',
  INOUT_DETL: 'a stock transfer',
  KR_DETL: 'a karigar voucher',
  REP_DETL: 'a repair',
  MFG_DETL: 'a manufacturing voucher',
  MFG_ASMBL_DETL: 'an assembly voucher',
  FAN_DETL: 'a fancy item voucher',
  CUST_DATA: 'a customer entry',
};

interface Line {
  table: string;
  tag: string;
  srno: number;
  yr: string;
  book: string;
  vch: string;
  sr: number;
  gwt: string;
  it: string;
}
interface Follower {
  table: string;
  row: string;
  /** Rows of the table on that line. */
  n: number;
}
interface Move {
  bar: Line;
  sale: Line | null;
  followers: Follower[];
}
interface Plan {
  moves: Move[];
  refused: Array<{ tag: string; srno: number; why: string }>;
}

const TENANT = `tenant_id=current_setting('app.tenant_id', true)`;
const DUPLICATES = `SELECT b."TAG_NO" AS tag, b."VCH_SRNO" AS srno FROM "BAR_DETL" b
   WHERE b.${TENANT} AND b."CO_CODE"=$1 AND b."LC_CODE"=$2 AND coalesce(b."TAG_NO",'') NOT IN ('','N')
   GROUP BY 1,2 HAVING count(*) > 1`;

/** Rows of a table that carry a doubled tag and serial, with their voucher key. */
async function linesTx(tx: any, table: string, params: unknown[]): Promise<Line[]> {
  const line = table === 'DM_DATA' ? 'MAIN_SRNO' : 'SR_NO';
  const weight = ['DM_DATA', 'BAR_IDTL', 'SL_IDTL', 'PR_IDTL'].includes(table)
    ? `NULL::text`
    : `t."ITM_GWT"::numeric::text`;
  return tx.$queryRawUnsafe(
    `WITH dup AS (${DUPLICATES})
     SELECT '${table}' AS "table", t."TAG_NO" AS tag, t."VCH_SRNO"::float8 AS srno, coalesce(t."CO_YEAR",'') AS yr,
            coalesce(t."CO_BOOK",'') AS book, coalesce(t."VCH_NO"::text,'') AS vch,
            coalesce(t."${line}",0)::float8 AS sr, ${weight} AS gwt, coalesce(t."IT_CODE",'') AS it
       FROM "${table}" t JOIN dup ON dup.tag=t."TAG_NO" AND dup.srno=t."VCH_SRNO"
      WHERE t.${TENANT} AND t."CO_CODE"=$1 AND t."LC_CODE"=$2
      ORDER BY 2,3,5,6,7,4`,
    ...params,
  );
}

const pair = (l: { tag: string; srno: number }) => `${l.tag}\u0000${l.srno}`;
const voucher = (l: Line) => `${l.yr}\u0000${l.book}\u0000${l.vch}`;
const lineKey = (l: Line) => `${voucher(l)}\u0000${l.sr}`;

function grouped(lines: Line[]): Map<string, Line[]> {
  const map = new Map<string, Line[]>();
  for (const l of lines) map.set(pair(l), [...(map.get(pair(l)) ?? []), l]);
  return map;
}

/** One doubled tag: what moves, or why it is left alone. */
function planTag(
  bars: Line[],
  sales: Line[],
  companions: Line[],
  others: Line[],
  cancelled: boolean,
): Move[] | string {
  if (cancelled) return 'it has a cancelled piece: remove the duplicated cancelled tag rows first';
  if (new Set(bars.map(lineKey)).size !== bars.length)
    return 'two of its rows are the same line of one voucher';
  const other = others[0];
  if (other) return `${OTHER_VOUCHERS[other.table]} (${other.book}/${other.vch}) also names it`;
  const soldOf = new Map<Line, Line>();
  for (const sale of sales) {
    const same = bars.filter((b) => b.gwt === sale.gwt);
    if (same.length === 0)
      return `the sale ${sale.book}/${sale.vch} has a weight that none of its pieces has`;
    if (same.length > 1 || soldOf.has(same[0]!))
      return `the sale ${sale.book}/${sale.vch} fits more than one piece of the same weight`;
    soldOf.set(same[0]!, sale);
  }
  // Wh Sales first, then Sales, then the unsold rows; the last one keeps the serial.
  const rank = (b: Line) => {
    const sale = soldOf.get(b);
    return sale ? SALE_TABLES.indexOf(sale.table as (typeof SALE_TABLES)[number]) : 2;
  };
  const order = [...bars].sort((a, b) => rank(a) - rank(b));
  const pieces = order.map((bar) => ({ bar, sale: soldOf.get(bar) ?? null }));
  const followers = new Map<Line, Follower[]>(order.map((b) => [b, []]));
  for (const row of companions) {
    const own = pieces.filter((p) =>
      [p.bar, p.sale].some((l) => l !== null && voucher(l) === voucher(row)),
    );
    // Several of the pieces in that voucher: the line number decides. A stock row of another voucher (a carried
    // opening) is known by its weight.
    let piece =
      own.length === 1
        ? own
        : own.filter((p) => [p.bar, p.sale].some((l) => l !== null && lineKey(l) === lineKey(row)));
    if (own.length === 0 && row.gwt !== null) piece = pieces.filter((p) => p.bar.gwt === row.gwt);
    if (piece.length !== 1)
      return `a ${row.table === 'MAIN_STOCK' ? 'stock' : 'detail'} row of voucher ${row.book}/${row.vch} fits none or several of its pieces`;
    const list = followers.get(piece[0]!.bar)!;
    const known = list.find((f) => f.table === row.table && f.row === lineKey(row));
    if (known) known.n += 1;
    else list.push({ table: row.table, row: lineKey(row), n: 1 });
  }
  return pieces.slice(0, -1).map((p) => ({ ...p, followers: followers.get(p.bar)! }));
}

async function planTx(tx: any, scope: RepairScope): Promise<Plan> {
  const params = [scope.coCode, scope.lcCode ?? ''];
  const plan: Plan = { moves: [], refused: [] };
  const bars = grouped(await linesTx(tx, 'BAR_DETL', params));
  if (bars.size === 0) return plan;
  const collect = async (tables: readonly string[]) => {
    const all: Line[] = [];
    for (const table of tables) all.push(...(await linesTx(tx, table, params)));
    return grouped(all);
  };
  const sales = await collect(SALE_TABLES);
  const companions = await collect(LINE_TABLES);
  const others = await collect(Object.keys(OTHER_VOUCHERS));
  const cancelled = await collect(['BAR_CAN_DETL']);
  for (const [key, rows] of bars) {
    const found = planTag(
      rows,
      sales.get(key) ?? [],
      companions.get(key) ?? [],
      others.get(key) ?? [],
      cancelled.has(key),
    );
    if (typeof found === 'string')
      plan.refused.push({ tag: rows[0]!.tag, srno: rows[0]!.srno, why: found });
    else plan.moves.push(...found);
  }
  return plan;
}

const TITLES: Readonly<Record<string, string>> = {
  RATE_CUT_ISU: 'sold in Wh Sales',
  SL_DETL: 'sold in Sales',
};

registerRepair({
  id: 'duplicate-tag-serial',
  title: 'Give doubled tags their own serial',
  description:
    'Finds tags of which two pieces carry the same tag number and serial, and gives the sold piece (or, when none is ' +
    'sold, the first one) the next free serial, on its tag row, its sale line, its stock and its stones together. A ' +
    'tag whose pieces cannot be told apart is left as it is and named. Run a stock refresh afterwards, as the ' +
    'desktop instructs.',
  desktopSource: 'MS_UPDATE.cs:8735-8856',
  risk: 'high',
  tables: ['BAR_DETL', ...SALE_TABLES, ...LINE_TABLES, 'SRNO_MAST'],
  async preview(tx, scope) {
    const plan = await planTx(tx, scope);
    const counts = new Map<string, number>();
    const add = (table: string, n = 1) => counts.set(table, (counts.get(table) ?? 0) + n);
    for (const m of plan.moves) {
      add('BAR_DETL');
      if (m.sale) add(m.sale.table);
      for (const f of m.followers) add(f.table, f.n);
    }
    return {
      diffs: [...counts].map(([table, update]) => diff(table, { update })),
      samples: [
        ...plan.refused
          .slice(0, 100)
          .map((r) => `tag ${r.tag}/${r.srno} is left as it is: ${r.why}`),
        ...plan.moves
          .slice(0, 100)
          .map(
            (m) =>
              `tag ${m.bar.tag}/${m.bar.srno} weight ${m.bar.gwt}, voucher ${m.bar.book}/${m.bar.vch}` +
              `${m.sale ? `, ${TITLES[m.sale.table]} ${m.sale.book}/${m.sale.vch}` : ''}: new serial`,
          ),
      ],
      candidateFingerprint: JSON.stringify(plan),
    };
  },
  async apply(tx, scope) {
    const plan = await planTx(tx, scope);
    const counts = new Map<string, number>();
    const params = [scope.coCode, scope.lcCode ?? ''];
    for (const m of plan.moves) {
      const { srno } = await nextTagNoTx(tx, {
        tenantId: scope.tenantId,
        coCode: scope.coCode,
        lcCode: scope.lcCode ?? '',
        coYear: m.bar.yr,
        coBook: m.bar.book,
      });
      const renumber = async (table: string, key: string) => {
        const [yr, book, vch, sr] = key.split('\u0000');
        const line = table === 'DM_DATA' ? 'MAIN_SRNO' : 'SR_NO';
        const n: number = await tx.$executeRawUnsafe(
          `UPDATE "${table}" t SET "VCH_SRNO"=$3
            WHERE t.${TENANT} AND t."CO_CODE"=$1 AND t."LC_CODE"=$2 AND t."TAG_NO"=$4 AND t."VCH_SRNO"=$5
              AND coalesce(t."CO_YEAR",'')=$6 AND coalesce(t."CO_BOOK",'')=$7 AND coalesce(t."VCH_NO"::text,'')=$8
              AND coalesce(t."${line}",0)::float8=$9`,
          ...params,
          srno,
          m.bar.tag,
          m.bar.srno,
          yr,
          book,
          vch,
          Number(sr),
        );
        counts.set(table, (counts.get(table) ?? 0) + n);
      };
      await renumber('BAR_DETL', lineKey(m.bar));
      if (m.sale) await renumber(m.sale.table, lineKey(m.sale));
      for (const f of m.followers) await renumber(f.table, f.row);
      await writeBarTagSerialsTx(
        tx,
        {
          tenantId: scope.tenantId,
          coCode: scope.coCode,
          lcCode: scope.lcCode ?? '',
          coYear: m.bar.yr,
          coBook: m.bar.book,
        },
        [{ TAG_NO: m.bar.tag, VCH_SRNO: srno, IT_CODE: m.bar.it }],
      );
    }
    const applied: RepairTableDiff[] = [...counts].map(([table, update]) =>
      diff(table, { update }),
    );
    if (plan.moves.length) applied.push(diff('SRNO_MAST', { insert: plan.moves.length }));
    return applied;
  },
});
