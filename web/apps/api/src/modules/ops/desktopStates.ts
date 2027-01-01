/**
 * STATE_MAST rows shipped in the desktop installer year database (Next24.BAK; captured in
 * test/fixtures/desktop-template/STATE_MAST.json — runtime provisioning does not read test fixtures, so the rows are
 * restated here). The desktop fills STATE_MAST at company set-up (the installer ships it filled, and the UAE set-up
 * rewrites it, Mfg_Module.cs:1474-1502); MS_YEAR.cs:1504-1595 never copies it because it has no CO_CODE, so a web
 * company would print no State Code without this seed (B226). The GST report joins it on the party's state name
 * without case, as SQL Server does (RP_GST.cs:2665, :3195, :3217).
 *
 * This is provisioning data, not a migration: seedCompany calls seedDesktopStates in its own transaction, guarded by
 * an absent-row check per STATE_CODE, so a re-run adds only what is missing and an operator's own rows are never
 * rewritten (a row with a STATE_CODE of its own, or an edited name, stays).
 */
export const DESKTOP_STATES: ReadonlyArray<readonly [string, string, string]> = [
  ['01', 'JK', 'Jammu and Kashmir'],
  ['02', 'HP', 'Himachal Pradesh'],
  ['03', 'PB', 'Punjab'],
  ['04', 'CH', 'Chandigarh'],
  ['05', 'UT', 'Uttarakhand'],
  ['06', 'HR', 'Haryana'],
  ['07', 'DL', 'Delhi'],
  ['08', 'RJ', 'Rajasthan'],
  ['09', 'UP', 'Uttar Pradesh'],
  ['10', 'BH', 'Bihar'],
  ['11', 'SK', 'Sikkim'],
  ['12', 'AR', 'Arunachal Pradesh '],
  ['13', 'NL', 'Nagaland'],
  ['14', 'MN', 'Manipur'],
  ['15', 'MI', 'Mizoram'],
  ['16', 'TR', 'Tripura'],
  ['17', 'ME', 'Meghalaya'],
  ['18', 'AS', 'Assam'],
  ['19', 'WB', 'West Bengal'],
  ['20', 'JH', 'Jharkhand'],
  ['21', 'OR', 'Odisha'],
  ['22', 'CT', 'Chattisgarh'],
  ['23', 'MP', 'Madhya Pradesh'],
  ['24', 'GJ', 'Gujarat'],
  ['25', 'DD', 'Daman and Diu'],
  ['26', 'DN', 'Dadra and Nagar Haveli'],
  ['27', 'MH', 'Maharashtra'],
  ['28', 'AP', 'Andhra Pradesh'],
  ['29', 'KA', 'Karnataka'],
  ['30', 'GA', 'Goa'],
  ['31', 'LD', 'Lakshadweep Islands'],
  ['32', 'KL', 'Kerala'],
  ['33', 'TN', 'Tamil Nadu'],
  ['34', 'PY', 'Pondicherry'],
  ['35', 'AN', 'Andaman and Nicobar Islands'],
  ['36', 'TS', 'Telangana'],
  ['37', 'AD', 'Andhra Pradesh (New)'],
  // Not in the desktop's list, which is older than this union territory; a shop or a party there could not be entered
  // (WEB-CHANGE, decided by the Mac, 2 Jan 2027; docs/handbook/web/desktop-adaptations.md).
  ['38', 'LA', 'Ladakh'],
] as const;

type Absent = (table: string, where: string, ...parameters: unknown[]) => Promise<boolean>;

/**
 * Insert the installer's states that the tenant lacks, inside the caller's provisioning transaction (B226). Returns
 * the number of rows inserted, so a re-run of company provisioning is a no-op for an already-seeded tenant.
 *
 * STATE_MAST belongs to the tenant, not to a company, and has no unique key, so two companies of one tenant that are
 * provisioned at the same moment would both find it empty and both fill it. A transaction-scoped advisory lock on the
 * tenant makes the second one wait for the first to commit and then find the rows present. The lock is taken before
 * anything else in this function, and it is released with the caller's transaction.
 */
export async function seedDesktopStates(
  tx: {
    $executeRawUnsafe: (sql: string, ...parameters: unknown[]) => Promise<unknown>;
  },
  absent: Absent,
  tenantId: string,
): Promise<number> {
  await tx.$executeRawUnsafe(
    `SELECT pg_advisory_xact_lock(hashtextextended($1::text, 0))`,
    `state-master:${tenantId}`,
  );
  let inserted = 0;
  for (const [code, short, name] of DESKTOP_STATES) {
    if (await absent('STATE_MAST', '"STATE_CODE"=$2', code)) {
      await tx.$executeRawUnsafe(
        `INSERT INTO "STATE_MAST"(tenant_id,"STATE_CODE","STATE_SHORT","STATE_NAME") VALUES ($1,$2,$3,$4)`,
        tenantId,
        code,
        short,
        name,
      );
      inserted += 1;
    }
  }
  return inserted;
}
