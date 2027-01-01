'use client';
import { keptScreen } from '../../../../components/KeptScreens';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { get, ApiError } from '../../../../lib/api';
import { useScreenApi } from '../../../../lib/screenApi';
import { useIdempotencyKey } from '../../../../lib/idempotencyKey';
import { useScreenEscape, type ScreenKeyEvent } from '../../../../lib/screenEscape';
import { fetchCanDelete, useFormRights } from '../../../../lib/formRights';
import type { GridColumnSetup } from '../../../../lib/gridColumnSetup';
import { OPENING_AMOUNT_ID, emptyCellRefusal } from './billGridKeys';
import { HeadBox } from './HeadBox';
import { BillGrid } from './BillGrid';
import {
  BILL_COLUMNS,
  asBill,
  billTotals,
  blankBill,
  fixed,
  isBlank,
  n,
  type Bill,
  type BillRow,
} from './bills';
import { openingTable } from './openingList';
import { PartyCodeBox } from './PartyCodeBox';
import { useOpeningContra } from './useOpeningContra';
import { useOpeningCursor } from './useOpeningCursor';
import { ActionBar } from '../../../../components/ActionBar';

/**
 * Party Opening (desktop TR_AC_OPBL). One opening per party: the amount, gold fine and silver fine, each Cr or Dr
 * (the combos default to Cr, TR_AC_OPBL.cs:2232-2239). Save rewrites the party's opening and its ledger legs; the list
 * on the right is the desktop's opening list by balance type (:2299-2311): Sr., AcGr, Account Name, Dr Balance and Cr
 * Balance, then a blank row, `Total :` and `Differenc :` (:2327-2417, `openingList.ts`, U207). Picking a party or a list
 * row reloads it. On a clean screen the first bill row's date is the day before the year starts (:1656, :1847).
 *
 * The form opens with the cursor in Party Code (:2248). Enter on a code that exists reads the party (DISPLAY_DATA) and
 * enters the bill grid (:3015-3030), in the locked code of a loaded opening too, where it reads the party again and drops
 * what was typed since (:2959-3030); a party chosen from the help list is loaded and the cursor stays in Party Code
 * (:3007-3014), as it does after a row of the opening list (:3250-3256). A loaded opening locks the code (:2621-2622,
 * B110), and Save, Delete and Cancel clear the screen (CLEAR_DATA, :2474-2524). The tab order is the desktop's: Party
 * Code, the bill grid, the three heads, the buttons (TabIndex 0-8, :1229-1455), so the grid sits under the code.
 */
type CrDr = 'C' | 'D';
interface Opening {
  acCode: string;
  acName: string | null;
  exists: boolean;
  amount: number;
  sign: CrDr;
  gold: number;
  goldSign: CrDr;
  silver: number;
  silverSign: CrDr;
  bills: BillRow[];
  billDate: string | null;
  version?: string;
}
interface Form {
  amount: string;
  sign: CrDr;
  gold: string;
  goldSign: CrDr;
  silver: string;
  silverSign: CrDr;
}
type BalanceType = 'amount' | 'gold' | 'silver';
interface ListRow {
  acCode: string;
  acName: string | null;
  group: string | null;
  cr: number;
  dr: number;
}
interface OpeningList {
  rows: ListRow[];
  totalCr: number;
  totalDr: number;
  /** The day before the year's opening date: the first bill row's VchDate on a clean screen (:1656, :1847). */
  billDate: string | null;
  /** The bill grid's column setup (COL_MAST AC_OPBL). */
  columns?: GridColumnSetup[];
}

const EMPTY: Form = { amount: '', sign: 'C', gold: '', goldSign: 'C', silver: '', silverSign: 'C' };
const DELETE_CONFIRM = 'Are You Sure To Delete This Record now?'; // TR_AC_OPBL.cs:2870
const SAVED = 'Data Are Saved.'; // :2830
const DELETED = 'Delete Success.'; // :2879

