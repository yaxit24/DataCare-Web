'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useWindowHome } from './KeptScreens';
import { ApiError } from '../lib/api';
import { focusCell } from './ApprovalGrid';

/**
 * Less of an issue line comes back than went out. The save closes the issue line in full, as the desktop does
 * (TR_APR_ISU.cs:6412-6417), so the API refuses it first with 409 `approval-part-return` and the facts
 * (apps/api/src/modules/tour/approvalPartReturn.ts). Yes sends the same save again, under the same Idempotency-Key, with
 * `partReturnAck` naming exactly those facts; No saves nothing and puts the cursor back on the row.
 */
interface PartReturnRow {
  issueKey: string;
  /** The row's position among the rows sent, from 1. */
  line: number;
  restPcs: number;
  restGross: number;
  restNet: number;
  question: string;
}
interface Refusal {
  reason: 'confirm' | 'stale';
  rows: PartReturnRow[];
}

export function partReturnRefusal(error: unknown): Refusal | null {
  if (!(error instanceof ApiError) || error.status !== 409) return null;
  if (error.body?.error !== 'approval-part-return') return null;
  const rows = error.body?.details?.rows;
  return Array.isArray(rows) && rows.length ? (error.body.details as Refusal) : null;
}

export const partReturnAckOf = (rows: readonly PartReturnRow[]) =>
  rows.map(({ issueKey, restPcs, restGross, restNet }) => ({
    issueKey,
    restPcs,
    restGross,
    restNet,
  }));

/** `gridRow` turns a sent row's position into its row on the grid, both from 1. */
export function useApprovalPartReturn(gridRow: (line: number) => number) {
  const [asking, setAsking] = useState<(Refusal & { answer: (yes: boolean) => void }) | null>(null);
  const marker = useRef<HTMLSpanElement>(null);
  const home = useWindowHome();
  // While the question is open the form is inert, so what Yes saves is exactly what is on screen.
  useEffect(() => {
    const form = marker.current?.closest('form');
    if (!form || !asking) return;
    form.setAttribute('inert', '');
    return () => form.removeAttribute('inert');
  }, [asking]);

  /** Run the save, asking on the refusal; null when the operator says No. */
  async function save<T>(send: (extra: Record<string, unknown>) => Promise<T>): Promise<T | null> {
    let extra: Record<string, unknown> = {};
    for (;;) {
      try {
        return await send(extra);
      } catch (error) {
        const refusal = partReturnRefusal(error);
        if (!refusal) throw error;
        const yes = await new Promise<boolean>((answer) => setAsking({ ...refusal, answer }));
        setAsking(null);
        if (!yes) {
          const row = gridRow(refusal.rows[0]!.line);
          setTimeout(() => focusCell(`GrWt line ${row}`), 0);
          return null;
        }
        extra = { partReturnAck: partReturnAckOf(refusal.rows) };
      }
    }
  }

  const node = (
    <>
      <span ref={marker} hidden />
      {asking &&
        createPortal(
          <div
            className="panel"
            role="alertdialog"
            aria-modal="true"
            aria-label="Confirm part return"
            style={{
              position: 'fixed',
              top: '30%',
              left: '50%',
              transform: 'translateX(-50%)',
              zIndex: 1000,
              maxWidth: 560,
              boxShadow: '0 4px 24px rgba(0,0,0,.35)',
            }}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              asking.answer(false);
            }}
          >
            {asking.reason === 'stale' && (
              <p style={{ margin: '0 0 8px' }}>
                The figures changed since you confirmed. Please check them again.
              </p>
            )}
            {asking.rows.map((row) => (
              <p key={row.issueKey} style={{ margin: '0 0 8px' }}>
                {row.question}
              </p>
            ))}
            <p style={{ margin: '0 0 8px' }}>
              <b>Save the return?</b>
            </p>
            <button type="button" className="danger" onClick={() => asking.answer(true)}>
              Yes
            </button>{' '}
            <button type="button" autoFocus onClick={() => asking.answer(false)}>
              No
            </button>
          </div>,
          home,
        )}
    </>
  );
  return { save, node };
}
