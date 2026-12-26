'use client';
import { useState, type Dispatch, type KeyboardEvent, type SetStateAction } from 'react';
import {
  fineRateCaption,
  formatKasar,
  money,
  weight,
  type VoucherPreview,
  type VoucherState,
  type VoucherTender,
  type WholesaleSettings,
} from '../lib/wholesaleVoucher';
import {
  commitSettleField,
  enterRate,
  formattedSettleText,
  setSettleField,
  type SettleField,
} from '../lib/wholesaleSettle';
import { focusNext } from './focus';
import { LookupPicker } from './LookupPicker';
import { BANK_HELP_PATH, CARD_HELP_PATH } from '../lib/lookupHelp';

/**
 * The foot of TR_WH_SALE: the rate-cut boxes beside the settlement band `MSG2_TOTAL` (at 633,398 on the form).
 *
 * The rate-cut boxes keep the desktop's two columns (TR_WH_SALE.cs:5217-5539): each money field sits beside the metal it
 * settles. A figure worked out from the other two stands in its own box while that box is empty (BILL_TOTAL, :15337-15459;
 * U326). Enter writes a box as the desktop does and goes on; from the rate it goes to the cheque cell of the side with an
 * amount (:16044-16064).
 *
 * The band (:14904-14914): Net, Cheque, Card, Order, Cash, Kasar and Os. The Order cell is information only
 * (SL_ADV_AMT / PR_ADV_AMT); it is in no total.
 */
type Column = 'paymentTender' | 'receivedTender';
type Row = keyof VoucherTender;

const ROWS: ReadonlyArray<readonly [Row, string]> = [
  ['cheque', 'Cheque Amt'],
  ['card', 'Card Amt'],
  ['advance', 'Order Amt'],
  ['cash', 'Cash Amt'],
  ['kasar', 'Kasar Amt'],
];
const SIDE: Record<Column, string> = { paymentTender: 'Payment', receivedTender: 'Received' };
const cellName = (column: Column, row: Row) =>
  `${SIDE[column]} ${ROWS.find(([key]) => key === row)![1]}`;

const readoutStyle = {
  textAlign: 'right',
  background: '#f4f6f9',
  border: '1px solid transparent',
  width: 'auto',
  padding: '6px 8px',
  borderRadius: 4,
} as const;

