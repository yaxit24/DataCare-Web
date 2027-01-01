import type { HelpColumn, HelpName } from '../../../../lib/msHelp';
import { editCell, type WorkContext } from './tagOpeningWork';
import type { Line } from './tagOpeningLine';

/**
 * The helps of the grid's own cells and of the lot box: MS_HELP's columns as the desktop opens it (NextDm TR_TAG_OPBL.cs)
 * and what the row takes from the picked line. The rows are GET /stock/tag-opening/items?kind=.
 */
export type CellHelpKind = 'counter' | 'karigar' | 'design' | 'order' | 'lot';
export type HelpRow = Record<string, string | number>;

const columns = (...list: Array<[key: string, name: HelpName, width: number]>): HelpColumn[] =>
  list.map(([key, name, width]) => ({ key, name, width }));

export const CELL_HELPS: Record<CellHelpKind, { label: string; columns: HelpColumn[] }> = {
  // :8752-8757
  counter: {
    label: 'Counter help',
    columns: columns(['name', 'CounterL', 400], ['code', 'CodeL', 100]),
  },
  // :7790-7800
  karigar: {
    label: 'Karigar help',
    columns: columns(['name', 'KarigarL', 400], ['code', 'CodeL', 100]),
  },
  // :7653-7672
  design: {
    label: 'Design help',
    columns: columns(
      ['code', 'DesignL', 120],
      ['style', 'StyleL', 100],
      ['book', 'BookNameL', 110],
      ['product', 'ProductL', 150],
      ['size', 'SizeL', 90],
      ['karigar', 'KrNameL', 100],
      ['grossWt', 'GrwtW', 100],
      ['touch', 'TouchR', 80],
      ['westPct', 'WestPrcR', 80],
      ['lbrPct', 'LbrPrcR', 80],
      ['lbrRate', 'LbrRateR', 90],
    ),
  },
  // :7815-7836
  order: {
    label: 'Order help',
    columns: columns(
      ['customer', 'CustNameL', 240],
      ['code', 'VchNoL', 70],
      ['design', 'DesignL', 100],
      ['item', 'ItNameL', 160],
      ['remark', 'OrderDescL', 160],
      ['size', 'SizeL', 90],
      ['ordSrno', 'SrNoM', 60],
      ['karigarName', 'KrgrL', 110],
      ['date', 'RecDateM', 100],
      ['color', 'ColorL', 90],
      ['ordLcCode', 'OrdLcM', 60],
    ),
  },
  // :13003-13024
  lot: {
    label: 'Lot help',
    columns: columns(
      ['code', 'LotNoL', 100],
      ['name', 'ItNameL', 150],
      ['itCode', 'ItCodeL', 80],
      ['karigar', 'KrCodeL', 70],
      ['lotPcs', 'LotPcsM', 70],
      ['lotGwt', 'LogGwtW', 80],
      ['lotNwt', 'LotNwtW', 80],
      ['adjPcs', 'AdjPcsM', 70],
      ['adjGwt', 'AdjPcsW', 80],
      ['adjNwt', 'AdjNwtW', 80],
      ['balPcs', 'BalPcsM', 70],
      ['balGwt', 'BalGwtW', 80],
      ['balNwt', 'BalNwtW', 80],
    ),
  },
};

const text = (row: HelpRow, key: string): string => String(row[key] ?? '');

/** The row after a line of a cell's help was taken. */
export function withHelpPick(line: Line, kind: CellHelpKind, row: HelpRow, ctx: WorkContext): Line {
  switch (kind) {
    case 'counter':
      return { ...line, tblCode: text(row, 'code') };
    case 'karigar':
      return { ...line, karigarName: text(row, 'code') };
    case 'design': {
      // :7678-7705: size, style, karigar and picture; a new row also takes touch, wastage and labour that are not zero,
      // the labour rate only without a labour %.
      let next: Line = {
        ...line,
        designNo: text(row, 'code'),
        itmStyle: text(row, 'style'),
        itmSize: text(row, 'size'),
        karigarName: text(row, 'karigar'),
        designImageId: text(row, 'designImageId'),
      };
      if (line.vchSrno) return next;
      const take = (key: 'touch' | 'westPct' | 'lbrPct' | 'lbrRate') => {
        if (Number(row[key]) !== 0) next = editCell(next, key, Number(row[key]).toFixed(2), ctx);
      };
      // A hidden Touch or West% cell is emptied as the cursor passes it (TOP-023).
      if (!ctx.hiddenPurity.includes('touch')) take('touch');
      if (!ctx.hiddenPurity.includes('westPct')) take('westPct');
      take('lbrPct');
      if (Number(row.lbrPct) === 0) take('lbrRate');
      return next;
    }
    case 'order':
      // :7838-7851
      return {
        ...line,
        ordNo: text(row, 'code'),
        ordSrno: text(row, 'ordSrno'),
        ordYrcd: text(row, 'ordYrcd'),
        ordDbcd: text(row, 'ordDbcd'),
        ordAc: text(row, 'ordAc'),
        ordLcCode: text(row, 'ordLcCode'),
        designNo: text(row, 'design'),
        itmSize: text(row, 'size'),
        karigarName: text(row, 'karigar'),
        itmColor: text(row, 'color'),
      };
    default:
      return line;
  }
}
