import type { VoucherScope } from '../vouchers/numbering.js';
import { withTxBudget } from '../shared/txBudget.js';
import { getEntityImage } from './entityImage.js';

const t = (value: unknown): string => String(value ?? '').trim();

export interface RowPictureQuery {
  pictureOf?: string;
  vchSrno?: string;
  designImageId?: string;
}

/**
 * The picture of a voucher row (`TagItmImage`, TR_WH_SALE.cs:14077-14169; TR_SALE_RTN.cs:15276-15345): the design's when the
 * row holds a design image id other than 'N', else the tag's own. The voucher's own right shows it, so a tag's picture is sent
 * only for a tag of this company and location (BAR_DETL).
 */
export async function rowPicture(
  prisma: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode' | 'lcCode'>,
  query: RowPictureQuery,
): Promise<{ picture: string | null }> {
  const design = t(query.designImageId);
  const tag = t(query.pictureOf);
  const instance = Math.trunc(Number(t(query.vchSrno))) || 0;
  const designShown = !!design && design.toUpperCase() !== 'N';
  if (!designShown) {
    if (!tag || tag.toUpperCase() === 'N') return { picture: null };
    const known: unknown[] = await withTxBudget(prisma, scope.tenantId, 'read', (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT 1 FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"=$4
            AND coalesce("VCH_SRNO",0)::numeric=$5::numeric LIMIT 1`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
        tag,
        instance,
      ),
    );
    if (!known.length) return { picture: null };
  }
  const image = await getEntityImage(prisma, {
    tenantId: scope.tenantId,
    coCode: scope.coCode,
    ...(designShown
      ? {
          lcCode: '',
          entityType: 'DESIGN',
          entityKey: design,
          instance: 0,
          imageType: 'D',
          requireDesignParent: true,
        }
      : { lcCode: scope.lcCode, entityType: 'TAG', entityKey: tag, instance }),
  });
  return {
    picture: image ? `data:${image.mimeType};base64,${image.bytes.toString('base64')}` : null,
  };
}
