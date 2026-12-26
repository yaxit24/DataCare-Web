'use client';
import { useEffect, useRef, useState } from 'react';
import { ApiError, get } from '../lib/api';
import type { HelpColumn } from '../lib/msHelp';
import { HelpDialog } from './HelpDialog';

/** The columns every form's voucher help starts with, and the ones each form adds, with their desktop widths. */
const NO_DATE_PARTY = (no: number, date: number, party: number): HelpColumn[] => [
  { key: 'vchNo', name: 'VchNoL', width: no },
  { key: 'vchDate', name: 'VchDateL', width: date },
  { key: 'partyName', name: 'PartyNameL', width: party },
];
const ref = (width: number): HelpColumn => ({ key: 'refNo', name: 'RefNoL', width });
const descUser = (desc: number): HelpColumn[] => [
  { key: 'vchDesc', name: 'VchDescL', width: desc },
  { key: 'user', name: 'UserL', width: 100 },
];
const ORDER: HelpColumn[] = [
  ...NO_DATE_PARTY(100, 120, 300),
  ...descUser(250),
  { key: 'ordAmt', name: 'OrdAmtR', width: 100 },
  { key: 'adjAmt', name: 'AdjAmtR', width: 100 },
];
export const VOUCHER_HELP_COLUMNS = {
  /** TR_PURC.cs:13789-13800 */
  purchase: [
    ...NO_DATE_PARTY(90, 100, 225),
    ref(90),
    ...descUser(200),
    { key: 'netWt', name: 'NetWtW', width: 100 },
    { key: 'fine', name: 'FineW', width: 100 },
    { key: 'totAmt', name: 'TotAmtR', width: 100 },
  ],
  /** TR_KR_ISU.cs:5601-5610 */
  'purchase-return': [
    ...NO_DATE_PARTY(100, 120, 300),
    ref(100),
    ...descUser(250),
    { key: 'grossWt', name: 'GrwtW', width: 100 },
  ],
  /** TR_SALE_RTN.cs:15175-15183 */
  'sales-return': [...NO_DATE_PARTY(100, 120, 300), ...descUser(250)],
  /** TR_WH_SALE.cs:13882-13895 */
  wholesale: [
    ...NO_DATE_PARTY(80, 100, 250),
    ref(100),
    ...descUser(200),
    { key: 'fineCr', name: 'FineCrW', width: 90 },
    { key: 'fineDr', name: 'FineDrW', width: 90 },
    { key: 'crAmt', name: 'CrAmtR', width: 100 },
    { key: 'drAmt', name: 'DrAmtR', width: 100 },
  ],
  /** TR_SALE_ORD.cs:10057-10066 and BtnAll, :11673-11686 */
  order: ORDER,
  'order-all': ORDER,
  /** TR_TAG_OPBL.cs:11445-11456 */
  'tag-opening': [
    { key: 'vchNo', name: 'VchNoL', width: 100 },
    { key: 'vchDate', name: 'VchDateL', width: 130 },
    { key: 'stkItCode', name: 'StkItCodeL', width: 100 },
    { key: 'vchDesc', name: 'RemarkL', width: 250 },
    { key: 'user', name: 'UserL', width: 150 },
  ],
} satisfies Record<string, HelpColumn[]>;
export type VoucherHelpLayout = keyof typeof VOUCHER_HELP_COLUMNS;
type Row = Record<string, string>;

/**
 * A form's F1 button and F1 in its voucher number box (BtnF1_Click): MS_HELP over every voucher of the open book, the
 * newest one current. A pick shows the voucher and the cursor goes to its date; Esc changes nothing. `openKey` is the
 * number box's `listKey` (useVoucherNumberKeys): each change opens the help.
 */
export function VoucherHelp({
  layout,
  table,
  book,
  openKey,
  onOpen,
  onClose,
  onError,
}: {
  layout: VoucherHelpLayout;
  table: string;
  book: string;
  openKey: number;
  /** Show the voucher and put the cursor in its date (DISPLAY_DATA, mVchDate.Focus). */
  onOpen: (vchNo: string) => void;
  onClose?: () => void;
  onError: (text: string) => void;
}) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const report = useRef(onError);
  report.current = onError;
  useEffect(() => {
    if (!openKey || !book) return;
    let live = true;
    const query = new URLSearchParams({ table, book, help: layout });
    get<Row[]>(`/vouchers/recent?${query.toString()}`)
      .then((answer) => live && setRows(answer ?? []))
      .catch((e) => {
        if (!live) return;
        report.current(
          e instanceof ApiError ? e.body?.message || e.body?.error || e.message : 'failed',
        );
      });
    return () => {
      live = false;
    };
    // Only a new press opens it; a changed book or layout alone does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openKey]);
  if (!rows) return null;
  return (
    <HelpDialog
      label="Voucher help"
      testId="voucher-help"
      columns={VOUCHER_HELP_COLUMNS[layout]}
      rows={rows}
      rowKey={(row) => String(row.vchNo)}
      startAtLast
      onPick={(row) => {
        setRows(null);
        onOpen(String(row.vchNo));
      }}
      onClose={() => {
        setRows(null);
        onClose?.();
      }}
    />
  );
}
