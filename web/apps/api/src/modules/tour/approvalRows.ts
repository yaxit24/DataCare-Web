import { toIsoDate } from '@datacare/core';
import {
  configuredBookTx,
  num,
  text,
  voucherKey,
  type VoucherIdentity,
} from '../finance/lifecycle.js';
import { readStoneSubDetail } from '../shared/stoneSubDetail.js';
import { resolveLiveTagIdentityTx } from '../stock/stock.js';
import { formatVoucherNo } from '../vouchers/numbering.js';
import {
  assertPartReturnsTx,
  partReturnFacts,
  type PartReturnFacts,
} from './approvalPartReturn.js';
import {
  APPROVAL_MESSAGES,
  normalizeApprovalLines,
  approvalRound3,
  approvalText as t,
  approvalLineSaved,
  isApprovalTag,
  tourLineFine,
  tourLineNetAmount,
  TourValidationError,
  type ApprovalKind,
  type ApprovalRow as Row,
  type CompleteApprovalScope,
  type TourIssueLine,
  type TourReturnInput,
  type TourStoneInput,
} from './approvalTypes.js';
import { ownOfRow } from '../shopConfig/ownValues.js';
import { savedReturnRow, tagOfAnotherItemTx } from './approvalReturnLinks.js';

export type ApprovalBook = Awaited<ReturnType<typeof configuredBookTx>>;

/** The ITEM_MAST cells a found ItCode puts in the row (TR_APR_ISU.cs:5256-5260: IT_TYPE, PR_CODE, RATE_TYPE). */
type ApprovalItem = { itType: string; prCode: string; rateType: string };

async function approvalItemsTx(
  tx: any,
  scope: CompleteApprovalScope,
  lines: TourIssueLine[],
): Promise<Map<string, ApprovalItem>> {
  const codes = [...new Set(lines.map((line) => text(line.itCode)).filter(Boolean))];
  if (!codes.length) return new Map();
  const rows: Row[] = await tx.$queryRawUnsafe(
    `SELECT "IT_CODE","IT_TYPE","PR_CODE","RATE_TYPE" FROM "ITEM_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"=ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    codes,
  );
  return new Map(
    rows.map((row) => [
      text(row.IT_CODE),
      { itType: text(row.IT_TYPE), prCode: text(row.PR_CODE), rateType: text(row.RATE_TYPE) },
    ]),
  );
}

function itemOf(items: Map<string, ApprovalItem>, line: TourIssueLine): ApprovalItem {
  const item = items.get(text(line.itCode));
  if (!item) throw new TourValidationError(`approval item not found: ${text(line.itCode)}`);
  return item;
}

export async function resolveIssueTagsTx(
  tx: any,
  scope: CompleteApprovalScope,
  lines: TourIssueLine[],
): Promise<TourIssueLine[]> {
  const items = await approvalItemsTx(tx, scope, lines);
  const out: TourIssueLine[] = [];
  for (const line of lines) {
    const item = itemOf(items, line);
    const itemType = item.itType;
    // DISPLAY_DATA/Save carries consumed rows forward. They no longer have to be live stock and must
    // retain the original tag identity rather than being resolved as a new issue selection.
    const received = text((line as Row).isuRec).toUpperCase();
    if (received && received !== 'N') {
      out.push({ ...line, itType: itemType });
      continue;
    }
    if (!isApprovalTag(line.tagNo)) {
      // TR_APR_ISU.cs:6192-6201: an empty TagNo cell saves TAG_NO N with VCH_SRNO 0; a cell holding N (the loose piece
      // picked from the TagNo help, U225) is not empty, so it keeps the picked row's id from grid column 41.
      const picked = text(line.tagNo).toUpperCase() === 'N' && num(line.vchSrno) > 0;
      out.push({
        ...line,
        tagNo: 'N',
        vchSrno: picked ? num(line.vchSrno) : 0,
        itType: itemType,
        prCode: text(line.prCode) || item.prCode,
        rateType: text(line.rateType) || item.rateType,
      });
      continue;
    }
    const identity = await resolveLiveTagIdentityTx(tx, {
      CO_CODE: scope.coCode,
      LC_CODE: scope.lcCode,
      TAG_NO: text(line.tagNo),
      ...(line.vchSrno == null ? {} : { VCH_SRNO: num(line.vchSrno) }),
      IT_CODE: line.itCode,
    });
    if (identity.source !== 'BAR_DETL')
      throw new TourValidationError(`approval tag has no BAR_DETL source: ${line.tagNo}`);
    out.push({
      ...line,
      vchSrno: identity.VCH_SRNO,
      itCode: text(identity.IT_CODE) || line.itCode,
      itType: itemType,
    });
  }
  return out;
}

export async function resolveStoneItemsTx(
  tx: any,
  scope: CompleteApprovalScope,
  lines: TourIssueLine[],
): Promise<TourIssueLine[]> {
  const codes = [
    ...new Set(
      lines.flatMap((line) =>
        (line.stones ?? []).map((stone, stoneIndex) => {
          const code = text(stone.itCode).slice(0, 5);
          if (!code)
            throw new TourValidationError(
              `approval line ${num(line.oldSrNo)} stone item ${stoneIndex + 1} is required`,
            );
          return code;
        }),
      ),
    ),
  ];
  if (!codes.length) return lines;
  const rows: Array<{ IT_CODE: unknown; IT_TYPE: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "IT_CODE","IT_TYPE" FROM "ITEM_MAST"
      WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "IT_CODE"=ANY($3::text[])`,
    scope.tenantId,
    scope.coCode,
    codes,
  );
  const items = new Map(rows.map((row) => [text(row.IT_CODE), text(row.IT_TYPE)] as const));
  for (const code of codes)
    if (!items.has(code)) throw new TourValidationError(`approval stone item not found: ${code}`);
  return lines.map((line) => ({
    ...line,
    stones: (line.stones ?? []).map((stone) => {
      const itCode = text(stone.itCode).slice(0, 5);
      return { ...stone, itCode, itType: text(stone.itType) || items.get(itCode) };
    }),
  }));
}

