'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { formatDesktopDate, round, toIsoDate } from '@datacare/core';
import { ApiError, get } from '../lib/api';
import { useScreenApi } from '../lib/screenApi';
import { useIdempotencyKey } from '../lib/idempotencyKey';
import { todayLocal } from '../lib/localDate';
import { useBusinessScope } from './BusinessScope';
import { BookSelect } from './BookSelect';
import { DesktopDateInput } from './DesktopDateInput';
import { LookupPicker } from './LookupPicker';
import { useSubDetail } from './SubDetailGrid';
import {
  ApprovalGrid,
  approvalFine,
  approvalLineFromApi,
  approvalLineInput,
  reopenedApprovalRows,
  approvalStonesFromApi,
  blankApprovalLine,
  type ApprovalDesignRow,
  type ApprovalLine,
  type ApprovalTagRate,
} from './ApprovalGrid';
import { ApprovalHelpDialog } from './ApprovalHelpDialog';
import { useApprovalPartReturn } from './ApprovalPartReturnConfirm';
import { ApprovalImagePanel } from './ApprovalImagePanel';
import { useApprovalReturnSource } from './ApprovalReturnSource';
import { useSaleNextNumber } from '../lib/useSaleNextNumber';
import { useVoucherNumberKeys, VoucherNumberNote } from './VoucherNumberKeys';
import { closeZoomed, openedByZoom, useVoucherZoom } from '../lib/voucherZoom';
import { SaleReturnPrintMenu } from './SaleReturnPrintMenu';
import {
  companyFlag,
  companySettingsSaveBlock,
  useCompanySettingsState,
} from '../lib/companySettings';
import { CompanySettingsAlert } from './CompanySettingsAlert';
import { usePrintGate } from '../lib/formRights';
import { ActionBar } from './ActionBar';
import {
  approvalColumnTotal,
  approvalRowFilled,
  approvalValueTotal,
} from '../lib/approvalGridColumns';
import { DELETE_QUESTION } from '../lib/cashBankEntry';
import { useVoucherDelete } from '../lib/cashBankDelete';
import type { WhatsAppShare } from '../lib/whatsappShare';
import { WhatsAppShareLink } from './WhatsAppShareLink';
import { APPROVAL_PARTY_PATH, APPROVAL_TAG_DESIGN_PATH } from '../lib/lookupHelp';
import { useScreenEscape, type ScreenKeyEvent } from '../lib/screenEscape';
import { useApprovalEntry } from '../lib/useApprovalEntry';
import { renumberNotice } from '../lib/voucherRenumber';

interface ApprovalView {
  voucherNo: string;
  vchDate: string;
  vchTime: string;
  partyAc: string;
  partyName: string;
  partyMobile?: string;
  coName?: string;
  empCode: string;
  empName: string;
  vchDesc: string;
  origVchNo: string;
  origBook: string;
  origYear: string;
  version: string;
  /** What Delete checks before it asks (TR_APR_ISU.cs:6617-6643). */
  lockDate: string;
  userDelete: boolean;
  deleteRefusal: string;
  hiddenVoucherNo?: string;
  lines: Array<Record<string, unknown>>;
}
interface SaveResult {
  vchNo: number;
  voucherNo: string;
  fine: number;
  version: string;
  closedLines?: number;
  emptied?: boolean;
}
interface ListRow {
  vchNo: string;
  vchDate: string | null;
  partyName: string;
  vchDesc: string;
  user: string;
}

/** TR_APR_ISU.cs:8199 (btnExel_Click) and :6713 (BtnPrint_Click) without the print right. */
const PRINT_DENIED = 'You Have No Print Rights.....';

const messageOf = (error: unknown): string =>
  error instanceof ApiError
    ? String(error.body?.message ?? error.body?.detail ?? error.body?.error ?? error.message)
    : error instanceof Error
      ? error.message
      : 'Approval operation failed';

