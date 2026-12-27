'use client';
import { HelpDialog } from './HelpDialog';
import type { HelpColumn } from '../lib/msHelp';

/** One line of the TR_CASH list. */
export type CashBankF1Row = {
  vchNo: string;
  vchDate: string;
  partyName: string;
  address: string;
  vchDesc: string;
  user: string;
  recAmt: number;
  kasarAmt: number;
};
/** One line of the TR_SL_ORD_ADJ list. */
export type OrderCancelF1Row = {
  vchNo: string;
  vchDate: string;
  partyName: string;
  vchDesc: string;
  user: string;
  ordAmt: number;
  paidAmt: number;
};

/** VchNo, VchDate, PartyName, VchDesc and User with two amounts, as the Contra and Order Cancel forms ask for them. */
const lines = (amounts: readonly [string, string][]): HelpColumn[] => [
  { key: 'vchNo', name: 'VchNoL', width: 100 },
  { key: 'vchDate', name: 'VchDateL', width: 120 },
  { key: 'partyName', name: 'PartyNameL', width: 300 },
  { key: 'vchDesc', name: 'VchDescL', width: 250 },
  { key: 'user', name: 'UserL', width: 100 },
  ...amounts.map(([key, name]) => ({ key, name, width: 100 })),
];

const COLUMNS = {
  /** TR_CASH.cs:3406-3421: one line per CASH_DATA row, so a grid voucher shows each of its parties. */
  cash: [
    { key: 'vchNo', name: 'VchNoL', width: 80 },
    { key: 'vchDate', name: 'VchDateL', width: 110 },
    { key: 'partyName', name: 'PartyNameL', width: 250 },
    { key: 'address', name: 'AddressL', width: 200 },
    { key: 'vchDesc', name: 'VchDescL', width: 225 },
    { key: 'user', name: 'UserL', width: 100 },
    { key: 'recAmt', name: 'RecAmtR', width: 100 },
    { key: 'kasarAmt', name: 'KsrAmtR', width: 90 },
  ],
  /** TR_CONTRA.cs:3143-3157: one line per voucher, account, description and user. */
  contra: lines([
    ['crAmt', 'CrAmtR'],
    ['drAmt', 'DrAmtR'],
  ]),
  'fine-jv': lines([
    ['crFine', 'CrFineW'],
    ['drFine', 'DrFineW'],
  ]),
  /** TR_SL_ORD_ADJ.cs:3885-3899. */
  'order-cancel': lines([
    ['ordAmt', 'OrdAmtR'],
    ['paidAmt', 'PaidAmtR'],
  ]),
} satisfies Record<string, HelpColumn[]>;

/**
 * The F1 voucher list (BtnF1_Click) of the forms whose list has more than one line per voucher: MS_HELP over the whole
 * book, the last line current (HelpSelect = 0, U380), so Enter shows the newest voucher. Esc changes nothing.
 */
export function VoucherLinesHelp<T extends { vchNo: string }>({
  form,
  rows,
  onPick,
  onClose,
}: {
  form: keyof typeof COLUMNS;
  rows: T[];
  onPick: (vchNo: string) => void;
  onClose: () => void;
}) {
  return (
    <HelpDialog
      label="Voucher help"
      testId="voucher-help"
      columns={COLUMNS[form]}
      rows={rows}
      rowKey={(row) => row.vchNo}
      startAtLast
      onPick={(row) => onPick(row.vchNo)}
      onClose={onClose}
    />
  );
}
