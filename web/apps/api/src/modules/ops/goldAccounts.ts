import type { Tx } from '@datacare/db';

/**
 * The installer's 00003 SALES GOLD A/C and 00008 PURCHASE GOLD A/C, which migration 20261231174860_gold_accounts gave
 * every company once. A backup made before it brings a party list without them, and the migration does not run again, so a
 * restore adds the ones the company had just before (B367). The values are the migration's. Each stands where the company's
 * account `beside` it stands, as migration 20270101060000_gold_accounts_location puts it (B420).
 */
const GOLD_ACCOUNTS = `(VALUES ('00003', 'SALES GOLD A/C', '25', '3', 'SALES'),
                              ('00008', 'PURCHASE GOLD A/C', '30', '4', 'PURCHASE')) AS g(code, name, gr, main_gr, beside)`;
/** The location of `g.beside` in the company of `row`, or NULL. */
const besideOf = (row: string) =>
  `(SELECT btrim(s."LC_CODE") FROM "AC_MAST" s
     WHERE s.tenant_id=${row}.tenant_id AND s."CO_CODE"=${row}."CO_CODE" AND btrim(s."AC_CODE")=g.beside
       AND coalesce(btrim(s."LC_CODE"),'')<>'' ORDER BY s.row_id LIMIT 1)`;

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

/**
 * Adds those of `codes` that the company's party list does not have now, and moves one that a backup brought back at another
 * location than its neighbour. As in the migration, only an account it wrote itself and that nothing is posted on is moved.
 */
export async function keepGoldAccountsTx(
  tx: Tx,
  company: { tenantId: string; coCode: string },
  codes: readonly string[],
): Promise<void> {
  await tx.$executeRawUnsafe(
    `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME","AC_SHORT","AC_GR","AC_MAIN_GR",
                           "AC_GST_TYPE","AC_TYPE","DATA_TRFR","VISIT_TRAN","APP_TRFR")
     SELECT c.tenant_id, c."CO_CODE", coalesce(${besideOf('c')}, nullif(btrim(c."LC_CODE"), ''), '01'),
            g.code, g.name, '', g.gr, g.main_gr, 'L', 'A', 'N', 'AC', 'N'
       FROM "CO_MAST" c CROSS JOIN ${GOLD_ACCOUNTS}
      WHERE c.tenant_id=$1 AND c."CO_CODE"=$2 AND g.code = ANY($3::text[])
        AND NOT EXISTS (SELECT 1 FROM "AC_MAST" a
                         WHERE a.tenant_id=c.tenant_id AND a."CO_CODE"=c."CO_CODE" AND btrim(a."AC_CODE")=g.code)`,
    company.tenantId,
    company.coCode,
    [...codes],
  );
  await tx.$executeRawUnsafe(
    `UPDATE "AC_MAST" a SET "LC_CODE"=${besideOf('a')}
       FROM ${GOLD_ACCOUNTS}
      WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND btrim(a."AC_CODE")=g.code AND btrim(a."AC_NAME")=g.name
        AND btrim(a."AC_GR")=g.gr AND btrim(a."AC_MAIN_GR")=g.main_gr
        AND btrim(a."LC_CODE") <> ${besideOf('a')}
        AND NOT EXISTS (SELECT 1 FROM "AC_DATA" d
                         WHERE d.tenant_id=a.tenant_id AND d."CO_CODE"=a."CO_CODE"
                           AND (btrim(d."AC_CODE")=g.code OR btrim(d."LD_CODE")=g.code))`,
    company.tenantId,
    company.coCode,
  );
}
