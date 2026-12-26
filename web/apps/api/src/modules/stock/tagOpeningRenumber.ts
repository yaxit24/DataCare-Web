import { advanceImageRevisionTx, lockImageRevisionTx } from '../images/imageRevision.js';
import { loadSaveGuardFactsTx, requireYearDates } from '../shared/saveGuards.js';
import { withTxBudget } from '../shared/txBudget.js';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';
import { deleteSrnoMastTagRowsTx, writeSrnoMastTagRowsTx } from './srnoMastTags.js';
import {
  assertDatesOpenTx,
  businessDate,
  completeScope,
  headerTx,
  resolveBookTx,
  StockVoucherValidationError,
} from './stockVoucherLifecycle.js';
import { assertTagOpeningVersionTx, tagOpeningVersionTx } from './tagOpeningLifecycle.js';
import { nextOpeningTagNoTx, tagItemsTx, type TakenSerials } from './tagOpeningNumbers.js';
import { savedTagRowsTx, type SavedTagRow } from './tagOpeningRows.js';

/**
 * TOP-088: BtnTagReNumber_Click (TR_TAG_OPBL.cs:13085-13148): the tags carried into a year get new numbers of this company's
 * series, once, and keep the old one in SF_NO (:13104, :10906).
 *
 * Three differences, recorded in desktop-adaptations.md:
 * - the desktop changes only the opening, so a sold tag's sale keeps a number no stock has; here a voucher with a tag any
 *   other document names is refused whole;
 * - it counts every row on from the series of row 1's product (:13123-13144) and can give a number a second tag has; here
 *   each row takes the next number of its own product, as the save does;
 * - it fills the grid and waits for Save; here the saved voucher is changed at once, with the photographs.
 */
export const RENUMBER_NOT_OPENING =
  'This Is Not a Oppning Tag Voucher....You Cant Re Numbaring This Voucher...'; // :13097
export const RENUMBER_ALREADY = 'This Voucher Tag is Already Re Numbering...'; // :13118

const text = (value: unknown): string => String(value ?? '').trim();
const n = (value: unknown): number => Number(value ?? 0) || 0;

/** The voucher's own rows that carry the tag number. */
const OWN_TABLES = ['BAR_DETL', 'BAR_IDTL', 'MAIN_STOCK', 'LOT_DETL', 'DM_DATA', 'CUST_DATA'];

/** Every document that can name a tag by its number and id: a row of another voucher means the tag left the opening. */
const DOCUMENT_TABLES = [
  ...OWN_TABLES,
  ...[
    'APR_DETL',
    'APR_IDTL',
    'BAR_CAN_DETL',
    'BAR_CAN_IDTL',
    'CUT_STK_DETL',
    'FAN_DETL',
    'FAN_IDTL',
  ],
  ...[
    'INOUT_DETL',
    'INOUT_IDTL',
    'KR_DETL',
    'KR_IDTL',
    'LBR_ISU_DETL',
    'LBR_ISU_IDTL',
    'LBR_REC_DETL',
  ],
  ...[
    'MFG_ASMBL_DETL',
    'MFG_DETL',
    'MFG_IDTL',
    'PR_DETL',
    'PR_IDTL',
    'RATE_CUT_ISU',
    'RATE_CUT_REC',
  ],
  ...['REP_DETL', 'SL_DETL', 'SL_DETL_RTN', 'SL_IDTL', 'SL_ORD_DETL', 'SL_ORD_IDTL'],
];

const leftOpening = (tagNo: string, where: string) =>
  `Tag ${tagNo} has already left this opening (${where}). The tags of this voucher cannot be numbered again.`;

/** Refuses the voucher when one of its tags is with an employee or in another document; the first in grid order is named. */
async function assertTagsInOpeningTx(
  tx: any,
  scope: VoucherScope,
  voucherNo: string,
  rows: SavedTagRow[],
): Promise<void> {
  const others: Array<{ tag: string; id: unknown; book: string; no: string }> =
    await tx.$queryRawUnsafe(
      DOCUMENT_TABLES.map(
        (table) => `SELECT btrim("TAG_NO"::text) tag,coalesce("VCH_SRNO",0)::numeric id,
            btrim("CO_BOOK"::text) book,btrim("VCH_NO"::text) no FROM "${table}"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"::text=ANY($7::text[])
            AND NOT ("CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6)`,
      ).join(' UNION '),
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coYear,
      scope.coBook,
      voucherNo,
      rows.map((row) => text(row.TAG_NO)),
    );
  for (const row of rows) {
    const tagNo = text(row.TAG_NO);
    if (text(row.EMP_ISU) === 'Y')
      throw new StockVoucherValidationError(leftOpening(tagNo, 'given to an employee'));
    const other = others.find((found) => found.tag === tagNo && n(found.id) === n(row.VCH_SRNO));
    if (other)
      throw new StockVoucherValidationError(
        leftOpening(tagNo, `book ${other.book}, voucher ${other.no}`),
      );
  }
}

