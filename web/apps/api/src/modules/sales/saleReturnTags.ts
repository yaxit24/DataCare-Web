import { nextTagNoTx, type VoucherScope } from '../vouchers/numbering.js';
import { tagItemsTx, type TagItem } from '../stock/tagOpeningNumbers.js';

/**
 * B214: a returned item typed without a tag becomes a new tag, as TR_SALE_RTN does.
 *
 * - A row the operator adds is marked 'A' (CommPassAdd_Pr, TR_SALE_RTN.cs:3788); a row loaded from a sale or a saved
 *   voucher is 'E' (:10436). Leaving the item cell of an 'A' row whose TagNo is blank runs NewTagNo (:4596-4604).
 *   An imported loose line carries the sale's own TagNo 'N' (:16610), so it is never blank and never gets a tag.
 * - NewTagNo takes the highest BAR_DETL.TAG_SRNO of the company, location, PR_CODE and TAG_TYPE, plus 1, in five
 *   digits, or 00001 when there is none (:4679-4702); a higher serial a row above in the grid already took wins
 *   (:4703-4718). The number is PR_CODE + IT_TYPE + serial (:4722), with PR_CODE, IT_TYPE and TAG_TYPE copied from
 *   ITEM_MAST when the item is chosen (:4174-4177).
 * - The save gives the line a tag id (VCH_SRNO) when it has none (:14143-14154) and writes it to BAR_DETL, SL_DETL_RTN
 *   and MAIN_STOCK, with the serial as TAG_SRNO (:14162).
 *
 * Not ported, as for Tag Opening (desktop-adaptations.md): the MsTagRpt repeat numbering (RepitTagNo, :4728), the
 * four-digit MsVbImport serial and the company-type SRNO_MAST read (:4673-4675). The tag id comes from the web's
 * location counter (numbering.ts nextTagNoTx), not from the desktop's date-and-clock string (:14151).
 */
export interface GeneratedReturnTag {
  tagNo: string;
  tagSrno: number;
  vchSrno: number;
  item: TagItem;
}

/** A tag this voucher generated before, read from its BAR_DETL rows; an edit keeps it (:10420-10425). */
export interface PersistedReturnTag {
  itCode: string;
  vchSrno: number;
  tagSrno: number;
}

const text = (value: unknown): string => String(value ?? '').trim();
const n = (value: unknown): number => (value == null || value === '' ? 0 : Number(value) || 0);

/** The line takes a new tag: an item and a blank TagNo (never 'N', the loose marker an import carries). */
export const wantsNewReturnTag = (line: { itCode?: unknown; tagNo?: unknown }): boolean =>
  text(line.itCode) !== '' && text(line.tagNo) === '';

/** The tags a saved return generated, by tag number (BAR_DETL of the voucher, ENTRY_TYPE 'P'). */
export async function persistedReturnTagsTx(
  tx: any,
  params: unknown[],
): Promise<Map<string, PersistedReturnTag>> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "TAG_NO","IT_CODE","VCH_SRNO","TAG_SRNO" FROM "BAR_DETL"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`,
    ...params,
  );
  return new Map(
    rows
      .filter((row) => text(row.TAG_NO) && text(row.TAG_NO).toUpperCase() !== 'N')
      .map((row) => [
        text(row.TAG_NO),
        { itCode: text(row.IT_CODE), vchSrno: n(row.VCH_SRNO), tagSrno: n(row.TAG_SRNO) },
      ]),
  );
}

/** New tags for the lines that want one, in grid order (:4666-4725). */
export async function generateReturnTagsTx(
  tx: any,
  scope: VoucherScope,
  lines: Array<{ itCode?: unknown; tagNo?: unknown }>,
): Promise<Map<number, GeneratedReturnTag>> {
  const wanted = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => wantsNewReturnTag(line));
  const out = new Map<number, GeneratedReturnTag>();
  if (!wanted.length) return out;
  const items = await tagItemsTx(
    tx,
    scope,
    wanted.map(({ line }) => text(line.itCode)),
  );
  const taken = new Map<string, number>();
  for (const { line, index } of wanted) {
    const item = items.get(text(line.itCode)) ?? {
      itType: '',
      prCode: '',
      tagType: '',
      rateType: '',
    };
    const key = `${item.prCode}|${item.tagType}`;
    await tx.$executeRawUnsafe(
      'SELECT pg_advisory_xact_lock(hashtext($1))',
      `tag-serial|${scope.tenantId}|${scope.coCode}|${scope.lcCode}|${key}`,
    );
    const rows: Array<{ max: unknown }> = await tx.$queryRawUnsafe(
      `SELECT max(coalesce("TAG_SRNO",0))::float AS max FROM "BAR_DETL"
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
          AND coalesce("PR_CODE",'')=$4 AND coalesce("TAG_TYPE",'')=$5`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      item.prCode,
      item.tagType,
    );
    let serial = Math.max(n(rows[0]?.max), taken.get(key) ?? 0) + 1;
    const compose = (value: number) =>
      `${item.prCode}${item.itType}${String(value).padStart(5, '0')}`.slice(0, 15);
    // A number another scheme already used (a purchase tag, an import) would make a second tag of that number.
    for (;;) {
      const used: unknown[] = await tx.$queryRawUnsafe(
        `SELECT 1 FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"=$4 LIMIT 1`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
        compose(serial),
      );
      if (!used.length) break;
      serial += 1;
    }
    taken.set(key, serial);
    const { srno } = await nextTagNoTx(tx, scope);
    out.set(index, { tagNo: compose(serial), tagSrno: serial, vchSrno: srno, item });
  }
  return out;
}
