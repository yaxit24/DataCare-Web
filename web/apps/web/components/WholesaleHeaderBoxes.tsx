'use client';
import { useState, type KeyboardEvent, type RefObject } from 'react';
import { ApiError, get } from '../lib/api';
import { useScreenApi } from '../lib/screenApi';
import type { HelpColumn } from '../lib/msHelp';
import { isActiveLine, type VoucherHeader, type VoucherLine } from '../lib/wholesaleVoucher';
import { focusNext } from './focus';
import { HelpDialog } from './HelpDialog';
import { useSaleWalkInAddress } from './SaleNewAddress';
import type { useVoucherNumberKeys } from './VoucherNumberKeys';

/** Small boxes of the Wh Sales form (TR_WH_SALE), kept out of WholesaleVoucherForm.tsx, which is near its size limit. */

const failed = (caught: unknown, fallback: string): string =>
  caught instanceof ApiError
    ? String(caught.body?.message || caught.body?.error || caught.message)
    : fallback;

/** Voucher No: read-only until a double click, and again after every clear and open (:11988, :14339-14342; WHS-005). */
export function WholesaleVoucherNo({
  id,
  inputRef,
  value,
  onType,
  keys,
}: {
  id: string;
  inputRef: RefObject<HTMLInputElement | null>;
  value: string;
  onType: (value: string) => void;
  keys: ReturnType<typeof useVoucherNumberKeys>;
}) {
  const [unlocked, setUnlocked] = useState(false);
  return (
    <input
      aria-label="Voucher No"
      id={id}
      ref={inputRef}
      data-initial-focus
      value={value}
      readOnly={!unlocked}
      onDoubleClick={() => setUnlocked(true)}
      onBlur={() => setUnlocked(false)}
      onChange={(event) => onType(event.target.value)}
      onKeyDown={(event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') setUnlocked(false);
        keys.onKeyDown(event);
      }}
      style={{ width: 90 }}
    />
  );
}

/** The book's label: a double click shows the voucher's hidden number (tHdVchNo, :14757-14760; WHS-007). */
export function WholesaleBookLabel({ hiddenNo }: { hiddenNo: string }) {
  const [shown, setShown] = useState(false);
  return (
    <>
      <span onDoubleClick={() => setShown(true)}>Book</span>
      {shown ? (
        <input aria-label="Hidden voucher no" readOnly value={hiddenNo} style={{ width: 72 }} />
      ) : null}
    </>
  );
}

const ADDRESS_LABEL = {
  mobile: 'Mobile',
  city: 'City',
  add1: 'Address 1',
  add2: 'Address 2',
  add3: 'Address 3',
} as const;

/** The address boxes of Tour Sales (TR_TOUR_SALE, a form of its own), which stand on the form. */
export function TourAddressBoxes({
  id,
  header,
  set,
  fields,
}: {
  id: (name: string) => string;
  header: VoucherHeader;
  set: (field: keyof VoucherHeader, value: string) => void;
  fields: ReadonlyArray<keyof typeof ADDRESS_LABEL>;
}) {
  return fields.map((field) => (
    <div className="field" key={field}>
      <label htmlFor={id(field)}>{ADDRESS_LABEL[field]}</label>
      <input
        id={id(field)}
        value={header[field]}
        onChange={(event) => set(field, event.target.value)}
      />
    </div>
  ));
}

/** "Creat New Addres ?" after the party name, and on Yes the address boxes (:15758-15850; WHS-030). */
export function useWholesaleAddress(
  header: VoucherHeader,
  set: (field: keyof VoucherHeader, value: string) => void,
  toGrid: () => void,
) {
  return useSaleWalkInAddress(
    {
      address1: header.add1,
      address2: header.add2,
      address3: header.add3,
      city: header.city,
      mobile: header.mobile,
    },
    {
      address1: (value) => set('add1', value),
      address2: (value) => set('add2', value),
      address3: (value) => set('add3', value),
      city: (value) => set('city', value),
      mobile: (value) => set('mobile', value),
    },
    toGrid,
  );
}

/** The Oth Wt Less box (chkOthItmWtRemove, :11834); Enter goes to the grid (:17348-17366; WHS-049). */
export function WholesaleOthWtLess({
  id,
  checked,
  onChange,
  onDone,
}: {
  id: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  onDone: () => void;
}) {
  return (
    <label className="field">
      <input
        type="checkbox"
        id={id}
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter') return;
          event.preventDefault();
          onDone();
        }}
      />
      Oth Wt Less
    </label>
  );
}