const asForm = (o: Opening): Form =>
  o.exists
    ? {
        amount: o.amount ? o.amount.toFixed(2) : '',
        sign: o.sign,
        gold: o.gold ? o.gold.toFixed(3) : '',
        goldSign: o.goldSign,
        silver: o.silver ? o.silver.toFixed(3) : '',
        silverSign: o.silverSign,
      }
    : EMPTY;
const SELECT_ACCOUNT = 'Please Select Account Details.'; // TR_AC_OPBL.cs:2824-2827
const NO_RIGHTS = 'You Have No Rights.....'; // TR_AC_OPBL.cs:2649, :2864
const NO_PRINT_RIGHTS = 'You Have No Print Rights.....'; // TR_AC_OPBL.cs:2631-2634
const messageOf = (e: unknown) =>
  e instanceof ApiError
    ? e.status === 403
      ? NO_RIGHTS
      : e.body?.message || e.body?.detail || e.body?.error || e.message
    : 'failed';
const places = (t: BalanceType) => (t === 'amount' ? 2 : 3);

function SignSelect({
  label,
  value,
  onChange,
  disabled,
  onEnter,
}: {
  label: string;
  value: CrDr;
  onChange: (v: CrDr) => void;
  disabled?: boolean;
  /** U268: where Enter goes (cboAmt / cboGold send Tab, cboSilver focuses Save: TR_AC_OPBL.cs:3152-3181). */
  onEnter: () => void;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value as CrDr)}
      onKeyDown={(e) => {
        if (e.key !== 'Enter' || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
        e.preventDefault();
        onEnter();
      }}
    >
      <option value="C">Cr</option>
      <option value="D">Dr</option>
    </select>
  );
}

