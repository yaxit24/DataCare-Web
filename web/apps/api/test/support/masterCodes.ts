/**
 * The party and item rows a voucher of the test stands on: since B359 a save refuses a code that is not in the company's
 * master. For the tests that seed their own bare company; the others have the masters of seedCompany.
 */
export async function seedMasterCodes(
  exec: (sql: string, ...params: unknown[]) => Promise<unknown>,
  scope: { tenantId: string; coCode: string; lcCode: string },
  codes: { accounts?: readonly string[]; items?: readonly string[] },
): Promise<void> {
  for (const code of codes.accounts ?? [])
    await exec(
      `INSERT INTO "AC_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_NAME") SELECT $1::text,$2::text,$3::text,$4::text,$4::text
        WHERE NOT EXISTS (SELECT 1 FROM "AC_MAST" WHERE tenant_id=$1::text AND "CO_CODE"=$2::text AND "AC_CODE"=$4::text)`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      code,
    );
  for (const code of codes.items ?? [])
    await exec(
      `INSERT INTO "ITEM_MAST"(tenant_id,"CO_CODE","IT_CODE","IT_NAME") VALUES ($1,$2,$3::text,$3::text)
        ON CONFLICT DO NOTHING`,
      scope.tenantId,
      scope.coCode,
      code,
    );
}
