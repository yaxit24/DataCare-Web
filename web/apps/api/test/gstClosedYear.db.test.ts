import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadGstTaxRecords } from '../src/modules/reports/gstPrintData.js';
import type { GstPrintDoc } from '../src/modules/reports/gstPrintFigures.js';
import { gstReport, parseGstReportQuery } from '../src/modules/reports/gstReport.js';
import { gstHsnRowsTx } from '../src/modules/reports/gstReportQueries.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * B436: once the next year exists, a bill keeps the Gst Type it was saved with (B334). The reports searched the bill heads
 * once for every line, and a busy shop's March return ran out of time in April. The heads are read once now, however many
 * lines there are. The test counts the reads in the database's own plan and measures no time.
 */
const RUN = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const TENANT = 'gst-closed-year';
const YEAR = '2026-2027';
const scope = { tenantId: TENANT, coCode: '01', lcCode: '01', coYear: YEAR };
const RANGE = { fromDate: '2026-04-01', toDate: '2027-03-31' };
/** Bills of each party in each book. */
const EACH = 20;
/** The party's type as its bills were saved, and as the master says today. */
const PARTIES = { A: ['L', 'I'], B: ['I', 'L'], C: [null, 'I'], D: ['L', 'L'] } as const;
const BOOKS = {
  SL: ['SALES', 'SL_DATA', 'S', '+'],
  CR: ['SALES RETURNE', 'SL_DATA', 'S', '-'],
  EC: ['E CRNT', 'SL_DATA', 'S', '-'],
  PR: ['PURCHASE', 'PR_DATA', 'P', '-'],
} as const;

interface PlanNode {
  'Relation Name'?: string;
  'Actual Loops': number;
  Plans?: PlanNode[];
}
const nodesOf = (node: PlanNode): PlanNode[] => [node, ...(node.Plans ?? []).flatMap(nodesOf)];

