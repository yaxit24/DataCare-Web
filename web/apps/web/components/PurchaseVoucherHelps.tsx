'use client';

/**
 * WP-T1: the Employee box, the narration box with its F1 list and the tax row of the Purchase and Purchase Rtn screens (TR_PURC, TR_PURC_HM, TR_KR_ISU). Shared by those screens only.
 */
import { useEffect, useRef, useState } from 'react';
import { ApiError, get } from '../lib/api';
import { LookupPicker } from './LookupPicker';
import { screenTaxProposal, type ProposalBook, type TaxScreen } from '../lib/bookTaxProposal';

const errorText = (error: unknown): string =>
  error instanceof ApiError
    ? error.body?.message || error.body?.error || error.message
    : 'Request failed';

/**
 * G01 / G05: the employee a NEW voucher proposes. With CO_SET_NEW.EMP_AS_USER = 'Y' the desktop fills the Employee box
 * with the user's employee when the form opens (TR_PURC.cs:12083-12087, TR_KR_ISU.cs:4580-4584); `basePath` is the
 * screen's API (`/purchases`, `/purchase-returns`, `/contra`; Fine Jv answers it with its clock). `fresh` changes each time the screen starts a new voucher.
 */
export function useProposedEmployee(
  basePath: '/purchases' | '/purchase-returns' | '/contra' | '/fine-jv',
  fresh: unknown,
  apply: (empCode: string, empName: string) => void,
): void {
  const applyRef = useRef(apply);
  useEffect(() => {
    applyRef.current = apply;
  }, [apply]);
  useEffect(() => {
    let cancelled = false;
    get<{ employee: { empCode: string; empName: string } | null }>(
      `${basePath}/${basePath === '/fine-jv' ? 'clock' : 'entry-helps'}`,
    )
      .then((answer) => {
        if (!cancelled && answer?.employee)
          applyRef.current(answer.employee.empCode, answer.employee.empName);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [basePath, fresh]);
}

/**
 * tEmpCode / tEmpName: Enter or F1 opens the EMP_MAST help (TR_KR_ISU.cs:5992-6026). Enter on a blank code opens it too: the
 * handler looks `EMP_CODE = <typed>` up and opens the help when it finds nothing, with no blank guard (TR_PURC.cs:14801-14843,
 * TR_KR_ISU.cs:5992-6027), so the box is `required` (B141).
 */
export function EmployeeField({
  empCode,
  empName,
  maxLength,
  enterTo,
  onChange,
}: {
  empCode: string;
  empName: string;
  maxLength?: number;
  /** Where Enter on a found code goes when that is not the next box. */
  enterTo?: React.RefObject<HTMLElement | null>;
  onChange: (empCode: string, empName: string) => void;
}) {
  return (
    <div className="field">
      <label>Employee</label>
      <LookupPicker
        entity="employees"
        ariaLabel="Employee"
        value={empCode}
        onChange={(code) => onChange(code, '')}
        advanceOnPick={!enterTo}
        onPick={(row) => {
          onChange(String(row.code ?? ''), String(row.name ?? ''));
          // Only Enter leaves the cursor in the box; a code resolved on leaving it does not take the cursor back.
          if (document.activeElement?.getAttribute('aria-label') === 'Employee')
            enterTo?.current?.focus();
        }}
        onHelpPick={(row) => onChange(String(row.code ?? ''), String(row.name ?? ''))}
        resolveTypedCode
        required
        maxLength={maxLength}
        style={{ width: 80 }}
      />
      {empName && (
        <span className="muted" style={{ fontSize: 12 }} data-testid="employee-name">
          {empName}
        </span>
      )}
    </div>
  );
}

/** tVchDesc: Enter moves to Save; F1 lists earlier narrations (TR_PURC.cs:14845-14870, TR_KR_ISU.cs:6029-6060). */
export function NarrationField({
  basePath,
  value,
  onChange,
  maxLength,
  caption = 'Narration',
}: {
  basePath: '/purchases' | '/purchase-returns';
  value: string;
  onChange: (value: string) => void;
  /** The most characters the box takes; a longer stored or picked text is kept until it is edited. */
  maxLength?: number;
  caption?: string;
}) {
  const [list, setList] = useState<string[] | null>(null);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLInputElement>(null);
  async function openHelp() {
    setError('');
    try {
      const answer = await get<{ narrations: string[] }>(`${basePath}/entry-helps`);
      setList(answer.narrations ?? []);
    } catch (e) {
      setError(errorText(e));
    }
  }
  function pick(text: string) {
    onChange(text);
    setList(null);
    inputRef.current?.focus();
  }
  return (
    <div className="field" style={{ flex: 2, position: 'relative' }}>
      <label>{caption}</label>
      <input
        ref={inputRef}
        aria-label="Narration"
        value={value}
        maxLength={maxLength}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'F1') {
            e.preventDefault();
            void openHelp();
          } else if (e.key === 'Enter') {
            // The desktop enables Save and puts the focus on it (TR_PURC.cs:14852-14856).
            e.preventDefault();
            const form = (e.target as HTMLElement).closest('form');
            form?.querySelector<HTMLButtonElement>('button.primary')?.focus();
          }
        }}
      />
      {error && <span className="msg err">{error}</span>}
      {list && (
        <div role="dialog" aria-label="Narration help" className="panel" style={helpStyle}>
          <ul
            style={{ listStyle: 'none', margin: 0, padding: 0, maxHeight: 220, overflow: 'auto' }}
          >
            {list.map((text) => (
              <li key={text}>
                <button type="button" className="ghost" onClick={() => pick(text)}>
                  {text}
                </button>
              </li>
            ))}
            {!list.length && <li className="muted">No earlier narrations</li>}
          </ul>
          <button type="button" className="ghost" onClick={() => setList(null)}>
            Close
          </button>
        </div>
      )}
    </div>
  );
}

