import type { PrismaClient } from '@datacare/db';
import { hashPassword } from '../auth/password.js';
import { withTxBudget } from '../shared/txBudget.js';
import type { RuntimeConfig } from './runtimeConfig.js';
import { seedCompany } from './seedCompany.js';

/** Dev-only convenience: ensure a demo company + admin login exist so you can log in immediately. */
export async function seedDemo(
  prisma: PrismaClient,
  config: Pick<RuntimeConfig, 'seedDemo' | 'demoPassword' | 'demoTenant'>,
) {
  if (!config.seedDemo || !config.demoPassword) return;
  const pwd = await hashPassword(config.demoPassword);

  /**
   * Provision the company through the same path a real one uses.
   *
   * This used to hand-roll CO_MAST / YEAR_MAST / LOCT_MAST / CO_SET / BOOK_DATA and stop there, which
   * made the demo unable to post its primary transaction: a sale failed with
   * `book SAL account row 1 is missing`, because `resolveBookAccountTx` reads BOOK_DETL for the control
   * account and fails closed rather than inventing one. `seedCompany` already solved exactly that for
   * provisioned companies — the comment at seedCompany.ts:54 records the same bug being found by
   * running the application — so the demo now reuses it instead of keeping a thinner parallel copy that
   * can drift.
   *
   * It is idempotent (each insert is guarded by an existence check) and brings the full book set with
   * BOOK_DETL rows, the standard accounts, tax codes and SRNO_MAST counters.
   */
  await seedCompany(prisma, config.demoTenant, '01', { coName: 'Demo Jeweller', lcCode: '01' });

  await withTxBudget(prisma, config.demoTenant, 'heavy', async (tx) => {
    await tx.$executeRawUnsafe(
      `INSERT INTO "LOGIN_MAST"(tenant_id,"CO_CODE","LOGIN_NAME","LOGIN_PWD","LOGIN_CATG")
       SELECT $1::text,'01','admin',$2,'ADMIN' WHERE NOT EXISTS (SELECT 1 FROM "LOGIN_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "LOGIN_NAME"='admin')`,
      config.demoTenant,
      pwd,
    );
    // seedCompany opens the fiscal year around today. The demo also keeps 2024-2025 so any data seeded
    // against that year stays reachable from the year selector.
    await tx.$executeRawUnsafe(
      `INSERT INTO "YEAR_MAST"(tenant_id,"CO_CODE","CO_YEAR","OP_DATE","CL_DATE")
       SELECT $1::text,'01','2024-2025','2024-04-01','2025-03-31'
        WHERE NOT EXISTS (SELECT 1 FROM "YEAR_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "CO_YEAR"='2024-2025')`,
      config.demoTenant,
    );

    // Trading masters, so the demo can actually sell something. Item codes are clipped to the real
    // width: ITEM_MAST.IT_CODE is varchar(5), so 'SILVER' fails with 22001. A sale needs an item whose group
    // carries a SALE_AC (income account) and a party to bill; seedCompany provisions neither, because a
    // real company enters its own. Without these the demo stops at
    // `account not found for tax policy` or an unmapped income account.
    // A desktop item group names both income and expense heads. With only SALE_AC, the demo's first
    // purchase failed with "missing GROUP_MAST.PURC_AC for item GOLD" (PARITY-EVALUATION-2026-09-28 §5b).
    await tx.$executeRawUnsafe(
      `INSERT INTO "GROUP_MAST"(tenant_id,"CO_CODE","GR_CODE","GR_NAME","SALE_AC","PURC_AC")
       SELECT $1::text,'01','01','GOLD JEWELLERY','SALES','PURCHASE'
        WHERE NOT EXISTS (SELECT 1 FROM "GROUP_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "GR_CODE"='01')`,
      config.demoTenant,
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","UNIT_NAME")
       SELECT $1::text,'01','GOLD','GOLD ORNAMENT','G','01','GMS'
        WHERE NOT EXISTS (SELECT 1 FROM "ITEM_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "IT_CODE"='GOLD')`,
      config.demoTenant,
    );
    await tx.$executeRawUnsafe(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME","IT_TYPE","GR_CODE","UNIT_NAME")
       SELECT $1::text,'01','SILVR','SILVER ORNAMENT','S','01','GMS'
        WHERE NOT EXISTS (SELECT 1 FROM "ITEM_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "IT_CODE"='SILVR')`,
      config.demoTenant,
    );
    // B236: every item of the desktop's template company has a unit (ITEM_MAST.json: GMS, one PCS), so Item master's
    // Unit Name opens on GMS, index 0 of the company's distinct units (MS_ITEM.cs:2861, :3631-3649). The two demo
    // items carry GMS too; a demo database seeded before this gets it on its next boot (only these two items, only
    // while their unit is still blank).
    await tx.$executeRawUnsafe(
      `UPDATE "ITEM_MAST" SET "UNIT_NAME"='GMS'
        WHERE tenant_id=$1 AND "CO_CODE"='01' AND "IT_CODE" IN ('GOLD','SILVR') AND coalesce(btrim("UNIT_NAME"),'')=''`,
      config.demoTenant,
    );
    // A local (intra-state) customer, so GST splits into CGST/SGST as it would in the shop. Group 20 SUNDRY DEBTORS: in
    // 30 PURCHASE the customer is no party, and Balance TrFr leaves the balance behind (BtmSchm.cs:2709; B431).
    await tx.$executeRawUnsafe(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_GST_TYPE","AC_GR")
       SELECT $1::text,'01','01','CUST01','DEMO CUSTOMER','L','20'
        WHERE NOT EXISTS (SELECT 1 FROM "AC_MAST" WHERE tenant_id=$1::text AND "CO_CODE"='01' AND "AC_CODE"='CUST01')`,
      config.demoTenant,
    );
  });
  console.log(`[seed] demo ready -> tenant=${config.demoTenant}  CO=01  login=admin`);
}
