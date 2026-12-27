'use client';

import { useRef, useState, type ReactNode } from 'react';
import { formatDesktopDate } from '@datacare/core';
import { ApiError, get } from '../lib/api';
import {
  approvalLineFromApi,
  importedApprovalRows,
  approvalStonesFromApi,
  blankApprovalLine,
  focusCell,
  focusNextTagNo,
  type ApprovalLine,
} from './ApprovalGrid';
import { ApprovalHelpDialog, type ApprovalHelpColumn } from './ApprovalHelpDialog';
import type { useSubDetail } from './SubDetailGrid';

/** The desktop prompt after an issue is chosen in Isu No (tIsuNo_KeyDown, TR_APR_ISU.cs:7630). */
export const IMPORT_PROMPT = 'All Item In This Voucher Import?';
/** The Tag No cell's duplicate refusal (TR_APR_ISU.cs:4823). */
export const DUPLICATE_TAG = 'Duplicate Tag No';

interface PendingIssue {
  vchNo: string;
  vchDate: string | null;
  partyAc: string;
  partyName: string;
  /** TagQtyM: the lines still out (TR_APR_ISU.cs:7566). */
  tagQty: number;
  year: string;
  book: string;
}
type SourceLine = Record<string, unknown> & {
  tagNo: string;
  designNo?: string;
  itName?: string;
  itCode: string;
  grossWt?: number;
  netWt?: number;
  mrp?: number;
  isuNo: string;
  isuYrcd: string;
  isuDbcd: string;
  isuSrNo: number;
};

const tagColumn: ApprovalHelpColumn<SourceLine> = {
  key: 'tag',
  label: 'Tag No',
  value: (r) => r.tagNo,
};
const designColumn: ApprovalHelpColumn<SourceLine> = {
  key: 'design',
  label: 'Design No',
  value: (r) => String(r.designNo ?? ''),
};

const messageOf = (error: unknown) =>
  error instanceof ApiError
    ? String(error.body?.message ?? error.body?.error ?? error.message)
    : 'Approval help failed';

/**
 * Approval Rtn's Isu No box (TR_APR_ISU.cs:5671-5677) and the return grid's Tag No scan (:4741-4876):
 * - F1 (or Enter with no issue book) opens the pending-issue list (btnIsuNo_Click, :7572);
 * - Enter on a chosen issue loads its open lines, puts the issue's party in the Party box (:7621-7628) and asks
 *   "All Item In This Voucher Import?"; Yes fills the grid, No moves to the party (:7630, :7823-7826). An issue
 *   with nothing left reopens the list (:7620);
 * - a tag typed in the grid is looked up among the party's open issue lines, in the Isu No issue when one is set,
 *   otherwise across all of them; no hit opens the help list of the party's open lines (:4756-4777).
 */
