'use client';
import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { get } from '../../../../lib/api';
import type { HallmarkHeader } from '@datacare/core';
import { LookupPicker } from '../../../../components/LookupPicker';
import { nextTotalsStop, type TotalsStop } from '../../../../lib/hallmarkTotalsWalk';

/**
 * The Hallmark Sale totals grid, rows 6-16 (TR_SALE_HM MSG2_TOTAL, captions at TR_SALE_HM.cs:13095-13105), in the
 * desktop's order: Total, Cheque, Card, Order, Old Gold, Old Silver, Scheme, Cash, Cash Paid, Kasar, Os.
 *
 * B17: a non-zero Cheque or Card amount moves to the row's account cell (TR_SALE_HM.cs:13596-13608), whose help lists
 * the accounts of the row's groups (:13306-13338); the Scheme row has the same help. The picked codes are saved as
 * BANK_AC, CARD_AC and SCHM_AC, the cheque number (row 7 column 2) as CHQ_NO and the bank name as BANK_NAME
 * (:11120-11124). Without the account the writer refuses with the desktop's messages (TR_SALE.cs:15034-15043).
 */
export interface HallmarkFigures {
  total: number;
  order: number;
  oldGold: number;
  oldSilver: number;
  upi: number;
  /** The UPI amount comes from the UPI grid while it has rows (MSG2_TOTAL[13, 1]). */
  upiFromGrid: boolean;
  outstanding: number;
}

type Kind = 'bank' | 'card' | 'scheme';
const money = (v: number) => v.toLocaleString('en-IN', { minimumFractionDigits: 2 });

