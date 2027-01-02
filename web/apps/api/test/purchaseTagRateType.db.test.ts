import { readFileSync } from 'node:fs';
import { PrismaClient, withTenant } from '@datacare/db';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { seedCompany } from '../src/modules/ops/seedCompany.js';
import { createPurchase, editPurchase, getPurchase } from '../src/modules/purchase/purchase.js';
import { withDesktopDefaults } from '../src/modules/sales/wholesaleLineDefaults.js';
import { previewRepair } from '../src/modules/utilities/dataRepair.js';
import '../src/modules/utilities/dataRepairOps.js';
import { assertIsolatedTestDatabase } from './support/isolatedDatabase.js';

/**
 * The rate type of a tag bought on a purchase line, and migration 20261222140000_purchase_tag_rate_type.
 *
 * TR_PURC_HM copies ITEM_MAST.RATE_TYPE into grid column 69 when the item is picked (:5282) and writes that one cell to
 * PR_DETL (:7999) and BAR_DETL (:8264); TR_PURC's tag grid does the same (TR_PURC.cs:10208, :13010). G is gram, 1 is ten
 * gram, K is kilogram, P is per piece (MS_ITEM.cs:2731-2734). The web wrote P for every tag, A when the amount was typed,
 * and a form that picks the tag priced it per piece.
 */
const enabled = process.env.RUN_DB_INTEGRITY_TESTS === '1';
const tenantId = 'purchase-tag-rate';
const now = new Date();
const startYear = now.getMonth() + 1 >= 4 ? now.getFullYear() : now.getFullYear() - 1;
const YEAR = `${startYear}-${startYear + 1}`;
const DAY = `${startYear}-06-15`;
const scope = { tenantId, coCode: '01', lcCode: '01', coYear: YEAR, coBook: 'PR' };
const sql = readFileSync(
  new URL(
    '../../../packages/db/prisma/migrations/20261222140000_purchase_tag_rate_type/migration.sql',
    import.meta.url,
  ),
  'utf8',
).replace(/^\s*--.*$/gm, '');
const update = /UPDATE "BAR_DETL"[\s\S]*?;/.exec(sql)![0].replace(/;$/, '');
const preflight = /DO \$preflight\$[\s\S]*?\n\$preflight\$;/.exec(sql)![0].replace(/;$/, '');

