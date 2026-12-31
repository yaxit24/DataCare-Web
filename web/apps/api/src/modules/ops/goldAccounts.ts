import type { Tx } from '@datacare/db';

/**
 * The installer's 00003 SALES GOLD A/C and 00008 PURCHASE GOLD A/C, which migration 20261231174860_gold_accounts gave
 * every company once. A backup made before it brings a party list without them, and the migration does not run again, so a
 * restore adds the ones the company had just before (B367). The values are the migration's.
 */
const GOLD_ACCOUNTS = `(VALUES ('00003', 'SALES GOLD A/C', '25', '3'),
                              ('00008', 'PURCHASE GOLD A/C', '30', '4')) AS g(code, name, gr, main_gr)`;

export async function goldAccountsOfTx(
  tx: Tx,
  company: { tenantId: string; coCode: string },
): Promise<string[]> {
  const rows = await tx.$queryRawUnsafe<Array<{ code: string }>>(
    `SELECT g.code FROM ${GOLD_ACCOUNTS}
      WHERE EXISTS (SELECT 1 FROM "AC_MAST" a
                     WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND btrim(a."AC_CODE")=g.code)`,
    company.tenantId,
    company.coCode,
  );
  return rows.map((row) => row.code);
}

/** Adds those of `codes` that the company's party list does not have now. */
export async function keepGoldAccountsTx(
  tx: Tx,
  company: { tenantId: string; coCode: string },
  codes: readonly string[],
): Promise<void> {
  await tx.$executeRawUnsafe(
    `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_SHORT","AC_GR","AC_MAIN_GR",
                           "AC_GST_TYPE","AC_TYPE","DATA_TRFR","VISIT_TRAN","APP_TRFR")
     SELECT c.tenant_id, c."CO_CODE", coalesce(nullif(btrim(c."LC_CODE"), ''), '01'),
            g.code, g.name, '', g.gr, g.main_gr, 'L', 'A', 'N', 'AC', 'N'
       FROM "CO_MAST" c CROSS JOIN ${GOLD_ACCOUNTS}
      WHERE c.tenant_id=$1 AND c."CO_CODE"=$2 AND g.code = ANY($3::text[])
        AND NOT EXISTS (SELECT 1 FROM "AC_MAST" a
                         WHERE a.tenant_id=c.tenant_id AND a."CO_CODE"=c."CO_CODE" AND btrim(a."AC_CODE")=g.code)`,
    company.tenantId,
    company.coCode,
    [...codes],
  );
}
