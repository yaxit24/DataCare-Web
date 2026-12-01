'use client';
import { cashGridTotals, toIsoDate } from '@datacare/core';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { postCommand, put, get, del, getDownload, ApiError } from '../lib/api';
import { useIdempotencyKey } from '../lib/idempotencyKey';
import { financeMainBooks, initialFinanceMode } from '../lib/financeBooks';
import { BookSelect, type ScopeBook } from './BookSelect';
import { VoucherList } from './VoucherList';
import { useVoucherNumberKeys, VoucherNumberNote } from './VoucherNumberKeys';
import { neighbourPath, type NeighbourVoucher } from '../lib/voucherNumberKeys';
import { LookupPicker } from './LookupPicker';
import { PartyBalance } from './PartyBalance';
import { RateTicker } from './RateTicker';
import { useGridKeyboard } from './GridKeyboard';
import { todayLocal } from '../lib/localDate';
import { openDocument } from '../lib/openDocument';
import { useTenantFeature } from './BusinessScope';
import { CashBankGrid, mblank, type MLine } from './CashBankGrid';
import { CashBankF1List, type CashBankF1Row } from './CashBankF1List';

// The copy label of a voucher print (TR_CASH.cs:3283-3300: MsPrintDup CUSTOMER COPY, MsPrintOg ACCOUNT COPY).
const PRINT_COPIES = ['', 'CUSTOMER COPY', 'ACCOUNT COPY'] as const;
const nn = (v: string) => Number(v || 0);

