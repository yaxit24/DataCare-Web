'use client';
import { hiddenColumnSet } from '@datacare/core';
import {
  useState,
  type Dispatch,
  type KeyboardEvent,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { get } from '../lib/api';
import { gridColumns, type GridColumnSetup } from '../lib/gridColumnSetup';
import { RETURN_TAG_DESIGN_PATH } from '../lib/lookupHelp';
import { saleDuplicateTag } from '../lib/saleEntryRules';
import { recalcReturnStone } from '../lib/saleReturnStones';
import type { SaleStone } from '../lib/saleStones';
import { LookupPicker, type LookupRow } from './LookupPicker';
import { useGridKeyboard } from './GridKeyboard';
import { RowPicture } from './RowPicture';
import { focusSaleStoneCell, SaleStoneGrid } from './SaleStoneGrid';
import {
  applyIssuedStones,
  blankIssuedLine,
  editIssuedLine,
  issuedLineFromTag,
  typeIssuedNet,
  ROW_REMOVE_QUESTION,
  walkIssuedMrp,
  type IssuedLine,
  type IssuedPreview,
} from '../lib/saleReturnIssued';

/**
 * G202: the Sales Return's top grid, the items handed out on the same voucher (TR_SALE_RTN MSG_CLEAR,
 * TR_SALE_RTN.cs:5867-6050), in the Lite column order of the desktop screen: TagNo, ItCode, ItName, Design, Size, HmId,
 * Pcs, GrWt, OthWt, NetWt, ItRate, ItAmt, LType, LbrRate, LbrAmt, OthAmt, and the row's net. A tag picked from stock
 * fills the row (:8861-9097); a typed item takes its name from the item master. The Total row sums what the desktop's
 * MSG_TOT sums (:6051-6113). Arrows move between cells; Enter in the last cell adds a row (the shared grid keyboard).
 */
// Narrow cells so most of the desktop's columns fit at 1366 x 768; the panel scrolls sideways like the desktop grid.
const WIDTHS: Record<string, number> = { sm: 40, md: 54, lg: 64 };
const num = (value: string) => Number(value || 0) || 0;
const money = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const weight = (value: number) =>
  value.toLocaleString('en-IN', { minimumFractionDigits: 3, maximumFractionDigits: 3 });

export const GIVEN_STONES = 'sale-return-given-stones';

type GivenKey = Extract<
  keyof IssuedLine,
  | 'tagNo'
  | 'itCode'
  | 'itName'
  | 'designNo'
  | 'itmSize'
  | 'huid'
  | 'pcs'
  | 'grossWt'
  | 'otherWt'
  | 'netWt'
  | 'rate'
  | 'metalAmount'
  | 'labourCode'
  | 'labourRate'
  | 'labourAmount'
  | 'otherAmount'
>;
/** MSG_CLEAR's shown captions, which COL_MAST names, in its order. */
const GIVEN_COLUMNS: ReadonlyArray<{ key: GivenKey | 'net'; caption: string; right?: boolean }> = [
  { key: 'tagNo', caption: 'TagNo' },
  { key: 'itCode', caption: 'ItCode' },
  { key: 'itName', caption: 'ItName' },
  { key: 'designNo', caption: 'Design' },
  { key: 'itmSize', caption: 'Size' },
  { key: 'huid', caption: 'HmId' },
  { key: 'pcs', caption: 'Pcs', right: true },
  { key: 'grossWt', caption: 'GrWt', right: true },
  { key: 'otherWt', caption: 'OthWt', right: true },
  { key: 'netWt', caption: 'NetWt', right: true },
  { key: 'rate', caption: 'ItRate', right: true },
  { key: 'metalAmount', caption: 'ItAmt', right: true },
  { key: 'labourCode', caption: 'LType' },
  { key: 'labourRate', caption: 'LbrRate', right: true },
  { key: 'labourAmount', caption: 'LbrAmt', right: true },
  { key: 'otherAmount', caption: 'OthAmt', right: true },
  { key: 'net', caption: 'NetAmt', right: true },
];

/** TEXT_ENTRY's MaxLength of the cells that are not 10 wide (:6106-6187). */
const LENGTHS: Partial<Record<string, number>> = {
  itName: 50,
  designNo: 20,
  itmSize: 20,
  pcs: 8,
};

/** NetAmt: typed as a whole and taken when the cell is left (CommPassTotal, column 24). A row with an MRP shows it. */
function NetCell({
  label,
  net,
  readOnly,
  onType,
}: {
  label: string;
  net: number;
  readOnly: boolean;
  onType: (value: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <input
      aria-label={label}
      value={draft ?? (net ? net.toFixed(2) : '')}
      readOnly={readOnly}
      maxLength={10}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={() => {
        if (draft !== null) onType(draft);
        setDraft(null);
      }}
      style={{ width: 78, textAlign: 'right' }}
      inputMode="decimal"
    />
  );
}

export function SaleReturnIssuedGrid({
  lines,
  previews,
  onChange,
  companyLabourCode,
  amountType,
  vchDate,
  scopeQuery,
  setup,
  designFirst,
  onEscape,
}: {
  lines: IssuedLine[];
  previews: IssuedPreview[];
  onChange: Dispatch<SetStateAction<IssuedLine[]>>;
  /** CO_SET.LBR_TYPE, the LType a new row starts with (MSG CommPassAdd). */
  companyLabourCode: string;
  /** CO_SET.SL_AMT_TYPE, for the rate a typed ItAmt gives back. */
  amountType: string;
  /** The voucher date, whose RATE_MAST rate prices a tag without one (:8855-8943). */
  vchDate: string;
  /** The company, location and year of the voucher. */
  scopeQuery: string;
  /** COL_MAST 'SALES' (:5930-5945). */
  setup: readonly GridColumnSetup[];
  /** Esc goes to the received grid (:14984-15000). */
  /** CO_SET_NEW.DESIGN_HELP. */
  designFirst: boolean;
  onEscape: () => void;
}) {
  const [active, setActive] = useState(0);
  const set = (row: number, next: IssuedLine) =>
    onChange((now) => now.map((line, index) => (index === row ? next : line)));
  const edit = (row: number, key: keyof IssuedLine, value: string) =>
    set(row, editIssuedLine(lines[row]!, key, value, amountType));
  const removeRow = (row: number) =>
    onChange(
      lines.length === 1
        ? [blankIssuedLine(companyLabourCode)]
        : lines.filter((_, index) => index !== row),
    );
  const handleKey = useGridKeyboard({
    rowCount: lines.length,
    onAppendRow: () => onChange([...lines, blankIssuedLine(companyLabourCode)]),
    onRemoveRow: (row) => {
      if (!window.confirm(ROW_REMOVE_QUESTION)) return false;
      removeRow(row);
      return true;
    },
    onEscape,
  });
  /** A stock tag on the row: its data (:8861-9097), then its stones (:9058-9195) and the day rate (:8855-8943). */
  const pickTag = async (row: number, tag: LookupRow) => {
    const line = walkIssuedMrp(
      issuedLineFromTag(lines[row]!, tag as unknown as Record<string, unknown>, companyLabourCode),
      hiddenColumnSet(setup.filter((column) => column.hidden).map((column) => column.name)),
    );
    // A row priced by its MRP takes no day rate: its ItRate is blank (:6962).
    const priced = num(line.mrp) !== 0 || num(line.labourAmount) !== 0;
    if (saleDuplicateTag(lines, row, line.tagNo)) {
      window.alert('Duplicate Tag No'); // :8641-8646, :9228-9230
      set(row, { ...lines[row]!, tagNo: '', vchSrno: '' });
      return;
    }
    set(row, line);
    try {
      const more: { stones: SaleStone[]; rate: number | null } = await get(
        `/sales-returns/tag-stones?tagNo=${encodeURIComponent(line.tagNo)}&vchSrno=${Number(line.vchSrno || 0)}&vchDate=${encodeURIComponent(vchDate)}&${scopeQuery}`,
      );
      onChange((now) =>
        now.map((current, index) =>
          // The operator may have changed the row meanwhile.
          index !== row || current.tagNo !== line.tagNo || current.vchSrno !== line.vchSrno
            ? current
            : {
                ...current,
                stones: more.stones,
                rate: current.rate || (more.rate && !priced ? String(more.rate) : ''),
              },
        ),
      );
    } catch {
      window.alert('The stones and rate of this tag could not be read. Pick the tag again.');
    }
  };
  /** GrWt Enter: 0 is refused (:7948-7966); then the row's stones. */
  const grossKey = (event: KeyboardEvent, row: number) => {
    if (event.key !== 'Enter' || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey)
      return;
    const line = lines[row]!;
    if (!line.itCode.trim()) return;
    event.preventDefault();
    if (num(line.grossWt) !== 0) focusSaleStoneCell(line.stones.length, 'IT_CODE', GIVEN_STONES);
  };
  const input = (
    row: number,
    key: keyof IssuedLine,
    label: string,
    size = 'md',
    right = true,
    readOnly = false,
  ) => (
    <input
      aria-label={`${label} given row ${row + 1}`}
      value={String(lines[row]![key] ?? '')}
      readOnly={readOnly}
      maxLength={LENGTHS[key] ?? 10}
      onChange={(event) =>
        edit(
          row,
          key,
          right ? event.target.value : event.target.value.toUpperCase().replaceAll("'", ''),
        )
      }
      style={{ width: WIDTHS[size], textAlign: right ? 'right' : 'left' }}
      inputMode={right ? 'decimal' : undefined}
    />
  );
  const total = (pick: (line: IssuedLine, index: number) => number) =>
    lines.reduce((sum, line, index) => sum + pick(line, index), 0);
  const columns = gridColumns(GIVEN_COLUMNS, setup);
  const cell = (line: IssuedLine, row: number, key: GivenKey | 'net'): ReactNode => {
    const preview = previews[row] ?? { metal: 0, labour: 0, labourRate: 0, net: 0 };
    switch (key) {
      case 'tagNo':
        return (
          // A tag must be in stock now (the desktop's tag help lists the location's stock, :8842).
          <LookupPicker
            entity="available-tags"
            // DESIGN_HELP 'Y' lists the design first (:8497-8504).
            searchPath={designFirst ? RETURN_TAG_DESIGN_PATH : undefined}
            value={line.tagNo}
            maxLength={15}
            onChange={(value) => set(row, { ...line, tagNo: value, vchSrno: '' })}
            onPick={(tag) => void pickTag(row, tag)}
            ariaLabel={`TagNo given row ${row + 1}`}
            placeholder="loose"
            style={{ width: 76 }}
          />
        );
      case 'itCode':
        return (
          <LookupPicker
            entity="items"
            // Without a tag, BULK_SALE 'N' items are left out (:8338-8357).
            searchPath="/lookup/items?form=return-given"
            readOnly={line.tagNo.trim() !== ''}
            value={line.itCode}
            maxLength={5}
            onChange={(value) => set(row, { ...line, itCode: value })}
            onPick={(item) =>
              set(row, {
                ...line,
                itCode: String(item.code),
                itName: String(item.name ?? ''),
              })
            }
            ariaLabel={`ItCode given row ${row + 1}`}
            style={{ width: 58 }}
          />
        );
      case 'itName':
        return input(row, 'itName', 'ItName', 'lg', false);
      case 'designNo':
        return input(row, 'designNo', 'Design', 'sm', false);
      case 'itmSize':
        return input(row, 'itmSize', 'Size', 'sm', false);
      case 'huid':
        return input(row, 'huid', 'HmId', 'sm', false);
      case 'pcs':
        // The item and pieces of a tag row are locked (:6111-6153).
        return input(row, 'pcs', 'Pcs', 'sm', true, line.tagNo.trim() !== '');
      case 'grossWt':
        return input(row, 'grossWt', 'GrWt');
      case 'otherWt':
        return input(row, 'otherWt', 'OthWt', 'sm');
      case 'netWt':
        return input(row, 'netWt', 'NetWt');
      case 'rate':
        return input(row, 'rate', 'ItRate');
      case 'metalAmount':
        return (
          <input
            aria-label={`ItAmt given row ${row + 1}`}
            value={line.metalAmount}
            maxLength={10}
            placeholder={preview.metal ? String(preview.metal) : ''}
            onChange={(event) => edit(row, 'metalAmount', event.target.value)}
            style={{ width: WIDTHS.lg, textAlign: 'right' }}
            inputMode="decimal"
          />
        );
      case 'labourCode':
        return (
          <select
            aria-label={`LType given row ${row + 1}`}
            value={line.labourCode}
            onChange={(event) => edit(row, 'labourCode', event.target.value)}
          >
            <option value="">-</option>
            <option value="G">G</option>
            <option value="N">N</option>
            <option value="K">K</option>
            <option value="P">P</option>
          </select>
        );
      case 'labourRate':
        return (
          <input
            aria-label={`LbrRate given row ${row + 1}`}
            value={line.labourRate}
            maxLength={10}
            placeholder={preview.labourRate ? String(preview.labourRate) : ''}
            onChange={(event) => edit(row, 'labourRate', event.target.value)}
            style={{ width: WIDTHS.md, textAlign: 'right' }}
            inputMode="decimal"
          />
        );
      case 'labourAmount':
        return (
          <input
            aria-label={`LbrAmt given row ${row + 1}`}
            value={line.labourAmount}
            maxLength={10}
            placeholder={preview.labour ? String(preview.labour) : ''}
            onChange={(event) => edit(row, 'labourAmount', event.target.value)}
            style={{ width: WIDTHS.md, textAlign: 'right' }}
            inputMode="decimal"
          />
        );
      case 'otherAmount':
        return input(row, 'otherAmount', 'OthAmt', 'sm');
      default:
        return (
          <NetCell
            label={`NetAmt given row ${row + 1}`}
            net={preview.net}
            readOnly={num(line.mrp) !== 0}
            onType={(value) => set(row, typeIssuedNet(line, preview, value))}
          />
        );
    }
  };
  const sums: Partial<Record<GivenKey | 'net', ReactNode>> = {
    pcs: total((line) => num(line.pcs)),
    grossWt: weight(total((line) => num(line.grossWt))),
    otherWt: weight(total((line) => num(line.otherWt))),
    netWt: weight(total((line) => num(line.netWt))),
    metalAmount: money(total((_, index) => previews[index]?.metal ?? 0)),
    labourAmount: money(total((_, index) => previews[index]?.labour ?? 0)),
    otherAmount: money(total((line) => num(line.otherAmount))),
    net: money(total((_, index) => previews[index]?.net ?? 0)),
  };
  const at = Math.min(active, lines.length - 1);
  return (
    <div className="panel desk-return" data-testid="sale-return-issued">
      <h2>
        Items Given{' '}
        <span className="muted">— new items handed out on this voucher (Ac Dr Amt)</span>
      </h2>
      {/* U02: MSG (TR_SALE_RTN.cs:2542, 1158x84) scrolls in its own box (with its Total row, at least 108 px). */}
      <div className="desk-items">
        <table
          className="grid"
          onKeyDown={handleKey}
          aria-label="Items given"
          style={{ fontSize: 13 }}
        >
          <thead>
            <tr>
              <th>Sr</th>
              {columns.map((column) => (
                <th key={column.key} className={column.right ? 'num' : undefined}>
                  {column.title}
                </th>
              ))}
              <th></th>
            </tr>
          </thead>
          <tbody>
            {lines.map((line, row) => (
              <tr key={row} data-given-row={row} onFocusCapture={() => setActive(row)}>
                <td>{row + 1}</td>
                {columns.map((column) => (
                  <td
                    key={column.key}
                    data-given-cell={column.key}
                    className={column.right ? 'num' : undefined}
                    data-testid={column.key === 'net' ? `issued-net-${row + 1}` : undefined}
                    onKeyDown={(event) => {
                      if (column.key === 'grossWt') grossKey(event, row);
                    }}
                  >
                    {cell(line, row, column.key)}
                  </td>
                ))}
                <td>
                  <button
                    type="button"
                    className="danger"
                    aria-label={`Remove given row ${row + 1}`}
                    // The question of Ctrl+D (:7981-7988).
                    onClick={() => window.confirm(ROW_REMOVE_QUESTION) && removeRow(row)}
                  >
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td></td>
              {columns.map((column) => (
                <td
                  key={column.key}
                  className={column.right ? 'num' : undefined}
                  data-testid={column.key === 'net' ? 'issued-net-total' : undefined}
                >
                  {column.key === 'designNo' ? 'Total :' : (sums[column.key] ?? '')}
                </td>
              ))}
              <td></td>
            </tr>
          </tfoot>
        </table>
      </div>
      {lines[at] && (
        <div className="desk-stones">
          <SaleStoneGrid
            line={at + 1}
            label={`Given stones line ${at + 1}`}
            testId={GIVEN_STONES}
            recalc={recalcReturnStone}
            stones={lines[at].stones}
            onChange={(stones) => set(at, applyIssuedStones(lines[at]!, stones))}
            onExit={() =>
              document
                .querySelector<HTMLInputElement>(
                  `[data-given-row="${at}"] [data-given-cell="netWt"] input`,
                )
                ?.focus()
            }
          />
        </div>
      )}
      <RowPicture
        endpoint="/sales-returns/entry-helps"
        tagNo={lines[at]?.tagNo ?? ''}
        vchSrno={lines[at]?.vchSrno ?? ''}
        designNo={lines[at]?.designNo ?? ''}
        designImageId={String(
          lines[at]?.extra.designImageId ?? lines[at]?.saved?.designImageId ?? '',
        )}
        testId="sale-return-row-picture"
      />
      <div className="toolbar">
        <button
          type="button"
          className="ghost"
          onClick={() => onChange([...lines, blankIssuedLine(companyLabourCode)])}
        >
          + Add item given
        </button>
      </div>
    </div>
  );
}
