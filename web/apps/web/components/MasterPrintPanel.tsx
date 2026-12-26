'use client';

import { MASTER_PRINTS, masterPrintCell, masterPrintIsFigure } from '@datacare/core';
import { openDocument } from '../lib/openDocument';

/** A master's Print: its list on the screen, with the columns and figures of the document that "Print now" opens. */
export function MasterPrintPanel({
  master,
  rows,
  onClose,
}: {
  master: keyof typeof MASTER_PRINTS;
  rows: object[];
  onClose: () => void;
}) {
  const { title, columns } = MASTER_PRINTS[master];
  return (
    <section className="panel" data-testid={`${master}-print`} aria-label={`${title} print`}>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h2 style={{ margin: 0 }}>{title}</h2>
        <div className="row" style={{ gap: 8 }}>
          <button
            type="button"
            className="ghost"
            onClick={() => openDocument(`/api/masters/${master}-master/print?format=html`)}
          >
            Print now
          </button>
          <button type="button" className="ghost" onClick={onClose}>
            Close
          </button>
        </div>
      </div>
      <table className="grid">
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c.key} className={masterPrintIsFigure(c) ? 'num' : undefined}>
                {c.caption}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i}>
              {columns.map((c) => (
                <td key={c.key} className={masterPrintIsFigure(c) ? 'num' : undefined}>
                  {masterPrintCell(row as Record<string, unknown>, c)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
