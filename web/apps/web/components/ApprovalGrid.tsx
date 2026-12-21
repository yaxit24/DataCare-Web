'use client';

import { round } from '@datacare/core';
import { LookupPicker } from './LookupPicker';
import { focusNext } from './focus';
import { APPROVAL_TAG_PATH } from '../lib/lookupHelp';
import { useGridKeyboard } from './GridKeyboard';
import SubDetailGrid, {
  stoneRowFromApi,
  type SubDetailRow,
  type useSubDetail,
} from './SubDetailGrid';
import { useEffect, useMemo } from 'react';
import { useCompanySettings } from '../lib/companySettings';
import { APPROVAL_WORK_FIELDS, approvalRowSettings, workApprovalRow } from '../lib/approvalRow';
import { ExtendedBodyCells, ExtendedHeaderCells, GridModeToggle } from './ExtendedGrid';

export interface ApprovalLine {
  origSrNo: string;
  oldSrNo: string;
  vchSrno: string;
  itCode: string;
  tagNo: string;
  pcs: string;
  grossWt: string;
  netWt: string;
  touch: string;
  fineWt: string;
  lotNo: string;
  itmColor: string;
  tagCost: string;
  hallmarkId2: string;
  hallmarkId3: string;
  hallmarkId4: string;
  hallmarkIdWt: string;
  hallmarkId2Wt: string;
  hallmarkId3Wt: string;
  hallmarkId4Wt: string;
  adjustGrossWt: string;
  adjustNetWt: string;
  lessTouch: string;
  lossWt: string;
  remark: string;
  isuAcName: string;
  metalColor: string;
  isuAcCode: string;
  tblCode: string;
  designNo: string;
  itmSize: string;
  huid: string;
  bagWt: string;
  lessWt: string;
  ghtWt: string;
  westPct: string;
  labourPct: string;
  labourType: string;
  labourRate: string;
  labourAmount: string;
  otherAmount: string;
  rate: string;
  amount: string;
  mrp: string;
  discountPct: string;
  discountAmount: string;
  netAmount: string;
  itType: string;
  karigarNetWt: string;
  karigarTouch: string;
  karigarWestPct: string;
  karigarFine: string;
  karigarName: string;
  rateType: string;
  prCode: string;
  isuNo: string;
  isuYrcd: string;
  isuDbcd: string;
  isuLcCode: string;
  isuSrNo: string;
  designImageId: string;
}

export const blankApprovalLine = (): ApprovalLine => ({
  origSrNo: '',
  oldSrNo: '',
  vchSrno: '',
  itCode: '',
  tagNo: '',
  pcs: '1',
  grossWt: '',
  netWt: '',
  touch: '',
  fineWt: '',
  lotNo: '',
  itmColor: '',
  tagCost: '',
  hallmarkId2: '',
  hallmarkId3: '',
  hallmarkId4: '',
  hallmarkIdWt: '',
  hallmarkId2Wt: '',
  hallmarkId3Wt: '',
  hallmarkId4Wt: '',
  adjustGrossWt: '',
  adjustNetWt: '',
  lessTouch: '',
  lossWt: '',
  remark: '',
  isuAcName: '',
  metalColor: '',
  isuAcCode: '',
  tblCode: '',
  designNo: '',
  itmSize: '',
  huid: '',
  bagWt: '',
  lessWt: '',
  ghtWt: '',
  westPct: '',
  labourPct: '',
  labourType: '',
  labourRate: '',
  labourAmount: '',
  otherAmount: '',
  rate: '',
  amount: '',
  mrp: '',
  discountPct: '',
  discountAmount: '',
  netAmount: '',
  itType: '',
  karigarNetWt: '',
  karigarTouch: '',
  karigarWestPct: '',
  karigarFine: '',
  karigarName: '',
  rateType: '',
  prCode: '',
  isuNo: '',
  isuYrcd: '',
  isuDbcd: '',
  isuLcCode: '',
  isuSrNo: '',
  designImageId: '',
});