export function HallmarkSettlement({
  header,
  set,
  figures,
  cashRef,
  combinedOldMetal = false,
  loadKey,
}: {
  header: HallmarkHeader;
  set: (patch: Partial<HallmarkHeader>) => void;
  figures: HallmarkFigures;
  /** The Cash Amt box, where the linked old-metal purchase returns the focus. */
  cashRef?: RefObject<HTMLInputElement | null>;
  /** A T book: the old metal is the linked URD purchases, whose rows show each metal (linked.node). */
  combinedOldMetal?: boolean;
  /** Changes when a bill is loaded or saved: the stored account names are read again. */
  loadKey?: string;
}) {
  const [names, setNames] = useState<Partial<Record<Kind, string>>>({});
  // A reopened bill shows its stored accounts' names (TR_SALE_HM.cs:10475-10495 reads AC_NAME for each code).
  useEffect(() => {
    if (!loadKey) return;
    let live = true;
    const wanted: Array<[Kind, string]> = [
      ['bank', header.bankAc],
      ['card', header.cardAc],
      ['scheme', header.schemeAc],
    ];
    for (const [kind, code] of wanted) {
      const typed = code.trim();
      if (!typed) continue;
      get<Array<{ code: string; name: string }>>(
        `/sales/settlement-accounts?kind=${kind}&q=${encodeURIComponent(typed)}&limit=50`,
      )
        .then((rows) => {
          const hit = rows.find((row) => row.code === typed);
          if (live) setNames((all) => ({ ...all, [kind]: hit?.name ?? '' }));
        })
        .catch(() => undefined);
    }
    return () => {
      live = false;
    };
  }, [loadKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const panel = useRef<HTMLDivElement>(null);
  const go = (stop: TotalsStop | undefined) => {
    const root = panel.current;
    if (!stop || !root) return;
    let target: HTMLElement | null = null;
    if (stop === 'save') target = document.querySelector<HTMLElement>('[data-save-mnemonic]');
    else if (stop === 'order-grid')
      target = document.querySelector<HTMLElement>('input[aria-label="Order No line 1"]');
    else if (stop === 'old-gold-grid' || stop === 'old-silver-grid')
      target = document.querySelector<HTMLElement>('input[aria-label^="Exchange 1 "]');
    else target = root.querySelector<HTMLElement>(`input[aria-label="${stop}"]`);
    // A grid with no rows has nothing to enter: carry on with the next stop.
    if (
      !target &&
      (stop === 'order-grid' || stop === 'old-gold-grid' || stop === 'old-silver-grid')
    ) {
      const skipped = {
        ...walk,
        order: 0,
        oldGold: stop === 'order-grid' ? walk.oldGold : 0,
        oldSilver: stop === 'old-silver-grid' ? 0 : walk.oldSilver,
      };
      return go(nextTotalsStop('Card A/c', skipped));
    }
    target?.focus();
  };
  const walk = {
    chequeAmt: header.chequeAmt,
    cardAmt: header.cardAmt,
    schemeAmount: header.schemeAmount,
    order: figures.order,
    oldGold: figures.oldGold,
    oldSilver: figures.oldSilver,
  };
  // Enter on a box of the walk moves to the next stop (MSG2_TOTAL_KeyDown); F2 on Cash opens the UPI rows.
  const onWalkKey = (event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    const label = target.getAttribute('aria-label') ?? '';
    if (event.key === 'F2' && label === 'Cash Amt') {
      event.preventDefault();
      const upi = document.querySelector<HTMLElement>('input[aria-label="UPI AcCode line 1"]');
      (
        upi ?? document.querySelector<HTMLElement>('[data-testid="hallmark-tender-grids"] button')
      )?.focus();
      return;
    }
    if (event.key !== 'Enter' || target.tagName !== 'INPUT') return;
    // An account box's own Enter picks or searches; it moves on once the account is chosen (onPick).
    if (label.endsWith('A/c') || label === 'Employee') return;
    const next = nextTotalsStop(label, walk);
    if (!next) return;
    event.preventDefault();
    go(next);
  };
  const account = (kind: Kind, label: string, key: 'bankAc' | 'cardAc' | 'schemeAc') => (
    <div className="field">
      <label>{label}</label>
      <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
        <LookupPicker
          entity="accounts"
          searchPath={`/sales/settlement-accounts?kind=${kind}`}
          ariaLabel={label}
          value={header[key]}
          openOnFocus={false}
          resolveTypedCode
          advanceOnPick={false}
          onChange={(code) => {
            set({ [key]: code });
            setNames((all) => ({ ...all, [kind]: '' }));
          }}
          onPick={(row) => {
            setNames((all) => ({ ...all, [kind]: String(row.name ?? '') }));
            setTimeout(() => go(nextTotalsStop(label, walk)), 0);
          }}
          style={{ width: 110 }}
        />
        <span className="muted" data-testid={`hallmark-${kind}-name`}>
          {names[kind]}
        </span>
      </div>
    </div>
  );
  const amount = (label: string, key: keyof HallmarkHeader, disabled = false) => (
    <div className="field">
      <label>{label}</label>
      <input
        ref={key === 'cashAmt' ? cashRef : undefined}
        aria-label={label}
        value={String(header[key] ?? '')}
        disabled={disabled}
        onChange={(e) => set({ [key]: e.target.value })}
        style={{ width: 100, textAlign: 'right' }}
      />
    </div>
  );
  const shown = (label: string, value: number, testId: string) => (
    <div className="field">
      <label>{label}</label>
      <output data-testid={testId} className="num" style={{ minWidth: 90, display: 'block' }}>
        {money(value)}
      </output>
    </div>
  );
  return (
    <div className="panel" data-testid="hallmark-settlement" ref={panel} onKeyDown={onWalkKey}>
      <h2>Settlement</h2>
      <div className="row">
        {shown('Total Amt', figures.total, 'hallmark-total')}
        {amount('Cheque Amt', 'chequeAmt')}
        <div className="field">
          <label>Chq No</label>
          <input
            aria-label="Chq No"
            value={header.chequeNo}
            maxLength={10}
            onChange={(e) => set({ chequeNo: e.target.value })}
            style={{ width: 90 }}
          />
        </div>
        {account('bank', 'Cheque Bank A/c', 'bankAc')}
        {amount('Card Amt', 'cardAmt')}
        {account('card', 'Card A/c', 'cardAc')}
      </div>
      <div className="row">
        {shown('Order Amt', figures.order, 'hallmark-order')}
        {combinedOldMetal ? (
          shown('Old Gold / Silver Amt', figures.oldGold + figures.oldSilver, 'hallmark-old-gold')
        ) : (
          <>
            {shown('Old Gold Amt', figures.oldGold, 'hallmark-old-gold')}
            {shown('Old Silver Amt', figures.oldSilver, 'hallmark-old-silver')}
          </>
        )}
        {amount('Scheme Amt', 'schemeAmount')}
        {account('scheme', 'Scheme A/c', 'schemeAc')}
      </div>
      <div className="row">
        {amount('Cash Amt', 'cashAmt')}
        {figures.upiFromGrid
          ? shown('UPI Amt', figures.upi, 'hallmark-upi')
          : amount('UPI Amt', 'upiAmt')}
        {amount('Cash Paid Amt', 'cashPaid')}
        {amount('Kasar Amt', 'kasarAmount')}
        <div className="field">
          <label>Os Amt</label>
          <output
            data-testid="hallmark-os"
            className="num"
            style={{
              minWidth: 90,
              display: 'block',
              fontWeight: 600,
              color: figures.outstanding > 0 ? 'var(--err)' : 'var(--ok)',
            }}
          >
            {money(figures.outstanding)}
          </output>
        </div>
      </div>
      {/* After Kasar the desktop goes Employee (tEmpCode), Bank Name (tBankName), Narration (tVchDesc), then Save. */}
      <div className="row">
        <div className="field">
          <label>Employee</label>
          <LookupPicker
            entity="employees"
            ariaLabel="Employee"
            value={header.empCode}
            required
            advanceOnPick={false}
            onChange={(empCode) => set({ empCode })}
            onPick={() => setTimeout(() => go(nextTotalsStop('Employee', walk)), 0)}
            style={{ width: 110 }}
          />
        </div>
        <div className="field">
          <label>Bank Name</label>
          <input
            aria-label="Bank Name"
            value={header.bankName}
            onChange={(e) => set({ bankName: e.target.value })}
            style={{ width: 160 }}
          />
        </div>
        <div className="field">
          <label>Narration</label>
          <input
            aria-label="Narration"
            value={header.description}
            maxLength={150}
            onChange={(e) => set({ description: e.target.value })}
            style={{ width: 320 }}
          />
        </div>
      </div>
    </div>
  );
}
