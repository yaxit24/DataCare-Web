'use client';

/** Label and amount (column 3); the credit note and UPI rows have a first figure in column 1 (:14131, :14138). */
export type SaleTotalsRow = [label: string, amount: number, first?: number];

/**
 * SAL-526: the figures of the totals grid MSG2_TOTAL with its labels, order and 0.00 (TR_SALE.cs:17726-17875), in two
 * columns of the panel at the right. Its input cells are the boxes of the Settlement panel. Os Amt is red while owing.
 */
export function SaleTotalsTiles({ tiles }: { tiles: SaleTotalsRow[] }) {
  return (
    <>
      <h2>Totals</h2>
      <div
        className="tiles desk-totals"
        style={{
          gridAutoFlow: 'column',
          gridTemplateRows: `repeat(${Math.ceil(tiles.length / 2)}, auto)`,
        }}
      >
        {tiles.map(([k, v, first]) => (
          <div className="tile" key={k}>
            <div className="muted">{k} :</div>
            <div
              className="big kpi"
              style={k === 'Os Amt' ? { color: v > 0 ? 'var(--err)' : 'var(--ok)' } : undefined}
            >
              {first ? `${first.toFixed(2)} / ` : ''}
              {v.toFixed(2)}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
