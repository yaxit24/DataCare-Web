import { formatColumn } from './engine.js';
import type { RpAllBand, RpAllGroup, RpAllRow } from './types.js';
import type { RpAllResult } from './index.js';
import type { XlsxColumn } from '../xlsx.js';

/**
 * Flatten an RP_ALL result for CSV/Excel: one line per printed row in report order, each group band that
 * prints a subtotal as its own line (label in the first column), and the grand total last. The export and
 * the screen are built from the same RpAllResult, so they cannot disagree; the export covers the whole
 * result, never a page of it.
 */
export interface ExportTable {
  columns: { key: string; caption: string; kind: string; level?: string }[];
  /**
   * One printed line each. `_band` is the text a band prints (a group label, a subtotal caption, the row
   * level); `_kind` says which sort of line it is, so a screen can style it without re-deriving anything.
   */
  lines: Record<string, string>[];
}

/** The parts of a result the flattening reads; the Approval branch's result has the same band shape. */
export interface ExportableResult extends Pick<
  RpAllResult,
  'columns' | 'groups' | 'rows' | 'totals' | 'grandTotal' | 'grandTotalCaption'
> {
  groupLevels: (RpAllResult['groupLevels'][number] & { headerSuppressed?: boolean })[];
}

/** One printed band of a result, in report order; the export and the print are both written from these. */
export type PrintedBand =
  | { at: 'header' | 'footer'; group: RpAllGroup; caption?: string }
  | { at: 'row'; row: RpAllRow }
  | { at: 'grand' };

/** Walk a result in report order: a band's header before its rows, its footer after them, the grand total last. */
export function printedBands(result: ExportableResult): PrintedBand[] {
  const out: PrintedBand[] = [];
  let rowIndex = 0;
  const pathKey = (path: string[]) => path.join('\u0000');
  // Rows are grouped under their bands.
  const flushRowsFor = (key: string | null) => {
    while (
      rowIndex < result.rows.length &&
      (key === null || pathKey(result.rows[rowIndex]!.groupPath) === key)
    ) {
      out.push({ at: 'row', row: result.rows[rowIndex]! });
      rowIndex += 1;
    }
  };
  const groups = result.groups;
  const footer = (group: RpAllGroup) =>
    out.push({
      at: 'footer',
      group,
      caption: group.caption ?? result.groupLevels[group.depth]!.subtotalCaption ?? 'Total',
    });
  for (let i = 0; i < groups.length; i += 1) {
    const group = groups[i]!;
    out.push({ at: 'header', group });
    if (group.depth === result.groupLevels.length - 1) {
      flushRowsFor(pathKey(group.groupPath));
      // A conditionally suppressed footer (AprPan.xml:936) prints no band line, as on the screen; the engine
      // records the effective placement on the group (engine.ts closeFrom).
      if ((group.subtotal ?? result.groupLevels[group.depth]!.subtotal) === 'footer') footer(group);
    }
    // A footer of an outer level closes after its last inner group.
    const next = groups[i + 1];
    for (let depth = group.depth - 1; depth >= 0; depth -= 1) {
      if (next && next.depth > depth) continue;
      if (result.groupLevels[depth]!.subtotal !== 'footer') continue;
      const outer = [...groups.slice(0, i + 1)].reverse().find((g) => g.depth === depth)!;
      if (outer.subtotal !== 'none') footer(outer);
    }
  }
  flushRowsFor(null);
  if (result.grandTotal) out.push({ at: 'grand' });
  return out;
}

export function exportTable(result: ExportableResult): ExportTable {
  const columns = [
    { key: '_band', caption: 'Band', kind: 'text' },
    ...result.columns.map((c) => ({
      key: c.key,
      caption: c.caption,
      kind: c.kind,
      level: c.level,
    })),
  ];
  const lines: Record<string, string>[] = [];
  const totalLine = (
    band: string,
    totals: Record<string, number>,
    kind = 'total',
    where: RpAllBand = 'footer',
    cells: Record<string, string> = {},
  ) => {
    const line: Record<string, string> = { _band: band, _kind: kind, ...cells };
    for (const c of result.columns)
      if (totals[c.key] !== undefined) line[c.key] = formatColumn(c, totals[c.key]!, where);
    return line;
  };
  for (const band of printedBands(result)) {
    if (band.at === 'row') {
      const { level, cells } = band.row;
      const line: Record<string, string> = { _band: level, _kind: level };
      for (const c of result.columns)
        if (c.level === level) line[c.key] = formatColumn(c, cells[c.key] ?? null, 'row');
      lines.push(line);
    } else if (band.at === 'grand') {
      lines.push(totalLine(result.grandTotalCaption ?? 'Total', result.totals, 'total', 'grand'));
    } else if (band.at === 'footer') {
      lines.push(totalLine(band.caption!, band.group.totals));
    } else {
      const { group } = band;
      const level = result.groupLevels[group.depth]!;
      const label = `${'  '.repeat(group.depth)}${group.label}`;
      if ((group.subtotal ?? level.subtotal) === 'header')
        lines.push(totalLine(label, group.totals, 'group', 'header', group.cells));
      // A band whose label is blank (Employ Sales without an employee) prints nothing; a blank line also cannot survive Excel.
      else if (label.trim() !== '' && !level.headerSuppressed)
        lines.push({ _band: label, _kind: 'group' });
    }
  }
  return { columns, lines };
}

/** CSV text: header captions, then every line; values are already formatted text. */
export function exportCsv(result: RpAllResult, table: ExportTable = exportTable(result)): string {
  const cell = (v: string | undefined) => {
    const s = v ?? '';
    return /[",\n\r]/.test(s) || /^[=+\-@]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const out = [table.columns.map((c) => cell(c.caption)).join(',')];
  for (const line of table.lines) out.push(table.columns.map((c) => cell(line[c.key])).join(','));
  return `${out.join('\r\n')}\r\n`;
}

/** Excel columns: text cells for everything (values are pre-formatted to the desktop precision). */
export function exportXlsxColumns(
  result: RpAllResult,
  table: ExportTable = exportTable(result),
): XlsxColumn[] {
  return table.columns.map((c) => ({
    header: c.caption,
    key: c.key,
    type: 'text',
    width: c.kind === 'text' ? 24 : 14,
  }));
}