/** The Approval Isu voucher a return line comes from (TR_APR_ISU grid columns 36-39). */
export interface ApprovalIssueSource {
  year: string;
  book: string;
  no: string;
}

/**
 * The issue a return line is taken from. The desktop keeps the source on every grid row (IsuNo, Year, Book,
 * SrNo; TR_APR_ISU.cs:6174-6237), filled by the issue import (:7632-7774) or by scanning a tag across the party's
 * open issues (:4741-4876), so one return may hold lines of several issues. A line without its own source takes
 * the voucher's Isu No (the header fields).
 */
export function returnLineSource(
  line: TourIssueLine,
  header: Partial<ApprovalIssueSource> | undefined,
  coYear: string,
): ApprovalIssueSource | undefined {
  const own = text(line.isuNo);
  if (own && text(line.isuDbcd))
    return {
      year: text(line.isuYrcd) || coYear,
      book: text(line.isuDbcd),
      no: formatVoucherNo(own),
    };
  if (header?.no && header.book)
    return { year: header.year || coYear, book: header.book, no: header.no };
  return undefined;
}

/** The voucher's own Isu No (header ISU_NO/ISU_YRCD/ISU_DBCD), or none when the return was scanned. */
export function returnHeaderSource(
  input: Pick<TourReturnInput, 'origBook' | 'origYear' | 'origVchNo'>,
  coYear: string,
): ApprovalIssueSource | undefined {
  const book = text(input.origBook);
  const raw = input.origVchNo == null ? '' : String(input.origVchNo).trim();
  if (!book || !raw) return undefined;
  return { year: text(input.origYear) || coYear, book, no: formatVoucherNo(raw) };
}

/** The cells the operator filled: a field the request leaves out keeps the issue's figure. */
const typedCells = (line: TourIssueLine): Partial<TourIssueLine> =>
  Object.fromEntries(
    Object.entries(line).filter(([, value]) => value !== undefined),
  ) as Partial<TourIssueLine>;

/**
 * A return row taken from an issue line: the issue's figures with what the operator typed over them. The desktop copies
 * the issue into the grid (:7632-7774) and leaves its cells open on the return as on the issue (`MSG_EnterCell`,
 * TR_APR_ISU.cs:3465-3627), so the return stock, APR_DETL and the print take the typed figures (:6158-6240). The item,
 * the tag and a tag's pieces stay the issue's (:3513-3577).
 */
function typedOverIssue(line: TourIssueLine, issued: TourIssueLine): TourIssueLine {
  const typed = typedCells(line);
  const merged: TourIssueLine = { ...issued, ...typed };
  // Fine follows new weights or purity when the request does not name it.
  if (
    typed.fineWt === undefined &&
    (['netWt', 'ghtWt', 'touch', 'westPct'] as const).some((key) => typed[key] !== undefined)
  )
    delete merged.fineWt;
  return {
    ...merged,
    itCode: issued.itCode,
    itType: issued.itType,
    tagNo: issued.tagNo,
    vchSrno: issued.vchSrno,
    ...(isApprovalTag(issued.tagNo) ? { pcs: issued.pcs } : {}),
    stones: line.stones === undefined ? issued.stones : line.stones,
  };
}