/** The photograph follows its tag: the picture (ENTITY_IMAGE) and the desktop's index row (TAG_IMAGE_DATA). */
async function moveTagImageTx(
  tx: any,
  scope: VoucherScope,
  from: string,
  to: string,
  instance: number,
): Promise<void> {
  const place = [scope.tenantId, scope.coCode, scope.lcCode];
  const pictures: unknown[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "ENTITY_IMAGE" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "ENTITY_TYPE"='TAG' AND "ENTITY_KEY"=$4 AND "INSTANCE"=$5`,
    ...place,
    from,
    instance,
  );
  if (pictures.length) {
    const keys = [from, to].map((entityKey) => ({
      tenantId: scope.tenantId,
      coCode: scope.coCode,
      lcCode: scope.lcCode,
      entityType: 'TAG',
      entityKey,
      instance,
    }));
    for (const key of keys) await lockImageRevisionTx(tx, key);
    await tx.$executeRawUnsafe(
      `UPDATE "ENTITY_IMAGE" SET "ENTITY_KEY"=$6 WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND "ENTITY_TYPE"='TAG' AND "ENTITY_KEY"=$4 AND "INSTANCE"=$5`,
      ...place,
      from,
      instance,
      to,
    );
    for (const key of keys) await advanceImageRevisionTx(tx, key);
  }
  await tx.$executeRawUnsafe(
    `UPDATE "TAG_IMAGE_DATA" SET "TAG_NO"=$6 WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "TAG_NO"=$4 AND "VCH_SRNO"=$5`,
    ...place,
    from,
    instance,
    to,
  );
}

export async function renumberTagOpening(
  prisma: any,
  input: { scope: VoucherScope; vchNo: number | string; expectedVersion: string },
): Promise<{ vchNo: string; version: string; tags: Array<{ oldTagNo: string; tagNo: string }> }> {
  const scope = input.scope;
  completeScope(scope);
  const voucherNo = formatVoucherNo(input.vchNo);
  return withTxBudget(prisma, scope.tenantId, 'voucher', async (tx: any) => {
    await resolveBookTx(tx, scope, 'tag-opening');
    const header = await headerTx(tx, scope, voucherNo, 'tag-opening');
    await assertTagOpeningVersionTx(tx, scope, voucherNo, input.expectedVersion);
    const date = businessDate(header.VCH_DATE as Date);
    await assertDatesOpenTx(tx, scope, date, header.VCH_DATE, false);
    const { opening } = requireYearDates(await loadSaveGuardFactsTx(tx, scope), scope.coYear);
    if (date.iso >= opening) throw new StockVoucherValidationError(RENUMBER_NOT_OPENING);
    const key = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear, scope.coBook, voucherNo];
    const rows = await savedTagRowsTx(tx, key);
    if (!rows.length) throw new StockVoucherValidationError('This voucher has no tags.');
    if (rows.some((row) => text(row.SF_NO)))
      throw new StockVoucherValidationError(RENUMBER_ALREADY);
    // The lock a sale takes on its tag (issueTagTx): it finishes first and is seen below, or waits and finds no such tag.
    for (const tagNo of rows.map((row) => text(row.TAG_NO)).sort())
      await tx.$executeRawUnsafe(
        'SELECT pg_advisory_xact_lock(hashtext($1))',
        `tag-issue|${scope.coCode}|${scope.lcCode}|${tagNo}`,
      );
    await assertTagsInOpeningTx(tx, scope, voucherNo, rows);

    const items = await tagItemsTx(
      tx,
      scope,
      rows.map((row) => text(row.IT_CODE)),
    );
    const taken: TakenSerials = new Map();
    const tags: Array<{ oldTagNo: string; tagNo: string }> = [];
    for (const row of rows) {
      const master = items.get(text(row.IT_CODE));
      const series = {
        prCode: text(row.PR_CODE) || (master?.prCode ?? ''),
        tagType: text(row.TAG_TYPE) || (master?.tagType ?? ''),
        itType: '',
        rateType: '',
      };
      const oldTagNo = text(row.TAG_NO);
      const id = n(row.VCH_SRNO);
      const { tagNo, tagSrno } = await nextOpeningTagNoTx(tx, scope, series, taken);
      for (const table of OWN_TABLES)
        await tx.$executeRawUnsafe(
          `UPDATE "${table}" SET "TAG_NO"=$9 WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
              AND "CO_BOOK"=$5 AND "VCH_NO"=$6 AND "TAG_NO"=$7 AND coalesce("VCH_SRNO",0)=$8::numeric`,
          ...key,
          oldTagNo,
          id,
          tagNo,
        );
      await tx.$executeRawUnsafe(
        `UPDATE "BAR_DETL" SET "SF_NO"=$9,"TAG_SRNO"=$10::numeric,"PR_CODE"=$11,"TAG_TYPE"=$12
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4
            AND "CO_BOOK"=$5 AND "VCH_NO"=$6 AND "TAG_NO"=$7 AND coalesce("VCH_SRNO",0)=$8::numeric`,
        ...key,
        tagNo,
        id,
        oldTagNo,
        tagSrno,
        series.prCode.slice(0, 2) || null,
        series.tagType.slice(0, 1) || null,
      );
      // :10941-10946: a row with an SF_NO stands in SRNO_MAST under its new serial.
      await deleteSrnoMastTagRowsTx(tx, scope, [{ vchSrno: id, tagNo: oldTagNo }]);
      await writeSrnoMastTagRowsTx(tx, scope, [
        { tagSrno: String(tagSrno), vchSrno: id, tagNo, itCode: text(row.IT_CODE) },
      ]);
      await moveTagImageTx(tx, scope, oldTagNo, tagNo, id);
      tags.push({ oldTagNo, tagNo });
    }
    return { vchNo: voucherNo, version: await tagOpeningVersionTx(tx, scope, voucherNo), tags };
  });
}
