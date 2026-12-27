import { PrismaClient, withTenant } from '@datacare/db';
import { seedCompany } from '../../src/modules/ops/seedCompany.js';

const CO = '01';
const LC = '01';

/** Seed a company with a T sale book SL, an M sale book EST, URD books 043/044 and synthetic parties and items. */
export async function seedLinked(owner: PrismaClient, runtime: PrismaClient, tenant: string) {
  await seedCompany(runtime, tenant, CO, { coName: 'OG2', lcCode: LC });
  const copyBook = async (from: string, to: string, set: Record<string, string>) => {
    for (const table of ['BOOK_DATA', 'BOOK_DETL']) {
      const cols: string[] = (
        await owner.$queryRawUnsafe<Array<{ c: string }>>(
          `SELECT column_name c FROM information_schema.columns
            WHERE table_schema='public' AND table_name=$1 AND column_name<>'row_id' ORDER BY ordinal_position`,
          table,
        )
      ).map((r) => r.c);
      const select = cols
        .map((c) =>
          c === 'CO_BOOK' ? '$3' : table === 'BOOK_DATA' && c in set ? `'${set[c]}'` : `"${c}"`,
        )
        .join(',');
      // G104: seedCompany provisions 043 / 044 itself; these cases keep their PR copy, so the seeded row goes first.
      await owner.$executeRawUnsafe(
        `DELETE FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        tenant,
        to,
      );
      await owner.$executeRawUnsafe(
        `INSERT INTO "${table}"(${cols.map((c) => `"${c}"`).join(',')})
         SELECT ${select} FROM "${table}" WHERE tenant_id=$1 AND "CO_BOOK"=$2`,
        tenant,
        from,
        to,
      );
    }
  };
  await copyBook('PR', '043', { BOOK_NAME: 'Gold URD Purchase', BOOK_SNAME: 'GLURD' });
  await copyBook('PR', '044', { BOOK_NAME: 'Silver URD Purchase', BOOK_SNAME: 'SLURD' });
  await copyBook('SL', 'EST', { BOOK_NAME: 'Estimate', BOOK_TYPE: 'M' });
  await withTenant(runtime, tenant, async (tx: any) => {
    await tx.$executeRawUnsafe(
      `UPDATE "CO_SET_NEW" SET "TOT_AMT_ROF"=2 WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      tenant,
      CO,
    );
    await tx.$executeRawUnsafe(
      `UPDATE "CO_SET" SET "TAX_ROF"=NULL,"LBR_ROF"=NULL,"ITM_RATE_ROF"=NULL,"CASH_LIMIT"=NULL,"LOCK_DATE"=NULL
        WHERE tenant_id=$1 AND "CO_CODE"=$2`,
      tenant,
      CO,
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       VALUES ($1,$2,$3,'OGCUST','Synthetic Old Gold Buyer','L','20'),
              ($1,$2,$3,'00045','SYNTHETIC CASH SALES','L','20')`,
      tenant,
      CO,
      LC,
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
       VALUES ($1,$2,'OG1','Synthetic Gold','SALES','PURCHASE'),($1,$2,'OS1','Synthetic Silver','SALES','PURCHASE')`,
      tenant,
      CO,
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE")
       VALUES ($1,$2,'OGS22','Synthetic Gold 22','G','OG1'),($1,$2,'OLDG','Synthetic Old Gold','G','OG1'),
              ($1,$2,'OLDS','Synthetic Old Silver','S','OS1')`,
      tenant,
      CO,
    );
  });
}
