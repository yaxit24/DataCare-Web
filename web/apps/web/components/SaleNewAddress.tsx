'use client';
import { useEffect, useRef, useState } from 'react';

/**
 * U240: the walk-in party's address on the Sales Invoice (TR_SALE.cs tAcName_KeyDown :19573-19596, PanelAdd
 * :5263-5279, tAdd1..tMobile_KeyDown :19602-19654).
 *
 * - `Creat New Addres ?` (MsgBoxStyle 292: Yes / No, No the default button, a question icon). Yes shows the address panel
 *   with the cursor on its first line; No (or Esc) goes to the first TagNo cell.
 * - In the panel Enter goes Add1 > Add2 > Add3 > City > Mobile; Mobile Enter hides the panel and goes to the first TagNo
 *   cell. The lines are the bill's SL_DATA.ADD1/ADD2/ADD3/CITY/MOBILE (:15271-15275).
 */
/** Any question whose default button is No; `text` when it is another than the address one. */
export function SaleNewAddressQuestion({
  open,
  onAnswer,
  text = 'Creat New Addres ?',
}: {
  text?: string;
  open: boolean;
  onAnswer: (yes: boolean) => void;
}) {
  const noRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (open) noRef.current?.focus();
  }, [open]);
  if (!open) return null;
  return (
    <div
      className="panel"
      role="alertdialog"
      aria-modal="true"
      aria-label={text}
      style={{
        position: 'fixed',
        top: '40%',
        left: '50%',
        transform: 'translate(-50%, -50%)',
        zIndex: 1000,
        minWidth: 260,
        boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
      }}
      onKeyDown={(e) => {
        // The form below keeps its own keys: Enter there goes to the next box.
        e.stopPropagation();
        const key = e.key.toLowerCase();
        if (key === 'escape' || key === 'n') onAnswer(false);
        else if (key === 'y') onAnswer(true);
        else if (key === 'arrowleft' || key === 'arrowright' || key === 'tab')
          e.currentTarget.querySelector<HTMLButtonElement>('button:not(:focus)')?.focus();
        else return;
        e.preventDefault();
      }}
    >
      <p style={{ margin: '8px 0 14px' }}>{text}</p>
      <div className="toolbar" style={{ justifyContent: 'center' }}>
        <button type="button" onClick={() => onAnswer(true)}>
          Yes
        </button>
        <button type="button" ref={noRef} onClick={() => onAnswer(false)}>
          No
        </button>
      </div>
    </div>
  );
}

export interface SaleAddressLines {
  address1: string;
  address2: string;
  address3: string;
  city: string;
  mobile: string;
}

const FIELDS: Array<[keyof SaleAddressLines, string, number]> = [
  ['address1', 'Address 1', 50],
  ['address2', 'Address 2', 50],
  ['address3', 'Address 3', 50],
  ['city', 'City', 20],
  ['mobile', 'Mobile', 12],
];

export function SaleAddressPanel({
  open,
  value,
  onChange,
  onDone,
}: {
  open: boolean;
  value: SaleAddressLines;
  onChange: (key: keyof SaleAddressLines, value: string) => void;
  /** Mobile Enter: the panel closes and the cursor goes to the grid. */
  onDone: () => void;
}) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  useEffect(() => {
    if (open) refs.current[0]?.focus();
  }, [open]);
  if (!open) return null;
  return (
    <div className="panel" data-testid="sales-address-panel" aria-label="Customer address">
      <div className="row">
        {FIELDS.map(([key, label, maxLength], i) => (
          <div className="field" key={key}>
            <label htmlFor={`sales-address-${key}`}>{label}</label>
            <input
              id={`sales-address-${key}`}
              ref={(el) => {
                refs.current[i] = el;
              }}
              value={value[key]}
              maxLength={maxLength}
              onChange={(e) => onChange(key, e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                e.stopPropagation();
                if (i < FIELDS.length - 1) refs.current[i + 1]?.focus();
                else onDone();
              }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}

/** The question and the panel together; `ask()` is the Party Name box's Enter on a free-name party. */
export function useSaleWalkInAddress(
  value: SaleAddressLines,
  set: Record<keyof SaleAddressLines, (value: string) => void>,
  toGrid: () => void,
) {
  const [asking, setAsking] = useState(false);
  const [open, setOpen] = useState(false);
  return {
    ask: () => setAsking(true),
    reset: () => {
      setAsking(false);
      setOpen(false);
    },
    question: (
      <SaleNewAddressQuestion
        open={asking}
        onAnswer={(yes) => {
          setAsking(false);
          if (yes) setOpen(true);
          else toGrid();
        }}
      />
    ),
    panel: (
      <SaleAddressPanel
        open={open}
        value={value}
        onChange={(key, v) => set[key](v)}
        onDone={() => {
          setOpen(false);
          toGrid();
        }}
      />
    ),
  };
}
