import { withTxBudget } from '../shared/txBudget.js';

/** The accounts that share a party's AC_KHATA_NO: its family (khata ledger group). Photos: partyMaster.ts. */
export interface FamilyMember {
  acCode: string;
  acName: string;
  mobile: string;
}
export async function familyMembers(
  prisma: any,
  scope: { tenantId: string; coCode: string },
  acCode: string,
): Promise<{ khataNo: string; members: FamilyMember[] }> {
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const kr: any[] = await tx.$queryRawUnsafe(
      `SELECT coalesce("AC_KHATA_NO",'') k FROM "AC_MAST" WHERE "CO_CODE"=$1 AND "AC_CODE"=$2 LIMIT 1`,
      scope.coCode,
      acCode,
    );
    const khata = String(kr[0]?.k ?? '').trim();
    if (!khata) return { khataNo: '', members: [] };
    const rows: any[] = await tx.$queryRawUnsafe(
      `SELECT "AC_CODE" ac, coalesce("AC_NAME",'') nm, coalesce("AC_MOBILE",'') mo FROM "AC_MAST" WHERE "CO_CODE"=$1 AND coalesce("AC_KHATA_NO",'')=$2 ORDER BY "AC_CODE"`,
      scope.coCode,
      khata,
    );
    return {
      khataNo: khata,
      members: rows.map((r) => ({
        acCode: String(r.ac),
        acName: String(r.nm),
        mobile: String(r.mo),
      })),
    };
  });
}