(enabled ? describe : describe.skip)('the rate type of a purchased tag', () => {
  let owner: PrismaClient;
  let runtime: PrismaClient;
  let vchNo = '';
  const query = <T = Record<string, any>>(text: string, ...params: unknown[]) =>
    owner.$queryRawUnsafe(text, ...params) as Promise<T[]>;
  const exec = (text: string, ...params: unknown[]) => owner.$executeRawUnsafe(text, ...params);
  const wipe = async () => {
    const tables = await query<{ table_name: string }>(
      `SELECT DISTINCT table_name FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`,
    );
    for (const { table_name } of tables)
      await exec(`DELETE FROM "${table_name}" WHERE tenant_id=$1`, tenantId);
  };
  const line = (itCode: string, extra: Record<string, unknown> = {}) => ({
    itCode,
    tagNo: `T${itCode}`,
    pcs: 1,
    grossWt: 10,
    netWt: 10,
    touch: 100,
    rate: 6000,
    ...extra,
  });
  const LINES = [
    line('GRAM'),
    // The amount typed over 10 x 6,000: the marker A before.
    line('TENG', { metalAmount: 59000 }),
    line('KILO'),
    line('PIECE'),
  ];
  const input = { scope, acCode: 'SUPP', vchDate: DAY, taxRatePct: 3, interState: false };
  const types = async (table = 'BAR_DETL') =>
    Object.fromEntries(
      (
        await query(
          `SELECT btrim("IT_CODE") it,btrim("RATE_TYPE") rt FROM "${table}" WHERE tenant_id=$1 AND "VCH_NO"=$2 ORDER BY "SR_NO"`,
          tenantId,
          vchNo,
        )
      ).map((r) => [r.it, r.rt]),
    );
  const DESKTOP = { GRAM: 'G', TENG: '1', KILO: 'K', PIECE: 'P' };

  beforeAll(async () => {
    assertIsolatedTestDatabase();
    owner = new PrismaClient({ datasources: { db: { url: process.env.MIGRATE_DATABASE_URL } } });
    runtime = new PrismaClient();
    await wipe();
    await seedCompany(runtime, tenantId, '01');
    await exec(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC") VALUES ($1,'01','RT','RATE TYPE','SALES','PURCHASE')`,
      tenantId,
    );
    for (const [code, type] of Object.entries(DESKTOP))
      await exec(
        `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","RATE_TYPE") VALUES ($1,'01',$2,$2,'G','RT',$3)`,
        tenantId,
        code,
        type,
      );
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR") VALUES ($1,'01','01','SUPP','A SUPPLIER','L','40')`,
      tenantId,
    );
    const saved = await createPurchase(runtime, input as any, LINES as any);
    vchNo = String(saved.vchNo).padStart(5, '0');
  });
  afterAll(async () => {
    if (owner) await wipe();
    await runtime?.$disconnect();
    await owner?.$disconnect();
  });

  it('is the item master rate type, a typed amount or not', async () => {
    expect(await types()).toEqual(DESKTOP);
    const [typed] = await query(
      `SELECT "ITM_AMT"::float amt FROM "BAR_DETL" WHERE tenant_id=$1 AND "TAG_NO"='TTENG'`,
      tenantId,
    );
    expect(typed!.amt).toBe(59000);
  });

  it('reaches the wholesale line that picks the tag, so a gram tag is not priced per piece', async () => {
    const tags = await query(
      `SELECT * FROM "BAR_DETL" WHERE tenant_id=$1 ORDER BY "SR_NO"`,
      tenantId,
    );
    expect(
      tags.map(
        (tag) =>
          withDesktopDefaults({ itCode: tag.IT_CODE } as any, 'issue', tag, undefined).rateType,
      ),
    ).toEqual(['G', '1', 'K', 'P']);
  });

  it('stays through a reopen and save, also when the item master changed since', async () => {
    await exec(
      `UPDATE "ITEM_MAST" SET "RATE_TYPE"='P' WHERE tenant_id=$1 AND "IT_CODE"='GRAM'`,
      tenantId,
    );
    try {
      const open: any = await getPurchase(runtime, scope as any, vchNo);
      const lines = open.lines.map((l: any, i: number) => ({ ...LINES[i], ...l }));
      await editPurchase(runtime, input as any, lines, vchNo, open.version);
      expect(await types()).toEqual(DESKTOP);
    } finally {
      await exec(
        `UPDATE "ITEM_MAST" SET "RATE_TYPE"='G' WHERE tenant_id=$1 AND "IT_CODE"='GRAM'`,
        tenantId,
      );
    }
  });

  /**
   * The desktop saves a purchased tag's BAR_DETL.DATA_TYPE blank (TR_PURC.cs:13023, grid column 73) and its Data Refresh
   * Stock step makes it 'A' (MS_UPDATE.cs:2746), as the hidden A Stock Set does for a tag in stock (:33043-33074). Tag
   * Stock filtered to data type A lists only such tags. The web has no Data Refresh (owner decision, 2 Jan 2027); it needs
   * none here, because the posting layer stamps the book's data type on every BAR_DETL row it writes (posting/dataType.ts),
   * on the item line's tag and on a tag-grid row alike. This proves it, so A Stock Set finds nothing to set.
   */
  it('is data type A from the save on, as Data Refresh would leave it', async () => {
    const grid = await createPurchase(
      runtime,
      input as any,
      [
        {
          itCode: 'GRAM',
          pcs: 1,
          grossWt: 5,
          netWt: 5,
          touch: 100,
          rate: 6000,
          tags: [{ itCode: 'GRAM', tagNo: 'GRID1', pcs: 1, grossWt: 5 }],
        },
      ] as any,
    );
    const rows = await query(
      `SELECT btrim("TAG_NO") t, "DATA_TYPE" dt FROM "BAR_DETL" WHERE tenant_id=$1 ORDER BY "VCH_NO","SR_NO"`,
      tenantId,
    );
    expect(rows.map((r) => r.t)).toEqual(expect.arrayContaining(['TGRAM', 'GRID1']));
    expect(rows.filter((r) => r.dt !== 'A')).toEqual([]);
    expect((await previewRepair(runtime, 'active-stock-type', scope as any, 'test')).diffs).toEqual(
      [],
    );
    const open: any = await getPurchase(runtime, scope as any, String(grid.vchNo).padStart(5, '0'));
    expect(open.version).toBeTruthy();
  });

  describe('migration', () => {
    const run = () => withTenant(runtime, tenantId, (tx: any) => tx.$executeRawUnsafe(update));
    it('refuses to run without complete tenant visibility', async () => {
      await expect(runtime.$executeRawUnsafe(preflight)).rejects.toThrow(
        'purchase tag rate type backfill requires a migration role with complete tenant visibility',
      );
      await expect(owner.$executeRawUnsafe(preflight)).resolves.toBeDefined();
    });

    it('corrects the old markers from the item and leaves every doubtful tag', async () => {
      expect(await run()).toBe(0);
      await exec(
        `UPDATE "BAR_DETL" SET "RATE_TYPE"=CASE "IT_CODE" WHEN 'TENG' THEN 'A' ELSE 'P' END WHERE tenant_id=$1`,
        tenantId,
      );
      await exec(`UPDATE "PR_DETL" SET "RATE_TYPE"='G' WHERE tenant_id=$1`, tenantId);
      expect(await run()).toBe(3);
      expect(await types()).toEqual(DESKTOP);
      expect(await run()).toBe(0);
      // P on both sides is one desktop cell (the item changed later); a tag with no line of its own is not a line's tag.
      await exec(
        `UPDATE "BAR_DETL" SET "RATE_TYPE"='P' WHERE tenant_id=$1 AND "IT_CODE" IN ('GRAM','KILO')`,
        tenantId,
      );
      await exec(
        `UPDATE "PR_DETL" SET "RATE_TYPE"='P' WHERE tenant_id=$1 AND "IT_CODE"='GRAM'`,
        tenantId,
      );
      await exec(
        `UPDATE "PR_DETL" SET "TAG_NO"='' WHERE tenant_id=$1 AND "IT_CODE"='KILO'`,
        tenantId,
      );
      expect(await run()).toBe(0);
      expect(await types()).toEqual({ ...DESKTOP, GRAM: 'P', KILO: 'P' });
    });
  });
});
