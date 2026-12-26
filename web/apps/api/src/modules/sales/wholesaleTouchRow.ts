import { resolveSettingsBehaviorTx } from '../shared/settingsBehavior.js';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';
import { WholesaleLinkValidationError } from './wholesaleLinks.js';

const t = (value: unknown): string => String(value ?? '').trim();
const n = (value: unknown): number => Number(value ?? 0) || 0;

/**
 * Enter on the last cell of the last issue row of a company with TOUCH_AUTO_SAVE = Y puts the row's touch, West % and labour
 * into the party's list (TOUCH_MAST; TR_WH_SALE.cs:11305-11323; WHS-137). An item the party has no row for (in any location)
 * is added as it stands. An existing row of this location changes only with a touch and a West % or a labour rate: without
 * a labour rate its rate and basis are emptied, without a West % that becomes 0.
 */
export async function saveWholesaleTouchRow(
  prisma: any,
  scope: Pick<VoucherScope, 'tenantId' | 'coCode' | 'lcCode'>,
  input: Record<'acCode' | 'itCode' | 'touch' | 'west' | 'labour' | 'labourType', unknown>,
): Promise<{ saved: boolean }> {
  const acCode = t(input.acCode).slice(0, 8);
  const itCode = t(input.itCode).slice(0, 5);
  if (!acCode || !itCode)
    throw new WholesaleLinkValidationError('the touch master needs the bill party and the item');
  const [touch, west, labour] = [n(input.touch), n(input.west), n(input.labour)];
  const labourType = t(input.labourType).slice(0, 1);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    if (!(await resolveSettingsBehaviorTx(tx, scope as VoucherScope)).touchAutoSave)
      return { saved: false };
    const known: unknown[] = await tx.$queryRawUnsafe(
      `SELECT 1 FROM "TOUCH_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3 AND "AC_IT_CODE"=$4 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      acCode,
      itCode,
    );
    const key = [scope.tenantId, scope.coCode, scope.lcCode, acCode, itCode];
    if (!known.length) {
      const rows = await tx.$executeRawUnsafe(
        `INSERT INTO "TOUCH_MAST"(tenant_id,"CO_CODE","LC_CODE","AC_CODE","AC_IT_CODE","AC_TOUCH","AC_WEST","AC_LBR_RATE","AC_LBR_TYPE")
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT DO NOTHING`,
        ...key,
        touch,
        west,
        labour,
        labourType,
      );
      return { saved: rows > 0 };
    }
    if (touch === 0 || (west === 0 && labour === 0)) return { saved: false };
    const rows = await tx.$executeRawUnsafe(
      `UPDATE "TOUCH_MAST" SET "AC_TOUCH"=$6,"AC_WEST"=$7,"AC_LBR_RATE"=$8,"AC_LBR_TYPE"=$9
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "AC_CODE"=$4 AND "AC_IT_CODE"=$5`,
      ...key,
      touch,
      west,
      labour,
      labour === 0 ? '' : labourType,
    );
    return { saved: rows > 0 };
  });
}