const helpStyle: React.CSSProperties = {
  position: 'absolute',
  zIndex: 20,
  top: '100%',
  left: 0,
  minWidth: 360,
  boxShadow: '0 4px 16px rgba(0,0,0,0.2)',
};

export interface TaxCodeRow {
  code: string;
  name: string;
  pct: number;
}

/** B113: the TAX_MAST parent rows the tax row's help lists (TR_PURC.cs:15211, TR_KR_ISU.cs:6396). */
export function useTaxCodes(basePath: '/purchases' | '/purchase-returns'): TaxCodeRow[] {
  const [rows, setRows] = useState<TaxCodeRow[]>([]);
  useEffect(() => {
    let cancelled = false;
    get<{ taxes: TaxCodeRow[] }>(`${basePath}/entry-helps`)
      .then((answer) => {
        if (!cancelled) setRows(answer?.taxes ?? []);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [basePath]);
  return rows;
}

/**
 * B397: the tax a NEW voucher proposes follows the book ON THE SCREEN. The screen tells the hook each book it shows and
 * each voucher it opens at the moment it sets its own state (`showBook`, `showVoucher`); `propose` and the late tax list
 * then read that, never the book of the render that started them. Before this, the list answering in the render after
 * a book change, or a Cancel finishing after an `await`, proposed the OLD book's 3 % on a non-tax book (B397).
 */
export function useBookTaxProposal(
  basePath: '/purchases' | '/purchase-returns',
  books: { readonly current: readonly ProposalBook[] },
  apply: (proposed: { code: string; pct: string }) => void,
) {
  const taxCodes = useTaxCodes(basePath);
  const screen = useRef<TaxScreen>({ book: '', loadedVchNo: '' });
  const codes = useRef(taxCodes);
  const applyRef = useRef(apply);
  useEffect(() => {
    codes.current = taxCodes;
    applyRef.current = apply;
  });
  const propose = () => {
    const proposed = screenTaxProposal(screen.current, books.current, codes.current);
    if (proposed) applyRef.current(proposed);
  };
  useEffect(() => {
    // The tax list may arrive after the book: propose again for the book shown now, on a new voucher only.
    codes.current = taxCodes;
    if (taxCodes.length && screen.current.book) propose();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [taxCodes]);
  return {
    taxCodes,
    propose,
    /** The book and the opened voucher on the screen now, for a result that lands after an `await`. */
    shown: (): Readonly<TaxScreen> => ({ ...screen.current }),
    /** The tax list as last read, for a handler that runs after an `await`. */
    codes: (): readonly TaxCodeRow[] => codes.current,
    showBook: (book: string) => {
      screen.current.book = book;
    },
    showVoucher: (vchNo: string) => {
      screen.current.loadedVchNo = vchNo;
    },
  };
}

/**
 * The tax row (MSG2_TOTAL row 2): the operator picks a tax master BY CODE, which fills the rate. Sending the code lets
 * the server tell two masters at one rate apart (B113); the rate box stays editable as on the desktop grid.
 */
export function TaxCodeField({
  rows,
  label = 'Tax',
  code,
  onChange,
}: {
  rows: readonly TaxCodeRow[];
  label?: string;
  code: string;
  onChange: (code: string, pct: string | null) => void;
}) {
  const known = rows.some((r) => r.code === code);
  return (
    <div className="field">
      <label>{label}</label>
      <select
        aria-label={`${label} code`}
        value={code}
        onChange={(e) => {
          const row = rows.find((r) => r.code === e.target.value);
          onChange(e.target.value, row ? String(row.pct) : e.target.value ? null : '0');
        }}
      >
        <option value="">(none)</option>
        {!known && code && <option value={code}>{code}</option>}
        {rows.map((r) => (
          <option key={r.code} value={r.code}>
            {r.code} — {r.name || r.code} ({r.pct}%)
          </option>
        ))}
      </select>
    </div>
  );
}