/** The grid's last typed row, when the key is Enter on its last cell; null for any other key or cell. */
export function lastRowEntered(
  event: KeyboardEvent<HTMLElement>,
  lines: VoucherLine[],
): VoucherLine | null {
  if (event.key !== 'Enter') return null;
  const row = (event.target as HTMLElement).closest('tr');
  const index = row ? [...(row.parentElement?.children ?? [])].indexOf(row) : -1;
  const cells = row?.querySelectorAll('input:not([readonly]), select');
  const line = lines[index];
  if (!line || !cells?.length || cells[cells.length - 1] !== event.target) return null;
  return isActiveLine(line) && !lines.slice(index + 1).some(isActiveLine) ? line : null;
}

/** "New Print Insert": the box a double click on the form opens; F1 adds the name to the print files (:17308-17332; WHS-055). */
export function WholesaleNewPrint({
  endpoint,
  coBook,
  onMessage,
}: {
  endpoint: string;
  coBook: string;
  onMessage: (text: string, error?: boolean) => void;
}) {
  const { post } = useScreenApi();
  const [name, setName] = useState('');
  return (
    <label>
      New Print Insert{' '}
      <input
        value={name}
        maxLength={50}
        style={{ width: 110 }}
        onChange={(event) => setName(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'F1') return;
          event.preventDefault();
          if (!name.trim()) return;
          void post<{ message: string }>(
            `${endpoint}/print-files?coBook=${encodeURIComponent(coBook)}`,
            { file: name },
          )
            .then((answer) => onMessage(answer.message))
            .catch((caught) => onMessage(failed(caught, 'failed'), true));
        }}
      />
    </label>
  );
}

export interface PickedLot {
  itemLot: string;
  itCode?: string;
  grossWt: string;
}
const LOT_COLUMNS: HelpColumn[] = [
  { key: 'itemLot', name: 'ItmLotL', width: 120 },
  { key: 'itCode', name: 'ItCodeL', width: 120 },
  { key: 'itemName', name: 'ItemNameL', width: 300 },
  { key: 'grossWt', name: 'GrWtW', width: 125 },
];
type LotRow = { itemLot: string; itCode: string; itemName: string; grossWt: string };

/**
 * The ItmLot cell of a loose issue row (:11005-11056; WHS-074). Enter on a changed lot: one with stock gives the row its
 * weight and goes on; any other opens the list of lots, whose pick gives the lot, its item and its weight and stays.
 */
export function WholesaleLotCell({
  ariaLabel,
  endpoint,
  itType,
  value,
  tagged,
  onType,
  onLot,
  onError,
}: {
  ariaLabel: string;
  endpoint: string;
  itType: string;
  value: string;
  tagged: boolean;
  onType: (value: string) => void;
  onLot: (lot: PickedLot) => void;
  onError: (message: string) => void;
}) {
  const [resolved, setResolved] = useState(value);
  const [lots, setLots] = useState<LotRow[] | null>(null);
  const box = () => document.querySelector<HTMLInputElement>(`input[aria-label="${ariaLabel}"]`);
  const resolve = async (cell: HTMLInputElement) => {
    try {
      const answer = await get<{ grossWt: number | null; lots: Array<Record<string, unknown>> }>(
        `${endpoint}/entry-helps?lotOf=${encodeURIComponent(value.trim())}&itType=${itType}`,
      );
      if (answer.grossWt !== null) {
        setResolved(value);
        onLot({ itemLot: value.trim(), grossWt: answer.grossWt.toFixed(3) });
        // On to the next cell, as Enter on an unchanged lot does.
        focusNext(cell);
        return;
      }
      setLots(
        answer.lots.map((row) => ({
          itemLot: String(row.itemLot ?? ''),
          itCode: String(row.itCode ?? ''),
          itemName: String(row.itemName ?? ''),
          grossWt: Number(row.grossWt ?? 0).toFixed(3),
        })),
      );
    } catch (caught) {
      onError(failed(caught, 'lot help failed'));
    }
  };
  return (
    <td>
      <input
        aria-label={ariaLabel}
        value={value}
        maxLength={10}
        style={{ width: 96 }}
        onChange={(event) => onType(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' || tagged || !value.trim() || value === resolved) return;
          event.preventDefault();
          event.stopPropagation();
          void resolve(event.currentTarget);
        }}
      />
      {lots ? (
        <HelpDialog
          label="Item lots"
          testId="wholesale-lots"
          columns={LOT_COLUMNS}
          rows={lots}
          rowKey={(row) => `${row.itemLot}|${row.itCode}`}
          onClose={() => {
            setLots(null);
            box()?.focus();
          }}
          onPick={(row) => {
            setLots(null);
            setResolved(row.itemLot);
            onLot(row);
            box()?.focus();
          }}
        />
      ) : null}
    </td>
  );
}
