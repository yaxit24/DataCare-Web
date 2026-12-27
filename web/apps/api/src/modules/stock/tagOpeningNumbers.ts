import type { VoucherScope } from '../vouchers/numbering.js';
import { DESKTOP_MESSAGES } from '../shared/desktopMessages.js';
import { tagRowSoldMessage } from './tagOpeningLinks.js';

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
 * - B364: a company whose CO_TYPE is neither blank nor P reads the last serial from its SRNO_MAST rows instead
 *   (TR_TAG_OPBL.cs:9548-9551). A tag taken off a voucher keeps that row, so its number is not given again there.
 * The registration and setting variants (MsNewTagNo, MsTagRpt, MsRendomTag, MsVbImport four-digit serials and
 * MsLastYearTagSires) are not part of the Lite defaults (desktop-adaptations.md).
 */

/** TOP-024: the item of a saved tag moves only within its group (NextDm TR_TAG_OPBL.cs:8019, :8048). */
export const TAG_ITEM_GROUP_CHANGE =
  'You Cant Change ItCode In Edit Mode Please Tag Transfer And Generate New Tag...';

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

/** What a generated number starts with: product, tag type and location, no location for '00' (:9778-9785). */
export const tagNoHead = (scope: VoucherScope, item: Pick<TagItem, 'prCode' | 'tagType'>): string =>
  `${item.prCode}${item.tagType}${text(scope.lcCode) !== '00' ? String(Number(scope.lcCode) || '') : ''}`;

/** Whether a tag of the location already has the number. */
export async function tagNoUsedTx(tx: any, scope: VoucherScope, tagNo: string): Promise<boolean> {
  const used: unknown[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "BAR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"=$4 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    tagNo,
  );
  return used.length > 0;
}

/** The serials this save has already handed out, by product and tag type (the grid rows above, :9760-9776). */
export type TakenSerials = Map<string, number>;

const composeTagNo = (head: string, serial: number): string =>
  `${head}${String(serial).padStart(5, '0')}`.slice(0, 15);

/** One save at a time hands out the serials of a product and tag type. */
export async function lockTagSerialTx(
  tx: any,
  scope: VoucherScope,
  item: Pick<TagItem, 'prCode' | 'tagType'>,
): Promise<void> {
  await tx.$executeRawUnsafe(
    'SELECT pg_advisory_xact_lock(hashtext($1))',
    `tag-serial|${scope.tenantId}|${scope.coCode}|${scope.lcCode}|${item.prCode}|${item.tagType}`,
  );
}

/**
 * The highest serial given to a product and tag type (NewTagNo, TR_TAG_OPBL.cs:9543-9559, TR_PURC.cs:10845-10858): of
 * BAR_DETL.TAG_SRNO in a company of blank type or P, else of the numbers in SRNO_MAST. The desktop cuts those numbers
 * after the third character, which leaves the location number in the serial and makes every next number a digit longer;
 * here the serial is what follows the location number.
 */
