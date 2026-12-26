import { round } from '@datacare/core';
import { SessionCommandError } from '../auth/sessionContextCommand.js';
import { num, text } from '../finance/lifecycle.js';
import type { ApprovalRow, CompleteApprovalScope, TourIssueLine } from './approvalTypes.js';

/**
 * Less of an issue line comes back than went out (owner decision, 26 Dec 2026).
 *
 * The desktop closes the issue line in full whatever weight came back (`UPDATE APR_DETL SET ISU_REC = 'Y'`,
 * TR_APR_ISU.cs:6412-6417) and says nothing, so the rest is offered for no return and stands in no pending report. The web
 * closes it the same way, but first asks: the save is refused (409 `approval-part-return`, the facts in `details`) until the
 * request's `partReturnAck` names exactly what the server works out at save time.
 */
export const APPROVAL_PART_RETURN = 'approval-part-return';

/** What the client sends back after the operator answered Yes, one per short row. */
export interface PartReturnAck {
  /** `<year>/<book>/<no>/<sr>` of the issue line. */
  issueKey: string;
  restPcs: number;
  restGross: number;
  restNet: number;
}

/** One return row that brings back less than its issue line holds. */
export interface PartReturnFacts extends PartReturnAck {
  /** The row's position in the request, from 1. */
  line: number;
  isuNo: string;
  itCode: string;
  itName: string;
  tagNo: string;
  issuedGross: number;
  returnedGross: number;
}

const short = (issued: unknown, returned: unknown) =>
  Math.max(0, round(num(issued) - num(returned), 3));

/** The row's facts when pieces or weight stay out; else null. */
export function partReturnFacts(
  issue: ApprovalRow,
  returned: TourIssueLine,
  source: { year: string; book: string; no: string },
  line: number,
): PartReturnFacts | null {
  const restPcs = short(issue.ITM_PCS, returned.pcs);
  const restGross = short(issue.ITM_GWT, returned.grossWt);
  const restNet = short(issue.ITM_NWT, returned.netWt);
  if (!restPcs && !restGross && !restNet) return null;
  return {
    issueKey: [source.year, source.book, source.no, num(issue.OLD_SRNO ?? issue.SR_NO)].join('/'),
    line,
    isuNo: source.no,
    itCode: text(issue.IT_CODE),
    itName: '',
    tagNo: text(issue.TAG_NO).toUpperCase() === 'N' ? '' : text(issue.TAG_NO),
    issuedGross: round(num(issue.ITM_GWT), 3),
    returnedGross: round(num(returned.grossWt), 3),
    restPcs,
    restGross,
    restNet,
  };
}

/** The request's `partReturnAck`; anything but a list of rows naming an issue line is ignored. */
export function parsePartReturnAck(value: unknown): PartReturnAck[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const acks = value
    .filter((a): a is Record<string, unknown> => !!a && typeof a === 'object')
    .map((a) => ({
      issueKey: text(a.issueKey),
      restPcs: num(a.restPcs),
      restGross: num(a.restGross),
      restNet: num(a.restNet),
    }))
    .filter((a) => a.issueKey !== '');
  return acks.length ? acks : undefined;
}

/** What stays out, in the words of the question: the weight, then the pieces when some stay. */
function restText(f: PartReturnFacts): string {
  const parts: string[] = [];
  if (f.restGross) parts.push(`${f.restGross.toFixed(3)} g`);
  else if (f.restNet) parts.push(`${f.restNet.toFixed(3)} g net`);
  if (f.restPcs) parts.push(`${f.restPcs} pcs`);
  return parts.join(', ');
}

export function partReturnQuestion(f: PartReturnFacts): string {
  const item = f.itName ? `${f.itName} (${f.itCode})` : f.itCode;
  return (
    `${item}${f.tagNo ? `, tag ${f.tagNo},` : ''} of Approval Isu ${f.isuNo}: ${f.issuedGross.toFixed(3)} g went out and ` +
    `${f.returnedGross.toFixed(3)} g comes back. The other ${restText(f)} will no longer be offered for a return or appear in any report.`
  );
}

const same = (a: PartReturnAck, b: PartReturnAck) =>
  (['restPcs', 'restGross', 'restNet'] as const).every((k) => round(a[k], 3) === round(b[k], 3));

/**
 * Refuse unless every short row is acknowledged with the figures worked out now. `saved` holds the rows of the return being
 * edited: a rest they already left out was accepted when that return was saved, and is not asked again.
 */
export async function assertPartReturnsTx(
  tx: any,
  scope: CompleteApprovalScope,
  found: readonly PartReturnFacts[],
  acks: readonly PartReturnAck[] | undefined,
  saved: readonly PartReturnAck[] = [],
): Promise<void> {
  const open = found.filter((f) => !saved.some((s) => s.issueKey === f.issueKey && same(s, f)));
  const answered = (f: PartReturnFacts) => (acks ?? []).find((a) => a.issueKey === f.issueKey);
  if (
    open.every((f) => {
      const ack = answered(f);
      return !!ack && same(ack, f);
    })
  )
    return;
  const names: Array<{ code: unknown; name: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "IT_CODE" code,"IT_NAME" name FROM "ITEM_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"=ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    [...new Set(open.map((f) => f.itCode))],
  );
  const rows = open.map((f) => ({
    ...f,
    itName: text(names.find((n) => text(n.code) === f.itCode)?.name),
  }));
  const details = {
    reason: open.some((f) => answered(f)) ? ('stale' as const) : ('confirm' as const),
    rows: rows.map((f) => ({ ...f, question: partReturnQuestion(f) })),
  };
  throw Object.assign(
    new SessionCommandError(
      APPROVAL_PART_RETURN,
      409,
      ['This return needs confirmation.', ...details.rows.map((r) => r.question)].join(' '),
    ),
    { details },
  );
}
