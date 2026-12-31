'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useWindowHome } from './KeptScreens';
import { usePrintGate } from '../lib/formRights';

/** A linked purchase just written: 043/00001. */
export interface OldPurchaseRef {
  metal: 'G' | 'S';
  coBook: string;
  vchNo: string;
}

/**
 * "Old Gold Purchase Print... ?" / "Old Silver Purchase Print... ?" with No first (MsgBoxStyle 260, TR_PURC.cs:13283-13318).
 * No closes the purchase; Yes leaves it on the screen for its Print button, so here Yes opens its print. The purchase is
 * written with its bill, so the question comes when the bill is saved: before that there is no voucher to print.
 */
export function useOldPurchasePrint() {
  const [asking, setAsking] = useState<{
    of: OldPurchaseRef;
    answer: (yes: boolean) => void;
  } | null>(null);
  const gate = usePrintGate('Purchase/Purchase Invoice', (text) => window.alert(text)); // :13541-13548

  const marker = useRef<HTMLSpanElement>(null);
  const home = useWindowHome();
  // A message box: the form behind it takes nothing until it is answered.
  useEffect(() => {
    const form = marker.current?.closest('form');
    if (!form || !asking) return;
    form.setAttribute('inert', '');
    return () => form.removeAttribute('inert');
  }, [asking]);

  async function ask(written: OldPurchaseRef[]) {
    for (const of of written) {
      const yes = await new Promise<boolean>((answer) => setAsking({ of, answer }));
      setAsking(null);
      if (yes)
        gate.open(
          `/api/purchases/${encodeURIComponent(of.vchNo)}/print?coBook=${encodeURIComponent(of.coBook)}&format=html`,
        );
    }
  }

  const question =
    asking && `Old ${asking.of.metal === 'S' ? 'Silver' : 'Gold'} Purchase Print... ?`;
  const box =
    asking &&
    createPortal(
      <div
        className="panel"
        role="alertdialog"
        aria-modal="true"
        aria-label={question!}
        key={`${asking.of.coBook}/${asking.of.vchNo}`}
        style={{
          position: 'fixed',
          top: '30%',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 1000,
          boxShadow: '0 4px 24px rgba(0,0,0,.35)',
        }}
        onKeyDown={(event) => {
          const key = event.key.toLowerCase();
          if (key === 'y' || key === 'n') asking.answer(key === 'y');
          else if (key === 'arrowleft' || key === 'arrowright' || key === 'tab') {
            const other =
              event.currentTarget.querySelector<HTMLButtonElement>('button:not(:focus)');
            other?.focus();
          } else return;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <p style={{ margin: '0 0 8px' }}>
          {question} <span className="muted">({`${asking.of.coBook}/${asking.of.vchNo}`})</span>
        </p>
        <button type="button" onClick={() => asking.answer(true)}>
          Yes
        </button>{' '}
        <button type="button" autoFocus onClick={() => asking.answer(false)}>
          No
        </button>
      </div>,
      home,
    );
  const node = (
    <>
      <span ref={marker} hidden />
      {box}
    </>
  );
  return { ask, node };
}
