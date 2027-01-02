'use client';
import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent } from 'react';
import { flushSync } from 'react-dom';
import { useRouter } from 'next/navigation';
import { get, post, put, del, ApiError } from '../../../../lib/api';
import { abandonEntries } from '../../../../lib/keptScreens';
import { useBusinessScope } from '../../../../components/BusinessScope';
import { DesktopDateInput } from '../../../../components/DesktopDateInput';
import {
  COMPANY_SECTIONS,
  companyEnterAction,
  companyFieldId,
  companyFieldKey,
  companyTabStep,
} from '../../../../lib/companyMasterKeys';
import { HelpDialog } from '../../../../components/HelpDialog';
import { companyTakenMessage } from '../../../../lib/companyTaken';
import { datesOfYear, newCompanyForm, openYear } from '../../../../lib/newCompany';
import { todayLocal } from '../../../../lib/localDate';
import { CompanyResetPanel } from '../../../../components/CompanyResetPanel';
import { SaleNewAddressQuestion } from '../../../../components/SaleNewAddress';
import { companyOnOpen, newCompanyQuestion } from '../../../../lib/newCompanyQuestion';
import { ActionBar } from '../../../../components/ActionBar';
import { useScreenEscape, type ScreenKeyEvent } from '../../../../lib/screenEscape';
import type { HelpColumn } from '../../../../lib/msHelp';

// MS_COMPANY.cs:5882-5980,6074-6189. Integration credentials hidden by the desktop are not identity inputs: F1 or a
// double-click on the name opens them there (GroupBox1 e-invoice portal and ASP logins, pnlUae client secret,
// :6502-6521,7411-7421); the web keeps them off this screen, so F1 on the name does nothing here.
// Keyboard (lib/companyMasterKeys.ts): Enter walks the desktop order across the Company/Tax/Bank Detail sections
// to Save; Ctrl+O unlocks Company Type and disables Save until Enter there or on RTGS No (:6471-6476,6737-6746,
// 7279-7290); Ctrl+R opens the Reset Company panel for the shown company (:6477-6480; admins only).
// The captions are the desktop labels (NextDm MS_COMPANY.cs:4182-4921, e.g. Label11 "IFSC CODE" :4687 over tRtgsNo).
const fields: [string, string, number][] = [
  ['CO_NAME', 'Co Name', 50],
  ['CO_ADD1', 'Address1', 50],
  ['CO_ADD2', 'Address2', 50],
  ['CO_ADD3', 'Address3', 50],
  ['CO_COUNTRY', 'Country', 25],
  ['CO_STATE_CODE', 'State Code', 2],
  ['CO_STATE', 'State', 25],
  ['CO_CITY', 'City', 25],
  ['CO_PIN', 'Pin Code', 10],
  ['CO_PHONE', 'Phone No', 15],
  ['CO_PHONE2', 'Phone No2', 15],
  ['CO_MOBILE', 'Mobile No', 15],
  ['CO_MOBILE2', 'Mobile No2', 15],
  ['CO_MAIL', 'Email', 50],
  ['CO_JUD', 'Jurisdiction', 30],
  ['CO_GST_NO', 'Gst No', 15],
  ['CO_CSTNO', 'Cst No', 30],
  ['CO_PAN_NO', 'Pan No', 30],
  ['DHIRAN_NO', 'Dhiran No', 30],
  ['BANK_NAME', 'Bank Name', 50],
  ['BANK_AREA', 'Branch Name', 40],
  ['BANK_AC_NO', 'Bank AcNo', 30],
  ['BANK_RTGS_NO', 'IFSC CODE', 30],
  ['CO_TYPE', 'Co Type', 1],
];
const selects: [string, string, string[]][] = [
  ['REP_ADD_TYPE', 'Report Hader', ['Company', 'Location', 'Both']],
  ['WORK_TYPE', 'Work Type', ['Retail', 'WhSales']],
  ['METAL_TYPE', 'Metal Type', ['Gold', 'Silver', 'Other']],
];
// rpt_xml/Company.xml:88-153 page-header texts, in their left-to-right order, over the :190-250 detail fields.
const printColumns = ['CO_CODE', 'CO_NAME', 'CO_ADD1', 'CO_ADD2', 'CO_STATE', 'CO_CITY'];
type StateRow = { STATE_CODE: string; STATE_NAME: string; STATE_SHORT: string | null };
// tStateCode_KeyDown's help (MS_COMPANY.cs:7062-7080): widths 300, 100, 100.
const STATE_HELP: HelpColumn[] = [
  { key: 'STATE_NAME', name: 'StateL', width: 300 },
  { key: 'STATE_CODE', name: 'CodeL', width: 100 },
  { key: 'STATE_SHORT', name: 'ShortL', width: 100 },
];
const blank = (): Record<string, string> => ({
  CO_CODE: '',
  ...Object.fromEntries(fields.map(([key]) => [key, ''])),
  REP_ADD_TYPE: 'C',
  WORK_TYPE: 'R',
  METAL_TYPE: 'G',
});
const hydrate = (row: Record<string, string>) => {
  // lockDate belongs to the Lock Date box, not to the identity that Save sends back.
  const { lockDate: _lockDate, ...identity } = row;
  return {
    ...blank(),
    ...Object.fromEntries(Object.entries(identity).map(([key, value]) => [key, value ?? ''])),
    REP_ADD_TYPE: row.REP_ADD_TYPE || 'C',
    WORK_TYPE: row.WORK_TYPE || 'R',
    METAL_TYPE: row.METAL_TYPE || 'G',
  };
};
const errorText = (e: unknown) =>
  e instanceof ApiError
    ? String(e.body?.message || e.body?.error || e.message)
    : String((e as Error).message);
