'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * The desktop "Print Menu" (MS_PRINT) that TR_SALE_RTN opens after every save (U20): BtnSave_Click clears the form
 * and calls BtnPrint_Click (TR_SALE_RTN.cs:13612-13616), which opens MS_PRINT (:15180) once the print right is
 * checked (:15172-15176). The menu has Original (ticked, MS_PRINT.cs:314), Duplicate (ticked when CO_SET.DUP_PRINT
 * is Y, MS_PRINT.cs:388-396, TR_SALE_RTN.cs:15178) and Triplicate, and the buttons &Print, &View and E&xit
 * (MS_PRINT.cs:283-310). Print prints one copy per ticked box with its InVoiceType caption (TR_SALE_RTN.cs:15228-15259);
 * View shows the document once without a caption (:15262-15266); Exit prints nothing (MsPrintOpt CANCEL, :15187).
 *
 * Web: Print and View open the credit-note document in a new window (Print once per ticked copy, with `copy=O/D/T`);
 * the browser prints it.
 */
export function SaleReturnPrintMenu({
  duplicate,
  onPrint,
  onExit,
}: {
  /** CO_SET.DUP_PRINT = 'Y' ticks Duplicate. */
  duplicate: boolean;
  /** Open the document; `copy` is O, D or T, or undefined for View. */
  onPrint: (copy?: 'O' | 'D' | 'T') => void;
  onExit: () => void;
}) {
  const [copies, setCopies] = useState({ O: true, D: duplicate, T: false });
  const printButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    printButton.current?.focus();
  }, []);
  const print = () => {
    for (const copy of ['O', 'D', 'T'] as const) if (copies[copy]) onPrint(copy);
    onExit();
  };
  const box = (copy: 'O' | 'D' | 'T', label: string) => (
    <label style={{ marginRight: 12 }}>
      <input
        type="checkbox"
        checked={copies[copy]}
        onChange={(e) => setCopies((c) => ({ ...c, [copy]: e.target.checked }))}
      />{' '}
      {label}
    </label>
  );
  return (
    <div
      className="panel"
      role="dialog"
      aria-modal="true"
      aria-label="Print Menu"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          onExit();
        }
      }}
    >
      <h2 style={{ marginTop: 0 }}>Print Menu</h2>
      <div style={{ marginBottom: 8 }}>
        {box('O', 'Original')}
        {box('D', 'Duplicate')}
        {box('T', 'Triplicate')}
      </div>
      <div className="toolbar">
        <button type="button" className="primary" ref={printButton} onClick={print}>
          Print
        </button>
        <button
          type="button"
          onClick={() => {
            onPrint();
            onExit();
          }}
        >
          View
        </button>
        <button type="button" className="ghost" onClick={onExit}>
          Exit
        </button>
      </div>
    </div>
  );
}