const fields = Object.keys(blankApprovalLine()) as Array<keyof ApprovalLine>;
export function approvalLineFromApi(raw: Record<string, unknown>): ApprovalLine {
  const line = blankApprovalLine();
  for (const field of fields) {
    const value = raw[field];
    if (value != null && (String(value) !== '0' || field === 'pcs')) line[field] = String(value);
  }
  if (!line.pcs) line.pcs = '0';
  // An empty TagNo cell is saved as N with VCH_SRNO 0 and shows empty again; a loose piece picked from the help (N with
  // its id, U225, TR_APR_ISU.cs:6192-6201) shows N, so a re-save keeps its id.
  if (line.tagNo === 'N' && !line.vchSrno) line.tagNo = '';
  return line;
}

const NUMERIC = new Set<keyof ApprovalLine>([
  'origSrNo',
  'oldSrNo',
  'vchSrno',
  'pcs',
  'grossWt',
  'netWt',
  'touch',
  'fineWt',
  'tagCost',
  'hallmarkIdWt',
  'hallmarkId2Wt',
  'hallmarkId3Wt',
  'hallmarkId4Wt',
  'adjustGrossWt',
  'adjustNetWt',
  'lessTouch',
  'lossWt',
  'bagWt',
  'lessWt',
  'ghtWt',
  'westPct',
  'labourPct',
  'labourRate',
  'labourAmount',
  'otherAmount',
  'rate',
  'amount',
  'mrp',
  'discountPct',
  'discountAmount',
  'netAmount',
  'karigarNetWt',
  'karigarTouch',
  'karigarWestPct',
  'karigarFine',
  'isuSrNo',
]);

export function approvalLinesWithStableIds(lines: ApprovalLine[]): ApprovalLine[] {
  const retained = lines
    .map((line) => Number(line.oldSrNo))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  let next = Math.max(0, ...retained);
  return lines.map((line) => (line.oldSrNo.trim() ? line : { ...line, oldSrNo: String(++next) }));
}

export function approvalStonesWithStableIds(
  stones: Record<string, unknown>[],
): Record<string, unknown>[] {
  const retained = stones
    .map((stone) => Number(stone.isrNo))
    .filter((value) => Number.isSafeInteger(value) && value > 0);
  let next = Math.max(0, ...retained);
  return stones.map((stone) => (stone.isrNo == null ? { ...stone, isrNo: ++next } : stone));
}

export function approvalLineInput(line: ApprovalLine, stones?: Record<string, unknown>[]) {
  const out: Record<string, unknown> = {};
  for (const field of fields) {
    const value = line[field].trim();
    if (!value) continue;
    out[field] = NUMERIC.has(field) ? Number(value) : value;
  }
  if (stones?.length) out.stones = approvalStonesWithStableIds(stones);
  return out;
}

export function approvalStonesFromApi(raw: Record<string, unknown>): SubDetailRow[] {
  const stones = Array.isArray(raw.stones) ? raw.stones : [];
  return stones.length
    ? stones.map((stone) => stoneRowFromApi(stone as Record<string, unknown>))
    : [{}];
}

export type ApprovalExtendedField = [keyof ApprovalLine, string];

const number = (value: string) => Number(value || 0);
export const approvalFine = (line: ApprovalLine) => {
  if (line.fineWt.trim()) return Number(line.fineWt);
  const weight = number(line.netWt) + number(line.ghtWt);
  const purity = number(line.touch) + number(line.westPct);
  return round(purity === 0 ? weight : (weight * purity) / 100, 3);
};

/** LDiscAmt: Mrp x LDisc% when Mrp is set (TR_APR_ISU.cs:4290-4297), else LbrAmt x LDisc% (:3936-3941). */
export const approvalDiscountAmount = (line: ApprovalLine) => {
  const pct = number(line.discountPct);
  const mrp = number(line.mrp);
  const labour = number(line.labourAmount);
  if (pct !== 0 && mrp !== 0) return round((mrp * pct) / 100, 2);
  return round(pct !== 0 && labour !== 0 ? (labour * pct) / 100 : number(line.discountAmount), 2);
};

export const approvalNetAmount = (line: ApprovalLine) =>
  round(
    number(line.amount) +
      number(line.labourAmount) +
      number(line.otherAmount) +
      number(line.mrp) -
      approvalDiscountAmount(line),
    1,
  );

