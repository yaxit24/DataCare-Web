/**
 * Tag numbers and VCH_SRNO of a purchase save. Kept out of `purchase.ts` (size ceiling).
 *
 * B06: TR_PURC_HM (the form of a TAG PURCHASE book, MDI_FORM.cs:8540-8541) numbers a tag when the item is entered in a
 * row whose tag cell is blank (TR_PURC_HM.cs:5733-5736 -> NewTagNo, :5824-5900). The web does it at save for the same
 * rows, with NewTagNo's default path:
 *   - the item's PR_CODE (grid col 82) and TAG_TYPE (col 81) come from ITEM_MAST (:5287-5288); no PR_CODE, no number
 *     (:5826-5829), and the line is saved untagged as the desktop's TAG_NO 'N' (:8221-8224);
 *   - the next serial is the highest BAR_DETL.TAG_SRNO of that PR_CODE + TAG_TYPE at the location, plus 1, when the
 *     company type is blank or 'P' (:5846-5849), else the highest serial in the SRNO_MAST numbers of items with that
 *     PR_CODE + TAG_TYPE (:5842-5845, lastTagSerialTx); none gives 1;
 *   - a row already numbered in this voucher with the same PR_CODE + TAG_TYPE pushes the serial past it (:5872-5888);
 *   - the serial is 4 digits with CO_SET.VB_IMPORT 'Y', else 5 (:5853-5869), and the tag is PR_CODE + TAG_TYPE, the
 *     location number when the location is not '00', and the serial (:5890-5897); TAG_SRNO takes the serial (:5889).
 * B364: the number the screen showed is given to the first voucher saved with it. A second voucher that was open at the
 * same time takes the next free one, as on Tag Opening, so two tags in stock never have one number.
 *
 * NewTagNo's other paths are recorded in desktop-adaptations.md: the KJ005NEKJ registration's NewYearTagGen
 * (:5830-5835) and the TAG_RPT gap-reuse RepitTagNo (:5836-5840, :5903+).
 *
 * Every tagged line then receives its VCH_SRNO identity. On an EDIT a tag already carrying a serial from this voucher
 * keeps it; the persisted map is consumed as it is read, so two lines naming one tag never share a serial.
 */
import { lastTagSerialTx, lockTagSerialTx, tagNoUsedTx } from '../stock/tagOpeningNumbers.js';
import { nextTagNoTx, type VoucherScope } from '../vouchers/numbering.js';

const text = (value: unknown): string => String(value ?? '').trim();
const num = (value: unknown): number => (value == null ? 0 : Number(value));

type TagLine = {
  tagNo?: string;
  itCode?: unknown;
  prCode?: string;
  tagType?: string;
  tagSrno?: number;
};

export async function allocatePurchaseTagsTx(
  tx: any,
  scope: VoucherScope,
  computed: Array<{ in: TagLine }>,
  opts: { isTagBook: boolean; pad: number; vbImport: boolean; persisted?: Map<string, number> },
): Promise<Map<number, number>> {
  if (opts.isTagBook)
    await numberBlankTagsTx(tx, scope, computed, opts.vbImport, opts.persisted ?? new Map());
  const persisted = new Map(opts.persisted ?? []);
  const serials = new Map<number, number>();
  for (const [index, c] of computed.entries()) {
    const tagNo = text(c.in.tagNo);
    if (!tagNo) continue;
    const reused = persisted.get(tagNo);
    if (reused != null && reused > 0) {
      persisted.delete(tagNo);
      serials.set(index, reused);
      continue;
    }
    const prefix = text(c.in.itCode).slice(0, 3);
    serials.set(index, (await nextTagNoTx(tx, scope, { prefix, pad: opts.pad })).srno);
  }
  return serials;
}

export async function numberBlankTagsTx(
  tx: any,
  scope: VoucherScope,
  computed: Array<{ in: TagLine }>,
  vbImport: boolean,
  /** At a save, the tag numbers the voucher already had; a preview gives none. */
  kept?: ReadonlyMap<string, number>,
): Promise<void> {
  if (kept)
    for (const c of computed) {
      const tagNo = text(c.in.tagNo);
      if (!tagNo || !num(c.in.tagSrno) || kept.has(tagNo)) continue;
      if (text(c.in.prCode))
        await lockTagSerialTx(tx, scope, {
          prCode: text(c.in.prCode),
          tagType: text(c.in.tagType),
        });
      if (await tagNoUsedTx(tx, scope, tagNo)) c.in = { ...c.in, tagNo: '', tagSrno: 0 };
    }
  const blanks = computed.filter((c) => !text(c.in.tagNo) && text(c.in.itCode));
  if (!blanks.length) return;
  const items: Array<{ ic: unknown; pr: unknown; tt: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "IT_CODE" ic,"PR_CODE" pr,"TAG_TYPE" tt FROM "ITEM_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"::text = ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    [...new Set(blanks.map((c) => text(c.in.itCode)))],
  );
  const byItem = new Map(items.map((r) => [text(r.ic), { pr: text(r.pr), tt: text(r.tt) }]));
  const width = vbImport ? 4 : 5;
  const lc = text(scope.lcCode);
  const location = lc !== '00' ? String(Number(lc) || '') : '';
  // The highest serial a row of this voucher already has, by product and tag type (:5872-5888).
  const above = new Map<string, number>();
  const last = new Map<string, number>();
  for (const c of computed) {
    const item = byItem.get(text(c.in.itCode));
    const pr = text(c.in.prCode) || item?.pr || '';
    const tt = text(c.in.tagType) || item?.tt || '';
    if (text(c.in.tagNo) && num(c.in.tagSrno) > 0 && pr) {
      const key = `${pr}|${tt}`;
      above.set(key, Math.max(above.get(key) ?? 0, num(c.in.tagSrno)));
    }
  }
  for (const c of blanks) {
    const item = byItem.get(text(c.in.itCode));
    const pr = text(c.in.prCode) || item?.pr || '';
    const tt = text(c.in.tagType) || item?.tt || '';
    if (!pr) continue; // TR_PURC_HM.cs:5826-5829
    const key = `${pr}|${tt}`;
    const head = `${pr}${tt}${location}`;
    const numberOf = (serial: number) => `${head}${String(serial).padStart(width, '0')}`;
    if (kept) await lockTagSerialTx(tx, scope, { prCode: pr, tagType: tt });
    if (!last.has(key))
      last.set(
        key,
        Math.max(
          await lastTagSerialTx(tx, scope, { prCode: pr, tagType: tt }, head),
          above.get(key) ?? 0,
        ),
      );
    let serial = (last.get(key) ?? 0) + 1;
    while (await tagNoUsedTx(tx, scope, numberOf(serial))) serial += 1;
    last.set(key, serial);
    c.in = {
      ...c.in,
      tagNo: numberOf(serial),
      tagSrno: serial,
      prCode: pr,
      tagType: tt,
    };
  }
}
