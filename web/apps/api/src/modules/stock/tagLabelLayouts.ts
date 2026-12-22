/**
 * G29 (WP-P1, D8): where each Crystal tag-label file places its fields, transcribed from the extracted report
 * definitions (`extraction_output/rpt_xml/<file>.xml`, the Detail section's ReportObjects, the PrintOptions and
 * PageMargins). Crystal measures in twips (1/1440 inch, so 20 twips = 1 point); the web keeps the twips and renders
 * them as points, so a label prints at the same place on the same A4 label stock.
 *
 * Every file is one label per Detail section (one TAG_PRINT_DATA row) stacked down an A4 page whose margins skip the
 * part of the stock that is not printed on (BarPrint10: 475 + 9,596 + 6,768 = 16,839 twips high, 3,168 + 6,435 + 2,304
 * = 11,907 wide, i.e. A4). The item code object (`{TAG_PRINT_DATA.IT_CODE}`, Field3) is 0 twips wide in all four files,
 * so it prints nothing and is not listed.
 *
 * `suppress` is the object's EnableSuppress condition: `nwt` = `{TAG_PRINT_DATA.ITM_NWT} = 0`, `pcs` =
 * `{TAG_PRINT_DATA.ITM_PCS} = 0`, `tag` = `{TAG_PRINT_DATA.TAG_NO} = ''`.
 */
export type TagLabelField =
  | 'tagNo' // {TAG_PRINT_DATA.TAG_NO}
  | 'gross' // {@ItmWt} 'G.'+totext(ITM_GWT,3)
  | 'net' // {@OtherAmt} 'N.'+totext(ITM_NWT,3)
  | 'less' // {@LessWt} 'L.'+totext(ITM_GWT-ITM_NWT,3)
  | 'labour' // {@Labour}
  | 'krName' // {@ACName} = {TAG_PRINT_DATA.KR_NAME}
  | 'shopName' // {CO_MAST.CO_NAME}; BarPrint13's Text1 (the client's literal) takes it too
  | 'grCode' // {ITEM_MAST.GR_CODE}
  | 'barcode' // {@TagNo} '*'+TAG_NO+'*' in the "Free 3 of 9 Extended" font
  | 'qr' // the QR picture (BlobFieldObject)
  | 'sub'; // the SubTagPrint.rpt sub-report, one 172-twip line per BAR_IDTL row, Arial 6

export interface TagLabelObject {
  field: TagLabelField;
  top: number;
  left: number;
  width: number;
  height: number;
  /** Arial unless stated; size in points. */
  size?: number;
  bold?: boolean;
  align?: 'left' | 'center';
  suppress?: 'nwt' | 'pcs' | 'tag';
}

export interface TagLabelLayout {
  /** Detail section height: one label. */
  height: number;
  /** The record sort of the file (`<SortFields>`, ascending), whatever order the rows were staged in. */
  sort: ReadonlyArray<'SR_NO' | 'TAG_NO'>;
  /** PageMargins top, right, bottom, left (twips). */
  margins: [number, number, number, number];
  objects: TagLabelObject[];
}

/** BarPrint10.xml:397-520 (Detail Section3, 780 twips) and GhatTagPrnt.xml, which places the same objects. */
const BAR10: TagLabelObject[] = [
  { field: 'tagNo', top: 20, left: 40, width: 960, height: 226, size: 9, bold: true },
  { field: 'gross', top: 210, left: 40, width: 787, height: 172, size: 8, suppress: 'nwt' },
  { field: 'net', top: 398, left: 40, width: 800, height: 172, size: 8, suppress: 'nwt' },
  { field: 'labour', top: 585, left: 40, width: 810, height: 160, size: 7, suppress: 'tag' },
  { field: 'krName', top: 60, left: 835, width: 555, height: 172, size: 7, align: 'center' },
  { field: 'sub', top: 240, left: 780, width: 795, height: 424 },
  { field: 'barcode', top: 300, left: 1560, width: 1575, height: 187, align: 'center' },
  {
    field: 'shopName',
    top: 60,
    left: 1390,
    width: 1650,
    height: 201,
    size: 6.5,
    bold: true,
    align: 'center',
    suppress: 'pcs',
  },
  { field: 'grCode', top: 555, left: 2115, width: 432, height: 172, size: 7, bold: true },
];

