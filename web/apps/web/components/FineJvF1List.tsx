'use client';
import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { FineJvF1Row } from '../lib/fineJvList';

export type { FineJvF1Row };

/**
 * The F1 help of Fine Jv Entry (TR_CONTRA.BtnF1_Click, TR_CONTRA.cs:3135-3156): one line per voucher, account, description
 * and user, with the summed CrFine and DrFine at three decimals. The first Load takes the focus when the list opens and
 * Up and Down move between the lines, like the rows of the desktop's MS_HELP window.
 */
export function FineJvF1List({
  rows,
  onLoad,
}: {
  rows: FineJvF1Row[];
  onLoad: (vchNo: string) => void;
}) {
  const body = useRef<HTMLTableSectionElement | null>(null);
  useEffect(() => {
    body.current?.querySelector<HTMLButtonElement>('button[data-voucher-load]')?.focus();
  }, [rows]);

  function moveFocus(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    const buttons = Array.from(
      body.current?.querySelectorAll<HTMLButtonElement>('button[data-voucher-load]') ?? [],
    );
    const next =
      buttons[buttons.indexOf(event.currentTarget) + (event.key === 'ArrowDown' ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
  }

  return (
    <div className="panel" data-f1-list style={{ overflow: 'auto', maxHeight: 320 }}>
      <table className="grid">
        <thead>
          <tr>
            <th>Vch No</th>
            <th>Vch Date</th>
            <th>Party Name</th>
            <th>Vch Desc</th>
            <th>User</th>
            <th className="num">CrFine</th>
            <th className="num">DrFine</th>
            <th></th>
          </tr>
        </thead>
        <tbody ref={body}>
          {rows.map((r, i) => (
            <tr key={`${r.vchNo}-${i}`}>
              <td>{r.vchNo}</td>
              <td>{r.vchDate}</td>
              <td>{r.partyName}</td>
              <td>{r.vchDesc}</td>
              <td>{r.user}</td>
              <td className="num">{r.crFine}</td>
              <td className="num">{r.drFine}</td>
              <td>
                <button
                  type="button"
                  data-voucher-load
                  onKeyDown={moveFocus}
                  onClick={() => onLoad(r.vchNo)}
                >
                  Load
                </button>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={8} className="muted">
                No vouchers.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