export default function CompanyPage() {
  const router = useRouter();
  const { coCode, coYear } = useBusinessScope();
  const [companies, setCompanies] = useState<{ CO_CODE: string; CO_NAME: string }[]>([]);
  /** The question before a new company in a shop that has one (lib/newCompanyQuestion.ts). */
  const [ask, setAsk] = useState<string | null>(null);
  const [form, setForm] = useState(blank);
  const [search, setSearch] = useState('');
  const [mode, setMode] = useState<'view' | 'new' | 'edit'>('view');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [states, setStates] = useState<StateRow[]>([]);
  const [stateHelp, setStateHelp] = useState(false);
  const [source, setSource] = useState('');
  const [importAllParties, setImportAllParties] = useState(true);
  const [year, setYear] = useState('');
  const [opDate, setOpDate] = useState('');
  const [clDate, setClDate] = useState('');
  const [printRows, setPrintRows] = useState<Record<string, string>[] | null>(null);
  // tCoType starts disabled (:4253) and nothing disables it again; Ctrl+O also disables Save (:6471-6476).
  const [coTypeOpen, setCoTypeOpen] = useState(false);
  const [saveLocked, setSaveLocked] = useState(false);
  const [resetOpen, setResetOpen] = useState(false);
  const [lockOpen, setLockOpen] = useState(false);
  // The Lock Date box (ISO, '' until its text is a real date). `lockTyped` holds the same value for the Enter that
  // commits the text and saves in one handler, before the next render.
  const [lockDate, setLockDate] = useState('');
  const lockTyped = useRef('');
  const saveRef = useRef<HTMLButtonElement>(null);
  const listBox = useRef<HTMLTableElement>(null);
  const searchBox = useRef<HTMLInputElement>(null);
  const printNow = useRef<HTMLButtonElement>(null);
  /** TabMenu (MS_COMPANY.cs:4051-4069): Company Detail, Tax Detail and Bank Detail are three tabs (CMP-019). */
  const [tab, setTab] = useState(0);
  /** The cursor goes to a box of another tab as SelectNextTab does (:6512, :6600): its tab opens first. */
  const focusField = (key: string) => {
    const at = COMPANY_SECTIONS.findIndex((section) => section.keys.includes(key));
    if (at >= 0 || key === 'CO_CODE' || key === 'OLD') flushSync(() => setTab(Math.max(at, 0)));
    document.getElementById(companyFieldId(key))?.focus();
  };
  const load = async () => {
    const list = await get<{ CO_CODE: string; CO_NAME: string }[]>('/context/companies');
    setCompanies(list);
    return list;
  };
  const open = async (code: string) => {
    setForm(hydrate(await get(`/company-identity/${encodeURIComponent(code)}`)));
    // DISPLAY_DATA leaves the boxes open for typing (:5759-5846; CMP-005).
    setMode('edit');
  };
  /** The dates follow the year; a year in another form leaves them to the operator. */
  const typeYear = (value: string) => {
    const dates = datesOfYear(value);
    setYear(value);
    setOpDate(dates.opDate);
    setClDate(dates.clDate);
  };
  /**
   * CLEAR_DATA (NextDm MS_COMPANY.cs:5633-5700): every box blank, Report Hader Company, Work Type Retail, Metal Type
   * Gold, and Co Code the next one after the highest CO_MAST code (`Format(max + 1, "00")`, "01" when there is none);
   * the API counts a deleted company's code too (D38). State Code 24 and State Gujarat are filled (owner decision,
   * 31 Dec, O5; lib/newCompany.ts). The desktop runs it on open (Load ends with BtnCancel_Click and the cursor in Co
   * Name, :5627-5628) and on Cancel (:6641-6650), so the form stands ready for a new company; a company of the list
   * opens with a click (MSG_DoubleClick, :6294-6299) and can be typed in at once.
   */
  const startNew = (list: { CO_CODE: string }[]) => {
    // The list gives the code at once, as the desktop's New does; the API's answer (which also counts a deleted
    // company's code) replaces it unless the box has changed in the meantime, so the boxes never wait for it.
    const codes = list.map((c) => Number(c.CO_CODE)).filter((n) => Number.isFinite(n));
    const local = String(codes.length ? Math.max(...codes) + 1 : 1).padStart(2, '0');
    setForm(newCompanyForm(blank(), local));
    setSource('');
    setImportAllParties(true);
    // Year Create opens on the April to March year of today (MS_YEAR.cs:1033-1047).
    const firstYear = openYear(todayLocal());
    setYear(firstYear);
    setOpDate(datesOfYear(firstYear).opDate);
    setClDate(datesOfYear(firstYear).clDate);
    setTab(0); // CLEAR_DATA: TabMenu.SelectedTab = Tab1 (:5684).
    setMode('new');
    void get<{ code: string }>('/company-identity/next-code')
      .then(({ code }) =>
        setForm((current) => (current.CO_CODE === local ? { ...current, CO_CODE: code } : current)),
      )
      .catch(() => undefined);
  };
  useEffect(() => {
    void get<StateRow[]>('/company-identity/states')
      .then(setStates)
      .catch((e) => setMessage(errorText(e)));
    // The Company view right is answered by the company read (MDI_FORM.cs:7032-7049 "You Have No Rights....."); only
    // then does the form open, on a new company (U273).
    void load()
      .then(async (list) => {
        await get(`/company-identity/${encodeURIComponent(coCode)}`);
        // G503: the sign-up's "Add your address" opens the company that is open (lib/newCompanyQuestion.ts).
        if (companyOnOpen(window.location.search) === 'current') await open(coCode);
        else startNew(list);
      })
      .catch((e) => setMessage(errorText(e)));
  }, [coCode]);
  const act = async (fn: () => Promise<void>) => {
    setBusy(true);
    setMessage('');
    try {
      await fn();
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  };
  const saveNow = () =>
    act(async () => {
      const { version, ...identity } = form;
      const payload = {
        ...identity,
        ...(mode === 'edit'
          ? { expectedVersion: version }
          : {
              sourceCoCode: source,
              importAllParties,
              firstYear: {
                coYear: year,
                opDate: opDate || undefined,
                clDate: clDate || undefined,
              },
            }),
      };
      const saved =
        mode === 'new'
          ? await post<Record<string, string>>('/company-identity', payload)
          : await put<Record<string, string>>('/company-identity', payload);
      // CLEAR_DATA after the save (:6063-6072): an empty form for a new company, the cursor in Co Name (:5704).
      if (saved.CO_CODE) startNew(await load());
      nameAfterClear.current = true;
      setMessage('Data Are Saved.');
    });
  // The boxes are disabled while `busy`, so the cursor goes in with the render that frees them.
  const nameAfterClear = useRef(false);
  useEffect(() => {
    if (busy || !nameAfterClear.current) return;
    nameAfterClear.current = false;
    focusField('CO_NAME');
  }, [busy]);
  /** MSG_DoubleClick and MSG_KeyDown (:6277-6282, :6294-6299): the company opens with the cursor in Co Name. */
  const pick = (code: string) =>
    void act(async () => {
      await open(code);
      setTab(0); // Co Name is on the first tab, which must show before it can take the cursor.
      nameAfterClear.current = true;
    });
  const setLock = (iso: string) => {
    lockTyped.current = iso;
    setLockDate(iso);
  };
  // mLockDate_KeyDown (MS_COMPANY.cs:7253-7270): after SetDate accepts the text, UPDATE CO_SET SET LOCK_DATE and say
  // "Lock Date Is Set...". The focus stays in the box, as in the desktop (nothing in the handler moves it).
  const saveLock = () => {
    const iso = lockTyped.current;
    if (!iso || busy) return;
    void act(async () => {
      const out = await put<{ lockDate: string; message: string }>('/company-identity/lock-date', {
        lockDate: iso,
      });
      setLock(out.lockDate);
      setMessage(out.message);
    });
  };
  const change = (key: string, value: string) =>
    setForm((f) => ({ ...f, [key]: value.toUpperCase() }));
  const editable = mode !== 'view' && !busy;
  useEffect(() => {
    // MS_COMPANY_KeyDown (:6451-6481), the form-level Ctrl chords.
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || event.repeat) return;
      const key = event.key.toLowerCase();
      if (key === 'o') {
        event.preventDefault();
        flushSync(() => {
          setSaveLocked(true);
          setCoTypeOpen(true);
        });
        focusField('CO_TYPE');
      } else if (key === 'r') {
        event.preventDefault();
        setResetOpen(true);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);
  // MS_COMPANY_Validated (:5877-5897) and tCoName_Validating (:6604-6624): a used code or name is said at the box.
  const takenAt = (key: string) => companyTakenMessage(key, mode, form, companies);
  const onIdentityBlur = (event: FocusEvent<HTMLElement>) => {
    const key = companyFieldKey((event.target as HTMLElement).id);
    const taken = key && editable ? takenAt(key) : null;
    if (taken) setMessage(taken);
  };
  const onIdentityKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    const key = companyFieldKey((event.target as HTMLElement).id);
    if (!key) return;
    if (event.key === 'F1' && key === 'CO_NAME') {
      event.preventDefault(); // the credential panels stay hidden (header note)
      return;
    }
    if (event.key !== 'Enter' || event.ctrlKey || event.altKey || event.shiftKey || event.metaKey)
      return;
    const action = companyEnterAction({
      key,
      mode,
      values: form,
      hasOld: mode === 'new',
      stateName: (code) => states.find((s) => s.STATE_CODE === code)?.STATE_NAME,
    });
    if (action.kind === 'none') return;
    event.preventDefault();
    const taken = action.kind === 'focus' && mode !== 'view' && takenAt(key);
    if (taken) {
      setMessage(taken);
      (event.target as HTMLInputElement).select();
      return;
    }
    if (action.kind === 'state-help') {
      if (editable) setStateHelp(true);
      return;
    }
    if (action.kind === 'stay') {
      if (action.message) setMessage(action.message);
    } else if (action.kind === 'focus') {
      if (action.state !== undefined) change('CO_STATE', action.state);
      focusField(action.key);
    } else {
      flushSync(() => setSaveLocked(false));
      saveRef.current?.focus();
    }
  };
  const textField = (key: string) => {
    const [, label, max] = fields.find(([name]) => name === key)!;
    return (
      <div className="field" data-box={key} key={key}>
        {/* One caption, State, stands before both boxes (Label4, MS_COMPANY.cs:4296-4300). */}
        <label htmlFor={`company-${key}`}>{key === 'CO_STATE_CODE' ? 'State' : label}</label>
        <input
          id={`company-${key}`}
          aria-label={label}
          // MS_COMPANY.cs:5752, :6448: the cursor starts in Company Name.
          data-initial-focus={key === 'CO_NAME' ? true : undefined}
          maxLength={max}
          value={form[key] ?? ''}
          readOnly={!editable}
          disabled={key === 'CO_TYPE' && !coTypeOpen}
          list={key === 'CO_STATE_CODE' ? 'company-states' : undefined}
          onChange={(e) => {
            change(key, e.target.value);
            if (key === 'CO_STATE_CODE') {
              const state = states.find((s) => s.STATE_CODE === e.target.value);
              if (state) change('CO_STATE', state.STATE_NAME);
            }
          }}
        />
      </div>
    );
  };
  const selectField = (key: string) => {
    const [, label, options] = selects.find(([name]) => name === key)!;
    return (
      <div className="field" data-box={key} key={key}>
        <label htmlFor={`company-${key}`}>{label}</label>
        <select
          id={`company-${key}`}
          disabled={!editable}
          value={form[key] || options[0]![0]}
          onChange={(e) => change(key, e.target.value)}
        >
          {options.map((option) => (
            <option key={option} value={option[0]}>
              {option}
            </option>
          ))}
        </select>
      </div>
    );
  };
  // Z11 (B390): the print list takes the cursor when it shows (Print is disabled while it loads, which drops the focus),
  // and Esc or Close shuts it and gives the cursor back to Print.
  useEffect(() => {
    if (printRows) printNow.current?.focus();
  }, [printRows]);
  const closePrint = () => {
    flushSync(() => setPrintRows(null));
    screenRef.current?.querySelector<HTMLElement>('[data-mnemonic="print"]')?.focus();
  };
  // MS_COMPANY_KeyDown (NextDm MS_COMPANY.cs:6313-6316, KeyPreview :5251): Esc closes the form from any control. The
  // Reset Company panel owns its Esc while it is open; Esc on the print list closes the list, not the form.
  const onScreenKeyDown = (event: ScreenKeyEvent) => {
    if (event.defaultPrevented || resetOpen || stateHelp) return;
    if (printRows) {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      closePrint();
      return;
    }
    // :6317-6320: Up and Down go to the company list from any box (a combo list keeps its own arrows).
    const from = event.target as HTMLElement;
    if (
      (event.key === 'ArrowUp' || event.key === 'ArrowDown') &&
      !from.closest?.('select, [data-testid="company-list"]')
    ) {
      event.preventDefault();
      listBox.current?.querySelector<HTMLElement>('tr[data-code]')?.focus();
      return;
    }
    if (event.key !== 'Escape') return;
    event.preventDefault();
    router.back();
  };
  const screenRef = useScreenEscape<HTMLElement>(onScreenKeyDown);
  return (
    <main
      className="desk-form"
      ref={screenRef}
      onKeyDown={(event) => onScreenKeyDown(event as unknown as ScreenKeyEvent)}
    >
      <h1>Company Master</h1>
      <SaleNewAddressQuestion
        open={!!ask}
        text={ask ?? ''}
        onAnswer={(yes) => {
          setAsk(null);
          if (yes) saveNow();
          // No: back to the form with everything still typed, the cursor in Co Name.
          else setTimeout(() => document.getElementById(companyFieldId('CO_NAME'))?.focus(), 0);
        }}
      />
      {message && (
        <div role="status" className="msg">
          {message}
        </div>
      )}
      {resetOpen && (
        // Ctrl+R (:6477-6480) shows chkResetData "Reset Compnay" (:5318) only where MsMasterResetAllData='Y'. Saved
        // ticked it stores CO_MAST.RTGS_TYPE='Y' (:6116,6162) and the next login deletes the company
        // (Module_Schm.cs:60-230, MS_LOGIN.cs:581-593). The web clears the shown company's data at once and keeps the
        // company, admins only, behind a second confirmation (components/CompanyResetPanel.tsx, api modules/masters/companyReset.ts).
        <CompanyResetPanel
          coCode={form.CO_CODE ?? ''}
          onClose={() => setResetOpen(false)}
          onReset={(ownCompany) => {
            // The open company's data is gone: reload the whole app at the dashboard so every screen and the
            // session context start again. Another company: just refresh this page's list.
            if (ownCompany) {
              abandonEntries();
              window.location.assign('/dashboard');
            } else {
              setMode('view');
              void load().then(() => open(coCode));
            }
          }}
        />
      )}
      <ActionBar
        lead={
          <>
            <button
              disabled={busy}
              onClick={() => {
                startNew(companies);
                setMessage('');
              }}
            >
              New
            </button>
          </>
        }
        saveRef={saveRef}
        saveDisabled={!editable || saveLocked}
        onSave={() => {
          // A new company in a shop that has one asks first (owner O5 allowed it in Lite; MS_COMPANY.cs:5911-5915 refused).
          const question = newCompanyQuestion({
            mode,
            code: form.CO_CODE ?? '',
            companies,
            openCode: coCode,
          });
          if (question) setAsk(question);
          else saveNow();
        }}
        busy={busy}
        // BtnCancel_Click = CLEAR_DATA (MS_COMPANY.cs:6641-6650): back to a blank new company with the next code.
        onCancel={() =>
          // U292: CLEAR_DATA ends on Co Name (tCoName.Focus(), :5704), which takes the cursor once the form is free again.
          act(async () => {
            startNew(await load());
            setMessage('');
            nameAfterClear.current = true;
          })
        }
        onDelete={() =>
          act(async () => {
            if (form.CO_CODE === '01') {
              setMessage('You cant Delete Defoult company...');
              return;
            }
            if (!form.version) {
              setMessage('Please Select Company Code For Delete.'); // :6120-6123
              return;
            }
            if (!window.confirm('All Record From This Company Will Delete Permanently ?')) return;
            await del(
              `/company-identity/${encodeURIComponent(form.CO_CODE!)}?expectedVersion=${form.version}`,
            );
            await load();
            setForm(blank());
            setMode('view');
            setMessage('Delete Success.');
          })
        }
        onPrint={() =>
          act(async () => {
            // MS_COMPANY.cs:6776-6790: Company.RPT for the logged-in company; the API answers the Print right.
            const out = await get<{ rows: Record<string, string>[] }>('/company-identity/print');
            setPrintRows(out.rows);
          })
        }
        /* E&xit, the last button of the desktop bar (U246): BtnExit_Click closes the form (MS_COMPANY.cs:5991-5994) and
            nothing asks on close (:6972-6982); the shell's Alt+X presses it (data-mnemonic, U04). */
        onExit={() => router.back()}
      />
      {printRows && (
        <section className="panel" data-testid="company-print" aria-label="Company print">
          <div className="row" style={{ justifyContent: 'space-between' }}>
            {/* rpt_xml/Company.xml:165 PrintDate in the page header, :287 PageNumber in the page footer. */}
            <span data-testid="company-print-date">
              {new Date().toLocaleDateString('en-GB').replace(/-/g, '/')}
            </span>
            <div className="row" style={{ gap: 8 }}>
              <button type="button" className="ghost" ref={printNow} onClick={() => window.print()}>
                Print now
              </button>
              <button type="button" className="ghost" onClick={closePrint}>
                Close
              </button>
            </div>
          </div>
          <table className="grid">
            <thead>
              <tr>
                {printColumns.map((key) => (
                  <th key={key}>{key}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {printRows.map((row) => (
                <tr key={row.CO_CODE}>
                  {printColumns.map((key) => (
                    <td key={key}>{row[key] ?? ''}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <div data-testid="company-print-page">1</div>
        </section>
      )}
      <div className="row" style={{ alignItems: 'start' }}>
        <section className="panel">
          {/* U161: Text1 reads "SEARCH RECORD" until typed in and filters CO_NAME Like 'text%' (MS_COMPANY.cs:6778-6796). */}
          <input
            id="company-search"
            ref={searchBox}
            aria-label="Search company"
            placeholder="SEARCH RECORD"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <table className="grid" data-testid="company-list" ref={listBox}>
            <thead>
              <tr>
                <th>Code</th>
                <th>Name</th>
              </tr>
            </thead>
            <tbody>
              {companies
                .filter((c) => (c.CO_NAME ?? '').toUpperCase().startsWith(search.toUpperCase()))
                .map((c) => (
                  <tr
                    key={c.CO_CODE}
                    data-code={c.CO_CODE}
                    tabIndex={0}
                    onClick={() => pick(c.CO_CODE)}
                    onKeyDown={(e) => {
                      // MSG_KeyDown (:6270-6291): Enter opens, F1 goes to the search box, Backspace takes its last letter off.
                      if (e.key === 'Enter') pick(c.CO_CODE);
                      else if (e.key === 'F1') {
                        e.preventDefault();
                        searchBox.current?.focus();
                      } else if (e.key === 'Backspace') setSearch((text) => text.slice(0, -1));
                      else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                        e.preventDefault();
                        const row = e.currentTarget;
                        const next = e.key === 'ArrowDown' ? row.nextSibling : row.previousSibling;
                        (next as HTMLElement | null)?.focus();
                      }
                    }}
                  >
                    <td>{c.CO_CODE}</td>
                    <td>
                      {c.CO_NAME}
                      {c.CO_CODE === coCode ? ' (Current)' : ''}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
        </section>
        <section
          className="panel company-form"
          style={{ flex: 1 }}
          aria-label="Company identity"
          onKeyDown={onIdentityKeyDown}
          onBlur={onIdentityBlur}
        >
          <datalist id="company-states">
            {states.map((s) => (
              <option key={s.STATE_CODE} value={s.STATE_CODE}>
                {s.STATE_NAME}
              </option>
            ))}
          </datalist>
          <div
            role="tablist"
            aria-label="Company details"
            className="row"
            style={{ gap: 4 }}
            // Z11 (B391): the selected tab is a Tab stop; Left / Right, Home and End choose another (companyTabStep).
            onKeyDown={(event) => {
              const next = companyTabStep(event.key, tab, COMPANY_SECTIONS.length);
              if (next === null || event.altKey || event.ctrlKey || event.metaKey) return;
              event.preventDefault();
              flushSync(() => setTab(next));
              event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')[next]?.focus();
            }}
          >
            {COMPANY_SECTIONS.map((section, index) => (
              <button
                key={section.legend}
                type="button"
                role="tab"
                aria-selected={tab === index}
                className="ghost"
                style={
                  tab === index
                    ? { borderColor: 'var(--accent)', color: 'var(--accent)', fontWeight: 600 }
                    : undefined
                }
                tabIndex={tab === index ? 0 : -1}
                onClick={() => setTab(index)}
              >
                {section.legend}
              </button>
            ))}
          </div>
          {COMPANY_SECTIONS.map((section, index) => (
            <fieldset
              key={section.legend}
              role="tabpanel"
              aria-label={section.legend}
              hidden={tab !== index}
            >
              {index === 0 && (
                <div className="company-code-line">
                  <label htmlFor="company-code">Co Code</label>
                  <input
                    id="company-code"
                    value={form.CO_CODE ?? ''}
                    maxLength={2}
                    readOnly={mode !== 'new' || busy}
                    onChange={(e) => change('CO_CODE', e.target.value)}
                  />
                  {/* U161: Label19 / cboWithOldCoMast sit beside Co Code (MS_COMPANY.cs:4151-4163); the list is a blank
                      first item and the company codes (:5609-5621), hidden on an opened company (:5839-5840). */}
                  {mode === 'new' && (
                    <>
                      <label htmlFor="company-old">With Old Company Master</label>
                      <select
                        id="company-old"
                        value={source}
                        onChange={(e) => setSource(e.target.value)}
                      >
                        <option value="" />
                        {companies.map((c) => (
                          <option key={c.CO_CODE} value={c.CO_CODE}>
                            {c.CO_CODE}
                          </option>
                        ))}
                      </select>
                    </>
                  )}
                </div>
              )}
              <div className="company-boxes">
                {section.keys.map((key) =>
                  selects.some(([name]) => name === key) ? selectField(key) : textField(key),
                )}
              </div>
            </fieldset>
          ))}
          {mode === 'new' && (
            <fieldset>
              <legend>Year Create</legend>
              {source && (
                <label>
                  <input
                    type="checkbox"
                    checked={importAllParties}
                    onChange={(e) => setImportAllParties(e.target.checked)}
                  />
                  Import All Party from Ac Master Of {source} Compnay...?
                </label>
              )}
              <label htmlFor="company-year">Year</label>
              <input
                id="company-year"
                value={year}
                placeholder="2026-2027"
                onChange={(e) => typeYear(e.target.value)}
              />
              {/* The first year's dates are the year form's masked boxes (MS_YEAR.cs mOpDate / mClDate, SetDate on
                  Enter), not a native date picker (U08, U102). */}
              <DesktopDateInput
                id="company-opening"
                label="Opening Date"
                coYear={coYear}
                value={opDate}
                onChange={setOpDate}
              />
              <DesktopDateInput
                id="company-closing"
                label="Closing Date"
                coYear={coYear}
                value={clDate}
                onChange={setClDate}
              />
            </fieldset>
          )}
        </section>
      </div>
      {stateHelp && (
        <HelpDialog
          label="State help"
          testId="company-state-help"
          columns={STATE_HELP}
          rows={states}
          rowKey={(row) => row.STATE_CODE}
          onPick={(row) => {
            setStateHelp(false);
            change('CO_STATE_CODE', row.STATE_CODE);
            change('CO_STATE', row.STATE_NAME);
            focusField('CO_STATE_CODE');
          }}
          onClose={() => {
            setStateHelp(false);
            focusField('CO_STATE_CODE');
          }}
        />
      )}
      {/* PnlBotam_DoubleClick (MS_COMPANY.cs:7267-7271) reveals the Lock Date box; Enter in it saves CO_SET.LOCK_DATE
          for the open company and says "Lock Date Is Set..." (:7253-7264). */}
      <div
        className="row"
        data-testid="company-footer"
        style={{ minHeight: 28, alignItems: 'center' }}
        title="Double-click to set the Lock Date"
        onDoubleClick={() => {
          // The panel's double-click only reveals the box; a second one inside it must not reload the stored date over
          // what is being typed.
          if (lockOpen) return;
          setLockOpen(true);
          void get<{ lockDate?: string }>(`/company-identity/${encodeURIComponent(coCode)}`)
            .then((out) => setLock(out.lockDate ?? ''))
            .catch((e) => setMessage(errorText(e)));
        }}
      >
        {/* The desktop's masked date box (DC_Main.SetDate, DC_Main.cs:1561-1683): a refused date shows its message,
            clears the box to the empty mask and keeps the focus in it (:1640-1678); an accepted one is saved. */}
        {lockOpen && (
          <DesktopDateInput
            id="company-lock-date"
            label="Lock Date"
            coYear={coYear}
            value={lockDate}
            // No edit while the date is being saved: the answer would overwrite it. Not `disabled`: that drops the focus.
            readOnly={busy}
            onChange={setLock}
            onAdvance={saveLock}
          />
        )}
      </div>
    </main>
  );
}