/** True for a row typed by hand on the return: no issue line and no tag (TR_APR_ISU.cs:5224-5262, :6156-6258). */
const isHandTypedReturn = (line: TourIssueLine): boolean =>
  !num(line.origSrNo) &&
  !num(line.isuSrNo) &&
  !text(line.isuNo) &&
  !isApprovalTag(line.tagNo) &&
  text(line.itCode) !== '';

/** A tag typed on a new row that brought no issue line: the desktop save passes over it (TR_APR_ISU.cs:6156). */
const isUnfilledReturn = (line: TourIssueLine): boolean =>
  !num(line.origSrNo) &&
  !num(line.isuSrNo) &&
  text(line.itCode) === '' &&
  isApprovalTag(line.tagNo) &&
  !approvalLineSaved(line);

/**
 * The lines of a return as they are saved. A row with an issue link keeps that link and takes the typed figures; the
 * issue line it names closes in full, whatever weight came back (`UPDATE APR_DETL SET ISU_REC = 'Y'`, :6412-6417): the
 * desktop keeps no balance on Approval Isu (ADJ_GWT / ADJ_NWT belong to the Consi Isu variant, :7634-7660), so the
 * rest of a part return comes back only as a row typed by hand, which has no link. The operator confirms that first
 * (approvalPartReturn.ts); `saved` holds the rows of the return an edit replaces.
 */
