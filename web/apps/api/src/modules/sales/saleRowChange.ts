import { rowChangeSkipsWalk } from '@datacare/core';

/**
 * B265: whether the company's CO_SET.SL_ROW_CHANGE is 'Y' (core `rowChangeSkipsWalk`): a tag picked on the last row of the
 * Sales or Wh Sales grid then ends in a new row, and the picked one keeps its hidden cells. Read per company, as
 * MS_OPNCOMP.cs:673 does; the installer company has 'N'.
 */
export async function readRowChangeTx(
  tx: any,
  scope: { tenantId: string; coCode: string },
): Promise<boolean> {
  const rows: Array<{ value: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "SL_ROW_CHANGE" AS value FROM "CO_SET" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  return rowChangeSkipsWalk(rows[0]?.value);
}
