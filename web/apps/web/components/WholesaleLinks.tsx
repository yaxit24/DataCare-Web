'use client';
import { useRef, useState, type Dispatch, type SetStateAction } from 'react';
import { ApiError, get } from '../lib/api';
import { useScreenApi } from '../lib/screenApi';
import {
  APPROVAL_COLUMNS,
  APPROVAL_IMPORT_PROMPT,
  APPROVAL_TAG_COLUMNS,
  approvalImportLines,
  lineFromApproval,
  lineFromOrderTag,
  ORDER_TAG_COLUMNS,
  QUOTATION_COLUMNS,
  TOUCH_MASTER_CELLS,
  TOUCH_UPDATE_MESSAGE,
  type HelpColumn,
} from '../lib/wholesaleLinks';
import {
  blankLine,
  isActiveLine,
  carryWestPct,
  voucherFromSaved,
  type LineField,
  type SavedVoucher,
  type VoucherLine,
  type VoucherState,
} from '../lib/wholesaleVoucher';
import { SaleNewAddressQuestion } from './SaleNewAddress';
import { WholesaleLinkHelp } from './WholesaleLinkHelp';

type Row = Record<string, unknown>;
interface HelpState {
  title: string;
  columns: HelpColumn[];
  rows: Row[];
  startAtLast?: boolean;
  onPick: (row: Row) => void;
}
export interface IssueVoucher {
  no: string;
  year: string;
  book: string;
}

const message = (caught: unknown, fallback: string): string =>
  caught instanceof ApiError
    ? String(caught.body?.message || caught.body?.error || caught.message)
    : fallback;

/**
 * The Wh Sales links on the screen (lib/wholesaleLinks.ts): the Apr No box and its "A" help, the "Q" quotation
 * import, F1 on the tag column, and F1 on Touch / West % / Lbr Rate. The form keeps the voucher; this keeps the help
 * dialog, the chosen approval and the imported quotation.
 */
