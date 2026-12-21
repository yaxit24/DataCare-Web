/**
 * Tag numbers and VCH_SRNO of a purchase save. Kept out of `purchase.ts` (size ceiling).
 *
 * B06: TR_PURC_HM (the form of a TAG PURCHASE book, MDI_FORM.cs:8540-8541) numbers a tag when the item is entered in a
 * row whose tag cell is blank (TR_PURC_HM.cs:5733-5736 -> NewTagNo, :5824-5900). The web does it at save for the same
 * rows, with NewTagNo's default path:
 *   - the item's PR_CODE (grid col 82) and TAG_TYPE (col 81) come from ITEM_MAST (:5287-5288); no PR_CODE, no number
 *     (:5826-5829), and the line is saved untagged as the desktop's TAG_NO 'N' (:8221-8224);
 *   - the next serial is the highest BAR_DETL.TAG_SRNO of that PR_CODE + TAG_TYPE at the location, plus 1, when the
 *     company type is blank or 'P' (:5846-5849), else the highest SUBSTRING(SRNO_MAST.TAG_NO, 4) of items with that
 *     PR_CODE + TAG_TYPE (:5842-5845); none gives 1;
 *   - a row already numbered in this voucher with the same PR_CODE + TAG_TYPE pushes the serial past it (:5872-5888);
 *   - the serial is 4 digits with CO_SET.VB_IMPORT 'Y', else 5 (:5853-5869), and the tag is PR_CODE + TAG_TYPE, the
 *     location number when the location is not '00', and the serial (:5890-5897); TAG_SRNO takes the serial (:5889).
 * NewTagNo's other paths are recorded in desktop-adaptations.md: the KJ005NEKJ registration's NewYearTagGen
 * (:5830-5835) and the TAG_RPT gap-reuse RepitTagNo (:5836-5840, :5903+).
 *
 * Every tagged line then receives its VCH_SRNO identity. On an EDIT a tag already carrying a serial from this voucher
 * keeps it; the persisted map is consumed as it is read, so two lines naming one tag never share a serial.
 */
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

async function companyTypeTx(tx: any, scope: VoucherScope): Promise<string> {
  const rows: Array<{ t: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "CO_TYPE" AS t FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
    scope.tenantId,
    scope.coCode,
  );
  return text(rows[0]?.t).toUpperCase();
}

/** The highest stored serial of a PR_CODE + TAG_TYPE (TR_PURC_HM.cs:5842-5849). */
async function storedTagSerialTx(
  tx: any,
  scope: VoucherScope,
  companyType: string,
  prCode: string,
  tagType: string,
): Promise<number> {
  const rows: Array<{ s: unknown }> =
    companyType !== '' && companyType !== 'P'
      ? await tx.$queryRawUnsafe(
          `SELECT substring(btrim(a."TAG_NO"::text) from 4) AS s FROM "SRNO_MAST" a
             JOIN "ITEM_MAST" b ON b.tenant_id=a.tenant_id AND b."CO_CODE"=a."CO_CODE" AND b."IT_CODE"=a."IT_CODE"
            WHERE a.tenant_id=$1 AND a."CO_CODE"=$2 AND a."LC_CODE"=$3 AND b."PR_CODE"=$4
              AND length(btrim(a."TAG_NO"::text)) > 6 AND b."TAG_TYPE"=$5
            GROUP BY 1 ORDER BY 1 DESC LIMIT 1`,
          scope.tenantId,
          scope.coCode,
          scope.lcCode,
          prCode,
          tagType,
        )
      : await tx.$queryRawUnsafe(
          `SELECT max(coalesce("TAG_SRNO",0)) AS s FROM "BAR_DETL"
            WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "PR_CODE"=$4 AND "TAG_TYPE"=$5`,
          scope.tenantId,
          scope.coCode,
          scope.lcCode,
          prCode,
          tagType,
        );
  const n = Number(text(rows[0]?.s).replace(/[^0-9]/g, '') || 0);
  return Number.isFinite(n) ? n : 0;
}

