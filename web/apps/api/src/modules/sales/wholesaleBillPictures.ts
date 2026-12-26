import { esc } from '../documents/docChrome.js';
import { rowPicture } from '../images/rowPicture.js';
import { withTxBudget } from '../shared/txBudget.js';
import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * The pictures of the bill's tagged rows, for a print with the Itm Img box ticked (WhSalesImage, TR_WH_SALE.cs:13735; the box
 * shows on a company with WH_BILL_IMG = Y, :11830-11833; WHS-051). The desktop copies every row's picture into IMAGE_DATA at
 * the save, for this report alone, after emptying it for the whole location (:13380-13417; WHS-369). Two operators would
 * empty each other's, so the web reads the pictures from where they are kept when it prints. Each is the picture the form
 * shows beside the row (`TagItmImage`: the design's, else the tag's own).
 */
export async function withBillPictures(
  prisma: any,
  scope: VoucherScope,
  document: string,
  lines: ReadonlyArray<Record<string, any>>,
): Promise<string> {
  const asked: Array<{ flag: unknown }> = await withTxBudget(
    prisma,
    scope.tenantId,
    'read',
    (tx: any) =>
      tx.$queryRawUnsafe(
        `SELECT "WH_BILL_IMG" AS flag FROM "CO_SET_NEW" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
        scope.tenantId,
        scope.coCode,
      ),
  );
  if (
    String(asked[0]?.flag ?? '')
      .trim()
      .toUpperCase() !== 'Y'
  )
    return document;
  const figures: string[] = [];
  for (const line of lines) {
    const tagNo = String(line.tagNo ?? '').trim();
    if (!tagNo || tagNo.toUpperCase() === 'N') continue;
    const { picture } = await rowPicture(prisma, scope, {
      pictureOf: tagNo,
      vchSrno: String(line.vchSrno ?? 0),
      designImageId: String(line.designImgId ?? ''),
    });
    if (picture)
      figures.push(
        `<figure style="margin:0;text-align:center"><img alt="${esc(tagNo)}" src="${picture}" style="max-width:45mm;max-height:45mm"><figcaption>${esc(tagNo)}</figcaption></figure>`,
      );
  }
  if (!figures.length) return document;
  const block = `<section data-bill-pictures style="display:flex;flex-wrap:wrap;gap:4mm;margin-top:4mm">${figures.join('')}</section>`;
  const end = document.lastIndexOf('</body>');
  return end < 0 ? document + block : document.slice(0, end) + block + document.slice(end);
}