export async function sourceLinesTx(
  tx: any,
  scope: CompleteApprovalScope,
  input: TourReturnInput,
  lock = false,
  /** The rows of the return an edit replaces: one whose issue line is gone is kept as it was saved (ART-042). */
  saved: TourIssueLine[] = [],
): Promise<TourIssueLine[]> {
  const header = returnHeaderSource(input, scope.coYear);
  if (!Array.isArray(input.lines) || input.lines.length === 0)
    throw new TourValidationError('at least one return line is required');
  const wanted = input.lines.flatMap((line, index) => {
    if (!line || typeof line !== 'object')
      throw new TourValidationError(`approval return line ${index + 1} is invalid`);
    if (isUnfilledReturn(line)) return [];
    const at = index + 1;
    if (isHandTypedReturn(line)) return { line, origSrNo: 0, source: undefined, at };
    const kept = savedReturnRow(saved, line);
    const origSrNo = num(line.origSrNo ?? line.isuSrNo ?? line.oldSrNo);
    if (!kept && (!Number.isSafeInteger(origSrNo) || origSrNo <= 0))
      throw new TourValidationError(
        `approval return line ${index + 1} needs a positive integer original Sr No`,
      );
    const source = returnLineSource(line, header, scope.coYear);
    if (!source && !kept)
      throw new TourValidationError('the original approval issue book and voucher are required');
    return { line, origSrNo, source, at, kept };
  });
  if (wanted.length === 0) throw new TourValidationError('at least one return line is required');
  const checkedBooks = new Set<string>();
  for (const { source, kept } of wanted) {
    if (!source || kept || checkedBooks.has(source.book)) continue;
    const books: Array<{ MAIN_BOOK: unknown }> = await tx.$queryRawUnsafe(
      // The desktop takes an issue of any APR ISU book, in use or not (btnIsuNo_Click :7572, the Tag No scan :4749).
      `SELECT "MAIN_BOOK" FROM "BOOK_DATA" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_BOOK"=$4`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      source.book,
    );
    if (books.length !== 1 || text(books[0]!.MAIN_BOOK).toUpperCase() !== 'APR ISU')
      throw new TourValidationError("approval return requires an original MAIN_BOOK='APR ISU'");
    checkedBooks.add(source.book);
  }
  const requestedSources = new Set<string>();
  for (const { source, origSrNo } of wanted) {
    if (!source) continue;
    const id = `${source.year}|${source.book}|${source.no}|${origSrNo}`;
    if (requestedSources.has(id)) throw new TourValidationError(APPROVAL_MESSAGES.DUPLICATE_TAG);
    requestedSources.add(id);
  }
  const items = await approvalItemsTx(
    tx,
    scope,
    wanted.filter((row) => !row.source && !row.kept).map((row) => row.line),
  );
  const lines: TourIssueLine[] = [];
  const short: PartReturnFacts[] = [];
  const accepted: PartReturnFacts[] = [];
  for (const { line, origSrNo, source, at, kept } of wanted) {
    const asSaved = kept && {
      ...typedOverIssue(line, kept),
      oldSrNo: line.oldSrNo,
      origSrNo: kept.isuSrNo,
      isuNo: kept.isuNo,
      isuYrcd: kept.isuYrcd,
      isuDbcd: kept.isuDbcd,
      isuSrNo: kept.isuSrNo,
    };
    // Kept as saved: there is no issue line to compare it with, so it asks no part-return question.
    if (!source && asSaved) {
      lines.push(asSaved);
      continue;
    }
    if (!source) {
      const item = itemOf(items, line);
      lines.push({
        ...line,
        tagNo: 'N',
        vchSrno: 0,
        itType: item.itType,
        prCode: text(line.prCode) || item.prCode,
        rateType: text(line.rateType) || item.rateType,
        origSrNo: undefined,
        isuNo: '',
        isuYrcd: '',
        isuDbcd: '',
        isuSrNo: 0,
      });
      continue;
    }
    const found: Row[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "APR_DETL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6
        AND "OLD_SRNO"::numeric=$7::numeric AND coalesce("ISU_REC",'N')='N'
        ORDER BY row_id${lock ? ' FOR UPDATE' : ''}`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      source.year,
      source.book,
      source.no,
      origSrNo,
    );
    if (found.length !== 1 && asSaved) {
      lines.push(asSaved);
      continue;
    }
    if (found.length !== 1)
      throw new TourValidationError(`approval issue line is unavailable: ${source.no}/${origSrNo}`);
    const row = found[0]!;
    if (text(row.AC_CODE) !== text(input.partyAc ?? input.salesmanAc))
      throw new TourValidationError('approval return party must match the original issue');
    const requestedTag = isApprovalTag(line.tagNo) ? text(line.tagNo) : 'N';
    if (
      text(row.IT_CODE) !== text(line.itCode) ||
      (isApprovalTag(row.TAG_NO) ? text(row.TAG_NO) : 'N') !== requestedTag ||
      num(row.VCH_SRNO) !== num(line.vchSrno)
    ) {
      if (asSaved) {
        lines.push(asSaved);
        continue;
      }
      throw new TourValidationError(APPROVAL_MESSAGES.LEGACY_RETURN_UNLINKED);
    }
    // ART-042: a tag without its record comes back like any other; one whose number is another item's now does not.
    if (!kept && isApprovalTag(row.TAG_NO) && (await tagOfAnotherItemTx(tx, scope, row)))
      throw new TourValidationError(APPROVAL_MESSAGES.LEGACY_RETURN_UNLINKED);
    const stones: Row[] = await tx.$queryRawUnsafe(
      `SELECT * FROM "APR_IDTL" WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 AND "SR_NO"::numeric=$7::numeric
        ORDER BY "ISR_NO",row_id`,
      scope.tenantId,
      scope.coCode,
      scope.lcCode,
      source.year,
      source.book,
      source.no,
      num(row.OLD_SRNO),
    );
    const issuedSrNo = num(row.OLD_SRNO ?? row.SR_NO);
    const returned = typedOverIssue(line, lineFromRow({ ...row, stones }));
    const facts = partReturnFacts(row, returned, source, at);
    if (facts) short.push(facts);
    const before = saved.find(
      (old) =>
        text(old.isuNo) === source.no &&
        text(old.isuDbcd) === source.book &&
        text(old.isuYrcd) === source.year &&
        num(old.isuSrNo) === issuedSrNo,
    );
    const known = before && partReturnFacts(row, before, source, at);
    if (known) accepted.push(known);
    lines.push({
      ...returned,
      // A new row takes the own values of its issue line; a saved one has its own, also when it has none (S9a).
      ...(before ? { own: line.own ?? before.own } : {}),
      oldSrNo: line.oldSrNo,
      origSrNo: issuedSrNo,
      // The row's own source columns (TR_APR_ISU.cs:6178, :6235-6237).
      isuNo: source.no,
      isuYrcd: source.year,
      isuDbcd: source.book,
      isuSrNo: issuedSrNo,
    });
  }
  const normalized = normalizeApprovalLines(lines);
  await assertPartReturnsTx(tx, scope, short, input.partReturnAck, accepted);
  return normalized;
}

export function stoneFromRow(row: Row): TourStoneInput {
  return readStoneSubDetail(row) as TourStoneInput;
}

export function lineFromRow(row: Row): TourIssueLine {
  return {
    oldSrNo: num(row.OLD_SRNO),
    vchSrno: num(row.VCH_SRNO),
    itCode: text(row.IT_CODE),
    tagNo: text(row.TAG_NO) || 'N',
    pcs: num(row.ITM_PCS),
    grossWt: num(row.ITM_GWT),
    netWt: num(row.ITM_NWT),
    touch: num(row.ITM_TOUCH),
    fineWt: num(row.ITM_FINE),
    lotNo: text(row.LOT_NO),
    itmColor: text(row.ITM_COLOR),
    tagCost: num(row.TAG_COST),
    hallmarkId2: text(row.HM_ID2),
    hallmarkId3: text(row.HM_ID3),
    hallmarkId4: text(row.HM_ID4),
    hallmarkIdWt: num(row.HM_ID_WT),
    hallmarkId2Wt: num(row.HM_ID2_WT),
    hallmarkId3Wt: num(row.HM_ID3_WT),
    hallmarkId4Wt: num(row.HM_ID4_WT),
    adjustGrossWt: row.ADJ_GWT == null ? undefined : num(row.ADJ_GWT),
    adjustNetWt: row.ADJ_NWT == null ? undefined : num(row.ADJ_NWT),
    lessTouch: row.ITM_LESS_TCH == null ? undefined : num(row.ITM_LESS_TCH),
    lossWt: row.ITM_LOSS_WT == null ? undefined : num(row.ITM_LOSS_WT),
    remark: text(row.ITM_REMARK),
    isuAcName: text(row.ISU_AC_NAME),
    metalColor: text(row.MTL_COLOR),
    isuAcCode: text(row.ISU_AC_CODE),
    tblCode: text(row.TBL_CODE),
    designNo: text(row.DESIGN_NO),
    itmSize: text(row.ITM_SIZE),
    huid: text(row.HM_ID),
    bagWt: num(row.BAG_WT),
    lessWt: num(row.ITM_OTH_WT),
    ghtWt: num(row.ITM_GHT_WT),
    westPct: num(row.ITM_WEST_PRC),
    labourPct: num(row.LBR_PRC),
    labourType: text(row.LBR_TYPE),
    labourRate: num(row.LBR_RATE),
    labourAmount: num(row.LBR_AMT),
    otherAmount: num(row.OTH_AMT),
    rate: num(row.ITM_RATE),
    amount: num(row.ITM_AMT),
    mrp: num(row.ITM_MRP),
    discountPct: num(row.DISC_PRC),
    discountAmount: num(row.DISC_AMT),
    netAmount: num(row.NET_AMT),
    itType: text(row.IT_TYPE),
    itName: text(row.IT_NAME),
    karigarNetWt: num(row.KR_NET_WT),
    karigarTouch: num(row.KR_TOUCH),
    karigarWestPct: num(row.KR_WEST_PRC),
    karigarFine: num(row.KR_FINE),
    karigarName: text(row.KR_NAME),
    rateType: text(row.RATE_TYPE),
    prCode: text(row.PR_CODE),
    isuYrcd: text(row.ISU_YRCD),
    isuDbcd: text(row.ISU_DBCD),
    isuLcCode: text(row.ISU_LC_CODE),
    isuSrNo: num(row.ISU_SRNO),
    designImageId: text(row.DESIGN_IMG_ID),
    stones: (row.stones ?? []).map(stoneFromRow),
    ...ownOfRow(row),
  };
}

export function detailRow(
  key: Row,
  identity: VoucherIdentity,
  book: ApprovalBook,
  partyAc: string,
  empCode: string,
  line: TourIssueLine,
  index: number,
): Row {
  const oldSrNo = num(line.oldSrNo);
  if (!Number.isSafeInteger(oldSrNo) || oldSrNo <= 0)
    throw new TourValidationError(`approval line ${index + 1} oldSrNo must be a positive integer`);
  return {
    ...key,
    VCH_DATE: identity.voucherDate,
    VCH_TIME: identity.voucherTime,
    HD_VCH_NO: identity.hiddenVoucherNo,
    AC_CODE: partyAc,
    EMP_CODE: empCode || null,
    VCH_TYPE: book.shortName,
    INOUT_TYPE: book.inout,
    ENTRY_TYPE: 'A',
    BOOK_NAME: book.mainBook,
    SR_NO: index + 1,
    OLD_SRNO: oldSrNo,
    VCH_SRNO: num(line.vchSrno),
    IT_CODE: line.itCode,
    TAG_NO: isApprovalTag(line.tagNo) ? text(line.tagNo) : 'N',
    ISU_REC: t((line as Row).isuRec, 1) || 'N',
    EMP_SALE: t((line as Row).empSale, 1) || 'N',
    CON_ISU_REC: t((line as Row).conIsuRec, 1) || 'N',
    ITM_PCS: approvalRound3(line.pcs),
    ITM_GWT: approvalRound3(line.grossWt),
    ITM_NWT: approvalRound3(line.netWt),
    ITM_TOUCH: approvalRound3(line.touch),
    ITM_FINE: tourLineFine(line),
    ITM_REMARK: t(line.remark),
    ORNA_REC_DATE: toIsoDate(identity.voucherDate),
    LOT_NO: t(line.lotNo, 15),
    ITM_COLOR: t(line.itmColor, 15),
    TAG_COST: num(line.tagCost),
    HM_ID: t(line.huid, 10),
    HM_ID2: t(line.hallmarkId2, 10),
    HM_ID3: t(line.hallmarkId3, 10),
    HM_ID4: t(line.hallmarkId4, 10),
    HM_ID_WT: approvalRound3(line.hallmarkIdWt),
    HM_ID2_WT: approvalRound3(line.hallmarkId2Wt),
    HM_ID3_WT: approvalRound3(line.hallmarkId3Wt),
    HM_ID4_WT: approvalRound3(line.hallmarkId4Wt),
    ADJ_GWT: line.adjustGrossWt == null ? null : num(line.adjustGrossWt),
    ADJ_NWT: line.adjustNetWt == null ? null : num(line.adjustNetWt),
    ITM_LESS_TCH: line.lessTouch == null ? null : num(line.lessTouch),
    ITM_LOSS_WT: line.lossWt == null ? null : num(line.lossWt),
    ISU_AC_NAME: t(line.isuAcName, 50),
    MTL_COLOR: t(line.metalColor, 15),
    ISU_AC_CODE: t(line.isuAcCode, 8),
    TBL_CODE: t(line.tblCode, 3),
    DESIGN_NO: t(line.designNo, 20),
    ITM_SIZE: t(line.itmSize, 20),
    BAG_WT: approvalRound3(line.bagWt),
    ITM_OTH_WT: approvalRound3(line.lessWt),
    ITM_GHT_WT: approvalRound3(line.ghtWt),
    ITM_WEST_PRC: num(line.westPct),
    LBR_PRC: num(line.labourPct),
    LBR_TYPE: t(line.labourType, 1),
    LBR_RATE: num(line.labourRate),
    LBR_AMT: num(line.labourAmount),
    OTH_AMT: num(line.otherAmount),
    ITM_RATE: num(line.rate),
    ITM_AMT: num(line.amount),
    ITM_MRP: num(line.mrp),
    DISC_PRC: num(line.discountPct),
    DISC_AMT: num(line.discountAmount),
    NET_AMT: tourLineNetAmount(line),
    IT_TYPE: t(line.itType, 1),
    KR_NET_WT: approvalRound3(line.karigarNetWt),
    KR_TOUCH: num(line.karigarTouch),
    KR_WEST_PRC: num(line.karigarWestPct),
    KR_FINE: approvalRound3(line.karigarFine),
    KR_NAME: t(line.karigarName, 5),
    RATE_TYPE: t(line.rateType, 1),
    PR_CODE: t(line.prCode, 2),
    // The row's own issue (:6178, :6235-6237); a row typed by hand on a return has none, whatever Isu No the voucher shows.
    ISU_YRCD: t(line.isuYrcd, 10),
    ISU_DBCD: t(line.isuDbcd, 3),
    ISU_NO: t(line.isuNo, 10),
    ISU_SRNO: num(line.isuSrNo) || null,
    ISU_LC_CODE: key.LC_CODE,
    DESIGN_IMG_ID: t(line.designImageId, 50),
    MAIN_USER: identity.mainUser || null,
  };
}

export function stoneRows(
  key: Row,
  identity: VoucherIdentity,
  book: ApprovalBook,
  partyAc: string,
  lines: TourIssueLine[],
): Row[] {
  return lines.flatMap((line, index) => {
    const parentId = num(line.oldSrNo);
    if (!Number.isSafeInteger(parentId) || parentId <= 0)
      throw new TourValidationError(
        `approval line ${index + 1} oldSrNo must be a positive integer`,
      );
    return (line.stones ?? [])
      .map((stone, stoneIndex) => {
        const stoneId = num(stone.isrNo);
        if (!Number.isSafeInteger(stoneId) || stoneId <= 0)
          throw new TourValidationError(
            `approval line ${index + 1} stone ${stoneIndex + 1} isrNo must be a positive integer`,
          );
        return {
          ...key,
          VCH_DATE: identity.voucherDate,
          HD_VCH_NO: identity.hiddenVoucherNo,
          VCH_TYPE: book.shortName,
          INOUT_TYPE: book.inout,
          ENTRY_TYPE: 'A',
          BOOK_NAME: book.mainBook,
          AC_CODE: partyAc,
          SR_NO: parentId,
          TAG_NO: isApprovalTag(line.tagNo) ? text(line.tagNo) : 'N',
          VCH_SRNO: num(line.vchSrno),
          ISR_NO: stoneId,
          IT_CODE: t(stone.itCode, 5),
          DM_CODE: t(stone.dmCode, 8),
          DM_NAME: t(stone.dmName, 50),
          DM_SIZE: t(stone.dmSize, 20),
          DM_SFNO: t(stone.dmSfNo, 20),
          IT_PCS: approvalRound3(stone.pcs),
          IT_GWT: approvalRound3(stone.grossWt),
          KR_WT: approvalRound3(stone.karigarWt),
          IT_CON_PRC: num(stone.conPct),
          IT_RATE_TYPE: t(stone.rateType, 1),
          IT_RATE: num(stone.rate),
          IT_AMT: num(stone.amount),
          IT_LBR_RATE: num(stone.lbrRate),
          IT_LBR_AMT: num(stone.lbrAmount),
          IT_NET_AMT: num(stone.netAmount),
          IT_CON_WT: approvalRound3(stone.conWt),
          DM_LEB: t(stone.dmLeb, 15),
          DM_COLOR: t(stone.dmColor, 15),
          DM_ORIGIN: t(stone.dmOrigin, 20),
          DM_REMARK: t(stone.dmRemark, 20),
          IT_PCS_WT: approvalRound3(stone.pcsWt),
          KR_LESS_PRC: num(stone.karigarLessPct),
          KR_CON_PRC: num(stone.karigarConPct),
          KR_CON_WT: approvalRound3(stone.karigarConWt),
          KR_RATE: num(stone.karigarRate),
          KR_AMT: num(stone.karigarAmount),
          KR_LBR_RATE: num(stone.karigarLabourRate),
          KR_LBR_AMT: num(stone.karigarLabourAmount),
          KR_NET_AMT: num(stone.karigarNetAmount),
          IT_TYPE: t(stone.itType, 1),
          MAIN_USER: identity.mainUser || null,
        };
      })
      .filter(
        (stone) =>
          num(stone.IT_PCS) + num(stone.IT_GWT) + num(stone.KR_WT) + num(stone.IT_NET_AMT) !== 0,
      );
  });
}

export function stockRows(details: Row[], book: ApprovalBook, kind: ApprovalKind): Row[] {
  return details.map((row) => ({
    CO_CODE: row.CO_CODE,
    LC_CODE: row.LC_CODE,
    CO_YEAR: row.CO_YEAR,
    CO_BOOK: row.CO_BOOK,
    VCH_NO: row.VCH_NO,
    SR_NO: row.SR_NO,
    ISR_NO: 1,
    VCH_DATE: row.VCH_DATE,
    STK_DATE: toIsoDate(row.VCH_DATE),
    VCH_TYPE: book.shortName,
    BOOK_NAME: book.mainBook,
    AC_CODE: row.AC_CODE,
    IT_CODE: row.IT_CODE,
    TAG_NO: row.TAG_NO,
    VCH_SRNO: row.VCH_SRNO,
    TBL_CODE: row.TBL_CODE,
    TR_TYPE: kind === 'issue' ? 'O' : 'I',
    ITM_SIGN: kind === 'issue' ? '-' : '+',
    ITM_QTY: 1,
    ITM_PCS: row.ITM_PCS,
    ITM_GWT: row.ITM_GWT,
    ITM_NWT: row.ITM_NWT,
    ITM_TOUCH: row.ITM_TOUCH,
    ITM_WEST: row.ITM_WEST_PRC,
    ITM_FINE: row.ITM_FINE,
    ITM_RATE: row.ITM_RATE,
    ITM_AMT: row.ITM_AMT,
    LBR_RATE: row.LBR_RATE,
    LBR_AMT: row.LBR_AMT,
    OTH_AMT: row.OTH_AMT,
    ITM_MRP: row.ITM_MRP,
    NET_AMT: 0,
    KR_NWT: row.KR_NET_WT,
    KR_TOUCH: row.KR_TOUCH,
    KR_WEST: row.KR_WEST_PRC,
    KR_FINE: row.KR_FINE,
    EMP_CODE: '',
    ITM_LOT: '',
    ITM_DISC: 0,
    ENTRY_TIME: row.VCH_TIME,
    MAIN_USER: row.MAIN_USER,
    DATA_TYPE: 'A',
    DESIGN_NO: row.DESIGN_NO,
    ITM_SIZE: row.ITM_SIZE,
  }));
}

export async function dmRowsTx(
  tx: any,
  tenantId: string,
  stones: Row[],
  details: Row[],
  book: ApprovalBook,
  kind: ApprovalKind,
): Promise<Row[]> {
  const codes = [...new Set(stones.map((row) => text(row.IT_CODE)).filter(Boolean))];
  if (!codes.length) return [];
  const allowed: Array<{ IT_CODE: unknown }> = await tx.$queryRawUnsafe(
    `SELECT "IT_CODE" FROM "ITEM_MAST" WHERE tenant_id=$1 AND "CO_CODE"=$2
      AND "IT_CODE"=ANY($3::text[]) AND upper(btrim(coalesce("OTH_DETL_POSTING"::text,'')))='Y'`,
    tenantId,
    details[0]!.CO_CODE,
    codes,
  );
  const posts = new Set(allowed.map((row) => text(row.IT_CODE)));
  return stones
    .filter((row) => posts.has(text(row.IT_CODE)))
    .map((row) => {
      const parent = details.find(
        (detail) => num(detail.OLD_SRNO ?? detail.SR_NO) === num(row.SR_NO),
      );
      if (!parent)
        throw new TourValidationError(
          `approval stone ${num(row.SR_NO)}/${num(row.ISR_NO)} has no parent line`,
        );
      return {
        CO_CODE: row.CO_CODE,
        LC_CODE: row.LC_CODE,
        CO_YEAR: row.CO_YEAR,
        CO_BOOK: row.CO_BOOK,
        VCH_NO: row.VCH_NO,
        MAIN_SRNO: kind === 'issue' ? 1 : 2,
        SR_NO: row.SR_NO,
        ISR_NO: row.ISR_NO,
        VCH_DATE: row.VCH_DATE,
        ENTRY_TYPE: 'S',
        BOOK_NAME: book.shortName,
        AC_CODE: row.AC_CODE,
        IT_CODE: row.IT_CODE,
        DM_CODE: row.DM_CODE,
        DM_ORIGIN: row.DM_ORIGIN,
        DM_REMARK: row.DM_REMARK,
        DM_SIZE: row.DM_SIZE,
        DM_COLOR: row.DM_COLOR,
        DM_LOT_NO: '',
        DM_PCS: row.IT_PCS,
        DM_WT: row.IT_GWT,
        DM_SIGN: kind === 'issue' ? '-' : '+',
        DM_RATE: row.IT_RATE,
        DM_AMT: row.IT_AMT,
        EMP_CODE: '',
        TAG_NO: row.TAG_NO,
        VCH_SRNO: row.VCH_SRNO,
        MAIN_IT_CODE: parent.IT_CODE,
        INOUT_TYPE: book.inout,
        TBL_CODE: parent.TBL_CODE,
      };
    });
}

export async function setBarFlagsTx(
  tx: any,
  tenantId: string,
  details: Row[],
  kind: ApprovalKind,
): Promise<void> {
  const tagged = details.filter((line) => isApprovalTag(line.TAG_NO));
  for (const row of tagged) {
    // TR_APR_ISU.cs:6412-6431 marks every return unavailable, but re-marks an issue tag only while
    // that source row remains open (ISU_REC='N'). A description edit must not reopen a returned tag.
    if (kind === 'issue' && text(row.ISU_REC).toUpperCase() !== 'N') continue;
    await tx.$executeRawUnsafe(
      `UPDATE "BAR_DETL" SET "APR_ISU"=$7${kind === 'return' ? ',"APP_TRFR"=\'N\'' : ''}
        WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3 AND "TAG_NO"=$4
          AND coalesce("VCH_SRNO",0)::numeric=$5::numeric
          AND coalesce("IT_CODE"::text,'')=coalesce($6::text,'')`,
      tenantId,
      row.CO_CODE,
      row.LC_CODE,
      row.TAG_NO,
      num(row.VCH_SRNO),
      text(row.IT_CODE),
      kind === 'issue' ? 'Y' : 'N',
    );
  }
}

export async function setSourceReceivedTx(
  tx: any,
  tenantId: string,
  details: Row[],
  received: 'Y' | 'N',
): Promise<void> {
  for (const row of details) {
    if (!text(row.ISU_DBCD) || !text(row.ISU_NO)) continue;
    await tx.$executeRawUnsafe(
      `UPDATE "APR_DETL" SET "ISU_REC"=$8 WHERE tenant_id=$1 AND "CO_CODE"=$2 AND "LC_CODE"=$3
        AND "CO_YEAR"=$4 AND "CO_BOOK"=$5 AND "VCH_NO"=$6 AND "OLD_SRNO"::numeric=$7::numeric
        AND coalesce("IT_CODE"::text,'')=$9 AND coalesce(nullif("TAG_NO"::text,''),'N')=$10
        AND coalesce("VCH_SRNO",0)::numeric=$11::numeric`,
      tenantId,
      row.CO_CODE,
      // The desktop joins on the return's own location (:6412); older rows have no ISU_LC_CODE.
      text(row.ISU_LC_CODE) || row.LC_CODE,
      row.ISU_YRCD,
      row.ISU_DBCD,
      row.ISU_NO,
      num(row.ISU_SRNO),
      received,
      text(row.IT_CODE),
      text(row.TAG_NO) || 'N',
      num(row.VCH_SRNO),
    );
  }
}
