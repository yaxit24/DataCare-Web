'use client';

/**
 * WP-T1: the Employee box, the narration box with its F1 list and the edit-mode F1 "user request" of the Purchase and
 * Purchase Rtn screens (TR_PURC, TR_PURC_HM, TR_KR_ISU). Shared by those screens only.
 */
import { useEffect, useRef, useState } from 'react';
import { ApiError, get, post } from '../lib/api';
import { LookupPicker } from './LookupPicker';

const errorText = (error: unknown): string =>
  error instanceof ApiError
    ? error.body?.message || error.body?.error || error.message
    : 'Request failed';

/**
 * G01 / G05: the employee a NEW voucher proposes. With CO_SET_NEW.EMP_AS_USER = 'Y' the desktop fills the Employee box
 * with the user's employee when the form opens (TR_PURC.cs:12083-12087, TR_KR_ISU.cs:4580-4584); `basePath` is the
 * screen's API (`/purchases` or `/purchase-returns`). `fresh` changes each time the screen starts a new voucher.
 */
export function useProposedEmployee(
  basePath: '/purchases' | '/purchase-returns',
  fresh: unknown,
  apply: (empCode: string, empName: string) => void,
): void {
  const applyRef = useRef(apply);
  useEffect(() => {
    applyRef.current = apply;
  }, [apply]);
  useEffect(() => {
    let cancelled = false;
    get<{ employee: { empCode: string; empName: string } | null }>(`${basePath}/entry-helps`)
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

/** tEmpCode / tEmpName: Enter or F1 opens the EMP_MAST help (TR_KR_ISU.cs:5992-6026). */
export function EmployeeField({
  empCode,
  empName,
  onChange,
}: {
  empCode: string;
  empName: string;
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
        onPick={(row) => onChange(String(row.code ?? ''), String(row.name ?? ''))}
        resolveTypedCode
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
}: {
  basePath: '/purchases' | '/purchase-returns';
  value: string;
  onChange: (value: string) => void;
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
      <label>Narration</label>
      <input
        ref={inputRef}
        aria-label="Narration"
        value={value}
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

/**
 * U14: F1 on the voucher date of an OPENED voucher (EntryMode 'E') opens UT_USER_REQUEST with the book, voucher, user
 * and account filled in (TR_PURC.cs:14448-14455, TR_KR_ISU.cs:5750-5757). The request is the User Request utility's
 * (POST /utilities/user-requests); the reason is typed here.
 */
export function UserRequestDialog({
  open,
  onClose,
  coBook,
  vchNo,
  acCode,
}: {
  open: boolean;
  onClose: () => void;
  coBook: string;
  vchNo: string;
  acCode: string;
}) {
  const [remark, setRemark] = useState('');
  const [requestType, setRequestType] = useState<'E' | 'D'>('E');
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) {
      setRemark('');
      setRequestType('E');
      setMessage(null);
    }
  }, [open]);
  if (!open) return null;
  async function send() {
    setBusy(true);
    setMessage(null);
    try {
      const answer = await post<{ message: string }>('/utilities/user-requests', {
        coBook,
        vchNo,
        acCode,
        remark,
        requestType,
      });
      setMessage({ ok: true, text: answer.message });
    } catch (e) {
      setMessage({ ok: false, text: errorText(e) });
    } finally {
      setBusy(false);
    }
  }
  return (
    <div role="dialog" aria-label="User Request" className="panel" style={dialogStyle}>
      <h2 style={{ marginTop: 0 }}>User Request</h2>
      <div className="row">
        <div className="field">
          <label>Book Code</label>
          <input value={coBook} readOnly />
        </div>
        <div className="field">
          <label>Voucher Number</label>
          <input value={vchNo} readOnly />
        </div>
        <div className="field">
          <label>Account Code</label>
          <input value={acCode} readOnly />
        </div>
        <div className="field">
          <label htmlFor="purchase-request-type">Request Type</label>
          <select
            id="purchase-request-type"
            value={requestType}
            onChange={(e) => setRequestType(e.target.value as 'E' | 'D')}
          >
            <option value="E">Edit</option>
            <option value="D">Delete</option>
          </select>
        </div>
      </div>
      <div className="field">
        <label htmlFor="purchase-request-remark">Reason / Remarks</label>
        <input
          id="purchase-request-remark"
          autoFocus
          maxLength={255}
          value={remark}
          onChange={(e) => setRemark(e.target.value)}
        />
      </div>
      {message && (
        <div className={`msg ${message.ok ? 'ok' : 'err'}`} data-testid="purchase-user-request-msg">
          {message.text}
        </div>
      )}
      <div className="row">
        <button type="button" className="primary" disabled={busy || !remark.trim()} onClick={send}>
          Send Request
        </button>
        <button type="button" className="ghost" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}

const dialogStyle: React.CSSProperties = {
  position: 'fixed',
  zIndex: 50,
  top: 120,
  left: '50%',
  transform: 'translateX(-50%)',
  width: 640,
  maxWidth: '95vw',
  boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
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
 * The tax a new voucher proposes: TAX_MAST code 10 on a tax-invoice book (TR_PURC.cs:12017-12058,
 * TR_KR_ISU.cs:4563-4577), none on any other book or on the URD books 043/044 (TR_PURC.cs:12043).
 */
export function proposedTaxRow(
  bookType: unknown,
  coBook: unknown,
  rows: readonly TaxCodeRow[],
): { code: string; pct: string } {
  const isTax =
    String(bookType ?? '')
      .trim()
      .toUpperCase() === 'T';
  const urd = ['043', '044'].includes(String(coBook ?? '').trim());
  if (!isTax || urd) return { code: '', pct: '0' };
  const row = rows.find((r) => r.code === '10');
  return row ? { code: row.code, pct: String(row.pct) } : { code: '', pct: '3' };
}

/**
 * The tax row (MSG2_TOTAL row 2): the operator picks a tax master BY CODE, which fills the rate. Sending the code lets
 * the server tell two masters at one rate apart (B113); the rate box stays editable as on the desktop grid.
 */
export function TaxCodeField({
  rows,
  code,
  onChange,
}: {
  rows: readonly TaxCodeRow[];
  code: string;
  onChange: (code: string, pct: string | null) => void;
}) {
  const known = rows.some((r) => r.code === code);
  return (
    <div className="field">
      <label>Tax</label>
      <select
        aria-label="Tax code"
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
