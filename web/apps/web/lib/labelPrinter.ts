/**
 * This device's label printer (web addition, docs/handbook/web/label-printer-setup.md): how far the labels must move to sit
 * on the stock, and the printer's resolution. The desktop left both to the Windows printer driver; a browser hands the
 * page to the print dialog, which has neither. Kept in this browser only, because it belongs to the printer beside it.
 */
export interface LabelPrinter {
  /** Millimetres right (negative: left) and down (negative: up). */
  x: number;
  y: number;
  dpi: 203 | 300;
}

const KEY = 'datacare.labelPrinter';
export const LABEL_PRINTER_DEFAULT: LabelPrinter = { x: 0, y: 0, dpi: 203 };
const MAX_MM = 60;

/** A typed number of millimetres: one decimal, at most 60 either way, 0 for anything else. */
export function millimetres(raw: unknown): number {
  const value = Number(raw);
  if (!Number.isFinite(value)) return 0;
  return Number(Math.min(MAX_MM, Math.max(-MAX_MM, value)).toFixed(1)) || 0;
}

export function readLabelPrinter(
  storage: Pick<Storage, 'getItem'> | undefined = globalThis.localStorage,
): LabelPrinter {
  try {
    const saved = JSON.parse(storage?.getItem(KEY) ?? '{}') as Partial<LabelPrinter> | null;
    return {
      x: millimetres(saved?.x),
      y: millimetres(saved?.y),
      dpi: saved?.dpi === 300 ? 300 : 203,
    };
  } catch {
    return LABEL_PRINTER_DEFAULT;
  }
}

/** False when the browser refuses to store it (private window, storage full). */
export function saveLabelPrinter(
  value: LabelPrinter,
  storage: Pick<Storage, 'setItem'> | undefined = globalThis.localStorage,
): boolean {
  try {
    if (!storage) return false;
    storage.setItem(KEY, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

/** The label sheet's address; a device that was never set up asks for the plain sheet. */
export function labelSheetUrl(file: string, printer: LabelPrinter, test = false): string {
  const q = new URLSearchParams({ file });
  if (test) q.set('test', '1');
  if (printer.x) q.set('x', String(printer.x));
  if (printer.y) q.set('y', String(printer.y));
  if (printer.dpi !== 203) q.set('dpi', String(printer.dpi));
  return `/api/stock/tag-print-screen/labels?${q}`;
}