export function WholesaleSettlement({
  id,
  voucher,
  setVoucher,
  preview,
  settings,
  kasarBoxes,
  onLast,
}: {
  id: (name: string) => string;
  voucher: VoucherState;
  setVoucher: Dispatch<SetStateAction<VoucherState>>;
  preview: VoucherPreview;
  settings: WholesaleSettings;
  /** Ksr Fine Dr / Cr: Wh Sales and its quotation. */
  kasarBoxes: boolean;
  /** Enter on the last cell of a column goes to the Employee (:16240-16275), and so does Escape (:13594-13599). */
  onLast: () => void;
}) {
  const { band, settlement } = preview;
  const h = voucher.header;

  /** The box being typed in: emptied, it stays empty until it is left. */
  const [typing, setTyping] = useState<SettleField | null>(null);

  const shown = (figure: number | undefined, format: (x: number) => string) =>
    figure ? format(figure) : '';
  /** The amounts and fines worked out from the rate, as their boxes show them. */
  const workedOut = {
    settleDrAmt: shown(settlement.drAmt, money),
    settleCrAmt: shown(settlement.crAmt, money),
    settleDrFine: shown(settlement.drFine, weight),
    settleCrFine: shown(settlement.crFine, weight),
  };

  const focusCell = (label: string) => {
    const cell = document.querySelector<HTMLInputElement>(
      `table[aria-label="Settlement"] input[aria-label="${label}"]`,
    );
    cell?.focus();
    cell?.select();
  };

  const settleField = (
    field: SettleField,
    label: string,
    derived?: number,
    format: (x: number) => string = money,
  ) => {
    const worked = derived && h[field].trim() === '' && typing !== field ? format(derived) : '';
    return (
      <div className="field">
        <label htmlFor={id(field)}>{label}</label>
        <input
          id={id(field)}
          inputMode="decimal"
          maxLength={12}
          value={worked || h[field]}
          onChange={(event) => {
            const { value } = event.target;
            setTyping(field);
            setVoucher((v) => setSettleField(v, field, value));
          }}
          onBlur={() => {
            setTyping(null);
            setVoucher((v) => commitSettleField(v, field));
          }}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            setTyping(null);
            // Enter on a worked-out figure makes it the operator's (:15853-15983, :16038).
            const text = formattedSettleText(field, event.currentTarget.value);
            if (text !== h[field])
              setVoucher((v) =>
                field === 'fineRate'
                  ? enterRate(v, text, workedOut)
                  : setSettleField(v, field, text),
              );
            if (field === 'fineRate')
              focusCell(
                cellName(band.paymentNet !== 0 ? 'paymentTender' : 'receivedTender', 'cheque'),
              );
            else focusNext(event.currentTarget);
          }}
        />
      </div>
    );
  };

  /** The fine kasar boxes (nFineKsrDr / nFineKsrCr, TR_WH_SALE.cs:5256-5271): Enter formats "0.000" and goes on. */
  const ksrField = (field: 'ksrFineDr' | 'ksrFineCr', label: string) => {
    const set = (value: string) =>
      setVoucher((v) => ({ ...v, header: { ...v.header, [field]: value } }));
    return (
      <div className="field">
        <label htmlFor={id(field)}>{label}</label>
        <input
          id={id(field)}
          inputMode="decimal"
          maxLength={10}
          value={h[field]}
          style={{ textAlign: 'right', background: '#f0fff0' }}
          onChange={(event) => set(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter') return;
            event.preventDefault();
            set(formatKasar(event.currentTarget.value));
            focusNext(event.currentTarget);
          }}
        />
      </div>
    );
  };

  const readout = (label: string, value: string, testId: string) => (
    <div className="field">
      <label>{label}</label>
      <output aria-label={label} data-testid={id(testId)} style={readoutStyle}>
        {value}
      </output>
    </div>
  );

  /** Enter goes down the column; a cheque or card with an amount goes to its account first (:16195-16275). */
  const tenderKey = (event: KeyboardEvent<HTMLInputElement>, column: Column, index: number) => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    const row = ROWS[index]![0];
    const amount = Number(event.currentTarget.value.trim() || 0);
    if (row === 'cheque' && amount) return focusCell('Bank A/c');
    if (row === 'card' && amount) return focusCell('Card A/c');
    const next = ROWS[index + 1];
    if (next) focusCell(cellName(column, next[0]));
    else onLast();
  };
  /** The column whose cheque or card sent the cursor to the account. */
  const columnOf = (row: 'cheque' | 'card'): Column =>
    Number(voucher.paymentTender[row] || 0) !== 0 ? 'paymentTender' : 'receivedTender';

  const tenderRow = ([row, label]: readonly [Row, string], index: number) => (
    <tr key={row}>
      <th scope="row">{label}</th>
      {(['paymentTender', 'receivedTender'] as const).map((column) => (
        <td key={column} className="num">
          <input
            aria-label={cellName(column, row)}
            inputMode="decimal"
            maxLength={12}
            value={voucher[column][row]}
            onChange={(event) => {
              const { value } = event.target;
              setVoucher((v) => ({ ...v, [column]: { ...v[column], [row]: value } }));
            }}
            onKeyDown={(event) => tenderKey(event, column, index)}
            style={{ width: 120, textAlign: 'right' }}
          />
        </td>
      ))}
      <td>
        {row === 'cheque' ? (
          <div className="row" style={{ gap: 8 }}>
            {/* The bank help lists the bank, loan and card groups (:16211-16222). */}
            <LookupPicker
              entity="accounts"
              searchPath={BANK_HELP_PATH}
              value={voucher.bankAc}
              onChange={(value) => setVoucher((v) => ({ ...v, bankAc: value }))}
              placeholder="bank a/c… (F1)"
              ariaLabel="Bank A/c"
              style={{ minWidth: 160 }}
            />
            <input
              aria-label="Cheque No"
              placeholder="cheque no"
              value={voucher.chqNo}
              onChange={(event) => setVoucher((v) => ({ ...v, chqNo: event.target.value }))}
              onKeyDown={(event) => {
                if (event.key !== 'Enter') return;
                event.preventDefault();
                focusCell(cellName(columnOf('cheque'), 'card'));
              }}
              style={{ width: 120 }}
            />
          </div>
        ) : row === 'card' ? (
          <LookupPicker
            entity="accounts"
            searchPath={CARD_HELP_PATH}
            value={voucher.cardAc}
            onChange={(value) => setVoucher((v) => ({ ...v, cardAc: value }))}
            advanceOnPick={false}
            onPick={() => focusCell(cellName(columnOf('card'), 'advance'))}
            placeholder="card a/c… (F1)"
            ariaLabel="Card A/c"
            style={{ minWidth: 160 }}
          />
        ) : null}
      </td>
    </tr>
  );

  const bandValue = (label: string, value: number, testId: string) => (
    <td className="num">
      <output aria-label={label} data-testid={id(testId)}>
        {money(value)}
      </output>
    </td>
  );

  return (
    <div className="row desk-footer" style={{ alignItems: 'flex-start' }}>
      <div className="panel" style={{ flex: '1 1 460px' }}>
        <h2 style={{ marginTop: 0 }}>Rate cut</h2>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(150px, 1fr))',
            gap: '0 12px',
          }}
        >
          {readout('Tot Fine Cr', weight(band.totFineCr), 'tot-fine-cr')}
          {readout('Tot Fine Dr', weight(band.totFineDr), 'tot-fine-dr')}
          {settleField('settleDrAmt', 'Ac Amt Dr', settlement.drAmt)}
          {settleField('settleCrFine', 'Ac Fine Cr', settlement.crFine, weight)}
          {settleField('settleCrAmt', 'Ac Amt Cr', settlement.crAmt)}
          {settleField('settleDrFine', 'Ac Fine Dr', settlement.drFine, weight)}
          {kasarBoxes ? ksrField('ksrFineDr', 'Ksr Fine Dr') : null}
          {kasarBoxes ? ksrField('ksrFineCr', 'Ksr Fine Cr') : null}
          {settleField('convPct', 'Conv %')}
          {settleField('convRate', 'Convrt Rate')}
          {readout('Os Fine', weight(band.osFine), 'os-fine')}
          {settleField('fineRate', fineRateCaption(settings.ratePar), settlement.fineRate)}
        </div>
      </div>

      <div className="panel" style={{ flex: '0 1 auto' }}>
        <table
          className="grid"
          aria-label="Settlement"
          style={{ width: 'auto' }}
          onKeyDown={(event) => {
            if (event.key !== 'Escape' || event.defaultPrevented) return;
            event.preventDefault();
            onLast();
          }}
        >
          <thead>
            <tr>
              <th />
              <th scope="col" className="num">
                Payment
              </th>
              <th scope="col" className="num">
                Received
              </th>
              <th scope="col">Account</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <th scope="row">Net Amt</th>
              {bandValue('Payment Net Amt', band.paymentNet, 'payment-net')}
              {bandValue('Received Net Amt', band.receivedNet, 'received-net')}
              <td />
            </tr>
            {ROWS.map(tenderRow)}
            <tr className="totals">
              <th scope="row">Os Amt</th>
              {bandValue('Payment Os Amt', band.paymentOs, 'payment-os')}
              {bandValue('Received Os Amt', band.receivedOs, 'received-os')}
              <td />
            </tr>
          </tbody>
        </table>
        <p>
          Diff Amount{' '}
          <b data-testid={id('diff-amount')}>
            {band.diffSide ? `${money(band.diffAmount)}  ${band.diffSide}` : '.'}
          </b>
        </p>
      </div>
    </div>
  );
}