const NET_AMOUNT_FIELDS = new Set<keyof ApprovalLine>([
  'amount',
  'labourAmount',
  'otherAmount',
  'mrp',
  'discountPct',
  'discountAmount',
]);

/**
 * U285: the TagNo cell of the row after `row`, once the row the grid just appended is drawn. The desktop puts the cursor
 * there after a tag on the last row (NextDm TR_APR_ISU.cs:5208-5223 issue, :4724-4735 and :4924-4937 return:
 * `mSG.Rows += 1; mSG.Row += 1; mSG.Col = 1`, and column 1 is passed over to TagNo).
 */
export function focusNextTagNo(row: number): void {
  let attempts = 0;
  const attempt = (): void => {
    const box = document.querySelector<HTMLInputElement>(`[aria-label="TagNo line ${row + 2}"]`);
    if (box) {
      box.focus();
      box.select();
      return;
    }
    if (attempts++ < 10) window.requestAnimationFrame(attempt);
  };
  window.requestAnimationFrame(attempt);
}

/** The rate-master answer for a picked tag (apps/api approvalTagRate.ts): `fill` false leaves the cell alone. */
export interface ApprovalTagRate {
  fill: boolean;
  rate: number | null;
}

export function ApprovalGrid({
  kind,
  lines,
  setLines,
  full,
  setFull,
  extended,
  sub,
  disabled,
  onScanTag,
  onNotice,
  onEscape,
  priceTag,
}: {
  kind: 'issue' | 'return';
  /** Approval Rtn: Enter in Tag No looks the tag up among the party's open issue lines (TR_APR_ISU.cs:4741). */
  onScanTag?: (row: number, tag: string) => void;
  /** A desktop MsgBox (`Duplicate Tag No`, TR_APR_ISU.cs:4823, :5005). */
  onNotice?: (message: string) => void;
  /** Esc in a row cell moves to Employee (TR_APR_ISU.cs:7467). */
  onEscape?: () => void;
  /** B249: Approval Isu prices a picked tag from the rate master (TR_APR_ISU.cs:5073-5111, GET /tour/tag-rate). */
  priceTag?: (
    tag: { tagNo: string; vchSrno: string },
    prior: { rateType: string; mrp: string },
  ) => Promise<ApprovalTagRate>;
  lines: ApprovalLine[];
  setLines: React.Dispatch<React.SetStateAction<ApprovalLine[]>>;
  full: boolean;
  setFull: React.Dispatch<React.SetStateAction<boolean>>;
  extended: ApprovalExtendedField[];
  sub: ReturnType<typeof useSubDetail>;
  disabled?: boolean;
}) {
  const companyValues = useCompanySettings();
  const rowSettings = useMemo(() => approvalRowSettings(companyValues), [companyValues]);
  // A new row's L Type is the company setting `MsLbrType` (TR_APR_ISU.cs:3413).
  useEffect(() => {
    if (kind !== 'issue') return;
    setLines((current) =>
      current.some((line) => !line.labourType && !line.itCode && !line.oldSrNo)
        ? current.map((line) =>
            !line.labourType && !line.itCode && !line.oldSrNo
              ? { ...line, labourType: rowSettings.companyLabourType }
              : line,
          )
        : current,
    );
  }, [kind, lines.length, rowSettings.companyLabourType, setLines]);
  const withNetAmount = (next: ApprovalLine) => {
    const withDiscount = { ...next, discountAmount: String(approvalDiscountAmount(next)) };
    return { ...withDiscount, netAmount: String(approvalNetAmount(withDiscount)) };
  };
  const set = (row: number, field: keyof ApprovalLine, value: string) =>
    setLines((current) =>
      current.map((line, index) => {
        if (index !== row) return line;
        let next = { ...line, [field]: value };
        // CommPassTotal runs on every cell left (TR_APR_ISU.cs:3724-4314); only an issue row is worked.
        const worked = kind === 'issue' && APPROVAL_WORK_FIELDS.has(field);
        if (worked) next = workApprovalRow(next, line, rowSettings);
        return worked || NET_AMOUNT_FIELDS.has(field) ? withNetAmount(next) : next;
      }),
    );
  const add = () => {
    setLines((current) => approvalLinesWithStableIds([...current, blankApprovalLine()]));
    sub.appendLine();
  };
  const remove = (row: number) => {
    setLines((current) =>
      current.length === 1 ? [blankApprovalLine()] : current.filter((_, i) => i !== row),
    );
    sub.removeLine(row);
  };
  const keyboard = useGridKeyboard({
    rowCount: lines.length,
    onAppendRow: add,
    onRemoveRow: (row) => {
      remove(row);
      return true;
    },
    onEscape: () => onEscape?.(),
  });
  const fillTag = (row: number, value: Record<string, unknown>) => {
    const picked = String(value.code ?? '');
    if (
      picked &&
      picked !== 'N' &&
      lines.some((line, index) => index !== row && line.tagNo === picked)
    ) {
      onNotice?.('Duplicate Tag No');
      setLines((current) =>
        current.map((line, index) => (index === row ? { ...line, tagNo: '' } : line)),
      );
      return false;
    }
    setLines((current) =>
      current.map((line, index) => {
        if (index !== row) return line;
        const filled: ApprovalLine = {
          ...line,
          tagNo: String(value.code ?? ''),
          vchSrno: String(value.VCH_SRNO ?? ''),
          itCode: String(value.IT_CODE ?? line.itCode),
          pcs: String(value.ITM_PCS ?? line.pcs),
          grossWt: String(value.ITM_GWT ?? line.grossWt),
          netWt: String(value.ITM_NWT ?? line.netWt),
          touch: String(value.ITM_TOUCH ?? line.touch),
          fineWt: String(value.ITM_FINE ?? line.fineWt),
          lotNo: String(value.LOT_NO ?? line.lotNo),
          itmColor: String(value.ITM_COLOR ?? line.itmColor),
          tagCost: String(value.TAG_COST ?? line.tagCost),
          hallmarkId2: String(value.HM_ID2 ?? line.hallmarkId2),
          hallmarkId3: String(value.HM_ID3 ?? line.hallmarkId3),
          hallmarkId4: String(value.HM_ID4 ?? line.hallmarkId4),
          hallmarkIdWt: String(value.HM_ID_WT ?? line.hallmarkIdWt),
          hallmarkId2Wt: String(value.HM_ID2_WT ?? line.hallmarkId2Wt),
          hallmarkId3Wt: String(value.HM_ID3_WT ?? line.hallmarkId3Wt),
          hallmarkId4Wt: String(value.HM_ID4_WT ?? line.hallmarkId4Wt),
          tblCode: String(value.TBL_CODE ?? line.tblCode),
          designNo: String(value.DESIGN_NO ?? line.designNo),
          itmSize: String(value.ITM_SIZE ?? line.itmSize),
          huid: String(value.HM_ID ?? line.huid),
          bagWt: String(value.BAG_WT ?? line.bagWt),
          lessWt: String(value.ITM_OTH_WT ?? line.lessWt),
          ghtWt: String(value.ITM_GHT_WT ?? line.ghtWt),
          westPct: String(value.ITM_WEST_PRC ?? line.westPct),
          labourPct: String(value.LBR_PRC ?? line.labourPct),
          labourType: String(value.LBR_TYPE ?? line.labourType),
          labourRate: String(value.LBR_RATE ?? line.labourRate),
          labourAmount: String(value.LBR_AMT ?? line.labourAmount),
          otherAmount: String(value.OTH_AMT ?? line.otherAmount),
          rate: String(value.ITM_RATE ?? line.rate),
          amount: String(value.ITM_AMT ?? line.amount),
          mrp: String(value.ITM_MRP ?? line.mrp),
          discountPct: String(value.DISC_PRC ?? line.discountPct),
          discountAmount: String(value.DISC_AMT ?? line.discountAmount),
          netAmount: String(
            approvalNetAmount({
              ...line,
              amount: String(value.ITM_AMT ?? line.amount),
              labourAmount: String(value.LBR_AMT ?? line.labourAmount),
              otherAmount: String(value.OTH_AMT ?? line.otherAmount),
              mrp: String(value.ITM_MRP ?? line.mrp),
              discountPct: String(value.DISC_PRC ?? line.discountPct),
              discountAmount: String(value.DISC_AMT ?? line.discountAmount),
            }),
          ),
          karigarNetWt: String(value.KR_NET_WT ?? line.karigarNetWt),
          karigarTouch: String(value.KR_TOUCH ?? line.karigarTouch),
          karigarWestPct: String(value.KR_WEST_PRC ?? line.karigarWestPct),
          karigarFine: String(value.KR_FINE ?? line.karigarFine),
          karigarName: String(value.KR_NAME ?? line.karigarName),
          rateType: String(value.RATE_TYPE ?? line.rateType),
          itType: String(value.IT_TYPE ?? line.itType),
          prCode: String(value.PR_CODE ?? line.prCode),
          designImageId: String(value.DESIGN_IMG_ID ?? line.designImageId),
        };
        // The pick fills the row, then CommPassTotal works it (TR_APR_ISU.cs:4795-5005).
        return withNetAmount(workApprovalRow(filled, filled, rowSettings));
      }),
    );
    // B249: the desktop checks the rate master with the row's Mrp and RATE_TYPE as they were before the pick
    // (cols 30 and 58 are written after it, TR_APR_ISU.cs:5113, :5132), then works ItAmt / NetAmt from the rate.
    const prior = lines[row];
    if (priceTag && prior && picked && picked !== 'N') {
      const vchSrno = String(value.VCH_SRNO ?? '');
      void priceTag({ tagNo: picked, vchSrno }, { rateType: prior.rateType, mrp: prior.mrp })
        .then((answer) => {
          if (!answer?.fill) return;
          setLines((current) =>
            current.map((line, index) => {
              if (index !== row || line.tagNo !== picked || line.vchSrno !== vchSrno) return line;
              const priced = { ...line, rate: answer.rate == null ? '' : String(answer.rate) };
              return withNetAmount(workApprovalRow(priced, line, rowSettings));
            }),
          );
        })
        .catch(() => {
          // The cell keeps the tag's own rate, as when the desktop's conditions do not hold.
        });
    }
    const stones = Array.isArray(value.stones)
      ? value.stones.map((stone) => stoneRowFromApi(stone as Record<string, unknown>))
      : [];
    sub.setRowsFor(row, stones.length ? stones : [{}]);
    return true;
  };
  /**
   * U285: after a tag on the last row the desktop adds a row and puts the cursor in its TagNo (TR_APR_ISU.cs:5208-5223);
   * on an earlier row it walks on to the next cell (`break`, then MSG.Col += 1, :5340-5342).
   */
  const afterTag = (row: number, input: HTMLElement | null) => {
    if (row === lines.length - 1) {
      add();
      focusNextTagNo(row);
    } else if (input) focusNext(input);
  };
  return (
    <div
      className="panel"
      // U02: the item rows scroll inside their own box (desk-items below), as the desktop's grid does.
      style={{ overflow: 'auto' }}
    >
      <div className="toolbar">
        <h2>{kind === 'issue' ? 'Items issued on approval' : 'Items returned'}</h2>
        <span className="spacer" />
        <GridModeToggle
          full={full}
          setFull={setFull}
          extendedCount={extended.length}
          skipTab
          testId={`approval-${kind}-grid-mode`}
        />
      </div>
      {/* U02: in the desktop layout the rows scroll in a fixed box (TR_APR_ISU MSG, 1158x235 :2124), so added rows never move the form. */}
      <div className="desk-items tall">
        <table className="grid" onKeyDown={keyboard}>
          <thead>
            <tr>
              {kind === 'return' && <th>Orig Sr</th>}
              <th>Tag</th>
              <th>Item</th>
              <th>Pcs</th>
              <th>Gross</th>
              <th>Net Wt</th>
              <th>Touch%</th>
              <th>Fine</th>
              <ExtendedHeaderCells full={full} fields={extended} />
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, row) => (
              <tr key={row} onFocus={() => sub.setActiveLine(row)}>
                {kind === 'return' && (
                  <td>
                    {/* U285: a shown column the cursor never enters; Party goes straight to TagNo (TR_APR_ISU.cs:7441-7445). */}
                    <input
                      aria-label={`Orig Sr line ${row + 1}`}
                      value={line.origSrNo}
                      readOnly
                      tabIndex={-1}
                      style={{ width: 56 }}
                    />
                  </td>
                )}
                <td>
                  {kind === 'issue' ? (
                    <span
                      onKeyDown={(event) => {
                        // U285: Enter again on a tag the row already holds (e.g. after a help pick, which leaves the cursor
                        // in the cell, TR_APR_ISU.cs:4987) goes on as the found tag does.
                        if (event.key !== 'Enter' || event.defaultPrevented) return;
                        if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
                          return;
                        if (!line.tagNo.trim() || !line.itCode.trim()) return;
                        event.preventDefault();
                        event.stopPropagation();
                        afterTag(row, event.target as HTMLElement);
                      }}
                    >
                      <LookupPicker
                        entity="available-tags"
                        searchPath={APPROVAL_TAG_PATH}
                        value={line.tagNo}
                        onChange={(v) => set(row, 'tagNo', v)}
                        // U285: a tag found by Enter fills the row and jumps to the next TagNo (:5208-5223); a help pick
                        // fills it and leaves the cursor in the cell (:4987).
                        onPick={(value) => {
                          const input = document.querySelector<HTMLInputElement>(
                            `[aria-label="TagNo line ${row + 1}"]`,
                          );
                          if (fillTag(row, value) && document.activeElement === input)
                            afterTag(row, input);
                        }}
                        onHelpPick={(value) => void fillTag(row, value)}
                        advanceOnPick={false}
                        ariaLabel={`TagNo line ${row + 1}`}
                        required
                        style={{ width: 110 }}
                      />
                    </span>
                  ) : (
                    <input
                      aria-label={`TagNo line ${row + 1}`}
                      value={line.tagNo}
                      readOnly={disabled || !onScanTag}
                      style={{ width: 110 }}
                      onChange={(event) => set(row, 'tagNo', event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key !== 'Enter' || !onScanTag) return;
                        event.preventDefault();
                        event.stopPropagation();
                        onScanTag(row, event.currentTarget.value);
                      }}
                    />
                  )}
                </td>
                <td>
                  {kind === 'issue' ? (
                    <LookupPicker
                      entity="items"
                      value={line.itCode}
                      onChange={(v) => set(row, 'itCode', v)}
                      ariaLabel={`ItCode line ${row + 1}`}
                      style={{ width: 90 }}
                    />
                  ) : (
                    <input
                      aria-label={`ItCode line ${row + 1}`}
                      value={line.itCode}
                      readOnly
                      style={{ width: 90 }}
                    />
                  )}
                </td>
                {(['pcs', 'grossWt', 'netWt', 'touch'] as const).map((field) => (
                  <td key={field}>
                    <input
                      aria-label={`${field === 'pcs' ? 'Pcs' : field === 'grossWt' ? 'GrWt' : field === 'netWt' ? 'NetWt' : 'Touch'} line ${row + 1}`}
                      value={line[field]}
                      onChange={(event) => set(row, field, event.target.value)}
                      readOnly={kind === 'return'}
                      style={{ width: field === 'pcs' ? 50 : 76 }}
                    />
                  </td>
                ))}
                <td>{approvalFine(line).toLocaleString('en-IN')}</td>
                <ExtendedBodyCells
                  full={full}
                  fields={extended}
                  line={line}
                  row={row}
                  baseColumns={kind === 'return' ? 9 : 8}
                  setValue={set}
                  readOnlyFields={kind === 'return' ? extended.map(([field]) => field) : undefined}
                />
                <td>
                  <button
                    type="button"
                    className="danger"
                    aria-label={`Remove line ${row + 1}`}
                    onClick={() => remove(row)}
                    disabled={disabled}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="ghost" onClick={add} disabled={disabled}>
        + Add line
      </button>
      <SubDetailGrid
        rows={sub.rowsFor(sub.activeLine)}
        onRowsChange={(rows) => sub.setRowsFor(sub.activeLine, rows)}
        parentLabel={`line ${sub.activeLine + 1}`}
        desktopSource="TR_APR_ISU / MSG_IDTL"
        disabled={disabled || kind === 'return'}
        testId={`approval-${kind}-stones`}
      />
    </div>
  );
}
