import { formatDesktopDate } from '@datacare/core';
import { withTxBudget } from '../shared/txBudget.js';
import { num } from '../documents/docChrome.js';
import { crystalPage, fieldsOf } from '../reports/crystalPage.js';
import { LIST_FORMS } from '../reports/listForms.js';
import { formatVoucherNo, type VoucherScope } from '../vouchers/numbering.js';

/**
 * AprBill (TR_APR_ISU.cs:6712-6772; report-specs/AprBill.spec.json).
 *
 * The extracted A4 portrait layout binds APR_DATA → APR_DETL → APR_IDTL, with the configured book
 * name as title, company/location address, Vch Date/No, party block, SNO / Item Name / Pcs. / Gr Wt.
 * / Net Wt / Rate / Item Amt / Oth Amt / Net Amount, totals, Vch Desc and signatures.
 */
export class ApprovalBillNotFoundError extends Error {
  readonly statusCode = 404;
  readonly code = 'approval-not-found';
  constructor(voucherNo: string) {
    super(`approval voucher not found: ${voucherNo}`);
    this.name = 'ApprovalBillNotFoundError';
  }
}

/** The height of the paper of AprBill.rpt, in twips. */
const PAPER = 8199;

type Row = Record<string, any>;
const text = (value: unknown): string => String(value ?? '').trim();
/** Two address lines as the formulas of the file join them: ' , ' stands between them also where one is empty (U408). */
const joined = (first: unknown, second: unknown) => `${text(first)} , ${text(second)}`;