export function useApprovalReturnSource({
  coBook,
  partyAc,
  setParty,
  lines,
  setLines,
  sub,
  setStatus,
  focusParty,
  designFirst,
}: {
  coBook: string;
  partyAc: string;
  setParty: (code: string, name: string) => void;
  lines: ApprovalLine[];
  setLines: React.Dispatch<React.SetStateAction<ApprovalLine[]>>;
  sub: ReturnType<typeof useSubDetail>;
  setStatus: (status: { kind: 'ok' | 'err'; text: string } | null) => void;
  focusParty: () => void;
  /** CO_SET_NEW.DESIGN_HELP = Y: the tag help shows, and searches, the design first (TR_APR_ISU.cs:4754-4757). */
  designFirst: boolean;
}) {
  const [isuNo, setIsuNo] = useState('');
  const [isuYear, setIsuYear] = useState('');
  const [isuBook, setIsuBook] = useState('');
  const [dialog, setDialog] = useState<ReactNode>(null);
  const isuBox = useRef<HTMLInputElement>(null);
  const close = () => setDialog(null);
  /** The line last picked from the tag help: Enter in its TagNo goes on with it instead of searching again. */
  const helpPick = useRef<SourceLine | null>(null);

  const reset = () => {
    setIsuNo('');
    setIsuYear('');
    setIsuBook('');
  };
  const hydrate = (view: { origVchNo?: string; origYear?: string; origBook?: string }) => {
    setIsuNo(String(view.origVchNo || ''));
    setIsuYear(String(view.origYear || ''));
    setIsuBook(String(view.origBook || ''));
  };

  async function importIssue(no: string, year: string, book: string) {
    try {
      const query = new URLSearchParams({ coBook, isuBook: book, isuNo: no });
      if (year) query.set('isuYear', year);
      const source = await get<{ partyAc: string; partyName: string; lines: SourceLine[] }>(
        `/tour/return/source?${query.toString()}`,
      );
      if (!source.lines.length) {
        await openIssues();
        return;
      }
      setParty(source.partyAc, source.partyName);
      if (!window.confirm(IMPORT_PROMPT)) {
        focusParty();
        return;
      }
      const loaded = importedApprovalRows(source.lines.map((line) => approvalLineFromApi(line)));
      setLines([...loaded, blankApprovalLine()]);
      sub.load([...source.lines.map((line) => approvalStonesFromApi(line)), [{}]]);
      setStatus({ kind: 'ok', text: `Loaded ${loaded.length} open line(s) from issue ${no}` });
      focusParty();
    } catch (error) {
      setStatus({ kind: 'err', text: messageOf(error) });
    }
  }

  async function openIssues() {
    try {
      const rows = await get<PendingIssue[]>(
        `/tour/return/pending-issues?coBook=${encodeURIComponent(coBook)}`,
      );
      setDialog(
        <ApprovalHelpDialog
          title="Pending Approval Issues"
          testId="approval-return-issue-help"
          startAtLast
          rows={rows}
          rowKey={(r) => [r.year, r.book, r.vchNo].join('/')}
          onClose={() => {
            // Esc leaves the list with the cursor in Isu No, as after a pick (U332).
            close();
            isuBox.current?.focus();
          }}
          onPick={(row) => {
            // The pick fills Isu No, Year and Book and returns to Isu No; Enter there imports (:7582-7599).
            close();
            setIsuNo(row.vchNo);
            setIsuYear(row.year);
            setIsuBook(row.book);
            isuBox.current?.focus();
          }}
          columns={[
            { key: 'vch', label: 'Vch No', value: (r) => r.vchNo },
            { key: 'date', label: 'Vch Date', value: (r) => formatDesktopDate(r.vchDate) },
            { key: 'party', label: 'Party Name', value: (r) => r.partyName || r.partyAc },
            { key: 'tagQty', label: 'Tag Qty', value: (r) => r.tagQty, numeric: true },
            { key: 'year', label: 'Year', value: (r) => r.year },
            { key: 'book', label: 'Book', value: (r) => r.book },
          ]}
        />,
      );
    } catch (error) {
      setStatus({ kind: 'err', text: messageOf(error) });
    }
  }

  const sameSource = (line: ApprovalLine, source: SourceLine) =>
    line.isuNo === source.isuNo &&
    line.isuDbcd === source.isuDbcd &&
    line.isuYrcd === source.isuYrcd &&
    Number(line.isuSrNo || line.origSrNo) === Number(source.isuSrNo);

  /** The cursor back in the TagNo cell once the help is gone (TEXT_ENTRY.Focus, :4803). */
  const backToTagNo = (row: number) => {
    window.requestAnimationFrame(() => focusCell(`TagNo line ${row + 1}`));
  };

  /**
   * U285: a tag on the last row goes on to TagNo of a new row (NextDm TR_APR_ISU.cs:4924-4937); on an earlier row the
   * cursor walks on in the row, whose cells are open on a return too.
   */
  function goOn(row: number) {
    if (row !== lines.length - 1) {
      focusCell(`ItCode line ${row + 1}`);
      return;
    }
    setLines((current) => [...current, blankApprovalLine()]);
    sub.appendLine();
    focusNextTagNo(row);
  }

  function fill(row: number, source: SourceLine) {
    const taken = lines.some(
      (line, index) =>
        index !== row &&
        // Loose pieces all show N (U225): they are told apart by their issue line, not by the TagNo text.
        ((source.tagNo && source.tagNo !== 'N' && line.tagNo === source.tagNo) ||
          sameSource(line, source)),
    );
    if (taken) {
      setStatus({ kind: 'err', text: DUPLICATE_TAG });
      return false;
    }
    const filled = approvalLineFromApi(source);
    setLines((current) =>
      current.map((line, index) => (index === row ? { ...filled, oldSrNo: line.oldSrNo } : line)),
    );
    sub.setRowsFor(row, approvalStonesFromApi(source));
    setStatus(null);
    return true;
  }

  async function scanTag(row: number, tag: string) {
    try {
      const query = new URLSearchParams({ coBook, partyAc });
      const typed = tag.trim();
      const picked = helpPick.current;
      const current = lines[row];
      if (picked && current && typed === picked.tagNo && sameSource(current, picked)) {
        helpPick.current = null;
        goOn(row);
        return;
      }
      if (typed) {
        query.set('tagNo', typed);
        if (isuNo.trim() && isuBook) {
          query.set('isuNo', isuNo.trim());
          query.set('isuBook', isuBook);
          if (isuYear) query.set('isuYear', isuYear);
        }
        const found = await get<SourceLine[]>(`/tour/return/pending-tags?${query.toString()}`);
        if (found[0]) {
          if (fill(row, found[0])) goOn(row);
          return;
        }
      }
      const help = await get<SourceLine[]>(
        `/tour/return/pending-tags?${new URLSearchParams({ coBook, partyAc }).toString()}`,
      );
      setDialog(
        <ApprovalHelpDialog
          title="Approval Tag Help"
          testId="approval-return-tag-help"
          rows={help}
          rowKey={(r) => [r.isuNo, r.isuSrNo].join('/')}
          onClose={() => {
            close();
            backToTagNo(row);
          }}
          onPick={(line) => {
            // The pick fills the row and leaves the cursor in its TagNo; Enter there goes on (:4786-4804).
            close();
            helpPick.current = fill(row, line) ? line : null;
            backToTagNo(row);
          }}
          columns={[
            ...(designFirst ? [designColumn, tagColumn] : [tagColumn, designColumn]),
            { key: 'name', label: 'It Name', value: (r) => String(r.itName ?? '') },
            { key: 'code', label: 'It Code', value: (r) => r.itCode },
            {
              key: 'gr',
              label: 'Gr Wt',
              value: (r) => Number(r.grossWt ?? 0).toFixed(3),
              numeric: true,
            },
            {
              key: 'net',
              label: 'Net Wt',
              value: (r) => Number(r.netWt ?? 0).toFixed(3),
              numeric: true,
            },
            {
              key: 'mrp',
              label: 'Mrp',
              value: (r) => Number(r.mrp ?? 0).toFixed(2),
              numeric: true,
            },
            { key: 'isu', label: 'Isu No', value: (r) => r.isuNo },
            { key: 'year', label: 'Isu Year', value: (r) => r.isuYrcd },
            { key: 'book', label: 'Isu Book', value: (r) => r.isuDbcd },
            { key: 'sr', label: 'Isu Sr No', value: (r) => r.isuSrNo, numeric: true },
          ]}
        />,
      );
    } catch (error) {
      setStatus({ kind: 'err', text: messageOf(error) });
    }
  }

  // tIsuNo, tIsuYrCd and tIsuDbCd are read-only (TR_APR_ISU.cs:2296, :2305, :2314): only the picker fills them
  // (:7582-7590), and Enter imports the issue they hold (:7599-7616), or opens the picker when they are empty.
  const header = () => (
    <>
      <div className="field" style={{ flex: '0 0 auto' }}>
        <label>
          Isu No
          <input
            ref={isuBox}
            aria-label="Isu No"
            value={isuNo}
            readOnly
            style={{ width: 80 }}
            onKeyDown={(event) => {
              if (event.key === 'F1') {
                event.preventDefault();
                void openIssues();
              }
              if (event.key === 'Enter') {
                event.preventDefault();
                if (isuNo.trim() && isuBook) void importIssue(isuNo.trim(), isuYear, isuBook);
                else void openIssues();
              }
            }}
          />
        </label>
      </div>
      <div className="field" style={{ flex: '0 0 auto' }}>
        <label>
          Isu Year
          <input aria-label="Isu Year" value={isuYear} readOnly style={{ width: 90 }} />
        </label>
      </div>
      <div className="field" style={{ flex: '0 0 auto' }}>
        <label>
          Isu Book
          <input aria-label="Isu Book" value={isuBook} readOnly style={{ width: 50 }} />
        </label>
      </div>
      <button
        type="button"
        className="ghost"
        data-testid="approval-return-issue-f1"
        title="Pending approval issues (F1)"
        disabled={!coBook}
        onClick={() => void openIssues()}
      >
        F1
      </button>
    </>
  );

  /** The voucher's Isu No for the save (:6133); omitted when the lines were scanned without one. */
  const payload = () =>
    isuNo.trim() && isuBook
      ? { origBook: isuBook, ...(isuYear ? { origYear: isuYear } : {}), origVchNo: isuNo.trim() }
      : {};

  /** mVchDate_KeyDown's {tab} lands on Isu No on the return (TR_APR_ISU.cs:7233-7242). */
  const focusIsu = () => isuBox.current?.focus();

  return { header, dialog, scanTag, reset, hydrate, payload, focusIsu };
}