(RUN ? describe : describe.skip)('the GST reports of a closed year (B436)', () => {
  const owner = new PrismaClient({
    datasources: { db: { url: process.env.MIGRATE_DATABASE_URL ?? '' } },
  });
  const runtime = new PrismaClient();
  const exec = (sql: string, ...args: unknown[]) =>
    withTenant(owner, TENANT, (tx: any) => tx.$executeRawUnsafe(sql, TENANT, ...args));
  const TABLES = ['TAX_DATA', 'SL_DETL', 'SL_DETL_RTN', 'SL_DATA', 'PR_DATA', 'AC_MAST'].concat(
    ...[['BOOK_DATA', 'ITEM_MAST', 'TAX_MAST', 'YEAR_MAST', 'CO_MAST']],
  );
  const wipe = async () => {
    for (const table of TABLES) await exec(`DELETE FROM "${table}" WHERE tenant_id=$1`);
  };
  const addYear = (year: string) =>
    exec(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE") VALUES ($1,'01',$2,$3::date,$4::date)`,
      ...[year, `${year.slice(0, 4)}-04-01`, `${year.slice(5)}-03-31`],
    );

  /** Runs `read` and counts how often each query of it went through the bill heads. */
  const headReads = async (read: (tx: any) => Promise<unknown>): Promise<number[]> => {
    const loops: number[] = [];
    await withTenant(runtime, TENANT, async (tx: any) => {
      await read({
        $executeRawUnsafe: (...all: [string]) => tx.$executeRawUnsafe(...all),
        $queryRawUnsafe: async (sql: string, ...params: unknown[]) => {
          const [answer] = await tx.$queryRawUnsafe(
            `EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`,
            ...params,
          );
          for (const node of nodesOf(answer['QUERY PLAN'][0].Plan))
            if (['SL_DATA', 'PR_DATA'].includes(node['Relation Name'] ?? ''))
              loops.push(node['Actual Loops']);
          return tx.$queryRawUnsafe(sql, ...params);
        },
      });
    });
    return loops;
  };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    await wipe();
    await exec(`INSERT INTO "CO_MAST"(tenant_id,"CO_CODE","CO_NAME") VALUES ($1,'01','Synthetic')`);
    await addYear(YEAR);
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","HSN_CODE") VALUES ($1,'01','G','Gold','G','7113')`,
    );
    await exec(
      `INSERT INTO "TAX_MAST"(tenant_id,"CO_CODE","TAX_CODE","SR_NO","TAX_GROUP","TAX_PRC") VALUES ($1,'01','10',0,'GST',3)`,
    );
    for (const [party, [, today]] of Object.entries(PARTIES))
      await exec(
        `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GSTNO","AC_GST_TYPE")
         VALUES ($1,'01','01',$2,$3,'',$4)`,
        ...[party, party, today],
      );
    for (const [book, [main, heads, tran, sign]] of Object.entries(BOOKS)) {
      await exec(
        `INSERT INTO "BOOK_DATA"(tenant_id,"CO_CODE","LC_CODE","CO_BOOK","BOOK_NAME","MAIN_BOOK","BOOK_TYPE")
         VALUES ($1,'01','01',$2,$3,$4,'T')`,
        ...[book, main, main],
      );
      for (const [p, [party, [saved]]] of Object.entries(PARTIES).entries()) {
        const bills = (columns: string, values: string, table: string, ...more: unknown[]) =>
          exec(
            `INSERT INTO "${table}"(tenant_id,"CO_CODE","LC_CODE","CO_YEAR","CO_BOOK","VCH_NO","VCH_DATE","AC_CODE"${columns})
             SELECT $1,'01','01','${YEAR}',$2,lpad((${p * EACH}+g)::text,5,'0'),'2026-06-10'::date,$3${values}
               FROM generate_series(1,${EACH}) g`,
            ...[book, party, ...more],
          );
        await bills(',"AC_GST_TYPE"', ',$4', heads, saved);
        const lines = { SL: 'SL_DETL', EC: 'SL_DETL', CR: 'SL_DETL_RTN' }[book];
        if (lines)
          await bills(
            ',"SR_NO","IT_CODE","ITM_PCS","ITM_NWT","NET_AMT"',
            `,1,'G',1,1,${10 * 2 ** p}`,
            lines,
          );
        await bills(
          ',"SR_NO","BOOK_NAME","TRAN_TYPE","TAX_SIGN","TAX_CODE","TAX_TYPE","TAX_PRC","NET_AMT","TAX_AMT","TOT_AMT"',
          `,1,$4,$5,$6,'10','SGST',1.5,100,1.5,103`,
          'TAX_DATA',
          ...[main, tran, sign],
        );
      }
    }
  }, 60_000);
  afterAll(async () => {
    if (RUN) await wipe();
    await runtime.$disconnect();
    await owner.$disconnect();
  });

  const request = (section: string) =>
    parseGstReportQuery(scope, { view: 'gstr1', section, ...RANGE });
  const hsn = async () =>
    Object.fromEntries(
      (await withTenant(runtime, TENANT, (tx: any) => gstHsnRowsTx(tx, request('HSN')))).map(
        (row: any) => [row.gstType, [Number(row.quantity), Number(row.itemAmount)]],
      ),
    );
  /** The type each party's rows are printed with. */
  const printed = async (doc: GstPrintDoc) => {
    const records = await withTenant(runtime, TENANT, (tx: any) =>
      loadGstTaxRecords(tx, request('HSN'), doc),
    );
    const types: Record<string, string> = {};
    for (const r of records) types[`${r.coBook} ${r.acName}`] = r.acGstType;
    return { rows: records.length, types };
  };
  const ofBooks = (books: string[], type: 0 | 1) =>
    Object.fromEntries(
      books.flatMap((book) =>
        Object.entries(PARTIES).map(([party, types]) => [
          `${book} ${party}`,
          types[type] ?? types[1],
        ]),
      ),
    );

  it('reads the party master while the year is open', async () => {
    // Sales less the two kinds of notes: once the lines, negative. A line of A is 10, of B 20, of C 40, of D 80.
    // Today A and C are interstate, B and D local.
    expect(await hsn()).toEqual({ I: [-2 * EACH, -50 * EACH], L: [-2 * EACH, -100 * EACH] });
    expect(await printed('gstr3')).toEqual({
      rows: 16 * EACH,
      types: ofBooks(['SL', 'CR', 'EC', 'PR'], 1),
    });
  });

  it('reads the saved type once the next year exists, each table of heads once', async () => {
    await addYear('2027-2028');
    try {
      // Saved: B interstate, A and D local. C was saved without a type and reads today's, interstate.
      expect(await hsn()).toEqual({ I: [-2 * EACH, -60 * EACH], L: [-2 * EACH, -90 * EACH] });
      expect(await printed('gstr1')).toEqual({
        rows: 12 * EACH,
        types: ofBooks(['SL', 'CR', 'EC'], 0),
      });
      expect(await printed('gstr2')).toEqual({ rows: 4 * EACH, types: ofBooks(['PR'], 0) });
      expect(await printed('gstr3')).toEqual({
        rows: 16 * EACH,
        types: ofBooks(['SL', 'CR', 'EC', 'PR'], 0),
      });

      const reads = { hsn: await headReads((tx) => gstHsnRowsTx(tx, request('HSN'))) } as Record<
        string,
        number[]
      >;
      for (const doc of ['gstr1', 'gstr2', 'gstr3'] as const)
        reads[doc] = await headReads((tx) => loadGstTaxRecords(tx, request('HSN'), doc));
      for (const [what, loops] of Object.entries(reads)) {
        expect(loops.length, what).toBeGreaterThan(0);
        expect(Math.max(...loops), `${what}: reads of the bill heads`).toBe(1);
      }
    } finally {
      await exec(`DELETE FROM "YEAR_MAST" WHERE tenant_id=$1 AND "CO_YEAR"='2027-2028'`);
    }
  });

  it('asks the GST questions without compiling them', async () => {
    const asked: string[] = [];
    const watched = runtime.$extends({
      query: {
        $allOperations: ({ operation, args, query }: any) => {
          if (/Raw/.test(operation)) asked.push(JSON.stringify(args));
          return query(args);
        },
      },
    });
    await gstReport(watched, request('HSN'));
    const off = asked.findIndex((sql) => /SET LOCAL jit ?= ?off/i.test(sql));
    expect(off).toBeGreaterThanOrEqual(0);
    expect(asked.findIndex((sql) => sql.includes('ITEM_MAST'))).toBeGreaterThan(off);
  });
});