export const TAG_LABEL_LAYOUTS: Record<string, TagLabelLayout> = {
  BarPrint10: { height: 780, sort: ['TAG_NO'], margins: [475, 2304, 6768, 3168], objects: BAR10 },
  GhatTagPrnt: { height: 780, sort: ['TAG_NO'], margins: [475, 2304, 6768, 3168], objects: BAR10 },
  // BarPrint13.xml (Detail 630 twips): no sub-report, no labour or karigar line; the L. line and the shop name.
  BarPrint13: {
    height: 630,
    // BarPrint13.xml:201-202: SR_NO, then TAG_NO.
    sort: ['SR_NO', 'TAG_NO'],
    margins: [101, 2304, 6768, 2448],
    objects: [
      {
        field: 'gross',
        top: 45,
        left: 105,
        width: 787,
        height: 172,
        size: 7,
        bold: true,
        suppress: 'nwt',
      },
      {
        field: 'less',
        top: 210,
        left: 105,
        width: 725,
        height: 172,
        size: 7,
        bold: true,
        suppress: 'nwt',
      },
      {
        field: 'net',
        top: 405,
        left: 105,
        width: 800,
        height: 225,
        size: 7,
        bold: true,
        suppress: 'nwt',
      },
      // Text1 is a TextObject holding the shop name of the client the .rpt was made for (BarPrint13.xml:380). The web
      // serves every company, so the slot prints the company's own name (CO_MAST.CO_NAME), suppressed with the weights.
      {
        field: 'shopName',
        top: 45,
        left: 1958,
        width: 1282,
        height: 120,
        size: 6,
        bold: true,
        suppress: 'nwt',
      },
      { field: 'barcode', top: 210, left: 1830, width: 1575, height: 187, align: 'center' },
      { field: 'tagNo', top: 405, left: 1958, width: 960, height: 149, size: 7, bold: true },
      { field: 'grCode', top: 405, left: 3000, width: 432, height: 172, size: 7, bold: true },
    ],
  },
  // QrPrint10.xml (Detail 998 twips): the QR picture instead of the barcode.
  QrPrint10: {
    height: 998,
    sort: ['TAG_NO'],
    margins: [475, 2304, 6768, 3168],
    objects: [
      { field: 'tagNo', top: 25, left: 55, width: 960, height: 226, size: 9, bold: true },
      { field: 'gross', top: 240, left: 55, width: 787, height: 172, size: 8, suppress: 'nwt' },
      { field: 'net', top: 440, left: 55, width: 800, height: 172, size: 8, suppress: 'nwt' },
      { field: 'labour', top: 595, left: 55, width: 810, height: 160, size: 7, suppress: 'tag' },
      { field: 'qr', top: 45, left: 1055, width: 810, height: 720 },
      { field: 'krName', top: 240, left: 1800, width: 480, height: 172, size: 7 },
      {
        field: 'shopName',
        top: 25,
        left: 1560,
        width: 1650,
        height: 172,
        size: 6.5,
        bold: true,
        align: 'center',
        suppress: 'pcs',
      },
      { field: 'grCode', top: 595, left: 1800, width: 480, height: 172, size: 7, bold: true },
      { field: 'sub', top: 240, left: 2325, width: 795, height: 525 },
    ],
  },
};

/**
 * SubTagPrint.rpt's Detail section: 172 twips a line (BarPrint10.xml:127, GhatTagPrnt.xml:128, QrPrint10.xml:145), its
 * one field `@OtherDetl` 720 twips wide and 150 high, Arial 6 (BarPrint10.xml:133). The sub-report object can grow
 * (EnableCanGrow="True"), so every line prints and a label with more lines than it has room for gets taller.
 */
export const SUB_LINE_TWIPS = 172;
export const SUB_FIELD_TWIPS = 720;

/** Twips to CSS points. */
export const pt = (twips: number): string => `${twips / 20}pt`;

/** A4 in twips, as the files' PageContent plus margins add up (475 + 9,596 + 6,768 = 16,839). */
export const PAGE_HEIGHT_TWIPS = 16839;
