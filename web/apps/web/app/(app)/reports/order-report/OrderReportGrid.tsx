import { useMemo } from 'react';
import { WindowedRows } from '../../../../components/WindowedRows';
import { bandCell, type RpAllBand } from '../../../../lib/rpAllBandCell';
import { labelRow } from '../../../../lib/rpAllLabel';
import { formatCell, type OrderResult, type OrderRowLevel } from './types';

/**
 * The grid, CSV and XLSX are built from one server result. These display lines follow the same order as
 * exportRows.ts: each group band, its printed rows, its subtotal, then the grand total in the footer. A
 * suppressed detail band (Making Summ answered Yes) still prints its group bands and every total.
 */
type DisplayLine = {
  kind: 'band' | 'row' | 'subtotal';
  label?: string;
  level?: OrderRowLevel;
  cells: Record<string, string>;
};

function buildLines(report: OrderResult): DisplayLine[] {
  const lines: DisplayLine[] = [];
  const subtotalOf = new Map(report.groupLevels.map((level, depth) => [depth, level]));
  const totalLine = (
    label: string,
    totals: Record<string, number>,
    band: RpAllBand = 'footer',
    labelCells: Record<string, string> = {},
  ): DisplayLine => {
    const cells: Record<string, string> = { ...labelCells };
    for (const column of report.columns)
      if (totals[column.key] !== undefined)
        cells[column.key] = bandCell(column, totals[column.key] ?? null, band, formatCell);
    return { kind: 'subtotal', label, cells };
  };
  let rowIndex = 0;
  const pathKey = (path: string[]) => path.join('\u0000');
  const flush = (key: string | null) => {
    while (
      rowIndex < report.rows.length &&
      (key === null || pathKey(report.rows[rowIndex]!.groupPath) === key)
    ) {
      const row = report.rows[rowIndex]!;
      const cells: Record<string, string> = {};
      for (const column of report.columns)
        if (column.level === row.level)
          cells[column.key] = bandCell(column, row.cells[column.key] ?? null, 'row', formatCell);
      lines.push({ kind: 'row', level: row.level, cells });
      rowIndex += 1;
    }
  };
  for (let index = 0; index < report.groups.length; index += 1) {
    const group = report.groups[index]!;
    const level = subtotalOf.get(group.depth);
    if (!level) continue;
    const isLeaf = group.depth === report.groupLevels.length - 1;
    const label = `${'  '.repeat(group.depth)}${group.label}`;
    // An OrdAdvAdj order band prints its number, date and name in their own columns (U269, group.cells).
    if (level.subtotal === 'header')
      lines.push(totalLine(label, group.totals, 'header', group.cells ?? {}));
    else lines.push({ kind: 'band', label, cells: {} });
    if (isLeaf) {
      flush(pathKey(group.groupPath));
      if (level.subtotal === 'footer')
        lines.push(totalLine(level.subtotalCaption ?? 'Total', group.totals));
    }
    const next = report.groups[index + 1];
    for (let depth = group.depth - 1; depth >= 0; depth -= 1) {
      const outer = subtotalOf.get(depth);
      if (!outer || (next && next.depth > depth)) continue;
      if (outer.subtotal !== 'footer') continue;
      const outerGroup = [...report.groups.slice(0, index + 1)]
        .reverse()
        .find((g) => g.depth === depth);
      if (outerGroup) lines.push(totalLine(outer.subtotalCaption ?? 'Total', outerGroup.totals));
    }
  }
  flush(null);
  return lines;
}

export function OrderReportGrid({ report }: { report: OrderResult }) {
  const lines = useMemo(() => buildLines(report), [report]);
  return (
    <div className="panel" style={{ overflow: 'auto' }}>
      <h2 style={{ marginTop: 0 }}>{report.title}</h2>
      <table className="grid rp-grid">
        <thead>
          <tr>
            {/* U155: no Band column; a band's label prints in its first empty data cell (rpAllLabel.ts). */}
            {report.columns.map((column) => (
              <th key={column.key}>{column.caption}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          <WindowedRows
            rows={lines}
            row={(line, index) => (
              <tr
                key={`${line.kind}-${index}`}
                className={`rp-line rp-${line.kind}`}
                data-band={line.label ?? line.level ?? ''}
              >
                {labelRow(
                  line.label,
                  report.columns.map((column) => line.cells[column.key] ?? ''),
                ).map((value, cell) => (
                  <td key={report.columns[cell]!.key}>{value}</td>
                ))}
              </tr>
            )}
          />
        </tbody>
        {report.grandTotal && (
          <tfoot>
            <tr
              className="totals"
              data-band={lines.length ? (report.grandTotalCaption ?? 'Total') : ''}
            >
              {labelRow(
                lines.length ? (report.grandTotalCaption ?? 'Total') : '',
                report.columns.map((column) =>
                  column.total
                    ? bandCell(column, report.totals[column.key] ?? 0, 'grand', formatCell)
                    : '',
                ),
              ).map((value, cell) => (
                <td key={report.columns[cell]!.key}>{value}</td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
      {lines.length === 0 && <p className="muted">No Record Found....</p>}
    </div>
  );
}