export async function allocatePurchaseTagsTx(
  tx: any,
  scope: VoucherScope,
  computed: Array<{ in: TagLine }>,
  opts: { isTagBook: boolean; pad: number; vbImport: boolean; persisted?: Map<string, number> },
): Promise<Map<number, number>> {
  if (opts.isTagBook) await numberBlankTagsTx(tx, scope, computed, opts.vbImport);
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
): Promise<void> {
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
  const companyType = await companyTypeTx(tx, scope);
  const width = vbImport ? 4 : 5;
  const lc = text(scope.lcCode);
  const location = lc !== '00' ? String(Number(lc) || '') : '';
  const last = new Map<string, number>();
  for (const c of computed) {
    const item = byItem.get(text(c.in.itCode));
    const pr = text(c.in.prCode) || item?.pr || '';
    const tt = text(c.in.tagType) || item?.tt || '';
    if (text(c.in.tagNo) && num(c.in.tagSrno) > 0 && pr) {
      const key = `${pr}|${tt}`;
      last.set(key, Math.max(last.get(key) ?? 0, num(c.in.tagSrno)));
    }
  }
  for (const c of blanks) {
    const item = byItem.get(text(c.in.itCode));
    const pr = text(c.in.prCode) || item?.pr || '';
    const tt = text(c.in.tagType) || item?.tt || '';
    if (!pr) continue; // TR_PURC_HM.cs:5826-5829
    const key = `${pr}|${tt}`;
    if (!last.has(key)) last.set(key, await storedTagSerialTx(tx, scope, companyType, pr, tt));
    const serial = (last.get(key) ?? 0) + 1;
    last.set(key, serial);
    const padded = String(serial).padStart(width, '0');
    c.in = {
      ...c.in,
      tagNo: `${pr}${tt}${location}${padded}`,
      tagSrno: serial,
      prCode: pr,
      tagType: tt,
    };
  }
}

/**
 * U286: whether a tag of a purchase voucher is already issued (a MAIN_STOCK '-' row of another voucher), the test the
 * delete makes under lock (assertPurchaseTagsUnconsumedTx), read without locks for the reopened view. TR_PURC's delete
 * runs it before the Yes/No (NextDm TR_PURC.cs:13434-13442), so the screen refuses at once.
 *
 * `params` are the purchase key: tenant, company, location, year, book, voucher number.
 */
export async function purchaseTagUsedInSaleTx(tx: any, params: unknown[]): Promise<boolean> {
  const rows: unknown[] = await tx.$queryRawUnsafe(
    `SELECT 1 FROM "BAR_DETL" b
      WHERE b.tenant_id=$1 AND b."CO_CODE"=$2 AND b."LC_CODE"=$3 AND b."CO_YEAR"=$4
        AND b."CO_BOOK"=$5 AND b."VCH_NO"=$6
        AND NULLIF(btrim(coalesce(b."TAG_NO"::text,'')),'') IS NOT NULL AND b."TAG_NO"::text <> 'N'
        AND EXISTS (SELECT 1 FROM "MAIN_STOCK" m
          WHERE m.tenant_id=b.tenant_id AND m."CO_CODE"=b."CO_CODE" AND m."LC_CODE"=b."LC_CODE"
            AND m."TAG_NO"::text=b."TAG_NO"::text
            AND coalesce(m."VCH_SRNO",0)=coalesce(b."VCH_SRNO",0)
            AND coalesce(m."IT_CODE"::text,'')=coalesce(b."IT_CODE"::text,'')
            AND m."ITM_SIGN"::text='-'
            AND NOT (coalesce(m."CO_YEAR"::text,'')=$4 AND coalesce(m."CO_BOOK"::text,'')=$5
                     AND coalesce(m."VCH_NO"::text,'')=$6))
      LIMIT 1`,
    ...params,
  );
  return rows.length > 0;
}