export default function ApprovalVoucherForm({ kind }: { kind: 'issue' | 'return' }) {
  const { del, post, postCommand, put } = useScreenApi();
  const returning = kind === 'return';
  const title = returning ? 'Approval Return' : 'Approval Issue';
  const mainBook = returning ? 'APR RTN' : 'APR ISU';
  const preferredBook = returning ? 'TRR' : 'TUR';
  const route = returning ? '/tour/return' : '/tour';
  const router = useRouter();
  const command = useIdempotencyKey();
  const { coYear } = useBusinessScope();
  const [coBook, setCoBook] = useState('');
  const [voucherNo, setVoucherNo] = useState('');
  const [loadedNo, setLoadedNo] = useState('');
  const [savedNo, setSavedNo] = useState<number | undefined>();
  const [version, setVersion] = useState('');
  const [vchDate, setVchDate] = useState(todayLocal());
  const [vchTime, setVchTime] = useState(() =>
    new Date().toLocaleTimeString('en-GB', { hour12: false }),
  );
  const [partyAc, setPartyAc] = useState('');
  /** The opened voucher as saved, for its WhatsApp link (chkWapp, TR_APR_ISU.cs:6771-6781; X03). */
  const [share, setShare] = useState<WhatsAppShare | null>(null);
  const [partyName, setPartyName] = useState('');
  const [empCode, setEmpCode] = useState('');
  const [empName, setEmpName] = useState('');
  const [vchDesc, setVchDesc] = useState('');
  const [lines, setLines] = useState<ApprovalLine[]>([blankApprovalLine()]);
  /** The hidden number, shown by a double click of the title (lblBook_DoubleClick, TR_APR_ISU.cs:7528-7531). */
  const [hidden, setHidden] = useState({ no: '', shown: false });
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  // BtnSave_Click ends with CLEAR_DATA and BtnPrint_Click (TR_APR_ISU.cs:6430-6445): the copies dialog for the saved voucher.
  const [printMenu, setPrintMenu] = useState<string | null>(null);
  const settingsState = useCompanySettingsState(); // B407: a failed read is said, and Save waits
  const companyValues = settingsState.values;
  const form = returning ? 'Sales/Approval Return' : 'Sales/Tour / Approval Sale';
  const printGate = usePrintGate(form, (text) => setStatus({ kind: 'err', text }));
  const deletes = useVoucherDelete(form, route, coBook);
  const [deleteFacts, setDeleteFacts] = useState({ lockDate: '', userDelete: false, refusal: '' });
  /** The totals the voucher opened with (OldValTot, TR_APR_ISU.cs:5768, :5985). */
  const openedTotal = useRef(0);
  const designFirst = companyFlag(companyValues, 'DESIGN_HELP', 'N');
  // The answer can come after the operator typed: it is weighed against the form as it is then.
  const typedNow = useRef({ loadedNo, empCode });
  typedNow.current = { loadedNo, empCode };
  const entry = useApprovalEntry(route, coBook, (answer) => {
    const { loadedNo: opened, empCode: typed } = typedNow.current;
    if (!opened && !typed) proposeEmployee(answer.employee);
  });
  const proposeEmployee = (employee: typeof entry.employee) => {
    setEmpCode(employee?.empCode ?? '');
    setEmpName(employee?.empName ?? '');
  };
  const [listDialog, setListDialog] = useState<ListRow[] | null>(null);
  const sub = useSubDetail(lines.length);
  const partyBox = useRef<HTMLDivElement>(null);
  const numberBox = useRef<HTMLInputElement>(null);
  const employeeBox = useRef<HTMLDivElement>(null);

  const focusParty = () => partyBox.current?.querySelector<HTMLInputElement>('input')?.focus();
  const source = useApprovalReturnSource({
    coBook,
    partyAc,
    setParty: (code, name) => {
      setPartyAc(code);
      setPartyName(name);
    },
    lines,
    setLines,
    sub,
    setStatus,
    focusParty,
    designFirst,
  });

  const reset = () => {
    // CLEAR_DATA writes the book's next number into Vch No (TR_APR_ISU.cs:5697-5768, B244).
    next.reset(loadedNo ? '' : next.nextNo);
    setLoadedNo('');
    setVersion('');
    setVchDate(todayLocal());
    setVchTime(new Date().toLocaleTimeString('en-GB', { hour12: false }));
    setPartyAc('');
    setPartyName('');
    proposeEmployee(entry.employee);
    setVchDesc('');
    source.reset();
    openedTotal.current = 0;
    setLines([blankApprovalLine()]);
    sub.reset();
    setStatus(null);
  };

  const hydrate = (view: ApprovalView) => {
    setVoucherNo(view.voucherNo);
    setLoadedNo(view.voucherNo);
    setVersion(view.version);
    setVchDate(toIsoDate(view.vchDate || todayLocal()));
    setVchTime(String(view.vchTime || '').slice(0, 8));
    setPartyAc(String(view.partyAc || ''));
    setPartyName(String(view.partyName || ''));
    setEmpCode(String(view.empCode || ''));
    setEmpName(String(view.empName || ''));
    setVchDesc(String(view.vchDesc || ''));
    source.hydrate(view);
    setDeleteFacts({
      lockDate: view.lockDate ?? '',
      userDelete: view.userDelete === true,
      refusal: view.deleteRefusal ?? '',
    });
    const loaded = reopenedApprovalRows(
      (view.lines ?? []).map((line) => ({ ...approvalLineFromApi(line), reopened: 'E' })),
    );
    setShare({
      coName: view.coName,
      party: view.partyName,
      voucherType: title,
      vchNo: view.voucherNo,
      date: formatDesktopDate(view.vchDate),
      amount: loaded
        .reduce((sum, line) => sum + Number(line.netAmount || 0), 0)
        .toLocaleString('en-IN'),
      mobile: view.partyMobile,
    });
    setHidden({ no: String(view.hiddenVoucherNo ?? ''), shown: false });
    openedTotal.current = approvalValueTotal(loaded);
    setLines(loaded.length ? loaded : [blankApprovalLine()]);
    sub.load((view.lines ?? []).map((line) => approvalStonesFromApi(line)));
    setStatus({ kind: 'ok', text: `Loaded voucher ${view.voucherNo}` });
  };

  async function loadVoucher(requested?: string): Promise<boolean> {
    const number = (requested ?? voucherNo).trim();
    if (!number) {
      setStatus({ kind: 'err', text: 'Please Insert VchNo and try' });
      return false;
    }
    if (!requested && next.isNext(number)) return true; // Load on the book's next number is the new entry (B38)
    setBusy(true);
    try {
      hydrate(
        await get<ApprovalView>(
          `${route}/${encodeURIComponent(number)}?coBook=${encodeURIComponent(coBook)}`,
        ),
      );
      return true;
    } catch (error) {
      setStatus({ kind: 'err', text: messageOf(error) });
      return false;
    } finally {
      setBusy(false);
    }
  }

  useVoucherZoom({
    ready: !!coBook,
    book: coBook,
    setBook: setCoBook,
    load: (vchNo) => {
      setVoucherNo(vchNo);
      return loadVoucher(vchNo);
    },
  });

  // B38: Voucher No holds the book's next number, on open and after every save (CLEAR_DATA, TR_APR_ISU.cs).
  const next = useSaleNextNumber(coBook, loadedNo, savedNo, setVoucherNo, 'APR_DATA');
  // tVchNo_KeyDown (TR_APR_ISU.cs:7188-7213): F1 the list, Up the next voucher, Down the previous, Enter opens.
  const numberKeys = useVoucherNumberKeys({
    table: 'APR_DATA',
    book: coBook,
    value: voucherNo,
    open: (vchNo) => {
      setVoucherNo(vchNo);
      return next.isNext(vchNo) ? Promise.resolve(true) : loadVoucher(vchNo);
    },
    fresh: reset,
  });
  // BtnF1_Click (:6906-6933): VchNo, VchDate, PartyName, VchDesc and User of the book's vouchers.
  useEffect(() => {
    if (!numberKeys.listKey || !coBook) return;
    void get<ListRow[]>(`${route}/list?coBook=${encodeURIComponent(coBook)}`)
      .then(setListDialog)
      .catch((error) => setStatus({ kind: 'err', text: messageOf(error) }));
  }, [numberKeys.listKey, coBook, route]);
  /** BtnFirst / BtnLast (:7253-7310) step like Down / Up in the number box. */
  const step = (key: 'ArrowUp' | 'ArrowDown') =>
    numberKeys.onKeyDown({
      key,
      preventDefault: () => undefined,
    } as unknown as KeyboardEvent<HTMLInputElement>);

  const sentRows = lines
    .map((line, index) => ({ line, index }))
    .filter(({ line }) => approvalRowFilled(line));
  const partReturn = useApprovalPartReturn((line) => (sentRows[line - 1]?.index ?? 0) + 1);
  const payload = () => ({
    coBook,
    vchDate,
    partyAc,
    empCode,
    vchDesc,
    ...(loadedNo ? { expectedVersion: version } : {}),
    ...(returning ? source.payload() : {}),
    // Every row that holds something goes to the server: it passes over the rows the desktop save passes over, and names a
    // row with a weight but no item (TR_APR_ISU.cs:6156-6190).
    lines: sentRows.map(({ line, index }) => approvalLineInput(line, sub.inputsFor(index))),
  });

  async function save(event?: React.FormEvent) {
    event?.preventDefault();
    const settingsBlock = companySettingsSaveBlock(settingsState);
    if (settingsBlock) return setStatus({ kind: 'err', text: settingsBlock });
    setBusy(true);
    setStatus(null);
    try {
      const result = await partReturn.save((ack) => {
        const body = { ...payload(), ...ack };
        return loadedNo
          ? put<SaveResult>(`${route}/${encodeURIComponent(loadedNo)}`, body)
          : postCommand<SaveResult>(returning ? '/tour/return' : '/tour/issue', body, command.key);
      });
      if (!result) return;
      if (!loadedNo) command.renew();
      // Opened from a report, the form closes after the save (:6433-6438).
      if (openedByZoom()) return closeZoomed(router);
      const notice = loadedNo ? null : renumberNotice(voucherNo, result.voucherNo, 'changed');
      reset();
      next.clear(Number(result.vchNo));
      setSavedNo(Number(result.vchNo));
      if (result.emptied) {
        setStatus({
          kind: 'ok',
          text: `${title} #${result.vchNo} was saved without rows and is deleted.`,
        });
        return;
      }
      setStatus({
        kind: 'ok',
        text: `Saved — ${title} #${result.vchNo}${notice ? `. ${notice}` : ''}`,
      });
      if (printGate.canPrint) setPrintMenu(result.voucherNo);
      else setStatus({ kind: 'err', text: PRINT_DENIED });
    } catch (error) {
      setStatus({ kind: 'err', text: messageOf(error) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!loadedNo || !version) return;
    // The lock date, the right and the links come before the question (:6617-6643); the route decides again.
    const refused =
      deletes.refusal({
        lockDate: deleteFacts.lockDate,
        vchDate,
        userDelete: deleteFacts.userDelete,
      }) ?? deleteFacts.refusal;
    if (refused) {
      setStatus({ kind: 'err', text: refused });
      return;
    }
    if (!window.confirm(DELETE_QUESTION)) return;
    setBusy(true);
    try {
      await del(
        `${route}/${encodeURIComponent(loadedNo)}?coBook=${encodeURIComponent(coBook)}&expectedVersion=${encodeURIComponent(version)}`,
      );
      reset();
      setStatus({ kind: 'ok', text: 'Delete Success.' });
    } catch (error) {
      setStatus({ kind: 'err', text: deletes.errorText(error) });
    } finally {
      setBusy(false);
    }
  }

  const print = () => {
    if (!loadedNo) return;
    window.open(
      `/api${route}/${encodeURIComponent(loadedNo)}/print?coBook=${encodeURIComponent(coBook)}&format=html`,
      '_blank',
      'noopener,noreferrer',
    );
  };

  /** btnExel_Click (TR_APR_ISU.cs:8194-8290): the voucher's grid as an Excel sheet, behind the print right. */
  async function exportExcel() {
    if (!coBook) return;
    try {
      // The grid on the screen, saved or not (btnExel writes MSG's own rows, :8213-8245).
      const sheet = await post<{ fileName: string; contentType: string; data: string }>(
        `${route}/excel`,
        {
          coBook,
          lines: lines
            .map((line, index) => ({ line, index }))
            .filter(({ line }) => line.itCode.trim())
            .map(({ line, index }) => approvalLineInput(line, sub.inputsFor(index))),
        },
      );
      const bytes = Uint8Array.from(atob(sheet.data), (char) => char.charCodeAt(0));
      const url = URL.createObjectURL(new Blob([bytes], { type: sheet.contentType }));
      const link = document.createElement('a');
      link.href = url;
      link.download = sheet.fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (error) {
      setStatus({
        kind: 'err',
        text: error instanceof ApiError && error.status === 403 ? PRINT_DENIED : messageOf(error),
      });
    }
  }

  const totalPcs = round(approvalColumnTotal(lines, 'pcs'), 3);
  const totalFine = round(
    lines.reduce((sum, line) => sum + approvalFine(line), 0),
    3,
  );
  const totalNet = round(approvalColumnTotal(lines, 'netWt'), 3);
  /** Esc closes a form whose totals did not change; else it leaves the grid for Employee (TR_APR_ISU_KeyDown, :6694-6712). */
  const exit = () => router.back();
  const unchanged = () => approvalValueTotal(lines) === openedTotal.current;
  const onScreenKeyDown = (event: ScreenKeyEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.ctrlKey) return;
    if (document.querySelector('[role="dialog"],[data-lookup-open]') || !unchanged()) return;
    event.preventDefault();
    exit();
  };
  const screenRef = useScreenEscape<HTMLDivElement>(onScreenKeyDown);
  const dayName = vchDate
    ? new Date(`${vchDate}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
    : '';
  const active = lines[sub.activeLine] ?? lines[0]!;
  const fixed = { flex: '0 0 auto' } as const;

  return (
    <div className="desk-form" ref={screenRef} onKeyDown={onScreenKeyDown}>
      <div className="toolbar" style={{ margin: '0 0 4px' }}>
        <h1
          style={{ margin: 0 }}
          onDoubleClick={() => setHidden((current) => ({ ...current, shown: true }))}
        >
          {title}
        </h1>
        {hidden.shown && loadedNo && hidden.no && (
          <span className="muted" data-testid={`approval-${kind}-hidden-no`}>
            Hidden No {hidden.no}
          </span>
        )}
        <span className="spacer" />
        <label style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          Book
          <BookSelect
            value={coBook}
            onChange={setCoBook}
            preferred={preferredBook}
            mainBooks={[mainBook]}
            disabled={!!loadedNo}
          />
        </label>
        <span className="muted">Year {coYear}</span>
      </div>
      <CompanySettingsAlert status={settingsState.status} />
      {status && (
        <div role={status.kind === 'err' ? 'alert' : 'status'} className={`msg ${status.kind}`}>
          {status.text}
        </div>
      )}
      <form onSubmit={save}>
        {partReturn.node}
        <div className="panel" data-testid={`approval-${kind}-header`}>
          <div className="row" style={{ alignItems: 'flex-end', flexWrap: 'nowrap' }}>
            <div className="field" style={fixed}>
              <label>
                Vch No
                <input
                  ref={numberBox}
                  aria-label="Vch No"
                  data-initial-focus
                  value={voucherNo}
                  style={{ width: 80 }}
                  onChange={(e) => setVoucherNo(e.target.value)}
                  onKeyDown={numberKeys.onKeyDown}
                  readOnly={!!loadedNo}
                />
              </label>
            </div>
            <button
              type="button"
              className="ghost"
              title="Voucher list (F1)"
              data-testid={`approval-${kind}-f1`}
              disabled={!coBook}
              onClick={() => {
                numberBox.current?.focus();
                numberKeys.onKeyDown({
                  key: 'F1',
                  preventDefault: () => undefined,
                } as unknown as KeyboardEvent<HTMLInputElement>);
              }}
            >
              F1
            </button>
            <button
              type="button"
              className="ghost"
              tabIndex={-1}
              onClick={() => void loadVoucher()}
              disabled={busy || !coBook}
            >
              Load
            </button>
            <div className="field" style={fixed}>
              <label htmlFor={`approval-${kind}-date`}>Vch Date</label>
              <DesktopDateInput
                id={`approval-${kind}-date`}
                label="Vch Date"
                value={vchDate}
                coYear={coYear}
                bare
                inputRef={numberKeys.dateRef}
                onChange={setVchDate}
                // U259: Enter runs SetDate then {tab} (TR_APR_ISU.cs:7233-7242): Isu No on the return, the party on the issue.
                onAdvance={() => (returning ? source.focusIsu() : focusParty())}
              />
            </div>
            <div className="field" style={fixed}>
              <label>
                Time
                <input
                  aria-label="Vch Time"
                  value={vchTime}
                  readOnly
                  tabIndex={-1}
                  style={{ width: 80 }}
                />
              </label>
            </div>
            <span className="muted" style={{ paddingBottom: 6 }} aria-label="Vch Day">
              {dayName}
            </span>
            {returning && source.header()}
            <VoucherNumberNote note={numberKeys.note} />
          </div>
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field" style={fixed} ref={partyBox}>
              <label>
                Party Code
                {/* tAcCode_KeyDown (TR_APR_ISU.cs:7355-7451): a code AC_MAST does not have, blank included, opens the party help (B141). */}
                <LookupPicker
                  entity="accounts"
                  searchPath={APPROVAL_PARTY_PATH}
                  newAccountGroup="" // TR_APR_ISU.cs:7402-7412: no group from Approval Isu and Rtn
                  value={partyAc}
                  onChange={setPartyAc}
                  onPick={(row) => setPartyName(String(row.name || ''))}
                  ariaLabel="Party Code"
                  resolveTypedCode
                  required
                />
              </label>
            </div>
            <div className="field">
              <label>
                Party Name
                <input value={partyName} readOnly tabIndex={-1} />
              </label>
            </div>
          </div>
        </div>
        <ApprovalGrid
          kind={kind}
          lines={lines}
          setLines={setLines}
          sub={sub}
          disabled={busy}
          columnSetup={entry.columns}
          stoneColumnSetup={entry.stoneColumns}
          tagHelpPath={designFirst ? APPROVAL_TAG_DESIGN_PATH : undefined}
          designHelp={
            coBook
              ? (itCode) =>
                  get<ApprovalDesignRow[]>(
                    `${route}/design-help?${new URLSearchParams({ coBook, itCode }).toString()}`,
                  )
              : undefined
          }
          onEscape={() =>
            unchanged()
              ? exit()
              : employeeBox.current?.querySelector<HTMLInputElement>('input')?.focus()
          }
          onNotice={(text, tone = 'err') => setStatus({ kind: tone, text })}
          onScanTag={returning ? (row, tag) => void source.scanTag(row, tag) : undefined}
          priceTag={
            returning || !coBook
              ? undefined
              : (tag, prior) =>
                  get<ApprovalTagRate>(
                    `${route}/tag-rate?${new URLSearchParams({
                      coBook,
                      tagNo: tag.tagNo,
                      vchSrno: tag.vchSrno,
                      vchDate,
                      rateType: prior.rateType,
                      rowMrp: prior.mrp || '0',
                      partyAc,
                    }).toString()}`,
                  )
          }
          image={
            <ApprovalImagePanel
              route={route}
              coBook={coBook}
              tagNo={active.tagNo}
              vchSrno={active.vchSrno}
              designNo={active.designNo}
              designImageId={active.designImageId}
            />
          }
        />
        {/* Esc from the grid goes to Employee, then Vch Desc, then Save (TR_APR_ISU.cs:7467-7512). */}
        <div className="panel">
          <div className="row" style={{ alignItems: 'flex-end' }}>
            <div className="field" style={fixed} ref={employeeBox}>
              <label>
                Employee Code
                {/* tEmpCode_KeyDown (TR_APR_ISU.cs:7467-7502): a code EMP_MAST does not have, blank included, opens the employee help (B141). */}
                <LookupPicker
                  entity="employees"
                  value={empCode}
                  onChange={setEmpCode}
                  onPick={(row) => setEmpName(String(row.name || ''))}
                  ariaLabel="Employee Code"
                  resolveTypedCode
                  required
                />
              </label>
            </div>
            <div className="field">
              <label>
                Employee Name
                <input value={empName} readOnly tabIndex={-1} />
              </label>
            </div>
            <div className="field" style={{ flex: 2 }}>
              <label>
                Vch Desc
                <input
                  aria-label="Vch Desc"
                  value={vchDesc}
                  maxLength={200} // tVchDesc, TR_APR_ISU.cs:2244
                  onChange={(e) => setVchDesc(e.target.value)}
                />
              </label>
            </div>
          </div>
        </div>
        <ActionBar
          lead={
            <>
              <label>
                Total Pcs
                <input
                  aria-label="Total Pcs"
                  value={totalPcs}
                  readOnly
                  tabIndex={-1}
                  style={{ width: 70 }}
                />
              </label>
              <span>
                Net {totalNet.toLocaleString('en-IN')} g ·{' '}
                <b>Fine {totalFine.toLocaleString('en-IN')} g</b>
              </span>
              <button
                type="button"
                className="ghost"
                title="Previous voucher"
                data-testid={`approval-${kind}-previous`}
                onClick={() => step('ArrowDown')}
                disabled={!coBook}
              >
                ◀
              </button>
              <button
                type="button"
                className="ghost"
                title="Next voucher"
                data-testid={`approval-${kind}-next`}
                onClick={() => step('ArrowUp')}
                disabled={!coBook}
              >
                ▶
              </button>
              <button
                type="button"
                data-testid={`approval-${kind}-excel`}
                className="ghost"
                onClick={() => void exportExcel()}
                disabled={!coBook}
              >
                Exel
              </button>
            </>
          }
          print={
            <>
              <button
                type="button"
                data-testid={`approval-${kind}-print`}
                data-mnemonic="print"
                className="ghost"
                onClick={print}
                disabled={!loadedNo}
              >
                <u>P</u>rint
              </button>
              {loadedNo && share && printGate.canPrint && <WhatsAppShareLink share={share} />}
            </>
          }
          saveTestId={`approval-${kind}-save`}
          saveLabel={loadedNo ? `Update #${loadedNo}` : 'Save'}
          // An opened voucher whose rows were all taken off can be saved: that deletes it (:6101-6142).
          saveDisabled={busy || !coBook || (!loadedNo && !lines.some(approvalRowFilled))}
          saving={busy}
          cancelTestId={`approval-${kind}-new`}
          onCancel={reset}
          deleteTestId={`approval-${kind}-delete`}
          onDelete={() => void remove()}
          deleteDisabled={!loadedNo}
          onExit={exit}
        />
      </form>
      {listDialog && (
        <ApprovalHelpDialog
          title={`${title} Vouchers`}
          testId={`approval-${kind}-list`}
          startAtLast
          rows={listDialog}
          rowKey={(r) => r.vchNo}
          onClose={() => {
            setListDialog(null);
            numberBox.current?.focus();
          }}
          onPick={(row) => {
            setListDialog(null);
            reset();
            setVoucherNo(row.vchNo);
            void loadVoucher(row.vchNo).then((ok) => {
              if (ok) numberKeys.dateRef.current?.focus();
            });
          }}
          columns={[
            { key: 'vch', label: 'Vch No', value: (r) => r.vchNo },
            { key: 'date', label: 'Vch Date', value: (r) => formatDesktopDate(r.vchDate) },
            { key: 'party', label: 'Party Name', value: (r) => r.partyName },
            { key: 'desc', label: 'Vch Desc', value: (r) => r.vchDesc },
            { key: 'user', label: 'User', value: (r) => r.user },
          ]}
        />
      )}
      {printMenu && (
        <SaleReturnPrintMenu
          duplicate={companyFlag(companyValues, 'DUP_PRINT', 'N')}
          onPrint={(copy) =>
            printGate.open(
              `/api${route}/${encodeURIComponent(printMenu)}/print?coBook=${encodeURIComponent(coBook)}&format=html${copy ? `&copy=${copy}` : ''}`,
            )
          }
          onExit={() => {
            setPrintMenu(null);
            numberBox.current?.focus();
          }}
        />
      )}
      {source.dialog}
    </div>
  );
}
