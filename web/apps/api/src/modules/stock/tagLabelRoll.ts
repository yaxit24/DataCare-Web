import { SUB_LINE_TWIPS, type TagLabelLayout, type TagLabelObject } from './tagLabelLayouts.js';
import { mmToTwips } from './tagLabelFit.js';

/**
 * C12 (web addition, docs/handbook/web/label-printer-setup.md): labels on a roll. The desktop's label files are A4 pages
 * (`PaperSize="PaperA4"`, BarPrint10.xml PrintOptions) and UT_TAG_PRINT sets no paper of its own (:5174-5199), so A4 stays
 * the default. On a roll the page is one label; the file's objects keep their places to each other and are made smaller
 * together only when the printed part of the label is smaller than they are.
 */
export interface LabelRoll {
  /** The label, tail included, in mm. */
  width: number;
  height: number;
  /** The part that is printed, from the left edge: a jewellery tag's tail stays empty. */
  printed: number;
}

export class LabelRollValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LabelRollValidationError';
  }
}

/** Free of print at each edge of the label, for the play of the paper in the printer. */
export const ROLL_EDGE_MM = 0.5;

const mm = (raw: unknown): number => {
  const value = Number(raw);
  return Number.isFinite(value) ? Number(value.toFixed(1)) : 0;
};

/** The roll asked for, or null for the A4 page. An impossible size is refused, never replaced by another. */
export function labelRoll(options: {
  paper?: unknown;
  width?: unknown;
  height?: unknown;
  printed?: unknown;
}): LabelRoll | null {
  if (options.paper !== 'roll') return null;
  const [width, height] = [mm(options.width), mm(options.height)];
  if (width < 20 || width > 120 || height < 8 || height > 100)
    throw new LabelRollValidationError(
      'Label roll: the width is 20 to 120 mm and the height 8 to 100 mm',
    );
  const printed = mm(options.printed) || width;
  if (printed < 20 || printed > width)
    throw new LabelRollValidationError(
      'Label roll: the printed part is at least 20 mm and not wider than the label',
    );
  return { width, height, printed };
}

export interface RollPlace {
  place: TagLabelLayout;
  scale: number;
  /** Where the file's own corner (0, 0) comes on the label, in twips. */
  left: number;
  top: number;
  /** From the fold to the end of the printed part, for a bar code its own box is too narrow for. */
  codeRoom: { left: number; width: number };
}

/**
 * Where each file leaves a gap beside its code, in twips: BarPrint10 and GhatTagPrnt between the stone lines (to 1,500) and
 * the bar code's box (from 1,560), BarPrint13 left of its box (1,830), QrPrint10 between the symbol and the karigar (1,800).
 */
const FOLD_TWIPS: Record<string, number> = {
  BarPrint10: 1530,
  GhatTagPrnt: 1530,
  BarPrint13: 1768,
  QrPrint10: 1772,
};

/**
 * QrPrint10 has the labour line 155 twips under the N. line, less than an 8 pt line needs, so the two touch on a small
 * label. On the roll the G. and N. lines stand a little higher and the lines are equally far apart; the A4 sheet keeps
 * the file's own places.
 */
const ROLL_TOPS: Record<string, Partial<Record<TagLabelObject['field'], number>>> = {
  QrPrint10: { gross: 230, net: 412 },
};

/**
 * The file's layout for one label of the roll: as large as the file has it, or as large as the printed part allows. A
 * jewellery tag folds in the middle of its printed part, so the gap beside the code comes there and no fold goes through
 * the code. The adjustment moves the print, but never over an edge of the label.
 */
export function placeOnRoll(
  name: string,
  file: TagLabelLayout,
  subLines: number,
  roll: LabelRoll,
  shift: { x: number; y: number },
): RollPlace {
  const bottomOf = (o: TagLabelObject) =>
    o.top + (o.field === 'sub' ? Math.max(o.height, subLines * SUB_LINE_TWIPS) : o.height);
  const x0 = Math.min(...file.objects.map((o) => o.left));
  const y0 = Math.min(...file.objects.map((o) => o.top));
  const x1 = Math.max(...file.objects.map((o) => o.left + o.width));
  const fold = FOLD_TWIPS[name] ?? (x0 + x1) / 2;
  const height = Math.max(...file.objects.map(bottomOf)) - y0;
  const edge = mmToTwips(ROLL_EDGE_MM);
  const [w, h] = [mmToTwips(roll.width), mmToTwips(roll.height)];
  const middle = mmToTwips(roll.printed) / 2;
  const scale = Math.min(
    1,
    (middle - edge) / Math.max(fold - x0, x1 - fold),
    (h - 2 * edge) / height,
  );
  const within = (at: number, size: number, room: number) =>
    Math.max(edge, Math.min(at, room - edge - size));
  const start = middle - (fold - x0) * scale + mmToTwips(shift.x);
  const left = within(start, (x1 - x0) * scale, w) - x0 * scale;
  const top = within((h - height * scale) / 2 + mmToTwips(shift.y), height * scale, h) - y0 * scale;
  const place: TagLabelLayout = {
    ...file,
    height: h,
    objects: file.objects.map((o) => ({
      ...o,
      top: (ROLL_TOPS[name]?.[o.field] ?? o.top) * scale,
      left: o.left * scale,
      width: o.width * scale,
      height: o.height * scale,
      ...(o.size ? { size: o.size * scale } : {}),
    })),
  };
  const codeRoom = { left: middle + edge - left + mmToTwips(shift.x), width: middle - 2 * edge };
  return { place, scale, left, top, codeRoom };
}