function PartyOpeningPage() {
  const { del, postCommand } = useScreenApi();
  const command = useIdempotencyKey();
  const [acCode, setAcCode] = useState('');
  const [loaded, setLoaded] = useState<Opening | null>(null);
  const [form, setForm] = useState<Form>(EMPTY);
  const [balanceType, setBalanceType] = useState<BalanceType>('amount');
  const [list, setList] = useState<OpeningList | null>(null);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [bills, setBills] = useState<Bill[]>([blankBill()]);
  const { partyBox, billsBox, toParty, toGrid } = useOpeningCursor();
  const router = useRouter();
  useOpeningContra((text) => setMsg({ kind: 'err', text }));
  const { canPrint } = useFormRights('Cash / Bank/Account Opening Bal');
  const saveRef = useRef<HTMLButtonElement>(null);
  const [billDate, setBillDate] = useState('');
  const filledBills = bills.filter((b) => !isBlank(b));
  const totals = billTotals(filledBills);
  const fromBills = filledBills.length > 0;
  // The boxes stay typable beside bill rows (POP-023). MSG_TOT_FILL (:1945-1980) writes the rows' totals into them whenever
  // the grid changes and again at the save (:2675), so what is typed over them stands until then.
  const billKey = JSON.stringify([totals.amount, totals.goldFine, totals.silverFine]);
  const [over, setOver] = useState<{ key: string; values: Partial<Form> }>({ key: '', values: {} });
  const typedOver = fromBills && over.key === billKey ? over.values : {};
  const signOf = (v: number): CrDr => (v < 0 ? 'D' : 'C');
  const head: Form = fromBills
    ? {
        ...form,
        amount: fixed(Math.abs(totals.amount), 2),
        sign: signOf(totals.amount),
        gold: fixed(Math.abs(totals.goldFine), 3),
        goldSign: signOf(totals.goldFine),
        silver: fixed(Math.abs(totals.silverFine), 3),
        silverSign: signOf(totals.silverFine),
        ...typedOver,
      }
    : form;

  const loadList = useCallback(async (type: BalanceType) => {
    try {
      setList(await get<OpeningList>(`/ac-opbl?balanceType=${type}`));
    } catch (e) {
      setMsg({ kind: 'err', text: messageOf(e) });
    }
  }, []);
  useEffect(() => {
    void loadList(balanceType);
  }, [balanceType, loadList]);
  // A clean screen's first bill row carries the day before the year starts (MSG_CLEAR :1656, CommPassAdd :1847), the date
  // a loaded opening's rows already show; it is read with the list, so it is there before any party is chosen.
  const listDate = list?.billDate ?? '';
  useEffect(() => {
    if (!listDate) return;
    setBillDate((date) => date || listDate);
    setBills((rows) =>
      rows.length === 1 && isBlank(rows[0]!) && !rows[0]!.vchDate
        ? [{ ...rows[0]!, vchDate: listDate }]
        : rows,
    );
  }, [listDate]);

  // `moveCursor` puts the cursor once the opening shows: in the bill grid after Enter on the code (:3015-3030), in Party Code
  // after a party chosen from the help list (:3007-3014) or a row of the opening list (MSG_AC_DoubleClick, :3250-3256).
  // The code changes with the opening, once the read has worked. A failed read leaves the party that is on the screen with
  // its own code, so a Save cannot write that opening under the party that was asked for.
  const open = useCallback(async (code: string, moveCursor: () => void) => {
    const ac = code.trim();
    if (!ac) return;
    setBusy(true);
    try {
      const o = await get<Opening>(`/ac-opbl/${encodeURIComponent(ac)}`);
      setAcCode(ac);
      setLoaded(o);
      setForm(asForm(o));
      const date = o.billDate ?? '';
      setBillDate(date);
      setBills([...(o.bills ?? []).map(asBill), blankBill(date)]);
      moveCursor();
    } catch (e) {
      setMsg({ kind: 'err', text: messageOf(e) });
    } finally {
      setBusy(false);
    }
  }, []);

  // CLEAR_DATA (:2474-2524): blank boxes, the three combos on Cr, one blank bill row, the cursor in Party Code.
  const clear = (date = billDate) => {
    setAcCode('');
    setLoaded(null);
    setForm(EMPTY);
    setBillDate(date);
    setBills([blankBill(date)]);
    toParty();
  };
  const set = <K extends keyof Form>(k: K, v: Form[K]) =>
    fromBills
      ? setOver({ key: billKey, values: { ...typedOver, [k]: v } })
      : setForm((f) => ({ ...f, [k]: v }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    // The desktop reaches Save only past Enter on these cells (TEXT_ENTRY_KeyDown, :3061-3073).
    for (const b of filledBills) {
      const refusal = emptyCellRefusal('itType', b.itType) ?? emptyCellRefusal('sign', b.sign);
      if (refusal) return setMsg({ kind: 'err', text: refusal });
    }
    setBusy(true);
    try {
      const saved = await postCommand<Opening>(
        '/ac-opbl',
        {
          acCode: acCode.trim(),
          // The opening this screen read: one that someone else changed since is not overwritten.
          ...(loaded?.version && loaded.acCode === acCode.trim()
            ? { expectedVersion: loaded.version }
            : {}),
          amount: form.amount,
          sign: form.sign,
          gold: form.gold,
          goldSign: form.goldSign,
          silver: form.silver,
          silverSign: form.silverSign,
          bills: filledBills.map((b) => {
            const row: Record<string, string | number | null> = {};
            for (const c of BILL_COLUMNS)
              row[c.field] =
                c.num !== undefined
                  ? n(b[c.field])
                  : c.field === 'vchDate'
                    ? b.vchDate || null
                    : b[c.field];
            return row;
          }),
        },
        command.key,
      );
      // TR_AC_OPBL.cs:2830-2831: "Data Are Saved." and then CLEAR_DATA (B110: the web kept the saved opening loaded).
      clear(saved.billDate ?? billDate);
      setMsg({ kind: 'ok', text: SAVED });
      command.renew();
      await loadList(balanceType);
    } catch (e) {
      setMsg({ kind: 'err', text: messageOf(e) });
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    // BtnDelete_Click (:2820-2828): the right, then the party, then the question.
    if (!(await fetchCanDelete('Cash / Bank/Account Opening Bal')))
      return setMsg({ kind: 'err', text: NO_RIGHTS });
    if (!acCode.trim()) return setMsg({ kind: 'err', text: SELECT_ACCOUNT });
    if (!window.confirm(DELETE_CONFIRM)) return;
    setMsg(null);
    setBusy(true);
    try {
      const opened = loaded?.acCode === acCode.trim() ? (loaded.version ?? '') : '';
      await del(
        `/ac-opbl/${encodeURIComponent(acCode.trim())}?expectedVersion=${encodeURIComponent(opened)}`,
      );
      clear();
      setMsg({ kind: 'ok', text: DELETED });
      await loadList(balanceType);
    } catch (e) {
      setMsg({ kind: 'err', text: messageOf(e) });
    } finally {
      setBusy(false);
    }
  }

  // TR_AC_OPBL.cs:2918-2944: Esc closes the form when nothing changed since it was loaded (OldValTot == NewValTot);
  // otherwise it leaves the grid and puts the focus on Save.
  const dirtyRef = useRef(false);
  dirtyRef.current =
    JSON.stringify(form) !== JSON.stringify(loaded ? asForm(loaded) : EMPTY) ||
    JSON.stringify(filledBills) !==
      JSON.stringify((loaded?.bills ?? []).map(asBill).filter((b) => !isBlank(b)));
  function onScreenKeyDown(event: ScreenKeyEvent) {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    // Esc that closes a native dropdown or a lookup list must not also close the screen.
    if ((event.target as HTMLElement).closest?.('select, [data-lookup-open]')) return;
    if (document.querySelector('[data-lookup-open]')) return;
    event.preventDefault();
    if (!dirtyRef.current) return router.back();
    saveRef.current?.focus();
  }
  const screenRef = useScreenEscape<HTMLDivElement>(onScreenKeyDown);

  return (
    <div className="desk-form" ref={screenRef} onKeyDown={onScreenKeyDown}>
      <h1>Party Opening</h1>
      {msg && (
        <div className={`msg ${msg.kind}`} role={msg.kind === 'err' ? 'alert' : 'status'}>
          {msg.text}
        </div>
      )}
      <section className="panel" aria-label="Party">
        <div className="row">
          <div ref={partyBox} className="field" style={{ flex: 'none', width: 280 }}>
            <label>Party Code</label>
            <PartyCodeBox
              value={acCode}
              locked={!!loaded?.exists}
              onChange={(v) => setAcCode(v.toUpperCase().replace(/'/g, ''))}
              onPick={(r, from) => void open(String(r.code), from === 'typed' ? toGrid : toParty)}
              onEnterLocked={() => void open(acCode, toGrid)}
            />
          </div>
          {/* tAcName, beside the code without a caption: filled with the opening (TR_AC_OPBL.cs:1214-1219, :2968, :3009). */}
          <input
            aria-label="Party Name"
            value={loaded?.acCode === acCode.trim() ? (loaded.acName ?? '') : ''}
            readOnly
            tabIndex={-1}
            style={{ width: 350, background: 'var(--muted-bg,#f3f4f6)' }}
          />
        </div>
      </section>
      <BillGrid
        bills={bills}
        setBills={setBills}
        billDate={billDate}
        totals={totals}
        boxRef={billsBox}
        columnSetup={list?.columns ?? []}
        refuse={(text) => setMsg({ kind: 'err', text })}
      />
      <div className="row partyop-foot">
        <form
          className="panel"
          style={{ flex: 1 }}
          onSubmit={save}
          aria-label="Party Opening editor"
        >
          {filledBills.length > 0 && (
            <div className="muted" style={{ marginBottom: 6 }}>
              Save puts the total of the bill rows above in these boxes.
            </div>
          )}
          <div className="row">
            <div className="field">
              <label htmlFor={OPENING_AMOUNT_ID}>Opening Amount</label>
              <HeadBox
                id={OPENING_AMOUNT_ID}
                places={2}
                value={head.amount}
                onChange={(v) => set('amount', v)}
                next="Opening Amount Cr or Dr"
              />
            </div>
            <div className="field">
              <label>&nbsp;</label>
              <SignSelect
                label="Opening Amount Cr or Dr"
                value={head.sign}
                onChange={(v) => set('sign', v)}
                onEnter={() => document.getElementById('opening-gold')?.focus()}
              />
            </div>
          </div>
          <div className="row">
            <div className="field">
              <label htmlFor="opening-gold">Opening Gold Fine</label>
              <HeadBox
                id="opening-gold"
                places={3}
                value={head.gold}
                onChange={(v) => set('gold', v)}
                next="Opening Gold Fine Cr or Dr"
              />
            </div>
            <div className="field">
              <label>&nbsp;</label>
              <SignSelect
                label="Opening Gold Fine Cr or Dr"
                value={head.goldSign}
                onChange={(v) => set('goldSign', v)}
                onEnter={() => document.getElementById('opening-silver')?.focus()}
              />
            </div>
          </div>
          <div className="row">
            <div className="field">
              <label htmlFor="opening-silver">Opening Silver Fine</label>
              <HeadBox
                id="opening-silver"
                places={3}
                value={head.silver}
                onChange={(v) => set('silver', v)}
                next="Opening Silver Fine Cr or Dr"
              />
            </div>
            <div className="field">
              <label>&nbsp;</label>
              <SignSelect
                label="Opening Silver Fine Cr or Dr"
                value={head.silverSign}
                onChange={(v) => set('silverSign', v)}
                onEnter={() => saveRef.current?.focus()}
              />
            </div>
          </div>
          {/* BtnPrint_Click (TR_AC_OPBL.cs:2629-2635) only checks the Print right: it prints nothing. */}
          <ActionBar
            busy={busy}
            saving={busy}
            saveRef={saveRef}
            onPrint={() => {
              if (!canPrint) setMsg({ kind: 'err', text: NO_PRINT_RIGHTS });
            }}
            onCancel={() => {
              setMsg(null);
              clear();
            }}
            onDelete={() => void remove()}
            onExit={() => router.back()}
          />
        </form>

        <section className="panel" style={{ flex: 1 }} aria-label="Opening list">
          <div className="row">
            <div className="field">
              <label htmlFor="opening-balance-type">Balance Type</label>
              <select
                id="opening-balance-type"
                value={balanceType}
                onChange={(e) => setBalanceType(e.target.value as BalanceType)}
              >
                <option value="amount">Amount</option>
                <option value="gold">Gold</option>
                <option value="silver">Silver</option>
              </select>
            </div>
          </div>
          {/* MSG_AC (:2327-2339): Sr., AcGr, Account Name, Dr Balance, Cr Balance; the account code is its hidden column. */}
          <table className="grid" data-testid="opening-list">
            <thead>
              <tr>
                <th>Sr.</th>
                <th>AcGr</th>
                <th>Account Name</th>
                <th className="num">Dr Balance</th>
                <th className="num">Cr Balance</th>
              </tr>
            </thead>
            <tbody>
              {openingTable(
                list?.rows ?? [],
                { cr: list?.totalCr ?? 0, dr: list?.totalDr ?? 0 },
                places(balanceType),
              ).map((row) => (
                <tr
                  key={row.key}
                  data-kind={row.kind}
                  data-ac-code={row.acCode}
                  onClick={row.acCode ? () => void open(row.acCode!, toParty) : undefined}
                  style={row.acCode ? { cursor: 'pointer' } : undefined}
                  aria-selected={row.acCode ? row.acCode === acCode : undefined}
                >
                  <td>{row.sr}</td>
                  <td>{row.group}</td>
                  <td>{row.name}</td>
                  <td className="num">{row.dr}</td>
                  <td className="num">{row.cr}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      </div>
    </div>
  );
}

export default keptScreen(
  { href: '/txn/ac-opbl', label: 'Party Opening', api: '/ac-opbl' },
  PartyOpeningPage,
);
