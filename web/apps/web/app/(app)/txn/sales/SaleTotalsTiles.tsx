'use client';

/** The sale page's Totals panel: one tile per figure; Balance Due is red while owing and green once settled. */
export function SaleTotalsTiles({ tiles }: { tiles: [string, number][] }) {
  return (
    <>
      <h2>Totals</h2>
      <div className="tiles desk-totals">
        {tiles.map(([k, v]) => (
          <div className="tile" key={k}>
            <div className="muted">{k}</div>
            <div
              className="big kpi"
              style={
                k === 'Balance Due'
                  ? { color: Number(v) > 0 ? 'var(--err)' : 'var(--ok)' }
                  : undefined
              }
            >
              {Number(v).toLocaleString('en-IN')}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
