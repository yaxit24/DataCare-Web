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
  /** Set when this printer has a roll: every page is one label. Absent: the desktop's A4 page. */
  roll?: LabelRoll;
}

/** One label of the roll in mm, tail included, and how much of its width is printed (the tail is not). */
export interface LabelRoll {
  width: number;
  height: number;
  printed: number;
}

/** Jewellery tag sizes sold in India (label-printer-setup.md, section 3); any other size is typed. */
export const LABEL_ROLL_SIZES: ReadonlyArray<LabelRoll> = [
  { width: 100, height: 15, printed: 55 },
  { width: 100, height: 15, printed: 65 },
  { width: 100, height: 17, printed: 60 },
  { width: 81, height: 12, printed: 55 },
  { width: 66, height: 10, printed: 40 },
];
export const rollName = (r: LabelRoll): string =>
  `${r.width} x ${r.height} mm, ${r.printed} printed`;

const between = (raw: unknown, least: number, most: number, otherwise: number): number => {
  const value = Number(raw);
  if (raw === '' || raw === null || !Number.isFinite(value)) return otherwise;
  return Number(Math.min(most, Math.max(least, value)).toFixed(1));
};
/** A typed label in the limits the server takes (tagLabelRoll.ts); an empty box takes the most usual size. */
export function rollOf(raw: { width?: unknown; height?: unknown; printed?: unknown }): LabelRoll {
  const usual = LABEL_ROLL_SIZES[0]!;
  const width = between(raw.width, 20, 120, usual.width);
  return {
    width,
    height: between(raw.height, 8, 100, usual.height),
    printed: between(raw.printed, 20, width, Math.min(width, usual.printed)),
  };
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
      ...(saved?.roll ? { roll: rollOf(saved.roll) } : {}),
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

/** The setup as the server takes it (tagLabelSheet.ts labelPrinterOf), for the sheet's address and Tag Opening's print. */
export const labelPrinterRequest = ({ roll, ...printer }: LabelPrinter) =>
  roll ? { ...printer, paper: 'roll', ...roll } : printer;

/** The label sheet's address; a device that was never set up asks for the plain sheet. */
export function labelSheetUrl(file: string, printer: LabelPrinter, test = false): string {
  const q = new URLSearchParams({ file });
  if (test) q.set('test', '1');
  for (const [name, value] of Object.entries(labelPrinterRequest(printer)))
    if (value && !(name === 'dpi' && value === 203)) q.set(name, String(value));
  return `/api/stock/tag-print-screen/labels?${q}`;
}
