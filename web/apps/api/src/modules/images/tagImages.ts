import type { VoucherScope } from '../vouchers/numbering.js';
import { advanceImageRevisionTx, lockImageRevisionTx } from './imageRevision.js';

/**
 * PUR-260: the photograph of each tag a voucher delete removes. The desktop deletes the tag's TAG_IMAGE_DATA rows by TAG_NO
 * and VCH_SRNO in the tag loop of the delete (TR_PURC.cs:13463-13464, TR_TAG_OPBL.cs:11226-11227). The web keeps the picture
 * itself in ENTITY_IMAGE under the same key (entityImage.ts), so both rows go, and an editor still open on the photo is stale.
 */
export async function deleteTagImagesTx(
  tx: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode' | 'lcCode'>,
  tags: ReadonlyArray<{ tagNo: unknown; vchSrno: unknown }>,
): Promise<void> {
  for (const tag of tags) {
    const tagNo = String(tag.tagNo ?? '').trim();
    const instance = Math.trunc(Number(tag.vchSrno ?? 0)) || 0;
    if (!tagNo) continue;
    const key = [scope.tenantId, scope.coCode, scope.lcCode, tagNo, instance];
    const pictures: unknown[] = await tx.$queryRawUnsafe(
      `SELECT 1 FROM "ENTITY_IMAGE" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "ENTITY_TYPE"='TAG' AND "ENTITY_KEY"=$4 AND "INSTANCE"=$5`,
      ...key,
    );
    if (pictures.length) {
      const image = { ...scope, entityType: 'TAG', entityKey: tagNo, instance };
      await lockImageRevisionTx(tx, image);
      await tx.$executeRawUnsafe(
        `DELETE FROM "ENTITY_IMAGE" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
            AND "ENTITY_TYPE"='TAG' AND "ENTITY_KEY"=$4 AND "INSTANCE"=$5`,
        ...key,
      );
      await advanceImageRevisionTx(tx, image);
    }
    await tx.$executeRawUnsafe(
      `DELETE FROM "TAG_IMAGE_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "TAG_NO"=$4 AND "VCH_SRNO"=$5`,
      ...key,
    );
  }
}
