'use client';
import { HelpDialog } from './HelpDialog';
import type { HelpColumn, HelpName } from '../lib/msHelp';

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

/** A call's columns as the desktop has them: the aliases of the query in order, then their `ColWidth`. */
const help = (names: Array<[string, HelpName]>, widths: number[]): HelpColumn[] =>
  names.map(([key, name], i) => ({ key, name, width: widths[i] }));

const COLUMNS = {
  /** TR_CASH.cs:3406-3421: one line per CASH_DATA row, so a grid voucher shows each of its parties. */
  cash: help(
    [
      ['vchNo', 'VchNoL'],
      ['vchDate', 'VchDateL'],
      ['partyName', 'PartyNameL'],
      ['address', 'AddressL'],
      ['vchDesc', 'VchDescL'],
      ['user', 'UserL'],
      ['recAmt', 'RecAmtR'],
      ['kasarAmt', 'KsrAmtR'],
    ],
    [80, 110, 250, 200, 225, 100, 100, 90],
  ),
  /** TR_CONTRA.cs:3147-3156: one line per voucher, account, description and user. */
  contra: help(
    [
      ['vchNo', 'VchNoL'],
      ['vchDate', 'VchDateL'],
      ['partyName', 'PartyNameL'],
      ['vchDesc', 'VchDescL'],
      ['user', 'UserL'],
      ['crAmt', 'CrAmtR'],
      ['drAmt', 'DrAmtR'],
    ],
    [100, 120, 300, 250, 100, 100, 100],
  ),
  /** TR_CONTRA.cs:3141-3156. */
  'fine-jv': help(
    [
      ['vchNo', 'VchNoL'],
      ['vchDate', 'VchDateL'],
      ['partyName', 'PartyNameL'],
      ['vchDesc', 'VchDescL'],
      ['user', 'UserL'],
      ['crFine', 'CrFineW'],
      ['drFine', 'DrFineW'],
    ],
    [100, 120, 300, 250, 100, 100, 100],
  ),
  /** TR_SL_ORD_ADJ.cs:3885-3899. */
  'order-cancel': help(
    [
      ['vchNo', 'VchNoL'],
      ['vchDate', 'VchDateL'],
      ['partyName', 'PartyNameL'],
      ['vchDesc', 'VchDescL'],
      ['user', 'UserL'],
      ['ordAmt', 'OrdAmtR'],
      ['paidAmt', 'PaidAmtR'],
    ],
    [100, 120, 300, 250, 100, 100, 100],
  ),
};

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