export function useWholesaleLinks(options: {
  enabled: boolean;
  coBook: string;
  latest: { current: VoucherState };
  setVoucher: Dispatch<SetStateAction<VoucherState>>;
  setError: (text: string) => void;
  setStatus: (text: string) => void;
  /** CLEAR_DATA, which the desktop runs when a quotation import is refused (:17704). */
  clear: () => void;
  /**
   * B148: a tag F1 puts in the grid is walked on by Enter like a typed one, blanking the hidden cells (the form's
   * `pickedTagLine`). The bulk approval and quotation imports are not walked: they fill the grid and leave it.
   */
  walk?: (line: VoucherLine, index: number) => VoucherLine;
  /** After a tag landed on the row: its stones are read for the Detail panel. */
  picked?: (index: number, line: VoucherLine) => void;
}) {
  const { post } = useScreenApi();
  const {
    enabled,
    coBook,
    latest,
    setVoucher,
    setError,
    setStatus,
    clear,
    walk,
    picked: onPicked,
  } = options;
  const [help, setHelp] = useState<HelpState | null>(null);
  const [issue, setIssue] = useState<IssueVoucher>({ no: '', year: '', book: '' });
  /** What a Yes to the import question does; null while it is not asked. */
  const [question, setQuestion] = useState<(() => void) | null>(null);
  const [quotation, setQuotation] = useState<{ coBook: string; vchNo: string } | null>(null);
  /** The element that had the focus when a help opened, so the pick returns there. */
  const returnTo = useRef<HTMLElement | null>(null);

  const open = (state: HelpState) => {
    returnTo.current = document.activeElement as HTMLElement | null;
    setHelp(state);
  };
  const close = () => {
    setHelp(null);
    returnTo.current?.focus();
  };
  const setLine = (index: number, picked: VoucherLine) => {
    const line = walk ? walk(picked, index) : picked;
    setVoucher((v) => {
      const issued = v.issued.map((current, i) => (i === index ? line : current));
      if (isActiveLine(issued[issued.length - 1]!)) issued.push(blankLine());
      return { ...v, issued };
    });
    onPicked?.(index, line);
  };

  async function approvalLines(no: IssueVoucher) {
    return get<{ found: boolean; acCode: string; acName: string; lines: Row[] }>(
      `/wholesale-sales/approval-import?aprYear=${encodeURIComponent(no.year)}&aprBook=${encodeURIComponent(
        no.book,
      )}&aprNo=${encodeURIComponent(no.no)}`,
    );
  }

  /** The "A" button (btnIsuNo_Click, :16224-16247): pick an open approval; its number fills Apr No. */
  async function openApprovals() {
    try {
      const rows = await get<Row[]>('/wholesale-sales/help/approvals');
      open({
        title: 'Approval Help',
        startAtLast: true, // HelpSelect = 0, TR_WH_SALE.cs:16169
        columns: APPROVAL_COLUMNS,
        rows,
        onPick: (row) => {
          setHelp(null);
          const picked = { no: String(row.vchNo), year: String(row.year), book: String(row.book) };
          setIssue(picked);
          void importApproval(picked);
        },
      });
    } catch (caught) {
      setError(message(caught, 'approval help failed'));
    }
  }

  /** Enter in Apr No (tIsuNo_KeyDown, :16576-16900): no open line reopens the help; Yes imports every open line. */
  async function importApproval(no: IssueVoucher = issue) {
    if (!no.no.trim()) return openApprovals();
    try {
      const found = await approvalLines(no);
      if (!found.found) return openApprovals();
      // :16599-16618: the party is the approval's, before the question.
      setVoucher((v) => ({
        ...v,
        header: { ...v.header, acCode: found.acCode, acName: found.acName || v.header.acName },
      }));
      // The question starts on No (MsgBoxStyle 260, :16558; WHS-043): a quick Enter imports nothing.
      setQuestion(
        () => () => setVoucher((v) => ({ ...v, issued: approvalImportLines(found.lines) })),
      );
    } catch (caught) {
      setError(message(caught, 'approval import failed'));
    }
  }

  /** F1 on the tag column (:10287-10343): the approval's tags while Apr No is set, else the party's order tags. */
  async function tagHelp(index: number) {
    try {
      if (issue.no.trim()) {
        const found = await approvalLines(issue);
        open({
          title: 'Approval Tags',
          columns: APPROVAL_TAG_COLUMNS,
          rows: found.lines.filter((row) => String(row.TAG_NO ?? '').trim()),
          onPick: (row) => {
            close();
            if (duplicate(index, String(row.TAG_NO))) return;
            setLine(index, lineFromApproval(row));
          },
        });
        return;
      }
      const acCode = latest.current.header.acCode.trim();
      const rows = await get<Row[]>(
        `/wholesale-sales/help/order-tags?acCode=${encodeURIComponent(acCode)}&coBook=${encodeURIComponent(coBook)}`,
      );
      open({
        title: 'Order Tags',
        columns: ORDER_TAG_COLUMNS,
        rows,
        onPick: (row) => {
          close();
          if (duplicate(index, String(row.tagNo))) return;
          void pickOrderTag(index, row);
        },
      });
    } catch (caught) {
      setError(message(caught, 'tag help failed'));
    }
  }

  /** :9995-9997: the same tag on another row is refused. */
  function duplicate(index: number, tagNo: string): boolean {
    const clash = latest.current.issued.some(
      (line, i) => i !== index && line.tagNo.trim().toUpperCase() === tagNo.trim().toUpperCase(),
    );
    if (clash) setError('Duplicate Tag No');
    return clash;
  }

  async function pickOrderTag(index: number, order: Row) {
    let tag: Row | undefined;
    try {
      const rows = await get<Row[]>(
        `/lookup/available-tags?q=${encodeURIComponent(String(order.tagNo))}&limit=5`,
      );
      tag = (rows ?? []).find(
        (row) =>
          String(row.code ?? row.TAG_NO ?? '') === String(order.tagNo) &&
          Number(row.VCH_SRNO ?? 0) === Number(order.vchSrno ?? 0),
      );
    } catch {
      // The order row's own figures stand; the save resolves the tag.
    }
    setLine(index, lineFromOrderTag(order, tag));
  }

  /** The "Q" button (BtnQtion_Click, :17432-17960), Add mode only: a quotation's header and lines into the bill. */
  async function openQuotations() {
    try {
      const rows = await get<Row[]>('/wholesale-sales/help/quotations');
      open({
        title: 'Quotation',
        startAtLast: true, // HelpSelect = 0, TR_WH_SALE.cs:17386
        columns: QUOTATION_COLUMNS,
        rows,
        onPick: (row) => {
          setHelp(null);
          void importQuotation(String(row.book), String(row.vchNo));
        },
      });
    } catch (caught) {
      setError(message(caught, 'quotation help failed'));
    }
  }

  async function importQuotation(book: string, vchNo: string) {
    try {
      const view = await get<SavedVoucher>(
        `/wholesale-sales/quotation-import?qtBook=${encodeURIComponent(book)}&qtNo=${encodeURIComponent(vchNo)}`,
      );
      const vchDate = latest.current.header.vchDate;
      const loaded = voucherFromSaved(view);
      // The bill keeps its own date (the import does not set mVchDate) and is a new voucher.
      const bill = { ...loaded, header: { ...loaded.header, vchDate }, version: '' };
      setVoucher((v) => carryWestPct(bill, v.header.westPct));
      setQuotation({ coBook: book, vchNo: view.voucherNo });
      setStatus(`Quotation ${view.voucherNo} imported`);
    } catch (caught) {
      clear();
      setError(message(caught, 'quotation import failed'));
    }
  }

  /** F1 on Touch, West % or Lbr Rate of an issue line (:10345-10382). */
  async function touchMaster(field: LineField, line: VoucherLine) {
    const column = TOUCH_MASTER_CELLS[field];
    if (!column) return false;
    try {
      const result = await post<{ message: string }>('/wholesale-sales/touch', {
        acCode: latest.current.header.acCode.trim(),
        itCode: line.itCode.trim(),
        column,
        value: line[field],
        touch: line.touch,
      });
      setStatus(result.message || TOUCH_UPDATE_MESSAGE);
    } catch (caught) {
      setError(message(caught, 'touch update failed'));
    }
    return true;
  }

  /** Enter on the last cell of the last row, on a company with TOUCH_AUTO_SAVE = Y (:11305-11323; WHS-137). */
  function saveTouchRow(line: VoucherLine, labourType: string) {
    if (!enabled || !line.itCode.trim() || !latest.current.header.acCode.trim()) return;
    void post('/wholesale-sales/touch', {
      row: true,
      acCode: latest.current.header.acCode.trim(),
      itCode: line.itCode.trim(),
      touch: line.touch,
      west: line.westPct,
      labour: line.lbrRate,
      labourType,
    }).catch((caught) => setError(message(caught, 'touch update failed')));
  }

  const dialog = help ? (
    <WholesaleLinkHelp
      title={help.title}
      columns={help.columns}
      rows={help.rows}
      startAtLast={help.startAtLast}
      onPick={help.onPick}
      onClose={close}
    />
  ) : (
    <SaleNewAddressQuestion
      open={question !== null}
      text={APPROVAL_IMPORT_PROMPT}
      onAnswer={(yes) => {
        setQuestion(null);
        if (yes) question?.();
      }}
    />
  );

  const reset = () => {
    setQuestion(null);
    setIssue({ no: '', year: '', book: '' });
    setQuotation(null);
    setHelp(null);
  };

  return {
    enabled,
    dialog,
    issue,
    setIssue,
    quotation,
    reset,
    openApprovals,
    importApproval,
    openQuotations,
    tagHelp,
    touchMaster,
    saveTouchRow,
  };
}

/** The Apr No box with its "A" help and the "Q" button, beside the voucher header. */
export function WholesaleLinkFields({
  links,
  canImportQuotation,
  testId,
}: {
  links: ReturnType<typeof useWholesaleLinks>;
  canImportQuotation: boolean;
  testId: string;
}) {
  if (!links.enabled) return null;
  return (
    <>
      <div className="field">
        <label htmlFor={`${testId}-apr-no`}>Apr No</label>
        <div className="row" style={{ gap: 6, flexWrap: 'nowrap' }}>
          <input
            id={`${testId}-apr-no`}
            value={links.issue.no}
            style={{ width: 80 }}
            onChange={(event) => links.setIssue({ ...links.issue, no: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Enter' || event.key === 'F1') {
                event.preventDefault();
                if (event.key === 'F1') void links.openApprovals();
                else void links.importApproval();
              }
            }}
          />
          <button
            type="button"
            className="ghost"
            title="Approval Help"
            onClick={() => void links.openApprovals()}
          >
            A
          </button>
          <button
            type="button"
            className="ghost"
            title="Quatation"
            disabled={!canImportQuotation}
            onClick={() => void links.openQuotations()}
          >
            Q
          </button>
        </div>
      </div>
      {links.dialog}
    </>
  );
}