export default function PaymentForm({ kind }: { kind: 'receipt' | 'payment' }) {
  const ep = kind === 'receipt' ? '/receipts' : '/payments';
  const title = kind === 'receipt' ? 'Receipt' : 'Payment';
  // N52: one key per draft; a retried save of the same draft replays instead of posting twice.
  const command = useIdempotencyKey();
  const [partyAc, setPartyAc] = useState('');
  const [partyName, setPartyName] = useState('');
  const [amount, setAmount] = useState('');
  const [mode, setMode] = useState('cash');
  // CARD/UPI are a web extension behind the tenant's plan flag (default on); off, the modes are the desktop TR_CASH
  // book's own cash or bank (TR_CASH.cs:1743-1797). A loaded voucher saved by card/UPI still shows its mode.
  const cardUpiFeature = useTenantFeature('cashBankCardUpi');
  const cardUpiShown = cardUpiFeature || mode === 'card' || mode === 'upi';
  // The configured book the voucher is numbered and posted in. The desktop fixes it before the form
  // opens (CurBookHelp by MAIN_BOOK). Without it every save was refused with HTTP 400
  // (PARITY-EVALUATION-2026-09-28 D1).
  const [coBook, setCoBook] = useState('');
  const [books, setBooks] = useState<ScopeBook[]>([]);
  // With both a desktop book of the menu's family and the generic web book on offer, the desktop book is the menu's
  // (MDI_FORM.cs:8052-8099 CurBookHelp by MAIN_BOOK). Runs after BookSelect's own pick, which leaves two books unpicked.
  const ownFamily = financeMainBooks(kind, mode)[0];
  useEffect(() => {
    if (!books.length || books.some((b) => b.CO_BOOK === coBook)) return;
    const own = books.find(
      (b) =>
        String(b.MAIN_BOOK ?? '')
          .trim()
          .toUpperCase() === ownFamily,
    );
    if (own) setCoBook(own.CO_BOOK);
  }, [books, coBook, ownFamily]);
  // TR_CASH saves the operator's voucher date (mVchDate, TR_CASH.cs:3021). The form had no date field,
  // so every receipt and payment was dated the moment it was saved.
  const [vchDate, setVchDate] = useState(() => todayLocal());
  const mainBooks = financeMainBooks(kind, mode);
  useEffect(() => {
    setMode(initialFinanceMode(window.location.search));
  }, []);
  const [bankAc, setBankAc] = useState('');
  const [chqNo, setChqNo] = useState('');
  const [chqPrintName, setChqPrintName] = useState('');
  const [pan, setPan] = useState('');
  const [kasar, setKasar] = useState('');
  const [empCode, setEmpCode] = useState('');
  const [cardCommissionPct, setCardCommissionPct] = useState('');
  const [bankName, setBankName] = useState('');
  const [upiId, setUpiId] = useState('');
  const [multi, setMulti] = useState(false);
  const [mlines, setMlines] = useState<MLine[]>([mblank()]);
  // The grid row whose Chq Ac Name / Bank Name boxes are shown (TR_CASH MSG_RowColChange, :3718-3726).
  const [activeRow, setActiveRow] = useState(0);
  // The number the next save takes: the desktop shows it in the Voucher No box (CLEAR_DATA, B38).
  const [nextNo, setNextNo] = useState('');
  // CASH_DATA.IT_DESC of a single-party voucher: the row's Remark (TR_CASH.cs:3040, grid column 9).
  const [narration, setNarration] = useState('');
  const [printCopy, setPrintCopy] = useState<(typeof PRINT_COPIES)[number]>('');
  // The bank book layout shows the cheque, clearing date and charges cells (TR_CASH.cs:1754-1772).
  const bankLayout = mode !== 'cash';
  // P1-5: mounted once here so both /txn/payment and /txn/receipt honour the keyboard contract.
  // Only the multi-line mode renders a grid; the single-party mode has no rows to navigate.
  const handleGridKey = useGridKeyboard({
    rowCount: mlines.length,
    onAppendRow: () => setMlines((rows) => [...rows, mblank()]),
    onRemoveRow: (row) => {
      setMlines((rows) =>
        rows.length === 1 ? [mblank()] : rows.filter((_, index) => index !== row),
      );
      return true;
    },
    onEscape: () => {},
  });
  const [res, setRes] = useState<{ vchNo: number; total?: number; coBook: string } | null>(null);
  const [f1, setF1] = useState<CashBankF1Row[] | null>(null);
  // G101: TR_CASH prints the voucher straight after every save (TR_CASH.cs:3098-3104); the print shows in the page.
  const [printDoc, setPrintDoc] = useState('');
  const [printNote, setPrintNote] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [loadedVch, setLoadedVch] = useState('');
  const [voucherLookup, setVoucherLookup] = useState('');
  // TR_CASH MSG_TOT_FILL (TR_CASH.cs:1832-1859): Σ Amount "0.00", Σ Kasar "0.000".
  const mTotals = cashGridTotals(
    mlines.map((l) => ({ account: l.partyAc, amount: l.amount, kasar: l.kasar })),
  );

  useEffect(() => {
    if (!coBook || loadedVch) return;
    let live = true;
    get<NeighbourVoucher>(neighbourPath('CASH_DATA', coBook, '', 'previous'))
      .then((a) => {
        if (live)
          setNextNo(a.action === 'open' ? String(Number(a.vchNo) + 1).padStart(5, '0') : '00001');
      })
      .catch(() => {
        if (live) setNextNo('');
      });
    return () => {
      live = false;
    };
  }, [coBook, loadedVch, res?.vchNo]);

  function resetForm() {
    setVoucherLookup('');
    setLoadedVch('');
    setPartyAc('');
    setPartyName('');
    setAmount('');
    setKasar('');
    setChqNo('');
    setChqPrintName('');
    setNarration('');
    setBankName('');
    setMlines([mblank()]);
    setActiveRow(0);
    setEmpCode('');
    setRes(null);
    setErr('');
    setPrintDoc('');
    setPrintNote('');
    setF1(null);
  }

  async function loadVoucher(vchNo: string): Promise<boolean> {
    setErr('');
    setRes(null);
    try {
      const d = await get<any>(
        `${ep}/${encodeURIComponent(vchNo)}?coBook=${encodeURIComponent(coBook)}`,
      );
      setLoadedVch(vchNo);
      // TR_CASH DISPLAY_DATA refills the grid from every CASH_DATA row (TR_CASH.cs:2742-2834).
      const rows: any[] = Array.isArray(d.lines) ? d.lines : [];
      setMulti(rows.length > 1);
      if (rows.length)
        setMlines(
          rows.map((l) => ({
            partyAc: String(l.partyAc ?? ''),
            partyName: String(l.partyName ?? ''),
            amount: String(l.amount ?? ''),
            kasar: Number(l.kasar ?? 0) ? String(l.kasar) : '',
            itDesc: String(l.itDesc ?? ''),
            chqNo: String(l.chqNo ?? ''),
            clrDate: l.clrDate ? toIsoDate(l.clrDate) : '',
            charges: Number(l.bankCharges ?? 0) ? String(l.bankCharges) : '',
            chqPrintName: String(l.chqPrintName ?? ''),
            bankName: String(l.bankName ?? ''),
          })),
        );
      setActiveRow(0);
      setPartyAc(String(d.partyAc ?? d.acCode ?? ''));
      setPartyName(String(d.partyName ?? d.acName ?? ''));
      setAmount(String(d.amount ?? d.recAmt ?? d.totAmt ?? ''));
      setMode(String(d.mode ?? 'cash'));
      setBankAc(String(d.bankAc ?? ''));
      setChqNo(String(d.chqNo ?? ''));
      setChqPrintName(String(d.chqPrintName ?? ''));
      setBankName(String(d.bankName ?? ''));
      setNarration(String(rows[0]?.itDesc ?? d.description ?? ''));
      setKasar(Number(d.kasar ?? 0) ? String(d.kasar) : '');
      setEmpCode(String(d.empCode ?? ''));
      setVchDate(toIsoDate(d.vchDate ?? todayLocal()));
      setVoucherLookup(vchNo);
      return true;
    } catch (e) {
      setErr(e instanceof ApiError ? e.body?.error || e.message : 'failed to load');
      return false;
    }
  }

  // N172 (G179): the voucher number box's F1, Up, Down and Enter (TR_CASH tVchNo_KeyDown).
  const numberKeys = useVoucherNumberKeys({
    // TR_CASH keeps receipts AND payments in CASH_DATA (TR_CASH.cs:3005); the list also shows a payment saved earlier.
    table: 'CASH_DATA',
    book: coBook,
    value: voucherLookup,
    open: (vchNo) => loadVoucher(vchNo),
    fresh: resetForm,
  });

  // B107: F1 in the voucher number box opens the TR_CASH help, one line per CASH_DATA row (TR_CASH.cs:3406-3434).
  useEffect(() => {
    if (!numberKeys.listKey || !coBook) return;
    void get<CashBankF1Row[]>(`${ep}/list?coBook=${encodeURIComponent(coBook)}`)
      .then(setF1)
      .catch((e) => setErr(e instanceof ApiError ? e.body?.message || e.message : 'failed'));
  }, [numberKeys.listKey, coBook, ep]);

  /** BtnPrint_Click after a save (TR_CASH.cs:3103, :3251-3256): needs the print right ("You Have No Print Rights....."). */
  async function printVoucher(book: string, vch: string) {
    setPrintDoc('');
    setPrintNote('');
    try {
      const { blob } = await getDownload(voucherHref(book, vch).replace(/^\/api/, ''));
      setPrintDoc(await blob.text());
    } catch (e) {
      setPrintNote(
        e instanceof ApiError && e.status === 403
          ? 'You Have No Print Rights.....'
          : 'print failed',
      );
    }
  }

  async function removeVoucher() {
    if (!loadedVch || !window.confirm(`Delete ${title} #${loadedVch}?`)) return;
    setBusy(true);
    setErr('');
    try {
      await del(`${ep}/${encodeURIComponent(loadedVch)}`, { coBook });
      resetForm();
      setRes(null);
    } catch (e) {
      setErr(e instanceof ApiError ? e.body?.error || e.message : 'delete failed');
    } finally {
      setBusy(false);
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr('');
    setRes(null);
    if (!coBook) {
      setErr('select the configured book first');
      return;
    }
    setBusy(true);
    try {
      if (multi) {
        const lines = mlines
          // TR_CASH.cs:3014 saves a row with an account and Amount + Kasar not zero.
          .filter((l) => l.partyAc.trim() && nn(l.amount) + nn(l.kasar) !== 0)
          .map((l) => ({
            partyAc: l.partyAc.trim(),
            partyName: l.partyName || undefined,
            amount: nn(l.amount),
            kasar: l.kasar ? nn(l.kasar) : undefined,
            itDesc: l.itDesc || undefined,
            // The bank grid's own cells (TR_CASH.cs:3028-3045). An edit replaces the grid, so every cell goes back.
            ...(bankLayout
              ? {
                  chqNo: l.chqNo.trim(),
                  clrDate: l.clrDate || undefined,
                  bankCharges: nn(l.charges),
                  chqPrintName: l.chqPrintName.trim(),
                  bankName: l.bankName.trim(),
                }
              : {}),
          }));
        if (!lines.length) {
          setErr('add at least one line (party + amount)');
          return;
        }
        const multiBody = {
          coBook,
          vchDate,
          mode,
          bankAc: bankAc || undefined,
          empCode: empCode || undefined,
          lines,
        };
        // Save in edit mode rewrites the whole grid (TR_CASH.cs:2995-3069); a new voucher is a POST.
        const r = loadedVch
          ? await put<{ vchNo: number; total?: number }>(
              `${ep}/multi/${encodeURIComponent(loadedVch)}`,
              multiBody,
            )
          : await postCommand<{ vchNo: number; total?: number }>(
              `${ep}/multi`,
              multiBody,
              command.key,
            );
        if (!loadedVch) {
          command.renew();
          setMlines([mblank()]);
        } else setLoadedVch(String(r.vchNo).padStart(5, '0'));
        setRes({ ...r, coBook });
        void printVoucher(coBook, String(r.vchNo).padStart(5, '0'));
      } else {
        const singleBody = {
          coBook,
          vchDate,
          partyAc,
          partyName: partyName || undefined,
          amount: Number(amount),
          mode,
          bankAc: bankAc || undefined,
          chqNo: chqNo || undefined,
          pan: pan || undefined,
          kasar: kasar ? Number(kasar) : undefined,
          empCode: empCode || undefined,
          itDesc: narration,
          // The cheque's payee and the bank box (TR_CASH.cs:3041-3044); the saved voucher's cheque print reads them.
          ...(mode === 'cheque'
            ? {
                chqPrintName: chqPrintName.trim() || undefined,
                bankName: bankName.trim() || undefined,
              }
            : {}),
          ...(kind === 'receipt' && mode === 'card'
            ? {
                cardCommissionPct: cardCommissionPct ? Number(cardCommissionPct) : undefined,
                bankName: bankName || undefined,
              }
            : {}),
          ...(kind === 'receipt' && mode === 'upi'
            ? { upiId: upiId || undefined, bankName: bankName || undefined }
            : {}),
        };
        const r = loadedVch
          ? await put<{ vchNo: number; total?: number }>(
              `${ep}/${encodeURIComponent(loadedVch)}`,
              singleBody,
            )
          : await postCommand<{ vchNo: number; total?: number }>(ep, singleBody, command.key);
        if (!loadedVch) command.renew();
        setRes({ ...r, coBook });
        void printVoucher(coBook, String(r.vchNo).padStart(5, '0'));
        if (!loadedVch) {
          // Clear the entry inputs for the next voucher but KEEP `res` so the
          // "Saved — Voucher #N" confirmation stays visible (resetForm() nulls res).
          setPartyAc('');
          setPartyName('');
          setAmount('');
          setKasar('');
          setChqNo('');
          setNarration('');
        } else setLoadedVch(String(r.vchNo).padStart(5, '0'));
      }
    } catch (e) {
      // `detail` carries the database reason behind an `invalid-data` refusal (txn.ts run()).
      setErr(
        e instanceof ApiError
          ? e.body?.message || e.body?.detail || e.body?.error || e.message
          : 'failed',
      );
    } finally {
      setBusy(false);
    }
  }

  // B106: the desktop menu opens its own CASH/BANK book (MDI_FORM.cs:8052-8099) and posts to its slot 1
  // (Ac_Ledr.cs:565-610). A configured desktop book is chosen before the web's generic RECEIPT/PAYMENT book, and
  // only the generic book asks which bank account the money moves through.
  const selectedMain = String(books.find((b) => b.CO_BOOK === coBook)?.MAIN_BOOK ?? '')
    .trim()
    .toUpperCase();
  const desktopBook =
    selectedMain !== '' && selectedMain !== 'RECEIPT' && selectedMain !== 'PAYMENT';
  const bankNeeded = mode !== 'cash' && !desktopBook;
  // The voucher print, with the copy label the operator chose (TR_CASH.cs:3283-3300), and the voucher's cheques
  // (ChqPrint<book>, :3641-3697).
  const voucherHref = (book: string, vch: string) =>
    `/api/finance/${kind}-voucher?coBook=${encodeURIComponent(book)}&vchNo=${encodeURIComponent(vch)}&format=html${
      printCopy ? `&copy=${encodeURIComponent(printCopy)}` : ''
    }`;
  const chequesHref = (book: string, vch: string) =>
    `/api/finance/cheque-print?coBook=${encodeURIComponent(book)}&vchNo=${encodeURIComponent(vch)}`;

  return (
    <div>
      <h1>
        {title}{' '}
        <label style={{ fontSize: 13, fontWeight: 400, marginLeft: 12 }}>
          <input type="checkbox" checked={multi} onChange={(e) => setMulti(e.target.checked)} />{' '}
          Multi-line
        </label>
      </h1>
      <RateTicker />
      {!multi && <PartyBalance acCode={partyAc} />}
      <form className="panel" onSubmit={submit}>
        <div className="row">
          <div className="field">
            <label>Voucher No</label>
            <input
              aria-label="Voucher No"
              value={voucherLookup}
              onChange={(e) => setVoucherLookup(e.target.value)}
              onKeyDown={numberKeys.onKeyDown}
              placeholder={nextNo || '00001'}
              style={{ width: 90 }}
            />
            <VoucherNumberNote note={numberKeys.note} />
          </div>
          <div className="field">
            <label>Mode</label>
            <select aria-label="Mode" value={mode} onChange={(e) => setMode(e.target.value)}>
              <option value="cash">CASH</option>
              <option value="bank">BANK</option>
              {cardUpiShown && <option value="card">CARD</option>}
              {cardUpiShown && <option value="upi">UPI</option>}
              <option value="cheque">CHEQUE</option>
            </select>
          </div>
          <div className="field">
            <label>Book</label>
            <BookSelect
              value={coBook}
              onChange={setCoBook}
              mainBooks={mainBooks}
              onBooks={setBooks}
            />
          </div>
          <div className="field">
            <label>Date</label>
            <input
              type="date"
              aria-label="Voucher date"
              ref={numberKeys.dateRef}
              value={vchDate}
              onChange={(e) => setVchDate(e.target.value)}
              required
            />
          </div>
          {bankNeeded && (
            <div className="field">
              <label>Bank AC</label>
              <LookupPicker
                entity="accounts"
                value={bankAc}
                onChange={setBankAc}
                ariaLabel="Bank account"
              />
            </div>
          )}
          {mode === 'cheque' && !multi && (
            <>
              <div className="field">
                <label>Cheque No</label>
                <input value={chqNo} onChange={(e) => setChqNo(e.target.value)} />
              </div>
              <div className="field" style={{ minWidth: 260 }}>
                <label>Chq Ac Name</label>
                <input
                  value={chqPrintName}
                  onChange={(e) => setChqPrintName(e.target.value)}
                  placeholder="name to print on cheque"
                />
              </div>
              <div className="field">
                <label>Bank Name</label>
                <input
                  aria-label="Bank Name"
                  value={bankName}
                  maxLength={50}
                  onChange={(e) => setBankName(e.target.value)}
                />
              </div>
            </>
          )}
          <div className="field">
            <label>Employee</label>
            <LookupPicker entity="employees" value={empCode} onChange={setEmpCode} />
          </div>
          {!multi && (
            <>
              <div className="field">
                <label>Party (AC_CODE)</label>
                <LookupPicker
                  entity="accounts"
                  value={partyAc}
                  onChange={setPartyAc}
                  ariaLabel="Party account"
                  resolveTypedCode
                  // B127: Enter on a blank AcCode opens the party help (TEXT_ENTRY_KeyDown col 1, TR_CASH.cs:2216-2249).
                  required
                  onPick={(r) => {
                    const name = String(r.name || '');
                    setPartyName(name);
                    if (!chqPrintName.trim()) setChqPrintName(name);
                  }}
                />
              </div>
              <div className="field">
                <label>Party Name</label>
                <input value={partyName} onChange={(e) => setPartyName(e.target.value)} />
              </div>
              <div className="field">
                <label>Amount</label>
                <input
                  aria-label="Amount"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  required={!multi}
                />
              </div>
              {kind === 'receipt' && mode === 'card' && (
                <>
                  <div className="field">
                    <label>Card commission %</label>
                    <input
                      value={cardCommissionPct}
                      onChange={(e) => setCardCommissionPct(e.target.value)}
                    />
                  </div>
                  <div className="field">
                    <label>Acquiring bank</label>
                    <input value={bankName} onChange={(e) => setBankName(e.target.value)} />
                  </div>
                </>
              )}
              {kind === 'receipt' && mode === 'upi' && (
                <>
                  <div className="field">
                    <label>UPI txn / VPA</label>
                    <input value={upiId} onChange={(e) => setUpiId(e.target.value)} />
                  </div>
                  <div className="field">
                    <label>UPI handle</label>
                    <input value={bankName} onChange={(e) => setBankName(e.target.value)} />
                  </div>
                </>
              )}
              <div className="field" style={{ minWidth: 240 }}>
                <label>Narration</label>
                <input
                  aria-label="Narration"
                  value={narration}
                  onChange={(e) => setNarration(e.target.value)}
                />
              </div>
              <div className="field">
                <label>PAN (if &gt; cash limit)</label>
                <input value={pan} onChange={(e) => setPan(e.target.value)} />
              </div>
              <div className="field">
                <label>Kasar ₹ (write-off)</label>
                <input
                  aria-label="Kasar ₹ (write-off)"
                  value={kasar}
                  onChange={(e) => setKasar(e.target.value)}
                />
              </div>
            </>
          )}
        </div>

        {multi && (
          <>
            <CashBankGrid
              lines={mlines}
              setLines={setMlines}
              bank={bankLayout}
              totals={mTotals}
              activeRow={activeRow}
              onActiveRow={setActiveRow}
              onKeyDown={handleGridKey}
            />
            <button
              type="button"
              className="ghost"
              style={{ marginTop: 8 }}
              onClick={() => setMlines((ls) => [...ls, mblank()])}
            >
              + Add line
            </button>
          </>
        )}
        <div className="toolbar" style={{ marginTop: 10 }}>
          <label className="muted" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            Print copy
            <select
              aria-label="Print copy"
              value={printCopy}
              onChange={(e) => setPrintCopy(e.target.value as (typeof PRINT_COPIES)[number])}
            >
              <option value="">Plain</option>
              <option value="CUSTOMER COPY">Customer copy</option>
              <option value="ACCOUNT COPY">Account copy</option>
            </select>
          </label>
          <span className="spacer" />
          {loadedVch && (
            <>
              <button
                type="button"
                className="ghost"
                onClick={() => openDocument(voucherHref(coBook, loadedVch))}
              >
                Print Voucher
              </button>
              {kind === 'payment' && bankLayout && (
                <button
                  type="button"
                  className="ghost"
                  onClick={() => openDocument(chequesHref(coBook, loadedVch))}
                >
                  Print Cheques
                </button>
              )}
              <button type="button" onClick={resetForm} disabled={busy}>
                New
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => void removeVoucher()}
                disabled={busy}
              >
                Delete
              </button>
            </>
          )}
          <button className="primary" data-save-mnemonic disabled={busy || !coBook}>
            {busy ? 'Saving…' : loadedVch ? `Update #${loadedVch}` : `Save ${title}`}
          </button>
        </div>
      </form>
      {err && <div className="msg err">{err}</div>}
      {res && (
        <div className="panel">
          <div className="msg ok">
            Saved — Voucher #{res.vchNo}
            {res.total != null ? ` · total ₹${Number(res.total).toLocaleString('en-IN')}` : ''}
          </div>
          <div className="toolbar" style={{ marginTop: 6 }}>
            <button
              type="button"
              className="ghost"
              onClick={() => openDocument(voucherHref(res.coBook, String(res.vchNo)))}
            >
              View {title} Voucher
            </button>
            {kind === 'payment' && bankLayout && (
              <button
                type="button"
                className="ghost"
                onClick={() => openDocument(chequesHref(res.coBook, String(res.vchNo)))}
              >
                Print Cheques
              </button>
            )}
            {mode === 'cheque' && (
              <Link
                className="ghost"
                href={`/txn/cheque-print?payee=${encodeURIComponent((chqPrintName || partyName).trim())}&amount=${encodeURIComponent(String(amount || res.total || ''))}&chqNo=${encodeURIComponent(chqNo.trim())}&acPayee=true`}
              >
                Cheque Print
              </Link>
            )}
          </div>
        </div>
      )}
      {printNote && <div className="msg err">{printNote}</div>}
      {printDoc && (
        <div className="panel">
          <iframe
            title={`${title} voucher print`}
            srcDoc={printDoc}
            style={{ width: '100%', height: 360, border: '1px solid #ccc' }}
          />
        </div>
      )}
      {f1 && (
        <CashBankF1List
          rows={f1}
          onClose={() => setF1(null)}
          onLoad={(vchNo) => {
            setF1(null);
            void loadVoucher(vchNo).then((ok) => ok && numberKeys.dateRef.current?.focus());
          }}
        />
      )}
      {coBook && (
        <VoucherList
          table="CASH_DATA"
          book={coBook}
          deleteBase={ep}
          onLoad={(vchNo) => void loadVoucher(vchNo)}
          printHref={(v) => voucherHref(coBook, v)}
          reloadKey={res?.vchNo}
        />
      )}
    </div>
  );
}