export async function approvalBillHtml(
  prisma: any,
  scope: VoucherScope & { coYear?: string; coBook?: string },
  rawVoucherNo: number | string,
  copy?: string,
): Promise<string> {
  const voucherNo = formatVoucherNo(rawVoucherNo);
  return withTxBudget(prisma, scope.tenantId, 'read', async (tx: any) => {
    const key = [scope.tenantId, scope.coCode, scope.lcCode, scope.coYear, scope.coBook, voucherNo];
    const where = `tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6`;
    const [head]: Row[] = await tx.$queryRawUnsafe(
      `SELECT "VCH_DATE","VCH_NO","AC_CODE","VCH_DESC" FROM "APR_DATA" WHERE ${where}
        ORDER BY row_id LIMIT 1`,
      ...key,
    );
    if (!head) throw new ApprovalBillNotFoundError(voucherNo);
    const [book]: Row[] = await tx.$queryRawUnsafe(
      `SELECT coalesce("BOOK_NAME",'') name FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2
        AND "LC_CODE"=$3 AND "CO_BOOK"=$4 ORDER BY row_id LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      scope.coBook,
    );
    const [company]: Row[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "CO_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 LIMIT 1`,
      scope.tenantId,
      scope.coCode,
    );
    const [location]: Row[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "LOCT_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        ORDER BY row_id LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
    );
    const [party]: Row[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "AC_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "AC_CODE"=$3
        ORDER BY CASE WHEN "LC_CODE"=$4 THEN 0 ELSE 1 END,row_id LIMIT 1`,
      scope.tenantId,
      scope.coCode,
      text(head.AC_CODE),
      scope.lcCode,
    );
    const lines: Row[] = await tx.$queryRawUnsafe(
      `SELECT d."SR_NO",coalesce(d."TAG_NO",'') tag,coalesce(i."IT_NAME",'') name,
              coalesce(d."ITM_PCS",0)::float pcs,coalesce(d."ITM_GWT",0)::float gwt,
              coalesce(d."ITM_NWT",0)::float nwt,coalesce(d."ITM_RATE",0)::float rate,
              coalesce(d."ITM_AMT",0)::float amount,coalesce(d."OTH_AMT",0)::float other,
              coalesce(d."NET_AMT",0)::float net
         FROM "APR_DETL" d LEFT JOIN "ITEM_MAST" i ON i.tenant_id=d.tenant_id
          AND i."CO_CODE"=d."CO_CODE" AND i."IT_CODE"=d."IT_CODE"
        WHERE d.tenant_id=$1 AND d."CO_CODE"=$2 AND d."LC_CODE"=$3 AND d."CO_YEAR"=$4
          AND d."CO_BOOK"=$5 AND d."VCH_NO"=$6 ORDER BY d."SR_NO",d.row_id`,
      ...key,
    );
    const useLocation = text(company?.REP_ADD_TYPE).toUpperCase() === 'L' && location;
    const address = useLocation
      ? {
          name: text(location.LC_NAME),
          line1: text(location.LC_ADD1),
          line2: joined(location.LC_ADD2, location.LC_ADD3),
          city: `${text(location.LC_CITY)} Mo : ${text(location.LC_MOBILE)} Ph : ${text(location.LC_PHONE)}`,
        }
      : {
          name: text(company?.CO_NAME),
          line1: text(company?.CO_ADD1),
          line2: joined(company?.CO_ADD2, company?.CO_ADD3),
          city: `${text(company?.CO_CITY)} Mo : ${text(company?.CO_MOBILE)} Ph : ${text(company?.CO_PHONE)}`,
        };
    const sums = ['pcs', 'gwt', 'nwt', 'amount', 'other', 'net'].map((k) =>
      lines.reduce((t, line) => t + num(line[k]), 0),
    );
    const title = text(book?.name) || 'Approval';
    const page = crystalPage(LIST_FORMS.AprBill!, undefined, true);
    const band = (kind: string, values: Record<string, unknown> = {}, options = {}) =>
      page.line(kind, fieldsOf(values), { kind, ...options });
    const heading = {
      '@title': title,
      '@company': address.name,
      '@address': address.line1,
      address2: address.line2,
      city: address.city,
      copy: copy || 'ORIGINAL',
      date: formatDesktopDate(head.VCH_DATE),
      vchNo: text(head.VCH_NO),
      name: text(party?.AC_NAME),
      add1: party ? joined(party.AC_ADD1, party.AC_ADD2) : '',
      add2: party ? joined(party.AC_ADD3, party.AC_CITY) : '',
      mobile: `Mo : ${text(party?.AC_MOBILE)}`,
    };
    // The paper of AprBill.rpt has room for a fixed number of lines (PageContentHeight 8199); the frame goes down to the
    // total, whatever the number of lines. The stones of a line print nothing: Section5 (APR_IDTL) is suppressed (U399b).
    const taken = ['head', 'total', 'desc', 'sign'].reduce((t, name) => t + page.heightOf(name), 0);
    const room = Math.floor((PAPER - taken) / page.heightOf('line'));
    const body: string[] = [];
    for (let at = 0; at === 0 || at < lines.length; at += room) {
      const part = lines.slice(at, at + room);
      const rest = PAPER - taken - part.length * page.heightOf('line');
      const last = at + room >= lines.length;
      body.push(
        band('head', { ...heading, '@page': String(at / room + 1) }, { newPage: true }),
        ...part.map((line) => {
          const tag = text(line.tag);
          return band('line', {
            srNo: num(line.SR_NO),
            name: tag ? `${tag} - ${text(line.name)}` : text(line.name),
            pcs: num(line.pcs),
            gross: num(line.gwt),
            net: num(line.nwt),
            rate: num(line.rate),
            amount: num(line.amount),
            other: num(line.other),
            total: num(line.net),
          });
        }),
        page.line('line', () => undefined, {
          kind: 'fill',
          height: last ? rest : rest + page.heightOf('total'),
        }),
        last
          ? band('total', {
              pcs: sums[0],
              gross: sums[1],
              net: sums[2],
              amount: sums[3],
              other: sums[4],
              total: sums[5],
            })
          : '',
        band('desc', { desc: text(head.VCH_DESC) }),
        band('sign', { for: `For : ${text(company?.CO_NAME)}` }),
      );
    }
    return page.html({ title, body: body.join(''), template: 'AprBill' });
  });
}
