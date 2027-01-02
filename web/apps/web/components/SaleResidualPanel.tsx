'use client';
import { useEffect, useRef, useState } from 'react';
import { get, ApiError } from '../lib/api';
import { useScreenApi } from '../lib/screenApi';
import { openDocument } from '../lib/openDocument';
import { SaleCreditNoteGrid, SaleOrderGrid } from './SaleAdjustmentGrids';
import { SaleUpiGrid } from './SaleUpiGrid';
import { usePrintGate } from '../lib/formRights';
import { sumRows, type SaleResidual } from '../lib/saleResidual';

/**
 * WP-26 (N243, G255): the Sales Invoice tender and source grids of TR_SALE (`MSG_UPI`, `MSG_CRNT`, `MSG_ORD`), the
 * member-commission header, and the print-file choice. The grids feed the header totals the page shows: UPI is the
 * sum of rows with an account (TR_SALE.cs:6862-6867), the credit note and the advance the sums of their rows.
 */

export function SaleResidualPanel({
  value,
  notes,
  upiTypes,
  onChange,
  onLeave,
}: {
  value: SaleResidual;
  /** The UPI types used before (GET /sales/entry-helps). */
  upiTypes: readonly string[];
  /** The bill whose party's open sales returns the credit-note help lists (TR_SALE.cs:6529-6559). */
  notes: { acCode: string; acName: string; coBook: string; vchNo: string };
  onChange: (next: SaleResidual, totals: { upi: number; credit: number; advance: number }) => void;
  /** Enter on a blank first cell goes back to the totals (TR_SALE.cs:6902-6912, :6514-6523, :7211-7219). */
  onLeave?: () => void;
}) {
  const [message, setMessage] = useState('');
  const latest = useRef(value);
  latest.current = value;
  const emit = (next: SaleResidual) => {
    latest.current = next;
    onChange(next, {
      upi: sumRows(next.upiRows.filter((r) => r.acCode.trim() !== '')),
      credit: sumRows(next.creditNotes),
      advance: sumRows(next.orders),
    });
  };
  return (
    <div className="panel desk-flow">
      <h2>Tender and source</h2>
      <div className="row">
        <div className="field">
          <label>Memb Ac</label>
          <input
            aria-label="Memb Ac"
            value={value.memberCommissionAc}
            maxLength={10}
            onChange={(e) => emit({ ...value, memberCommissionAc: e.target.value.toUpperCase() })}
          />
        </div>
        <label className="field">
          <input
            type="checkbox"
            aria-label="Without Comm Bill"
            checked={value.withoutCommissionBill}
            onChange={(e) => emit({ ...value, withoutCommissionBill: e.target.checked })}
          />{' '}
          Without Comm Bill
        </label>
      </div>
      {message && (
        <p role="status" className="muted">
          {message}
        </p>
      )}
      <SaleUpiGrid
        rows={value.upiRows}
        usedTypes={upiTypes}
        onChange={(update) => emit({ ...latest.current, upiRows: update(latest.current.upiRows) })}
        onMessage={setMessage}
        onLeave={onLeave}
      />
      <SaleCreditNoteGrid
        rows={value.creditNotes}
        notes={notes}
        onChange={(creditNotes) => emit({ ...latest.current, creditNotes })}
        onLeave={onLeave}
      />
      <SaleOrderGrid
        rows={value.orders}
        onChange={(orders) => emit({ ...latest.current, orders })}
        onMessage={setMessage}
        onLeave={onLeave}
      />
    </div>
  );
}

/**
 * The per-gram fine gold and silver rates of the bill's date for the old-metal touch back-calculation (TR_SALE.cs:20603,
 * :7911-7917): RATE_MAST SR_NO 1 of the last day on or before it, at this location; 0 without one.
 */
export function useOldMetalTodayRates(vchDate: string) {
  const [rates, setRates] = useState({ gold: 0, silver: 0, of: '' });
  useEffect(() => {
    let live = true;
    get<{ gold: number; silver: number }>(`/rate?fine=Y&date=${encodeURIComponent(vchDate)}`)
      .then(
        (r) =>
          live &&
          setRates({ gold: Number(r?.gold) || 0, silver: Number(r?.silver) || 0, of: vchDate }),
      )
      .catch(() => live && setRates({ gold: 0, silver: 0, of: vchDate }));
    return () => {
      live = false;
    };
  }, [vchDate]);
  /** U498: false until the rates are those of this date. */
  return { ...rates, known: rates.of === vchDate };
}

/** What the print box holds: the file, the HuId Print box and CO_SET.DUP_PRINT. */
export interface SalePrintSetup {
  file: string;
  huid: boolean;
  duplicate: boolean;
}

/**
 * The print-file choice (decision D6): the sale book's `PRINT_MAST` list with its default, "Set" to make the chosen
 * file the default, the HUID box, and Print (TR_SALE.cs:13933, :16482-16507, :20618-20625).
 */
export function SalePrintChoice({
  coBook,
  coYear,
  lcCode,
  vchNo = '',
  onSetup,
}: {
  coBook: string;
  coYear: string;
  lcCode: string;
  vchNo?: string;
  /** The form's own Print button uses the choice, so the box has none (TR_SALE.cs:16296-16315). */
  onSetup?: (setup: SalePrintSetup) => void;
}) {
  const { post } = useScreenApi();
  const [files, setFiles] = useState<string[]>(['']);
  const [file, setFile] = useState('');
  const [huid, setHuid] = useState(false);
  const [duplicate, setDuplicate] = useState(false);
  useEffect(() => onSetup?.({ file, huid, duplicate }), [onSetup, file, huid, duplicate]);
  const [note, setNote] = useState('');
  const printGate = usePrintGate('Sales/Sales Invoice', setNote); // TR_SALE.cs:16248-16254
  const scope = `coBook=${encodeURIComponent(coBook)}&coYear=${encodeURIComponent(coYear)}&lcCode=${encodeURIComponent(lcCode)}`;
  useEffect(() => {
    if (!coBook) return;
    get<any>(`/sales/print-files?${scope}`)
      .then((r) => {
        setFiles(r.files ?? ['']);
        setFile(r.selected ?? '');
        setDuplicate(r.duplicate === true);
      })
      .catch(() => setFiles(['']));
  }, [scope, coBook]);
  const fail = (e: unknown) =>
    setNote(e instanceof ApiError && e.status === 403 ? 'You Have No Print Rights.....' : 'failed');
  return (
    <div className="row">
      <div className="field">
        <label>Print file</label>
        <select aria-label="Print file" value={file} onChange={(e) => setFile(e.target.value)}>
          {files.map((f) => (
            <option key={f || 'blank'} value={f}>
              {f}
            </option>
          ))}
        </select>
      </div>
      <button
        type="button"
        className="ghost"
        onClick={() =>
          post<any>(`/sales/print-files/default?${scope}`, { file })
            .then((r) => setNote(r.message))
            .catch(fail)
        }
      >
        Set
      </button>
      <label className="field">
        <input
          type="checkbox"
          aria-label="HUID print"
          checked={huid}
          onChange={(e) => setHuid(e.target.checked)}
        />{' '}
        HUID
      </label>
      {!onSetup && (
        <button
          type="button"
          disabled={!vchNo}
          onClick={() =>
            printGate.open(
              `/api/sales/${encodeURIComponent(vchNo)}/print?${scope}&file=${encodeURIComponent(file)}&huid=${huid ? 1 : 0}&format=html&copy=O`,
            )
          }
        >
          Print file
        </button>
      )}
      {note && (
        <span role="status" className="muted">
          {note}
        </span>
      )}
    </div>
  );
}
