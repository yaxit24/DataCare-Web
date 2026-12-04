import type { VoucherScope } from '../vouchers/numbering.js';

/**
 * B124: the tag numbers Tag Opening / Only Tag Entry generates, as TR_TAG_OPBL does.
 *
 * - Choosing the item copies ITEM_MAST.PR_CODE, TAG_TYPE, RATE_TYPE and IT_TYPE into grid columns 66, 65, 63 and 64
 *   (TR_TAG_OPBL.cs:8153-8157); the save writes them to BAR_DETL with the serial of column 61 (:11066-11070).
 * - A blank tag number takes the next serial of that product and tag type: the highest BAR_DETL.TAG_SRNO of the
 *   company, location, PR_CODE and TAG_TYPE, plus 1, in five digits (:9696, :9750-9757), or a higher serial a row
 *   above in the same grid already took (:9760-9776); the first is 00001 (:9699-9708).
 * - The number is PR_CODE + TAG_TYPE + Val(LC_CODE) + serial, and without the location when LC_CODE is '00'
 *   (:9778-9785).
 * The registration and setting variants (MsNewTagNo, MsTagRpt, MsRendomTag, MsVbImport four-digit serials,
 * MsLastYearTagSires and the company-type SRNO_MAST read of :9690-9693) are not part of the Lite defaults; the web keeps
 * one SRNO_MAST counter per location (numbering.ts), so a company of another type reads BAR_DETL the same way
 * (desktop-adaptations.md).
 */

export interface TagItem {
  itType: string;
  prCode: string;
  tagType: string;
  rateType: string;
}

const text = (value: unknown): string => String(value ?? '').trim();
const n = (value: unknown): number => (value == null || value === '' ? 0 : Number(value) || 0);

/** ITEM_MAST's IT_TYPE, PR_CODE, TAG_TYPE and RATE_TYPE of the given codes (:8153-8157). */
export async function tagItemsTx(
  tx: any,
  scope: VoucherScope,
  itemCodes: string[],
): Promise<Map<string, TagItem>> {
  if (!itemCodes.length) return new Map();
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "IT_CODE","IT_TYPE","PR_CODE","TAG_TYPE","RATE_TYPE" FROM "ITEM_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"::text=ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    itemCodes,
  );
  return new Map(
    rows.map((row) => [
      text(row.IT_CODE),
      {
        itType: text(row.IT_TYPE),
        prCode: text(row.PR_CODE),
        tagType: text(row.TAG_TYPE),
        rateType: text(row.RATE_TYPE),
      },
    ]),
  );
}

/** The serials this save has already handed out, by product and tag type (the grid rows above, :9760-9776). */
export type TakenSerials = Map<string, number>;

/** The next tag number and serial for an item (:9696-9785). */
export async function nextOpeningTagNoTx(
  tx: any,
  scope: VoucherScope,
  item: TagItem,
  taken: TakenSerials,
  /**
   * The number before the serial when a form composes it otherwise. The Sales Return's NewTagNo takes the same serial
   * (BAR_DETL TAG_SRNO by PR_CODE and TAG_TYPE) but writes PR_CODE + IT_TYPE + serial, with no location
   * (TR_SALE_RTN.cs:4680, :4722).
   */
  prefix?: string,
): Promise<{ tagNo: string; tagSrno: number }> {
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
  const location = text(scope.lcCode) !== '00' ? String(Number(scope.lcCode) || '') : '';
  const head = prefix ?? `${item.prCode}${item.tagType}${location}`;
  const compose = (value: number) => `${head}${String(value).padStart(5, '0')}`.slice(0, 15);
  // A number another scheme (a purchase tag, an import) already used would make a second tag with the same
  // number; the next free serial is taken instead.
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
  return { tagNo: compose(serial), tagSrno: serial };
}

/**
 * The identity columns of each saved tag of a voucher. Reopening loads them into grid columns 61, 63, 65 and 66
 * (TR_TAG_OPBL.cs:10528-10534), so a row saved again keeps them; choosing another item replaces them from ITEM_MAST
 * (:8153-8157).
 */
export type PersistedTagIdentity = TagItem & { itCode: string; tagSrno: number };

export async function persistedTagIdentitiesTx(
  tx: any,
  params: unknown[],
): Promise<Map<string, PersistedTagIdentity>> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "TAG_NO","IT_CODE","IT_TYPE","TAG_SRNO","PR_CODE","TAG_TYPE","RATE_TYPE" FROM "BAR_DETL"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`,
    ...params,
  );
  return new Map(
    rows.map((row) => [
      text(row.TAG_NO),
      {
        itCode: text(row.IT_CODE),
        itType: text(row.IT_TYPE),
        tagSrno: n(row.TAG_SRNO),
        prCode: text(row.PR_CODE),
        tagType: text(row.TAG_TYPE),
        rateType: text(row.RATE_TYPE),
      },
    ]),
  );
}

/** The identity columns a tag row writes (:11066-11070). */
export function tagIdentityColumns(identity: TagItem & { tagSrno: number }) {
  return {
    TAG_SRNO: identity.tagSrno,
    RATE_TYPE: identity.rateType.slice(0, 1) || null,
    TAG_TYPE: identity.tagType.slice(0, 1) || null,
    PR_CODE: identity.prCode.slice(0, 2) || null,
  };
}

/**
 * The identity of every tag row of a save: a saved row keeps its number, tag id and identity columns unless its
 * item changed (:10528-10534, :8153-8157); a new row takes the web's tag id (VCH_SRNO, from the location counter,
 * numbering.ts) and, when its number is blank, the desktop's generated number and serial.
 */
export async function tagIdentitiesTx(
  tx: any,
  scope: VoucherScope,
  lines: Array<{ itCode: string; tagNo?: string }>,
  ctx: {
    persistedTagSrnos?: Map<string, number>;
    persistedTagIdentities?: Map<string, PersistedTagIdentity>;
  },
  nextTagId: () => Promise<{ srno: number }>,
): Promise<Array<{ tagNo: string; vchSrno: number } & TagItem & { tagSrno: number }>> {
  const items = await tagItemsTx(
    tx,
    scope,
    lines.map((line) => text(line.itCode)),
  );
  const taken: TakenSerials = new Map();
  const out: Array<{ tagNo: string; vchSrno: number } & TagItem & { tagSrno: number }> = [];
  for (const line of lines) {
    if (!text(line.itCode)) throw new Error('tag opening item is required');
    const item = items.get(text(line.itCode)) ?? {
      itType: '',
      prCode: '',
      tagType: '',
      rateType: '',
    };
    const tagNo = text(line.tagNo);
    const persistedSrno = ctx.persistedTagSrnos?.get(tagNo);
    const kept = ctx.persistedTagIdentities?.get(tagNo);
    const identity = kept && kept.itCode === text(line.itCode) ? kept : { ...item, tagSrno: 0 };
    if (persistedSrno != null && persistedSrno > 0 && tagNo) {
      out.push({ ...identity, tagNo, vchSrno: persistedSrno });
      continue;
    }
    const allocated = await nextTagId();
    const generated = tagNo ? null : await nextOpeningTagNoTx(tx, scope, item, taken);
    out.push({
      ...identity,
      tagNo: generated?.tagNo ?? tagNo,
      vchSrno: allocated.srno,
      tagSrno: generated?.tagSrno ?? identity.tagSrno,
    });
  }
  return out;
}