export async function lastTagSerialTx(
  tx: any,
  scope: VoucherScope,
  item: Pick<TagItem, 'prCode' | 'tagType'>,
  head: string,
  /** The company types that read BAR_DETL; the Sales Return's NewTagNo names only the blank one (TR_SALE_RTN.cs:4600). */
  fromTags: readonly string[] = ['', 'P'],
): Promise<number> {
  const company: Array<{ type: unknown }> = await tx.$queryRawUnsafe(
    `SELECT upper(btrim(coalesce("CO_TYPE"::text,''))) AS type FROM "CO_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  const fromRegister = !fromTags.includes(text(company[0]?.type));
  const rows: Array<{ max: unknown }> = fromRegister
    ? await tx.$queryRawUnsafe(
        `SELECT max(substr(btrim(a."TAG_NO"::text), length($6::text) + 1)::bigint)::float AS max
           FROM "SRNO_MAST" a
           JOIN "ITEM_MAST" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
          WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3
            AND coalesce(b."PR_CODE",'')=$4 AND coalesce(b."TAG_TYPE",'')=$5
            AND length(btrim(a."TAG_NO"::text)) > 6 AND left(btrim(a."TAG_NO"::text), length($6::text))=$6::text
            AND substr(btrim(a."TAG_NO"::text), length($6::text) + 1) ~ '^[0-9]+$'`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
        item.prCode,
        item.tagType,
        head,
      )
    : await tx.$queryRawUnsafe(
        `SELECT max(coalesce("TAG_SRNO",0))::float AS max FROM "BAR_DETL"
          WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
            AND coalesce("PR_CODE",'')=$4 AND coalesce("TAG_TYPE",'')=$5`,
        scope.tenantId,
        scope.coCode,
        scope.lcCode,
        item.prCode,
        item.tagType,
      );
  return n(rows[0]?.max);
}

/**
 * The next serial of a product and tag type after the highest given one and `above`, the highest a grid row already has
 * (:9696, :9750-9776). A number another scheme (a purchase tag, an import) already used would make a second tag with the
 * same number; the next free serial is taken instead.
 */
export async function nextFreeSerialTx(
  tx: any,
  scope: VoucherScope,
  item: Pick<TagItem, 'prCode' | 'tagType'>,
  above = 0,
  head: string = tagNoHead(scope, item),
  fromTags?: readonly string[],
): Promise<number> {
  let serial = Math.max(await lastTagSerialTx(tx, scope, item, head, fromTags), above) + 1;
  while (await tagNoUsedTx(tx, scope, composeTagNo(head, serial))) serial += 1;
  return serial;
}

/** The next tag number and serial for an item (:9696-9785). */
export async function nextOpeningTagNoTx(
  tx: any,
  scope: VoucherScope,
  item: TagItem,
  taken: TakenSerials,
  /**
   * The number before the serial when a form composes it otherwise. The Sales Return's NewTagNo takes the same serial
   * (by PR_CODE and TAG_TYPE) but writes PR_CODE + IT_TYPE + serial, with no location (TR_SALE_RTN.cs:4592-4648).
   */
  prefix?: string,
): Promise<{ tagNo: string; tagSrno: number }> {
  const key = `${item.prCode}|${item.tagType}`;
  await lockTagSerialTx(tx, scope, item);
  const head = prefix ?? tagNoHead(scope, item);
  const serial = await nextFreeSerialTx(
    tx,
    scope,
    item,
    taken.get(key) ?? 0,
    head,
    prefix === undefined ? undefined : [''],
  );
  taken.set(key, serial);
  return { tagNo: composeTagNo(head, serial), tagSrno: serial };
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

/** The number, tag id and identity columns of one tag row, and the row it had when it was saved before. */
export type TagRowIdentity = { tagNo: string; vchSrno: number } & TagItem & {
    tagSrno: number;
    saved?: Record<string, unknown>;
  };

/** The five digits a generated number ends in, when `tagNo` is one of `head`; 0 otherwise. */
const serialAfter = (tagNo: string, head: string): number =>
  tagNo.startsWith(head) && /^\d{5,}$/.test(tagNo.slice(head.length))
    ? Number(tagNo.slice(head.length))
    : 0;

/**
 * The identity of every tag row of a save.
 *
 * - A saved row (by its number, or by its tag id once the number was cleared) keeps its number, tag id and identity
 *   columns (:10528-10534).
 * - Its item may change only within the same first two characters (TOP-024, NextDm :8015-8041, :8046-8053). When the new
 *   item has another PR_CODE or TAG_TYPE the number and serial are cleared and made again under the same tag id
 *   (:8080-8086); otherwise both stay.
 * - A new row takes the web's tag id (VCH_SRNO, from the location counter, numbering.ts). Its number is the generated
 *   one: blank, or the number the screen showed when the item was entered (TOP-026, `tagNoProposed`), which gives way to
 *   the next free one when another voucher took it meanwhile. A typed number another tag of the location has is refused
 *   (TOP-029): the desktop's cell takes no typing, so it can never save one.
 */
export async function tagIdentitiesTx(
  tx: any,
  scope: VoucherScope,
  lines: Array<{ itCode: string; tagNo?: string; vchSrno?: number; tagNoProposed?: boolean }>,
  savedRows: Array<Record<string, unknown>>,
  nextTagId: () => Promise<{ srno: number }>,
  fail: (message: string) => Error,
): Promise<TagRowIdentity[]> {
  const items = await tagItemsTx(
    tx,
    scope,
    lines.map((line) => text(line.itCode)),
  );
  const byNo = new Map(savedRows.map((row) => [text(row.TAG_NO), row]));
  const byId = new Map(savedRows.map((row) => [n(row.VCH_SRNO), row]));
  const rows = lines.map((line) => {
    if (!text(line.itCode)) throw fail('tag opening item is required');
    const item = items.get(text(line.itCode)) ?? {
      itType: '',
      prCode: '',
      tagType: '',
      rateType: '',
    };
    const tagNo = text(line.tagNo);
    const saved = tagNo ? byNo.get(tagNo) : n(line.vchSrno) ? byId.get(n(line.vchSrno)) : undefined;
    return { line, item, tagNo, saved, head: tagNoHead(scope, item) };
  });
  const taken: TakenSerials = new Map();
  for (const { line, item, tagNo, saved, head } of rows)
    if (!saved && line.tagNoProposed) {
      const key = `${item.prCode}|${item.tagType}`;
      taken.set(key, Math.max(taken.get(key) ?? 0, serialAfter(tagNo, head)));
    }
  const out: TagRowIdentity[] = [];
  for (const { line, item, tagNo, saved, head } of rows) {
    if (saved) {
      const itCode = text(saved.IT_CODE);
      if (itCode.slice(0, 2) !== text(line.itCode).slice(0, 2)) throw fail(TAG_ITEM_GROUP_CHANGE);
      const same = itCode === text(line.itCode);
      const identity = same
        ? {
            itType: text(saved.IT_TYPE),
            prCode: text(saved.PR_CODE),
            tagType: text(saved.TAG_TYPE),
            rateType: text(saved.RATE_TYPE),
          }
        : item;
      const renumber =
        !tagNo ||
        (!same && (item.prCode !== text(saved.PR_CODE) || item.tagType !== text(saved.TAG_TYPE)));
      const vchSrno = n(saved.VCH_SRNO) || (await nextTagId()).srno;
      if (!renumber) {
        out.push({ ...identity, tagNo, vchSrno, tagSrno: n(saved.TAG_SRNO), saved });
        continue;
      }
      await assertTagNotIssuedTx(tx, scope, saved, fail);
      out.push({
        ...identity,
        ...(await nextOpeningTagNoTx(tx, scope, item, taken)),
        vchSrno,
        saved,
      });
      continue;
    }
    const { srno: vchSrno } = await nextTagId();
    const used = tagNo && (await tagNoUsedTx(tx, scope, tagNo));
    if (used && !line.tagNoProposed) throw fail(DESKTOP_MESSAGES.TAG_DUPLICATE);
    out.push(
      tagNo && !used
        ? { ...item, tagNo, vchSrno, tagSrno: line.tagNoProposed ? serialAfter(tagNo, head) : 0 }
        : { ...item, ...(await nextOpeningTagNoTx(tx, scope, item, taken)), vchSrno },
    );
  }
  return out;
}

/** A tag another voucher issued keeps its number: the issue row names it (the check of Ctrl+D, :7675-7682). */
async function assertTagNotIssuedTx(
  tx: any,
  scope: VoucherScope,
  saved: Record<string, unknown>,
  fail: (message: string) => Error,
): Promise<void> {
  const rows: Array<Record<string, unknown>> = await tx.$queryRawUnsafe(
    `SELECT "CO_BOOK","VCH_NO" FROM "MAIN_STOCK" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "TAG_NO"=$4 AND coalesce("VCH_SRNO",0)=$5::numeric AND "ITM_SIGN"='-' ORDER BY row_id LIMIT 1`,
    scope.tenantId,
    scope.coCode,
    scope.lcCode,
    text(saved.TAG_NO),
    n(saved.VCH_SRNO),
  );
  if (rows.length) throw fail(tagRowSoldMessage(text(rows[0]!.CO_BOOK), text(rows[0]!.VCH_NO)));
}
