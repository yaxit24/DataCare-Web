'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { formatDesktopDate, round, toIsoDate } from '@datacare/core';
import { ApiError, del, get, post, postCommand, put } from '../lib/api';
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
  approvalStonesFromApi,
  blankApprovalLine,
  type ApprovalExtendedField,
  type ApprovalLine,
  type ApprovalTagRate,
} from './ApprovalGrid';
import { ApprovalHelpDialog } from './ApprovalHelpDialog';
import { ApprovalImagePanel } from './ApprovalImagePanel';
import { useApprovalReturnSource } from './ApprovalReturnSource';
import { useSaleNextNumber } from '../lib/useSaleNextNumber';
import { useVoucherNumberKeys, VoucherNumberNote } from './VoucherNumberKeys';
import { useVoucherZoom } from '../lib/voucherZoom';
import { SaleReturnPrintMenu } from './SaleReturnPrintMenu';
import { companyFlag, useCompanySettings } from '../lib/companySettings';
import { usePrintGate } from '../lib/formRights';
import { ActionBar } from './ActionBar';

interface ApprovalView {
  voucherNo: string;
  vchDate: string;
  vchTime: string;
  partyAc: string;
  partyName: string;
  empCode: string;
  empName: string;
  vchDesc: string;
  origVchNo: string;
  origBook: string;
  origYear: string;
  version: string;
  lines: Array<Record<string, unknown>>;
}
interface SaveResult {
  vchNo: number;
  voucherNo: string;
  fine: number;
  version: string;
  closedLines?: number;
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

export default function ApprovalVoucherForm({
  kind,
  extendedFields,
}: {
  kind: 'issue' | 'return';
  extendedFields: ApprovalExtendedField[];
}) {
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
  const [partyName, setPartyName] = useState('');
  const [empCode, setEmpCode] = useState('');
  const [empName, setEmpName] = useState('');
  const [vchDesc, setVchDesc] = useState('');
  const [lines, setLines] = useState<ApprovalLine[]>([blankApprovalLine()]);
  const [fullGrid, setFullGrid] = useState(false);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  // BtnSave_Click ends with CLEAR_DATA and BtnPrint_Click (TR_APR_ISU.cs:6430-6445): the copies dialog for the saved voucher.
  const [printMenu, setPrintMenu] = useState<string | null>(null);
  const companyValues = useCompanySettings();
  const printGate = usePrintGate(
    returning ? 'Sales/Approval Return' : 'Sales/Tour / Approval Sale',
    (text) => setStatus({ kind: 'err', text }),
  );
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
    setEmpCode('');
    setEmpName('');
    setVchDesc('');
    source.reset();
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
    const loaded = (view.lines ?? []).map((line) => approvalLineFromApi(line));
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

  const payload = () => ({
    coBook,
    vchDate,
    partyAc,
    empCode,
    vchDesc,
    ...(loadedNo ? { expectedVersion: version } : {}),
    ...(returning ? source.payload() : {}),
    lines: lines
      .map((line, index) => ({ line, index }))
      .filter(({ line }) => line.itCode.trim())
      .map(({ line, index }) => approvalLineInput(line, sub.inputsFor(index))),
  });

  async function save(event?: React.FormEvent) {
    event?.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      const result = loadedNo
        ? await put<SaveResult>(`${route}/${encodeURIComponent(loadedNo)}`, payload())
        : await postCommand<SaveResult>(
            returning ? '/tour/return' : '/tour/issue',
            payload(),
            command.key,
          );
      if (!loadedNo) command.renew();
      reset();
      next.clear(Number(result.vchNo));
      setSavedNo(Number(result.vchNo));
      setStatus({ kind: 'ok', text: `Saved — ${title} #${result.vchNo}` });
      if (printGate.canPrint) setPrintMenu(result.voucherNo);
      else setStatus({ kind: 'err', text: PRINT_DENIED });
    } catch (error) {
      setStatus({ kind: 'err', text: messageOf(error) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!loadedNo || !version || !window.confirm('Are You Sure To Delete This Voucher now?'))
      return;
    setBusy(true);
    try {
      await del(
        `${route}/${encodeURIComponent(loadedNo)}?coBook=${encodeURIComponent(coBook)}&expectedVersion=${encodeURIComponent(version)}`,
      );
      reset();
      setStatus({ kind: 'ok', text: 'Delete Success.' });
    } catch (error) {
      setStatus({ kind: 'err', text: messageOf(error) });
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

  const totalPcs = round(
    // U261: a trailing empty line (default Pcs 1) is not a row; the desktop totals only the filled rows.
    lines.reduce(
      (sum, line) => sum + (line.tagNo.trim() || line.itCode.trim() ? Number(line.pcs || 0) : 0),
      0,
    ),
    3,
  );
  const totalFine = round(
    lines.reduce((sum, line) => sum + approvalFine(line), 0),
    3,
  );
  const totalNet = round(
    lines.reduce((sum, line) => sum + Number(line.netWt || 0), 0),
    3,
  );
  const dayName = vchDate
    ? new Date(`${vchDate}T00:00:00`).toLocaleDateString('en-US', { weekday: 'long' })
    : '';
  const active = lines[sub.activeLine] ?? lines[0]!;
  const fixed = { flex: '0 0 auto' } as const;

  return (
    <div className="desk-form">
      <div className="toolbar" style={{ margin: '0 0 4px' }}>
        <h1 style={{ margin: 0 }}>{title}</h1>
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
      {status && (
        <div role={status.kind === 'err' ? 'alert' : 'status'} className={`msg ${status.kind}`}>
          {status.text}
        </div>
      )}
      <form onSubmit={save}>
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
                onChange={(iso) => iso && setVchDate(iso)}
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
        <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <ApprovalGrid
              kind={kind}
              lines={lines}
              setLines={setLines}
              full={fullGrid}
              setFull={setFullGrid}
              extended={extendedFields}
              sub={sub}
              disabled={busy}
              onEscape={() =>
                employeeBox.current?.querySelector<HTMLInputElement>('input')?.focus()
              }
              onNotice={(text) => setStatus({ kind: 'err', text })}
              onScanTag={
                returning && !loadedNo ? (row, tag) => void source.scanTag(row, tag) : undefined
              }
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
                        }).toString()}`,
                      )
              }
            />
          </div>
          <ApprovalImagePanel
            route={route}
            coBook={coBook}
            tagNo={active.tagNo}
            vchSrno={active.vchSrno}
            designNo={active.designNo}
            designImageId={active.designImageId}
          />
        </div>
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
          }
          saveTestId={`approval-${kind}-save`}
          saveLabel={loadedNo ? `Update #${loadedNo}` : 'Save'}
          saveDisabled={busy || !coBook || !lines.some((line) => line.itCode.trim())}
          saving={busy}
          cancelTestId={`approval-${kind}-new`}
          onCancel={reset}
          deleteTestId={`approval-${kind}-delete`}
          onDelete={() => void remove()}
          deleteDisabled={!loadedNo}
          onExit={() => router.back()}
        />
      </form>
      {listDialog && (
        <ApprovalHelpDialog
          title={`${title} Vouchers`}
          testId={`approval-${kind}-list`}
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
