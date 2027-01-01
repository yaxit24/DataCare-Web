import { escapeHtml } from '../render.js';
import type { ExportTable } from './exportRows.js';
import type { RpAllColumn } from './types.js';

/**
 * The print document of an RP_ALL result (G54, D8): the report's title, the template it stands for, and the same
 * flattened lines the screen, CSV and Excel carry (exportRows.ts), so a PDF can never show figures the screen does
 * not. Server-built from typed values only; every cell is escaped, and no client HTML reaches the renderer.
 */
export interface RpAllPrintable {
  title: string;
  caption: string;
  template: string;
  columns: readonly Pick<RpAllColumn, 'key' | 'caption' | 'slot'>[];
}

/** Column slots of a result: columns of different levels with one slot header print in one table column. */
export function slotsOf(
  response: Pick<RpAllPrintable, 'columns'>,
): { header: string; keys: string[] }[] {
  const slots: { header: string; keys: string[] }[] = [];
  const bySlot = new Map<string, number>();
  for (const c of response.columns) {
    const name = c.slot ?? c.caption;
    let i = bySlot.get(name);
    if (i === undefined) {
      i = slots.length;
      bySlot.set(name, i);
      slots.push({ header: name, keys: [] });
    }
    slots[i]!.keys.push(c.key);
  }
  return slots;
}

/** One HTML page: title, caption and template, then the band/row table in report order. */
export function rpAllReportHtml(response: RpAllPrintable, table: ExportTable): string {
  const e = (v: unknown) => escapeHtml(v);
  const slots = slotsOf(response);
  const head = `<th></th>${slots.map((slot) => `<th>${e(slot.header)}</th>`).join('')}`;
  const body = table.lines
    .map((line) => {
      const kind = line._kind ?? '';
      const isRow = kind === 'voucher' || kind === 'line' || kind === 'sub';
      const label = isRow ? '' : (line._band ?? '');
      if (kind === 'selection')
        return `<tr class="selection"><td colspan="${slots.length + 1}">${e(label)}</td></tr>`;
      const cells = slots
        .map((slot) => {
          const key = slot.keys.find((k) => line[k] !== undefined);
          return `<td>${e(key ? line[key] : '')}</td>`;
        })
        .join('');
      return `<tr class="${e(kind)}"><td>${e(label)}</td>${cells}</tr>`;
    })
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${e(response.title)}</title><style>
body{font:9px Arial,sans-serif;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}h1{font-size:15px;margin:0 0 4px}table{border-collapse:collapse;width:100%}th,td{border:1px solid #888;padding:2px 3px;vertical-align:top}th{background:#eee;text-align:left}thead{display:table-header-group}tr.total,tr.group,tr.selection,tr.voucher{font-weight:bold}</style></head><body>
<h1>${e(response.title)}</h1><div>${e(response.caption)} · ${e(response.template)}</div>
<table><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></body></html>`;
}
